// Fit the line smoother's step sizes (src/review/line-smooth.js LS.tau, c) WITHOUT a reference: W lines of the same games under two
// independent seeds (A, B). For a smoother s, E[(s(A) - W_B)^2] = E[(s(A) - truth)^2] + E[noise_B^2]: the second term does not depend on s,
// and is estimated without bias by W_B's own se^2, so  RMSE(s vs truth) ~ sqrt(mean (s(A) - W_B)^2 - mean se_B^2)  (both directions).
//   node tests/vnet/tune-smooth.mjs <dir> [--grid]      dir: line files L_<game>_<seed>.json (scratchpad line.mjs format: { recs, al, W: { i: { v, o } } })
// Prints the raw line's and the smoother's estimated RMSE (points), by phase of the game (set-up / rounds 1-5 / 6-12 / later).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const { wUnpack, wStats } = await import(U("src/sim/index.js"));
const { smoothLine, lineKinds, LS } = await import(U("src/review/line-smooth.js"));
const dir = process.argv[2], files = fs.readdirSync(dir).filter((f) => /^L_.*_\d+\.json$/.test(f));
const games = new Map(); for (const f of files) { const [, gm, s] = f.match(/^L_(.*)_(\d+)\.json$/); if (!games.has(gm)) games.set(gm, []); games.get(gm).push(path.join(dir, f)); }
const data = [];
for (const [gm, fs2] of games) {
  if (fs2.length < 2) continue;
  const R = fs2.slice(0, 2).map((f) => JSON.parse(fs.readFileSync(f))), keys = Object.keys(R[0].W).map(Number).sort((a, b) => a - b).filter((i) => R[1].W[i]);
  const n = R[0].W[keys[0]].v.length, kinds = lineKinds(R[0].recs, keys);
  const E = R.map((X) => keys.map((i) => { const e = X.W[i], W = wUnpack(e.o, n); return W.length ? { ...wStats(W, n), F: W.length } : null; }));
  const ph = keys.map((i) => { const r = R[0].recs[i]; return r?.k === "setup" ? "setup" : r.t <= 5 ? "r1-5" : r.t <= 12 ? "r6-12" : "r13+"; });
  data.push({ gm, n, kinds, E, ph, fin: null });
}
function score(o) {
  const acc = {}; const put = (k, d2, nz) => { const a = (acc[k] ??= { n: 0, s: 0, z: 0 }); a.n++; a.s += d2; a.z += nz; };
  for (const d of data) for (const [a, b] of [[0, 1], [1, 0]]) {
    const S = o ? smoothLine(d.E[a], d.kinds, d.n, null, null, o) : d.E[a].map((e) => e && e.v);
    d.E[b].forEach((eb, k) => { if (!eb || !S[k]) return; for (let q = 0; q < d.n; q++) { const d2 = (S[k][q] - eb.v[q]) ** 2, nz = eb.se[q] ** 2; put("all", d2, nz); put(d.ph[k], d2, nz); } });
  }
  return Object.fromEntries(Object.entries(acc).map(([k, a]) => [k, 100 * Math.sqrt(Math.max(0, (a.s - a.z) / a.n))]));
}
const fmt = (r) => Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(2)}`).join("  ");
console.log(`games ${data.length}  raw W: ${fmt(score(null))}`);
console.log(`LS (${JSON.stringify(LS.tau)}, c ${LS.c}): ${fmt(score(LS))}`);
if (process.argv.includes("--grid")) {
  const rows = [];
  for (const tc of [0.02, 0.03, 0.04]) for (const td of [0.02, 0.03, 0.04]) for (const ts of [0.1]) for (const L of [1.5, 2, 3]) for (const c of [1, 1.25, 1.6, 2]) {
    const o = { ...LS, tau: { chance: tc, decision: td, setup: ts, chanceL: tc * L, decisionL: td * L }, c }; rows.push({ o, r: score(o) });
  }
  rows.sort((x, y) => x.r.all - y.r.all);
  for (const x of rows.slice(0, 8)) console.log(`tau ${JSON.stringify(x.o.tau)} c ${x.o.c}: ${fmt(x.r)}`);
}
