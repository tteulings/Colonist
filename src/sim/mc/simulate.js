// Monte Carlo toolkit: simulate. Plays futures of a position on a headless game object (the Web Worker's / Node harness's private copy),
// every seat with its own bot policy, to a horizon (turn ends) or the end of the game, and scores the end with a leaf.
// Until step 7 (engine-core) a "world" is the game object plus snapshot / restore (src/master/sim.js, the same speed as before).
//
//   const world = capture(g);                                     // the position (snapshot + what a roll touches)
//   const r = simulate({ g, world, F: futures({ seed }), n: 25, branches: [{ start: (g, rng) => ... }], turns: 7, leaf, collect: [leafMean(n)] });
//   r.samples[b][j]   leaf vector of branch b in future j
import { snapshot, restore, withoutAgents } from "../core/state.js";
import { mulberry32 } from "./futures.js";
import { shuffle } from "./determinize.js";

/** v2.0.41 a 32-bit mix of a seed and an integer (murmur3's finalizer). */
export const mixKey = (a, b) => { let h = Math.imul((a ^ Math.imul(b | 0, 0x9e3779b1)) | 0, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h | 0; };
/** v2.0.41 the seed of a stream at the game's clock: (seed, round, seat to move, segment). */
export const clockKey = (seed, g, tag) => mixKey(mixKey(mixKey(seed, g.turn | 0), g.currentPlayerIndex | 0), tag);

const JITTER_KEYS = ["num", "variety", "scarcity", "port", "road", "prod", "patience", "card", "leader"];

/** The position as a value: snapshot() plus what a roll touches that snapshot leaves out (the dice result, the dice deck, the last dice). */
export const capture = (g) => ({ s: snapshot(g), dr: g.diceResult ?? null, dd: Array.isArray(g.diceDeck) ? g.diceDeck.slice() : g.diceDeck, ld: g.lastDice });
/** Put a captured position back on g (any number of times). */
export const reinstate = (g, x) => { restore(g, x.s); g.diceResult = x.dr; g.diceDeck = Array.isArray(x.dd) ? x.dd.slice() : x.dd; g.lastDice = x.ld; };

/** `turns` turn ends of normal play: every seat plays its own strategy (weights jittered by ±jitter, as the search does), the dice from their own
 *  stream `dice`, every other random choice of the bots from `rng`. Stops early on a win or after 250 rounds.
 *  sync (v2.0.41, W's "clock" streams; the future's seeds { policy, dice }): the dice of the turn of (round, seat) come from a stream keyed by
 *  that moment of the game, not drawn in sequence, and so do the bots' random choices of each part of a turn (before the roll, after it, the
 *  5-6 player build window); the jitter has its own stream. Future j of two positions of one game (before / after a roll, a build, a turn)
 *  then sees the same dice in the same turn of the game, and the futures of two positions stay coupled (common random numbers that line up
 *  with the game's clock instead of with the number of rolls since the position). The dice stay fair and independent. */
export function playTurns(g, turns, rng, dice, jitter = 0.15, onEnd = null, sync = null) {
  const orig = Math.random; Math.random = rng;
  const own = Object.prototype.hasOwnProperty.call(g, "rollDice"), keepDice = g.rollDice;
  const seen = sync ? new Map() : null, key = (seed, tag) => { const k = clockKey(seed, g, tag), c = seen.get(k) || 0; seen.set(k, c + 1); return c ? mixKey(k, c) : k; }; // (a second use of the same moment: a stream of its own)
  const at = sync ? (tag) => mulberry32(key(sync.policy, tag)) : null;
  g.rollDice = sync
    ? function () { const r = mulberry32(key(sync.dice, 0)), d1 = 1 + Math.floor(r() * 6), d2 = 1 + Math.floor(r() * 6); this.lastDiceTotal = d1 + d2; Math.random = at(2); return { total: d1 + d2, d1, d2 }; }
    : function () { const d1 = 1 + Math.floor(dice() * 6), d2 = 1 + Math.floor(dice() * 6); this.lastDiceTotal = d1 + d2; return { total: d1 + d2, d1, d2 }; };
  const keep = g.players.map((p) => p.strategy), jr = sync ? mulberry32(mixKey(sync.policy, 0x6a177e)) : rng;
  g.players.forEach((p) => { if (jitter) { const w = { ...(p.strategy.w || {}) }; JITTER_KEYS.forEach((k) => { w[k] = (w[k] ?? 1) * Math.exp((jr() * 2 - 1) * jitter); }); p.strategy = { ...p.strategy, w }; } });
  if (sync) Math.random = at(g.phase === "pre_roll" ? 1 : g.phase === "sbp" ? 3 : 2); // (a position inside a turn: the stream of that part of the turn)
  try {
    let ended = 0;
    while (!g.winner && g.turn <= 250 && ended < turns) {
      if (g.phase === "sbp") { if (sync) Math.random = at(3); g._sbpRun(); continue; } // 5-6 players: the build window between turns (a card drawn there) runs on
      const p = g.currentPlayer;
      if (g.phase === "pre_roll") { if (sync) Math.random = at(1); g.maybePlayKnightBeforeRoll(p); g.executeRollPhase(p); }
      if (g.winner) break;
      if (g.phase === "main") g.executeAiMainPhase(p);
      if (g.winner) break;
      g.endTurn();
      if (onEnd) onEnd(p); // a collector's hook (the feature trace of src/review/why-mc.js)
      ended += 1;
    }
  } finally {
    Math.random = orig;
    if (own) g.rollDice = keepDice; else delete g.rollDice;
    g.players.forEach((p, i) => { p.strategy = keep[i]; });
  }
}

/** One future from the current position of g, with the agents off (a search never nests a search; timers muted): `start(g)` first (a branch's
 *  first move or forced chance outcome), then the hidden deck is re-dealt (`determinize(g, rng)`; false: not), then `turns` turn ends of play when
 *  `when(g)` holds (default: nobody has won). `planMemo` (v2.0.40, opt-in, used by W): a fresh plan memo (game.js _aiPlan, the search
 *  rollouts' own eng-130 memo) for this future only; decisions are identical with and without it (measured: every turn end hashed), only faster.
 *  `stats` (v2.0.40, default false): the statistics recorder (g.stats) is off during the future and put back after; no decision reads it.
 *  `sync` (v2.0.41, W): the future's seeds; play on the clock streams (playTurns), and `determinize(g, rng, sync)` gets them too. */
export function rollFuture(g, { rng, dice, turns = 7, jitter = 0.15, start = null, determinize = (gg, r) => shuffle(gg.devDeck, r), when = null, onEnd = null, planMemo = false, stats = false, sync = null }) {
  const pm = g._planMemo, ks = g.stats;
  if (planMemo) g._planMemo = [];
  if (!stats) g.stats = null; // speed: the statistics recorder off in a future (no decision reads it; its board diff ran after every build)
  try {
    withoutAgents(g, () => {
      if (start) start(g, rng);
      if (determinize) determinize(g, rng, sync);
      if (when ? when(g) : !g.winner) playTurns(g, turns, rng, dice, jitter, onEnd, sync);
    });
  } finally { if (planMemo) g._planMemo = pm; g.stats = ks; }
}

/** futures j0 .. j1-1 of every branch from the position `world`. The Math.random of the caller is kept. Returns { samples, j0, j1, ms }.
 *  opts: g, world (capture(g)), F (futures()), j0 = 0, j1 (or n: j0 + n), branches = [{ start?(g, rng) }] (default: one branch, no start),
 *  turns = 7, jitter = 0.15, determinize (see rollFuture), when, leaf(g) → number[] (default: the winner's one-hot), collect = [collectors],
 *  headless = true (detach the presentation: nothing is shown, heard or animated), planMemo = false (see rollFuture), sync = false
 *  (v2.0.41: the clock streams, see playTurns). */
export function simulate(o) {
  const { g, world, F, branches = [{}], turns = 7, jitter = 0.15, determinize, when, collect = [], headless = true, planMemo = false, stats = false, sync = false } = o;
  const j0 = o.j0 ?? 0, j1 = o.j1 ?? (j0 + (o.n ?? 1));
  const leaf = o.leaf || ((gg) => gg.players.map((p) => (gg.winner && gg.winner.id === p.id ? 1 : 0)));
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (headless && typeof g.detachPresentation === "function") g.detachPresentation(); // idempotent; a prepared engine (prepareEngine) is already headless
  const samples = branches.map(() => []), keepR = Math.random;
  collect.forEach((c) => c.attach?.(g));
  try {
    for (let j = j0; j < j1; j += 1) {
      const fut = F.at(j);
      branches.forEach((br, b) => {
        collect.forEach((c) => c.before?.(b, j));
        reinstate(g, world);
        collect.forEach((c) => c.begin?.(g, b, j)); // (after the position is back, before the branch's first move: a tracer installs its observers here)
        const hooks = collect.map((c) => c.hook).filter(Boolean), onEnd = hooks.length ? (pl) => hooks.forEach((h) => h(pl)) : null;
        try { rollFuture(g, { rng: mulberry32(fut.policy), dice: mulberry32(fut.dice), turns, jitter, determinize, when, start: br.start, onEnd, planMemo, stats, sync: sync ? fut : null }); } catch (e) { collect.forEach((c) => c.abort?.(g)); throw e; }
        const v = leaf(g);
        samples[b].push(v);
        collect.forEach((c) => c.add(b, j, g, v));
      });
    }
  } finally { Math.random = keepR; collect.forEach((c) => c.detach?.(g)); }
  return { samples, j0, j1, ms: (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0 };
}
