// v2.0.41 How well does the hand sampler (src/sim/mc/determinize.js) guess the hidden hands? A direct measure against the TRUE hands, which the
// engine knows: seeded bot-vs-bot games (collect.mjs's lineups and boards, through the package host), at every turn start after set-up the
// seat to move is the decider; for every other seat q holding cards the sampler's distribution of q's hand is computed EXACTLY from its per-card
// weights (max(0.05, est - held), 0 where the bank is empty), with the bank as the sampler sees it when q is drawn first:
//   old = no floor (v2.0.40), new = the decider's floor first (floorOf(g, me, q): the public floor plus the decider's own steals), pub = the
//   public floor only (view "public"). A floor larger than the hand or the bank falls back to old (counted as a fallback).
// Per (position, seat): log P(true composition) (log score, higher is better) and the mean absolute error per resource E|S_r - t_r| (exact for
// hands up to 20 cards, else 4000 samples). Also checked: no floor ever exceeds the true hand (counted); the picker's floor (lb)
// is not compared (see checks); the record format (_aiTrkOut) round-trips through _aiTrkLoad.
//   node tests/calib-real/hands.mjs --variant c4 --from 1 --n 100 [--out rows.jsonl]   (one JSON line per game)
//   node tests/calib-real/hands.mjs --report a.jsonl [b.jsonl ...] [--boot 2000]       (95% CIs by a bootstrap over games)
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const U = (p) => pathToFileURL(path.join(ROOT, p)).href;
const arg = (k, d = null) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const RES = ["wood", "brick", "sheep", "wheat", "ore"]; // (core/constants.js RESOURCES order: the trk record's fl arrays use it)
const LATE = (x) => x.turn >= 15 || x.n >= 7;
const LOG0 = Math.log(1e-9); // a true hand the sampler cannot give (a floor above the truth): scored at 1e-9 and counted

if (process.argv.includes("--report")) { report(); process.exit(0); }

const { bootCore } = await import(U("src/sim/node.js"));
const SIM = await import(U("src/sim/index.js"));
const g = bootCore(), P = SIM.presetStrategies();
// (collect.mjs's VARIANTS and lineup, copied: importing collect.mjs would run it)
const VARIANTS = { c4: { board: "island", seats: () => 4 }, sea: { board: "seafarers", seats: () => 4 }, rsea: { board: "randsea", seats: () => 4 }, c3: { board: "island", seats: () => 3 }, c56: { board: "island", seats: (s) => (s % 2 ? 5 : 6) } };
const STRONG = ["expert", "builder"], MID = ["intermediate", "trader", "shark"], WEAK = ["simple", "beginner"], ALL = [...STRONG, ...MID, ...WEAK];
function lineup(seed, n) {
  const r = SIM.mulberry32((seed * 2654435761) >>> 0), pick = (a) => a[Math.floor(r() * a.length)];
  const s = [pick(STRONG), pick(WEAK)];
  while (s.length < n) s.push(pick(ALL));
  for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}

/** the sampler's per-card weights after `a` cards are held (bank0 = the bank with q's cards returned) */
const weights = (est, a, bank0) => RES.map((r, i) => (bank0[i] - a[i] > 0 ? Math.max(0.05, est[i] - a[i]) : 0));
/** P(the sampler, started from floor f, ends at t) */
function probOf(est, f, t, bank0) {
  if (f.some((x, i) => x > t[i])) return 0;
  const memo = new Map();
  const rec = (a) => {
    if (a.every((x, i) => x === t[i])) return 1;
    const k = a.join(","); if (memo.has(k)) return memo.get(k);
    const w = weights(est, a, bank0), W = w.reduce((x, y) => x + y, 0); let p = 0;
    if (W > 0) for (let i = 0; i < 5; i++) if (a[i] < t[i] && w[i] > 0) { a[i]++; p += (w[i] / W) * rec(a); a[i]--; }
    memo.set(k, p); return p;
  };
  return rec(f.slice());
}
/** E|S_r - t_r| per resource (mean over the 5), exact by a forward pass over compositions (n <= 20), else by sampling */
function maeOf(est, f, t, bank0, n, rng) {
  const k0 = f.reduce((x, y) => x + y, 0);
  if (n <= 20) {
    let layer = new Map([[f.join(","), [f.slice(), 1]]]);
    for (let k = k0; k < n; k++) {
      const nx = new Map();
      for (const [, [a, p]] of layer) {
        const w = weights(est, a, bank0), W = w.reduce((x, y) => x + y, 0);
        for (let i = 0; i < 5; i++) if (w[i] > 0) { const b = a.slice(); b[i]++; const key = b.join(","), e = nx.get(key); if (e) e[1] += (p * w[i]) / W; else nx.set(key, [b, (p * w[i]) / W]); }
      }
      layer = nx;
    }
    let m = 0; for (const [, [a, p]] of layer) for (let i = 0; i < 5; i++) m += p * Math.abs(a[i] - t[i]);
    return m / 5;
  }
  let m = 0; const S = 4000;
  for (let s = 0; s < S; s++) {
    const a = f.slice();
    for (let k = k0; k < n; k++) { const w = weights(est, a, bank0), W = w.reduce((x, y) => x + y, 0); let u = rng() * W, j = 0; while (j < 4 && u >= w[j]) { u -= w[j]; j++; } a[j]++; }
    for (let i = 0; i < 5; i++) m += Math.abs(a[i] - t[i]);
  }
  return m / S / 5;
}

function measure(me, q, turn) {
  const p = g.players[q], t = RES.map((r) => p.resources[r]), n = t.reduce((a, b) => a + b, 0);
  const trk = g._aiTrk(), saved = { ...trk.est[q] }, e = g._aiEstimate(p), est = RES.map((r) => e[r]); Object.assign(trk.est[q], saved); // read without disturbing
  const bank0 = RES.map((r, i) => g.bank[r] + t[i]), rng = SIM.mulberry32(turn * 977 + q);
  const A = (fl) => (fl ? RES.map((r) => fl[r]) : [0, 0, 0, 0, 0]);
  const fit = (f) => { const s = f.reduce((a, b) => a + b, 0); return s <= n && f.every((x, i) => x <= bank0[i]) ? f : null; };
  const fD = A(SIM.floorOf(g, me, q)), fP = A(SIM.floorOf(g, -1, q)), zero = [0, 0, 0, 0, 0];
  const viol = fD.some((x, i) => x > t[i]) || fP.some((x, i) => x > t[i]);
  const fb = (fD.some((x) => x) && !fit(fD) ? 1 : 0) + (fP.some((x) => x) && !fit(fP) ? 2 : 0);
  const fNew = fit(fD) || zero, fPub = fit(fP) || zero;
  const L = (f) => { const pr = probOf(est, f, t, bank0); return pr > 0 ? Math.log(pr) : LOG0; };
  const lo = L(zero), ln = L(fNew), lp = L(fPub);
  return { turn, me, q, n, kD: fD.reduce((a, b) => a + b, 0), kP: fP.reduce((a, b) => a + b, 0), priv: fD.some((x, i) => x !== fP[i]) ? 1 : 0,
    lo: +lo.toFixed(5), ln: +ln.toFixed(5), lp: +lp.toFixed(5),
    mo: +maeOf(est, zero, t, bank0, n, rng).toFixed(5), mn: +maeOf(est, fNew, t, bank0, n, rng).toFixed(5), mp: +maeOf(est, fPub, t, bank0, n, rng).toFixed(5),
    viol: viol ? 1 : 0, fb };
}

function checks() {
  const t = g._aiCardTrack, out = g._aiTrkOut(), bad = [];
  // (the picker's lb is not compared: through the bot host it notes a bot-to-bot deal twice, once in the planner's probe and once applied;
  // _publicHand caps it by the real hand. The floors note every real event once: game-core _aiFlDo.)
  // the record format round-trips (fp / fo / est)
  out.forEach((e, q) => {
    const p = e.fl ? e.fl.p : [0, 0, 0, 0, 0];
    if (RES.some((r, i) => p[i] !== t.fp[q][r])) bad.push("trkOut fp seat " + q);
    t.fo.forEach((o, s) => { const a = e.fl ? e.fl.o[s] || e.fl.p : [0, 0, 0, 0, 0]; if (RES.some((r, i) => a[i] !== o[q][r])) bad.push(`trkOut fo ${s}/${q}`); });
    if (RES.some((r) => e[r] !== t.est[q][r])) bad.push("trkOut est " + q);
  });
  return bad;
}

function play(vid, seed) {
  const v = VARIANTS[vid], n = v.seats(seed), seats = lineup(seed, n);
  const strategies = seats.map((k) => ({ ...P[k] }));
  const engine = SIM.startLabGame(g, strategies, { seed, players: n, board: v.board });
  const bots = strategies.map((st) => SIM.botForStrategy(st));
  const host = SIM.newHost({ seed });
  let key = "", r; const rows = [], bad = new Set();
  const k = () => `${g.turn}:${g.currentPlayerIndex}`;
  for (;;) {
    r = SIM.runSync(engine, bots, { host, until: () => g.phase === "pre_roll" && !g.setupPhase && k() !== key });
    if (r.done) break;
    key = k();
    g._aiFl(); checks().forEach((b) => bad.add(b));
    const me = g.currentPlayerIndex;
    g.players.forEach((p, q) => { if (q !== me && Object.values(p.resources).reduce((a, b) => a + b, 0) > 0) rows.push(measure(me, q, g.turn)); });
  }
  engine.release();
  return { v: vid, seed, n, seats, winner: r.winner, rounds: g.turn, bad: [...bad], rows };
}

const vid = arg("--variant", "c4"), from = +arg("--from", 1), N = +arg("--n", 1), out = arg("--out");
const fd = out ? fs.openSync(out, "a") : null;
for (let seed = from; seed < from + N; seed++) {
  const G = play(vid, seed), s = JSON.stringify(G) + "\n";
  if (fd != null) fs.writeSync(fd, s); else process.stdout.write(s);
  process.stderr.write(`${vid} ${seed} rounds ${G.rounds} rows ${G.rows.length}${G.bad.length ? " BAD " + G.bad.join(";") : ""}\n`);
}
if (fd != null) fs.closeSync(fd);
process.exit(0);

function report() {
  const files = process.argv.slice(process.argv.indexOf("--report") + 1).filter((f) => !f.startsWith("--") && fs.existsSync(f));
  const B = +arg("--boot", 2000);
  const games = files.flatMap((f) => fs.readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)));
  const rng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const q = (a, f) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
  const f = (x) => x.toFixed(4);
  for (const v of [...new Set(games.map((G) => G.v))]) {
    const Gs = games.filter((G) => G.v === v);
    const all = Gs.flatMap((G) => G.rows);
    console.log(`\n== ${v}: ${Gs.length} games, ${all.length} (position, seat) pairs; floor > 0 (decider) ${all.filter((x) => x.kD > 0).length}, with private knowledge ${all.filter((x) => x.priv).length}; ` +
      `fallbacks decider ${all.filter((x) => x.fb & 1).length} public ${all.filter((x) => x.fb & 2).length}; floor above the true hand ${all.filter((x) => x.viol).length}; check failures ${Gs.filter((G) => G.bad.length).length} games`);
    console.log(`   mean floor cards (decider) ${f(all.reduce((a, x) => a + x.kD, 0) / all.length)}, hand size ${f(all.reduce((a, x) => a + x.n, 0) / all.length)}`);
    for (const [name, sel] of [["all", () => true], ["late (round >= 15 or hand >= 7)", LATE], ["hand >= 7", (x) => x.n >= 7], ["floor > 0", (x) => x.kD > 0]]) {
      const per = Gs.map((G) => { const rs = G.rows.filter(sel); const s = (k) => rs.reduce((a, x) => a + x[k], 0); return [rs.length, s("lo"), s("ln"), s("lp"), s("mo"), s("mn"), s("mp")]; });
      const tot = (idx) => { const t = Array(7).fill(0); for (const i of idx) for (let j = 0; j < 7; j++) t[j] += per[i][j]; return t; };
      const stat = (t) => [t[1] / t[0], t[2] / t[0], t[3] / t[0], (t[2] - t[1]) / t[0], t[4] / t[0], t[5] / t[0], t[6] / t[0], (t[5] - t[4]) / t[0], Math.exp(t[1] / t[0]), Math.exp(t[2] / t[0])];
      const est = stat(tot(per.map((_, i) => i))), r = rng(7), bs = [];
      for (let b = 0; b < B; b++) bs.push(stat(tot(Array.from({ length: per.length }, () => Math.floor(r() * per.length)))));
      const ci = (j) => `${f(est[j])} [${f(q(bs.map((x) => x[j]), 0.025))}, ${f(q(bs.map((x) => x[j]), 0.975))}]`;
      console.log(`  ${name}: n ${tot(per.map((_, i) => i))[0]}`);
      console.log(`    log score  old ${ci(0)}  new ${ci(1)}  public-floor ${ci(2)}  new-old ${ci(3)}   (geo-mean P(true) old ${f(est[8])} new ${f(est[9])})`);
      console.log(`    MAE/res    old ${ci(4)}  new ${ci(5)}  public-floor ${ci(6)}  new-old ${ci(7)}`);
    }
  }
}
