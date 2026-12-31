// v1.99 Coach rules and the points helpers of the post-game analysis (pure: no DOM, no engine, runs in the page, a worker and node).
//
//  - phase limits: dynamic thirds of the game length (phaseLimits / phaseOf / turnsOf)
//  - points: the VISIBLE points of every seat at every step, by replaying the event log (pointsLog / visibleSeries / pointsBefore, exact), and the
//    recorder's own series minus the hidden victory-point cards (vpSeries; the recorder has transient off-by-one steps in the 6-player special build phase)
//  - RULES: a data table (id, phase, when, chip, text). Add a rule by adding a row: no caller changes. firedRules() fires a rule only for a CLEAR
//    could / mistake / blunder / missed decision in the rule's own phase, never for a close call or a slight difference.
//  Scope (v1.99): nothing here reads ports, the longest road / largest army race, trades or the robber's target.
import { R5, incomeAt } from "./ai-mech.js";
import { kindOf } from "../lessons-row.js";
import { SEVERE, GRADES, starOf as starOfResult, scoreLimitsFor } from "../sim/index.js";

/** Rule thresholds, RELATIVE to the target points (so a game to 8 or to 12 reads the same). A separate calibration pass will tune these on more games. */
export const THRESHOLDS = { half: 0.5, lastGap: 2 };
export const PHASES = ["opening", "mid", "end"];

// ── phases ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Dynamic thirds of a game of `nTurns` turns: { nTurns, opening: [from, to], mid, end } (inclusive; an empty range has to < from; a game under 3 turns is all opening). */
export function phaseLimits(nTurns) {
  const T = Math.max(0, Math.floor(+nTurns || 0));
  if (T < 3) return { nTurns: T, opening: [1, T], mid: [T + 1, T], end: [T + 1, T] };
  const a = Math.max(1, Math.round(T / 3)), b = Math.min(T - 1, Math.max(a + 1, Math.round((2 * T) / 3)));
  return { nTurns: T, opening: [1, a], mid: [a + 1, b], end: [b + 1, T] };
}
/** "opening" | "mid" | "end" for a turn (a turn after the last one counts as end). */
export function phaseOf(turn, limits) {
  if (turn <= limits.opening[1]) return "opening";
  if (turn <= limits.mid[1]) return "mid";
  return "end";
}
/** The inclusive turn range [from, to] of a phase (printed on the phase bands). */
export const turnsOf = (limits, phase) => limits[phase].slice();
/** The number of turns of a recorded game (the largest turn a dice step belongs to). */
export const turnsOfGame = (stats) => (stats?.steps || []).reduce((m, s) => Math.max(m, s[0] || 0), 0);

// ── piece kind ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The kind of the BETTER move from its label: "Trade Ore for Brick, then City on ..." is a city (the trade only pays for it). */
export function bestKindOf(label) {
  const l = String(label || ""), m = /\bthen\s+(.+)$/i.exec(l);
  return kindOf(m ? m[1] : l);
}
export { kindOf };

// ── visible points, by replaying the log ───────────────────────────────────────────────────────────────────────────────────────────────────
const CACHE = new WeakMap();
/** The visible points of every seat after every step (step 0 = after set-up), from the event log alone:
 *  1 per settlement, 2 per city, 2 per award held (the recorder logs awards as "a kind holder prev"). Hidden victory-point cards are NOT counted.
 *  Returns { N, n, pts: [step][seat], hidden: [step][seat] (victory-point cards bought so far), turnOf: [turn per step], firstStep: Map turn -> first step of that turn }. */
export function pointsLog(stats, n) {
  if (!stats?.ev || !stats?.steps) return null;
  let c = CACHE.get(stats); if (c && c.n === n) return c;
  const N = stats.steps.length, own = new Map(), award = Array(n).fill(0), hid = Array(n).fill(0);
  const byStep = Array.from({ length: N + 1 }, () => []);
  stats.ev.forEach((e) => { if (e[0] >= 0 && e[0] <= N) byStep[e[0]].push(e); }); // the log is in play order; a stable bucket keeps it inside a step
  const pts = [], hidden = [];
  for (let s = 0; s <= N; s++) {
    for (const e of byStep[s]) {
      const [, code, a, b, x] = e;
      if (code === "b") { if (b === "s") own.set(x, [a, 1]); else if (b === "c") own.set(x, [a, 2]); }
      else if (code === "u") { if (b === "s") own.delete(x); else if (b === "c" && own.has(x)) own.set(x, [a, 1]); }
      else if (code === "a") { if (b >= 0 && b < n) award[b] += 2; if (x >= 0 && x < n) award[x] -= 2; } // ["a", kind, holder, prev]
      else if (code === "v" && b === "victoryPoint" && a >= 0 && a < n) hid[a] += 1;
    }
    const row = award.slice(); own.forEach(([q, k]) => { if (q >= 0 && q < n) row[q] += k; });
    pts.push(row); hidden.push(hid.slice());
  }
  const turnOf = [0, ...stats.steps.map((s) => s[0])], firstStep = new Map();
  turnOf.forEach((t, s) => { if (s > 0 && !firstStep.has(t)) firstStep.set(t, s); });
  c = { N, n, pts, hidden, turnOf, firstStep };
  CACHE.set(stats, c);
  return c;
}
/** visibleSeries(stats, n) -> [step][seat] visible points (exact). */
export const visibleSeries = (stats, n) => pointsLog(stats, n)?.pts || null;
/** The recorder's own series minus the hidden victory-point cards: [step][seat]. Same shape as visibleSeries; can be off by one for a step in the 6-player special build phase. */
export function vpSeries(stats, n) {
  const pl = pointsLog(stats, n); if (!pl || !stats.vp) return null;
  let last = stats.vp[0] || Array(n).fill(0);
  return pl.pts.map((_, s) => { last = stats.vp[s] || last; return last.map((v, q) => v - (pl.hidden[s][q] || 0)); });
}
/** Visible points of seat q at the START of `turn` (after the last step of the turn before; turn 1 = after set-up). */
export function pointsBefore(plog, turn, q) {
  if (!plog) return null;
  const s = plog.firstStep.get(turn);
  const step = s == null ? (turn > (plog.turnOf[plog.N] || 0) ? plog.N : 0) : s - 1;
  return plog.pts[Math.max(0, step)]?.[q] ?? null;
}
/** Visible points of seat q at the END of `turn` (after the last step of the turn; a turn without a step reads the points before it). */
export function pointsAfter(plog, turn, q) {
  if (!plog) return null;
  let s = -1; plog.turnOf.forEach((t, i) => { if (i > 0 && t <= turn) s = i; });
  return plog.pts[s < 0 ? 0 : s]?.[q] ?? null;
}

// ── the rules ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// m = the moment of one decision: { d (the decision), turn, phase, pts (your visible points then), target, missing (resources with no income then, [] when unknown),
//     pk (kind of the move played), bk (kind of the better move), pl / bl (the labels of the move played / the better move) }.   ctx = { target, th: THRESHOLDS }.
// when(m, ctx) -> falsy | true | { params for the chip }.   chip / text: keys of analysis-text.js (params: {res}, {pts, target}).
// v1.99 calibration (37 real reviewed games, 148 seat views, 234 clear errors): 62% of the clear errors are "ended the turn with a move available"
// (dev card to play or buy, a bank trade, a build); most of the rest are the wrong road. The rules are written around those patterns.
const PLAY = /^Play /i, BUYCARD = /^(?:Trade .*? then )?(?:Dev|Development) card/i, THEN_BUILD = /\bthen (?:Settlement|City)\b/i;
const NAME = { wood: "Lumber", brick: "Brick", sheep: "Wool", wheat: "Grain", ore: "Ore" };
const BUILDS = ["settlement", "city", "road"];
const pts = (m, c) => ({ pts: m.pts, target: c.target });
const playCardAny = (m) => PLAY.test(m.bl) && !PLAY.test(m.pl);             // a card could have been played instead of what you did
const buyCard = (m) => m.bk === "card" && BUYCARD.test(m.bl) && m.pk !== "card";
const spendEnd = (m) => m.pk === "end" && (BUILDS.includes(m.bk) || m.bk === "bank");
const tradeBuild = (m) => THEN_BUILD.test(m.bl) && m.pk !== "end" && !THEN_BUILD.test(m.pl);
/** Road vs road: the better road heads for a spot with a resource you have no income from, and yours does not. */
const roadNewResource = (m) => m.pk === "road" && m.bk === "road" && m.missing.map((r) => NAME[r]).find((n) => n && m.bl.includes(n) && !m.pl.includes(n));

export const RULES = [
  // opening
  { id: "missing-resource", phase: "opening", chip: "rule.missing.chip", text: "rule.missing.text",
    when: (m) => { // the better move is a trade, or heads for / builds on a resource you have no income from (not a dev card, not a different road)
      if (!m.missing.length || !["settlement", "city", "bank", "road"].includes(m.bk)) return false;
      const hit = m.missing.find((r) => m.bl.includes(NAME[r])), trade = /^Bank trade|\bthen\b/i.test(m.bl);
      return (hit || trade) && { res: hit || m.missing[0], missing: m.missing };
    } },
  { id: "open-spend", phase: "opening", chip: "rule.pts.chip", text: "rule.openspend.text",
    when: (m, c) => m.pk === "end" && m.bk !== "end" && m.bk !== "other" && pts(m, c) },
  { id: "open-road-resource", phase: "opening", chip: "rule.missing.chip", text: "rule.openroad.text",
    when: (m) => { const n = roadNewResource(m); return !!n && { res: Object.keys(NAME).find((k) => NAME[k] === n), missing: m.missing }; } },
  { id: "open-trade-settle", phase: "opening", chip: "rule.pts.chip", text: "rule.opentrade.text",
    when: (m, c) => tradeBuild(m) && /then Settlement/i.test(m.bl) && pts(m, c) },
  // mid
  { id: "mid-play-card", phase: "mid", chip: "rule.pts.chip", text: "rule.midplay.text", when: (m, c) => playCardAny(m) && pts(m, c) },
  { id: "mid-buy-card", phase: "mid", chip: "rule.pts.chip", text: "rule.midbuy.text", when: (m, c) => buyCard(m) && pts(m, c) },
  { id: "mid-spend", phase: "mid", chip: "rule.pts.chip", text: "rule.midspend.text", when: (m, c) => spendEnd(m) && pts(m, c) },
  { id: "mid-trade-build", phase: "mid", chip: "rule.pts.chip", text: "rule.midtrade.text", when: (m, c) => tradeBuild(m) && pts(m, c) },
  // end
  { id: "last-point", phase: "end", chip: "rule.pts.chip", text: "rule.last.text",
    when: (m, c) => m.pts != null && m.pts >= c.target - c.th.lastGap && ["settlement", "city", "card"].includes(m.bk) && !PLAY.test(m.bl) && pts(m, c) },
  { id: "end-play-card", phase: "end", chip: "rule.pts.chip", text: "rule.endplay.text", when: (m, c) => playCardAny(m) && pts(m, c) },
  { id: "end-spend", phase: "end", chip: "rule.pts.chip", text: "rule.endspend.text", when: (m, c) => (spendEnd(m) || buyCard(m)) && m.pk === "end" && pts(m, c) },
  { id: "end-trade", phase: "end", chip: "rule.pts.chip", text: "rule.endtrade.text", when: (m, c) => (tradeBuild(m) || (m.bk === "bank" && m.pk !== "end")) && pts(m, c) },
];
export const RULE = Object.fromEntries(RULES.map((r) => [r.id, r]));

/** v1.99 scope: robber moves and anything about ports or the longest road / largest army race are not analysed (deferred to v2.0): they keep their cost in "other moves" but are never listed as an error or used by a rule. */
export const OUT_OF_SCOPE = /longest road|largest army|harbou?r|\bports?\b/i;
export const inScope = (d) => !!d && d.k !== "robber" && !OUT_OF_SCOPE.test(`${d.x?.label || ""} ${d.x?.best?.label || ""}`);
/** Was this decision a CLEAR error? (the one rule: class could / mistake / blunder / missed AND a clear verdict, i.e. a gap of at least 2 x the move's own noise; a "missed" with only a slight verdict is not an error) */
export const isClearError = (d) => !!d && SEVERE.includes(d.cls) && d.gp >= 1 && !!d.x?.best && d.vc === "clear" && inScope(d);

// ── the v1.99 KINDS of a decision: ONE place (legacy review classes -> v1.99 kinds) ─────────────────────────────────────────────────────────
// Every count of the post-game screens (the Moves tiles and list, the Overview's small differences, the Numbers sheet, the history sheet) comes from this one function.
//   triv   no real choice (not scored)                       start   a set-up pick (counted on its own: never in the move kinds)
//   out    outside this analysis (robber, longest road, ports: scored, but not in the tiles)
//   err    a real error (isClearError)                      strong  best / great / good with no cost
//   close  a close call: close, lean (the legacy "Better option"), or best / great / good that still cost 1% or more
//   could  every other weaker move that is not a real error (could, and a mistake / blunder / missed chance that is not clear)
export const KINDS = ["strong", "close", "could", "err"];
export function kindOfDecision(d) {
  if (!d || d.cls === "triv") return "triv";
  if (d.k === "setup") return "start";
  if (!inScope(d)) return "out";
  if (isClearError(d)) return "err";
  if (d.cls === "best" || d.cls === "great" || d.cls === "good") return d.gp > 0 ? "close" : "strong";
  if (d.cls === "close" || d.cls === "lean") return "close";
  return "could";
}
/** { strong, close, could, err, start, out, triv } of a list of decisions (decide() output). scored = start + strong + close + could + err + out. */
export function tallyKinds(ds) {
  const n = { strong: 0, close: 0, could: 0, err: 0, start: 0, out: 0, triv: 0 };
  (ds || []).forEach((d) => { n[kindOfDecision(d)] += 1; });
  return n;
}

// ── w42 the QUALITY rows of the per-player table (Great / Good / Weaker / Mistake / Blunder, score.js GRADES): ONE place, built on the kinds above so the rows add up to the scored decisions
//   Great     kind strong of class great (the best move, the next option 8+ points behind)
//   Good      kinds strong and close: the old Best, Good and Close rows in one (their 1-3 point limits sat inside the noise of a gap); a star (starOf) only when the move was CLEARLY the best
//   Weaker    kind could: every other weaker move that is not a clear error; also an out-of-scope move that was a mistake / blunder / missed, and (w73) any move Accuracy scored below the Weaker line (accLow)
//   Mistake   kind err (a REAL error: clear gap, in scope) of class could / mistake / missed (a missed chance is a mistake of omission); w73 also a clear set-up pick error (pickGradeOf)
//   Blunder   kind err of class blunder
// So Mistake + Blunder = the real errors of the screens ("Echte fout") plus the clear set-up pick errors (w73), and the five rows add up to the scored decisions (no triv).
export const QUALITY = GRADES;
/** A quality key of an older build (v2.1-w41: best / close rows) in today's rows: best, good, close -> good. null for an unknown key. */
export const QUALITY_OLD = { best: "good", close: "good", good: "good", great: "great", weak: "weak", mistake: "mistake", blunder: "blunder" };
export const normQuality = (k) => QUALITY_OLD[k] || null;
const GOODCLS = ["best", "great", "good", "close", "lean"];
// w73 (user: "0 mistakes but Accuracy 53?") the rows must add up around Accuracy, which weighs every scored move by its RAW gap (evaluate.js accuracyOf(lossRaw)):
//  - a set-up pick gets its own row by its own limits (score.js SETUP_LIMITS: 10+ Mistake, 18+ Blunder when the gap is clear; pickGradeOf), no longer at most Weaker;
//  - a move that Accuracy scored below the Weaker line is never Good: Great / Good only while its raw gap (the one Accuracy reads) is under the Good limit of its
//    kind (3 points, set-up 5), i.e. its own accuracy is at least accuracyOf(that limit) (73, set-up 59). A noisy big gap (lean / close) or an out-of-scope gap
//    then reads Weaker. Mistake / Blunder stay the CLEAR errors (isClearError, unchanged): the teaching errors, the rules and the Moves tiles do not move.
/** Did Accuracy score this move below the Weaker line? (its raw gap at or over the Good limit of its kind; only moves that are in Accuracy, x.acc set) */
export const accLow = (d) => d?.x?.acc != null && Number.isFinite(d.x.lossRaw) && d.x.lossRaw * 100 >= scoreLimitsFor(d.k)[1][0] - 1e-9;
export function qualityOf(d) {
  const k = kindOfDecision(d);
  if (k === "triv") return null;
  if (k === "start") return pickGradeOf(d);
  if (k === "err") return d.cls === "blunder" ? "blunder" : "mistake";
  let q;
  if (k === "strong") q = d.cls === "great" ? "great" : "good";
  else if (k === "close") q = "good";
  else if (k === "could") q = "weak";
  // out-of-scope moves: by their class, but never an "error" row
  else q = GOODCLS.includes(d.cls) ? (d.cls === "great" && !(d.gp > 0) ? "great" : "good") : "weak";
  return (q === "good" || q === "great") && accLow(d) ? "weak" : q;
}
/** w45 THE CLASS OF A SET-UP PICK on the Start tab: the Move quality class the pick gets as a move (qualityOf on the pick's own class, score.js SETUP_LIMITS), with the
 *  error rows allowed (w73: qualityOf of a set-up pick IS this, so the Move quality table and the Start tab agree; before, qualityOf kept start picks out of Mistake / Blunder and a pick 27 points behind would read
 *  Weaker there). Here: a clear error of class mistake / blunder (gap 10+ / 18+, a better spot, verdict clear) is a Mistake or a Blunder (w73: a clear could, 5-9, is Weaker)
 *  (= qualityOf of the same decision outside the set-up); Great / Good / Weaker as qualityOf. null: no real choice. */
export function pickGradeOf(d) {
  if (!d || d.cls === "triv") return null;
  // w73 the pick's own limits (score.js SETUP_LIMITS): a clear gap of 10+ (class mistake) is a Mistake, 18+ (blunder) a Blunder; 5-9 (could) is Weaker, as its class says
  // (before w73 a clear 5-9 point pick read Mistake here, while the table showed every pick at most as Weaker)
  if ((d.cls === "mistake" || d.cls === "blunder") && d.gp >= 1 && !!d.x?.best && d.vc === "clear") return d.cls === "blunder" ? "blunder" : "mistake";
  if (accLow(d)) return "weak"; // w73 as qualityOf: Accuracy scored it below the Weaker line
  if (d.cls === "best" || d.cls === "great" || d.cls === "good") return d.gp > 0 ? "good" : d.cls === "great" ? "great" : "good";
  if (d.cls === "close" || d.cls === "lean") return "good";
  return "weak";
}
/** w45 THE SEAT GRADE (Start tab verdict chips "Seat & board" and "After set-up"): a win chance against the fair share (100 / players), in whole points, graded
 *  symmetrically: diff >= +GREAT Great, +GOOD .. +GREAT Good, within +-GOOD (exclusive) neutral (null: grey, no class), -GREAT .. -GOOD Weaker, <= -GREAT Mistake.
 *  (+10 / +3: a seat 10 points above a fair share of 25 is a 40 % better start; 3 points is about the margin of one set-up check.) */
export const SEAT_GRADE = { great: 10, good: 3 };
export function seatGradeOf(diff) {
  if (!Number.isFinite(diff)) return null;
  const v = Math.sign(diff) * Math.round(Math.abs(diff)); // (rounded as the number is shown, the same both ways: +2.5 and -2.5 both read 3)
  return v >= SEAT_GRADE.great ? "great" : v >= SEAT_GRADE.good ? "good" : v <= -SEAT_GRADE.great ? "mistake" : v <= -SEAT_GRADE.good ? "weak" : null;
}
/** The star of a Good move: the played move was CLEARLY the best (score.js starOf on its candidates). false for every other row. */
export const starOf = (d) => qualityOf(d) === "good" && starOfResult(d?.x);
export function tallyQuality(ds) {
  const n = Object.fromEntries(QUALITY.map((k) => [k, 0]));
  (ds || []).forEach((d) => { const q = qualityOf(d); if (q) n[q] += 1; });
  return n;
}
/** The moves of the Moves tab (in scope, no start picks) by the class their icon shows: { good (Great + Good), weak, err (the real errors) }. Its tiles, its rows and the Numbers sheet read this. */
export function tallyRows(ds) {
  const n = { good: 0, weak: 0, err: 0 };
  (ds || []).forEach((d) => { const k = kindOfDecision(d); if (KINDS.includes(k)) n[k === "err" ? "err" : qualityOf(d) === "weak" ? "weak" : "good"] += 1; });
  return n;
}
/** w42 the class of a decision for the AI facts (the same words as the screens): { rating: great | good | weak | mistake | blunder (the Move quality row; the old
 *  class when it has none, e.g. triv), clearlyBest: true only on a starred Good move }. The recap prompt reads the meaning of each from contract.json (score.js GRADE_WORDS). */
export const ratingOf = (d) => { const q = qualityOf(d); return { rating: q || d?.cls || null, ...(starOf(d) ? { clearlyBest: true } : {}) }; };
/** How many of those Good moves carry the star (clearly the best). */
export const tallyStars = (ds) => (ds || []).filter(starOf).length;

const missingAt = (raw, turn, me) => {
  if (!raw) return [];
  try { const dots = incomeAt(raw, Math.max(0, turn - 1), me).dots; return R5.filter((r) => !dots[r]); } catch (_) { return []; }
};
/** The moment of a decision (what a rule reads). */
export function momentOf(d, { plog, limits, raw, me, target }) {
  const turn = d.t ?? d.x?.t ?? 0;
  return { d, turn, phase: d.k === "setup" ? "start" : phaseOf(turn, limits), pts: d.k === "setup" ? null : pointsBefore(plog, turn, me), target,
    missing: d.k === "setup" ? [] : missingAt(raw, turn, me), pk: kindOf(d.x?.label), bk: bestKindOf(d.x?.best?.label), pl: String(d.x?.label || ""), bl: String(d.x?.best?.label || "") };
}
/** The rules that fired in one game: [{ id, phase, cost (win chance lost, whole %), n, moments: [{ turn, i, gp, cls, pts, target, params, chip, text }] }], opening to end, the dearest first inside a phase.
 *  ds = decisions of YOUR seat (decide() output). A rule fires only on a clear error of its own phase, set-up picks are not part of it (they are Lesson 2). */
export function firedRules(ds, { stats, n, me, target = 10, raw = null, rules = RULES, th = THRESHOLDS }) {
  const plog = pointsLog(stats, n), limits = phaseLimits(turnsOfGame(stats)), ctx = { target, th }, out = [];
  if (!plog || !Array.isArray(ds)) return out;
  const moments = ds.filter((d) => d.k !== "setup" && isClearError(d)).map((d) => momentOf(d, { plog, limits, raw, me, target }));
  for (const r of rules) {
    const hit = [];
    for (const m of moments) {
      if (m.phase !== r.phase) continue;
      const w = r.when(m, ctx); if (!w) continue;
      hit.push({ turn: m.turn, i: m.d.i, gp: m.d.gp, cls: m.d.cls, pts: m.pts, target, params: w === true ? {} : w, chip: r.chip, text: r.text });
    }
    if (hit.length) out.push({ id: r.id, phase: r.phase, cost: hit.reduce((a, h) => a + h.gp, 0), n: hit.length, moments: hit.sort((a, b) => a.turn - b.turn || a.i - b.i) });
  }
  return out.sort((a, b) => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase) || b.cost - a.cost);
}
