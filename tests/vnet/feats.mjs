// Features of the value network's data (tests/vnet/gen.mjs files): node tests/vnet/feats.mjs <out.json> <data files...>
// Every position is loaded as W loads it (loadForW: a person's seat plays the reference player) and featurised (odds/vnet.js vnetFeatures).
// DV=1: the decider-view features (vnetFeatures dv: the other seats hold their expected hidden cards).
// Output: { names, pos: [{ g (game key), v, src, n, t, set, ph, me, y (W label), se, X (rows, 4 decimals) }] }.
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const { bootCore } = await import(U("src/sim/node.js"));
const SIM = await import(U("src/sim/index.js"));
const { vnetFeatures, VN_NAMES } = await import(U("tests/vnet/vnet.js"));
const g = bootCore(); if (!g.canvas) g.canvas = { style: {} };
const [out, ...files] = process.argv.slice(2);
const bases = new Map();
const baseOf = (fx) => { if (!bases.has(fx)) { const f = path.join(ROOT, "tests/evals/calib199", fx + ".json.gz"); bases.set(fx, JSON.parse(zlib.gunzipSync(fs.readFileSync(f))).rv.base); } return bases.get(fx); };
const r4 = (x) => Math.round(x * 1e4) / 1e4, pos = [];
for (const f of files) for (const l of fs.readFileSync(f, "utf8").split("\n")) {
  if (!l) continue; const d = JSON.parse(l);
  SIM.loadForW(g, d.src === "fx" ? baseOf(d.fx) : null, d.rec);
  const X = vnetFeatures(g, d.me, { dv: process.env.DV === "1" });
  pos.push({ g: d.src === "fx" ? "fx:" + d.fx : d.v + ":" + d.seed, v: d.v, src: d.src, n: d.n, t: d.t, set: d.set, ph: d.ph, me: d.me, y: d.w.v, se: d.w.se, X: X.map((r) => r.map(r4)) });
}
fs.writeFileSync(out, JSON.stringify({ names: VN_NAMES, pos }));
console.log(out, pos.length);
process.exit(0);
