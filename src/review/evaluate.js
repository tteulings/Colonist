// Moved into the package (single-version plan, lane R): src/sim/review/evaluate.js. This old path re-exports it from the package index and
// keeps the page-only reviewModel (it reads the device's preference from localStorage, which the package may not).
export { REVIEW_ENGINES, REVIEW_ENGINE, REVIEW, REVIEW_BUDGET, ANALYSIS_BOOST, engineId, REVIEW_MODELS, modelOfId, analysisOpts, ACC, SCORED_KINDS, TRIVIAL, SE_SHRINK, EVAL_KINDS, accuracyOf, playedMove, evaluateRecord, gameAccuracy, summarize, needsFull, todoOf, reviewStatus, rescoreReview, liftReview, REFINE_N, refineOpts, refineResult, vcOf, seOf, VERDICTS, SEVERE, WORSE, FMT, LIMITS, SETUP_LIMITS, GREAT, BEST_LEAD, CLASSES, clsOf, markOfCls, gpOf, tradeShow, decide, totals } from "../sim/index.js";
import { REVIEW_MODELS } from "../sim/index.js";
/** w48 Settings "Start spots in review": "all" (the default) races EVERY free spot exactly at the reviewed person's own set-up picks and in the opening
 *  (the empty board before anyone places, the first picker's view); "fast": model-first everywhere (a prior on every spot, the best few raced). The bots'
 *  own picks are model-first either way. */
export const SETUP_SPOTS_KEY = "colonist_review_spots";
export function setupSpotsPref() { try { return localStorage.getItem(SETUP_SPOTS_KEY) === "fast" ? "fast" : "all"; } catch (_) { return "all"; } }
/** The model the person chose (Settings, a device preference); Standard by default. */
export function reviewModel() { try { const m = localStorage.getItem("colonist_review_model"); return REVIEW_MODELS[m] ? m : "standard"; } catch (_) { return "standard"; } }
