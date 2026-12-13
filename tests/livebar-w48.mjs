// w48 the live win chance during the set-up: futures (the set-up finished by the seats' own policies, then the live job) instead of the
// quick model, on one seed per game (common random numbers). Runs src/master/worker.js in-process (as tests/sim-fp.mjs does) on the
// set-up of the ui191 fixture game: every settlement and every road.
//   node tests/livebar-w48.mjs
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
let fails = 0;
const check = (ok, name, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? "  (" + extra + ")" : ""}`); if (!ok) fails++; };

globalThis.self = globalThis; const msgs = []; self.postMessage = (m) => msgs.push(m);
const { liveEstimate } = await import(U("src/master/worker.js"));
const { unpackRecs } = await import(U("src/review/pack.js"));
const { bootCore } = await import(U("src/sim/node.js"));
const { loadPosition, gbmProbs } = await import(U("src/sim/index.js"));
const { LiveBarMixin, LIVE_MC } = await import(U("src/live-bar.js"));

// (1) the page asks for futures in the set-up (it did not before w48); still not in Rush, a pending robber or with Keep refining off
globalThis.localStorage = { m: new Map(), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { this.m.set(k, v); } };
globalThis.Worker = class {};
const cd = (o) => LiveBarMixin._lbCanDeep.call({ phase: "pre_roll", settings: {}, ...o });
check(cd({ setupPhase: true }) && cd({ setupPhase: false, phase: "main" }) && !cd({ setupPhase: true, settings: { mode: "rush" } }) && !cd({ phase: "main", pendingAction: "robber" }),
  "(1) _lbCanDeep: futures in the set-up and the main game; not in Rush or with the robber pending");
localStorage.setItem("colonist_live_refine", "off");
check(!cd({ setupPhase: true }), "    Keep refining off: no futures (the quick model, as before)");
localStorage.setItem("colonist_live_refine", "on");

// (1b) what the bar draws when a position settles (_lbRun): never the quick model where futures will run (the numbers on show stay
// until the first batch, the precision dots reset); during a pending robber the last futures value stays; the quick model only where
// no futures can run (Rush) or before any futures value exists
globalThis.window = globalThis;
const run = async (o) => {
  const calls = { draw: 0, prec: [], w: null };
  const fake = { ...LiveBarMixin, phase: "pre_roll", settings: {}, players: [{}, {}, {}, {}, {}, {}], _lbKey: "k", _masterBusy: false, ...o,
    _lbDraw(w) { calls.draw++; calls.w = w; }, _lbPrec(n) { calls.prec.push(n); }, _lbDeep() {} };
  localStorage.setItem("colonist_live_win", "bar");
  fake._lbRun("k"); await new Promise((r) => setTimeout(r, 20)); return calls;
};
localStorage.setItem("colonist_live_refine", "on");
const r0 = await run({ setupPhase: true, _lbW: null });
check(r0.draw === 1 && r0.w.length === 6 && r0.w.every((x) => Math.abs(x - 1 / 6) < 1e-9) && r0.prec.at(-1) === 0,
  "(1b) a new game's first position: an even split for its own seats until the first batch (not the last game's bar, not the quick model)");
const r1 = await run({ setupPhase: true, _lbW: [0.3, 0.2, 0.1, 0.1, 0.2, 0.1], _lbNn: 400 }), r2 = await run({ phase: "main", _lbW: [0.25, 0.25, 0.25, 0.25], _lbNn: 40 });
const r3 = await run({ phase: "main", pendingAction: "robber", _lbW: [0.3, 0.2, 0.25, 0.25], _lbNn: 400 }), r4 = await run({ phase: "main", pendingAction: "robber", _lbW: null, _lbNn: 0 });
const r5 = await run({ phase: "main", settings: { mode: "rush" }, _lbW: [0.25, 0.25, 0.25, 0.25], _lbNn: 0 });
check(r1.draw === 0 && r1.prec[0] === 0 && r2.draw === 0 && r2.prec[0] === 0, "(1b) set-up and main game: the quick model is not drawn, the numbers wait for the first batch (dots reset)");
check(r3.draw === 0 && r4.draw === 1 && r5.draw === 1, "    a pending robber keeps the last futures value; the quick model before any futures value and in Rush");

// the set-up positions of the fixture: before each pick, and after its settlement (the road still to place)
const G = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/ui191-game.json"), "utf8"));
const recs = unpackRecs(G.rv.recs), base = G.rv.base, last = recs.findIndex((r) => r.k !== "setup");
const pos = [];
for (let i = 0; i <= last; i++) {
  const r = recs[i], st = { ...JSON.parse(r.st), ...base };
  pos.push({ st, r, label: i === last ? "after the set-up" : `pick ${i + 1}` });
  if (i < last) {
    const nx = { ...JSON.parse(recs[i + 1].st), ...base }, p0 = st.players[r.pid], mp = nx.players[r.pid];
    const roads = mp.roads.filter((e) => !p0.roads.includes(e)), sets = mp.settlements.filter((n) => !p0.settlements.includes(n));
    mp.roads = mp.roads.filter((e) => !roads.includes(e)); mp.longestRoadLength = p0.longestRoadLength; mp.resources = p0.resources;
    nx.edges = nx.edges.filter((e) => !roads.includes(e.id));
    Object.assign(nx, { currentPlayerIndex: r.pid, setupPhase: true, setupStep: st.setupStep, setupAction: "road", lastSetupNodeId: sets[0] });
    pos.push({ st: nx, r, label: `pick ${i + 1} settlement placed` });
  }
}
const CAP = 40;
let job = 0;
async function live(p, seed) {
  const st = { ...p.st }; delete st.logEntries; delete st.stats; st.pendingAction = null;
  msgs.length = 0; job++;
  self.onmessage({ data: { type: "live", op: "start", job, state: st, trk: p.r.trk, turnSerial: p.r.ts, seat: st.currentPlayerIndex, humans: st.players.map((q) => !!q.isHuman), seed, ...LIVE_MC, cap: CAP } });
  for (let k = 0; k < 4000; k++) { const m = msgs.filter((x) => x.type === "live" && x.job === job).pop(); if (m && m.n >= CAP) return m.p; await new Promise((r) => setTimeout(r, 5)); }
  return null;
}
const g = bootCore();
const quick = (p) => { const st = { ...p.st }; delete st.logEntries; delete st.stats; loadPosition(g, { state: st, trk: p.r.trk, turnSerial: p.r.ts, seat: st.currentPlayerIndex }); return gbmProbs(g); };

// (2) every set-up position gets its futures: finite, on the simplex
const S = [];
for (const p of pos) S.push(await live(p, 4242));
check(S.every((w) => w && w.length === 4 && w.every(Number.isFinite) && Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-6), `(2) futures at all ${pos.length} set-up positions (each pick, each settlement before its road)`);
// (3) the same seed on the same position gives the same numbers
await live(pos[4], 4242); const again = await live(pos[5], 4242); // the same position after the same one: the same numbers
check(again && again.every((x, q) => x === S[5][q]), "(3) one seed, one position (after the same position): the same numbers");
// (4) the swing per placement: the futures on the game's seed move far less than the quick model (which the bar showed in the set-up before w48)
const mv = (L) => { const a = []; for (let k = 1; k < L.length; k++) a.push(Math.max(...L[k].map((x, q) => Math.abs(x - L[k - 1][q])))); a.sort((x, y) => x - y); return { mean: a.reduce((x, y) => x + y, 0) / a.length, med: a[a.length >> 1] }; };
const Q = pos.map(quick), mS = mv(S), mQ = mv(Q);
const fresh = []; for (let k = 0; k < pos.length; k++) fresh.push(await live(pos[k], 1000 + 7 * k)); const mF = mv(fresh);
check(mS.med < 2.5 / 100 && mS.mean < 0.5 * mQ.mean, "(4) largest seat move per placement: futures on one seed vs the quick model",
  `median ${(100 * mS.med).toFixed(1)} vs ${(100 * mQ.med).toFixed(1)} pts, mean ${(100 * mS.mean).toFixed(1)} vs ${(100 * mQ.mean).toFixed(1)}; fresh seeds per position ${(100 * mF.med).toFixed(1)} / ${(100 * mF.mean).toFixed(1)}`);
check(mS.med < mF.med, "    one seed per game moves less than fresh seeds per position (common random numbers)");
// (5) the control variate (liveEstimate): no previous position = the plain average; the same futures as before = the value before;
// uncorrelated pairs = nearly the plain average; past the previous count the value runs into the plain average; always on the simplex
{
  const rnd = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r = rnd(3), vec = () => { const x = [r(), r(), r()], z = x[0] + x[1] + x[2]; return x.map((v) => v / z); };
  const A = Array.from({ length: 40 }, vec), B = Array.from({ length: 40 }, vec), mean = (F) => [0, 1, 2].map((q) => F.reduce((a, f) => a + f[q], 0) / F.length);
  const E0 = [0.5, 0.3, 0.2], close = (x, y, e) => x.every((v, q) => Math.abs(v - y[q]) < e);
  const same = liveEstimate(A.slice(0, 10), { F: A, E: E0 }), plain = liveEstimate(B.slice(0, 10), null), indep = liveEstimate(B.slice(0, 40), { F: A.slice(0, 10), E: E0 });
  check(close(plain, mean(B.slice(0, 10)), 1e-12) && close(same, E0, 1e-9), "(5) liveEstimate: no previous position = the plain average; the same futures as before = the value before");
  check(close(indep, mean(B), 0.05) && [plain, same, indep].every((w) => Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9 && w.every((x) => x >= 0)), "    past the previous count it runs into the plain average; on the simplex");
}
// (6) in the worker the next position's first batch is steadied by the one before: walk the set-up again with each position stopped after
// 20 futures; the change from one batch to the next (the refinement wobble) is smaller than the plain averages'
{
  const walk = async (cv) => { const d = []; let shown = null;
    for (const p of pos) { const st = { ...p.st }; delete st.logEntries; delete st.stats; st.pendingAction = null; msgs.length = 0; job++;
      self.onmessage({ data: { type: "live", op: "start", job, state: st, trk: p.r.trk, turnSerial: p.r.ts, seat: st.currentPlayerIndex, humans: st.players.map((q) => !!q.isHuman), seed: cv ? 4242 : 5000 + job, ...LIVE_MC, cap: 20 } });
      for (let k = 0; k < 4000; k++) { const m = msgs.filter((x) => x.type === "live" && x.job === job); if (m.length && m[m.length - 1].n >= 20) break; await new Promise((r) => setTimeout(r, 5)); }
      for (const m of msgs.filter((x) => x.type === "live" && x.job === job)) { if (shown) d.push(Math.max(...m.p.map((x, q) => Math.abs(x - shown[q])))); shown = m.p; } }
    return d.reduce((a, b) => a + b, 0) / d.length; };
  const wCV = await walk(true);
  self.onmessage({ data: { type: "live", op: "stop" } });
  const wF = await walk(false);
  check(wCV < 0.6 * wF, "(6) set-up walked at 20 futures a position: largest seat change per batch, one seed + control variate vs fresh seeds", `${(100 * wCV).toFixed(1)} vs ${(100 * wF).toFixed(1)} pts`);
}
console.log(fails ? `LIVEBAR-W48 FAIL (${fails})` : "LIVEBAR-W48 ALL PASS");
process.exit(fails ? 1 : 0);
