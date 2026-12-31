// The final choice of a race as a posterior mean: what the futures of an option add to its start value counts by how many futures it got.
//   value = S + n / (n + c) x (F - S)      S: start value (the worked-out own turn), n: its futures, F: their mean, c: learned (engine-posterior-model.js)
// c stands for noise of one future / spread of what the futures rightly add. Learned from the real worth of moves (scripts/posterior/version.py), one for each way of playing the futures: never set by hand.
import { POSTERIOR } from "./engine-posterior-model.js";

/** The option `posterior` -> { c } | null (off). true is refused: every version of the futures has its own constant. */
export function posteriorOf(x) {
  if (!x) return null;
  const m = typeof x === "string" ? POSTERIOR[x] : x;
  if (!m || !("c" in m) || !(m.c === null || m.c >= 0)) throw new Error(`posterior: no learned constant for ${JSON.stringify(x)}`);
  return m;
}
/** Mean of every option on the same luck: future j is the same luck for all, so an option that stopped early is set against the options that ran on, on the futures it
 *  shares with them: mean over its own futures of (its value - their mean) + their mean over all futures. With equal numbers this is the plain mean. V: [per option [values]] */
export function evenMeans(V) {
  const N = Math.max(0, ...V.map((v) => v.length)), full = V.filter((v) => v.length === N), L = Array.from({ length: N }, (_, j) => full.reduce((a, v) => a + v[j], 0) / full.length), all = L.reduce((a, x) => a + x, 0) / N;
  return V.map((v) => (v.length === N ? v.reduce((a, x) => a + x, 0) / N : v.length ? v.reduce((a, x, j) => a + x - L[j], 0) / v.length + all : null));
}
/** S: [start value], V: [futures], c -> [value]; without futures the start value. */
export const posteriorValues = (S, V, c) => evenMeans(V).map((f, k) => (f == null || c === null ? S[k] : S[k] + (V[k].length / (V[k].length + c)) * (f - S[k])));
