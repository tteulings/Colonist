// The learned chance that a partner says YES to an offer (engine-bot.js option `learnedYes`, off by default). Fitted by scripts/engine-accept-train.mjs on answers of the whole self-play pool.
// Only from what the ASKING seat may know: the partner's hand is `worlds` hands dealt from that seat's view (engine-trade.js handsOf), never the real one; nor which bot the partner is.
//   P(yes) = sum over kinds of partner k of  weight(k) x P_k(yes | features)      weight: how common k is in the pool, then what this partner itself answered in this game (Bayes)
import { RESOURCES as RES } from "../core/constants.js";
import { mulberry32 } from "../core/state.js";
import { dealHidden, borrowNotes } from "./engine-deal.js";
const N5 = [0, 1, 2, 3, 4], GOALS = ["settlement", "city", "development", "road"], sum = (a) => a[0] + a[1] + a[2] + a[3] + a[4];
export const ACCEPT_NAMES = ["give", "want", "give-want", "hold", "gain", "gainSpread", "gain>0", "gain>.1", "gain>.3", "ownGain", "enables", "breaks", ...GOALS.flatMap((x) => [`lack ${x}`, `lack ${x} after`]), "lack best", "lack best after",
  "best closer", "hand", "held of wanted", "held of given", "incGiven", "incWanted", "rateGiven", "rateWanted", "no income of given", "spare wanted", "vp", "askerVp", "askerVp-vp", "askerVp-top", "askerNearWin", "round", "partnerMoves", "askerMoves", "cities", "spotNear", "devLeft"];
/** What the value model says of the deal, mean over hands dealt from the asking seat's view (points of win chance / 100): asker, partner, the two others. */
export const VALUE_NAMES = ["v asker", "v partner", "v partner spread", "v partner>0", "v others", "v partner-asker", "v asker now", "v partner now"];
/** The features of "seat gives `give`, partner q gives `want`" (counts per resource). S: engine-trade.js makeScorer() from the seat's view; own: S.own(give, want). */
export function acceptRow(S, g, seat, q, give, want, own) {
  const m = S.M[q], p = g.players[q], me = g.players[seat], T = Object.fromEntries(m.T.map((t) => [t.id, t])), W = S.W, vp = p.publicVictoryPoints ?? p.victoryPoints, my = me.publicVictoryPoints ?? me.victoryPoints, top = Math.max(...g.players.map((x) => x.publicVictoryPoints ?? x.victoryPoints));
  const lack = (h, c) => { let a = 0; for (const i of N5) if (c[i] > h[i]) a += c[i] - h[i]; return a; }, can = (h, c) => lack(h, c) === 0;
  let hold = 0, s = 0, s2 = 0, a0 = 0, a1 = 0, a3 = 0, en = 0, br = 0, lb = 0, lb1 = 0, cl = 0, hw = 0, hg = 0, sp = 0; const L = GOALS.map(() => [0, 0]);
  for (const w of W) { const h = w[q]; for (const i of N5) { if (want[i]) hw += h[i]; if (give[i]) hg += h[i]; } if (N5.some((i) => h[i] < want[i])) continue; hold++;
    const n = h.map((x, i) => x + give[i] - want[i]), d = m.value(n) - m.value(h); s += d; s2 += d * d; if (d > 0) a0++; if (d > 0.1) a1++; if (d > 0.3) a3++;
    let b = 9, b1 = 9, e = 0, k = 0; GOALS.forEach((x, j) => { const t = T[x], u = t ? lack(h, t.cost) : 6, v = t ? lack(n, t.cost) : 6; L[j][0] += u; L[j][1] += v; if (t && x !== "road") { b = Math.min(b, u); b1 = Math.min(b1, v); } if (t?.now) { if (u && !v) e = 1; if (!u && v) k = 1; } });
    en += e; br += k; lb += b; lb1 += b1; if (b1 < b) cl++; for (const i of N5) if (want[i]) { let need = 0; for (const t of m.T) need = Math.max(need, t.cost[i]); if (h[i] - want[i] >= need) { sp++; break; } } }
  const z = hold || 1, nw = W.length, G = N5.filter((i) => give[i]), Q = N5.filter((i) => want[i]), mean = (I, a) => I.reduce((x, i) => x + a[i], 0) / (I.length || 1), mv = g.currentPlayerIndex;
  return [sum(give), sum(want), sum(give) - sum(want), hold / nw, s / z, Math.sqrt(Math.max(0, s2 / z - (s / z) ** 2)), a0 / z, a1 / z, a3 / z, own.gain, en / z, br / z, ...L.flatMap((x) => [x[0] / z, x[1] / z]), lb / z, lb1 / z,
    cl / z, sum(N5.map((i) => p.resources[RES[i]])), hw / nw, hg / nw, mean(G, m.inc), mean(Q, m.inc), mean(G, m.rate), mean(Q, m.rate), G.some((i) => m.inc[i] < 0.02) ? 1 : 0, sp / z, vp, my, my - vp, my - top, my >= (g.winPoints || 10) - 2 ? 1 : 0, g.turn, mv === q ? 1 : 0, mv === seat ? 1 : 0, p.cities.size, m.near, g.devDeck.length];
}

/** Hands (and development cards) dealt from the view of `seat` by a fixed stream, to ask the value model about a deal. The game is as it was after every call. need: { seat, cards } shown by an open offer. */
export function valueWorlds(g, seat, leaf, { n = 4, need = null } = {}) {
  const P = g.players, take = () => ({ d: g.devDeck, p: P.map((p) => [{ ...p.resources }, { ...p.devCards }, { ...p.newDevCards }, p.devVictoryPoints, p.victoryPoints]) }), put = (s) => { g.devDeck = s.d; P.forEach((p, i) => { const x = s.p[i]; Object.assign(p.resources, x[0]); Object.assign(p.devCards, x[1]); Object.assign(p.newDevCards, x[2]); p.devVictoryPoints = x[3]; p.victoryPoints = x[4]; }); };
  const real = take(), W = [], back = borrowNotes(g); try { for (let w = 0; w < n; w++) { put({ ...real, d: real.d.slice() }); dealHidden(g, seat, mulberry32(0x7a1e + 7919 * w), { need }); W.push({ s: take(), v: leaf(g).slice() }); } } finally { put(real); back(); }
  return (q, give, want) => {
    let m = 0, a = 0, b = 0, b2 = 0, pos = 0, c = 0, a0 = 0, b0 = 0; W.forEach((w) => { a0 += w.v[seat] / n; b0 += w.v[q] / n; }); const back = borrowNotes(g);
    try { for (const w of W) { const h = w.s.p[q][0]; if (RES.some((r, i) => h[r] < want[i])) continue; put(w.s); RES.forEach((r, i) => { const d = want[i] - give[i]; P[seat].resources[r] += d; P[q].resources[r] -= d; }); const v = leaf(g), da = v[seat] - w.v[seat], db = v[q] - w.v[q]; m++; a += da; b += db; b2 += db * db; if (db > 0) pos++; c -= da + db; } } finally { put(real); back(); }
    const z = m || 1; return [a / z, b / z, Math.sqrt(Math.max(0, b2 / z - (b / z) ** 2)), pos / z, c / z, (b - a) / z, a0, b0];
  };
}
const sig = (x) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x))));
/** P_k(yes) for every kind of partner k (model: scripts/engine-accept-train.py: one hidden tanh layer, a straight path, one output per kind). */
export function yesByKind(model, row) {
  const [A, a, B, b, C] = model.w, n = row.length, H = a.length, K = b.length, x = new Array(n), h = new Array(H), out = new Array(K);
  for (let i = 0; i < n; i++) x[i] = Math.max(-6, Math.min(6, (row[i] - model.mu[i]) / model.sd[i]));
  for (let j = 0; j < H; j++) { let s = a[j]; for (let i = 0; i < n; i++) s += x[i] * A[i][j]; h[j] = Math.tanh(s); }
  for (let k = 0; k < K; k++) { let s = b[k]; for (let j = 0; j < H; j++) s += h[j] * B[j][k]; for (let i = 0; i < n; i++) s += x[i] * C[i][k]; out[k] = sig(s); }
  return out;
}
/** What a seat believes about its partners in one game: per partner and kind the log likelihood of that partner's own answers to this seat. Nothing here is hidden information.
 *  The prior (model.types): types of table, each with its own mix of kinds, fitted on self-play tables; so what one partner answers also says something about the others. Without types: one mix (model.prior). */
export function newBelief(model, seats) { return { model, log: Array.from({ length: seats }, () => model.prior.map(() => 0)), asks: [], read: 0 }; }
/** The weights over the kinds of partner q now. */
export function kindsOf(belief, q) {
  const { types, prior } = belief.model, rho = types ? types.rho : [1], mix = types ? types.mix : [prior], E = belief.log.map((l) => { const m = Math.max(...l); return l.map((v) => Math.exp(v - m)); });
  const lw = rho.map((r, t) => { let s = Math.log(r); E.forEach((e, p) => { if (p !== q) s += Math.log(e.reduce((a, v, k) => a + v * mix[t][k], 1e-300)); }); return s; }), top = Math.max(...lw), w = E[q].map((v, k) => v * lw.reduce((a, l, t) => a + Math.exp(l - top) * mix[t][k], 0)), n = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / n);
}
export const mixYes = (belief, q, byKind) => kindsOf(belief, q).reduce((a, w, k) => a + w * byKind[k], 0);
export function heard(belief, q, byKind, yes) { const t = belief.model.tau; byKind.forEach((p, k) => { const c = Math.max(1e-4, Math.min(1 - 1e-4, p)); belief.log[q][k] += t * Math.log(yes ? c : 1 - c); }); }
/** Answers to this seat's own offers since the last look, from the engine's public log. */
export function readAnswers(belief, engine) {
  const L = engine._log; if (belief.read > L.length) belief.read = L.length;
  for (; belief.read < L.length; belief.read++) { const a = L[belief.read].a; if (a.type !== "respondTrade") continue; const ask = belief.asks.find((x) => x.id === a.offer), per = ask?.per.find((x) => x.q === a.actor && !x.done); if (per) { per.done = true; heard(belief, per.q, per.k, a.answer === "accept"); } }
  belief.asks = belief.asks.slice(-8);
}
/** For tradeOffers / tradeAnswers (option `yes`): the learned chance of partner q, and by kind (kept with the offer: the answer moves the belief). */
export const learnedYes = (belief, leaf = null, need = null) => { let V = null; const more = belief.model.names?.length > ACCEPT_NAMES.length; return (S, g, seat, q, give, want, own) => { const row = acceptRow(S, g, seat, q, give, want, own); if (more) row.push(...(V ||= valueWorlds(g, seat, leaf, { need }))(q, give, want)); const k = yesByKind(belief.model, row); return { p: mixYes(belief, q, k), k }; }; };
