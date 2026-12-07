// Calibration against REAL outcomes (calib-real): play seeded bot-vs-bot games through the package (src/sim/index.js startLabGame + the
// bot host), keep the position at sampled turn starts, then value every kept position with
//   today = the v2.0.39 line value (src/review/step-mc.js valueAt: 25 futures, 7 turn ends, gbm leaf), and
//   w     = the package's estimator W (src/sim/mc/w.js wAt with W_MC: to the end, adaptive 24..64 futures),
// and store both next to the real winner of that game. Positions are valued AFTER the game is over, from the serialized state (the review's
// own record format: st, trk, ts, pid), so valuing cannot change the game.
//   node tests/calib-real/collect.mjs --variant c4 --from 1000 --n 50 --out <file.jsonl> [--mmB] [--quiet] [--cpu <file>]  (gen.mjs runs shards of it in lanes)
// Variants (VARIANTS below): c4 c3 c56 lake shape sea rsea (mixed rule bots) and m4 (classic 4 with one Master seat that the estimators
// value as a person: W / today assume the reference player, the Expert, for it = the human-seat path).
// --omni: value only W, with the hidden information NOT sampled (rec.trk = null: W's futures play from the true hands and development
// cards, only the deck order is shuffled, as today's valueAt does); rows carry wO instead of today / w (pack.mjs --omni merges them).
// W's information model (W_MC.view, part of W_ID): "decider" = the seat to move keeps its true cards, the other hands and the deck are sampled
// from public information; --public: also value W with every hand sampled (view "public", W before v2.0.40's view), as wP.
// --mmB: also value every position with the table's strongest rule bot (Expert/Builder) told to the estimators as a Beginner (policy mismatch).
// One JSON line per game: { v, seed, n, seats, cls, winner, rounds, W_ID, hf (the hand sampler's floor counters so far in this process: seats, floored, fallback), ms, pos: [{ tag, turn, pid, today, w, (wP), (tB, wB, mmSeat) }] }.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const flag = (k) => process.argv.includes(k);

const { bootCore } = await import(U("src/sim/node.js"));
const SIM = await import(U("src/sim/index.js"));
const BOTS = SIM; // botForStrategy: the package index
const { valueAt } = await import(U("src/review/step-mc.js"));
const { makeMaster } = SIM;
const g = bootCore();
const P = SIM.presetStrategies();

export const VARIANTS = {
  c4: { board: "island", seats: () => 4 }, c3: { board: "island", seats: () => 3 }, c56: { board: "island", seats: (s) => (s % 2 ? 5 : 6) },
  lake: { board: "lake", seats: () => 4 }, shape: { board: "shape", seats: () => 4 }, sea: { board: "seafarers", seats: () => 4 }, rsea: { board: "randsea", seats: () => 4 },
  m4: { board: "island", seats: () => 4, master: true },
};
const STRONG = ["expert", "builder"], MID = ["intermediate", "trader", "shark"], WEAK = ["simple", "beginner"], ALL = [...STRONG, ...MID, ...WEAK];
export const clsOf = (id) => (id === "master" ? "X" : STRONG.includes(id) ? "S" : WEAK.includes(id) ? "W" : "M");
const MASTER = { n: 40, timeMs: 0, depth: 6, setupDepth: 8, wallCapMs: 1e9, capMs: 1e9 }; // counted budget (deterministic), never milliseconds

/** the seats of game `seed`: one strong, one weak, the rest any rule bot, in a shuffled seat order (m4: one Master instead of the strong one) */
function lineup(v, seed, n) {
  const r = SIM.mulberry32((seed * 2654435761) >>> 0), pick = (a) => a[Math.floor(r() * a.length)];
  const s = [v.master ? "master" : pick(STRONG), pick(WEAK)];
  while (s.length < n) s.push(pick(ALL));
  for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}

const r4 = (x) => Math.round(x * 1e4) / 1e4;
function play(vid, seed) {
  const v = VARIANTS[vid], n = v.seats(seed), seats = lineup(v, seed, n);
  const strategies = seats.map((k) => ({ ...P[k] }));
  const agents = seats.map((k) => (k === "master" ? makeMaster({ ...MASTER, seed }) : null));
  const engine = SIM.startLabGame(g, strategies, { seed, players: n, board: v.board });
  const bots = strategies.map((st, i) => (agents[i] ? BOTS.botForStrategy(st, { agent: agents[i] }) : BOTS.botForStrategy(st)));
  const host = SIM.newHost({ seed });
  const starts = []; let key = "";
  const k = () => `${g.turn}:${g.currentPlayerIndex}`;
  let r;
  for (;;) {
    r = SIM.runSync(engine, bots, { host, until: () => g.phase === "pre_roll" && !g.setupPhase && k() !== key });
    if (r.done) break;
    key = k();
    const trk = g._aiTrkOut(); // the review's record format: estimates and (v2.0.41) the known floors
    starts.push({ turn: g.turn, pid: g.currentPlayerIndex, rec: { st: JSON.stringify(g.serializeState()), trk, ts: g.turnSerial || 0, pid: g.currentPlayerIndex } });
  }
  engine.release(); g.players.forEach((p) => { p.agent = null; });
  if (host.errors.length) throw new Error(`host errors ${vid}/${seed}: ${JSON.stringify(host.errors.slice(0, 2))}`);
  // sampled positions: after set-up (first turn start), the start of rounds 5/10/15/20, and the start of the last turn (the winner's)
  const pos = [];
  if (starts.length) pos.push({ tag: "setup", ...starts[0] });
  for (const R of [5, 10, 15, 20]) { const s = starts.find((x) => x.turn === R); if (s && s !== starts[starts.length - 1]) pos.push({ tag: "r" + R, ...s }); }
  if (starts.length > 1) pos.push({ tag: "last", ...starts[starts.length - 1] });
  return { vid, seed, n, seats, winner: r.winner, rounds: g.turn, pos };
}

/** a copy of rec with the estimators told something else about seat q: { human: true } (W/today assume the reference player) or a strategy */
function recWith(rec, q, o) {
  const st = JSON.parse(rec.st);
  if (o.human) st.players[q].isHuman = true;
  if (o.strategy) st.players[q].strategy = { ...o.strategy };
  return { ...rec, st: JSON.stringify(st) };
}
const pack = (x) => ({ v: x.v.map(r4), se: x.se.map(r4), F: x.F, ms: Math.round(x.ms) });
function value(rec, pub = false) {
  const t = valueAt(g, {}, rec, { futures: 25 }), w = SIM.wAt(g, null, rec); // W in the review's view (W_MC.view): the seat to move decides
  return { today: pack(t), w: pack(w), ...(pub ? { wP: pack(SIM.wAt(g, null, rec, { view: "public" })) } : {}) };
}

const vid = arg("--variant", "c4"), from = +arg("--from", 1), N = +arg("--n", 1), out = arg("--out"), mmB = flag("--mmB"), omni = flag("--omni"), pub = flag("--public");
if (!VARIANTS[vid]) throw new Error("unknown variant " + vid);
const fd = out ? fs.openSync(out, "a") : null;
for (let seed = from; seed < from + N; seed++) {
  const t0 = performance.now();
  const G = play(vid, seed), tPlay = performance.now() - t0;
  const xs = G.seats.findIndex((s) => s === "master"), ss = G.seats.findIndex((s) => STRONG.includes(s));
  const rows = [];
  for (const p of G.pos) {
    const rec = xs >= 0 ? recWith(p.rec, xs, { human: true }) : p.rec; // m4: the Master seat is valued as a person (reference player in the futures)
    if (omni) { rows.push({ tag: p.tag, turn: p.turn, pid: p.pid, wO: pack(SIM.wAt(g, null, { ...rec, trk: null })) }); continue; }
    const row = { tag: p.tag, turn: p.turn, pid: p.pid, ...value(rec, pub) };
    if (mmB && ss >= 0) { const b = value(recWith(p.rec, ss, { strategy: P.beginner })); row.tB = b.today; row.wB = b.w; row.mmSeat = ss; }
    rows.push(row);
  }
  const line = { v: vid, seed, n: G.n, seats: G.seats, cls: G.seats.map(clsOf), winner: G.winner, rounds: G.rounds, W_ID: SIM.W_ID, hf: { ...SIM.handFloorStats }, msPlay: Math.round(tPlay), ms: Math.round(performance.now() - t0), pos: rows };
  const s = JSON.stringify(line) + "\n";
  if (fd != null) fs.writeSync(fd, s); else process.stdout.write(s);
  if (!flag("--quiet")) process.stderr.write(`${vid} ${seed} winner ${G.winner} rounds ${G.rounds} pos ${rows.length} ms ${line.ms}\n`);
}
if (fd != null) fs.closeSync(fd);
if (arg("--cpu")) { const c = process.cpuUsage(); fs.appendFileSync(arg("--cpu"), JSON.stringify({ variant: vid, from, n: N, mmB, omni, userS: +(c.user / 1e6).toFixed(1), sysS: +(c.system / 1e6).toFixed(1), wallS: +(performance.now() / 1e3).toFixed(1) }) + "\n"); }
process.exit(0); // (a game can leave a timer behind)
