// Monte Carlo toolkit: determinization of what a seat cannot see. `determinize` is a bit-for-bit port of src/master/sim.js determinize (the Master's
// hidden-information sampler): same draws from rng in the same order, so a seed gives the same world as before. It works on the game object
// (the headless engine's private copy); v2.0.40: no longer bit-for-bit, a hand starts from the floor its reader knows (floorOf). v2.0.40: the ONLY implementation (src/sim/core/state.js re-exports it: the Grandmaster's search and
// W share one information model), and `sampleView` names the information model of an evaluation (W's `view`).
import { RESOURCES, DEV_CARD_TYPES } from "../core/constants.js";
const sumRes = (r) => RESOURCES.reduce((a, k) => a + r[k], 0);

/** v2.0.40 How often the hand sampler placed a floor (seats with a known floor > 0) and how often it could not (the floor and the hand size or
 *  the bank disagree: that seat is sampled without it, as before). Counters only; nothing reads them back. */
export const handFloorStats = { seats: 0, floored: 0, fallback: 0 };

/** v2.0.40 The floor of seat q's hand that seat `me` knows for certain (me < 0: the public floor only): the public card tracker's fp / fo
 *  (game-core _aiFl). A tracker without floors (an old record): null. */
export function floorOf(g, me, q) {
  const t = g._aiCardTrack;
  if (!t || !t.fp) return null;
  return (me >= 0 && t.fo?.[me]?.[q]) || t.fp[q] || null;
}

/** Resample what `me` cannot see: opponents' hand compositions (from the public card tracker, hand sizes kept), opponents' unplayed dev cards +
 *  hidden VP cards, and the dev deck order. Mutates g.
 *  v2.0.40 hands: the floor `me` knows for certain (floorOf: the public floor plus me's own steals) is placed first, the rest of the hand is
 *  drawn card by card from the estimate as before (weights max(0.05, est - held)); a floor larger than the hand or the bank: none. */
export function determinize(g, me, rng, rngOf = null) { // (v2.0.41 rngOf(q): W's streams per seat, q = -1 the deck; null: everything from rng, as before)
  // w65 every hidden hand goes back to the bank FIRST, then the hands are drawn: before, one seat's hand was returned and redrawn before the
  // next seat's went back, so what the bank could still give a seat depended on the other seats' TRUE hands (a pile near 0)
  const sizes = [], ests = [];
  g.players.forEach((p) => {
    sizes[p.id] = 0;
    if (p.id === me) return;
    const n = sumRes(p.resources);
    if (!n) return;
    ests[p.id] = g._aiEstimate(p); // (reconciled to the hand size before the hand leaves, as before)
    RESOURCES.forEach((r) => { g.bank[r] += p.resources[r]; p.resources[r] = 0; });
    sizes[p.id] = n;
  });
  g.players.forEach((p) => {
    if (p.id === me) return;
    const rnd = rngOf ? rngOf(p.id) : rng; // (v2.0.41 W: a stream of its own per seat, so one seat's hand does not move the others' draws)
    const n = sizes[p.id];
    if (!n) return;
    const est = ests[p.id], f = floorOf(g, me, p.id);
    let k0 = 0;
    if (f) {
      let s = 0, ok = true;
      RESOURCES.forEach((r) => { s += f[r]; if (f[r] > g.bank[r]) ok = false; });
      if (s > 0) {
        handFloorStats.seats++;
        if (ok && s <= n) { RESOURCES.forEach((r) => { p.resources[r] = f[r]; g.bank[r] -= f[r]; }); k0 = s; handFloorStats.floored++; } else handFloorStats.fallback++;
      }
    }
    for (let k = k0; k < n; k++) {
      let tot = 0; const w = RESOURCES.map((r) => { const x = g.bank[r] > 0 ? Math.max(0.05, est[r] - p.resources[r]) : 0; tot += x; return x; });
      let u = rnd() * tot, j = 0; while (j < 4 && u >= w[j]) { u -= w[j]; j++; }
      const r = RESOURCES[j]; p.resources[r]++; g.bank[r]--;
    }
  });
  const pool = g.devDeck.slice();
  const counts = [];
  g.players.forEach((p) => {
    if (p.id === me) return;
    const c = { dev: {}, nd: {}, vp: p.devVictoryPoints };
    DEV_CARD_TYPES.forEach((t) => { c.dev[t] = p.devCards[t]; c.nd[t] = p.newDevCards[t]; for (let k = 0; k < p.devCards[t] + p.newDevCards[t]; k++) pool.push(t); p.devCards[t] = 0; p.newDevCards[t] = 0; });
    for (let k = 0; k < p.devVictoryPoints; k++) pool.push("victoryPoint");
    p.victoryPoints -= p.devVictoryPoints; p.devVictoryPoints = 0;
    counts.push([p, c]);
  });
  const rd = rngOf ? rngOf(-1) : rng;
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  counts.forEach(([p, c]) => {
    const deal = (into, n) => { for (let k = 0; k < n; k++) { const t = pool.pop(); if (t === "victoryPoint") { p.devVictoryPoints++; p.victoryPoints++; } else into[t]++; } };
    deal(p.devCards, DEV_CARD_TYPES.reduce((a, t) => a + c.dev[t], 0));
    deal(p.newDevCards, DEV_CARD_TYPES.reduce((a, t) => a + c.nd[t], 0));
    deal(p.devCards, c.vp);
  });
  g.devDeck = pool;
  g.rules?.determinizeHidden?.(g, rd); // w81 Fog: the unrevealed tiles are dealt afresh from what nobody has seen (no draw on any other board)
}

/** v2.0.40 THE INFORMATION MODEL of an evaluation (`view`), one sample of what is hidden:
 *    "decider": the seat `me` (whose decision or position is judged) keeps its true hand and development cards; every other seat's hidden
 *               cards and the deck are sampled from public information (determinize(g, me)); me < 0: as "public";
 *    "public":  every seat's hidden cards are sampled (determinize(g, -1));
 *    "omni":    the true cards, only the deck order is shuffled (measurement only).
 *  w65 without a public card tracker (g._aiCardTrack) a public one is built from the hand sizes (before: only the deck order was shuffled,
 *  so a search after a page reload played on the TRUE hands). */
export function sampleView(g, view, me, rng, rngOf = null) {
  if (view === "omni") { shuffle(g.devDeck, rngOf ? rngOf(-1) : rng); return; }
  // w65 no live tracker (an old record, a page reload before v2.0.71): never the true hands. A public tracker is built for this sample from
  // the hand sizes and each seat's production (game-core _aiTrk), used, and the game's own (none) put back.
  const t = g._aiCardTrack;
  if (t?.players === g.players) { determinize(g, view === "decider" ? (me ?? -1) : -1, rng, rngOf); return; }
  g._aiCardTrack = null;
  g._aiTrk();
  try { determinize(g, view === "decider" ? (me ?? -1) : -1, rng, rngOf); } finally { g._aiCardTrack = t; }
}

/** Fisher-Yates in place (the review's deck reshuffle: the post-game view knows every hand, only the deck's order is hidden). */
export const shuffle = (a, rng) => { for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } };

/** Determinizer for the omniscient (review) view: reshuffle the dev deck only. */
export const reshuffleDeck = (g, rng) => shuffle(g.devDeck, rng);
