// THE VALUE NETWORK V(state, seat) (measurement only, not shipped: tests/vnet/README.md): every seat's win chance as W (src/sim/mc/w.js)
// would measure it with many futures, predicted from the position alone (AlphaZero-style distillation of W). One feature pass and a few
// hundred tree walks per seat (well under a millisecond); the seats' scores go through a softmax, so the chances sum to 1 for any seat count.
// Features (VN_NAMES, one row per seat): the leaf model's (src/sim/odds/leaf-gbm.js gbmFeatures: points, production per resource by pips,
// hand, development cards, army / road race, ports, open spots, what the hand affords, context, each seat against the others) + the
// Seafarers columns (gold, ships, islands, sea potential, pirate; 0 on other boards) + what W's futures depend on that the leaf never saw:
// the seat's POLICY in the futures (W plays each seat's own bot, a person's seat the reference player: the strategy dials as numbers, and the
// seat's strength against the other seats), the target and points still to win, the decider (whose cards W keeps true), the set-up, the
// board family. { dv: true }: the decider's view (the other seats hold their EXPECTED hidden cards, as W samples them).
// Trained by tests/vnet/train.mjs (models: a softmax-over-seats boosted-tree model or a small MLP; tests/vnet/lib.mjs).
import { gbmFeatures, GBM_NAMES, SEA_NAMES, gbmFeaturesSea } from "../../src/sim/odds/leaf-gbm.js";

const LV = { simple: 0, medium: 1, complex: 2 }, TR = { conservative: 0, balanced: 1, aggressive: 2 }, AW = { none: 0, basic: 1, advanced: 2 };
export const POL_NAMES = ["polPlace", "polExp", "polTrade", "polDev", "polAware", "polSum", "polSum-mean", "polSum-max"];
export const EXTRA_NAMES = ["isMe", "wp", "toWin", "toWin-minOthers", "vpHidden", "devCount", "devCount-max", "setup", "setupPieces", "rolled",
  "sea", "mapBoard", "big", "incTot-max", "incTot-sum", "handTot-sum", "bankLow"];
export const VN_NAMES = [...GBM_NAMES, ...SEA_NAMES, ...POL_NAMES, ...EXTRA_NAMES];
const NG = GBM_NAMES.length, NS = SEA_NAMES.length;
const pol = (s) => { s = s || {}; const a = [LV[s.placement] ?? 1, LV[s.expansion] ?? 1, TR[s.trading] ?? 1, s.devCards === "strategic" ? 1 : 0, AW[s.awareness] ?? 1]; return [...a, a[0] + a[1] + a[3] + a[4]]; };

/** Per-seat feature rows (VN_NAMES) of the position g stands on; me = the decider (W's view: the seat whose cards are known), -1: none.
 *  The seats' strategies must be W's policy (loadForW / setPolicy: a person's seat plays the reference player). */
export function vnetFeatures(g, me = -1, o = {}) {
  if (o.dv && g._aiCardTrack) return deciderView(g, me, () => vnetFeatures(g, me, { ...o, dv: false }));
  const P = g.players, n = P.length, base = g.sea ? gbmFeaturesSea(g) : gbmFeatures(g).map((r) => r.concat(new Array(NS).fill(0)));
  const wp = g.winPoints || 10, iVp = GBM_NAMES.indexOf("vp"), iInc = GBM_NAMES.indexOf("incTot");
  const pl = P.map((p) => pol(p.strategy));
  const toWin = P.map((p) => wp - p.victoryPoints), dev = P.map((p) => { let c = p.devVictoryPoints || 0; for (const k in p.devCards) c += (p.devCards[k] || 0) + (p.newDevCards[k] || 0); return c; });
  const hand = P.map((p) => Object.values(p.resources).reduce((a, b) => a + b, 0));
  let bank = 19; if (g.bank) bank = Math.min(...Object.values(g.bank));
  const vid = g.variant?.id || g.settings?.board || "island", mapB = vid === "lake" || vid === "isthmus" || vid === "shape" ? 1 : 0;
  let incMax = 0, incSum = 0; base.forEach((r) => { incSum += r[iInc]; if (r[iInc] > incMax) incMax = r[iInc]; });
  return base.map((r, q) => {
    let sm = 0, mx = -1e9, tw = 1e9, dm = 0;
    for (let j = 0; j < n; j++) if (j !== q) { sm += pl[j][5]; if (pl[j][5] > mx) mx = pl[j][5]; if (toWin[j] < tw) tw = toWin[j]; if (dev[j] > dm) dm = dev[j]; }
    const p = P[q], pieces = p.settlements.size + p.cities.size;
    return r.concat(pl[q], [pl[q][5] - sm / (n - 1), pl[q][5] - mx],
      [q === me ? 1 : 0, wp, toWin[q], toWin[q] - tw, (p.victoryPoints - (p.publicVictoryPoints ?? p.victoryPoints)), dev[q], dev[q] - dm, g.setupPhase ? 1 : 0, g.setupPhase ? pieces : 2,
        g.phase === "main" ? 1 : 0, g.sea ? 1 : 0, mapB, n >= 5 ? 1 : 0, r[iInc] - incMax, incSum, hand.reduce((a, b) => a + b, 0), bank]);
  });
}

const RS = ["wood", "brick", "sheep", "wheat", "ore"], DT = ["knight", "victoryPoint", "roadBuilding", "yearOfPlenty", "monopoly"];
/** Run fn with every seat but me holding its EXPECTED hidden cards as W's decider samples them (mc/determinize.js): the hand from the public
 *  card tracker's estimate (hand size kept, fractional), the development cards and hidden point cards spread over the unseen pool's
 *  composition (the deck and the other seats' hidden cards). The true cards are put back afterwards. */
export function deciderView(g, me, fn) {
  const P = g.players, keep = P.map((p) => ({ r: { ...p.resources }, d: { ...p.devCards }, nd: { ...p.newDevCards }, dvp: p.devVictoryPoints, vp: p.victoryPoints }));
  try {
    const pool = {}; DT.forEach((t) => (pool[t] = 0)); let tot = 0;
    for (const c of g.devDeck || []) if (c in pool) { pool[c]++; tot++; }
    const hid = P.map((p) => { if (p.id === me) return 0; let h = p.devVictoryPoints || 0; pool.victoryPoint += h; for (const t of DT) if (t !== "victoryPoint") { const k = (p.devCards[t] || 0) + (p.newDevCards[t] || 0); pool[t] += k; h += k; } tot += h; return h; });
    P.forEach((p, q) => {
      if (q === me) return;
      const n = RS.reduce((a, r) => a + p.resources[r], 0);
      if (n > 0 && g._aiEstimate) { const T = g._aiTrk(), sv = { ...T.est[q] }, e = { ...g._aiEstimate(p) }; Object.assign(T.est[q], sv); const s = RS.reduce((a, r) => a + Math.max(0, e[r] || 0), 0); if (s > 0) RS.forEach((r) => (p.resources[r] = (Math.max(0, e[r] || 0) * n) / s)); }
      const h = hid[q]; if (!tot) return;
      p.victoryPoints -= p.devVictoryPoints || 0;
      for (const t of DT) { if (t === "victoryPoint") continue; p.devCards[t] = (h * pool[t]) / tot; p.newDevCards[t] = 0; }
      p.devVictoryPoints = (h * pool.victoryPoint) / tot; p.victoryPoints += p.devVictoryPoints;
    });
    return fn();
  } finally { P.forEach((p, q) => { const k = keep[q]; Object.assign(p.resources, k.r); Object.assign(p.devCards, k.d); Object.assign(p.newDevCards, k.nd); p.devVictoryPoints = k.dvp; p.victoryPoints = k.vp; }); }
}

const TYPED = new WeakMap();
const typed = (T) => { let X = TYPED.get(T); if (!X) { X = { f: Int16Array.from(T.f), t: Float64Array.from(T.t), r: Int32Array.from(T.r), root: Int32Array.from(T.root) }; TYPED.set(T, X); } return X; };
/** The score of one feature row under model M: trees (DFS layout, as odds/leaf-gbm.js) or a small MLP (M.mlp: tanh hidden layers on
 *  standardised features). */
export function vnetScore(row, M) {
  if (M.mlp) {
    let h = row.map((x, i) => (x - M.mu[i]) / M.sd[i]);
    for (let L = 0; L < M.mlp.length; L++) {
      const { W, b } = M.mlp[L], last = L === M.mlp.length - 1, o = new Array(b.length);
      for (let k = 0; k < b.length; k++) { let s = b[k]; const w = W[k]; for (let i = 0; i < h.length; i++) s += w[i] * h[i]; o[k] = last ? s : Math.tanh(s); }
      h = o;
    }
    return h[0];
  }
  let s = M.b || 0;
  const { f, t, r, root } = typed(M);
  for (let k = 0; k < root.length; k++) { let nd = root[k], fi; while ((fi = f[nd]) >= 0) nd = row[fi] <= t[nd] ? nd + 1 : r[nd]; s += t[nd]; }
  return s;
}
/** Softmax of scores. */
export function softmax(sc) { let mx = -1e9; for (const x of sc) if (x > mx) mx = x; const e = sc.map((x) => Math.exp(x - mx)); const z = e.reduce((a, b) => a + b, 0); return e.map((x) => x / z); }
/** V: every seat's win chance of the position g stands on (W's policy on the seats; me: the decider). A finished game: the winner 1. */
export function vnetProbs(g, me = -1, M) {
  if (g.winner) return g.players.map((p) => (p.id === g.winner.id ? 1 : 0));
  const Mm = (M && M.groups) ? M.groups[vnetGroup(g)] || M.groups.all : M;
  return softmax(vnetFeatures(g, me).map((r) => vnetScore(r, Mm)));
}
/** The model group of a position (V may hold a model per group). */
export const vnetGroup = (g) => (g.sea ? "sea" : "land");
/** The phase of a position for V's residual table: the set-up, then the leader's progress to the target (early < 50%, mid < 75%, late). */
export const phaseOf = (setup, lead, wp) => (setup ? "setup" : lead < 0.5 * wp ? "early" : lead < 0.75 * wp ? "mid" : "late");
/** The variant group of V's residual table: Seafarers boards, 5-6 seats, the rest (3-4 seats on land). */
export const groupOf = (v, n) => (v === "sea" || v === "rsea" || v === "seafarers" || v === "randsea" ? "sea" : n >= 5 ? "big" : "land");
