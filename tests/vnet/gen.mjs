// Training data of the value network V (tests/vnet/vnet.js): positions of games, each labelled with a HIGH-BUDGET W (src/sim/mc/w.js:
// the review's estimator, its view, streams and control variate, a fixed F futures, default 256, label seed 4242 so the labels share no
// futures with the review's seed 131 or the measurement seeds), with W's per-seat standard error (the label noise).
//   node tests/vnet/gen.mjs --variant c4 --from 20001 --n 10 --out <file.jsonl> [--F 256] [--k 8]
//   node tests/vnet/gen.mjs --fixture <review fixture .json(.gz)> --k 24 --out <file.jsonl> [--F 256]
// Games (--variant): seeded bot-vs-bot games of every board of the variant registry and seat count: c3, c4, c56 (5 or 6 seats), lake,
// isthmus, shape (Random shape), sea (Seafarers, 3 or 4 seats), rsea (Random Seafarers, 3 or 4 seats); seats as tests/calib-real/collect.mjs
// (one strong, one weak, the rest any rule bot, shuffled); a classic game has a 1 in 6 chance of an 8 or 12 point target. Positions: k host
// steps of the game drawn at random (every kind of decision: the set-up, before a roll, the main phase, the robber), so every phase of a game
// is in the data as often as it is in a review's line. The reader: with chance 0.6 one seat is a person (isHuman in the record: W's futures
// play the reference player for it, as the review does for the person at the table) and the decider (W's view: whose cards stay true) is that
// seat, else a random seat. Seeds 20001.. (calib-real uses 1..2000, the control variate's data 9001..).
// Fixtures (--fixture): k distinct positions of a reviewed game drawn at random, the decider seat 0 (the person, as the review's line).
// One JSON line per position: { src, v (variant), seed | fx, i, n, wp, t (round), set (set-up), ph (phase), me, rec { st, trk, ts, pid },
// w: { v, se, F, ms } }.
import fs from "node:fs"; import path from "node:path"; import zlib from "node:zlib"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const { bootCore } = await import(U("src/sim/node.js"));
const SIM = await import(U("src/sim/index.js"));
const g = bootCore(), P = SIM.presetStrategies();
if (!g.canvas) g.canvas = { style: {} };
export const VARIANTS = {
  c4: { board: "island", seats: () => 4 }, c3: { board: "island", seats: () => 3 }, c56: { board: "island", seats: (s) => (s % 2 ? 5 : 6) },
  lake: { board: "lake", seats: () => 4 }, isthmus: { board: "isthmus", seats: () => 4 }, shape: { board: "shape", seats: () => 4 },
  sea: { board: "seafarers", seats: (s) => (s % 3 ? 4 : 3) }, rsea: { board: "randsea", seats: (s) => (s % 3 ? 4 : 3) },
};
const STRONG = ["expert", "builder"], ALL = ["expert", "builder", "intermediate", "trader", "shark", "simple", "beginner"], WEAK = ["simple", "beginner"];
function lineup(r, n) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const s = [pick(STRONG), pick(WEAK)]; while (s.length < n) s.push(pick(ALL));
  for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const F = +arg("--F", 256), K = +arg("--k", 8), SEED = +arg("--seed", 4242), out = arg("--out"), fd = fs.openSync(out, "a");
const phOf = (st) => (st.setupPhase ? "setup" : st.pendingAction === "robber" || st.robberContext ? "robber" : st.phase);
function label(meta, base, rec, me) {
  const x = SIM.wAt(g, base, rec, { F, seed: SEED, me });
  const st = JSON.parse(rec.st);
  fs.writeSync(fd, JSON.stringify({ ...meta, n: x.v.length, wp: g.winPoints, t: st.turn | 0, set: st.setupPhase ? 1 : 0, ph: phOf(st), me, rec, w: { v: x.v.map(r4), se: x.se.map(r4), F: x.F, ms: Math.round(x.ms), cap: x.capped } }) + "\n");
}
function play(vid, seed) {
  const v = VARIANTS[vid], n = v.seats(seed), r = SIM.mulberry32((seed * 2654435761) >>> 0), seats = lineup(r, n), strategies = seats.map((k) => ({ ...P[k] }));
  const wp = v.board === "island" && r() < 1 / 6 ? (r() < 0.5 ? 8 : 12) : null;
  const keep = Object.getOwnPropertyDescriptor(g, "_labSettings");
  if (wp) { const base = g._labSettings.bind(g); g._labSettings = (o) => ({ ...base(o), winPoints: wp }); }
  let engine;
  try { engine = SIM.startLabGame(g, strategies, { seed, players: n, board: v.board }); } finally { if (keep) Object.defineProperty(g, "_labSettings", keep); else delete g._labSettings; }
  const bots = strategies.map((st) => SIM.botForStrategy(st)), host = SIM.newHost({ seed });
  const steps = [];
  const res = SIM.runSync(engine, bots, { host, until: () => { if (!g.winner) steps.push({ st: JSON.stringify(g.serializeState()), trk: g._aiTrkOut(), ts: g.turnSerial || 0, pid: g.currentPlayerIndex }); return false; } });
  engine.release(); g.players.forEach((p) => { p.agent = null; });
  // k steps at random (distinct), in game order
  const pickI = new Set(); while (pickI.size < Math.min(K, steps.length)) pickI.add(Math.floor(r() * steps.length));
  const hum = r() < 0.6 ? Math.floor(r() * n) : -1, me = hum >= 0 ? hum : Math.floor(r() * n);
  return { n, seats, wp, winner: res.winner, nSteps: steps.length, me, hum, recs: [...pickI].sort((a, b) => a - b).map((i) => ({ i, rec: steps[i] })) };
}
if (arg("--fixture")) {
  const fx = arg("--fixture"), E = JSON.parse(fx.endsWith(".gz") ? zlib.gunzipSync(fs.readFileSync(fx)) : fs.readFileSync(fx, "utf8"));
  const { unpackRecs } = await import(U("src/review/pack.js")), { aliasOf } = await import(U("src/review/ledger.js"));
  const recs = unpackRecs(E.rv.recs), al = aliasOf(recs), name = path.basename(fx).replace(/\.json(\.gz)?$/, "");
  const ids = recs.map((r, i) => i).filter((i) => recs[i] && al[i] === i), r = SIM.mulberry32(SIM.hash32 ? SIM.hash32(name) : 7);
  const pickI = new Set(); while (pickI.size < Math.min(K, ids.length)) pickI.add(ids[Math.floor(r() * ids.length)]);
  for (const i of [...pickI].sort((a, b) => a - b)) { const x = recs[i]; label({ src: "fx", v: "fx4", fx: name, i, winner: E.calib?.winner ?? E.meta?.winner }, E.rv.base, { st: x.st, trk: x.trk, ts: x.ts, pid: x.pid }, 0); }
} else {
  const vid = arg("--variant", "c4"), from = +arg("--from", 20001), N = +arg("--n", 1);
  if (!VARIANTS[vid]) throw new Error("unknown variant " + vid);
  for (let seed = from; seed < from + N; seed++) {
    const G = play(vid, seed);
    for (const { i, rec } of G.recs) {
      const st = JSON.parse(rec.st); if (G.hum >= 0) { st.players[G.hum].isHuman = true; rec.st = JSON.stringify(st); }
      try { label({ src: "bot", v: vid, seed, i, steps: G.nSteps, seats: G.seats, hum: G.hum, winner: G.winner }, null, rec, G.me); } catch (e) { process.stderr.write(`skip ${vid} ${seed} ${i}: ${e.message}\n`); }
    }
  }
}
fs.closeSync(fd);
process.exit(0);
