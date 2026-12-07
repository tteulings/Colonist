// v1.21 Game review, the ONE place where a checked decision becomes numbers and words. No imports, no DOM, no engine:
// the review screen, the end screen, the history list and the migration of saved reviews all read this file, so the
// same decision says the same thing everywhere.
//
// Unit: percentage points of win chance ("%"). A decision's gap `gp` is a whole number:
//   gp = round(100 × (best gap − 1 standard error))   (x.loss in the stored result; the best of several noisy estimates
//   is otherwise biased upward). B (what you did) = round(100 × its win chance), A (the better move) = B + gp, so
//   A − B is always the gap that the class uses, on every screen.
// Everything below is derived from the stored candidates (`cands`), so a saved review can be re-scored without the engine.

export const FMT = 6; // stamp on a review (`rv.fmt`) and on its history entry: numbers, classes and labels of this file (v1.29: 4, liftSameStep; w41: 6, TRIVIAL_Z)
// (w42 the shown classes, GRADES below, are mapped from the stored candidates on every load: no stored number changes, so no new FMT)

// Classes on the gap in whole percent. The upper bound of each class (the gap must be under it). Best: under 1 (0).
export const LIMITS = [[1, "best"], [3, "good"], [6, "could"], [12, "mistake"], [Infinity, "blunder"]];
// Set-up decisions: the options are far apart (the median shortfall of a set-up spot is 6 points, of any other move 0) and the
// model's verdict on a spot is a stable judgement, not noise (run to run 0.9 points), so the same gap there is no
// sign of a worse move. Measured on 175 real decisions of 20 games (set-up n = 18): with these limits a set-up
// blunder is as rare as any other blunder (6 %), a set-up mistake 28 % (other moves 7 %). See the v1.21 notes.
export const SETUP_LIMITS = [[2, "best"], [5, "good"], [10, "could"], [18, "mistake"], [Infinity, "blunder"]];
export const GREAT = 8; // Great: the best move with the next one at least this many percent behind (not in set-up / End turn)
export const BEST_LEAD = 0;
export const CLASSES = ["best", "great", "good", "close", "lean", "could", "mistake", "blunder", "missed"];
// v1.81 verdict class: how sure the gap is, from the gap and its own standard error (measured: the paired-future noise of a
// decision at 100 futures is ~3 points). Only "clear" may be called a mistake / blunder / better; "lean" = slightly better, probably;
// "close" = a close call, about equal. Without a stored se: fixed points. `lean` and `close` replace could / mistake / blunder / missed.
export const VERDICTS = ["clear", "lean", "close"], SE_CLEAR = 2, SE_LEAN = 1, FB_CLEAR = 6, FB_LEAN = 3;
export const seOf = (x) => { const s = x?.best?.se; return s != null && s > 0 ? s : null; };
/** The gap here is the one the screens show (A − B = the best gap less one standard error), against that same se.
 *  "clear" | "lean" | "close" for a result (null: no best move / no real choice). Refinement updates gap and se; this follows. */
export function vcOf(x) {
  if (!x || x.trivial || x.skip === "trivial" || !x.best || x.loss == null) return null;
  const g = x.loss * 100, s = seOf(x), se = s == null ? null : s * 100;
  if (se == null) return g >= FB_CLEAR ? "clear" : g >= FB_LEAN ? "lean" : "close";
  return g >= SE_CLEAR * se ? "clear" : g >= SE_LEAN * se ? "lean" : "close";
}
const clipS = (s, n) => { s = String(s ?? "").replace(/<[^>]+>/g, ""); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
/** v1.81 the verdict class of a decision, for the model: clear | lean | close, the standard error, and the only wording the class allows. */
export const VC_WORDS = { clear: "may be called a mistake / blunder / better, as the rating says", lean: "say only \"slightly better\" or \"probably better\"; never mistake or blunder", close: "say \"a close call, about equal\"; NEVER mistake, blunder or better" };
export const vcMeta = (x) => { const vc = vcOf(x), se = seOf(x); return vc ? { verdict: vc, plusMinusPct: se != null ? Math.max(1, Math.round(se * 100)) : null, ...(x.refined ? { refined: true } : {}) } : {}; };
/** The other move under the key the class allows: `better` (clear, lean) or `otherOption` (close). */
export const vcFields = (x, n = 80) => (x.best ? { [vcOf(x) === "close" ? "otherOption" : "better"]: clipS(x.best.label, n) } : {});
export const SEVERE = ["could", "mistake", "blunder", "missed"], WORSE = ["lean", ...SEVERE]; // WORSE: what counts as a (possible) mistake
export const TRIVIAL = 0.02; // every option within 2 points of the played one: no real choice
// w42 the classes a person sees (choice B): Great / Good / Weaker / Mistake / Blunder. Best, Close and Good are ONE class, Good: their limits were 1-3
// points wide while the noise of a move's gap is 1-2 points, so a re-check changed the class of 37 % of the decisions (w41 protocol: 443 decisions
// x 3 search seeds, reference 8x the futures); with the merge 12 %. Great stays (the best move with the next option 8+ points behind: rare and stable).
// The internal classes above (clsOf) stay as they are: the verdict words, the errors and the marks read them; coach-rules qualityOf maps them to these.
export const GRADES = ["great", "good", "weak", "mistake", "blunder"];
/** What a model may say of each (the recap prompt reads these through contract.json; scripts/sync-contract.mjs). */
export const GRADE_WORDS = { great: "Great: the best move, the next option far behind (the only good move)", good: "Good: the best move or about as good as the best (within the noise); call it \"the best move\" ONLY when clearlyBest is true", weak: "Weaker: a weaker move that is not a clear error", mistake: "Mistake: a clear error (a gap of at least twice its own margin)", blunder: "Blunder: a very large clear error" };
// w42 the star on a Good move: ONLY when it was CLEARLY the best: every other option at least STAR_MIN behind AND by more than STAR_Z of that option's own
// standard error (z 2 = the "clear" rule of vcOf). Tuned on 5 of the 10 protocol games (z 2: star changes 12 %, 93 % of the stars confirmed by the 8x
// reference), checked on the other 5 (5 %, 73 %); all 10: the star changes between re-checks on 8 % of the Good decisions (z 1: 17 %) and 86 % of the
// stars are confirmed by the reference (z 1: 68 %). Saved results without a se: the 2 points alone.
export const STAR_Z = 2, STAR_MIN = 0.02;
/** Was the played move clearly the best? (the star of a Good move). From the stored candidates, so a saved review gets it on load. */
export function starOf(x) {
  if (!x || x.trivial || x.skip || !x.cands?.length) return false;
  const alts = x.cands.filter((c, k) => k && c.n >= 2);
  return alts.length > 0 && alts.every((c) => -c.m >= STAR_MIN - 1e-9 && -c.m > STAR_Z * (c.se ?? 0));
}
// w41 "no real choice" only when it is SURE: every option within TRIVIAL of the played one by at least TRIVIAL_Z of its own standard errors
// (|gap| + z·se < 2 points). A decision whose options only look within 2 points (the plain spread) but are not sure gets its class (mostly
// Best / Close) and stays out of the accuracy as before (derive: small). Measured on 443 decisions x 3 search seeds (scratchpad w41g): the
// plain rule flipped 16 % of the decisions between scored and not scored from seed to seed (the 2-point line cuts through the noise of a
// 100-future gap, se 1-2 points); with z 2: 4.5 %. null (an engine without futures to speak of, Quick): the plain rule.
export const TRIVIAL_Z = 2;
export const SE_SHRINK = 1;
export const limitsFor = (k) => (k === "setup" ? SETUP_LIMITS : LIMITS);

const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** Re-derive the numbers of one result from its candidates (cands[0] is the move that was played). `tz`: TRIVIAL_Z of the engine
 *  (null: the plain rule, spread < trivialAt). `small`: the plain spread is under trivialAt (no accuracy, as before w41). */
export function derive(cands, trivialAt = TRIVIAL, tz = null) {
  let best = 0;
  cands.forEach((c, k) => { if (k && c.fin && c.n >= 2 && c.m > (best ? cands[best].m : 0)) best = k; });
  const b = cands[best];
  const alts = cands.filter((c, k) => k && c.n >= 2);
  const lossRaw = best ? Math.max(0, b.m) : 0, loss = best ? Math.max(0, b.m - SE_SHRINK * (b.se || 0)) : 0;
  const spread = Math.max(0, ...alts.map((c) => Math.abs(c.m)));
  const lead = alts.length ? Math.max(0, -Math.max(...alts.map((c) => c.m))) : spread;
  const sure = tz == null ? spread : Math.max(0, ...alts.map((c) => Math.abs(c.m) + tz * (c.se ?? 0)));
  return { best, b, lossRaw: r4(lossRaw), loss: r4(loss), spread: r4(spread), lead: r4(lead), trivial: sure < trivialAt, small: spread < trivialAt, win: cands[0].win };
}

/** w41 the review's extra futures (search.js o.more): after the race, which moves get more futures so that the class does not hang on noise.
 *  view = { cands: [{ m, se, n, fin }] paired against cands[0] (the played move), n0 }; c = { z, batch, nMax, limits: class limits in whole
 *  percent }. When the options are not all within TRIVIAL (plain spread) and the best finalist's loss (gap less one se, as the class reads it)
 *  lies within z·se of a class limit: the best move and the played move get `batch` more futures (up to nMax). [[k, upto]] or null. Pure: the
 *  search plays it on its own futures, counted in rollouts (a fixed cap a decision), so the result depends on the seed only, never on time. */
export function moreAsk(view, c) {
  const alts = view.cands.map((x, k) => ({ ...x, k })).filter((x) => x.k && x.n >= 2 && x.se != null);
  if (!alts.length || Math.max(...alts.map((x) => Math.abs(x.m))) < (c.trivial ?? TRIVIAL)) return null;
  let b = null; alts.forEach((x) => { if (x.fin && x.m > (b ? b.m : 0)) b = x; });
  if (!b || b.n >= c.nMax) return null;
  const loss = Math.max(0, b.m - SE_SHRINK * b.se), up = Math.min(c.nMax, b.n + c.batch);
  return c.limits.some(([L]) => Number.isFinite(L) && Math.abs(loss - (L - 0.5) / 100) < c.z * b.se) ? [[b.k, up], [0, up]] : null;
}

/** The gap of a decision in whole percent (0 for forced / trivial / nothing better). */
export function gpOf(x) {
  if (!x || x.loss == null || x.trivial || !x.best || x.win == null) return 0;
  return Math.max(0, Math.round(x.loss * 100));
}

/** The class of a result, or null when it has none (forced, not searched, error, no real choice). */
export function clsOf(x) {
  if (!x || x.skip === "forced" || x.skip === "n/a" || x.skip === "error" || x.loss == null) return null;
  if (x.trivial || x.skip === "trivial") return null;
  const gp = gpOf(x), lead = Math.round((x.lead ?? x.spread ?? 0) * 100);
  const c = limitsFor(x.k).find(([m]) => gp < m)[1];
  if (c !== "best" && c !== "good" && ["end", "bank"].includes(x.k) && /^(City|Settlement|Road|Development)/.test(x.best?.label || "")) return "missed";
  if (c === "best") return lead >= GREAT && (x.cands?.length ?? 0) >= 3 && x.k !== "setup" && x.k !== "end" ? "great" : "best";
  if (SEVERE.includes(c) || c === "missed") { const v = vcOf(x); if (v === "lean" || v === "close") return v; }
  if (c === "good" && gp >= 1 && vcOf(x) === "close") return "close"; // a gap inside its own noise: no "Good", no "Better"
  return c;
}
/** The old three-way mark (good / inacc / miss) that stored results carry, from the class. */
export const markOfCls = (c) => (c === "mistake" || c === "blunder" || c === "missed" ? "miss" : c === "could" || c === "lean" ? "inacc" : "good");

/** Seat chances with my seat set to `mine` (0–1) and the others scaled to fill the rest. */
export function fitSeats(seats, me, mine) {
  const n = seats.length, rest = seats.reduce((a, v, q) => a + (q === me ? 0 : v), 0);
  return seats.map((v, q) => (q === me ? mine : rest > 0 ? (v / rest) * (1 - mine) : (1 - mine) / Math.max(1, n - 1)));
}

/** The decisions with a win chance, in play order, all in whole percent:
 *  B (what you did), A = B + gp, gp, and `chance` = what moved your chance between your previous move and the best line here
 *  (the first decision starts from an even share, 100 / players). */
export function decide(results, n, me) {
  const base = Math.round(100 / n);
  const norm = (a, w) => (Array.isArray(a) && a.length === n ? a : Array.from({ length: n }, (_, q) => (q === me ? w : (1 - w) / Math.max(1, n - 1))));
  const sorted = results.filter((x) => x.win != null).sort((a, b) => a.i - b.i);
  let prev = null;
  return sorted.map((x) => {
    const cls = clsOf(x) || (x.trivial || x.skip === "trivial" ? "triv" : "best");
    const gp = cls === "triv" ? 0 : gpOf(x), B = Math.round(x.win * 100), A = B + gp;
    const cp = A - (prev == null ? base : prev);
    prev = B;
    return { i: x.i, x, t: x.t, k: x.k, cls, gp, B, A, cp, base, loss: x.loss || 0,
      win: B / 100, vBest: A / 100, gap: gp / 100, chance: cp / 100,
      seats: fitSeats(norm(x.seats, x.win), me, B / 100), bseats: fitSeats(norm(x.best?.seats, x.win + (x.best?.gain || 0)), me, A / 100),
      vc: vcOf(x), se: seOf(x), same: cls === "triv" || !x.best || gp < 1 };
  });
}

/** v1.29 The same-step lift, applied to the stored results themselves (one source for every screen, the counts, the history and the
 *  accuracy). A build or bank trade followed, in the same roll step and turn, by another decision whose best line was still open did
 *  not give that away: it is worth at least that next decision's A. Without this the evaluator's pessimistic estimate right after a
 *  build counts twice: as a mistake (A − B), then given back as "luck" at the next move (a road before the winning city read −78,
 *  then +78). The lifted result keeps its originals in `lift0` and gets: win = the floor (B up), loss and lossRaw down by as much
 *  (A stays), accuracy and mark from the new loss. Idempotent; run it whenever results change. `acc(lossRaw)` is the accuracy curve. */
export const LIFT_KINDS = ["build", "bank"];
export function liftSameStep(results, acc = null) {
  const sorted = (results || []).filter((x) => x && x.win != null).sort((a, b) => a.i - b.i);
  sorted.forEach((x) => { if (x.lift0) { Object.assign(x, x.lift0); delete x.lift0; delete x.lifted; } });
  const floor = sorted.map(() => null);
  for (let k = sorted.length - 2; k >= 0; k -= 1) {
    const x = sorted[k], y = sorted[k + 1];
    const yB = Math.max(Math.round(y.win * 100), floor[k + 1] ?? -1), yA = Math.max(yB, Math.round(y.win * 100) + gpOf(y));
    if (LIFT_KINDS.includes(x.k) && x.s != null && x.s === y.s && x.t === y.t) floor[k] = yA;
  }
  sorted.forEach((x, k) => {
    const gp = gpOf(x), B = Math.round(x.win * 100), A = B + gp;
    if (!gp || floor[k] == null || floor[k] <= B) return;
    const up = Math.min(A, floor[k]) - B, d = up / 100;
    x.lift0 = { win: x.win, loss: x.loss, lossRaw: x.lossRaw, acc: x.acc, mark: x.mark };
    x.win = r4(x.win + d); x.loss = r4(Math.max(0, x.loss - d)); x.lossRaw = r4(Math.max(0, (x.lossRaw ?? x.loss) - d)); x.lifted = up;
    if (x.acc != null && acc) x.acc = Math.round(acc(x.lossRaw) * 10) / 10;
    x.mark = x.trivial ? "good" : markOfCls(clsOf(x));
  });
  return results;
}

/** Your moves and Luck for the whole game, in whole percent. Always: Luck + Your moves = (win chance after your last move) − (an even share).
 *  Your moves is capped at the most win chance you ever had or could have had (you cannot give away more than that);
 *  Luck takes the rest, so the sum stays true. */
export function totals(ds) {
  if (!ds.length) return { moves: 0, luck: 0, capped: false, sum: 0, cap: 0, from: 0, to: 0 };
  const sum = ds.reduce((a, d) => a + d.gp, 0), cap = Math.max(...ds.map((d) => d.A));
  const lost = Math.min(sum, cap), from = ds[0].base, to = ds[ds.length - 1].B;
  return { moves: -lost, luck: to - from + lost, capped: sum > cap, sum, cap, from, to };
}

/** Average win chance given away per real choice (whole decisions that are scored), in percent with one decimal. */
export function avgLost(results) {
  const real = results.filter((x) => x.acc != null);
  return real.length ? Math.round((real.reduce((a, x) => a + gpOf(x), 0) / real.length) * 10) / 10 : null;
}

// ── labels ──
// A bank trade is `Bank trade 4 Ore → 1 Brick` when the rate is known (v1.21+ reviews). Older saved reviews counted trades,
// not cards ("1 Ore → 1 Brick" for a 4:1 trade), so their counts are dropped: `Bank trade Ore → Brick`.
export const RATE_KNOWN = /^Bank trade \d+ /;
export function unknownRateLabel(l) {
  const m = String(l).match(/^Bank trade (.+?) → (.+)$/);
  if (!m || !RATE_KNOWN.test(l)) return l;
  const strip = (s) => s.split(" + ").map((p) => p.replace(/^\d+ /, "")).join(" + ");
  return `Bank trade ${strip(m[1])} → ${strip(m[2])}`;
}
/** How a bank trade reads on screen: "Gave 4 Ore for 1 Brick" (rate known) or "Traded Ore for Brick" (rate not recorded). */
export function tradeShow(l) {
  const m = String(l).match(/^Bank trade (.+?) → (.+)$/);
  if (!m) return l;
  return RATE_KNOWN.test(l) ? `Gave ${m[1]} for ${m[2]}` : `Traded ${m[1]} for ${m[2]}`;
}

/** One saved result in the current format, from its own candidates; `cfg` = { trivial, trivialZ, acc(lossRaw) -> number, scored: [kinds] } for its engine.
 *  Returns the result itself when there is nothing to derive from (forced, not searched, error). */
export function rescoreResult(x, cfg) {
  if (!x || !x.cands?.length || x.skip === "forced" || x.skip === "n/a" || x.skip === "error") return x;
  const d = derive(x.cands, cfg.trivial, cfg.trivialZ ?? null);
  const label = x.k === "bank" ? unknownRateLabel(x.label) : x.label;
  const cands = x.k === "bank" ? x.cands.map((c) => ({ ...c, label: unknownRateLabel(c.label) })) : x.cands;
  const best = d.best ? { label: cands[d.best].label, focus: cands[d.best].focus || null, gain: r4(d.b.m), se: d.b.se, seats: x.best && x.best.label === cands[d.best].label ? x.best.seats ?? null : null } : null;
  const y = { ...x, label, cands, best, loss: d.loss, lossRaw: d.lossRaw, spread: d.spread, lead: d.lead, trivial: d.trivial, skip: d.trivial ? "trivial" : null,
    win: d.win == null ? x.win : r4(d.win),
    acc: d.trivial || d.small || !cfg.scored.includes(x.k) ? null : Math.round(cfg.acc(d.lossRaw) * 10) / 10 };
  y.vc = vcOf(y);
  y.mark = d.trivial ? "good" : markOfCls(clsOf(y));
  return y;
}

/** v1.86.2 THE final score breakdown of a player: the ONE source for every screen (end screen, Overview, player page, history, share, recap facts, chat tools, the AI tab). Read from the FINAL BOARD, not from the events
 *  that built it: by = { s settlements still standing as settlements (x1), c number of cities (x2 each; the city replaced its settlement, which is not
 *  counted again), v point cards, L longest road (2 if held at the end), A largest army (2), I the rest of the final points: Seafarers new-island
 *  bonuses }. total = the final points = s + 2c + v + L + A + I by construction. cells = the squares of the points row (a city is two squares). */
export function finalScore(g, q, log = null) {
  const P = g.players[q]; if (!P) return null;
  const s = P.settlements?.size || 0, c = P.cities?.size || 0, L = g.longestRoadHolder === q ? 2 : 0, A = g.largestArmyHolder === q ? 2 : 0, vp = P.victoryPoints || 0;
  const v = Number.isFinite(P.devVictoryPoints) ? P.devVictoryPoints : Math.max(0, (log?.pts[q] || []).reduce((a, e) => a + (e.k === "v" ? e.n : 0), 0));
  const I = vp - (s + 2 * c + v + L + A), by = { s, c, v, L, A, I: Math.max(0, I) };
  const cells = []; [["s", 1], ["c", 2], ["v", 1], ["L", 1], ["A", 1], ["I", 1]].forEach(([k, w]) => { for (let i = 0; i < by[k] * w; i++) cells.push(k); });
  return { seat: q, by, total: vp, cells, ok: I >= 0 };
}
/** The same breakdown in points per source, the shape the screens draw: { settlements, cities (2 each), road, army, cards, islands, total }; total = the player's points. */
export function sourcesOf(g, q, log = null) {
  const x = finalScore(g, q, log); if (!x) return null;
  const b = x.by;
  return { settlements: b.s, cities: b.c * 2, road: b.L, army: b.A, cards: b.v, islands: b.I, total: x.total };
}
