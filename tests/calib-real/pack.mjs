// Packs the raw collect.mjs output (S/calibreal/raw/*.jsonl, ~MBs) into the small stored data set tests/calib-real/data/calib-real.json.gz that
// run.mjs reads: per game the variant, seed, seat classes, winner, rounds and per sampled position the predictions of every method as
// integers in 1/10000 (today, w, and on the --mmB games tB / wB = the same two with the strongest rule bot told to them as a Beginner).
//   node tests/calib-real/pack.mjs --raw <raw dir> [--omni <raw dir of collect.mjs --omni>] [--out tests/calib-real/data/calib-real.json.gz]
// --omni: W valued from the true hidden cards (no sampling) is merged into the matching positions as entry 10 (wO), with a check that the
// replayed game is the same game (seats, winner, rounds, positions).
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib"; import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const raw = arg("--raw"), out = arg("--out", path.join(HERE, "data/calib-real.json.gz"));
export const TAGS = ["setup", "r5", "r10", "r15", "r20", "last"];
const I = (x) => (x ? x.v.map((p) => Math.round(p * 1e4)) : null);
const N2 = (x) => (x ? Math.round(x.se.reduce((a, e) => a + e * e, 0) * 1e6) : -1); // the estimate's own Monte Carlo variance, summed over seats (1e-6)
const games = [], seen = new Set(); let wid = null, cpu = [];
for (const f of fs.readdirSync(raw).filter((f) => f.endsWith(".jsonl") && f !== "cpu.jsonl").sort()) {
  for (const l of fs.readFileSync(path.join(raw, f), "utf8").split("\n")) {
    if (!l.trim()) continue;
    const x = JSON.parse(l), id = x.v + ":" + x.seed;
    if (seen.has(id)) continue; seen.add(id); wid = x.W_ID;
    if (x.winner == null) { games.push({ v: x.v, s: x.seed, n: x.n, c: x.cls.join(""), b: x.seats, win: null, r: x.rounds, p: [] }); continue; }
    games.push({ v: x.v, s: x.seed, n: x.n, c: x.cls.join(""), b: x.seats, win: x.winner, r: x.rounds,
      p: x.pos.map((p) => [TAGS.indexOf(p.tag), p.pid, I(p.today), I(p.w), I(p.tB), I(p.wB), p.mmSeat ?? -1, p.w.F, N2(p.today), N2(p.w), null, I(p.wP)]) });
  }
}
if (arg("--omni")) { // merge wO
  const od = arg("--omni"), byId = new Map(games.map((g) => [g.v + ":" + g.s, g])); let m = 0;
  for (const f of fs.readdirSync(od).filter((f) => f.endsWith(".jsonl") && f !== "cpu.jsonl").sort()) for (const l of fs.readFileSync(path.join(od, f), "utf8").split("\n")) {
    if (!l.trim()) continue;
    const x = JSON.parse(l), G = byId.get(x.v + ":" + x.seed);
    if (!G || G.win !== x.winner || G.r !== x.rounds || G.b.join() !== x.seats.join() || G.p.length !== x.pos.length || x.pos.some((p, i) => TAGS.indexOf(p.tag) !== G.p[i][0] || p.pid !== G.p[i][1])) throw new Error("omni: not the same game " + x.v + ":" + x.seed);
    x.pos.forEach((p, i) => { G.p[i][10] = I(p.wO); }); m++;
  }
  console.log(`omni: ${m} games merged (replayed games identical)`);
  if (fs.existsSync(path.join(od, "cpu.jsonl"))) { const c = fs.readFileSync(path.join(od, "cpu.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)); var cpuOmni = { shards: c.length, games: c.reduce((a, x) => a + x.n, 0), cpuS: +c.reduce((a, x) => a + x.userS + x.sysS, 0).toFixed(0) }; }
}
if (fs.existsSync(path.join(raw, "cpu.jsonl"))) cpu = fs.readFileSync(path.join(raw, "cpu.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const sum = (k) => +cpu.reduce((a, c) => a + c[k], 0).toFixed(0);
const meta = { cpuOmni: typeof cpuOmni !== "undefined" ? cpuOmni : null, W_ID: wid, today: "src/review/step-mc.js valueAt, 25 futures, 7 turn ends, gbm leaf (v2.0.39 line value)", tags: TAGS,
  pos: "[tag, seat to move, today, w, tB, wB, mismatch seat, W futures, today MC variance, W MC variance, wO (W from the true hidden cards; --omni games only), wP (W with every hand sampled, view \"public\"; collect.mjs --public only)]; probabilities in 1/10000, variances (sum over seats of se^2) in 1e-6",
  cpu: { shards: cpu.length, userS: sum("userS"), sysS: sum("sysS"), wallSumS: sum("wallS"), byVariant: Object.fromEntries([...new Set(cpu.map((c) => c.variant))].map((v) => [v, +cpu.filter((c) => c.variant === v).reduce((a, c) => a + c.userS + c.sysS, 0).toFixed(0)])) } };
fs.mkdirSync(path.dirname(out), { recursive: true });
const buf = zlib.gzipSync(JSON.stringify({ meta, games }), { level: 9 });
fs.writeFileSync(out, buf);
console.log(`${games.length} games, ${games.reduce((a, g) => a + g.p.length, 0)} positions -> ${out} (${(buf.length / 1024).toFixed(0)} KB)`);
