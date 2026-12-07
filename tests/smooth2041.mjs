// v2.0.41 the line smoother (src/review/line-smooth.js) and the ledger reading it (src/review/ledger.js led.v / led.vRaw). Pure, fast.
//   node tests/smooth2041.mjs
import { smoothSeat, smoothLine, stepKind, eventTaus, LS } from "../src/review/line-smooth.js";
import { makeLedger } from "../src/review/ledger.js";
import { W_ID, wPack } from "../src/sim/index.js";
let fails = 0;
const check = (ok, name, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? "  (" + extra + ")" : ""}`); if (!ok) fails++; };
const close = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// (1) a constant line stays constant; a precise observation is kept; the seats stay on the simplex
{
  const N = 30, n = 3, E = Array.from({ length: N }, () => ({ v: [0.5, 0.3, 0.2], se: [0.04, 0.04, 0.04], F: 48 })), kinds = Array(N).fill("decision");
  const S = smoothLine(E, kinds, n);
  check(S.every((v) => v.every((x, q) => close(x, E[0].v[q], 1e-9))), "(1) a constant line is unchanged");
  const E2 = E.map((e, k) => (k === 10 ? { v: [0.9, 0.05, 0.05], se: [1e-6, 1e-6, 1e-6], F: 1e9 } : e)), S2 = smoothLine(E2, kinds, n);
  check(S2[10].every((x, q) => close(x, E2[10].v[q], 1e-4)) && S2.every((v) => close(v.reduce((a, b) => a + b, 0), 1, 1e-12)), "    an exact observation is kept; every position sums to 1", `pos 10 ${S2[10].map((x) => x.toFixed(4))}`);
}
// (2) noise goes down, a real jump is followed: a random walk with a jump, observed with W-like noise
{
  const r = rng(7), N = 200, truth = []; let u = 0.3; for (let k = 0; k < N; k++) { if (k === 100) u += 0.25; else u += (r() - 0.5) * 0.04; u = Math.min(0.95, Math.max(0.05, u)); truth.push(u); }
  const sd = 0.035, obs = truth.map((x) => x + sd * Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()));
  const s = smoothSeat(obs, Array(N).fill(sd), Array(N).fill("chance"), null, LS);
  const rm = (a) => Math.sqrt(a.reduce((x, y, k) => x + (y - truth[k]) ** 2, 0) / N);
  check(rm(s) < 0.75 * rm(obs) && Math.abs(s[105] - truth[105]) < 0.06, "(2) smoothing: less error than the raw line, a real jump followed", `rmse raw ${(100 * rm(obs)).toFixed(2)} smooth ${(100 * rm(s)).toFixed(2)} pts; after the jump ${(100 * s[105]).toFixed(1)} vs ${(100 * truth[105]).toFixed(1)}`);
}
// (3) missing positions are carried; kinds
{
  const E = [{ v: [0.6, 0.4], se: [0.03, 0.03], F: 40 }, null, null, { v: [0.4, 0.6], se: [0.03, 0.03], F: 40 }], S = smoothLine(E, ["decision", "decision", "decision", "decision"], 2);
  check(S[1][0] < S[0][0] && S[1][0] > S[3][0] && S.every((v) => close(v[0] + v[1], 1)), "(3) a position without W lies between its neighbours");
  check(stepKind("roll") === "event" && stepKind("discard") === "event" && stepKind("play") === "event" && stepKind("robber", true) === "eventL" && stepKind("buy") === "chance" && stepKind("setup") === "setup" && stepKind("build") === "decision" && stepKind("end") === "decision", "    step kinds (events: roll / turn / robber / discard / play; chance: buy)");
}
// (3b) a jump at a known event (a roll) is kept on its step; the same jump at a decision step is spread (the smoother's prior)
{
  const r = rng(5), N = 60, n = 2, E = []; for (let k = 0; k < N; k++) { const u = k <= 30 ? 0.3 : 0.55, a = Math.min(0.97, Math.max(0.03, u + 0.03 * (r() - 0.5))); E.push({ v: [a, 1 - a], se: [0.03, 0.03], F: 48 }); }
  const kE = Array(N).fill("decision"); kE[30] = "event"; const kD = Array(N).fill("decision");
  const tE = eventTaus(E, kE, n, LS), sE = smoothLine(E, kE, n), sD = smoothLine(E, kD, n), jE = sE[31][0] - sE[30][0], jD = sD[31][0] - sD[30][0];
  check(typeof tE[30] === "number" && tE[30] > 0.15 && jE > 0.18 && jE > 2 * jD && sE[29][0] < 0.36, "(3b) a jump at an event stays on its step (adaptive tau); at a decision it is spread", `event tau ${tE[30].toFixed(3)}, step ${(100 * jE).toFixed(1)} vs ${(100 * jD).toFixed(1)} pts; before it ${(100 * sE[29][0]).toFixed(1)}`);
}
// (4) the ledger in W mode reads the smoothed line; vRaw the stored W; steps telescope; the result after the last record
{
  const r = rng(11), n = 2, N = 40, recs = [], res = {};
  for (let i = 0; i < N; i++) {
    recs.push({ k: i % 4 === 0 ? "roll" : "build", pid: i % 2, t: 1 + Math.floor(i / 8), st: `s${i}`, trk: null, ts: i });
    const W = Array.from({ length: 32 }, () => { const w = r() < 0.5 + i / 100 ? 0 : 1; return [w === 0 ? 1 : 0, w]; });
    const v = [W.reduce((a, x) => a + x[0], 0) / 32]; v.push(1 - v[0]);
    const se = v.map((p) => Math.sqrt((p * (1 - p)) / 31));
    res[`w:${i}`] = { k: "w", id: W_ID, F: 32, v, se, o: wPack({ W, y: W.map((x) => x.indexOf(1)) }) };
  }
  const led = makeLedger({ recs, n, winner: 0, res, mode: "w" });
  let sum = [0, 0]; for (let i = 0; i < N; i++) { const s = led.step(i); s.d.forEach((x, q) => (sum[q] += x)); }
  const v0 = led.v(0), vN = led.v(N), raw = led.vRaw(5);
  check(led.mode === "w" && raw.every((x, q) => x === res["w:5"].v[q]) && !led.v(5).every((x, q) => x === raw[q]) && sum.every((x, q) => close(x, vN[q] - v0[q], 1e-9)) && vN[0] === 1, "(4) ledger: led.v smoothed, led.vRaw as stored, steps telescope to the result",
    `pos 5 raw ${raw.map((x) => x.toFixed(3))} smoothed ${led.v(5).map((x) => x.toFixed(3))}`);
  const keep = LS.on; LS.on = false; const led2 = makeLedger({ recs, n, winner: 0, res, mode: "w" }); const same = led2.v(5).every((x, q) => x === res["w:5"].v[q]); LS.on = keep;
  check(same, "    LS.on = false: the line is W as measured");
}
console.log(fails ? `SMOOTH2041 FAIL (${fails})` : "SMOOTH2041 ALL PASS");
process.exit(fails ? 1 : 0);
