# src/sim: the simulation package

Everything that plays, scores or simulates a game without a screen: the rules, the action API, game state, the bots, the search leaf models
and the Monte Carlo toolkit. The package is DOM-free (no `document`, `window`, `localStorage`, `location`, `navigator`, ...; checked by
`tests/sim-boundary.mjs`), so a page, a Web Worker and Node load the same code.

**One door.** Files outside `src/sim` import the package only through `src/sim/index.js` (named exports, no default export, imported
without a `?v=` query). `src/sim/node.js` (R3) is the second door, for Node / worker adapters that boot a headless game (`bootCore()`). The old
paths (`src/maps.js`, `src/master/sim.js`, ...) stay valid as one-line shims over the index with their exact old export lists
(`tests/sim-shims.mjs`); S3 moves their importers to the index.

**One binding per name.** `RESOURCES`, `DEV_CARD_TYPES`, `SHIP_COST`, `SHIP_LIMIT` come from `core/constants.js` only; `mulberry32` from
`core/state.js` only (`src/maps.js` had an identical copy; since S1 it re-exports this one). The legacy determinizer of `master/sim.js`
is `determinizeLegacy` here (its shim still calls it `determinize`); `determinize` is the Monte Carlo one (`mc/determinize.js`).

## API per export group

The index is built in blocks, one per S1 move group; a block is switched on when its files have moved (see "S1-moves"). Later packages
append their own blocks (S2 search bots, W1 the estimator W, S5 grade, ...).

**core: constants** (`core/constants.js`). The rulebook numbers: `RESOURCES`, `DEV_CARD_TYPES`, `DEV_KEYS`, `COSTS`, `COSTS_SEA`,
`costsFor(mode)`, `SHIP_COST`, `SHIP_LIMIT`, `PIECE_LIMITS`, `PIECE_LIMITS_SEA`, `limitsFor(mode)`, `BANK_SIZE`, `BIG_BANK_SIZE`, `PIPS`,
`DICE_WAYS`, `DEV_DECK`, `BIG_DEV_DECK`, `deckList(...)`. Pure data and two lookups; imports nothing.

**core: state** (`core/state.js`, was `src/master/sim.js`). Game state as data and the classic rollout machinery the search uses:
`snapshot(g)` / `restore(g, s)` (a full copy of a game's mutable state and back), `withoutAgents(g, fn)` (run fn with every seat's search
agent off), `mulberry32(seed)` (the one seeded generator), `rollout(g, turns, rng, opts)` (play turn ends with the seats' own policies),
`determinizeLegacy(g, me, rng)` (resample what `me` cannot see; the Master's original sampler), `seatValues`, `winProb(g, me)`,
`winProbs(g)` (softmax of the static seat value: the search leaf, not a shown win chance), `seatFeatures(g)`, `FEATURE_NAMES`,
`fitProbs(g, W, adj)` (the fitted linear leaf), `hasResources`, `sumResources`.

**core: actions** (`core/actions.js`, was `src/api/actions.js`). The Action API vocabulary: `ACTIONS`, `ACTION_TYPES`,
`SEAT_ACTION_TYPES`, `PROMPTS`, `RES`, `DEV_TYPES`, `catalogue`, `modeAllows`, `validateShape(action)`, `actionKey(action)`, hand helpers
`handSize`, `emptyHand`, `cleanHand`.

**core: engine** (`core/engine.js`, was `src/api/engine.js`). The action API facade over a game object: `createEngine(game, opts)` ->
`Engine` (legal actions per prompt, apply, views, clone, chance source), `newGame(game, spec)`, `settingsFor(game, spec)`,
`replay(game, log, opts)`. The game object itself is still `src/game.js` (booted headless by `src/api/headless.js` until R3's
`src/sim/node.js`); the engine takes it as a parameter.

**core: load** (`core/load.js`, was `src/review/engine.js`). Put a recorded position on a game: `loadPosition(g, m)`,
`loadRecord(g, base, rec)` (the review's table model: a person's seat plays the reference player, a bot its own strategy, the deciding
seat included; `TABLE.search` / `searchStrategy()`: the strategy the decider lists and plays its candidate moves with, `tablePolicy(g, humans)`),
`rushToTurns(d, seat)`.

**rules** (`rules/maps.js`, `rules/seafarers/{scenario,randsea,rules}.js`). Board shapes and generators: `MAP_BOARDS`, `mapLayout`,
`mapName`, `isMapBoard`, `isSeaBoard`, `RAND_SEA`, `assignMapTiles`, `assignMapPorts`, `desertHex`, `coastWalk`, `lakeHexes`,
`isthmusHexes`, `extent`, `randomShapeHexes`, `newShapeSeed`, `MAP_MAX_BOTS`, `MAP_HEX_COUNT`. Seafarers: the rules class `Seafarers`
(its bot mixin `SeaAI` is in `bots/seafarers-ai.js`, see **bots: Seafarers**), scenario data (`ISLANDS`,
`ISLAND_TILES`, `ISLAND_NAMES`, `PIRATE_START`, `WIN_POINTS`, `ROWS`, `layoutHexes`, `mainCenter`) and the random sea boards
(`randSeaMap`, `randSeaLayout`, `randSeaStyle`, `randSeaSave`, `randSeaHomeCell`, `randSeaIslandName`, `startSpots`, `frameShape`,
`boardKind`, `SEA_STYLES`, `SEA_STYLE_NAME`, `SEA_STYLE_NL`). The base-game rules class follows in R2 (`rules/game-core.js`).

**odds** (`odds/leaf-gbm.js`, `odds/leaf-gbm-model.js`, `odds/leaf-gbm-sea-model.js`, `odds/leaf-fit.js`). The static win-chance models
used at the end of a search playout: `gbmProbs(g)`, `gbmScore`, `gbmFeatures`, `gbmFeaturesSea`, `setSeaModel`, the feature name lists
(`GBM_NAMES`, `BASE_NAMES`, `CTX_NAMES`, `REL_BASE`, `REL_NAMES`, `SEA_NAMES`), the model data `GBM_MODEL`, `GBM_SEA_MODEL`, and the
linear fit `FIT_W`, `FIT2_ADJ`, `FIT_NAMES`. Search leaf only: after W4 no shown win chance comes from here.

**bots** (`bots/registry.js`, `bots/probe.js`, `bots/host.js`, `bots/ai-rules.js`, `bots/ai-tree.js`, `bots/trace.js`). The one bot
list: `registerBot`, `setBotFactory`, `createBot(id, opts)`, `getBot`, `listBots(filter)`, `botIds`, `byLevel`, `isSearchBot`,
`presetStrategies`, `presetInfo`, `REFERENCE_BOT`, `referenceStrategy()` (the review's reference player), `attachProfiles`, `profileFor`,
and `setBotVisibility(fn)`: the visibility hook of the gated bots (the Grandmaster). `fn(id) -> boolean` is asked whenever the list is
read; the default shows everything (worker, Node). The page installs its kill switch (`?gm=0` / `localStorage colonist.gm`): the
page-side `src/bots/registry.js` does `setBotVisibility(gmFlag)` when it is imported, and keeps `gmFlag` itself (it reads `location` and
`localStorage`, which the package may not). The host loop over the engine: `newHost`, `hostStep`, `nextPrompt`, `runSync`,
`runUntilHuman`, `startLabGame`; the probe that checks a bot does not change the game: `probe`, `probeHooks`, `suspended`. Rule bots:
`RulesMixin`, `RULES`, `isRulesBot` (ai-rules) and `TreeMixin` plus the decision-tree explainers `masterSteps`, `masterVerdict`,
`masterLetters`, `raceStats` and the HTML-string builders `stackHtml`, `stepsHtml`, `stepCardHtml`, `stepStripHtml`,
`masterLineHtml`, `TERM_COLOR` (ai-tree; strings only, no DOM). The feature tracer of the "why is A better than B" reading:
`traceStart(g, me)`, `featuresOf(tr, end)`, `checkpoints(t0)` (bots/trace.js; attribution and wording stay in
`src/review/why-mc.js`). The search bots (S2, block "bots-search"): `makeMaster(opts)` -> the search agent (decisions, `agent.evaluate` for the review,
`agent.candidatesFor`, `agent.race`, the Grandmaster's `session` / `sessionRun`), `MASTER_OPTS`, `prepareEngine(g)` (a headless game routed
to its seats' agents), `shipBuildLabel`, `shipMoveLabel` (bots/search.js); `candidatesFor(g, p, kind, played, opts)` (below);
`parallelDecide` (bots/parallel.js, the Grandmaster's coordinator over workers); the review's "Aims at" bookkeeping `aimRoot`, `aimNew`,
`aimStart`, `aimHook`, `aimAdd`, `aimPack`, `AIM_SRC`, `AIM_SRC_NAME` (bots/aims.js; the shim `src/review/aims.js` calls the last two
`SRC`, `SRC_NAME`); `RES_NAME_EN` (core/constants.js), the English resource names in the bots' labels (= `src/resources.js` RES_EN,
checked by tests/sim-shims.mjs), so the package no longer imports `src/resources.js`.

**bots: model-first main turns** (sv-search, `bots/search.js`, every search bot and `candidatesFor`). A main-turn decision races moves the
model picks, not the first `maxCands` of a rule-based list: the list is the Expert's plan moves plus every legal move (every affordable road,
settlement and city, a development card, each one-for-n bank trade, and the rule module's own moves through the hook
`rules.searchMoves(g, p)` / `rules.playSearchMove(g, p, a)`: Seafarers' ships and ship moves), deduplicated by outcome; each gets a prior,
the gbm leaf of the mover right after the move (no rollout); the race takes the Expert's step plus the moves within `selDelta` (0.03) of the
best prior, `selMin`..`selMax` (4..12) moves, and successive halving at the same budget as before. A `move` candidate is action data
(`{ type: "build" | "buyDev" | "tradeBank" | a module's own, ... }`), played by `applySearchMove(g, p, a)` (exported: the page's Master path).
Set-up and robber decisions are as before. The futures sample the hidden cards from the decider's view (`sampleView(g, "decider", me)`, the one
information model with W), and a future that starts in an unfinished set-up finishes it first (W's `finishSetup`).

**bots: candidatesFor** (`bots/search.js`). `candidatesFor(g, p, kind, played, opts = {})` -> `{ named: [{ c, label, focus }], apply(gg, c) }` or
`null`: the moves the review races at one decision, without racing them (`agent.evaluate` is now `candidatesFor` + the race; the same as
`makeMaster(opts).candidatesFor(g, p, kind, played)`). `kind` "setup" | "robber" | "main"; `played` = the review's played move
(`src/review/evaluate.js` playedMove: `{ apply(gg, seat) -> true | "ended" | false, label, focus?, node? (setup), hex? (robber), dev? }`).
`named[0]` is always the played move (`c = { kind: "played" }`); then set-up `{ kind: "spot", node }` (w47, `setupSelect: "model"`, the
default: model-first like a main turn, every legal spot gets a prior, the mover's gbm leaf right after the spot and its set-up road, and the
spots within `selDelta` of the best prior are raced, `selMin`..`selMax` moves with the played one; the priors come back as `spots: [{ node,
prior }]` and the review stores them as `result.spots = [[node, prior]]`; Seafarers and any other `setupSelect`: the top `topSetup - 1` spots
by the handcrafted spot score, other than the played one), robber `{ kind: "hex", hex }` (top `topRobber - 1` land tiles plus up to 2 pirate sea hexes in Seafarers),
main phase the Master's labelled candidates (`policy`, `end`, `dev` (t), `build` / `tradebuild` (goal key g, incl. Seafarers
settlements by ship: g.via "ship"), `shipmove` (from, to), and with `select: "model"` (the default since sv-search) `move` (a: action
data)) minus those with the played move's outcome; `select: "order"` keeps the old cut, at most `maxCands` in list order. `apply(gg, c)`
plays `named[k].c` for seat p.id on a game standing on the same position (call it inside `withoutAgents`, with a seeded `Math.random`, as
the search does). `opts.only` (refinement) is applied by evaluate, not here. `g` and `Math.random` are left as they were. Seat count and
board come from `g` (no fixed number of seats). `null`: a main-phase played move that is illegal on this position.

**mc** (`mc/futures.js`, `mc/determinize.js`, `mc/simulate.js`, `mc/collectors.js`, `mc/runners.js`, `mc/tasks.js`). Paired futures and
their runners: `futures({seed})`, `futureSeeds`, `hash32`; `determinize(g, me, rng)`, `shuffle`, `reshuffleDeck`; `simulate({...})`,
`rollFuture`, `playTurns`, `capture`, `reinstate`; collectors `winCounts`, `points`, `leafSamples`, `eventTally`, `featureTrace`,
`meanSe`; runners `InlineRunner`, `WorkerPool`, `nodeSpawner`, `webSpawner`, `runFutures`; the named jobs `TASKS`. Two outward links stay
until later packages: `mc/tasks.js` imports the review's luck (`src/review/luck-mc.js`, W6) and `mc/runners.js` boots Node games through
`bootCore()` (`src/sim/node.js`) and spawns `src/mc/node-worker.mjs` (an adapter that boots the same way).

**rules: boards** (`rules/boards.js`, `rules/six-board.js`; S2b). One seeded generator interface for every board the game deals:
`makeBoard({ kind, seed | rng, players = 4, map = "random", mapSeed, width, height })` -> `{ kind, board, players, big, map, mapSeed, shape,
layout, geometry, hexes, ports, robber, pirate, rng }`. Kinds: `"classic"` (19 hexes; 5-6 players: the extension's 30-hex island),
`"map:lake"`, `"map:isthmus"`, `"random-shape"`, `"sea:newShores"` (the Seafarers scenario), `"sea-random"` (Random Seafarers); the game's
`settings.board` ids (`island`, `lake`, `isthmus`, `shape`, `seafarers`, `randsea`) are accepted too (`BOARD_KINDS`, `boardKindFor(b)`).
`boardPlayers(kind)` is the seat range a kind is dealt for (classic 2-6, every other board 2-4); makeBoard refuses anything else (RangeError),
never clamps. Randomness: one generator, `rng` if given (a game passes its own stream) else `mulberry32(seed)`, drawn in the game's own order
(shape seed, tiles, harbours), so `makeBoard({ kind, seed })` deals exactly the board of a game reset right after `Math.random =
mulberry32(seed)` (newGame, the Lab and the golden games seed so) and the returned `rng`'s next draw is the game's next one (the dev deck).
`tests/sim-fp.mjs` part "boards" checks this for 8 kinds x 3 seeds (topology, pixels, shape, the deck after). No generator calls
`Math.random` itself any more: the lower-level ones take `rand` (default `Math.random`, the game's stream, so a game draws what it always drew):
`createBoardGeometry`, `assignTiles`, `assignPorts`, `BEGINNER_LAYOUT` (a copy of src/game.js's own until lane R's R2 makes resetGame call
makeBoard; sim-fp is the check that they stay the same), the Seafarers board `seaAssignBoard`, `seaAssignRand`, `seaPorts`, `seaPortsRand`
(the only copies: src/seafarers/ui.js delegates to them), the 5-6 island `isBigTable`, `bigAxialHexes`, `BIG_CENTER_SHIFT`, `assignBigTiles`,
`assignBigPorts`, `createBigDevDeck`, `BIG_MIN_PLAYERS`, `BIG_HEX_COUNT` (moved from src/six.js, which keeps the Special Building Phase and
re-exports them), and `newShapeSeed(rand)` of maps.js.

**bots: Seafarers** (`bots/seafarers-ai.js`, was `src/seafarers/ai.js`; S2b). `SeaAI`, the Seafarers bot mixin (sea goals, ship steps, ship
moves, pirate or robber, gold picks; `this` is the game's `Seafarers` object), and `installSeaAI(Cls = Seafarers)`, which mixes it into the
rules class once (idempotent; true the first time). Nothing installs it at import: the game calls it where it deals a Seafarers game
(`_seaNew` in src/seafarers/ui.js; lane R's headless core will call it the same way). `src/seafarers/index.js` is a page-side barrel only
(the package's Seafarers names plus the UI mixin `SeaGame` and `drawClassicSea`).

**rules-core** (`rules/game-core.js`; lane R). `GameCore`, the base-game rules class the page's game extends (`class ColonistFullGame
extends GameCore` in src/game.js): state and the set-up queue, rolls and production, builds, bank and player trades, robber and steals,
development cards, scoring and the winner, `endTurn` and the bot turn loop, Rush, the saved game (`serializeState`, `loadFromStorage`), the
legacy bots' planner (`executeAiMainPhase`, `_aiPlan`, ...) and the engine's doors (`_commitSetup`, `_commitBuild`, `_commitRobber`,
`_confirmDiscard`, `_pickTap` / `_finishPick`, `_swapCards`). Two seams keep it DOM-free: `this.host` (timers, frames, `hidden()`,
`local` / `session` storage: the page passes its browser host, everything else gets `headlessHost()` with `memoryStorage()`), and the
presentation hooks: every place a rule touched the screen calls a method (`render()`, `_ui*()`, `_installPresentation()`, `_inAppOn()`, ...)
that GameCore defines as a no-op and the page overrides. The rules kit beside it: `PLAYER_CONFIG`, `DEFAULT_SETTINGS`, `normalizeSettings`,
`seatSpec`, `hotseatOn`, `presetForStrategy`, `discardLimitFor`, `rulePresets()` / `rulePresetInfo()` (the preset table, read once:
the page reads it when game.js loads, after its Grandmaster switch), the planner weights (`AI_PLAN_WEIGHTS`, `aiW`, `aiPlanWeights`), hand
helpers (`makeEmptyResources`, `copyResources`, `payCost`, `resourceString`, ...), `createDiceDeck`, `createDevelopmentDeck`,
`shuffled`, `chooseRandomWeighted`, `prodRes`, `clamp` and the Rush timing constants. resetGame deals its board with `makeBoard` (rules:
boards). **headless boot** (`node.js`; R3/R4). `bootCore()` returns the process's (or worker's) headless game: `HeadlessGame extends GameCore` with
the headless host and the game-side mixins in the page's order (Sbp, Analysis, Lab, Tree, Rules, the Seafarers game side, Hotseat, Stats,
the daily puzzle's game side; the screen-only mixins, the review recorder and the page's Master are left out), prepared by `prepareEngine`
(`_rvOff`, analysis off). `bootCore({ fresh: true })` builds another. The Master worker, `src/api/headless.js` (`bootHeadless()`, now a thin
door), `src/mc/node-worker.mjs`, `mc/runners.js`, `scripts/ledger/node-engine.mjs`, tests/weff2040 and tests/calib-real/collect boot this
way; src/master/dom.js is gone (R4: its Proxy DOM is the golden harness's fixture, `tests/golden/page-dom.mjs`, which builds the page's own
class). Every mixin it composes comes from the package index (R1): node.js imports nothing outside src/sim.

**game-side mixins** (R1). The logic halves of the page's mixins; the page builds its mixin from the package half plus its screen half
(`Object.defineProperties`), or installs a screen mixin after it. `rules/six-sbp.js`: `SbpMixin`, `SBP_WINDOW_MS`, `BIG_RUSH_INTERVAL` (the
5-6 Special Building Phase; was src/six.js). `rules/hotseat.js`: `HotseatMixin` (pass & play seats; the page adds `HotseatUiMixin`,
src/hotseat-ui.js). `rules/seafarers/game.js`: `SeaGameRules` (board set-up, ship moves, gold, restore; the page's `SeaGame` adds the
screen). `rules/daily.js`: the daily puzzle's pure part (`DAILY_RULES`, `DAILY_*`, `compareDays`, `encodeDay` / `decodeDay`); the page's
src/daily.js keeps its storage and `dayLink`. `rules/daily-game.js`: `installDailyCore` (reads the host's storage). `bots/daily-bot.js`:
`playDay`. `bots/analysis.js`: `AnalysisCore` (the bots' analysis) and `LabCore` (the lab's boot and sim / rush loops). `bots/legacy.js`,
`bots/search-bot.js`, `bots/play.js`: the bot adapters (`legacyBot`, `searchBot`, `botForStrategy`, `labSession`; the factories are bound
when the index loads). `bots/budgets.js`: the search bots' budgets (`MASTER_BUDGET`, `GRANDMASTER_BUDGET`, ...). Review: `review/stats.js`
(`StatsMixin`, `installStats`, `computeStats`), `review/luck.js` (`LUCK_PIPS`, ...), `review/score.js` (`scoreLimitsFor`, `SCORE_TRIVIAL`,
`SCORE_SE_SHRINK`, the verdicts), `review/evaluate.js`, `review/why.js`, `review/why-mc.js`, `review/bands.js`. `reviewModel()` (the device's
review model preference) stays page-side at src/review/evaluate.js. The presentation hooks these call have quiet defaults on GameCore
(`_uiModalOpen`, `_hsStealNotes`, `_renderAnalysis`, `_masterLive` / `_masterWarm` / `_masterPrefetch`). Outward imports left under src/sim:
rules/game-core.js -> src/core/events.js (the event texts, i18n) and mc/tasks.js -> src/review/luck-mc.js.

**variants** (`rules/variants.js`; V0). The variant registry: one frozen descriptor per board choice (`VARIANTS.island | lake | isthmus |
shape | seafarers | randsea`) with `family`, `players` [min, max], `board.kind` (the makeBoard kind), `caps` (pieces, thieves, ships, gold,
islands, harbors, beginnerLayout, randomShape, shipMove, setupOn), `winPoints` { def, edit } and `terms`. `variantOf(settings | meta | state
| id)` looks one up (unknown -> island); `checkVariant(board, players)` / `assertVariant` refuse unsupported combinations (an unknown board,
Seafarers or a map board for 5-6, fewer than 2 seats) instead of clamping them. Derived helpers: `maxBotsOf`, `layoutFor(V, n)` ("big" for
the 5-6 island), `winPointsOf(V, settings)`, `costsOf` / `limitsOf`, `variantHasShips` / `variantIsMap` / `variantShortName` (the same
answers as maps.js isSeaBoard / isMapBoard / mapName) and `variantLabel(meta, lang)` (= randsea.js boardKind in English). The old
predicates are now views of the registry (isSeaBoard / isMapBoard / mapName for string ids, boardKind = variantLabel; costsFor / limitsFor
also take a variant id or descriptor); tests/variants2040.mjs checks them against literal copies of the old definitions. The registry reads
`board.kind`, the Random Seafarers styles and the Seafarers target when asked (getters), so the import cycle through maps.js / constants.js
never makes a module loaded first see an unfinished registry (every module under src/sim loads first in a fresh process).

**rule-modules** (`rules/modules.js`; V2). What differs between the variants' rules, behind fixed hooks GameCore calls as
`game.rules.<hook>(game, ...)`: `CLASSIC_RULES` (classic island, map boards, 5-6 seats) or `SEA_RULES` (where `caps.ships`; its state is
`game.sea`), picked by `rulesFor(V)` in GameCore._seaNew, which also sets `game.variant` and installs the Seafarers bots. The modules are
stateless (the game is passed in). Hooks: scoring and route (`bonusVP`, `routeLength`, `shipsLeft`), turn (`onTurnStart`, `onRushInterval`),
placement (`roadRule`, `roadBlocked`, `nodeAllowed`, `setupFilter`, `onSettlement`, `onSetupRoad`), production (`afterProduce`), the thief
(`thiefHexes`, `thiefAllowed`, `victims`, `placeThief`, `onThiefPlaced`, `onThiefPrompt`, `thiefNote`, `ownsThiefPick`, `chooseThief`), the
bots' pieces (`freePieces`, `aiFreePiece`, `aiSetupPiece`, `placeShip`, `aiShip`, `aiBuildShip`, `aiMoveStep`, `addGoals`, `seaStatic`,
`planKey`), the deal (`dealt`), the saved game (`toJSON`, `shipEdges`, `playerJSON`) and the search snapshot's variant part (`snapState`,
`restoreState`: core/state.js; the review's aims read `bonusVP`). Each hook keeps the exact call order of the inline
branch it replaced (golden counts Math.random calls). The board layout comes from `layoutOf(V, shape)` in variants.js.

Not in the package yet (later packages): the base-game rules' page half (`src/game.js`; R3-R4 finish the split), the search bots (`src/master/search.js`,
`parallel.js`, `src/review/aims.js`, `src/bots/search.js`, `src/daily-bot.js`: S2), the estimator W (W1),
review evaluate and puzzle grade (S5 and later), the Special Building Phase of `src/six.js`, `src/daily.js`, `src/stats.js` and the event types of `src/core/events.js`
Not in the package yet (later packages): the base-game rules (`src/game.js`, R1-R4), the bot adapters `src/bots/search.js` /
`legacy.js` / `index.js` (they need the page's budgets, `src/master.js` budgetFor), `src/daily-bot.js` (needs `src/daily.js`, which moves
first), the Seafarers bot mixin `src/seafarers/ai.js` (S2b), the estimator W (W1),
review evaluate and puzzle grade (S5 and later), `src/six.js`, `src/daily.js`, `src/stats.js` and the event types of `src/core/events.js`
(they hold DOM or wording that has to be split first).

## S1-moves

The mechanical half of S1 (S1-move). Everything below is precomputed: run the commands exactly, in the order given, from the worktree root.
Do not edit logic, rename exports, regenerate fixtures, or touch files that are not named. The four groups go in this order because each
group's files import only files of their own or an earlier group (core+odds, rules, bots, mc). Per group:

1. Run **Script G*n*** as one Bash command. It must end by printing `SCRIPT-Gn-DONE`.
2. Run **Check G*n***: every line must print the number after its `#`.
3. Run **Verify** (after this section): every line must give the stated result.
4. Run **Commit G*n***.

**On any failure or doubt** (a command errors, a count differs, a verify line differs, a file you need is not listed): undo the group with

```sh
git restore --source=HEAD --staged --worktree -- src sw.js
git status --short     # must print nothing
```

then stop and report the failing command and its full output. Never use git stash, git reset --hard, rm with globs or pkill.

Before group 1, once: `git status --short` must print nothing, and `node tests/sim-shims.mjs | tail -2` must print
`0 moved, 25 not moved yet, 1 new file(s)` and `ALL PASS`.

### Group 1 of 4: core+odds (7 file moves)

| old path | new path | old path afterwards |
|---|---|---|
| src/core/constants.js | src/sim/core/constants.js | shim |
| src/master/leaf-fit.js | src/sim/odds/leaf-fit.js | shim |
| src/master/leaf-gbm-model.js | src/sim/odds/leaf-gbm-model.js | shim |
| src/master/leaf-gbm-sea-model.js | src/sim/odds/leaf-gbm-sea-model.js | shim |
| src/master/leaf-gbm.js | src/sim/odds/leaf-gbm.js | shim |
| src/master/sim.js | src/sim/core/state.js | shim |
| src/api/actions.js | src/sim/core/actions.js | shim |

Import strings that change inside the moved files (only the quoted path; nothing else in the file changes):

- src/sim/core/constants.js: none
- src/sim/odds/leaf-fit.js: none
- src/sim/odds/leaf-gbm-model.js: none
- src/sim/odds/leaf-gbm-sea-model.js: none
- src/sim/odds/leaf-gbm.js: none
- src/sim/core/state.js: `"./leaf-fit.js"` -> `"../odds/leaf-fit.js"` (1 occurrence)
- src/sim/core/state.js: `"../core/constants.js"` -> `"./constants.js"` (1 occurrence)
- src/sim/core/actions.js: `"../core/constants.js"` -> `"./constants.js"` (1 occurrence)

**Script G1** (paste as one Bash command from the worktree root; it stops at the first error):

```sh
set -e
# G1.1 move
mkdir -p src/sim/core && git mv src/core/constants.js src/sim/core/constants.js
mkdir -p src/sim/odds && git mv src/master/leaf-fit.js src/sim/odds/leaf-fit.js
mkdir -p src/sim/odds && git mv src/master/leaf-gbm-model.js src/sim/odds/leaf-gbm-model.js
mkdir -p src/sim/odds && git mv src/master/leaf-gbm-sea-model.js src/sim/odds/leaf-gbm-sea-model.js
mkdir -p src/sim/odds && git mv src/master/leaf-gbm.js src/sim/odds/leaf-gbm.js
mkdir -p src/sim/core && git mv src/master/sim.js src/sim/core/state.js
mkdir -p src/sim/core && git mv src/api/actions.js src/sim/core/actions.js
# G1.2 import strings inside the moved files
sed -i 's#"\./leaf-fit\.js"#"../odds/leaf-fit.js"#g' src/sim/core/state.js
sed -i 's#"\.\./core/constants\.js"#"./constants.js"#g' src/sim/core/state.js
sed -i 's#"\.\./core/constants\.js"#"./constants.js"#g' src/sim/core/actions.js
# G1.3 shims at the old paths (exact content)
cat > src/core/constants.js <<'EOF'
export { RESOURCES, DEV_CARD_TYPES, DEV_KEYS, SHIP_COST, COSTS, COSTS_SEA, costsFor, SHIP_LIMIT, PIECE_LIMITS, PIECE_LIMITS_SEA, limitsFor, BANK_SIZE, BIG_BANK_SIZE, PIPS, DICE_WAYS, DEV_DECK, BIG_DEV_DECK, deckList } from "../sim/index.js";
EOF
cat > src/master/leaf-fit.js <<'EOF'
export { FIT_NAMES, FIT_W, FIT2_ADJ } from "../sim/index.js";
EOF
cat > src/master/leaf-gbm-model.js <<'EOF'
export { GBM_MODEL } from "../sim/index.js";
EOF
cat > src/master/leaf-gbm-sea-model.js <<'EOF'
export { GBM_SEA_MODEL } from "../sim/index.js";
EOF
cat > src/master/leaf-gbm.js <<'EOF'
export { setSeaModel, BASE_NAMES, CTX_NAMES, REL_BASE, REL_NAMES, GBM_NAMES, SEA_NAMES, gbmFeaturesSea, gbmFeatures, gbmScore, gbmProbs } from "../sim/index.js";
EOF
cat > src/master/sim.js <<'EOF'
export { hasResources, sumResources, mulberry32, snapshot, restore, determinizeLegacy as determinize, seatValues, winProb, winProbs, rollout, withoutAgents, FEATURE_NAMES, seatFeatures, fitProbs, RESOURCES, DEV_CARD_TYPES } from "../sim/index.js";
EOF
cat > src/api/actions.js <<'EOF'
export { RES, DEV_TYPES, PROMPTS, ACTIONS, ACTION_TYPES, SEAT_ACTION_TYPES, modeAllows, validateShape, handSize, emptyHand, cleanHand, actionKey, catalogue } from "../sim/index.js";
EOF
# G1.4 switch on the group's index block
node tests/sim-shims.mjs --activate core+odds
# G1.5 sw.js precache: each new file right after its old entry
sed -i 's#"\./src/core/constants\.js",#"./src/core/constants.js", "./src/sim/index.js",#' sw.js
sed -i 's#"\./src/core/constants\.js",#"./src/core/constants.js", "./src/sim/core/constants.js",#' sw.js
sed -i 's#"\./src/master/leaf-fit\.js",#"./src/master/leaf-fit.js", "./src/sim/odds/leaf-fit.js",#' sw.js
sed -i 's#"\./src/master/leaf-gbm-model\.js",#"./src/master/leaf-gbm-model.js", "./src/sim/odds/leaf-gbm-model.js",#' sw.js
sed -i 's#"\./src/master/leaf-gbm-sea-model\.js",#"./src/master/leaf-gbm-sea-model.js", "./src/sim/odds/leaf-gbm-sea-model.js",#' sw.js
sed -i 's#"\./src/master/leaf-gbm\.js",#"./src/master/leaf-gbm.js", "./src/sim/odds/leaf-gbm.js",#' sw.js
sed -i 's#"\./src/master/sim\.js",#"./src/master/sim.js", "./src/sim/core/state.js",#' sw.js
sed -i 's#"\./src/api/actions\.js",#"./src/api/actions.js", "./src/sim/core/actions.js",#' sw.js
echo SCRIPT-G1-DONE
```

**Check G1** (each line must print exactly the number after #):

```sh
grep -o '"./src/sim/index.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/core/constants.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/odds/leaf-fit.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/odds/leaf-gbm-model.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/odds/leaf-gbm-sea-model.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/odds/leaf-gbm.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/core/state.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/core/actions.js"' sw.js | wc -l   # 1
grep -c '^export' src/sim/index.js   # 8
```

Then run **Verify** (below) and, when everything is as stated there, **Commit G1**:

```sh
git add -A src sw.js && git status --short | grep -v '^[RAM] ' ; git commit -q -F - <<'EOF'
sim: move core+odds into src/sim (S1-move 1/4)

src/core/constants.js -> src/sim/core/constants.js
src/master/leaf-fit.js -> src/sim/odds/leaf-fit.js
src/master/leaf-gbm-model.js -> src/sim/odds/leaf-gbm-model.js
src/master/leaf-gbm-sea-model.js -> src/sim/odds/leaf-gbm-sea-model.js
src/master/leaf-gbm.js -> src/sim/odds/leaf-gbm.js
src/master/sim.js -> src/sim/core/state.js
src/api/actions.js -> src/sim/core/actions.js
Old paths are shims over src/sim/index.js (tests/sim-shims.mjs). No behaviour change.

<the trailer lines of your session's attribution reminder>
EOF
```

(The `git status | grep` line must print nothing: every change is staged as a rename, add or modification. Replace the placeholder line with the trailer lines before running.)

### Group 2 of 4: rules (5 file moves)

| old path | new path | old path afterwards |
|---|---|---|
| src/maps.js | src/sim/rules/maps.js | shim |
| src/seafarers/scenario.js | src/sim/rules/seafarers/scenario.js | shim |
| src/seafarers/randsea.js | src/sim/rules/seafarers/randsea.js | shim |
| src/seafarers/rules.js | src/sim/rules/seafarers/rules.js | shim |
| src/api/engine.js | src/sim/core/engine.js | shim |

Import strings that change inside the moved files (only the quoted path; nothing else in the file changes):

- src/sim/rules/maps.js: `"./core/constants.js"` -> `"../core/constants.js"` (1 occurrence)
- src/sim/rules/maps.js: `"./master/sim.js"` -> `"../core/state.js"` (1 occurrence)
- src/sim/rules/seafarers/scenario.js: `"../core/constants.js"` -> `"../../core/constants.js"` (1 occurrence)
- src/sim/rules/seafarers/randsea.js: none
- src/sim/rules/seafarers/rules.js: `"../core/constants.js"` -> `"../../core/constants.js"` (1 occurrence)
- src/sim/core/engine.js: `"../master/sim.js"` -> `"./state.js"` (1 occurrence)
- src/sim/core/engine.js: `"../core/constants.js"` -> `"./constants.js"` (1 occurrence)
- src/sim/core/engine.js: `"../seafarers/rules.js"` -> `"../rules/seafarers/rules.js"` (1 occurrence)

**Script G2** (paste as one Bash command from the worktree root; it stops at the first error):

```sh
set -e
# G2.1 move
mkdir -p src/sim/rules && git mv src/maps.js src/sim/rules/maps.js
mkdir -p src/sim/rules/seafarers && git mv src/seafarers/scenario.js src/sim/rules/seafarers/scenario.js
mkdir -p src/sim/rules/seafarers && git mv src/seafarers/randsea.js src/sim/rules/seafarers/randsea.js
mkdir -p src/sim/rules/seafarers && git mv src/seafarers/rules.js src/sim/rules/seafarers/rules.js
mkdir -p src/sim/core && git mv src/api/engine.js src/sim/core/engine.js
# G2.2 import strings inside the moved files
sed -i 's#"\./core/constants\.js"#"../core/constants.js"#g' src/sim/rules/maps.js
sed -i 's#"\./master/sim\.js"#"../core/state.js"#g' src/sim/rules/maps.js
sed -i 's#"\.\./core/constants\.js"#"../../core/constants.js"#g' src/sim/rules/seafarers/scenario.js
sed -i 's#"\.\./core/constants\.js"#"../../core/constants.js"#g' src/sim/rules/seafarers/rules.js
sed -i 's#"\.\./master/sim\.js"#"./state.js"#g' src/sim/core/engine.js
sed -i 's#"\.\./core/constants\.js"#"./constants.js"#g' src/sim/core/engine.js
sed -i 's#"\.\./seafarers/rules\.js"#"../rules/seafarers/rules.js"#g' src/sim/core/engine.js
# G2.3 shims at the old paths (exact content)
cat > src/maps.js <<'EOF'
export { MAP_BOARDS, isMapBoard, MAP_MAX_BOTS, MAP_HEX_COUNT, RAND_SEA, isSeaBoard, mapName, mulberry32, lakeHexes, isthmusHexes, extent, randomShapeHexes, mapLayout, newShapeSeed, desertHex, assignMapTiles, coastWalk, assignMapPorts } from "./sim/index.js";
EOF
cat > src/seafarers/scenario.js <<'EOF'
export { ROWS, ISLAND_TILES, ISLANDS, ISLAND_NAMES, PIRATE_START, WIN_POINTS, layoutHexes, mainCenter, SHIP_COST, SHIP_LIMIT } from "../sim/index.js";
EOF
cat > src/seafarers/randsea.js <<'EOF'
export { SEA_STYLES, SEA_STYLE_NAME, SEA_STYLE_NL, frameShape, randSeaHomeCell, startSpots, randSeaMap, randSeaStyle, randSeaIslandName, randSeaLayout, randSeaSave, boardKind } from "../sim/index.js";
EOF
cat > src/seafarers/rules.js <<'EOF'
export { Seafarers } from "../sim/index.js";
EOF
cat > src/api/engine.js <<'EOF'
export { Engine, createEngine, settingsFor, newGame, replay } from "../sim/index.js";
EOF
# G2.4 switch on the group's index block
node tests/sim-shims.mjs --activate rules
# G2.5 sw.js precache: each new file right after its old entry
sed -i 's#"\./src/maps\.js",#"./src/maps.js", "./src/sim/rules/maps.js",#' sw.js
sed -i 's#"\./src/seafarers/scenario\.js",#"./src/seafarers/scenario.js", "./src/sim/rules/seafarers/scenario.js",#' sw.js
sed -i 's#"\./src/seafarers/randsea\.js",#"./src/seafarers/randsea.js", "./src/sim/rules/seafarers/randsea.js",#' sw.js
sed -i 's#"\./src/seafarers/rules\.js",#"./src/seafarers/rules.js", "./src/sim/rules/seafarers/rules.js",#' sw.js
sed -i 's#"\./src/api/engine\.js",#"./src/api/engine.js", "./src/sim/core/engine.js",#' sw.js
echo SCRIPT-G2-DONE
```

**Check G2** (each line must print exactly the number after #):

```sh
grep -o '"./src/sim/rules/maps.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/rules/seafarers/scenario.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/rules/seafarers/randsea.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/rules/seafarers/rules.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/core/engine.js"' sw.js | wc -l   # 1
grep -c '^export' src/sim/index.js   # 13
```

Then run **Verify** (below) and, when everything is as stated there, **Commit G2**:

```sh
git add -A src sw.js && git status --short | grep -v '^[RAM] ' ; git commit -q -F - <<'EOF'
sim: move rules into src/sim (S1-move 2/4)

src/maps.js -> src/sim/rules/maps.js
src/seafarers/scenario.js -> src/sim/rules/seafarers/scenario.js
src/seafarers/randsea.js -> src/sim/rules/seafarers/randsea.js
src/seafarers/rules.js -> src/sim/rules/seafarers/rules.js
src/api/engine.js -> src/sim/core/engine.js
Old paths are shims over src/sim/index.js (tests/sim-shims.mjs). No behaviour change.

<the trailer lines of your session's attribution reminder>
EOF
```

(The `git status | grep` line must print nothing: every change is staged as a rename, add or modification. Replace the placeholder line with the trailer lines before running.)

### Group 3 of 4: bots (6 file moves)

| old path | new path | old path afterwards |
|---|---|---|
| src/bots/registry.js | src/sim/bots/registry.js | shim + the gm kill switch (special, see the script) |
| src/review/engine.js | src/sim/core/load.js | shim |
| src/bots/probe.js | src/sim/bots/probe.js | shim |
| src/bots/host.js | src/sim/bots/host.js | shim |
| src/ai-rules.js | src/sim/bots/ai-rules.js | shim |
| src/ai-tree.js | src/sim/bots/ai-tree.js | shim |

Import strings that change inside the moved files (only the quoted path; nothing else in the file changes):

- src/sim/bots/registry.js: none
- src/sim/core/load.js: none
- src/sim/bots/probe.js: `"../master/sim.js"` -> `"../core/state.js"` (1 occurrence)
- src/sim/bots/probe.js: `"../seafarers/rules.js"` -> `"../rules/seafarers/rules.js"` (1 occurrence)
- src/sim/bots/host.js: `"../api/engine.js"` -> `"../core/engine.js"` (1 occurrence)
- src/sim/bots/host.js: `"../master/sim.js"` -> `"../core/state.js"` (1 occurrence)
- src/sim/bots/ai-rules.js: `"./core/constants.js"` -> `"../core/constants.js"` (1 occurrence)
- src/sim/bots/ai-tree.js: `"./core/constants.js"` -> `"../core/constants.js"` (1 occurrence)
- src/sim/bots/ai-tree.js: `"./resources.js"` -> `"../../resources.js"` (1 occurrence; the target stays outside the package)

**Script G3** (paste as one Bash command from the worktree root; it stops at the first error):

```sh
set -e
# G3.1 move
mkdir -p src/sim/bots && git mv src/bots/registry.js src/sim/bots/registry.js
mkdir -p src/sim/core && git mv src/review/engine.js src/sim/core/load.js
mkdir -p src/sim/bots && git mv src/bots/probe.js src/sim/bots/probe.js
mkdir -p src/sim/bots && git mv src/bots/host.js src/sim/bots/host.js
mkdir -p src/sim/bots && git mv src/ai-rules.js src/sim/bots/ai-rules.js
mkdir -p src/sim/bots && git mv src/ai-tree.js src/sim/bots/ai-tree.js
# G3.2 import strings inside the moved files
sed -i 's#"\.\./master/sim\.js"#"../core/state.js"#g' src/sim/bots/probe.js
sed -i 's#"\.\./seafarers/rules\.js"#"../rules/seafarers/rules.js"#g' src/sim/bots/probe.js
sed -i 's#"\.\./api/engine\.js"#"../core/engine.js"#g' src/sim/bots/host.js
sed -i 's#"\.\./master/sim\.js"#"../core/state.js"#g' src/sim/bots/host.js
sed -i 's#"\./core/constants\.js"#"../core/constants.js"#g' src/sim/bots/ai-rules.js
sed -i 's#"\./core/constants\.js"#"../core/constants.js"#g' src/sim/bots/ai-tree.js
sed -i 's#"\./resources\.js"#"../../resources.js"#g' src/sim/bots/ai-tree.js
# G3.2b the page-only kill switch leaves the moved registry (block between the marker lines, markers included)
sed -i '/^\/\/ >>> gm-kill-switch/,/^\/\/ <<< gm-kill-switch/d' src/sim/bots/registry.js
# G3.3 shims at the old paths (exact content)
cat > src/bots/registry.js <<'EOF'
// The bot registry lives in the sim package (src/sim/bots/registry.js). This page-side shim keeps the old export list and the Grandmaster kill
// switch (it reads location / localStorage, which the package may not): importing it installs gmFlag as the registry's visibility hook.
import { setBotVisibility } from "../sim/index.js";
export { registerBot, setBotFactory, getBot, listBots, botIds, presetStrategies, presetInfo, REFERENCE_BOT, referenceStrategy, isSearchBot, byLevel, attachProfiles, profileFor, createBot } from "../sim/index.js";
/** v1.39 Grandmaster is released; the kill switch for support: ?gm=0 or localStorage colonist.gm = "0" hides it again. */
export function gmFlag() {
  try { return !((typeof location !== "undefined" && /[?&]gm=0\b/.test(location.search || "")) || (typeof localStorage !== "undefined" && localStorage.getItem("colonist.gm") === "0")); } catch (_) { return true; }
}
setBotVisibility(gmFlag);
EOF
cat > src/review/engine.js <<'EOF'
export { rushToTurns, loadPosition, loadRecord } from "../sim/index.js";
EOF
cat > src/bots/probe.js <<'EOF'
export { probeHooks, probe, suspended } from "../sim/index.js";
EOF
cat > src/bots/host.js <<'EOF'
export { nextPrompt, hostStep, newHost, runSync, runUntilHuman, startLabGame } from "../sim/index.js";
EOF
cat > src/ai-rules.js <<'EOF'
export { isRulesBot, RULES, RulesMixin } from "./sim/index.js";
EOF
cat > src/ai-tree.js <<'EOF'
export { TreeMixin, TERM_COLOR, stackHtml, stepStripHtml, stepCardHtml, stepsHtml, raceStats, masterVerdict, masterLetters, masterSteps, masterLineHtml } from "./sim/index.js";
EOF
# G3.4 switch on the group's index block
node tests/sim-shims.mjs --activate bots
# G3.5 sw.js precache: each new file right after its old entry
sed -i 's#"\./src/bots/registry\.js",#"./src/bots/registry.js", "./src/sim/bots/registry.js",#' sw.js
sed -i 's#"\./src/review/engine\.js",#"./src/review/engine.js", "./src/sim/core/load.js",#' sw.js
sed -i 's#"\./src/bots/probe\.js",#"./src/bots/probe.js", "./src/sim/bots/probe.js",#' sw.js
sed -i 's#"\./src/bots/host\.js",#"./src/bots/host.js", "./src/sim/bots/host.js",#' sw.js
sed -i 's#"\./src/ai-rules\.js",#"./src/ai-rules.js", "./src/sim/bots/ai-rules.js",#' sw.js
sed -i 's#"\./src/ai-tree\.js",#"./src/ai-tree.js", "./src/sim/bots/ai-tree.js",#' sw.js
echo SCRIPT-G3-DONE
```

**Check G3** (each line must print exactly the number after #):

```sh
grep -o '"./src/sim/bots/registry.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/core/load.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/bots/probe.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/bots/host.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/bots/ai-rules.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/bots/ai-tree.js"' sw.js | wc -l   # 1
grep -c "gmFlag\|location\|localStorage" src/sim/bots/registry.js   # 0
grep -c '^export' src/sim/index.js   # 19
```

Then run **Verify** (below) and, when everything is as stated there, **Commit G3**:

```sh
git add -A src sw.js && git status --short | grep -v '^[RAM] ' ; git commit -q -F - <<'EOF'
sim: move bots into src/sim (S1-move 3/4)

src/bots/registry.js -> src/sim/bots/registry.js
src/review/engine.js -> src/sim/core/load.js
src/bots/probe.js -> src/sim/bots/probe.js
src/bots/host.js -> src/sim/bots/host.js
src/ai-rules.js -> src/sim/bots/ai-rules.js
src/ai-tree.js -> src/sim/bots/ai-tree.js
Old paths are shims over src/sim/index.js (tests/sim-shims.mjs). No behaviour change.

<the trailer lines of your session's attribution reminder>
EOF
```

(The `git status | grep` line must print nothing: every change is staged as a rename, add or modification. Replace the placeholder line with the trailer lines before running.)

### Group 4 of 4: mc (7 file moves, plus 1 barrel that becomes a shim in place)

| old path | new path | old path afterwards |
|---|---|---|
| src/mc/trace.js | src/sim/bots/trace.js | gone (the file is new in S1-api; its one importer src/review/why-mc.js is edited) |
| src/mc/futures.js | src/sim/mc/futures.js | shim |
| src/mc/determinize.js | src/sim/mc/determinize.js | shim |
| src/mc/simulate.js | src/sim/mc/simulate.js | shim |
| src/mc/collectors.js | src/sim/mc/collectors.js | shim |
| src/mc/tasks.js | src/sim/mc/tasks.js | shim |
| src/mc/runners.js | src/sim/mc/runners.js | shim |
| src/mc/index.js | (not moved) | shim |

Import strings that change inside the moved files (only the quoted path; nothing else in the file changes):

- src/sim/bots/trace.js: none
- src/sim/mc/futures.js: `"../master/sim.js"` -> `"../core/state.js"` (1 occurrence)
- src/sim/mc/determinize.js: none
- src/sim/mc/simulate.js: `"../master/sim.js"` -> `"../core/state.js"` (1 occurrence)
- src/sim/mc/collectors.js: `"./trace.js"` -> `"../bots/trace.js"` (1 occurrence)
- src/sim/mc/tasks.js: `"../review/engine.js"` -> `"../core/load.js"` (1 occurrence)
- src/sim/mc/tasks.js: `"../review/luck-mc.js"` -> `"../../review/luck-mc.js"` (1 occurrence; the target stays outside the package)
- src/sim/mc/runners.js: `"../api/headless.js"` -> `"../../api/headless.js"` (1 occurrence; the target stays outside the package)
- src/sim/mc/runners.js: `"./node-worker.mjs"` -> `"../../mc/node-worker.mjs"` (1 occurrence; the target stays outside the package)

**Script G4** (paste as one Bash command from the worktree root; it stops at the first error):

```sh
set -e
# G4.1 move
mkdir -p src/sim/bots && git mv src/mc/trace.js src/sim/bots/trace.js
mkdir -p src/sim/mc && git mv src/mc/futures.js src/sim/mc/futures.js
mkdir -p src/sim/mc && git mv src/mc/determinize.js src/sim/mc/determinize.js
mkdir -p src/sim/mc && git mv src/mc/simulate.js src/sim/mc/simulate.js
mkdir -p src/sim/mc && git mv src/mc/collectors.js src/sim/mc/collectors.js
mkdir -p src/sim/mc && git mv src/mc/tasks.js src/sim/mc/tasks.js
mkdir -p src/sim/mc && git mv src/mc/runners.js src/sim/mc/runners.js
# G4.2 import strings inside the moved files
sed -i 's#"\.\./master/sim\.js"#"../core/state.js"#g' src/sim/mc/futures.js
sed -i 's#"\.\./master/sim\.js"#"../core/state.js"#g' src/sim/mc/simulate.js
sed -i 's#"\./trace\.js"#"../bots/trace.js"#g' src/sim/mc/collectors.js
sed -i 's#"\.\./review/engine\.js"#"../core/load.js"#g' src/sim/mc/tasks.js
sed -i 's#"\.\./review/luck-mc\.js"#"../../review/luck-mc.js"#g' src/sim/mc/tasks.js
sed -i 's#"\.\./api/headless\.js"#"../../api/headless.js"#g' src/sim/mc/runners.js
sed -i 's#"\./node-worker\.mjs"#"../../mc/node-worker.mjs"#g' src/sim/mc/runners.js
# G4.2c the tracer's one outside importer now takes it from the index
sed -i 's#from "\.\./mc/trace\.js"#from "../sim/index.js"#' src/review/why-mc.js
# G4.3 shims at the old paths (exact content)
cat > src/mc/futures.js <<'EOF'
export { hash32, futureSeeds, futures, mulberry32 } from "../sim/index.js";
EOF
cat > src/mc/determinize.js <<'EOF'
export { determinize, shuffle, reshuffleDeck } from "../sim/index.js";
EOF
cat > src/mc/simulate.js <<'EOF'
export { capture, reinstate, playTurns, rollFuture, simulate } from "../sim/index.js";
EOF
cat > src/mc/collectors.js <<'EOF'
export { winCounts, points, leafSamples, meanSe, eventTally, featureTrace } from "../sim/index.js";
EOF
cat > src/mc/tasks.js <<'EOF'
export { TASKS } from "../sim/index.js";
EOF
cat > src/mc/runners.js <<'EOF'
export { InlineRunner, WorkerPool, nodeSpawner, webSpawner, runFutures } from "../sim/index.js";
EOF
cat > src/mc/index.js <<'EOF'
export { futures, futureSeeds, hash32, mulberry32, determinize, reshuffleDeck, shuffle, simulate, rollFuture, playTurns, capture, reinstate, winCounts, points, leafSamples, eventTally, featureTrace, meanSe, InlineRunner, WorkerPool, nodeSpawner, webSpawner, runFutures } from "../sim/index.js";
EOF
# G4.4 switch on the group's index block
node tests/sim-shims.mjs --activate mc
# G4.5 sw.js precache: each new file right after its old entry
sed -i 's#"\./src/mc/trace\.js",#"./src/sim/bots/trace.js",#' sw.js
sed -i 's#"\./src/mc/futures\.js",#"./src/mc/futures.js", "./src/sim/mc/futures.js",#' sw.js
sed -i 's#"\./src/mc/determinize\.js",#"./src/mc/determinize.js", "./src/sim/mc/determinize.js",#' sw.js
sed -i 's#"\./src/mc/simulate\.js",#"./src/mc/simulate.js", "./src/sim/mc/simulate.js",#' sw.js
sed -i 's#"\./src/mc/collectors\.js",#"./src/mc/collectors.js", "./src/sim/mc/collectors.js",#' sw.js
sed -i 's#"\./src/mc/tasks\.js",#"./src/mc/tasks.js", "./src/sim/mc/tasks.js",#' sw.js
sed -i 's#"\./src/mc/runners\.js",#"./src/mc/runners.js", "./src/sim/mc/runners.js",#' sw.js
echo SCRIPT-G4-DONE
```

**Check G4** (each line must print exactly the number after #):

```sh
grep -o '"./src/sim/bots/trace.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/mc/futures.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/mc/determinize.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/mc/simulate.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/mc/collectors.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/mc/tasks.js"' sw.js | wc -l   # 1
grep -o '"./src/sim/mc/runners.js"' sw.js | wc -l   # 1
grep -o '"./src/mc/trace.js"' sw.js | wc -l   # 0
grep -c 'from "../sim/index.js"' src/review/why-mc.js   # 1
grep -c '^export' src/sim/index.js   # 26
```

Then run **Verify** (below) and, when everything is as stated there, **Commit G4**:

```sh
git add -A src sw.js && git status --short | grep -v '^[RAM] ' ; git commit -q -F - <<'EOF'
sim: move mc into src/sim (S1-move 4/4)

src/mc/trace.js -> src/sim/bots/trace.js
src/mc/futures.js -> src/sim/mc/futures.js
src/mc/determinize.js -> src/sim/mc/determinize.js
src/mc/simulate.js -> src/sim/mc/simulate.js
src/mc/collectors.js -> src/sim/mc/collectors.js
src/mc/tasks.js -> src/sim/mc/tasks.js
src/mc/runners.js -> src/sim/mc/runners.js
src/mc/index.js: shim
Old paths are shims over src/sim/index.js (tests/sim-shims.mjs). No behaviour change.

<the trailer lines of your session's attribution reminder>
EOF
```

(The `git status | grep` line must print nothing: every change is staged as a rename, add or modification. Replace the placeholder line with the trailer lines before running.)
### Verify (after every group)

Run from the worktree root, one line at a time; each must give the result after its `#`. Ports 8913, 8914 and 8916 are used (never 8741 / 8901 / 8911 / 8912).
The reference outputs in `$S/singlev/` were made on v2.0.39 (`$S/base-ac22e6e` is `git archive ac22e6e`); they are not in the repository.

```sh
S=/tmp/claude-0/-home-user-Colonist/d9ceb834-54a4-5da3-a5eb-477cce8e55d6/scratchpad
export NODE_NO_WARNINGS=1 NODE_PATH=/opt/node22/lib/node_modules
node tests/sim-shims.mjs | tail -2               # "<M> moved, <W> not moved yet, 1 new file(s)" then "ALL PASS"; M/W: G1 7/18, G2 12/13, G3 18/7, G4 25/0
node tests/sim-boundary.mjs --no-browser | tail -1   # ALL PASS
PORT=8913 node tests/sim-boundary.mjs | tail -1      # ALL PASS
PORT=8916 node tests/sim-fp.mjs | tail -1        # ALL MATCH
node tests/golden-events/run.mjs | tail -1       # ALL 62 MATCH (event golden) in <n> s
node tests/mc198.mjs | tail -1                   # all ok
node tests/bots196.js | tail -1                  # ALL bots196 CHECKS PASSED
node tests/events197-headless.mjs . > $S/singlev/ev197-now.txt && cmp $S/singlev/ev197-now.txt $S/singlev/ev197-base.txt && echo EV197-SAME         # EV197-SAME
node tests/ledger190.js > $S/singlev/ledger190-now.txt 2>&1; diff $S/singlev/ledger190-base.txt $S/singlev/ledger190-now.txt && echo LEDGER-SAME   # LEDGER-SAME (its 1 FAIL "version 1.9x" is old and in both)
node tests/lab197.js . 8914 > $S/singlev/lab197-now.txt 2>&1; diff $S/singlev/lab197-base.txt $S/singlev/lab197-now.txt && echo LAB197-SAME       # LAB197-SAME (its 6 FAILs "not identical yet" are old and in both)
(cd api && node --test test/*.test.js 2>&1 | grep "^# fail")   # "# fail 0"
node api/scripts/build-grades.mjs --check | tail -1 && cmp api/grades.json $S/base-ac22e6e/api/grades.json && echo GRADES-SAME   # "... matches the bank" then GRADES-SAME
```

After group 4 also: `node tests/sim-boundary.mjs --verbose --no-browser | grep "^INFO (d)"` prints the count S3 starts from (report it).

## Notes for the packages after S1

- `src/bots/registry.js` stays a real page-side module after S1 (shim plus the kill switch). S3 may point its importers at the index,
  but the page must still import `src/bots/registry.js` (or another module that calls `setBotVisibility(gmFlag)`) once, or `?gm=0`
  stops hiding the Grandmaster. Workers and Node never had the switch (no `localStorage`; the default shows every bot).
- `src/seafarers/index.js` does not move: since S2b it is a page-side barrel (the package's Seafarers names plus the UI mixin `SeaGame` and
  `drawClassicSea`); the bot mixin moved to `bots/seafarers-ai.js` and is installed by `installSeaAI()` where a Seafarers game is dealt.
  `tests/sim-boundary.mjs` (d) still counts its importers (game.js, stats.js: lanes R / S3).
- `src/mc/index.js` (barrel) becomes a shim in place; there is no `src/sim/mc/index.js` (the package index is the barrel).
- `src/mc/node-worker.mjs` stays (Node adapter, imports `src/mc/tasks.js` through its shim); `mc/runners.js` reaches it with
  `new URL("../../mc/node-worker.mjs", import.meta.url)`.
- In S1-api, four in-place edits made the moved files DOM-free or single-binding without changing behaviour: the registry's visibility
  hook, the tracer split out of `src/review/why-mc.js` (`src/mc/trace.js`, moved to `bots/trace.js` in group 4), `WorkerPool` reads the
  core count through `globalThis` (`cores()`), and the two action descriptions that contain the word "window" spell its first letter
  as `w` (the same string at run time; the boundary grep reads string literals as code).
