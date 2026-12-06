// v2.0.40 THE WIN-CHANCE ESTIMATOR W(state). ONE definition of "a seat's win chance in a position", for every screen that shows a measured
// win chance (the review's line, its waterfall and set-up line, the AI facts, the replay's measured odds) and for the Node harnesses and tests.
// A plain Monte Carlo estimate:
//   - playouts:   independent futures from the EXACT position to the END of the game, with the real rules engine (the game object the table
//                 plays; classic, 5-6 players, map boards, Random shape, Seafarers and random sea boards alike). A set-up that is not finished is
//                 finished first by the seats' own policies (finishSetup). Safety cap: W_MC.turnCap rounds (and the playout loop's own 250); a
//                 game still open there is scored by points, the leader wins (lowest seat on a tie); `capped` counts those futures.
//   - policy:     every seat plays its own bot strategy (a person's seat, or a seat without one: the review's reference player), weights
//                 jittered per future by W_MC.jitter exactly like the review's futures (simulate.js playTurns).
//   - hidden:     what the table cannot see is SAMPLED per future from public information (sampleHidden): every seat's hand from the public
//                 card tracker (hand sizes kept), unplayed development cards and hidden point cards dealt again from the unseen pool, the deck
//                 shuffled (determinize(g, -1, rng)). Without a recorded tracker only the deck order is sampled.
//   - seeding:    future j owns the streams futures({ seed: W_MC.seed }).at(j) in EVERY position (common random numbers): two positions (before /
//                 after a roll, best / played move) are compared future by future (wDiff).
//   - precision:  adaptive: W_MC.min futures, then batches of W_MC.batch until every seat's standard error is at most W_MC.seMax, or the
//                 position's Neyman target is reached, or W_MC.cap. Neyman target (wbetter: futures per position ~ sigma / sqrt(cost) keeps the
//                 line's variance at less cost): ney * sqrt(sum_q p_q (1 - p_q)) / sqrt(ms per playout), the cost estimated from the
//                 futures' mean length in turn ends (ms = 0.43 + 0.235 x turn ends, fitted on the calibration games); everything is
//                 computed from the futures themselves, so W is deterministic (same position, same opts -> same W).
//   - speed:      two decision-identical speedups (wbetter, every turn end hashed): a fresh plan memo per future, and the engine's statistics
//                 recorder off during the playouts (g.stats is put back afterwards). Opt out with { memo: false, stats: true }.
// The leaf of the search (odds/leaf-gbm.js) is NOT part of W: measured against W it is off by 10-30 points in mixed-skill tables.
import { futures } from "./futures.js";
import { capture, reinstate, simulate } from "./simulate.js";
import { determinize, shuffle } from "./determinize.js";
import { referenceStrategy } from "../bots/registry.js";
import { loadPosition } from "../core/load.js";

export const W_MC = { seed: 131, min: 24, batch: 8, cap: 64, seMax: 0.02, ney: 240, jitter: 0.15, turnCap: 250, ver: "w1" };
/** The id of the estimator (stored with every value; a stored value of another id is computed again). */
export const W_ID = `${W_MC.ver}-s${W_MC.seed}-n${W_MC.min}+${W_MC.batch}-${W_MC.cap}e${W_MC.seMax}k${W_MC.ney}j${W_MC.jitter}t${W_MC.turnCap}`;
/** The playout cost model of the Neyman target: ms per playout ~ a + b x turn ends (calibration fit; only the ratio between positions matters). */
const COST = { a: 0.43, b: 0.235 };
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Finish an open set-up with the seats' own policies (Math.random = rng meanwhile). */
export function finishSetup(g, rng) {
  if (!g.setupPhase) return;
  const o = Math.random; Math.random = rng;
  try { let k = 0; while (g.setupPhase && !g.winner && k++ < 80) { g.setupAction = null; g.processSetupQueue(); } } finally { Math.random = o; }
}
/** The hidden-information sampler of W: public information only (every seat, as the table sees it). */
export function sampleHidden(g, rng) {
  if (g._aiCardTrack) determinize(g, -1, rng); else shuffle(g.devDeck, rng);
}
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
 *  no Neyman target), seed, jitter, turnCap, start(g, rng) (a move played first in every future, before the set-up is finished and the hidden
 *  cards are sampled), memo (default true), stats (default false: g.stats off during the playouts), collect (extra simulate collectors).
 *  Returns { v, se, F, W (per future: every seat's one-hot), te (turn ends per future), capped (futures scored at the turn cap), ms }.
 *  The position and Math.random are kept. */
export function wHere(g, opts = {}) {
  const o = { ...W_MC, ...opts }, t0 = now(), n = g.players.length;
  if (g.winner) return { v: outcome(g), se: Array(n).fill(0), F: 0, W: [], te: [], capped: 0, ms: 0 };
  const world = capture(g), F = futures({ seed: o.seed }), keepR = Math.random, keepStats = g.stats, W = [], te = [];
  let cnt = 0, capped = 0;
  const count = { begin() { cnt = 0; }, hook() { cnt += 1; }, add() { te.push(cnt); } };
  const leaf = (gg) => { if (!gg.winner) capped += 1; return outcome(gg); };
  const run = (j0, j1) => W.push(...simulate({ g, world, F, j0, j1, turns: o.turnCap * n, jitter: o.jitter, headless: false, leaf, planMemo: o.memo !== false, stats: !!o.stats,
    collect: [count, ...(o.collect || [])], branches: [{ start: (gg, rng) => { if (o.start) o.start(gg, rng); finishSetup(gg, rng); } }],
    determinize: sampleHidden, when: (gg) => !gg.winner }).samples[0]);
  try {
    if (!o.stats) g.stats = null;
    if (o.F) run(o.j0 || 0, o.F);
    else {
      run(0, o.min);
      while (W.length < Math.min(o.cap, neymanTarget(W, te, o)) && Math.max(...wStats(W, n).se) > o.seMax) run(W.length, Math.min(o.cap, W.length + o.batch));
    }
  } finally { Math.random = keepR; g.stats = keepStats; reinstate(g, world); }
  return { ...wStats(W, n), F: W.length, W, te, capped, ms: now() - t0 };
}
/** W of a recorded position (the position before record `rec`), optionally after a move `opts.start` played there. */
export function wAt(g, base, rec, opts = {}) { loadForW(g, base, rec); return wHere(g, opts); }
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
/** Pack a W result's futures as one winner char per future ("0".."5"); a finished position (no futures) packs to "". */
export function wPack(r) { return (r.W || []).map((w) => String(w.indexOf(1))).join(""); }
/** Unpack winner chars to one-hot rows of n seats. */
export function wUnpack(s, n) { return Array.from(s || "", (c) => Array.from({ length: n }, (_, q) => (q === +c ? 1 : 0))); }
