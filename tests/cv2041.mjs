// v2.0.41 unit tests of W's control variate (src/sim/mc/cv.js, src/sim/mc/w.js "cv"). Node, headless engine.
//   node tests/cv2041.mjs        (exit 1 on any failure)
// (1) the hooks do not change a future: the winners with and without the control variate are the same, future by future (classic 4, Seafarers,
//     5-6 players, Random shape); (2) every future's seats sum to 1; (3) unbiased: the mean correction over many futures is 0 within its
//     standard error, at an early and a late position; (4) each roll's luck has mean 0 over the 36 dice outcomes (exact, by construction);
//     (5) pack / unpack: the stored string gives back the rows exactly, the old one-digit strings still unpack, wCount counts futures;
//     (6) it helps: the variance of a future's score falls on classic positions (s1: ratio < 0.95).
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const { bootCore } = await import(U("src/sim/node.js"));
const S = await import(U("src/sim/index.js"));
const { unpackRecs } = await import(U("src/review/pack.js"));
const { W_MC, W_ID, wAt, wPack, wUnpack, wCount, wStats, makeCV, CV_MODEL, cvGroup } = S;
let fails = 0;
const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x !== "" ? "  (" + x + ")" : ""}`); if (!ok) fails++; };
const g = bootCore();
const calib = (f) => { const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "tests/evals/calib199", f)))); return { recs: unpackRecs(E.rv.recs), base: E.rv.base }; };
const fixture = (f) => { const E = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/board2010", f + ".json"))); return { recs: unpackRecs(E.rv.recs), base: E.rv.base }; };
const C1 = calib("s1-beginner+simple+intermediate-learner-p10.json.gz"), SEA = fixture("sea"), SHAPE = fixture("shape"), SIX = fixture("six");
const at = (X, i) => { const r = X.recs[i]; return { st: r.st, trk: r.trk, ts: r.ts, pid: r.pid }; };
const mid = (X) => { const k = X.recs.findIndex((r, i) => i > X.recs.length / 3 && r && r.k === "roll"); return k >= 0 ? k : Math.floor(X.recs.length / 3); };
console.log("W_ID", W_ID, "cv", W_MC.cv, "groups", Object.keys(CV_MODEL).filter((k) => k !== "ver").join(","));
check(!!W_MC.cv && W_ID.includes(W_MC.cv), "the control variate is on and named in W_ID");

// (1) + (2)
for (const [name, X] of [["classic", C1], ["sea", SEA], ["shape", SHAPE], ["six", SIX]]) {
  const i = mid(X), a = wAt(g, X.base, at(X, i), { F: 12 }), b = wAt(g, X.base, at(X, i), { F: 12, cv: false });
  check(a.y.join("") === b.y.join(""), `${name}: the same winners with and without the control variate`, `${cvGroup(g)} ${a.y.join("")}`);
  check(!!a.z && a.W.every((w) => Math.abs(w.reduce((s, x) => s + x, 0) - 1) < 1e-9), `${name}: every future's seats sum to 1`);
}
// (3) unbiased: E[z] = 0 (paired: the same futures, so mean(z) is exactly W(cv) - W(plain))
for (const [lab, i] of [["early", 2], ["late", Math.floor(C1.recs.length * 0.75)]]) {
  const a = wAt(g, C1.base, at(C1, i), { F: 160 }), n = a.v.length;
  let worst = 0; for (let q = 0; q < n; q++) { const z = a.z.map((r) => r[q]), m = z.reduce((s, x) => s + x, 0) / z.length, sd = Math.sqrt(z.reduce((s, x) => s + (x - m) ** 2, 0) / (z.length - 1)); worst = Math.max(worst, Math.abs(m) / (sd / Math.sqrt(z.length) || 1)); }
  check(worst < 3.5, `${lab}: the mean correction is 0 within its standard error (160 futures)`, `max |mean|/se ${worst.toFixed(2)}`);
}
// (4) a roll's luck has mean 0 over the dice: the features of every outcome weighted by ways/36 minus the expectation
{
  S.loadForW(g, C1.base, at(C1, mid(C1)));
  const cv = makeCV(g), keep = g.executeRollPhase; cv.install(); cv.begin();
  const P36 = [0, 0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1].map((x) => x / 36), Xs = [];
  const st = S.capture(g);
  for (let t = 2; t <= 12; t++) { S.reinstate(g, st); cv.begin(); g.diceResult = null; const own = g.rollDice; g.rollDice = () => ({ total: t, d1: Math.min(6, t - 1), d2: t - Math.min(6, t - 1) }); g.phase = "pre_roll"; try { g.executeRollPhase(g.currentPlayer); } catch (e) { /* (a 7 asks for the robber: the features were taken before) */ } g.rollDice = own; Xs.push([t, cv.X.map((x) => Array.from(x))]); }
  cv.uninstall(); S.reinstate(g, st);
  let worst = 0; for (let q = 0; q < Xs[0][1].length; q++) for (let k = 0; k < 66; k++) { const m = Xs.reduce((s, [t, X]) => s + P36[t] * X[q][k], 0); worst = Math.max(worst, Math.abs(m)); }
  check(worst < 1e-9 && g.executeRollPhase === keep, "a roll's luck features have mean 0 over the 36 outcomes; the hooks come off", worst.toExponential(1));
}
// (5) pack / unpack
{
  const a = wAt(g, C1.base, at(C1, 40), { F: 10 }), s = wPack(a), R = wUnpack(s, a.v.length);
  const err = Math.max(...R.flatMap((r, j) => r.map((x, q) => Math.abs(x - a.W[j][q]))));
  check(wCount(s) === 10 && R.length === 10 && err <= 1e-9 && R.every((r) => Math.abs(r.reduce((x, y) => x + y, 0) - 1) < 1e-12), "pack / unpack: the rows come back exactly (W uses the stored corrections), each sums to 1", `${s.length} chars, err ${err.toExponential(1)}`);
  check(wCount("0123") === 4 && JSON.stringify(wUnpack("10", 3)) === JSON.stringify([[0, 1, 0], [1, 0, 0]]), "an old string (winner digits) still unpacks");
  const st = wStats(R, a.v.length); check(st.v.every((x, q) => Math.abs(x - a.v[q]) < 1e-4), "the stored rows give the same W");
}
// (6) it helps on classic positions: var(y - z) < var(y)
{
  let v0 = 0, v1 = 0;
  for (let i = 10; i < C1.recs.length; i += 40) { const a = wAt(g, C1.base, at(C1, i), { F: 48 }); if (!a.z) continue; const n = a.v.length; for (let q = 0; q < n; q++) { const y = a.y.map((c) => (c === q ? 1 : 0)), w = a.W.map((r) => r[q]); v0 += wStats(y.map((x) => [x]), 1).se[0] ** 2; v1 += wStats(w.map((x) => [x]), 1).se[0] ** 2; } }
  check(v1 < 0.95 * v0, "the control variate lowers the variance (s1, every 40th position, 48 futures)", `ratio ${(v1 / v0).toFixed(3)}`);
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
