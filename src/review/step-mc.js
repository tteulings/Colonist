// v1.90 STEP LEDGER (worker side): the value (every seat's win chance) of a recorded position, on the SAME scale as luck-mc.js (same leaf, depth, play, dice streams),
// so that the change between two consecutive positions telescopes. Futures j use the same seeds in every position (common random numbers).
import { withoutAgents, futures, simulate, capture, loadPosition, mulberry32, candidatesFor, W_ID, wHere, loadForW, wStats, wPack, wUnpack, wCount, W_PAIR, WB_ID, pairRule, pairSettled } from "../sim/index.js"; // step 6: the futures run on the Monte Carlo toolkit; v2.0.40 W
import { referenceStrategy, getBot } from "../bots/registry.js"; // step 4: the review's reference player comes from the bot registry
import { luckLeafOf as leafOf } from "../sim/index.js";
import { packW } from "./ledger.js";
import { playedMove, REVIEW_BUDGET, searchStrategy } from "../sim/index.js";
export const STEP_MC = { futures: 50, depth: 7, seed: 131 };
/** { v: [seats], se: [seats], F } ; rec.st is the position BEFORE the record. */
export function valueAt(g, base, rec, opts = {}) {
  const o = { ...STEP_MC, ...opts }, t0 = performance.now();
  const st = JSON.parse(rec.st), humans = (st.players || []).map((p) => !!p?.isHuman);
  loadPosition(g, { state: { ...st, ...base }, trk: rec.trk, turnSerial: rec.ts, seat: rec.pid });
  g.players.forEach((p, i) => { if (humans[i] || !p.strategy) p.strategy = referenceStrategy(); });
  const n = g.players.length;
  if (o.pass && g.phase === "main" && !g.winner) withoutAgents(g, () => g.endTurn()); // B: "end turn instead" (the pass valuation)
  if (g.winner) return { v: Array.from({ length: n }, (_, q) => (q === g.winner.id ? 1 : 0)), se: Array(n).fill(0), F: 0, W: [], ms: 0 };
  const S0 = capture(g), keepR = Math.random, leaf = leafOf(o.leaf);
  let W;
  try { W = simulate({ g, world: S0, F: futures({ seed: o.seed, offset: o.jOff || 0 }), n: o.futures, turns: o.depth, leaf, headless: false, planMemo: true }).samples[0]; } finally { Math.random = keepR; }
  const F = W.length, v = Array.from({ length: n }, (_, q) => W.reduce((a, w) => a + w[q], 0) / F);
  const se = v.map((m, q) => Math.sqrt(W.reduce((a, w) => a + (w[q] - m) ** 2, 0) / Math.max(1, F - 1) / F));
  return { v, se, F, W, ms: performance.now() - t0 };
}

const norm = (v) => { const s = v.reduce((a, c) => a + c, 0); return s > 0 ? v.map((c) => c / s) : v; };
/** v1.90 one ledger position for the page: { v, se, F, w } with w = the futures (every one normalised to 100%) packed as 2 base-36 characters a value (src/review/ledger.js packW),
 *  so two positions of a game can be paired future by future (same seeds). ev = { rec, F, pass? }; pass: value of "end the turn instead" (progress credit). */
export function posValue(g, base, ev, opts = {}) {
  if (ev.kind === "w" || ev.kind === "wd") return wValue(g, base, ev); // v2.0.40 W2: the worker's "luck" message routes the W kinds through here (src/master/worker.js)
  if (ev.kind === "wb") return wBest(g, base, ev);
  const o = { futures: ev.F || STEP_MC.futures, ...(ev.pass ? { pass: true } : {}), ...(opts.leaf ? { leaf: opts.leaf } : {}) };
  const x = valueAt(g, base, ev.rec, o), W = x.W.length ? x.W.map(norm) : Array.from({ length: o.futures }, () => x.v), F = W.length, n = W[0]?.length || 0;
  const v = Array.from({ length: n }, (_, q) => W.reduce((a, w) => a + w[q], 0) / Math.max(1, F));
  const se = v.map((m, q) => Math.sqrt(W.reduce((a, w) => a + (w[q] - m) ** 2, 0) / Math.max(1, F - 1) / Math.max(1, F)));
  return { kind: "pos", v: v.map((c) => Math.round(c * 1e6) / 1e6), se: se.map((c) => Math.round(c * 1e4) / 1e4), F, w: packW(W), ms: Math.round(x.ms) };
}

// ── v2.0.40 W2: the ledger on THE win-chance estimator W (src/sim/mc/w.js). One stored entry per position:
//   { kind, id: W_ID, F, v, se, o, capped, ms, me }  o = the winner of every future, one char each (wPack; v2.0.41 cv: + its corrections); futures j share their seeds in every
//   position (common random numbers), so two entries pair future by future (wDiff / the ledger's steps). me: the seat whose view it is (the
//   information model "decider", w.js): the line's reader for w: / wr: / wp: (ev.me), the deciding seat for wb: and wd: (two entries that are
//   paired are always of the same view).
const r6 = (x) => Math.round(x * 1e6) / 1e6, r4w = (x) => Math.round(x * 1e4) / 1e4;
/** W of the position the engine stands on, as a stored entry. ev.F (+ ev.o0, the winner chars of futures 0..j0-1 already stored): a fixed
 *  number of futures, only j0..F-1 played (the refinement extends a stored W; the result is the same as F futures from scratch). */
function wEntry(g, kind, ev, extra = {}, adapt = {}) {
  const n = g.players.length, o0 = typeof ev.o0 === "string" && ev.F > wCount(ev.o0) ? ev.o0 : "", vw = { me: ev.me ?? -1, ...(ev.view ? { view: ev.view } : {}) }; // (v2.0.41 wCount: a future packs to more than one char with the control variate)
  const r = wHere(g, ev.F ? { F: ev.F, j0: wCount(o0), ...vw } : { ...adapt, ...vw });
  const W = o0 && r.F ? [...wUnpack(o0, n), ...r.W] : r.W, s = W.length ? wStats(W, n) : { v: r.v, se: r.se };
  return { kind, id: r.id, me: r.me, F: W.length, v: s.v.map(r6), se: s.se.map(r4w), o: o0 && r.F ? o0 + wPack(r) : wPack(r), capped: r.capped, ms: Math.round(r.ms), ...(ev.pt ? { pt: ev.pt } : {}), ...extra };
}
/** w67 the review depth's rollout policy (src/review/depth.js): pol = { me: a bot id for seat `me` (the judged seat / the line's reader), opp:
 *  "expert" (every other seat plays the reference player) | "self" }. Without pol (the default) W's own policy stays (loadForW: a person's seat
 *  plays the reference player, a bot its own strategy): Standard is untouched. */
export function applyRollout(g, pol, me) {
  if (!pol) return;
  const bot = pol.me && pol.me !== "expert" ? getBot(pol.me) : null;
  g.players.forEach((p, q) => {
    if (q === me) { if (bot?.strategy) p.strategy = { ...bot.strategy }; }
    else if (pol.opp === "expert") p.strategy = referenceStrategy();
  });
}
/** `w:<i>` (and `wr:` / `wp:`): W at the position before record ev.rec, seen by seat ev.me (the line's reader; -1: none). ev.pass: "end the
 *  turn instead" first (the progress credit, `wp:`). `wd:<i>` (kind "wd"): W after the played move of another seat's decision i (the position
 *  before record i+1) seen by that seat (ev.me = the decider), the partner of its "wb:".
 *  v2.0.40 W-eff: a `wp:` (ev.pass, adaptive) with ev.pair (the winner chars of the position after the turn's last action, ev.q the player)
 *  stops as soon as the credit (that position - "end the turn instead") is settled for the player (paired sequential stopping). */
export function wValue(g, base, ev) {
  loadForW(g, base, ev.rec);
  if (ev.pol) applyRollout(g, ev.pol, ev.me ?? -1); // w67 (only a deep review with another rollout policy sends one)
  if (ev.pass && g.phase === "main" && !g.winner) withoutAgents(g, () => g.endTurn());
  const P = ev.pass && !ev.F && typeof ev.pair === "string" && ev.pair.length && ev.q != null ? wUnpack(ev.pair, g.players.length) : null;
  return wEntry(g, ev.kind === "wd" ? "wd" : "w", ev, P ? { pv: WB_ID } : {}, P ? { min: W_PAIR.min, until: (W) => pairSettled(W, P, ev.q) } : {}); // (|d| and its SE do not depend on the sign: pass - after or after - pass)
}
/** v2.0.40 put the engine on decision record ev.rec with the review's BEST move (ev.label) played: the review's candidate list at that position
 *  (candidatesFor with the review's budget, listed as evaluateRecord lists them: core/load.js TABLE.search) gives the move by
 *  its label; it is applied ONCE on the loaded position (Math.random = mulberry32(12345), as the search's outcome check), then the mover's W
 *  policy is put back. Returns null (applied) or why not: "n/a" (no such decision here), "label" (the label is not among the candidates:
 *  another engine's list), "illegal". */
export function applyBest(g, base, ev) {
  const rec = ev.rec, kind = rec.k === "setup" ? "setup" : rec.k === "robber" ? "robber" : "main";
  loadForW(g, base, rec);
  if (g.winner) return "n/a";
  const p = g.players[rec.pid], keepS = p.strategy, keepR = Math.random;
  const ls = searchStrategy(); // (evaluateRecord: the mover lists and plays its candidates as the table model's search says, core/load.js TABLE; then plays on by its own strategy)
  if (ls) p.strategy = { ...ls };
  try {
    if (rec.k === "robber") { g.pendingAction = null; g.robberContext = null; } // as evaluateRecord
    const played = playedMove(g, p, rec);
    // w47 a set-up spot: every legal spot is listed (old shortlist order first), so a best spot of any review's list (the old heuristic shortlist or
    // the model-first race) is found by its label
    const C = played ? candidatesFor(g, p, kind, played, kind === "setup" ? { ...REVIEW_BUDGET, setupSelect: "heuristic", topSetup: 999 } : REVIEW_BUDGET) : null;
    const want = g._rushPos ? String(ev.label).replace(/^Wait/, "End turn") : ev.label; // (the stored label says Wait in a Rush game, the engine End turn)
    const x = C ? C.named.find((y, k) => k > 0 && y.label === want) : null;
    if (!x) return C ? "label" : "n/a";
    Math.random = mulberry32(12345);
    return withoutAgents(g, () => C.apply(g, x.c)) === false ? "illegal" : null;
  } finally { Math.random = keepR; p.strategy = keepS; }
}
/** `wb:<i>`: W after the BEST move of decision record ev.rec (ev.label = the review's best.label, any seat; applyBest), as a stored entry;
 *  { skip } when the move cannot be played there. ev.F: a fixed number of futures (tests); the app's are adaptive like "w:".
 *  v2.0.40 W-eff: ev.pair = the winner chars of the position after the PLAYED move (the next position's stored W, ledger.js wbPair): the
 *  futures stop as soon as the difference best - played of the mover is settled (paired sequential stopping, w.js pairSettled / W_PAIR);
 *  without a pair, W's own adaptive rule. The entry carries pv: WB_ID (the rule it was computed under). */
export function wBest(g, base, ev) {
  const skip = applyBest(g, base, ev);
  if (skip) return { kind: "wb", id: W_ID, pv: WB_ID, me: ev.rec.pid, label: ev.label, skip };
  if (ev.pol) applyRollout(g, ev.pol, ev.rec.pid); // w67 (only a deep review with another rollout policy sends one)
  const n = g.players.length, P = !ev.F && typeof ev.pair === "string" && ev.pair.length ? wUnpack(ev.pair, n) : null;
  const adapt = P ? { min: W_PAIR.min, until: (W) => pairSettled(W, P, ev.rec.pid, pairRule(ev.pri)) } : {}; // (pri 2, a routine decision of another seat: the looser rule)
  return wEntry(g, "wb", { F: ev.F, me: ev.rec.pid, ...(ev.view ? { view: ev.view } : {}), ...(ev.F && ev.o0 ? { o0: ev.o0 } : {}), ...(ev.pt ? { pt: ev.pt } : {}) }, { label: ev.label, pv: WB_ID }, adapt); // (w67 ev.o0: a deep review extends a stored W after the best move) // (ev.F: a fixed number of futures, tests; the app: adaptive). The decider's view (w.js)
}
