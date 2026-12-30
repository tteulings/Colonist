// The engine's own dealer of hidden cards (info "seat"). mc/determinize.js draws every card from the bank, so its dealt worlds have another bank than the
// one on the table, and it can give a card a seat is known to hold to an earlier seat. Here both hold in EVERY world:
//   - the bank stays the bank: the opponents together hold exactly the cards that are missing from it and from the reader's hand (public arithmetic);
//   - what the reader knows for certain of a hand (the tracker's floors, the cards of an open offer) is in that hand.
// The rest is dealt at random among the opponents' free places and mixed (Metropolis swaps) to the tracker's estimate per seat and resource.
import { RESOURCES as RES, DEV_CARD_TYPES as DEV } from "../core/constants.js";
import { floorOf } from "../mc/determinize.js";

const sum = (h) => RES.reduce((a, r) => a + (h[r] || 0), 0);
export const dealStats = { deals: 0, floorConflicts: 0 }; // floorConflicts: known cards that cannot all be true (the tracker is off): that seat is dealt without them

/** Read the public card notes freely: a read settles them to the hand sizes (game-core _aiEstimate writes), and WHEN that happens moves later estimates. From here on g has a copy; the returned function puts the real ones back. */
export function borrowNotes(g) {
  const t = g._aiCardTrack, c = (l) => l.map((x) => ({ ...x }));
  if (t) g._aiCardTrack = { ...t, est: c(t.est), ...(t.lb ? { lb: c(t.lb) } : {}), ...(t.fp ? { fp: c(t.fp) } : {}), ...(t.fo ? { fo: t.fo.map(c) } : {}) };
  return () => { g._aiCardTrack = t; };
}

/** Deal what `me` cannot see, in place. need: { seat, cards } cards a seat certainly holds (its open offer). bought: { seat, n } cards bought this turn. */
export function dealHidden(g, me, rng, { need = null, bought = null } = {}) {
  dealStats.deals++;
  const opp = g.players.filter((p) => p.id !== me), left = RES.map((r) => opp.reduce((a, p) => a + p.resources[r], 0));
  const size = opp.map((p) => sum(p.resources)), est = opp.map((p) => ({ ...g._aiEstimate(p) }));
  const fl = opp.map((p) => { const f = floorOf(g, me, p.id), x = RES.map((r) => Math.floor(f?.[r] || 0)); if (need && need.seat === p.id) RES.forEach((r, i) => { x[i] = Math.max(x[i], need.cards[r] || 0); }); return x; });
  opp.forEach((p, i) => { if (fl[i].reduce((a, b) => a + b, 0) > size[i]) { dealStats.floorConflicts++; fl[i] = RES.map((r) => (need?.seat === p.id ? need.cards[r] || 0 : 0)); } });
  RES.forEach((_, k) => { if (fl.reduce((a, f) => a + f[k], 0) > left[k]) { dealStats.floorConflicts++; opp.forEach((p, i) => { fl[i][k] = need?.seat === p.id ? need.cards[RES[k]] || 0 : 0; }); } });
  const cards = [], slot = [];
  RES.forEach((_, k) => { for (let n = left[k] - fl.reduce((a, f) => a + f[k], 0); n > 0; n--) cards.push(k); });
  opp.forEach((p, i) => { for (let n = size[i] - fl[i].reduce((a, b) => a + b, 0); n > 0; n--) slot.push(i); });
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  const w = opp.map((p, i) => RES.map((r, k) => Math.max(0.05, est[i][r] - fl[i][k])));
  const M = cards.length;
  for (let t = M > 1 ? 10 * M : 0; t > 0; t--) {
    const a = Math.floor(rng() * M), b = Math.floor(rng() * M), u = rng(), qa = slot[a], qb = slot[b], ra = cards[a], rb = cards[b];
    if (qa === qb || ra === rb) continue;
    if (u * w[qa][ra] * w[qb][rb] < w[qa][rb] * w[qb][ra]) { cards[a] = rb; cards[b] = ra; }
  }
  opp.forEach((p, i) => RES.forEach((r, k) => { p.resources[r] = fl[i][k]; }));
  cards.forEach((k, i) => { opp[slot[i]].resources[RES[k]]++; });
  // development cards: every unseen card is one pool; each opponent gets its number back, the rest is the deck
  const pool = g.devDeck.slice(), cnt = opp.map((p) => {
    let nw = 0, all = p.devVictoryPoints;
    DEV.forEach((t) => { nw += p.newDevCards[t]; all += p.devCards[t] + p.newDevCards[t]; for (let k = p.devCards[t] + p.newDevCards[t]; k > 0; k--) pool.push(t); p.devCards[t] = 0; p.newDevCards[t] = 0; });
    for (let k = p.devVictoryPoints; k > 0; k--) pool.push("victoryPoint");
    p.victoryPoints -= p.devVictoryPoints; p.devVictoryPoints = 0;
    return [all, bought?.seat === p.id ? Math.min(all, bought.n) : nw]; // (how many were bought this turn is public; a point card among them must not show as an older card)
  });
  pool.sort(); // (the order must not carry who held what)
  // nobody can hold enough point cards to have won already: such a deal is dealt again (at most 30 times)
  const wins = () => { let at = pool.length; return opp.some((p, i) => { let v = p.victoryPoints; for (let k = 0; k < cnt[i][0]; k++) if (pool[--at] === "victoryPoint") v++; return v >= g.winPoints; }); };
  let tries = 0; do shuffle(pool, rng); while (++tries < 30 && !g.winner && wins());
  if (tries > 1) dealStats.redealt = (dealStats.redealt || 0) + 1;
  opp.forEach((p, i) => { const [all, nw] = cnt[i]; for (let k = 0; k < all; k++) { const t = pool.pop(); if (t === "victoryPoint") { p.devVictoryPoints++; p.victoryPoints++; } else (k < nw ? p.newDevCards : p.devCards)[t]++; } });
  g.devDeck = pool;
}
export function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
