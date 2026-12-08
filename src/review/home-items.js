// v2.0.43 THE KEY POINTS PAGE (the review's home tab, "Kern" / "Key points"): which measured facts of THIS game are worth a card, in what order.
// Pure: no DOM, no game object. The input is plain numbers (whole percent of win chance), read from the post-game facts store by src/post-home.js (homeInput);
// every number a card shows is a fact of that store. Dynamic: 0 to HM.max items, as many as pass their rule; none passing gives ONE "measured, nothing stood out" card.
//
// THE RULES (trigger · threshold · reliability gate · data source). LINE = the measured error of the win-chance line (about 3 points): every threshold is a multiple of it.
//   luck       own luck total            |luck| >= HM.luck (= verdict TH.luck, 10)          the luck run is done with >= 90% of the rolls valued   luck:<me>
//   wluck      the winner's dice (lost)   winner luck >= HM.wluck (30) and >= 2 x |own luck|  same                                                     luck:<winner>
//   err        costliest REAL error       coach-rules isClearError (gap >= 2x its own margin), cost >= HM.err (5)   the review of the move is final   mv.<i>.cost, mv.<i>.margin
//   start      the set-up                 |after - fair| >= max(HM.startAbs, HM.startRel x fair), or one pick cost >= HM.pick (10)   the set-up picks are reviewed
//                                         (after / fair: the same pair as the Moves board's start row; the words follow verdict.js startHard / startGood)   su.after, su.fair, pick<n>.cost
//   moment     a round swing              |d| >= HM.moment (15), your roll or your move >= HM.momentOwn (40%) of it; named alone when it beats the next by >= HM.momentAlone (6),
//                                         else the two biggest together                                                     rnd.<T>.d / .dice / .move
//   slide      a run of turns             the round line moves >= HM.slide (25) within <= HM.slideTurns (6) turns, at least 2 turns, and no moment item lies inside it   hm.slide.* (the line)
//   outplayed  the winner played better   lost; winner Accuracy - yours >= HM.accGap (10), both with >= HM.few (8) scored moves (the grade class itself is never used)   acc:<seat>, q.n:<seat>
//   pattern    a concrete verdict theme   one of verdict.js's concrete themes that fired as a line under the headline (not the headline itself, not turn / event: the error and luck items)
//   close      close finish               lost by <= HM.closeLost (2) points, or won by <= HM.closeWon (1)                    pts:<seat>
// RANKING: effect in win-chance points (eff), ties by z (eff / its own noise). FOLDING: a moment on the turn of the error or of the named luck roll is folded into that item;
// an error inside a slide window (or the turn before it) is nested in the slide. At most HM.max items.
// While the review runs only the start can fire (pending: the other slots read "measuring"); the UI fixes the order once, when everything is measured.
import { TH as VTH, START_MARGIN, startHard, startGood, CONCRETE } from "./verdict.js";

export const LINE = 3;      // the win-chance line's measured error, points
export const HM = {
  luck: VTH.luck,           // 10 (verdict badluck / lucky / despiteLuck use the same)
  wluck: 30, wluckX: 2,
  err: 5,                   // = verdict TH.mvCost
  startAbs: START_MARGIN + LINE, startRel: 0.25, pick: 10,
  moment: 15, momentOwn: 0.4, momentAlone: 2 * LINE,
  slide: 25, slideTurns: 6,
  accGap: 10, few: 8,       // few = post-ui FEW (a rough Accuracy below it)
  closeLost: VTH.closeLost, closeWon: VTH.closeWon,
  max: 6,
  patternEff: 8,            // the effect of a non win-chance pattern (it has no win-chance number of its own)
};
/** the themes a pattern item may carry: the concrete ones minus those another item already carries (turn: the error item, event: the luck item) */
export const PATTERN_THEMES = CONCRETE.filter((id) => id !== "turn" && id !== "event");
const MOVE_PATTERN = new Set(["city", "settle", "card", "spend", "road"]);
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const abs = Math.abs;

/** the start threshold of a game: max(HM.startAbs, HM.startRel x fair) */
export const startThr = (fair) => Math.max(HM.startAbs, HM.startRel * (fin(fair) ? fair : 25));

// ── the rules, one function each (I: see homeItems) ──
export function luckItem(I) {
  const L = I.luck; if (!fin(L) || abs(L) < HM.luck) return null;
  return { id: "luck", eff: abs(L), z: abs(L) / LINE, up: L > 0, ev: I.luckEv && fin(I.luckEv.T) ? I.luckEv : null, T: I.luckEv?.T ?? null };
}
export function wluckItem(I) {
  if (I.won || !I.winner || !fin(I.winner.luck)) return null;
  const W = I.winner.luck, own = fin(I.luck) ? abs(I.luck) : 0;
  if (W < HM.wluck || W < HM.wluckX * own) return null;
  return { id: "wluck", eff: W / 2, z: W / LINE, w: I.winner.id };
}
export function errItem(I) {
  const es = (I.errs || []).filter((e) => e.clear && fin(e.cost) && e.cost >= HM.err).sort((a, b) => b.cost - a.cost || a.i - b.i);
  if (!es.length) return null;
  const e = es[0], lesson = (I.rules || []).find((r) => (r.ids || []).includes(e.i) && fin(r.cost) && abs(r.cost) >= HM.err) || null;
  return { id: "err", eff: e.cost, z: e.cost / Math.max(fin(e.margin) ? e.margin : LINE, 0.5), i: e.i, T: e.t, n: es.length, lesson: lesson ? lesson.phase : null };
}
export function startItem(I) {
  const F = I.fair, A = I.after; if (!fin(F) || !fin(A)) return null;
  const d = A - F, thr = startThr(F), pos = abs(d) >= thr;
  const pk = (I.picks || []).filter((p) => fin(p.cost) && p.cost >= HM.pick).sort((a, b) => b.cost - a.cost || a.n - b.n);
  if (!pos && !pk.length) return null;
  const eff = Math.max(pos ? abs(d) : 0, pk.length ? pk[0].cost : 0);
  // the words follow the verdict's own rule: "A hard start" / "A strong start" only when startHard / startGood hold; otherwise behind / ahead / a costly pick
  const part = fin(I.part) ? I.part : fin(I.prior) ? A - I.prior : null, tone = startHard(part, F, A) ? "hard" : startGood(part, F, A) ? "strong" : pos ? (d < 0 ? "behind" : "ahead") : "pick";
  return { id: "start", eff, z: eff / LINE, d, pos, pick: pk.length ? pk[0].n : null, tone };
}
/** v2.0.43 the start item's sentence: the outcome against the fair share (d = after - fair) and the picks' own effect (part = after - prior) by their signs.
 *  "aheadCost" / "behindGain" when they point in opposite directions (both are named), "aheadGain" / "behindCost" when they agree; null when either is missing or zero. */
export function startSplit(d, part) {
  if (!fin(d) || !fin(part) || Math.round(d) === 0 || Math.round(part) === 0) return null;
  return d > 0 ? (part < 0 ? "aheadCost" : "aheadGain") : (part > 0 ? "behindGain" : "behindCost");
}
/** the qualifying moments, biggest first */
export function momentsOf(I) {
  return (I.moments || []).filter((m) => fin(m.d) && abs(m.d) >= HM.moment && Math.max((m.dice || 0) * Math.sign(m.d), (m.move || 0) * Math.sign(m.d)) >= HM.momentOwn * abs(m.d))
    .sort((a, b) => abs(b.d) - abs(a.d) || a.T - b.T);
}
export function momentItem(I) {
  const q = momentsOf(I); if (!q.length) return null;
  const top = q[0], two = q.length > 1 && abs(top.d) - abs(q[1].d) < HM.momentAlone;
  const turns = two ? [top.T, q[1].T].sort((a, b) => a - b) : [top.T];
  return { id: "moment", eff: abs(top.d), z: abs(top.d) / LINE, T: top.T, turns, two, up: top.d > 0, own: (top.move || 0) * Math.sign(top.d) >= (top.dice || 0) * Math.sign(top.d) ? "move" : "dice" };
}
/** the biggest change of the round line within <= HM.slideTurns turns (at least two turns): { a, b, d, from, to } or null. line: [[T, pct]] (T = 0 the start) */
export function slideOf(line) {
  if (!Array.isArray(line) || line.length < 3) return null;
  const L = line.filter((p) => fin(p[0]) && fin(p[1])).sort((x, y) => x[0] - y[0]);
  let best = null;
  for (let i = 0; i < L.length; i++) for (let j = i + 2; j < L.length; j++) {
    const a = L[i + 1][0], b = L[j][0]; if (b - a + 1 > HM.slideTurns) break;
    const d = L[j][1] - L[i][1];
    if (!best || abs(d) > abs(best.d) || (abs(d) === abs(best.d) && b - a < best.b - best.a)) best = { a, b, d, from: L[i][1], to: L[j][1] };
  }
  return best;
}
export function slideItem(I, moment) {
  const s = slideOf(I.line); if (!s || abs(s.d) < HM.slide) return null;
  if (moment && moment.turns.some((T) => T >= s.a && T <= s.b)) return null;
  return { id: "slide", eff: abs(s.d), z: abs(s.d) / LINE, a: s.a, b: s.b, d: s.d, from: s.from, to: s.to, up: s.d > 0 };
}
export function outplayedItem(I) {
  if (I.won || !I.winner || !fin(I.acc) || !fin(I.winner.acc)) return null;
  if (!fin(I.scored) || !fin(I.winner.scored) || I.scored < HM.few || I.winner.scored < HM.few) return null;
  const gap = I.winner.acc - I.acc; if (gap < HM.accGap) return null;
  return { id: "outplayed", eff: gap / 2, z: gap / LINE, w: I.winner.id, gap };
}
export function patternItem(I) {
  const vd = I.vd; if (!vd) return null;
  const t = (vd.sec || []).find((x) => PATTERN_THEMES.includes(x.id) && x.id !== vd.kind); if (!t) return null;
  const eff = MOVE_PATTERN.has(t.id) && fin(t.score) ? t.score : HM.patternEff;
  return { id: "pattern", eff, z: eff / LINE, theme: t.id };
}
export function closeItem(I) {
  if (!fin(I.pts)) return null;
  if (!I.won) { if (!fin(I.winnerPts)) return null; const gap = I.winnerPts - I.pts; return gap <= HM.closeLost ? { id: "close", eff: 6 - 2 * gap, z: 3, gap } : null; }
  if (!fin(I.second)) return null; const gap = I.pts - I.second; return gap <= HM.closeWon ? { id: "close", eff: 6 - 2 * gap, z: 3, gap } : null;
}

/** I: { won, n, fair, after, prior, picks:[{n, cost>=0}], luck (null: not measured), luckEv:{T, d}|null, winner:{id, luck, acc, scored}|null, acc, scored,
 *       errs:[{i, t, cost>=0, margin, clear}], rules:[{phase, cost, ids}], moments:[{T, d, dice, move}], line:[[T, pct]], vd:{kind, sec:[{id, score}]}|null,
 *       pts, winnerPts, second, final: everything is measured (false: only the start can fire, the rest is pending) }
 *  -> { items: [item], pending: bool, fallback: bool, all: [every item that fired before folding and the cap] } */
export function homeItems(I) {
  if (!I) return { items: [], pending: true, fallback: false, all: [] };
  const final = I.final !== false;
  const st = startItem(I);
  if (!final) return { items: st ? [st] : [], pending: true, fallback: false, all: st ? [st] : [] };
  const mo = momentItem(I);
  let W = [luckItem(I), wluckItem(I), errItem(I), st, mo, slideItem(I, mo), outplayedItem(I), patternItem(I), closeItem(I)].filter(Boolean);
  const all = W.slice();
  W = W.filter((w) => !(HEADLINE_SAME[w.id] && I.vd && w.id === I.vd.kind)); // the headline already says it, with the same numbers: not drawn twice
  W = fold(W);
  W.sort(rank);
  const items = W.slice(0, HM.max);
  return { items, pending: false, fallback: !items.length, all };
}
/** items the verdict headline can be (kind outplayed / close): when it is, the item adds nothing and is left out */
export const HEADLINE_SAME = { outplayed: 1, close: 1 };
/** ties on z, then a fixed order (deterministic) */
const ORDER = ["slide", "moment", "err", "luck", "start", "wluck", "outplayed", "pattern", "close"];
export const rank = (a, b) => b.eff - a.eff || b.z - a.z || ORDER.indexOf(a.id) - ORDER.indexOf(b.id);
/** fold correlated items: an error inside a slide window (or the turn before it) is nested in the slide; a moment on the turn of the error or of the named luck roll joins that item */
export function fold(W) {
  const get = (id) => W.find((w) => w.id === id), sl = get("slide"), er = get("err"), mo = get("moment"), lk = get("luck");
  let out = W.slice();
  if (sl && er && er.T >= sl.a - 1 && er.T <= sl.b) { sl.nested = er; out = out.filter((w) => w !== er); }
  const host = [er && out.includes(er) ? er : null, sl?.nested || null, lk].find((h) => h && mo && h.T != null && mo.turns.includes(h.T));
  if (mo && host) { host.moment = mo; const top = host === sl?.nested ? sl : host; top.eff = Math.max(top.eff, mo.eff); top.z = Math.max(top.z, mo.z); out = out.filter((w) => w !== mo); }
  return out;
}
