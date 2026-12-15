// Moved into the package (single-version plan, lane R): src/sim/review/evaluate.js. This old path re-exports it from the package index and
// keeps the page-only reviewModel (it reads the device's preference from localStorage, which the package may not).
export { REVIEW_ENGINES, REVIEW_ENGINE, REVIEW, REVIEW_BUDGET, ANALYSIS_BOOST, engineId, REVIEW_MODELS, modelOfId, analysisOpts, ACC, SCORED_KINDS, TRIVIAL, SE_SHRINK, EVAL_KINDS, accuracyOf, playedMove, evaluateRecord, gameAccuracy, summarize, needsFull, todoOf, reviewStatus, rescoreReview, liftReview, REFINE_N, refineOpts, refineResult, vcOf, seOf, VERDICTS, SEVERE, WORSE, FMT, LIMITS, SETUP_LIMITS, GREAT, BEST_LEAD, CLASSES, clsOf, markOfCls, gpOf, tradeShow, decide, totals } from "../sim/index.js";
import { REVIEW_MODELS } from "../sim/index.js"; // (re-exported above; kept for older importers of this module's scope)
import { readPref, writePref, DEPTH_KEY } from "./depth.js";
/** w48 Settings "Start spots in review": "all" (the default) races EVERY free spot exactly at the reviewed person's own set-up picks and in the opening
 *  (the empty board before anyone places, the first picker's view); "fast": model-first everywhere (a prior on every spot, the best few raced). The bots'
 *  own picks are model-first either way. */
export const SETUP_SPOTS_KEY = "colonist_review_spots";
export function setupSpotsPref() { try { return localStorage.getItem(SETUP_SPOTS_KEY) === "fast" ? "fast" : "all"; } catch (_) { return "all"; } }
/** The model a new review runs with. w72 ONE DEPTH CHOICE: it follows the review depth (src/review/depth.js, the one stored choice of Settings,
 *  the win chance card and Review again): Standaard -> the Standard model, Diep / Super diep -> the Deep model (src/review-again.js raModelOf).
 *  The old model choice (colonist_review_model) is read once: Deep becomes the depth Diep, Quick and Standard become Standaard; then it is removed. */
export const LEGACY_MODEL_KEY = "colonist_review_model";
export function reviewModel() {
  try {
    const old = localStorage.getItem(LEGACY_MODEL_KEY);
    if (old != null) { if (old === "deep" && localStorage.getItem(DEPTH_KEY) == null) writePref({ depth: "deep" }); localStorage.removeItem(LEGACY_MODEL_KEY); }
    return readPref().depth === "std" ? "standard" : "deep";
  } catch (_) { return "standard"; }
}
