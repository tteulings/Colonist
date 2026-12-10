// v2.0.39 THE SET-UP LINE (pure: no DOM, no engine, no extra rollouts). Every set-up pick of every seat is a reviewed decision whose rollouts already give the win chance of ALL
// seats for the pick that was played (x.seats) and for the best pick found (x.best.seats). Chained in play order they are the win chance through the set-up:
//   prior          = the best pick of the very first decision (every seat's chance before any pick: board and seat order, everybody playing on from there)
//   before pick j  = the best pick of decision j (the chance of the seat to move when it plays best)
//   after pick j   = the pick that was played in decision j
// so a pick's step for its picker is played - best of ONE evaluation = minus its regret (gp) exactly, and a best pick does not move the line (0, within its margin).
// Between two picks (after j -> before j+1) the line is re-measured at the same position by the next decision's own rollouts: that junction is evaluation noise plus the
// rollouts' default play (the bots pick for the next seat there, the next seat's best pick is on average better). v2.0.41 every decision is measured under one table model
// (core/load.js TABLE: a person's seat the Expert, a bot its own strategy): on 16 calib199 games the next picker's junction fell from +12.9 to +7.4 points (a person's
// +11.8 -> +3.9), the line's total up-and-down per seat from 98 to 82 points.
// The last pick joins the round line at its first point (the step ledger right after the set-up). Old reviews without all seats' chances: null (the screens then keep the fair share).
import { decide } from "../sim/index.js";

/** The set-up line of a game, or null while a set-up decision is not reviewed (or lacks the seats' chances). revs: { [seat]: { results } }, recs: the review records, n: seats.
 *  { prior: [n], picks: [{ i (record), pid, k (1|2: that seat's first or second pick), j (0-based pick index), before: [n], after: [n], gp (whole %), se (fraction or null), best (bool) }] }.
 *  Every vector is fractions that sum to 1, with the picker's value in whole percent (the review's B and A = B + gp), so before - after for the picker = gp/100 exactly. */
export function setupChain(revs, recs, n) {
  if (!revs || !Array.isArray(recs) || !n) return null;
  const su = []; recs.forEach((r, i) => { if (r && r.k === "setup") su.push({ r, i }); });
  if (!su.length) return null;
  const by = new Map();
  for (let q = 0; q < n; q++) {
    const res = revs[q]?.results; if (!Array.isArray(res)) continue;
    const mine = res.filter((x) => x && x.k === "setup" && (!x.skip || x.skip === "trivial"));
    if (mine.length) decide(mine, n, q).forEach((d) => by.set(d.i, { d, q }));
  }
  const picks = [], cnt = {};
  for (const { r, i } of su) {
    const e = by.get(i); if (!e || e.q !== r.pid) return null;
    const d = e.d, x = d.x; if (!Array.isArray(x.seats) || x.seats.length !== n) return null;
    const hasBest = !!x.best && Array.isArray(x.best.seats) && x.best.seats.length === n; if (x.best && !hasBest && d.gp > 0) return null;
    cnt[r.pid] = (cnt[r.pid] || 0) + 1;
    const after = d.seats, before = hasBest && d.gp > 0 ? d.bseats : after;
    picks.push({ i, pid: r.pid, k: cnt[r.pid], j: picks.length, before, after, gp: d.gp, se: d.se, best: d.gp === 0 });
  }
  return { prior: picks[0].before, picks, n };
}

/** The set-up line of one seat q in whole percent, every number the screens show: { prior (the first decision's best pick: only the chart's first point), anchor, j1, early, after
 *  (the round line's first point, or null), picks: [{ ..., b, a, d (a - b), jn (junction: b minus the previous pick's a; for the first pick 0) }], mine (sum of q's own pick steps = minus
 *  q's start regret), rest (after - anchor - mine), oth (the others' pick steps after q's first pick), jn (the junctions after q's first pick plus the close), close (after - last) }.
 *  w43 THE ANCHOR: the win chance right before q's FIRST pick, measured by that pick's own check (its best option, su.p.<j1>.b). Every "before" number of the screens is this one, not the
 *  prior: the prior is the first decision's world (the first picker playing ITS best spot), which a later picker never faced (live v2.0.42: before 15%, best option 49%). The picks made
 *  before q's first pick are inside the anchor (they were made before q could choose), so after = anchor + mine + rest exactly, and rest = oth + jn (the others' later picks and the
 *  re-measuring between picks, the last step to the round line included). early = how many picks came before q's first. */
export function setupLineOf(chain, q, after = null) {
  if (!chain) return null;
  const pc = (v) => Math.round(v * 100), prior = pc(chain.prior[q]);
  let prev = prior, mine = 0;
  const picks = chain.picks.map((p) => { const b = pc(p.before[q]), a = pc(p.after[q]), o = { ...p, b, a, d: a - b, jn: b - prev }; prev = a; if (p.pid === q) mine += a - b; return o; });
  const last = picks.length ? picks[picks.length - 1].a : prior;
  const aft = Number.isFinite(after) ? after : null, j1 = picks.findIndex((p) => p.pid === q), anchor = j1 < 0 ? prior : picks[j1].b;
  const later = picks.filter((p) => p.j > j1), oth = later.filter((p) => p.pid !== q).reduce((s, p) => s + p.d, 0), jn0 = later.reduce((s, p) => s + p.jn, 0), close = aft == null ? null : aft - last;
  // w43b the others' picks BETWEEN q's own picks (a snake draft: the first picker sees 2n-2 of them, the last picker none); the rest of the line (the others' picks after q's last pick
  // and the re-measuring between the per-pick checks and the game line) is one "rest" (rst), so after = anchor + mine + btw + rst exactly
  const jL = picks.reduce((m, p) => (p.pid === q ? p.j : m), j1), between = picks.filter((p) => p.j > j1 && p.j < jL && p.pid !== q), btw = between.reduce((s, p) => s + p.d, 0), rest = aft == null ? null : aft - anchor - mine;
  // w45 THE RE-CHECK AT q's LAST PICK (j2): the junction into q's own second pick (its best option, measured by that pick's own check, minus q's value in the check right before it).
  // The earlier checks play q's later pick with q's table policy (a bot: its own strategy, which is what it then played; a person: the Expert's quick set-up policy), which lands
  // about where the played pick did, while the pick's own check measures against the BEST free spot. So the line steps up by about that pick's cost here and the pick takes it off
  // again (calib199 + post199, 156 seat views: j2 - gp2 median |1-2|, corr(gp2, j2) 0.66, a person's seat 0.88). rx = rest - j2: the others' picks after q's first pick, the
  // re-measuring between their checks and the close to the game line. Shown on the Start tab as two lines (w43b split the rest at the others' picks BETWEEN q's picks instead:
  // those picks' steps telescope with the junctions after them, so btw and rst were large and of opposite sign, |rst| up to 125 for a |rest| of at most 18).
  const j2 = jL > j1 ? picks[jL].jn : 0;
  return { prior, anchor, j1, early: Math.max(0, j1), picks, last, after: aft, mine, rest, oth, jn: close == null ? null : jn0 + close, close, btw, nb: between.length, rst: rest == null ? null : rest - btw, j2, two: jL > j1, rx: rest == null ? null : rest - j2 };
}
