// v2.0.41 THE LINE SMOOTHER (pure: no DOM, no engine). The review's win-chance line is W (src/sim/mc/w.js) at every distinct position of the
// game. W of one position is unbiased but noisy (a future is a whole game, a win or a loss: about 3 points of noise a seat at 24-64 futures,
// control variate included), while the true chances move little from one position to the next. Measured: the noise of two positions next to
// each other is only weakly related (correlation 0.37 at one step, 0.16 at four; the futures share the game's clock, not their outcome), so the
// line carries much more information than any one position. The smoother reads it as a state-space model, per seat:
//   true value      u_{k+1} = u_k + k_V (V_{k+1} - V_k) + eta_k      eta_k ~ N(0, tau^2): how far the chances move in one step (tau by the
//                                                                     step's kind: a chance step, a roll / a card drawn / the robber, or a
//                                                                     decision; and by the phase of the game)
//   measured        W_k = u_k + eps_k                                 eps_k ~ N(0, (c se_k)^2), se_k W's own standard error (its futures)
// and returns the posterior mean of every u_k given the WHOLE line (Kalman filter forward, Rauch-Tung-Striebel smoother back). The seats
// are put back on the simplex afterwards. The result is not an observation (the last step can be the winning move).
// tau / c were fitted WITHOUT a reference (tests/vnet/tune-smooth.mjs: two independent seeds of 6 training games, calib199 s100 s105 s110
// s113 s118 s128; the error against the other seed's W less that W's own se^2 is the error against the truth).
// EVENTS (a roll, the robber, a discard, a card played) are known moments where the chances can jump. With one tau for every step, the
// smoother spread a big roll over the positions around it: measured (tests/vnet/README.md), the line showed 36% of a big jump one position
// BEFORE it and only 27% of a big roll's change on the roll's own step, so the review's key moments (dice / the rest of the turn) moved the
// roll's effect onto the moves. An event's step therefore gets its own tau: sqrt(tau^2 + D^2), D the change the raw line shows across it
// (the mean of adW positions after less the mean of adW before, ad x its noise taken out, the largest seat): a real jump stays on its step,
// noise does not open one. Measured on the 5 line-noise games (ui191, calib199 s1 / s103 / s108 / s122; 3 seeds; against a 1024-future W at
// every 2nd distinct position and before / after every roll, its own noise taken out), raw cv -> v2.0.41 (ad 2, adW 3):
//   the line 3.89 -> 3.02 points (variance 14.4 -> 8.0, bias^2 0.7 -> 1.2; sd across seeds 3.01 -> 2.26; one tau: 2.82; v2.0.39: 15.5)
//   a roll's step (dice) 4.86 -> 2.83, a big one (>= 5 points) 6.18 -> 4.77; the rest of the turn 3.99 -> 1.99; a turn 5.09 -> 3.27;
//   a round 5.41 -> 3.95; a big jump shown before it 12% (one tau: 36%; raw ~0); the calibration on the games' real winners is better.
// V (the value network distilled from W, tests/vnet/) can carry the line through a step (kV > 0): measured, it adds nothing that counts
// (its error on a step is as large as the step), so kV = 0.
// Everything is computed from the stored W entries, on the page (0.15 ms for a 300-position line); nothing is stored.
export const LS = {
  ver: "ls2",
  tau: { chance: 0.025, decision: 0.025, setup: 0.1, chanceL: 0.06, decisionL: 0.06, event: 0.025, eventL: 0.06 }, // per step (L: the last quarter of the game's rounds) (fraction of win chance), fitted on training games (tests/vnet/README.md)
  c: 1, // W's standard error as it is (its scale fitted with tau)
  floor: 0.5, // a seat's se is at least floor / F (a seat that never won in F futures is not known to be at 0 exactly)
  kV: 0, // the value network's share of a step (0: the smoother alone)
  ad: 2, // EVENTS (a roll, the robber, a discard, a card played: a known moment the chances can jump): the step's tau grows by the change the
  adW: 3, //   raw line shows across it (the mean of adW positions after less the mean of adW before, ad x its noise taken out; the largest seat). 0: off
  on: true, // the review line reads the smoothed values (src/review/ledger.js led.v); false: W as measured
};
const CHANCE = new Set(["roll", "turn", "buy", "robber"]), EVENT = new Set(["roll", "turn", "robber", "discard", "play"]);
/** The kind of the step that starts at a record of kind k: "setup" | "chance" | "decision"; late (the record's round in the last quarter of
 *  the game's rounds): "chanceL" | "decisionL". */
export const stepKind = (k, late = false) => (k === "setup" ? "setup" : (EVENT.has(k) ? "event" : CHANCE.has(k) ? "chance" : "decision") + (late ? "L" : ""));
/** The step kinds of a line: recs (the review's records, { k, t }), heads (the record index of every position, in order). */
export function lineKinds(recs, heads) {
  let T = 0; for (const r of recs) if (r && r.k !== "setup" && r.t > T) T = r.t;
  return heads.map((i) => { const r = recs[i]; return stepKind(r?.k, !!r && r.k !== "setup" && T > 0 && r.t > 0.75 * T); });
}

const tauOf = (kind, o) => (typeof kind === "number" ? kind : o.tau[kind] ?? o.tau.decision); // (a number: the step's own tau)
/** One seat: obs[k] (W or null: not measured), sd[k] (its noise sd), kinds[k] (the step from k to k+1), V[k] (or null), last: the exact value
 *  after the last position (null: none). Returns the smoothed values (Float64Array). */
export function smoothSeat(obs, sd, kinds, V, o = LS, last = null) {
  const N = obs.length, m = new Float64Array(N), P = new Float64Array(N), mp = new Float64Array(N), Pp = new Float64Array(N);
  let prior = 0.5; for (let k = 0; k < N; k++) if (obs[k] != null) { prior = obs[k]; break; }
  for (let k = 0; k < N; k++) {
    if (k === 0) { mp[0] = prior; Pp[0] = 1; } else { const t = tauOf(kinds[k - 1], o); mp[k] = m[k - 1] + (o.kV && V && V[k] != null && V[k - 1] != null ? o.kV * (V[k] - V[k - 1]) : 0); Pp[k] = P[k - 1] + t * t; }
    let a = mp[k], b = Pp[k];
    if (obs[k] != null) { const r = (o.c * sd[k]) ** 2, K = b / (b + r); a += K * (obs[k] - a); b *= 1 - K; }
    m[k] = a; P[k] = b;
  }
  if (last != null && N) { // the result after the last position: an exact observation one step on
    const t = tauOf(kinds[N - 1], o), b = P[N - 1] + t * t, K = P[N - 1] / b; m[N - 1] += K * (last - m[N - 1]); P[N - 1] *= 1 - K;
  }
  const s = Float64Array.from(m);
  for (let k = N - 2; k >= 0; k--) { const J = P[k] / Pp[k + 1]; s[k] = m[k] + J * (s[k + 1] - mp[k + 1]); }
  return s;
}
/** The events' steps as numbers (their own tau): sqrt(tau^2 + D^2), D^2 the largest seat's (mean of the next adW measured positions - mean of
 *  the adW up to k)^2 less ad x its variance (se^2 of the means); other steps as they are. */
export function eventTaus(E, kinds, n, o = LS) {
  return kinds.map((kd, k) => {
    if (typeof kd !== "string" || !kd.startsWith("event")) return kd;
    const L = [], R = []; for (let j = k; j >= 0 && L.length < o.adW; j--) if (E[j]) L.push(E[j]); for (let j = k + 1; j < E.length && R.length < o.adW; j++) if (E[j]) R.push(E[j]);
    const t0 = o.tau[kd] ?? o.tau.decision; if (!L.length || !R.length) return t0;
    let D2 = 0;
    for (let q = 0; q < n; q++) {
      const m = (A) => A.reduce((a, x) => a + x.v[q], 0) / A.length, v = (A) => A.reduce((a, x) => a + (x.se ? x.se[q] : 0) ** 2, 0) / A.length ** 2;
      D2 = Math.max(D2, (m(R) - m(L)) ** 2 - o.ad * (v(L) + v(R)));
    }
    return Math.sqrt(t0 * t0 + D2);
  });
}
/** The whole line: E[k] = { v, se, F } (a measured position) or null, kinds[k] the step's kind from position k, n seats, fin: the result
 *  (per seat, or null), Vs[k]: V per seat (optional). Returns per position the smoothed chances (on the simplex). */
export function smoothLine(E, kinds, n, fin = null, Vs = null, o = LS) {
  const N = E.length, out = Array.from({ length: N }, () => new Array(n).fill(0));
  if (o.ad) kinds = eventTaus(E, kinds, n, o);
  for (let q = 0; q < n; q++) {
    const obs = E.map((e) => (e ? e.v[q] : null)), sd = E.map((e) => (e ? Math.max(e.se ? e.se[q] : 0, o.floor / Math.max(1, e.F || 1)) : 1));
    const s = smoothSeat(obs, sd, kinds, Vs ? Vs.map((v) => (v ? v[q] : null)) : null, o, fin ? fin[q] : null);
    for (let k = 0; k < N; k++) out[k][q] = s[k];
  }
  return out.map((v) => { const c = v.map((x) => Math.min(1, Math.max(0, x))), t = c.reduce((a, b) => a + b, 0); return t > 0 ? c.map((x) => x / t) : c; });
}
