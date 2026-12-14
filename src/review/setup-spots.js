// w48 THE START SPOTS OF A REVIEW (Settings "Start spots in review": All / Fast, src/review/evaluate.js setupSpotsPref).
//   All (the default): every free spot raced exactly at each of the reviewed person's own set-up picks, and once more in the OPENING: the empty
//   board before anyone places, from the first picker's view (one extra all-spots race when the first picker is not the person; when it is the
//   person, their pick 1 is the opening). The bots' own picks stay model-first (a prior on every spot, the best few raced); the Start chart shows
//   a bot's chosen spot against the opening ranking, labelled as such.
//   Fast: model-first everywhere, no opening race.
// The engine side is src/sim/review/evaluate.js (opts.setupAll); this file only decides which requests get it, and runs the opening.
import { analysisOpts } from "../sim/index.js";
import { setupSpotsPref } from "./evaluate.js";

/** a set-up decision raced over every free spot: ~7x the lane time of a model-first one (w47 timing, Standard and Deep alike) */
export const SETUP_ALL_X = 7;
/** the timeout of one all-spots request (a phone's Deep all-spots decision takes ~30 s of one lane; a slow phone twice that) */
export const ALL_TIMEOUT = 150000;

/** The request options for one record: an own set-up pick of a person under "All" (not the quick first look) races every spot. */
export function itemOpts(opts, rec, players, eng, pref = setupSpotsPref()) {
  return pref === "all" && rec?.k === "setup" && eng !== "m100" && players?.[rec.pid]?.isHuman ? { ...opts, setupAll: true } : opts;
}
/** The extra work of "All" for the time estimate (src/review/eta.js etaWork setup): the people's own set-up picks and the opening; null under Fast */
export function setupWork(recs, players, pref = setupSpotsPref()) {
  if (pref !== "all" || !recs) return null;
  const own = recs.filter((r) => r?.k === "setup" && players?.[r.pid]?.isHuman).length, i0 = openingIndex(recs);
  return { own, opening: i0 >= 0 && !players?.[recs[i0].pid]?.isHuman ? 1 : 0 };
}
/** the record index of the opening: the game's first set-up settlement (-1: none) */
export const openingIndex = (recs) => (recs || []).findIndex((r) => r?.k === "setup");
/** Does this review need an opening race now? (All; a first picker other than the person; none yet with this engine) */
export function needsOpening(R, rv, eng, pref = setupSpotsPref()) {
  if (pref !== "all" || !R?.recs) return false;
  const i0 = openingIndex(R.recs); if (i0 < 0) return false;
  return R.recs[i0].pid !== rv.pid && !(rv.open && rv.open.eng === eng && rv.open.i === i0);
}
/** Run the opening race (one request; `req` is master.js reviewRequest) and return what the chart keeps:
 *  { i, pid (the first picker), eng, spots: [[node, win(, 1 = one future only: a quick read)], ...] (win: a fraction for the first picker, every free spot), node (the spot played), ms } */
export async function openingRun(R, eng, lanes, req, lane = 0) {
  const i0 = openingIndex(R.recs); if (i0 < 0) return null;
  const rec = R.recs[i0];
  const m = await req({ type: "evaluate", base: R.base, rec, opts: { ...analysisOpts(eng, lanes), setupAll: true } }, ALL_TIMEOUT, lane).catch(() => null);
  const x = m?.result; if (!x?.cands?.length) return null;
  const nodeOf = (c, k) => c.focus?.node ?? (k === 0 ? x.focus?.node ?? null : null); // (the played spot is candidate 0, its node on the result)
  // (w49 R3 a spot the race dropped after one future keeps its quick read, flagged: [node, win, 1]; the Start chart shows it as an estimate, so every pick has a number)
  const spots = x.cands.map((c, k) => [nodeOf(c, k), c.win, k === 0 || c.n >= 2]).filter(([n, w]) => n != null && Number.isFinite(w)).map(([n, w, ok]) => (ok ? [n, w] : [n, w, 1]));
  return { i: i0, pid: rec.pid, eng, spots, node: x.focus?.node ?? null, ms: x.ms ?? null };
}
