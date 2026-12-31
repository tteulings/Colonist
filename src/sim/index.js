// The simulation package: rules, engine API, state, bots, odds and Monte Carlo, DOM-free (no document / window / storage; Node, a Worker and a page
// load it alike). THE public entry: every file outside src/sim imports the package through this file only (src/sim/node.js is the other door, for
// Node / worker adapters). Named exports only, no default export; import it WITHOUT a ?v= query. API per group: src/sim/README.md.
//
// S1 staging: each group block below is switched on by S1-move once its files have moved (`node tests/sim-shims.mjs --activate <group>`), so
// every commit of the move loads. A line still starting with "//~ " points at a file that has not moved yet (tests/sim-shims.mjs checks the
// names against the module at its old path). Name clashes are settled here: one binding per name (RESOURCES / DEV_CARD_TYPES / SHIP_COST /
// SHIP_LIMIT from core/constants.js, mulberry32 from core/state.js); master/sim.js's legacy determinize is determinizeLegacy.
// Later packages append their own named block at the end (S2 "bots-search", W1 "w", ...).

// core: constants, state, actions; odds: the search leaf models
// <group core+odds>
export { RESOURCES, DEV_CARD_TYPES, DEV_KEYS, SHIP_COST, COSTS, COSTS_SEA, costsFor, SHIP_LIMIT, PIECE_LIMITS, PIECE_LIMITS_SEA, limitsFor, BANK_SIZE, BIG_BANK_SIZE, PIPS, DICE_WAYS, DEV_DECK, BIG_DEV_DECK, deckList } from "./core/constants.js";
export { FIT_NAMES, FIT_W, FIT2_ADJ } from "./odds/leaf-fit.js";
export { GBM_MODEL } from "./odds/leaf-gbm-model.js";
export { GBM_SEA_MODEL } from "./odds/leaf-gbm-sea-model.js";
export { setSeaModel, BASE_NAMES, CTX_NAMES, REL_BASE, REL_NAMES, GBM_NAMES, SEA_NAMES, gbmFeaturesSea, gbmFeatures, gbmScore, gbmProbs } from "./odds/leaf-gbm.js";
export { hasResources, sumResources, mulberry32, snapshot, restore, determinize as determinizeLegacy, seatValues, winProb, winProbs, rollout, withoutAgents, FEATURE_NAMES, seatFeatures, fitProbs } from "./core/state.js";
export { RES, DEV_TYPES, PROMPTS, ACTIONS, ACTION_TYPES, SEAT_ACTION_TYPES, modeAllows, validateShape, handSize, emptyHand, cleanHand, actionKey, catalogue } from "./core/actions.js";
// </group core+odds>

// rules: maps, Seafarers; core: the engine API
// <group rules>
export { MAP_BOARDS, isMapBoard, MAP_MAX_BOTS, MAP_HEX_COUNT, RAND_SEA, isSeaBoard, mapName, lakeHexes, isthmusHexes, extent, randomShapeHexes, mapLayout, newShapeSeed, desertHex, assignMapTiles, coastWalk, assignMapPorts } from "./rules/maps.js";
export { ROWS, ISLAND_TILES, ISLANDS, ISLAND_NAMES, PIRATE_START, WIN_POINTS, layoutHexes, mainCenter } from "./rules/seafarers/scenario.js";
export { SEA_STYLES, SEA_STYLE_NAME, SEA_STYLE_NL, frameShape, randSeaHomeCell, startSpots, randSeaMap, randSeaStyle, randSeaIslandName, randSeaLayout, randSeaSave, boardKind } from "./rules/seafarers/randsea.js";
export { Seafarers } from "./rules/seafarers/rules.js";
export { Engine, createEngine, settingsFor, newGame, replay } from "./core/engine.js";
// </group rules>

// bots: registry, probe, host, rule bots; core: load
// <group bots>
export { registerBot, setBotFactory, setBotVisibility, getBot, listBots, botIds, presetStrategies, presetInfo, REFERENCE_BOT, referenceStrategy, isSearchBot, byLevel, attachProfiles, profileFor, createBot } from "./bots/registry.js";
export { rushToTurns, loadPosition, loadRecord, TABLE, searchStrategy, tablePolicy } from "./core/load.js";
export { probeHooks, probe, suspended, headlessMute, headlessUnmute } from "./bots/probe.js";
export { nextPrompt, hostStep, newHost, runSync, runUntilHuman, startLabGame } from "./bots/host.js";
export { isRulesBot, RULES, RulesMixin } from "./bots/ai-rules.js";
export { TreeMixin, TERM_COLOR, stackHtml, stepStripHtml, stepCardHtml, stepsHtml, raceStats, masterVerdict, masterLetters, masterSteps, masterLineHtml } from "./bots/ai-tree.js";
// </group bots>

// mc: futures, determinize, simulate, collectors, runners, tasks; bots: the feature tracer
// <group mc>
export { checkpoints, traceStart, featuresOf } from "./bots/trace.js";
export { hash32, futureSeeds, futures } from "./mc/futures.js";
export { determinize, shuffle, reshuffleDeck } from "./mc/determinize.js";
// w65 the player view (what one seat may know)
export { redact, canonicalize, canonHidden } from "./core/player-view.js";
export { capture, reinstate, playTurns, rollFuture, simulate } from "./mc/simulate.js";
export { winCounts, points, leafSamples, meanSe, eventTally, featureTrace } from "./mc/collectors.js";
export { TASKS } from "./mc/tasks.js";
export { InlineRunner, WorkerPool, nodeSpawner, webSpawner, runFutures } from "./mc/runners.js";
// </group mc>

// rules-core (lane R): the DOM-free rules engine the page's game extends, and the environment of a game without a screen
// <group rules-core>
export { TRK_DEALS, GameCore, headlessHost, memoryStorage, rulePresets, rulePresetInfo, PLAYER_CONFIG, TURN_LIMIT, AI_STRATEGY_CATEGORIES, DEFAULT_AI_STRATEGY, AI_PLAN_WEIGHTS, AI_WEIGHT_KEYS, aiW, aiPlanWeights, DEFAULT_SETTINGS, RUSH_INTERVALS, RUSH_DISCARD_LIMIT, discardLimitFor, FRIENDLY_ROBBER_VP, normalizeSettings, hotseatOn, seatSpec, presetForStrategy, createDiceDeck, shuffled, makeEmptyResources, makeFullBank, makeEmptyDevCards, resourceString, copyResources, missingCostString, payCost, createDevelopmentDeck, chooseRandomWeighted, prodRes, clamp, RUSH_DISCARD_SECONDS, RUSH_ROBBER_SECONDS, RUSH_ROBBER_PICK_SECONDS, RUSH_CHOICE_MAX_MS, RUSH_OFFER_MS, RUSH_READY_CAP_MS, RUSH_HURRY_TICK_MS, RUSH_TICK_MS, OFFER_QUEUE_MAX } from "./rules/game-core.js";
// </group rules-core>

// events: the game's event emitter and the journal's English sentence per event (R1, was src/core/events.js; the page keeps eventToText, the translation)
// <group events>
export { createEmitter, eventText, eventResourceString } from "./core/events.js";
// </group events>

// bots-search: the search bots (Master, Super Expert(+), Grandmaster, the review's evaluate) and their bookkeeping (S2)
// <group bots-search>
export { RES_NAME_EN, TERRAIN_NAME } from "./core/constants.js";
export { SRC as AIM_SRC, SRC_NAME as AIM_SRC_NAME, aimRoot, aimNew, aimStart, aimHook, aimAdd, aimPack } from "./bots/aims.js";
export { MASTER_OPTS, shipBuildLabel, shipMoveLabel, makeMaster, prepareEngine, candidatesFor, applySearchMove } from "./bots/search.js";
export { parallelDecide } from "./bots/parallel.js";
// </group bots-search>

export {}; // an ES module even while every block is off (a file without module syntax would load as CommonJS in Node)

// review: the Daily puzzle's grade (S5)
// <group review-grade>
export { grade } from "./review/grade.js";
// </group review-grade>

// rules: boards, one seeded generator interface for every board kind (S2b); the 5-6 player island's board half (moved from src/six.js); bots: the Seafarers bot mixin
// <group boards>
export { BIG_MIN_PLAYERS, BIG_HEX_COUNT, isBigTable, bigAxialHexes, BIG_CENTER_SHIFT, assignBigTiles, assignBigPorts, createBigDevDeck } from "./rules/six-board.js";
export { BOARD_KINDS, boardKindFor, boardPlayers, makeBoard, createBoardGeometry, BEGINNER_LAYOUT, assignTiles, assignPorts, seaAssignBoard, seaAssignRand, seaPorts, seaPortsRand } from "./rules/boards.js";
export { SeaAI, installSeaAI } from "./bots/seafarers-ai.js";
export { DOUBLE_HEX_COUNT, DOUBLE_WIN_POINTS, DOUBLE_BANK_SIZE, DOUBLE_DEV_DECK, DOUBLE_LIMITS, doubleAxialHexes, assignDoubleTiles, assignDoublePorts } from "./rules/double-board.js"; // w51 the Big board
export { FOG_HEX_COUNT, FOG_WIN_POINTS, FOG_LIMITS, FOG_ROWS, FOG_BONUS, fogAxialHexes, fogBandIds, assignFogTiles, assignFogPorts } from "./rules/fog-board.js";
export { FOG, fogExpect, fogHexScore, fogFinds } from "./rules/fog.js";
// </group boards>

// rules: the variant registry (V0): one descriptor per board choice (family, seats, board kind, caps, win target); unsupported combinations refused
// <group variants>
export { VARIANTS, VARIANT_IDS, DEFAULT_VARIANT, variantById, variantOf, isVariant, checkVariant, assertVariant, maxBotsOf, layoutFor, winPointsOf, costsOf, limitsOf, variantHasShips, variantIsMap, variantShortName, variantLabel, layoutOf, rushOf, minPlayersOf } from "./rules/variants.js";
// </group variants>

// rules: the variants' rule modules behind GameCore's fixed hooks (V2)
// <group rule-modules>
export { CLASSIC_RULES, SEA_RULES, FOG_RULES, rulesFor } from "./rules/modules.js";
// </group rule-modules>

// W: the win-chance estimator (mc/w.js; v2.0.40, W1): to-the-end playouts, set-up finished, public hidden info, CRN seeds, adaptive N
// <group w>
export { W_MC, W_ID, finishSetup, sampleHidden, outcome, setPolicy, loadForW, wStats, neymanTarget, wHere, wAt, wDiff, wPack, wUnpack, wParse, wCount } from "./mc/w.js";
export { makeCV, cvGroup, CV_K } from "./mc/cv.js";
export { CV_MODEL } from "./odds/cv-luck-model.js";
export { W_PAIR, WB_ID, pairRule, diffSettled, pairSettled } from "./mc/w.js";
export { wId } from "./mc/w.js";
export { sampleView, floorOf, handFloorStats } from "./mc/determinize.js";
// </group w>

// bots: the search bots' budgets (moved from src/master.js; the page keeps its worker pools there)
// <group budgets>
export { WALL_CAP_MS, MASTER_BUDGET, SUPER_BUDGET, SUPER_PLUS_BUDGET, GRANDMASTER_BUDGET, SEA_LEAF, budgetFor, RUSH_BUDGET, isSearchPolicy, isSuperPolicy } from "./bots/budgets.js";
// </group budgets>

// rules: the 5-6 player Special Building Phase (moved from src/six.js; the page keeps the window's ticker in src/six-ui.js)
// <group sbp>
export { BIG_RUSH_INTERVAL, SBP_WINDOW_MS, SbpMixin } from "./rules/six-sbp.js";
// </group sbp>

// rules: pass & play's game half (moved from src/hotseat.js; the page's cover is src/hotseat-ui.js)
// <group hotseat>
export { HotseatMixin } from "./rules/hotseat.js";
// </group hotseat>

// review: the end-of-game statistics recorder and its numbers, the luck and score tables they use (moved from src/stats.js, src/review/luck.js, src/review/score.js)
// <group review-stats>
export { PIPS as LUCK_PIPS, rollMoments, phi, topShare, summary, cardsText, topText, tileOf, sentence } from "./review/luck.js";
export { GRADES, GRADE_WORDS, STAR_Z, STAR_MIN, starOf } from "./review/score.js";
export { FMT, LIMITS, SETUP_LIMITS, GREAT, BEST_LEAD, CLASSES, VERDICTS, seOf, vcOf, VC_WORDS, vcMeta, vcFields, SEVERE, TRIVIAL as SCORE_TRIVIAL, SE_SHRINK as SCORE_SE_SHRINK, limitsFor as scoreLimitsFor, derive, gpOf, clsOf, markOfCls, fitSeats, decide, LIFT_KINDS, liftSameStep, totals, avgLost, RATE_KNOWN, unknownRateLabel, tradeShow, rescoreResult, finalScore, sourcesOf, SE_CLEAR, SE_LEAN, FB_CLEAR, FB_LEAN, WORSE } from "./review/score.js";
export { StatsMixin, installStats, computeStats } from "./review/stats.js";
// </group review-stats>

// review: the search review's evaluator and the explanations it writes (moved from src/review/evaluate.js, why.js, why-mc.js, bands.js)
// <group review-eval>
export { BOT_BANDS, botBand } from "./review/bands.js";
export { nodeFacts, ownPips, parseMove, recMove, roadCard, hexCard, setupCard, explain, niceWords, niceWhy } from "./review/why.js";
export { RESN, FEATURE_ICON, attribute, reasonSentence, NO_REASON } from "./review/why-mc.js";
export { REVIEW_ENGINES, REVIEW_ENGINE, REVIEW, REVIEW_BUDGET, ANALYSIS_BOOST, engineId, REVIEW_MODELS, modelOfId, analysisOpts, ACC, SCORED_KINDS, TRIVIAL, SE_SHRINK, EVAL_KINDS, accuracyOf, playedMove, evaluateRecord, gameAccuracy, summarize, needsFull, todoOf, reviewStatus, rescoreReview, liftReview, REFINE_N, refineOpts, refineResult } from "./review/evaluate.js";
// </group review-eval>

// rules: the daily puzzle's pure part, its game side and its benchmark bot (moved from src/daily.js, src/daily-game.js, src/daily-bot.js; the page keeps the storage, the share link and the run's screens)
// <group daily>
export { DAILY_RULES, TURN_LIMIT as DAILY_TURN_LIMIT, WIN_POINTS as DAILY_WIN_POINTS, TZ as DAILY_TZ, nowMs as dailyNowMs, xmur3, mulberry32 as dailyMulberry32, amsterdam, dayIdOf, dateOfDay, dayIdOfDate, msToNextDay, seedOf, dayDef, DAY_SETTINGS, dayLook, kindOf, rankOf, compare as compareDays, streakOf, encode as encodeDay, decode as decodeDay, dayLabel, monthName, resultLine, shareText, KEYS as DAILY_KEYS } from "./rules/daily.js";
export { installDailyCore } from "./rules/daily-game.js";
export { playDay } from "./bots/daily-bot.js";
// </group daily>

// rules: the Seafarers game side of the mixin (moved from src/seafarers/ui.js; the page keeps the human's taps, chooser and dock trays)
// <group sea-game>
export { SeaGameRules } from "./rules/seafarers/game.js";
// </group sea-game>

// bots: analysis mode's decision notes and the AI Lab's headless quick games (moved from src/ai-analysis.js; the page keeps the panel and the overlay)
// <group analysis>
export { AnalysisCore, LabCore } from "./bots/analysis.js";
// </group analysis>

// bots: the bot adapters (legacy planners, search bots) bound to the registry (moved from src/bots/legacy.js, search.js, index.js)
// <group bots-play>
export { legacyBot, DEALS, dealKey } from "./bots/legacy.js";
export { searchBot } from "./bots/search-bot.js";
export { botForStrategy, labSession } from "./bots/play.js";
// </group bots-play>

// the review's luck in win chance (R1, was src/review/luck-mc.js)
// <group luck-mc>
export { LUCK_MC, diceOdds, luckEvent, luckSeats, luckEvents, snap as luckSnap, back as luckBack, play as luckPlay, hash as luckHash, loadEvent as luckLoadEvent, leafOf as luckLeafOf } from "./mc/luck-mc.js";
// </group luck-mc>
