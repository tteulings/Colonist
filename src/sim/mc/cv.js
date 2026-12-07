// v2.0.41 W's CONTROL VARIATE ("cv1"): the luck of the chance events inside a future, valued by a fitted model, taken out of the future's score.
// A future of W is scored 1 (this seat won) or 0. Much of what decides it is chance that is known as it happens: the dice of every roll, the
// development card drawn, the hidden point cards a seat was dealt when the future was sampled. For each such event e with a known
// distribution, a feature vector f(e, outcome) of the state is measured for the outcome that came and for every outcome it could have been:
//   u = f(actual) - sum over outcomes p(outcome) f(outcome)          (the event's luck; its mean is 0 given everything before it)
// and the future's score of seat q becomes  y_q - z_q,  z_q = beta . (X_q - mean of the other seats' X),  X_q = the sum over the future's
// events of u_q x phi_q (phi: the seat's state at the event: points, hand size, how far into the future). Whatever beta is, every term has
// mean 0, so W stays exactly unbiased (E[y - z] = E[y]); beta (fitted offline to make y - z vary as little as possible, per variant group:
// src/sim/odds/cv-luck-model.js, tests/cv/fit.mjs) only decides how much of the variance goes. The seats' scores still sum to 1 per future
// (the z_q sum to 0). Events and their features (one block of columns each, in this order):
//   dice   (11 x 6): per roll (not a preset roll), the 2d6 distribution (p = ways/36): cards of each resource the seat's buildings produce
//                    (a 7: the discard of half a hand over the limit, from the largest pile), cards discarded, and whether the seat can then
//                    pay for a city / settlement / development card / road, and its cards short of a city + a settlement; x phi
//                    (1, v, v^2, close: points >= target - 2, hand / 7, late: 6+ rounds into the future), v = points / target.
//   dev    (5 x 2):  per development card bought, the card drawn against the deck's composition (the deck is a uniform shuffle of what is
//                    left, so the next card is uniform over it), per type; x (1, v).
//   hidden (1 x 2):  per future, the hidden point cards dealt to the seats whose cards were sampled (determinize: a uniform deal from the
//                    unseen pool) against their expectation (cards x points in the pool / pool size); x (1, v).
// Robber placement, steals and the bots' own choices are not variates (a steal was measured: no gain). Cost: one board pass and 11 outcome
// evaluations per roll (a few microseconds; measured in the notes of src/sim/mc/w.js).
import { CV_MODEL } from "../odds/cv-luck-model.js";

const RS = ["wood", "brick", "sheep", "wheat", "ore"], DT = ["knight", "victoryPoint", "roadBuilding", "yearOfPlenty", "monopoly"];
const P36 = [0, 0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1].map((x) => x / 36);
const C_CITY = [0, 0, 0, 2, 3], C_SETT = [1, 1, 1, 1, 0], C_DEV = [0, 0, 1, 1, 1], C_ROAD = [1, 1, 0, 0, 0];
export const CV_DICE = 11, CV_PHI = 6, CV_DEV = 5, CV_K = CV_DICE * CV_PHI + CV_DEV * 2 + 2; // 78 columns
const OFF_DEV = CV_DICE * CV_PHI, OFF_HID = OFF_DEV + CV_DEV * 2;
/** The variant group whose coefficients W uses on game g. */
export const cvGroup = (g) => (g.sea ? "sea" : g.players.length <= 3 ? "c3" : g.players.length >= 5 ? "c56" : "c4");

const miss = (h, c) => { let a = 0; for (let i = 0; i < 5; i++) { const d = c[i] - h[i]; if (d > 0) a += d; } return a; };
/** the 11 dice features of a hand h (5 counts; d = cards discarded) */
function diceF(out, h, d, setts) {
  for (let i = 0; i < 5; i++) out[i] = h[i];
  const mc = miss(h, C_CITY), ms = miss(h, C_SETT);
  out[5] = d; out[6] = mc === 0 && setts > 0 ? 1 : 0; out[7] = ms === 0 ? 1 : 0; out[8] = miss(h, C_DEV) === 0 ? 1 : 0; out[9] = miss(h, C_ROAD) === 0 ? 1 : 0;
  out[10] = Math.min(mc, 5) + Math.min(ms, 4);
}

/** The control variate of one W run on game g: install() puts the event hooks on g (own properties, so the engine's own calls reach them),
 *  begin() starts a future (t0: its first round), hidden(me, before) / its result after the hidden cards were sampled, z() the future's
 *  corrections per seat (needs beta: CV_MODEL[group]; raw: X per seat for fitting), uninstall() takes the hooks off. */
export function makeCV(g, { beta = null } = {}) {
  const n = g.players.length, X = Array.from({ length: n }, () => new Float64Array(CV_K));
  const add = Array.from({ length: 13 }, () => Array.from({ length: n }, () => new Float64Array(5)));
  const h = new Float64Array(5);
  let t0 = 0, on = false;
  const own = {}, keep = {};
  const vOf = (p) => p.victoryPoints / (g.winPoints || 10);
  // per-seat scratch (reused every roll): the 11 features of every outcome, their expectation, phi
  const PER = Array.from({ length: n }, () => Array.from({ length: 13 }, () => new Float64Array(CV_DICE))), EE = Array.from({ length: n }, () => new Float64Array(CV_DICE)), PHI = Array.from({ length: n }, () => new Float64Array(CV_PHI));
  /** a roll from the pre-roll state: every outcome's features and their expectation (take(total) then adds u x phi) */
  function preRoll() {
    const P = g.players, G = g.geometry, lim = (g.settings && g.settings.discardLimit) || 7, wp = g.winPoints || 10;
    for (let t = 2; t <= 12; t++) for (let q = 0; q < n; q++) add[t][q].fill(0);
    for (const hex of G.hexes) {
      if (!hex.number || hex.id === g.robberHexId) continue; const ri = RS.indexOf(hex.resource); if (ri < 0) continue;
      for (const id of hex.nodes) { const nd = G.nodes[id]; if (nd.owner == null || nd.structure == null) continue; add[hex.number][nd.owner][ri] += nd.structure === "city" ? 2 : 1; }
    }
    for (let q = 0; q < n; q++) {
      const p = P[q], r = p.resources, setts = p.settlements.size, e = EE[q], ph = PHI[q];
      let hand = 0; for (let i = 0; i < 5; i++) hand += r[RS[i]];
      const v = p.victoryPoints / wp;
      ph[0] = 1; ph[1] = v; ph[2] = v * v; ph[3] = p.victoryPoints >= wp - 2 ? 1 : 0; ph[4] = hand / 7; ph[5] = g.turn - t0 >= 6 ? 1 : 0;
      e.fill(0);
      for (let t = 2; t <= 12; t++) {
        let d = 0;
        if (t === 7) {
          for (let i = 0; i < 5; i++) h[i] = r[RS[i]];
          if (hand > lim) { let k = Math.floor(hand / 2); d = -k; while (k > 0) { let mi = 0; for (let i = 1; i < 5; i++) if (h[i] > h[mi]) mi = i; h[mi]--; k--; } }
        } else { const a = add[t][q]; for (let i = 0; i < 5; i++) h[i] = r[RS[i]] + a[i]; }
        const f = PER[q][t]; diceF(f, h, d, setts);
        const pt = P36[t]; for (let m = 0; m < CV_DICE; m++) e[m] += pt * f[m];
      }
    }
  }
  function take(total) {
    for (let q = 0; q < n; q++) {
      const a = PER[q][total], e = EE[q], x = X[q], ph = PHI[q];
      for (let m = 0; m < CV_DICE; m++) { const u = a[m] - e[m]; if (u === 0) continue; const o = m * CV_PHI; for (let k = 0; k < CV_PHI; k++) x[o + k] += u * ph[k]; }
    }
  }
  own.executeRollPhase = function (player) {
    if (!on || this.phase !== "pre_roll" || this.setupPhase || this.diceResult || this.winner) return keep.executeRollPhase.call(this, player);
    preRoll(); const res = keep.executeRollPhase.call(this, player);
    if (this.lastRoll >= 2 && this.lastRoll <= 12) take(this.lastRoll);
    return res;
  };
  own.buyDevelopmentCard = function (p) {
    if (!on || !this.devDeck || !this.devDeck.length) return keep.buyDevelopmentCard.call(this, p);
    const D = this.devDeck, L = D.length, comp = [0, 0, 0, 0, 0], top = D[L - 1];
    for (let i = 0; i < L; i++) { const k = DT.indexOf(D[i]); if (k >= 0) comp[k] += 1 / L; }
    const v = vOf(p), ok = keep.buyDevelopmentCard.call(this, p);
    if (ok) { const x = X[p.id]; for (let k = 0; k < CV_DEV; k++) { const u = (top === DT[k] ? 1 : 0) - comp[k]; x[OFF_DEV + 2 * k] += u; x[OFF_DEV + 2 * k + 1] += u * v; } }
    return ok;
  };
  const cv = {
    X,
    install() { for (const k of Object.keys(own)) { keep[k] = g[k]; g[k] = own[k]; } },
    uninstall() { for (const k of Object.keys(own)) { if (Object.prototype.hasOwnProperty.call(g, k)) delete g[k]; if (Object.prototype.hasOwnProperty.call(keep, k) && g[k] !== keep[k]) g[k] = keep[k]; } on = false; },
    begin() { t0 = g.turn | 0; for (const x of X) x.fill(0); on = true; },
    /** before the hidden cards are sampled: the seats `who` (sampled) and their hidden development cards, the pool's point cards */
    hiddenBefore(who) {
      const P = g.players; let V = 0, T = g.devDeck ? g.devDeck.length : 0;
      if (g.devDeck) for (const c of g.devDeck) if (c === "victoryPoint") V++;
      const hc = who.map((q) => { const p = P[q]; let c = p.devVictoryPoints || 0; for (const t of DT) if (t !== "victoryPoint") c += (p.devCards[t] || 0) + (p.newDevCards[t] || 0); V += p.devVictoryPoints || 0; T += c; return c; });
      return { who, hc, V, T, v: who.map((q) => (P[q].victoryPoints - (P[q].devVictoryPoints || 0)) / (g.winPoints || 10)) };
    },
    hiddenAfter(b) {
      if (!b || !b.T) return;
      b.who.forEach((q, i) => { const u = (g.players[q].devVictoryPoints || 0) - (b.hc[i] * b.V) / b.T; X[q][OFF_HID] += u; X[q][OFF_HID + 1] += u * b.v[i]; });
    },
    /** the future's corrections per seat (sum 0), with the group's beta */
    z() {
      on = false;
      const B = beta || CV_MODEL[cvGroup(g)], out = new Array(n).fill(0);
      if (!B) return out;
      const tot = new Float64Array(CV_K); for (const x of X) for (let k = 0; k < CV_K; k++) tot[k] += x[k];
      for (let q = 0; q < n; q++) { let s = 0; const x = X[q]; for (let k = 0; k < CV_K; k++) s += B[k] * (x[k] - (tot[k] - x[k]) / (n - 1)); out[q] = s; }
      const m = out.reduce((a, b) => a + b, 0) / n; return out.map((s) => s - m); // (exactly 0 in sum; float noise only)
    },
  };
  return cv;
}
