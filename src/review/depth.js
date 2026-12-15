// w67 REVIEW DEPTH (pure: no DOM, no engine). How many futures the win-chance estimator W (src/sim/mc/w.js) plays per position in the
// review, and which bots play those futures. Measured (scripts/wfut-w67.mjs, 8 games, 50 decisions, a 4096-future reference): the error of
// the gap best - played (CRN-paired) is +-6.5 points at Standard (adaptive, cap 64), +-2.9 at 256 futures, +-1.5 at 1024; a grade flips
// against the reference in 53% / 36% / 22% of the decisions.
//   std    Standard: today's review, unchanged (W adaptive cap 64 for the line, the grades from the review search). The page only SHOWS the
//          error (W's own se next to the win chance, the gap's se next to a move's gap).
//   deep   Diep / Deep: W at 256 futures for the line AND for the moves: a decision's numbers come from the W gap (W after the review's best
//          move - W after the played move, the same futures: common random numbers); a move is a mistake / blunder only when that gap is at
//          least twice its own +- (score.js vcOf: SE_CLEAR); else the close / lean words.
//   super  Super diep / Super deep: 1024 futures, one decision at a time on request (about 28 s on a phone), never the whole game.
// The rollout policy (who plays the futures): the reviewed seat as Expert (W's default: the reference player) or Builder / Trader / Shark; the
// other seats as themselves (default) or all Expert. Opt-in: with the defaults the stored W entries are the Standard ones and nothing changes.
// STORE (R.luck.dp, saved with the review): one bucket per policy, keyed by dpKey(pol) (= W_ID + the policy tag, so caches of two policies
// never mix): { l: { c: entry }, a: { i: entry }, b: { i: entry } }
//   l  W of distinct position c in the line reader's view (the line)
//   a  W after the played move of decision i (the position before record i+1) in the decider's view (only when the decider is not the reader:
//      for the reader it is l of that position)
//   b  W after the review's best move of decision i (the decider's view)
// An entry is a W result as step-mc.js stores it ({ id, me, F, v, se, o, pt }). Futures j share their seeds at every depth, so W at F futures
// is the first F futures of any longer run: an entry of 1024 futures holds the 256 one (wSlice). The depth of a value is therefore part of its
// identity through (dpKey, F): dpId(F, pol) names it.
import { W_ID, wUnpack, wStats, vcOf, clsOf, markOfCls, accuracyOf } from "../sim/index.js";

export const DEPTHS = { std: { F: 0 }, deep: { F: 256 }, super: { F: 1024 } };
export const DEPTH_KEYS = ["std", "deep", "super"];
export const ROLLOUT_ME = ["expert", "builder", "trader", "shark"];
export const ROLLOUT_OPP = ["self", "expert"];
export const POL_DEFAULT = Object.freeze({ me: "expert", opp: "self" });
/** chunk: futures per worker request (progress and Stop between two requests; the stored entry is extended, never played again) */
export const DP = { chunk: 128 };
export const DEPTH_KEY = "colonist_review_depth", POL_KEY = "colonist_review_rollout";

export const normDepth = (d) => (DEPTH_KEYS.includes(d) ? d : "std");
export const normPol = (p) => ({ me: ROLLOUT_ME.includes(p?.me) ? p.me : "expert", opp: ROLLOUT_OPP.includes(p?.opp) ? p.opp : "self" });
export const polIsDefault = (p) => { const q = normPol(p); return q.me === POL_DEFAULT.me && q.opp === POL_DEFAULT.opp; };
/** "" for the default policy, else "-r<bot>" plus "+oE" when the others all play Expert */
export const polTag = (p) => { const q = normPol(p); return polIsDefault(q) ? "" : `-r${q.me}${q.opp === "expert" ? "+oE" : ""}`; };
/** the store bucket of a policy (W's id + the policy) */
export const dpKey = (pol) => `${W_ID}${polTag(pol)}`;
/** the id of a value at depth F under policy pol */
export const dpId = (F, pol) => `${dpKey(pol)}-F${F}`;
/** the policy as the worker reads it (ev.pol), or null for the default (the worker then does exactly what Standard does) */
export const polEv = (pol) => (polIsDefault(pol) ? null : normPol(pol));

const ls = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (_) { return null; } };
/** the remembered choice (Settings / the review's control): { depth, pol } */
export function readPref() {
  const s = ls(); let depth = "std", pol = { ...POL_DEFAULT };
  try { depth = normDepth(s?.getItem(DEPTH_KEY)); } catch (_) { /* default */ }
  try { const j = s?.getItem(POL_KEY); if (j) pol = normPol(JSON.parse(j)); } catch (_) { /* default */ }
  return { depth, pol };
}
export function writePref({ depth, pol } = {}) {
  const s = ls(); if (!s) return;
  try { if (depth !== undefined) { const d = normDepth(depth); if (d === "std") s.removeItem(DEPTH_KEY); else s.setItem(DEPTH_KEY, d); } } catch (_) { /* private mode */ }
  try { if (pol !== undefined) { if (polIsDefault(pol)) s.removeItem(POL_KEY); else s.setItem(POL_KEY, JSON.stringify(normPol(pol))); } } catch (_) { /* private mode */ }
}

/** the number of futures packed in o (one digit per future; with the control variate a future has more chars: w.js wPack) */
/** "Analyse every game Deep automatically" (off by default) */
export const AUTO_KEY = "colonist_review_autodeep";
export const readAuto = () => ls()?.getItem(AUTO_KEY) === "1";
export function writeAuto(on) { try { if (on) ls()?.setItem(AUTO_KEY, "1"); else ls()?.removeItem(AUTO_KEY); } catch (_) {} }
export const oCount = (o) => { let k = 0; for (const c of o || "") if (c >= "0" && c <= "9") k++; return k; };
/** the first F futures of a packed string */
export function oSlice(o, F) {
  let k = 0; const s = o || "";
  for (let i = 0; i < s.length; i++) if (s[i] >= "0" && s[i] <= "9") { if (k === F) return s.slice(0, i); k++; }
  return s;
}
/** a stored entry is usable: this W, this policy, this view (me), at least F futures */
export const entryOk = (e, pol, me, F = 1) => !!e && e.id === W_ID && (e.pt || "") === polTag(pol) && (e.me ?? -1) === me && typeof e.o === "string" && oCount(e.o) >= F;
/** an entry cut to its first F futures: { F, v, se, o, W (rows) }; n seats */
export function wSlice(e, F, n) {
  const o = oSlice(e.o, F), W = wUnpack(o, n), s = wStats(W, n);
  return { ...e, F: W.length, o, v: s.v, se: s.se, W };
}
/** the Standard entry (Standard's W of the same position and view) whose futures a deep run
 *  extends (only for the default policy: another policy plays other futures) */
export const canExtend = (std, pol, me) => !!std && polIsDefault(pol) && std.id === W_ID && (std.me ?? -1) === me && typeof std.o === "string" && !std.same && !std.skip;

/** THE GAP of a decision at depth F: W after the best move (B) - W after the played move (A) for the mover q, over their first F futures
 *  paired (common random numbers). { gap, se, F, wp, wb, seatsP, seatsB } (fractions) or null (either side has fewer than F futures). */
export function pairGap(A, B, q, n, F) {
  if (!A || !B) return null;
  if (oCount(A.o) < F || oCount(B.o) < F) return null;
  const a = wSlice(A, F, n), b = wSlice(B, F, n), m = Math.min(a.W.length, b.W.length);
  if (m < 2) return null;
  let s = 0; for (let j = 0; j < m; j++) s += b.W[j][q] - a.W[j][q];
  const d = s / m; let v = 0; for (let j = 0; j < m; j++) v += (b.W[j][q] - a.W[j][q] - d) ** 2;
  const se = Math.max(Math.sqrt(v / (m - 1) / m), 1 / (2 * m)); // (floored: a gap of 0 over m futures is not known better than about half a future)
  return { gap: d, se, F: m, wp: a.v[q], wb: b.v[q], seatsP: a.v, seatsB: b.v };
}
/** the verdict class of a gap against its own +- (the >= 2x rule): "clear" (a mistake / blunder may be said), "lean" or "close" (score.js vcOf) */
export const gapVerdict = (gap, se) => vcOf({ best: { se }, loss: Math.max(0, gap) });

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const tryCls = (x) => { try { return clsOf(x); } catch (_) { return null; } };
/** THE SPEED of this device: milliseconds per future in one lane (measured by the deep runs, kept between visits); SPEED_DEFAULT before any run */
export const SPEED_KEY = "colonist_review_speed", SPEED_DEFAULT = 40;
export function readSpeed() { const v = +(ls()?.getItem(SPEED_KEY) || 0); return v > 0 && v < 5000 ? v : SPEED_DEFAULT; }
/** a speed measured on this device (before the first run the screens say "measuring time…", not a number) */
export const hasSpeed = () => { const v = +(ls()?.getItem(SPEED_KEY) || 0); return v > 0 && v < 5000; };
/** one measured chunk: ms for n futures; a slow running mean kept between visits (a sixth of the way per chunk: smoothed over runs) */
export function noteSpeed(ms, n) {
  if (!(n > 0 && ms > 0)) return readSpeed(); const x = ms / n, L = ls(), had = +(L?.getItem(SPEED_KEY) || 0);
  const v = had > 0 ? had + (x - had) / 6 : x; try { L?.setItem(SPEED_KEY, String(Math.round(v * 10) / 10)); } catch (_) {} return v;
}
/** a duration in seconds as a rough time: "~10 s", "~2 min", "~1 h" (rounded up a little: an estimate) */
export function fmtDur(sec) {
  if (!(sec > 0)) return "~0 s";
  if (sec < 55) return `~${Math.max(5, Math.ceil(sec / 5) * 5)} s`;
  if (sec < 3300) return `~${Math.ceil(sec / 60)} min`;
  return `~${Math.round(sec / 360) / 10} h`;
}
/** A time as a band (one source for every estimate on the screens): { k, n } with k the English text to translate ("< 1 min", "~{n} min",
 *  "~1 h", "> 1 h"); the bands are wide on purpose: an estimate, not a clock */
export function band(sec) {
  const m = (sec || 0) / 60;
  if (m < 1) return { k: "< 1 min" };
  for (const [lim, n] of [[2.5, 2], [7, 5], [15, 10], [25, 20], [45, 30]]) if (m <= lim) return { k: "~{n} min", n };
  return m <= 90 ? { k: "~1 h" } : { k: "> 1 h" };
}
/** a close call: a gap smaller than twice its own margin (the >= 2x rule): it may be no loss at all */
export const isCloseCall = (gp, gap, se) => gp > 0 && se > 0 && gap < 2 * se;
/** A stored review result with its numbers from a W gap (gp = pairGap result, depth = "deep" | "super"): the played move's win chance is W
 *  after it, the loss is the gap itself (not less one se: the >= 2x rule reads the plain gap against its se), best.se = the gap's se, and the
 *  accuracy, verdict class and mark follow. The search's own values stay in x.dp0 (so the screens can say what changed). x itself is not
 *  changed. A result without a real choice (forced, trivial, no better move) is returned as it is. */
export function depthResult(x, gp, depth = "deep") {
  if (!x || !gp || !x.best || x.trivial || (x.skip && x.skip !== "trivial") || x.win == null) return x;
  const { lift0, lifted, ...y } = x; if (lift0) Object.assign(y, lift0); // (the same-step lift corrects the search's short look-ahead; W plays to the end)
  const loss = r4(Math.max(0, gp.gap));
  y.dp0 = { win: x.win, loss: x.loss, lossRaw: x.lossRaw, se: x.best.se ?? null, acc: x.acc ?? null, cls: tryCls(x), vc: x.vc ?? null };
  y.win = r4(gp.wp); y.loss = loss; y.lossRaw = loss;
  y.best = { ...x.best, gain: r4(gp.gap), se: r4(gp.se), seats: gp.seatsB ? gp.seatsB.map(r4) : null };
  if (gp.seatsP) y.seats = gp.seatsP.map(r4);
  if (y.acc != null) y.acc = Math.round(accuracyOf(loss) * 10) / 10;
  y.vc = vcOf(y); y.mark = markOfCls(clsOf(y));
  y.dp = { depth, F: gp.F, gap: r4(gp.gap), se: r4(gp.se) };
  return y;
}
/** the results of a review with every decision that has a gap in `gaps` (Map i -> { ...pairGap, depth }) from W */
export function overlayResults(results, gaps) {
  if (!gaps || !gaps.size) return results;
  return results.map((x) => { const g = x && gaps.get(x.i); return g ? depthResult(x, g, g.depth) : x; });
}
/** "5" for a se of 0.049 (whole points, at least 1) */
export const pmText = (se) => String(Math.max(1, Math.round((se || 0) * 100)));
/** the decisions a deep run judges for seat q: a reviewed result with a better move than the played one, a real choice, and a next position */
export function depthTargets(recs, results) {
  return (results || []).filter((x) => x && recs[x.i] && typeof recs[x.i].st === "string" && recs[x.i + 1] && typeof recs[x.i + 1].st === "string"
    && x.best?.label && x.best.label !== x.label && !x.trivial && (!x.skip || x.skip === "trivial") && x.skip !== "trivial" && x.win != null).map((x) => x.i);
}
