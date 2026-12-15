// w65 THE PLAYER VIEW: what one seat may know, and nothing more. A bot decides from its own hand and dev cards, the public position (board,
// bank, hand sizes, dev-card counts, the dev deck's size), the public card tracker (estimates and public floors) and the floors only it knows
// (its own steals). Everything else (opponents' hand compositions, their unplayed dev cards and hidden VP cards, the deck's order) is hidden.
//
// The view is made concrete as ONE CANONICAL POSITION of the seat's information set: opponents' hands are rebuilt from what the seat knows
// (sizes, its floors, the opponents' combined hand per resource, which follows from the bank and its own hand), opponents' hidden dev cards and
// the deck are re-dealt from their combined multiset in a fixed order, and the tracker keeps only this seat's private floors. Two positions
// that the seat cannot tell apart give the SAME canonical position, so whatever is computed from it is a function of the view by construction.
// (engine.view(seat) is the same split as plain JSON for the bot API; this module keeps a loadable position for the search.)
//
//   redact(g, seat)       -> { state, trk }: the serialized canonical position (opponents: sizes + this seat's floors, dev counts, the deck an
//                            unordered multiset; no log, no statistics) and its tracker (always present). The live game is not touched.
//                            The page sends this to the search worker (src/master.js _masterReq, src/sim/bots/parallel.js) instead of the state.
//   canonicalize(g, seat) -> mutates a game in place into the canonical position (the search agent's own decisions: src/sim/bots/search.js);
//                            the caller snapshots and restores around it. Idempotent: canonicalize(canonicalize(x)) = canonicalize(x).
// The post-game review is the one place that sees everything (sampleView "omni"); it does not use this module.
import { RESOURCES, DEV_CARD_TYPES } from "./constants.js";

const DEV_ORDER = [...DEV_CARD_TYPES, "victoryPoint"];
const rank = (c) => DEV_ORDER.indexOf(c);
const zero = () => Object.fromEntries(RESOURCES.map((r) => [r, 0]));
const handSize = (h) => RESOURCES.reduce((a, r) => a + (h[r] || 0), 0);

/** The canonical re-deal of what `seat` cannot see, on player-like records { resources, devCards, newDevCards, devVictoryPoints, victoryPoints
 *  [, publicVictoryPoints] } (the game's players or a serialized state's). floors[q]: what `seat` knows for certain of q's hand (null: none).
 *  Mutates the records; returns the new dev deck (sorted: an unordered multiset). Public facts kept: every hand size, the opponents' combined
 *  hand per resource, every seat's dev-card counts (bought before this turn / this turn), every public VP total. */
export function canonHidden(players, deck, seat, floors) {
  const opp = players.map((p, q) => q).filter((q) => q !== seat);
  // ── hands: the floor first, then the rest of the combined hand in seat order, resources in a fixed order ──
  const left = zero();
  opp.forEach((q) => RESOURCES.forEach((r) => { left[r] += players[q].resources[r] || 0; }));
  const size = opp.map((q) => handSize(players[q].resources));
  const fl = opp.map((q, i) => {
    const f = floors?.[q]; if (!f) return zero();
    const x = Object.fromEntries(RESOURCES.map((r) => [r, Math.max(0, Math.floor(f[r] || 0))]));
    return handSize(x) <= size[i] ? x : zero(); // a floor above the hand size: the tracker is off, the seat is filled without it
  });
  RESOURCES.forEach((r) => { if (fl.reduce((a, x) => a + x[r], 0) > left[r]) fl.forEach((x) => { x[r] = 0; }); }); // (same: floors above the combined hand)
  RESOURCES.forEach((r) => fl.forEach((x) => { left[r] -= x[r]; }));
  opp.forEach((q, i) => {
    const h = { ...fl[i] };
    let need = size[i] - handSize(h);
    for (const r of RESOURCES) { const k = Math.min(need, left[r]); h[r] += k; left[r] -= k; need -= k; }
    players[q].resources = Object.assign({ ...players[q].resources }, h);
  });
  // ── dev cards: the deck and every opponent's hidden cards form one multiset; each opponent gets its counts back, playable cards first ──
  const pool = deck.slice();
  const cnt = opp.map((q) => {
    const p = players[q];
    let old = p.devVictoryPoints || 0, nw = 0;
    DEV_CARD_TYPES.forEach((t) => {
      for (let k = 0; k < (p.devCards[t] || 0); k++) pool.push(t);
      for (let k = 0; k < (p.newDevCards[t] || 0); k++) pool.push(t);
      old += p.devCards[t] || 0; nw += p.newDevCards[t] || 0;
    });
    for (let k = 0; k < (p.devVictoryPoints || 0); k++) pool.push("victoryPoint");
    return [old, nw];
  });
  pool.sort((a, b) => rank(a) - rank(b));
  const take = (vpOk) => { const j = vpOk ? 0 : pool.findIndex((c) => c !== "victoryPoint"); return j < 0 ? null : pool.splice(j, 1)[0]; };
  opp.forEach((q, i) => {
    const p = players[q], dev = Object.fromEntries(DEV_CARD_TYPES.map((t) => [t, 0])), nd = { ...dev };
    let vp = 0;
    for (let k = 0; k < cnt[i][1]; k++) { const c = take(false); if (c) nd[c]++; } // a card bought this turn is never a VP card (that one is scored)
    for (let k = 0; k < cnt[i][0]; k++) { const c = take(false) ?? take(true); if (c === "victoryPoint") vp++; else if (c) dev[c]++; }
    const pub = (p.victoryPoints || 0) - (p.devVictoryPoints || 0);
    p.devCards = dev; p.newDevCards = nd; p.devVictoryPoints = vp; p.victoryPoints = pub + vp;
    if ("publicVictoryPoints" in p) p.publicVictoryPoints = pub;
  });
  return pool; // the rest, sorted
}

/** The floors `seat` knows, per seat, from a tracker record (_aiTrkOut format: e.fl = { p: public floor, o: [per observer] }). */
function floorsFromTrk(trk, seat) {
  if (!Array.isArray(trk)) return null;
  return trk.map((e) => {
    const a = e?.fl ? e.fl.o?.[seat] || e.fl.p : null;
    return a ? Object.fromEntries(RESOURCES.map((r, i) => [r, a[i] || 0])) : null;
  });
}
/** A tracker record that holds only what `seat` may see: the public estimates and floors, plus this seat's own floors (the others' private
 *  floors dropped). No tracker: a public one built from the hand sizes and each seat's production (game-core _aiSpread). */
function trkFor(g, seat) {
  let trk = g._aiTrkOut?.();
  if (!trk) trk = g.players.map((p) => g._aiSpread(p, handSize(p.resources), zero()));
  return trk.map((e) => {
    if (!e.fl) return { ...e };
    const o = e.fl.o.map((a, s) => (s === seat ? a : null));
    return { ...e, fl: { p: e.fl.p.slice(), o } };
  });
}

/** The serialized canonical position of `seat` and its tracker (see the head of this file). The game g is read, never changed. */
export function redact(g, seat) {
  const { logEntries, stats, ...st } = g.serializeState();
  const state = JSON.parse(JSON.stringify(st));
  const trk = trkFor(g, seat);
  state.devDeck = canonHidden(state.players, state.devDeck || [], seat, floorsFromTrk(trk, seat));
  state.logEntries = [];
  state.view = { seat }; // (a marker: this position is one seat's view)
  return { state, trk };
}

/** The game g in place as `seat`'s canonical position, with a tracker that holds only what `seat` may see. Snapshot g first (core/state.js)
 *  and put the tracker object back after restore() if it must stay the same object. */
export function canonicalize(g, seat) {
  const trk = trkFor(g, seat);
  g.devDeck = canonHidden(g.players, g.devDeck, seat, floorsFromTrk(trk, seat));
  g._aiTrkLoad(trk);
  return g;
}
