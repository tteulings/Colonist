// w67 THE REVIEW DEPTH, headless: the W id / depth / rollout-policy plumbing (src/review/depth.js, src/review/step-mc.js) and the >= 2x rule.
//   node tests/depth-w67.mjs            (exit 1 on any failure; ~20 s)
// Position: calib199 s1, a decision of seat 0 with a better move than the played one (its stored review).
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
process.removeAllListeners("warning");
const { bootCore } = await import(U("src/sim/node.js"));
const S = await import(U("src/sim/index.js"));
const { unpackRecs } = await import(U("src/review/pack.js"));
const SM = await import(U("src/review/step-mc.js"));
const D = await import(U("src/review/depth.js"));
let fails = 0; const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x !== "" ? "  (" + x + ")" : ""}`); if (!ok) fails++; };
const g = bootCore();

// ── 1. ids: the default policy is W's own id (the Standard store is untouched); the depth and the policy are part of a deep value's id ──
check(D.dpKey(D.POL_DEFAULT) === S.W_ID && D.polTag({}) === "" && D.polEv(D.POL_DEFAULT) === null, "default policy: dpKey = W_ID, no tag, no ev.pol");
check(D.polTag({ me: "builder" }) === "-rbuilder" && D.polTag({ opp: "expert" }) === "-rexpert+oE" && D.polTag({ me: "shark", opp: "expert" }) === "-rshark+oE", "policy tags", [D.polTag({ me: "builder" }), D.polTag({ opp: "expert" })].join(" "));
check(D.dpId(256, {}) !== D.dpId(1024, {}) && D.dpId(256, {}) !== D.dpId(256, { me: "trader" }) && D.dpId(256, {}).startsWith(S.W_ID), "dpId: depth and policy in the id", D.dpId(256, { me: "trader" }));
check(D.normPol({ me: "master", opp: "x" }).me === "expert" && D.normDepth("huge") === "std", "unknown policy / depth fall back to the defaults");
// prefs: a fake localStorage
{ const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  check(D.readPref().depth === "std" && D.polIsDefault(D.readPref().pol), "prefs: Standard and the default policy without storage");
  D.writePref({ depth: "deep", pol: { me: "trader", opp: "expert" } }); const p = D.readPref();
  check(p.depth === "deep" && p.pol.me === "trader" && p.pol.opp === "expert", "prefs: remembered", JSON.stringify(p));
  D.writePref({ depth: "std", pol: D.POL_DEFAULT }); check(m.size === 0, "prefs: back to the defaults leaves nothing stored"); delete globalThis.localStorage; }

// ── 2. the >= 2x rule ──
check(D.gapVerdict(0.06, 0.03) === "clear" && D.gapVerdict(0.059, 0.03) === "lean" && D.gapVerdict(0.029, 0.03) === "close" && D.gapVerdict(-0.05, 0.02) === "close", ">= 2x rule: clear at 2 se, lean at 1 se, else close");
{
  const x = { i: 7, k: "build", label: "Road", win: 0.31, loss: 0.08, lossRaw: 0.1, acc: 60, best: { label: "City", gain: 0.1, se: 0.02 }, cands: [{ label: "Road" }, { label: "City" }], lead: 0, spread: 0.1, mark: "miss" };
  const keep = JSON.stringify(x);
  const y = D.depthResult(x, { gap: 0.05, se: 0.03, F: 256, wp: 0.4, wb: 0.45, seatsP: [0.4, 0.3, 0.3], seatsB: [0.45, 0.3, 0.25] }, "deep");
  check(JSON.stringify(x) === keep, "depthResult does not change the stored result");
  check(y.win === 0.4 && y.loss === 0.05 && y.lossRaw === 0.05 && y.best.se === 0.03 && y.best.label === "City" && y.dp.F === 256 && y.dp0.loss === 0.08, "depthResult: W after the played move, the plain gap, its se", JSON.stringify({ win: y.win, loss: y.loss, se: y.best.se }));
  const c1 = S.clsOf(y), y2 = D.depthResult(x, { gap: 0.07, se: 0.03, F: 256, wp: 0.4, wb: 0.47 }, "deep"), c2 = S.clsOf(y2);
  check(c1 === "lean" && y.vc === "lean" && y.mark === "inacc", "gap 5 +- 3 (< 2x): lean, never a mistake", `${c1} ${y.vc} ${y.mark}`);
  check(c2 === "mistake" && y2.vc === "clear" && y2.mark === "miss", "gap 7 +- 3 (>= 2x): a mistake", `${c2} ${y2.vc}`);
  check(Math.abs(y.acc - Math.round(S.accuracyOf(0.05) * 10) / 10) < 1e-9 && x.acc === 60, "accuracy from the W gap", y.acc);
  const y3 = D.depthResult(x, { gap: -0.02, se: 0.01, F: 256, wp: 0.4, wb: 0.38 }, "deep");
  check(y3.loss === 0 && ["best", "great"].includes(S.clsOf(y3)), "a negative W gap: no loss", S.clsOf(y3));
  const tr = { ...x, trivial: true }; check(D.depthResult(tr, { gap: 0.2, se: 0.01, F: 256, wp: 0.1 }) === tr, "a decision without a real choice is left as it is");
  const L = [x, { ...x, i: 9 }], O = D.overlayResults(L, new Map([[9, { gap: 0.07, se: 0.03, F: 256, wp: 0.4, wb: 0.47, depth: "super" }]]));
  check(O[0] === x && O[1] !== L[1] && O[1].dp.depth === "super" && D.overlayResults(L, new Map()) === L, "overlay: only the decisions with a gap; none: the same array");
  check(D.pmText(0.049) === "5" && D.pmText(0.001) === "1", "+- in whole points (at least 1)");
}

// ── 3. the worker side: default = Standard byte for byte; a policy changes the futures and is stamped; extension = from scratch ──
const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "tests/evals/calib199/s1-beginner+simple+intermediate-learner-p10.json.gz"))));
const recs = unpackRecs(E.rv.recs), base = E.rv.base, n = E.state.players.length;
const res0 = Object.values(E.rv.reviews).find((rv) => rv.pid === 0)?.results || [];
const tg = D.depthTargets(recs, res0); check(tg.length > 0, "depthTargets: seat 0 has decisions with a better move", tg.length);
const i = tg[Math.floor(tg.length / 2)], x = res0.find((y) => y.i === i), r = recs[i], nx = recs[i + 1];
const P = (rec) => ({ st: rec.st, trk: rec.trk, ts: rec.ts, pid: rec.pid });
const RB = { st: r.st, trk: r.trk, ts: r.ts, pid: r.pid, k: r.k, a: r.a, t: r.t, s: r.s, e: r.e };
const V = (ev) => SM.posValue(g, base, ev);
{
  const a = V({ kind: "w", s: 0, rec: P(nx), me: r.pid, F: 32 }), b = V({ kind: "w", s: 0, rec: P(nx), me: r.pid, F: 32, pol: null });
  check(a.o === b.o && !a.pt && a.id === S.W_ID, "no policy: the entry Standard computes (same futures, W_ID, no tag)");
  const c = V({ kind: "w", s: 0, rec: P(nx), me: r.pid, F: 32, pol: { me: "builder", opp: "self" }, pt: "-rbuilder" });
  check(c.o !== a.o && c.pt === "-rbuilder" && c.F === 32, "Builder for the judged seat: other futures, stamped with its tag", `${a.o.slice(0, 12)} vs ${c.o.slice(0, 12)}`);
  const e2 = V({ kind: "w", s: 0, rec: P(nx), me: r.pid, F: 32, pol: { me: "expert", opp: "expert" }, pt: "-rexpert+oE" });
  check(e2.o !== a.o || n === 1, "others all Expert: other futures", e2.o.slice(0, 12));
  const ok = D.entryOk(c, { me: "builder" }, r.pid, 32) && !D.entryOk(c, D.POL_DEFAULT, r.pid, 1) && !D.entryOk(a, { me: "builder" }, r.pid, 1) && D.entryOk(a, D.POL_DEFAULT, r.pid, 32) && !D.entryOk(a, D.POL_DEFAULT, r.pid, 33);
  check(ok, "entryOk: a value of one policy is never read for another; F is checked");
  // extension (the deep run's chunks): 32 then 64 with o0 = 64 from scratch, for W after the played move and after the best move
  const full = V({ kind: "w", s: 0, rec: P(nx), me: r.pid, F: 64 }), ext = V({ kind: "w", s: 0, rec: P(nx), me: r.pid, F: 64, o0: a.o });
  check(full.o === ext.o && full.F === 64, "W extended from 32 to 64 futures = 64 from scratch");
  const bA = V({ kind: "wb", s: 0, rec: RB, label: x.best.label, F: 32 }), bF = V({ kind: "wb", s: 0, rec: RB, label: x.best.label, F: 64 }), bE = V({ kind: "wb", s: 0, rec: RB, label: x.best.label, F: 64, o0: bA.o });
  check(!bA.skip && bF.o === bE.o && bF.label === x.best.label, "W after the best move extended (ev.o0) = from scratch", bA.skip || "");
  const bP = V({ kind: "wb", s: 0, rec: RB, label: x.best.label, F: 32, pol: { me: "shark", opp: "self" }, pt: "-rshark" });
  check(bP.pt === "-rshark" && bP.o !== bA.o, "W after the best move under a policy: stamped, other futures");
  // the gap: paired over the first F futures; a slice of a longer run is the shorter run
  const G64 = D.pairGap(full, bF, r.pid, n, 64), G32 = D.pairGap(full, bF, r.pid, n, 32), G32b = D.pairGap(a, bA, r.pid, n, 32);
  check(G64 && G32 && Math.abs(G32.gap - G32b.gap) < 1e-12 && Math.abs(G32.se - G32b.se) < 1e-12 && G64.F === 64 && G32.F === 32, "pairGap at 32 of a 64-future pair = the 32-future pair", `gap64 ${(G64.gap * 100).toFixed(1)} +- ${(G64.se * 100).toFixed(1)}, gap32 ${(G32.gap * 100).toFixed(1)} +- ${(G32.se * 100).toFixed(1)}`);
  check(D.pairGap(a, bF, r.pid, n, 64) === null, "pairGap: null when a side has fewer futures than asked");
  const sl = D.wSlice(full, 32, n); check(sl.o === a.o && sl.F === 32 && Math.abs(sl.v[0] - a.v[0]) < 1e-6, "wSlice(64 -> 32) = the 32-future entry");
  // paired is steadier than the two se's together (common random numbers)
  check(G64.se <= Math.hypot(full.se[r.pid], bF.se[r.pid]) + 1e-9, "the paired se is at most the unpaired one", `${G64.se.toFixed(3)} vs ${Math.hypot(full.se[r.pid], bF.se[r.pid]).toFixed(3)}`);
  const y = D.depthResult(x, { ...G64, depth: "deep" }, "deep");
  check(y.dp.F === 64 && y.vc === S.vcOf(y) && (y.vc !== "clear" || y.loss * 100 >= 2 * y.best.se * 100), "a real decision through the overlay follows the >= 2x rule", `${S.clsOf(y)} ${y.vc} gap ${(y.loss * 100).toFixed(1)} +- ${(y.best.se * 100).toFixed(1)}`);
}
// ── round 2: the close call, the time estimates, the old verdict kept for the note ──
check(D.isCloseCall(3, 0.03, 0.02) && !D.isCloseCall(5, 0.05, 0.02) && !D.isCloseCall(0, 0, 0.02) && !D.isCloseCall(3, 0.03, 0), "isCloseCall: a gap under 2x its margin (and only a real cost with a margin)");
check(D.fmtDur(3) === "~5 s" && D.fmtDur(41) === "~45 s" && D.fmtDur(61) === "~2 min" && D.fmtDur(7200) === "~2 h", "fmtDur: rough times", [D.fmtDur(3), D.fmtDur(41), D.fmtDur(61), D.fmtDur(7200)].join(" "));
check(["< 1 min", "~{n} min:2", "~{n} min:5", "~{n} min:30", "~1 h", "> 1 h"].join() === [20, 120, 300, 1800, 3600, 9000].map((x) => { const b = D.band(x); return b.n != null ? `${b.k}:${b.n}` : b.k; }).join(), "band: the estimate in wide bands (< 1 min, ~2, ~5, ~30 min, ~1 h, > 1 h)");
check(!D.hasSpeed(), "no speed measured yet: the screens say measuring time");
check(D.readSpeed() === D.SPEED_DEFAULT && D.noteSpeed(0, 0) === D.SPEED_DEFAULT, "speed: the default without a measurement (no storage in node)");
{
  const x0 = { i: 1, win: 0.3, loss: 0.05, lossRaw: 0.05, label: "End turn", best: { label: "Build road", se: 0.02, gain: 0.05 }, vc: "clear" };
  const y0 = D.depthResult(x0, { gap: 0.01, se: 0.02, wp: 0.31, F: 256 }, "deep");
  check(y0.dp0.cls === S.clsOf(x0) && y0.dp0.vc === "clear" && y0.vc !== "clear", "depthResult keeps the old class for the note (dp0.cls / vc)", `${y0.dp0.cls} -> ${S.clsOf(y0)}`);
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
