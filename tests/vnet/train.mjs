// Train and measure the value network V (tests/vnet/vnet.js) on featurised data (tests/vnet/feats.mjs).
//   node tests/vnet/train.mjs <feats.json> [--model gbm|mlp|leaf] [--set leaf|all] [--folds 5] [--oof <out.json>] [--write] [gbm/mlp options]
// Cross-validation holds out WHOLE GAMES (fold = hash of the game key). Reported on the held-out folds, against the W label (in points of win
// chance, every seat of every position): RMSE, the RMSE with the label's own noise taken out (sqrt(MSE - mean se^2)), the correlation; by
// variant group and by phase (set-up; then the leader's progress to the target: early < 50%, mid < 75%, late). --oof writes the held-out
// predictions (for the blend's residual table). --write trains on everything (the number of trees / epochs: the cross-validated best) and
// writes the model (--out, default tests/vnet/vnet-model.js: not committed) with the residual table (sdV per group x phase, held-out).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
import { flatten, trainGBM, truncGBM, scoreGBM, trainMLP, scoreMLP, probs, hashStr } from "./lib.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const { GBM_MODEL } = await import(U("src/sim/odds/leaf-gbm-model.js")), { GBM_SEA_MODEL } = await import(U("src/sim/odds/leaf-gbm-sea-model.js"));
const { GBM_NAMES, SEA_NAMES, gbmScore } = await import(U("src/sim/odds/leaf-gbm.js"));
const { phaseOf, groupOf } = await import(U("tests/vnet/vnet.js"));
const D0 = JSON.parse(fs.readFileSync(process.argv[2]));
const files = process.argv.slice(3).filter((a, i, A) => !a.startsWith("--") && !(A[i - 1] || "").startsWith("--") && a.endsWith(".json"));
for (const f of files) { const X = JSON.parse(fs.readFileSync(f)); D0.pos.push(...X.pos); }
const names = D0.names, mode = arg("--model", "gbm"), set = arg("--set", "all"), K = +arg("--folds", 5);
const cols = set === "leaf" ? names.map((_, i) => i).filter((i) => i < GBM_NAMES.length + SEA_NAMES.length) : set === "all" ? names.map((_, i) => i) : set.split(",").map((s) => names.indexOf(s));
const P = D0.pos.filter((p) => p.y && p.X.length === p.n);
const iVp = names.indexOf("vp"), iWp = names.indexOf("wp");
for (const p of P) { p.ph = phaseOf(p.set, Math.max(...p.X.map((r) => r[iVp])), p.X[0][iWp]); p.grp = groupOf(p.v, p.n); }
const fold = (p) => hashStr(p.g) % K;
const O = { trees: +arg("--trees", 600), depth: +arg("--depth", 4), lr: +arg("--lr", 0.05), lambda: +arg("--lambda", 2), minH: +arg("--minH", 3), rowSub: +arg("--rowSub", 0.8), colSub: +arg("--colSub", 0.7),
  hidden: (arg("--hidden", "32,16")).split(",").map(Number), epochs: +arg("--epochs", 120), mlr: +arg("--mlr", 0.002), l2: +arg("--l2", 3e-4) };
const pred = new Map();
function fit(tr, va) {
  const Dt = flatten(tr, cols), Dv = va ? flatten(va, cols) : null;
  if (mode === "gbm") { const M = trainGBM(Dt, { ...O, valid: Dv }); return { M, best: M.best, score: (D, k) => scoreGBM(k ? truncGBM(M, k) : M, D) }; }
  const M = trainMLP(Dt, { hidden: O.hidden, epochs: O.epochs, lr: O.mlr, l2: O.l2, valid: Dv }); return { M, best: M.best, score: (D, useBest) => scoreMLP(useBest && M.bestSnap ? M.bestSnap : M, D) };
}
const t0 = Date.now(); const bests = [];
if (mode === "leaf") {
  for (const p of P) { const sea = p.grp === "sea"; const M = sea ? GBM_SEA_MODEL : GBM_MODEL, L = sea ? GBM_NAMES.length + SEA_NAMES.length : GBM_NAMES.length; const s = p.X.map((r) => gbmScore(r.slice(0, L), M)); const mx = Math.max(...s), e = s.map((x) => Math.exp(x - mx)), z = e.reduce((a, b) => a + b, 0); pred.set(p, e.map((x) => x / z)); }
} else {
  for (let k = 0; k < K; k++) {
    const tr = P.filter((p) => fold(p) !== k), va = P.filter((p) => fold(p) === k); if (!va.length) continue;
    const m = fit(tr, va), Dv = flatten(va, cols); bests.push(m.best);
    const s = mode === "gbm" ? m.score(Dv, 0) : m.score(Dv, false), pr = probs(Dv, s);
    va.forEach((p, i) => pred.set(p, Array.from(pr.slice(Dv.gs[i], Dv.gs[i + 1]))));
    process.stderr.write(`fold ${k} train ${tr.length} valid ${va.length} best ${JSON.stringify(m.best)} ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
  }
}
// metrics
function report(sel, lab) {
  let n = 0, se2 = 0, ne = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, ll = 0, abs = 0;
  for (const p of sel) { const v = pred.get(p); if (!v) continue; p.y.forEach((y, q) => { const x = v[q]; n++; se2 += (x - y) ** 2; ne += p.se[q] ** 2; abs += Math.abs(x - y); sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; }); }
  if (!n) return null;
  const mse = se2 / n, noise = ne / n, cov = sxy / n - (sx / n) * (sy / n), r = cov / Math.sqrt((sxx / n - (sx / n) ** 2) * (syy / n - (sy / n) ** 2));
  const out = { lab, pos: sel.length, rmse: 100 * Math.sqrt(mse), rmseNet: 100 * Math.sqrt(Math.max(0, mse - noise)), noise: 100 * Math.sqrt(noise), mae: (100 * abs) / n, r };
  console.log(`${lab.padEnd(18)} pos ${String(sel.length).padStart(5)}  RMSE ${out.rmse.toFixed(2)}  net of label noise ${out.rmseNet.toFixed(2)} (label se ${out.noise.toFixed(2)})  MAE ${out.mae.toFixed(2)}  r ${r.toFixed(3)}`);
  return out;
}
console.log(`model ${mode} set ${set} (${cols.length} features) positions ${P.length} games ${new Set(P.map((p) => p.g)).size}${bests.length ? " best " + JSON.stringify(bests) : ""}`);
const R = { all: report(P, "all") };
for (const gq of ["land", "big", "sea", "fx4"]) R[gq] = report(P.filter((p) => p.grp === gq || (gq === "fx4" && p.v === "fx4")), "grp " + gq);
for (const ph of ["setup", "early", "mid", "late"]) R[ph] = report(P.filter((p) => p.ph === ph), "phase " + ph);
for (const v of [...new Set(P.map((p) => p.v))].sort()) report(P.filter((p) => p.v === v), "variant " + v);
if (arg("--oof")) fs.writeFileSync(arg("--oof"), JSON.stringify(P.map((p) => ({ g: p.g, v: p.v, grp: p.grp, ph: p.ph, n: p.n, y: p.y, se: p.se, V: pred.get(p) }))));
if (process.argv.includes("--write")) {
  // the residual table: sdV per group x phase (held-out, label noise taken out), floors at 1 point
  const tab = {};
  for (const gq of ["land", "big", "sea"]) for (const ph of ["setup", "early", "mid", "late"]) {
    const sel = P.filter((p) => p.grp === gq && p.ph === ph && pred.get(p)); let m = 0, nz = 0, c = 0;
    for (const p of sel) p.y.forEach((y, q) => { m += (pred.get(p)[q] - y) ** 2; nz += p.se[q] ** 2; c++; });
    tab[gq + ":" + ph] = c ? Math.max(0.01, Math.sqrt(Math.max(0, (m - nz) / c))) : 0.1;
  }
  const kBest = mode === "gbm" ? Math.round(bests.reduce((a, b) => a + b.k, 0) / bests.length) : Math.round(bests.reduce((a, b) => a + b.e, 0) / bests.length);
  const Dall = flatten(P, cols);
  let M;
  if (mode === "gbm") M = truncGBM(trainGBM(Dall, { ...O, trees: kBest }), kBest);
  else { const m = trainMLP(Dall, { hidden: O.hidden, epochs: kBest, lr: O.mlr, l2: O.l2 }); M = { mlp: m.mlp, mu: m.mu, sd: m.sd }; }
  // remap feature indices of the trees to the full VN_NAMES row (cols)
  if (mode === "gbm") M.f = M.f.map((c) => (c < 0 ? -1 : cols[c]));
  else if (cols.length !== names.length) throw new Error("MLP --write needs --set all");
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  const out = { ver: arg("--ver", "vn1"), kind: mode, n: P.length, sdV: Object.fromEntries(Object.entries(tab).map(([k, v]) => [k, r6(v)])), ...(mode === "gbm" ? { b: 0, f: M.f, t: M.t.map(r6), r: M.r, root: M.root } : { mlp: M.mlp.map((L) => ({ W: L.W.map((w) => w.map(r6)), b: L.b.map(r6) })), mu: M.mu.map(r6), sd: M.sd.map(r6) }) };
  fs.writeFileSync(path.resolve(arg("--out", path.join(ROOT, "tests/vnet/vnet-model.js"))), `// The value network's model (tests/vnet/vnet.js). Generated by tests/vnet/train.mjs --write: do not edit.\nexport const VNET_MODEL = ${JSON.stringify(out)};\n`);
  console.log("wrote the model", mode, mode === "gbm" ? `${M.root.length} trees, ${M.f.length} nodes` : "", "sdV", JSON.stringify(out.sdV));
}
