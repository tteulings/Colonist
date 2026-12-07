// Training data of W's control variate (src/sim/mc/cv.js): positions of seeded bot-vs-bot games, and for every position F futures of W
// (wAt, the review's view and streams) with, per future, the winner and every seat's raw control-variate features (cv.js X, CV_K columns).
//   node tests/cv/gen.mjs --variant c4 --from 9001 --n 20 --out <file.jsonl> [--F 32] [--every 2]
//   node tests/cv/gen.mjs --fixture <review fixture .json(.gz)> --stride 4 --out <file.jsonl> [--F 32]
// Variants as tests/calib-real/collect.mjs (c4 c3 c56 lake shape sea rsea), seats: one strong, one weak, the rest any rule bot. A game's
// positions: every `every`-th round start after the set-up, plus the set-up's last position. Seeds 9001.. (calib-real uses 1..2000: the
// calibration games are not training games). One JSON line per position: { v, seed, n, t, grp, rows: [{ y, X: [n][CV_K] (3 decimals) }] }.
// The default data set (tests/cv/README.md): run.sh.
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const { bootCore } = await import(U("src/sim/node.js"));
const SIM = await import(U("src/sim/index.js"));
const g = bootCore(), P = SIM.presetStrategies();
if (!g.canvas) g.canvas = { style: {} }; // (a 5-6 player game's build window touches the canvas when it ends a window it took for a person; headless: a stub)
const VARIANTS = {
  c4: { board: "island", seats: () => 4 }, c3: { board: "island", seats: () => 3 }, c56: { board: "island", seats: (s) => (s % 2 ? 5 : 6) },
  lake: { board: "lake", seats: () => 4 }, shape: { board: "shape", seats: () => 4 }, sea: { board: "seafarers", seats: () => 4 }, rsea: { board: "randsea", seats: () => 4 },
};
const STRONG = ["expert", "builder"], ALL = ["expert", "builder", "intermediate", "trader", "shark", "simple", "beginner"], WEAK = ["simple", "beginner"];
function lineup(seed, n) {
  const r = SIM.mulberry32((seed * 2654435761) >>> 0), pick = (a) => a[Math.floor(r() * a.length)];
  const s = [pick(STRONG), pick(WEAK)]; while (s.length < n) s.push(pick(ALL));
  for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}
function play(vid, seed, every) {
  const v = VARIANTS[vid], n = v.seats(seed), seats = lineup(seed, n), strategies = seats.map((k) => ({ ...P[k] }));
  const engine = SIM.startLabGame(g, strategies, { seed, players: n, board: v.board }), bots = strategies.map((st) => SIM.botForStrategy(st)), host = SIM.newHost({ seed });
  const starts = []; let key = "";
  for (;;) {
    const r = SIM.runSync(engine, bots, { host, until: () => g.phase === "pre_roll" && !g.setupPhase && `${g.turn}:${g.currentPlayerIndex}` !== key });
    if (r.done) break;
    key = `${g.turn}:${g.currentPlayerIndex}`;
    if (g.currentPlayerIndex === 0 && (g.turn === 1 || g.turn % every === 0)) starts.push({ t: g.turn, rec: { st: JSON.stringify(g.serializeState()), trk: g._aiTrkOut(), ts: g.turnSerial || 0, pid: g.currentPlayerIndex } });
  }
  engine.release(); g.players.forEach((p) => { p.agent = null; });
  return { n, starts };
}
const F = +arg("--F", 32), out = arg("--out"), fd = fs.openSync(out, "w");
const r3 = (x) => Math.round(x * 1000) / 1000;
function valuePos(meta, base, rec) {
  const rows = [];
  SIM.wAt(g, base, rec, { F, cvTap: (X, y) => rows.push({ y: y.indexOf(1), X: X.map((x) => x.map(r3)) }) });
  if (rows.length) fs.writeSync(fd, JSON.stringify({ ...meta, n: g.players.length, grp: SIM.cvGroup(g), rows }) + "\n");
}
if (arg("--fixture")) {
  const fx = arg("--fixture"), E = JSON.parse(fx.endsWith(".gz") ? zlib.gunzipSync(fs.readFileSync(fx)) : fs.readFileSync(fx, "utf8"));
  const { unpackRecs } = await import(U("src/review/pack.js")), { aliasOf } = await import(U("src/review/ledger.js"));
  const recs = unpackRecs(E.rv.recs), al = aliasOf(recs), stride = +arg("--stride", 4);
  for (let i = 0; i < recs.length; i += stride) { if (al[i] !== i) continue; const r = recs[i]; valuePos({ v: "fx", fx: path.basename(fx), i, t: r.t }, E.rv.base, { st: r.st, trk: r.trk, ts: r.ts, pid: r.pid }); }
} else {
  const vid = arg("--variant", "c4"), from = +arg("--from", 9001), N = +arg("--n", 1), every = +arg("--every", 2);
  for (let seed = from; seed < from + N; seed++) { const G = play(vid, seed, every); for (const s of G.starts) valuePos({ v: vid, seed, t: s.t }, null, s.rec); }
}
fs.closeSync(fd);
process.exit(0);
