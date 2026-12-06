// The feature tracer of the "why is A better than B" reading (split out of src/review/why-mc.js, v2.0.39 code unchanged): while the explain run
// plays A and B into the same paired futures, traceStart observes the mover (settlements, cities, Longest road / Largest army, dev cards, cards
// received in the first 10 turns, cards lost, bank / port trades, points at the two checkpoints); featuresOf flattens the record. It only observes
// (no random draw, no state change). Collector: src/mc/collectors.js featureTrace; attribution and wording stay in src/review/why-mc.js.
// Package target: src/sim/bots/trace.js (plan S1).
import { RESOURCES as RES } from "../core/constants.js";
const sum = (o) => RES.reduce((a, r) => a + (o[r] || 0), 0);

/** The two turns at which the points are read: 15 and 20 from an early position, else 6 and 12 turns on. */
export const checkpoints = (t0) => (t0 < 12 ? [15, 20] : [t0 + 6, t0 + 12]);
/** Install the observers on game g for seat `me`; returns { tr, hook, end }: hook is rollout's onEnd, end() removes the observers and gives the record. */
export function traceStart(g, me) {
  const p = g.players[me];
  const t0 = g.turn, cp = checkpoints(t0);
  const tr = { t0, cp, t: g.turn, H: g.turn, s: [], c: [], lr: null, la: null, dev: 0, res10: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }, lost: 0, bank: 0, port: 0, vp15: null, vp20: null };
  for (let i = 0; i < p.settlements.size + p.cities.size; i++) tr.s.push(0); // pieces already on the board (the same in both moves)
  for (let i = 0; i < p.cities.size; i++) tr.c.push(0);
  const KEYS = ["distributeResources", "performBankTrade", "buyDevelopmentCard", "_doSteal", "_autoDiscard", "endTurn", "placeSettlement", "placeCity"];
  const own = KEYS.map((k) => [k, Object.prototype.hasOwnProperty.call(g, k), g[k]]);
  const o = Object.fromEntries(own.map(([k, , fn]) => [k, fn]));
  g.distributeResources = function (roll) { const r = o.distributeResources.call(this, roll); try { if (r && r[me] && g.turn < t0 + 10) RES.forEach((k) => { tr.res10[k] += r[me][k] || 0; }); } catch (_) { /* observer only */ } return r; };
  g.performBankTrade = function (pl, give, get) { const rate = pl.id === me ? this.getPlayerTradeRate(pl, give) : 0; const ok = o.performBankTrade.call(this, pl, give, get); if (ok && pl.id === me) { tr.bank += 1; if (rate < 4) tr.port += 1; } return ok; };
  g.buyDevelopmentCard = function (pl) { const ok = o.buyDevelopmentCard.call(this, pl); if (ok && pl.id === me) tr.dev += 1; return ok; };
  g._doSteal = function (cur, vid) { const before = vid === me ? sum(p.resources) : 0; const r = o._doSteal.call(this, cur, vid); if (vid === me) tr.lost += Math.max(0, before - sum(p.resources)); return r; };
  g._autoDiscard = function (pl, count) { const r = o._autoDiscard.call(this, pl, count); if (pl.id === me && r) tr.lost += sum(r); return r; };
  g.placeSettlement = function (pl, n, setup) { const ok = o.placeSettlement.call(this, pl, n, setup); if (ok && pl.id === me) tr.s.push(this.turn); return ok; };
  g.placeCity = function (pl, n, free) { const ok = o.placeCity.call(this, pl, n, free); if (ok && pl.id === me) tr.c.push(this.turn); return ok; };
  g.endTurn = function () { tr.t = this.turn; return o.endTurn.call(this); };
  const hook = (pl) => {
    tr.H = Math.max(tr.H, tr.t);
    if (pl.id !== me) return;
    if (tr.lr == null && g.longestRoadHolder === me) tr.lr = tr.t;
    if (tr.la == null && g.largestArmyHolder === me) tr.la = tr.t;
    if (tr.vp15 == null && tr.t >= cp[0]) tr.vp15 = p.victoryPoints;
    if (tr.vp20 == null && tr.t >= cp[1]) tr.vp20 = p.victoryPoints;
  };
  return {
    tr, hook,
    end() {
      own.forEach(([k, had, fn]) => { if (had) g[k] = fn; else delete g[k]; });
      if (g.longestRoadHolder === me && tr.lr == null) tr.lr = tr.H;
      if (g.largestArmyHolder === me && tr.la == null) tr.la = tr.H;
      return tr;
    },
  };
}

/** The tracer's record as the flat feature vector of one future. Turn features that never happened are censored at the horizon + 1. */
export function featuresOf(tr, end) {
  const cen = (v) => (v == null ? tr.H + 1 : v);
  const f = { s3: cen(tr.s[2]), s4: cen(tr.s[3]), c1: cen(tr.c[0]), c2: cen(tr.c[1]), lr: tr.lr != null ? 1 : 0, la: tr.la != null ? 1 : 0, lrT: cen(tr.lr), laT: cen(tr.la), won: end.won ? 1 : 0,
    dev: tr.dev, lost: tr.lost, bank: tr.bank, port: tr.port, vp15: tr.vp15 ?? end.vp, vp20: tr.vp20 ?? end.vp, got10: sum(tr.res10) };
  RES.forEach((r) => { f["r_" + r] = tr.res10[r]; });
  return f;
}
