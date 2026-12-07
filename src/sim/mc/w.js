// v2.0.40 THE WIN-CHANCE ESTIMATOR W(state). ONE definition of "a seat's win chance in a position", for every screen that shows a measured
// win chance (the review's line, its waterfall and set-up line, the AI facts, the replay's measured odds) and for the Node harnesses and tests.
// A plain Monte Carlo estimate:
//   - playouts:   independent futures from the EXACT position to the END of the game, with the real rules engine (the game object the table
//                 plays; classic, 5-6 players, map boards, Random shape, Seafarers and random sea boards alike). A set-up that is not finished is
//                 finished first by the seats' own policies (finishSetup). Safety cap: W_MC.turnCap rounds (and the playout loop's own 250); a
//                 game still open there is scored by points, the leader wins (lowest seat on a tie); `capped` counts those futures.
//   - policy:     every seat plays its own bot strategy (a person's seat, or a seat without one: the review's reference player), weights
//                 jittered per future by W_MC.jitter exactly like the review's futures (simulate.js playTurns).
//   - hidden:     what is hidden is SAMPLED per future (sampleHidden) by the evaluation's information model, `view` (mc/determinize.js
//                 sampleView; v2.0.40 user decision): "decider" (the default) = the seat being judged (opts.me: the deciding seat, or the
//                 reader of a line) keeps its true hand and development cards, every other seat's hand is drawn from the public card tracker
//                 (hand sizes kept), their unplayed development cards and hidden point cards dealt again from the unseen pool with the deck
//                 (determinize(g, me, rng), the very function the Grandmaster's search samples with); "public" = every seat sampled
//                 (determinize(g, -1)); "omni" = the true cards, the deck shuffled (measurement only). Without a recorded tracker only the
//                 deck order is sampled. wAt's me defaults to the seat of the record (rec.pid). The view is part of the id (wId(view)).
//   - seeding:    future j owns the streams futures({ seed: W_MC.seed }).at(j) in EVERY position (common random numbers): two positions (before /
//                 after a roll, best / played move) are compared future by future (wDiff). v2.0.41 (crn "c2", the noise of the line): the
//                 streams run on the game's CLOCK (simulate.js playTurns sync): the dice of round r, seat s in future j are the same whichever
//                 position of the game the future starts from, and so are the bots' random choices of that part of the turn and the jitter;
//                 the hidden cards are sampled with a stream per seat (and one for the deck), so one seat's hand does not move the others'.
//                 Before it every stream was drawn in sequence from the position, so the futures of two positions one roll apart were
//                 shifted by a roll and paired nothing. Measured (ui191 + calib199 s1/s103/s108/s122, 3 seeds): the sd of a roll's step
//                 6.2 / 4.4 / 4.2 / 3.7 / 5.6 -> 4.7 / 4.2 / 3.5 / 3.5 / 5.3 points; the bench's waterfall posts (error against the 256-future
//                 reference) own 39 -> 26, others 61 -> 45 (classic games), 21 -> 15 / 38 -> 32 (Seafarers); the value of ONE position is as
//                 noisy as before (a full-game future is a win or a loss: se ~ 0.5 / sqrt(F)); same speed per playout; calibration unchanged
//                 (calib-real subset, 619 games, paired: Brier +0.001 [-0.005, 0.007], log loss +0.000 [-0.010, 0.011]).
//                 crn: false = the old sequential streams.
//   - precision:  adaptive: W_MC.min futures, then batches of W_MC.batch until every seat's standard error is at most W_MC.seMax, or the
//                 position's Neyman target is reached, or W_MC.cap. Neyman target (wbetter: futures per position ~ sigma / sqrt(cost) keeps the
//                 line's variance at less cost): ney * sqrt(sum_q p_q (1 - p_q)) / sqrt(ms per playout), the cost estimated from the
//                 futures' mean length in turn ends (ms = 0.43 + 0.235 x turn ends, fitted on the calibration games); everything is
//                 computed from the futures themselves, so W is deterministic (same position, same opts -> same W).
//   - speed:      two decision-identical speedups (wbetter, every turn end hashed): a fresh plan memo per future, and the engine's statistics
//                 recorder off during the playouts (g.stats is put back afterwards). Opt out with { memo: false, stats: true }.
// The leaf of the search (odds/leaf-gbm.js) is NOT part of W: measured against W it is off by 10-30 points in mixed-skill tables.
import { futures, mulberry32 } from "./futures.js";
import { capture, reinstate, simulate, mixKey } from "./simulate.js";
import { sampleView } from "./determinize.js";
import { referenceStrategy } from "../bots/registry.js";
import { loadPosition } from "../core/load.js";

export const W_MC = { seed: 131, min: 24, batch: 8, cap: 64, seMax: 0.02, ney: 240, jitter: 0.15, turnCap: 250, view: "decider", ver: "w2", hand: "f1", crn: "c2" };
/** The id of the estimator with information model `view` (stored with every value; a stored value of another id is computed again).
 *  v2.0.40 w2: the view is part of it (w1 sampled every seat: today's "public"). v2.0.40 hand: the hand sampler (f1: the known floor first,
 *  mc/determinize.js; before it the id had no h part). v2.0.41 crn: the futures' random streams (c2: on the game's clock, below; before it
 *  the id had no c part: streams drawn in sequence from the position). */
export const wId = (view = W_MC.view) => `${W_MC.ver}-s${W_MC.seed}-n${W_MC.min}+${W_MC.batch}-${W_MC.cap}e${W_MC.seMax}k${W_MC.ney}j${W_MC.jitter}t${W_MC.turnCap}h${W_MC.hand}${W_MC.crn ? W_MC.crn : ""}v${view}`;
/** The id of the review's W (the default view, "decider"). */
export const W_ID = wId();
/** The playout cost model of the Neyman target: ms per playout ~ a + b x turn ends (calibration fit; only the ratio between positions matters). */
const COST = { a: 0.43, b: 0.235 };
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Finish an open set-up with the seats' own policies (Math.random = rng meanwhile). */
export function finishSetup(g, rng) {
  if (!g.setupPhase) return;
  const o = Math.random; Math.random = rng;
  try { let k = 0; while (g.setupPhase && !g.winner && k++ < 80) { g.setupAction = null; g.processSetupQueue(); } } finally { Math.random = o; }
}
/** The hidden-information sampler of W: view (default W_MC.view) seen by seat me (mc/determinize.js sampleView; without me: "public"). */
export function sampleHidden(g, rng, view = W_MC.view, me = -1) { sampleView(g, view, me, rng); }
/** The score of a playout: the winner 1, the others 0; a game still open (the turn cap) goes to the points leader (lowest seat on a tie). */
export function outcome(g) {
  const n = g.players.length;
  let w = g.winner ? g.winner.id : -1;
  if (w < 0) { let best = -1; g.players.forEach((p) => { if (p.victoryPoints > best) { best = p.victoryPoints; w = p.id; } }); }
  return Array.from({ length: n }, (_, q) => (q === w ? 1 : 0));
}
/** W's rollout policy on a loaded position: a person's seat (humans[i]) or a seat without a strategy plays the reference player. */
export function setPolicy(g, humans) {
  g.players.forEach((p, i) => { if ((humans && humans[i]) || !p.strategy) p.strategy = referenceStrategy(); });
}
/** Put the engine on a recorded position (rec.st = the position before the record, rec.trk = the public card tracker; base = the board part of
 *  the review's records) with W's policy. */
export function loadForW(g, base, rec) {
  const st = typeof rec.st === "string" ? JSON.parse(rec.st) : rec.st, humans = (st.players || []).map((p) => !!p?.isHuman);
  loadPosition(g, { state: { ...st, ...(base || {}) }, trk: rec.trk, turnSerial: rec.ts, seat: rec.pid });
  setPolicy(g, humans);
  return g;
}

/** v (mean) and se per seat of per-future one-hot rows. */
export function wStats(W, n) {
  const F = W.length, v = Array.from({ length: n }, (_, q) => W.reduce((a, w) => a + w[q], 0) / Math.max(1, F));
  const se = v.map((m, q) => (F < 2 ? 1 : Math.sqrt(W.reduce((a, w) => a + (w[q] - m) ** 2, 0) / (F - 1) / F)));
  return { v, se };
}
/** The Neyman target number of futures of a position from its futures so far (W rows, turn ends per future). */
export function neymanTarget(W, te, o) {
  if (!o.ney) return o.cap;
  const n = W[0].length, { v } = wStats(W, n), s2 = v.reduce((a, p) => a + p * (1 - p), 0);
  const L = te.reduce((a, b) => a + b, 0) / Math.max(1, te.length), c = COST.a + COST.b * L;
  const m = Math.ceil((o.ney * Math.sqrt(s2) / Math.sqrt(c)) / o.batch) * o.batch;
  return Math.max(o.min, Math.min(o.cap, m));
}

/** W of the position the engine is on now. opts (all optional): F (a fixed number of futures; else adaptive; with j0: only futures j0..F-1, so a
 *  stored W of j0 futures is extended to F without playing its futures again: W2's refinement), min, batch, cap, seMax, ney (0:
 *  no Neyman target), seed, jitter, turnCap, crn ("c2" | false: the streams, see seeding), view ("decider" | "public" | "omni"), me (the decider: the seat whose hand
 *  stays true; -1: none, as "public"), until(W, te) (v2.0.40 W-eff: a further stopping rule, asked after every batch: true stops; the futures
 *  played are the same either way, only fewer of them; pairSettled below), start(g, rng) (a move played first in every future, before the set-up is finished and the hidden
 *  cards are sampled), memo (default true), stats (default false: g.stats off during the playouts), collect (extra simulate collectors).
 *  Returns { v, se, F, W (per future: every seat's one-hot), te (turn ends per future), capped (futures scored at the turn cap), ms, id (wId of
 *  the view), view, me }.
 *  The position and Math.random are kept. */
export function wHere(g, opts = {}) {
  const o = { ...W_MC, ...opts }, t0 = now(), n = g.players.length;
  const vw = { id: wId(o.view), view: o.view, me: o.me ?? -1 };
  if (g.winner) return { v: outcome(g), se: Array(n).fill(0), F: 0, W: [], te: [], capped: 0, ms: 0, ...vw };
  const world = capture(g), F = futures({ seed: o.seed }), keepR = Math.random, keepStats = g.stats, W = [], te = [];
  let cnt = 0, capped = 0;
  const count = { begin() { cnt = 0; }, hook() { cnt += 1; }, add() { te.push(cnt); } };
  const leaf = (gg) => { if (!gg.winner) capped += 1; return outcome(gg); };
  const run = (j0, j1) => W.push(...simulate({ g, world, F, j0, j1, turns: o.turnCap * n, jitter: o.jitter, headless: false, leaf, planMemo: o.memo !== false, stats: !!o.stats,
    collect: [count, ...(o.collect || [])], branches: [{ start: (gg, rng) => { if (o.start) o.start(gg, rng); finishSetup(gg, rng); } }],
    determinize: (gg, rng, sy) => sampleView(gg, o.view, vw.me, rng, sy ? (q) => mulberry32(mixKey(sy.deck, 0x51ed + q)) : null), when: (gg) => !gg.winner, sync: o.crn === "c2" }).samples[0]);
  try {
    if (!o.stats) g.stats = null;
    if (o.F) run(o.j0 || 0, o.F);
    else {
      run(0, o.min);
      while (W.length < Math.min(o.cap, neymanTarget(W, te, o)) && Math.max(...wStats(W, n).se) > o.seMax && !(o.until && o.until(W, te))) run(W.length, Math.min(o.cap, W.length + o.batch));
    }
  } finally { Math.random = keepR; g.stats = keepStats; reinstate(g, world); }
  return { ...wStats(W, n), F: W.length, W, te, capped, ms: now() - t0, ...vw };
}
/** W of a recorded position (the position before record `rec`), optionally after a move `opts.start` played there. The decider (opts.me)
 *  defaults to the record's seat. */
export function wAt(g, base, rec, opts = {}) { loadForW(g, base, rec); return wHere(g, { me: rec.pid ?? -1, ...opts }); }
/** Paired difference B - A of two W results over the futures they share (common random numbers), per seat: { d, se, F }. */
export function wDiff(A, B) {
  const F = Math.min(A.W.length, B.W.length), n = (A.v || B.v).length;
  if (F < 2) return { d: B.v.map((x, q) => x - A.v[q]), se: B.v.map((_, q) => Math.sqrt((A.se[q] || 0) ** 2 + (B.se[q] || 0) ** 2)), F };
  const d = [], se = [];
  for (let q = 0; q < n; q++) {
    const x = Array.from({ length: F }, (_, j) => B.W[j][q] - A.W[j][q]), m = x.reduce((a, b) => a + b, 0) / F;
    d.push(m); se.push(Math.sqrt(x.reduce((a, y) => a + (y - m) ** 2, 0) / (F - 1) / F));
  }
  return { d, se, F };
}
/** v2.0.40 W-eff: PAIRED SEQUENTIAL STOPPING. W of a position B is often wanted only through its difference with a position A whose futures are
 *  stored (A: the position after the played move, B: after the review's best move). Futures j of both share their seeds (common random numbers),
 *  so the difference is estimated future by future (its variance 2 s^2 (1 - rho) / F, rho measured 0.2..0.8) and B's futures stop as soon as
 *  the difference is settled for what it is used for, by its own standard error, never by the variant. The difference that decides is the
 *  deciding seat's (the mover's: W after the best move enters only the mover's own decisions, the other seats' steps of that record do not read
 *  it); its SE is floored at 1 / F (a seat that never won in F paired futures has an SE of 0 but is not known to be equal: about one future):
 *    - precise:     the seat's paired SE at most seD;
 *    - negligible:  |d| + z SE at most eps (the best move is no better than the played one by more than eps);
 *    - clearly large: |d| - z SE at least eps and SE at most rel |d| (the gap is known to about +-rel of itself; a routine decision, another
 *                   seat's that the review marked good (pri 2), at relRoutine: it changes little of the review).
 *  Asked after every batch from `min` futures on (and only on the futures the two share); W's own rules (Neyman target, cap) still end it at
 *  the latest, so it never plays more futures than W alone. Values are the plain W of B over the futures played (unbiased). */
export const W_PAIR = { min: 16, seD: 0.03, z: 2, eps: 0.02, rel: 0.3, relRoutine: 0.5, ver: "p1" };
/** The id of the paired stopping rule (stored with an entry that used it, next to W_ID). */
export const WB_ID = `${W_PAIR.ver}-m${W_PAIR.min}d${W_PAIR.seD}z${W_PAIR.z}e${W_PAIR.eps}r${W_PAIR.rel}/${W_PAIR.relRoutine}`;
/** The rule for an event of priority pri (0 / 1: the full rule, 2: routine). */
export const pairRule = (pri) => (pri === 2 ? { ...W_PAIR, rel: W_PAIR.relRoutine } : W_PAIR);
/** Is a paired difference settled? d, se: per seat (wDiff), q: the deciding seat, F: the paired futures, p: the rule. */
export function diffSettled(d, se, q, F, p = W_PAIR) {
  if (!(F >= 2)) return false;
  const a = Math.abs(d[q]), s = Math.max(se[q], 1 / F);
  return s <= p.seD || a + p.z * s <= p.eps || (a - p.z * s >= p.eps && s <= p.rel * a);
}
/** Is B - A settled? W: B's futures so far (one-hot rows), P: A's stored futures (rows), q: the seat whose difference decides (the mover),
 *  p: W_PAIR (or pairRule(pri)). */
export function pairSettled(W, P, q, p = W_PAIR) {
  const F = Math.min(W.length, P ? P.length : 0); if (F < Math.max(2, p.min)) return false;
  const n = W[0].length, d = [], se = [];
  for (let k = 0; k < n; k++) {
    let m = 0; for (let j = 0; j < F; j++) m += W[j][k] - P[j][k]; m /= F;
    let s = 0; for (let j = 0; j < F; j++) s += (W[j][k] - P[j][k] - m) ** 2;
    d.push(m); se.push(Math.sqrt(s / (F - 1) / F));
  }
  return diffSettled(d, se, q, F, p);
}
/** Pack a W result's futures as one winner char per future ("0".."5"); a finished position (no futures) packs to "". */
export function wPack(r) { return (r.W || []).map((w) => String(w.indexOf(1))).join(""); }
/** Unpack winner chars to one-hot rows of n seats. */
export function wUnpack(s, n) { return Array.from(s || "", (c) => Array.from({ length: n }, (_, q) => (q === +c ? 1 : 0))); }
