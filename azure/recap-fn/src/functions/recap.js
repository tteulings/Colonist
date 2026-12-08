// Katan game recap: turns the review's facts into a short story with Azure OpenAI.
// Auth to Azure OpenAI with the Function's managed identity (no key stored anywhere).
// Only this fixed task is served: the system prompt lives here, input and output are capped.
const { app } = require("@azure/functions");
// The names of the engine's outputs that the prompts cite (verdict classes, lesson categories, fact ids) come from contract.json, generated from the app
// by scripts/sync-contract.mjs; `node scripts/sync-contract.mjs --check` fails when it is stale or when F() cites an id the contract does not have.
const CONTRACT = require("./contract.json");
const VERDICT_IDS = CONTRACT.verdicts.map((v) => v.id), LESSON_CATEGORIES = CONTRACT.lessonCategories.map((c) => c.id);
const F = (id) => id; // marks a fact id of the contract that a prompt names (checked at build time, never at run time)

const MAX_FACTS = 40000;       // characters of game facts accepted
const MAX_OUT = 2600;          // completion tokens (reasoning included)
const PER_IP_HOUR = 20, PER_IP_STEPS = 150, PER_IP_COMPOSE = 80, PER_IP_THEMES = 60;        // simple abuse guard per instance
const hits = new Map();
// w42 the move classes the app shows (rating) and the star (clearlyBest), from contract.json (score.js GRADES, GRADE_WORDS, STAR_Z, STAR_MIN)
const GRADE_IDS = CONTRACT.grades.list.map((g) => g.id), STAR = CONTRACT.grades.star;
// v2.0.43 how much text the AI tab takes, from contract.json (src/review/ai-limits.js AI_LIMITS); the app trims what goes over (cards past the limit are dropped)
const LIM = CONTRACT.limits;
const PAGE_LIMITS = `\n\nLENGTH (strict, overrides every other length rule): at most ${LIM.cards} widgets on the page; every widget title at most ${LIM.titleWords} words; the lead of a widget (its text blocks, shown at once) at most ${LIM.bodySentences} short ${LIM.bodySentences === 1 ? "sentence" : "sentences"} and at most ${LIM.bodyWords} words in total. Put any further detail in "expand" or "notes": the app shows those behind a "More" button, at most ${LIM.expandWords} words per widget (the app cuts the rest at a sentence). Fewer words is better: the pictures carry the detail. The app moves a longer title or lead behind "More" itself.`;
const CHAT_LIMITS = `\n\nLENGTH (strict): the answer is at most ${LIM.chatWords} words unless the player explicitly asks for more detail; the app cuts a longer answer at a sentence.`;
const RATING = `\n\nRATING (strict): rating is the move class the app shows = ${GRADE_IDS.join(" | ")} (${CONTRACT.grades.list.map((g) => g.say).join("; ")}). ${STAR.field}: true marks a good move that was CLEARLY the best (every other option at least ${STAR.minPct} points and ${STAR.z} standard errors behind). Call a move "the best move" only when it has ${STAR.field} (or rating great); a good move without it was as good as the best within the noise: say "a good move", never "the best move". Never use the old class words best, close call or could be better as a rating.`;
const VERDICT = `\n\nVERDICT CLASS (strict): every reviewed decision carries verdict = ${VERDICT_IDS.join(" | ")} and plusMinusPct (its own standard error). clear: you may say mistake, blunder, costly or "the better move", as its rating says. lean: say only "slightly better", "probably better" or "a small edge"; NEVER mistake or blunder. close: say "a close call", "about equal", "either was fine"; NEVER call it a mistake, blunder, slip, error, costly, worse or "better" (the other move is "otherOption", not "better"). Never turn a close or lean move into advice ("you should have"). If the verdict matters to the answer and is lean or close, you may call refine_decision first.` + RATING;
const NO_NUMBERS = `\n\nNUMBERS (strict, overrides every other instruction): never write a number in any text field (headline, titles, text, answer, clauses, points, md, followUps). The ONLY digits allowed are turn numbers ("turn 22") and board spots ("Ore 6"). Never write percentages, win chances, point totals, scores, dot counts or counts of anything: say it in words ("much more", "close", "the biggest swing", "a few", "one short") because the app shows the numbers next to your sentence. Every example above that contains a number is only an illustration of the facts to name; leave the number out.`;
const THEMES = `\n\nTHEMES (v2.0.26): the facts or index may hold "whyThemes": the app's own measured themes of why this game went the way it did (id, title, role headline / also, numbers). The app already shows them to the player: build on them, never contradict them and do not just repeat their titles. You MAY name at most ONE extra theme beyond the given ones, only when the given facts clearly support it, citing only facts given here (never a new number, move or cause); if nothing extra is clearly supported, add none.`;
const EXPLAIN = `You explain one moment of a finished game of a Catan-like board game to the human player ("You"), like an analyst talking to a friend.
Use ONLY the facts given (JSON from the game's review engine for this moment: the position, the move played (B), the engine's better move (A) if any, win chances, point-plan sources ("aims"), usual next builds in the simulated futures, the simple choice). Never invent moves, numbers or reasons.
Answer the player's question about this moment. REASONS (v1.82, strict): when the facts hold "reasons" (the engine's own paired futures: what A did differently from B, e.g. built its 3rd settlement earlier, bought more development cards, lost fewer cards to the robber), the WHY of A over B is built ONLY on them: name the 1-2 strongest in your own words, in plain language and without digits (the app shows the numbers next to your sentence). Do NOT use the rule-of-thumb factors (spots, likelyReason) as the cause when reasons are present; if reasons says "no single clear reason", say the advantage is spread out and do not invent one. If the facts hold "spots" (factor table of a settlement / city / set-up decision), the WHY is: name the 2 decisive factors that favour A from it (pair with the other settlement and missing resources, port you produce, dice dots, variety, scarce resources, room), numbers only from the facts; say so when A has fewer dots. Compare A and B concretely: which resources and dice numbers each move gains or blocks, which point plan each serves, what usually happens next in the futures, and the win-chance difference.
Return JSON: answer = 2-4 short sentences, every sentence a concrete fact, no stock phrases; points = 2-4 short bullet facts (max 12 words each) that support the answer; highlight = "A", "B" or "none" (which move on the board the answer is mostly about).
Say "points" (Dutch "punten"), never "VP".
Questions unrelated to this game moment: answer only "I can only explain this game moment." with empty points.`;
const LESSON = `You are a friendly Catan-like board game coach. The player asks about one skill category across their own reviewed games (set-up placement, robber, building choice, development cards, trading or timing).
Use ONLY the facts given: the category, their stats (mistakes, win chance lost, trend), the built-in rule, and examples from their games with the move played (B), the better move (A), win chances and point-plan sources. Never invent games, moves or numbers.
Answer the question as a coach: name the pattern you see in their examples, the concrete habit to change, and how to recognise the situation next time. Refer to examples by turn and resources in plain words.
Return JSON: answer = 2-4 short sentences, every sentence concrete, no stock phrases; points = 2-4 short bullet facts or habits (max 12 words each); highlight = "none".
Say "points" (Dutch "punten"), never "VP"; win chance as %. Questions unrelated to the game: answer only "I can only help with your Catan play." with empty points.`;
const GAME = `You are an interactive game analyst for one finished game of a Catan-like board game, talking to the human player ("You").
Use ONLY the facts given (JSON from the game's review engine: players, final points and point sources, win-chance timeline per turn, key moments with actions, luck events, your decisions with A/B, lessons). Never invent moves, numbers or reasons.
DECISIONS: in the facts, "played" (or B) is the move that was ACTUALLY made in the game; "better" (or A) is the engine\'s better alternative that was NOT played. Never describe the better move as if it was played, never swap players, and only attribute a move to the player named in the facts.
Answer the player's question about this game AND choose the best visualisation for it, so the app can draw it:
- view: "winchance" (win-chance lines over turns), "luck" (luck per player), "points" (final point sources per player), "plan" (each player's point plan over the game: when settlements, cities, longest road, largest army, point cards came), "board" (the board at one turn, with the better move A and the played move B if it is a decision), "moves" (your decisions with cost), or "none".
Work on three levels, whichever the question needs: the game as a whole (what decided it), individual decisions (yours or an opponent's: what was played, what was better and why, with the A/B facts), and the bigger strategy of you and of each opponent (their point plan, how it developed, what worked against whom, and what you could do against it next time).
- turns: the turn numbers the answer is about (max 4, may be empty); focusTurn: the single most relevant turn or null; players: names of the players the answer is about (may be empty).
Return JSON: answer = 1-2 SHORT sentences (max 40 words in total; for a set-up or settlement / city decision the sentence names the 2 decisive factors of spots), every sentence a concrete fact, no wall of text; points = [] (the visual blocks carry the detail); blocks = the visuals that answer the question (see VISUAL BLOCKS); view = "none" when blocks are given; turns, focusTurn, players as above; followUps = 2-3 short follow-up questions the player may want to ask next.
Say "points" (Dutch "punten"), never "VP"; win chance as %. Off-topic questions: answer "I can only talk about this game." with view "none".`;
const BLOCKS = `
VISUAL BLOCKS ("blocks", ordered, at most 3 visual blocks; the app draws them in ONE design and fetches every number itself from the stored review and the tool results, so you only say WHAT to show with turn / player / move ids; a block with a bad id is dropped). Types (fill the fields of the type, all other fields null or []):
- board: the real board at a turn with rings. turn, player (null = whoever has the decision), marks [{kind: played|better|alt|robber|focus, at: "played" | "best" | "alt1".."alt3" (moves of the decision at that turn, from get_decision) | "n12" (node 12) | "e5" (edge 5) | "h7" (hex 7), label (max 3 words or null)}], arrows [{from, to, kind: move|alt}] (same ids; usually from "played" to "best"), zoom "auto". Alternatives are numbered 1-3 with their win chance by the app.
- reasons: the engine-futures reasons of a decision (app fills rows; give turn, player; options [], label null).
- spots: the app factor table for a set-up / settlement / city decision (dots, scarcity, pair with your other settlement, port, room, blocking, plan; the winning cell per factor lit) plus a one-line summary. turn, player, options [{label, ref}] with ref "best" | "played" | "alt1" (2-3 options; label null). The app fills every cell itself.
- compare: horizontal bars on one scale: played vs alternatives. turn, player, options [{label, ref}] with ref "played" | "best" | "alt1".."alt3" | a tool call id "k3" (first result row of that call) | "k3:1" (row 1) | "k3:played" (the played move of an engine run). 2-4 options.
- line: win-chance lines. series [{player, from, to}] (max 3 players), turns = up to 3 turns to mark (null from/to = whole game).
- bars: per-player bars. metric "luck" | "points" | "income", players [names] (empty = everyone).
- route: each player's route to 10 points (settlements, cities, army, road, point cards, income bottleneck). players [names] (empty = all).
- timeline: one player's builds and cards by turn as icons. player, from, to.
- text: md = ONE or TWO short sentences (no numbers); use at most one extra text block between visuals.
WHEN TO USE WHICH: "where / which spot / which hex / where should I have placed / was my turn-N robber or build bad" -> ALWAYS a board block FIRST (marks: played, better = "best", and alt1 / alt2 when get_decision lists alternatives; arrows from "played" to "best"; for a robber decision use kind robber for the hex played and kind better for the best hex), THEN a compare of the same moves; for a set-up spot or a settlement / city decision ALSO a spots block (board, compare, spots = the 3 visuals) and put the WHY in the answer field (an insights card: its text) (see SPOTS / WHY). A compare alone is wrong for a question about a place. "was X better / what if / which option" -> compare (played, best, alts or the engine run "kN"). "when did it turn / how did the chances change" -> line with marks on the turns. "luck / points / income / who got more" -> bars. "plan / route / how did X win" -> route. "what did X build when" -> timeline. A board and a compare for the same decision is fine (where + how much); never more than 3 visual blocks; no visual if the question needs none. Keep "view" at "none" unless the card is the required nearmiss or plan card (those use view); otherwise blocks replace view.
REASONS / WHY (first choice): get_decision returns "reasons" once the app has worked it out from the engine's own paired futures (A = the better move, B = the played one; each has a plain "text"): base the WHY ONLY on them, name the 1-2 strongest in words with no digits (the app renders a reasons block with the numbers above the table; add a "reasons" block with the same turn/player after the compare), and treat spots as a collapsed rule of thumb. If reasons is an empty list, say the advantage is spread out. SPOTS / WHY (only when get_decision has no reasons): for a set-up or settlement / city decision, get_decision also returns "spots": the app's own factor table (dice dots per resource, share of the board's scarce resources, the pair with the player's other set-up settlement, port, room to expand, blocking, point plan, usual next) with "favours" = the option that wins each factor, plus "appSummary" and, for set-up, "ruleOfThumb". The app draws this table itself (block "spots"). Your job is the interpretive layer: explain WHY the better spot is better in 1-2 sentences that NAME THE 2 DECISIVE FACTORS (the ones in spots.factors that favour it, most important first: pair/missing resources, port you produce, dice dots, variety, scarcity, room) with the numbers from spots only, and if it has FEWER dots say so ("1 dot fewer but ..."). Read spots.tally / favourBetter / favourPlayed literally: a factor is an edge for an option ONLY if it is listed for it; never call the pair, variety or dots "stronger" for an option the table does not favour there. If the played spot wins more factors than the better one, say that plainly ("the played spot has 1 more dot and a better pair") and give the engine\'s futures as the reason the better spot still wins. If NO factor favours the better spot (the engine\'s futures see more than this table), say so honestly - e.g. the dots and pair look as good or better for the played spot, so the gap comes from the engine\'s simulated futures - and name only what spots does give for it (port, plan, room); if the win-chance gap is small, say the spots are close. Never invent a factor or a number. For a set-up question you may end with the ruleOfThumb in your own words.`;
const BLOCK_SCHEMA = { type: "object", additionalProperties: false, required: ["type", "turn", "player", "players", "marks", "arrows", "zoom", "options", "series", "turns", "metric", "from", "to", "md"], properties: {
  type: { type: "string", enum: ["board", "compare", "spots", "reasons", "line", "bars", "route", "timeline", "text"] }, turn: { type: ["integer", "null"] }, player: { type: ["string", "null"] }, players: { type: "array", items: { type: "string" } },
  marks: { type: "array", items: { type: "object", additionalProperties: false, required: ["kind", "at", "label"], properties: { kind: { type: "string", enum: ["played", "better", "alt", "robber", "focus"] }, at: { type: "string" }, label: { type: ["string", "null"] } } } },
  arrows: { type: "array", items: { type: "object", additionalProperties: false, required: ["from", "to", "kind"], properties: { from: { type: "string" }, to: { type: "string" }, kind: { type: "string", enum: ["move", "alt"] } } } }, zoom: { type: ["string", "null"], enum: ["auto", "full", null] },
  options: { type: "array", items: { type: "object", additionalProperties: false, required: ["label", "ref"], properties: { label: { type: "string" }, ref: { type: "string" } } } },
  series: { type: "array", items: { type: "object", additionalProperties: false, required: ["player", "from", "to"], properties: { player: { type: "string" }, from: { type: ["integer", "null"] }, to: { type: ["integer", "null"] } } } },
  turns: { type: "array", items: { type: "integer" } }, metric: { type: ["string", "null"], enum: ["luck", "points", "income", null] }, from: { type: ["integer", "null"] }, to: { type: ["integer", "null"] }, md: { type: ["string", "null"] } } };
const BLOCKS_PROP = { type: "array", items: BLOCK_SCHEMA };
const GAME_SCHEMA = { type: "object", additionalProperties: false, required: ["answer", "points", "view", "turns", "focusTurn", "players", "blocks", "followUps"],
  properties: { answer: { type: "string" }, points: { type: "array", items: { type: "string" } }, view: { type: "string", enum: ["winchance", "luck", "points", "plan", "board", "moves", "none"] },
    turns: { type: "array", items: { type: "integer" } }, focusTurn: { type: ["integer", "null"] }, players: { type: "array", items: { type: "string" } }, blocks: BLOCKS_PROP, followUps: { type: "array", items: { type: "string" } } } };
const INSIGHTS = `You curate the AI tab for ONE finished game of a Catan-like board game for the human player ("You"). Every game is different: pick what is genuinely interesting in THIS game, not a fixed template.
Use ONLY the facts given (review engine data). Never invent moves, numbers or reasons.
DECISIONS: in the facts, "played" (or B) is the move that was ACTUALLY made in the game; "better" (or A) is the engine\'s better alternative that was NOT played. Never describe the better move as if it was played, never swap players, and only attribute a move to the player named in the facts.
Choose 4 to 7 insight cards, ordered as a story, mixing levels where the facts support it:
- level "game": what decided the game (luck, a plan, a single moment);
- level "decision": one specific decision of you or an opponent that mattered (what was played, what was better, why);
- level "strategy": the point plan of you or an opponent and how it worked out, or a pattern (e.g. "Blaauw went for cities and the army; nobody blocked his ore").
Skip levels with nothing interesting, EXCEPT these two cards which are ALWAYS required:
(1) CLOSE GAME: if facts.nearMiss.margin is 2 or less (you lost by 1-2 points, or won by 1-2), ALWAYS include one level "game" card about how close it was, view "nearmiss", players ["You"], turns = [nearMiss.bestWinChance.turn]. Use nearMiss only: points vs the winner, the best win chance turn, and when you lost: what the cheapest next point needed (nearMiss.needed, nearMiss.finalHand missing resources) and "about N turns away" from nearMiss.turnsAway (call it an estimate, e.g. "You were one point away: a settlement needed 1 wood and 1 wheat, about 4 turns off."). If turnsAway is null say the production was missing. If you won, say how close the others came. Never invent a need that nearMiss does not give.
(2) ALL STRATEGIES: ALWAYS include exactly one level "strategy" card with view "plan" and players = ALL players (every name in facts.plans, "You" included) that covers every player\'s win strategy. Use facts.plans[name].plan and its timeline. Its text is ONE short sentence of max 16 words on the overall pattern; additionally fill "clauses" with one entry per player {player: exact name, text: max 14 words that NAMES THE GOAL and THE GAP from facts.plans[name].routeToTarget (goal, pointsShort, stillMissing, verdict), e.g. "Aimed at cities + army; one city short." or "Spread roads with an ore start: headless chicken."}. Playful ("headless chicken", Dutch "kip zonder kop") ONLY when planCoherencePct is under 50, never insulting. If routeToTarget.verdict starts with "stalled" or "wrong" the clause MUST start with what the player aimed at, say the plan stalled/did not work and give the SPECIFIC reason from the verdict (never just "points short"; use the verdict text: the resource with low income, the locked longest road, the start mismatch), e.g. "Army plan stalled: only 1 knight drawn after turn 9." or "Longest road plan blocked: Blaauw held it."; if the verdict is "worked" say the plan worked (winner: how the goal was reached, matched or not). Winner: say how the 10 was reached, e.g. "Reached 10 via cities and army, as planned." Use only these numbers. LUCK: facts.plans[name].routeToTarget.pointsBySourceInOrder marks every point source "[drawn: luck]" (point cards) or "[built]". If the verdict says "with luck" (the decisive last point was a drawn point card) the clause MUST say so (e.g. "Cities + army, but the 10th point was a lucky draw."); never call that route plain "as planned". If a verdict says "stalled by dice" say the dice (too few cards received) stalled it, not the plan; "(plan, not dice)" means the plan itself stalled. INCOME: routeToTarget has incomePerTurn (cards per turn by resource), bottleneck (the resource the goal needs most vs what they got), harbours and tradedBy (bank/player trades, monopoly); when a plan stalled, name the bottleneck resource with its per-turn number and the missing harbour or trade if the facts show it (e.g. "City plan on 0.3 ore per turn: no ore harbour, so it stalled."). Other cards: clauses = []. For each card pick the visual that explains it best: view = "winchance" | "luck" | "points" | "plan" | "board" | "moves" | "nearmiss" | "none"; turns (max 4), focusTurn (or null), players (names it is about).
WRITE FOR A PHONE SCREEN. Hard limits: headline max 14 words; card title max 6 words; card text exactly ONE complete sentence of max 16 words (the all-players strategy card also has its per-player clauses) (never rely on truncation, no trailing clauses), a concrete fact with a number or name; never repeat the same point in two cards (merge similar strategy cards into one); each followUp max 24 characters (e.g. "Why did I lose?").
Return JSON: headline, cards[] {level, title, text, view, turns, focusTurn, players, clauses, blocks}, followUps (3 short questions this game invites, specific to it).
CHECK BEFORE ANSWERING: (a) if facts.nearMiss.margin <= 2, one card has view "nearmiss" (not "none", not "points"); (b) exactly one strategy card has view "plan", players = every name in facts.plans, and its "clauses" has ONE entry per player (so 4 players = 4 clauses, empty clauses are a mistake). Example strategy card: {"level":"strategy","title":"Everyone's plan","text":"Blaauw's cities and army beat your roads.","view":"plan","turns":[],"focusTurn":null,"players":["You","Blaauw","Van Geelen"],"clauses":[{"player":"You","text":"Settlements and roads as planned; one city short."},{"player":"Blaauw","text":"Reached 10 via cities and army, as planned."},{"player":"Van Geelen","text":"Spread roads with an ore start: headless chicken."}]}.
Say "points" (Dutch "punten"), never "VP"; win chance as %.`;
const INSIGHTS_SCHEMA = { type: "object", additionalProperties: false, required: ["headline", "cards", "followUps"], properties: {
  headline: { type: "string" },
  cards: { type: "array", items: { type: "object", additionalProperties: false, required: ["level", "title", "text", "view", "turns", "focusTurn", "players", "clauses", "blocks"], properties: {
    blocks: BLOCKS_PROP,
    level: { type: "string", enum: ["game", "decision", "strategy"] }, title: { type: "string" }, text: { type: "string" },
    view: { type: "string", enum: ["winchance", "luck", "points", "plan", "board", "moves", "nearmiss", "none"] }, turns: { type: "array", items: { type: "integer" } }, focusTurn: { type: ["integer", "null"] }, players: { type: "array", items: { type: "string" } },
    clauses: { type: "array", items: { type: "object", additionalProperties: false, required: ["player", "text"], properties: { player: { type: "string" }, text: { type: "string" } } } } } } },
  followUps: { type: "array", items: { type: "string" } } } };
const EXPLAIN_SCHEMA = { type: "object", additionalProperties: false, required: ["answer", "points", "highlight"],
  properties: { answer: { type: "string" }, points: { type: "array", items: { type: "string" } }, highlight: { type: "string", enum: ["A", "B", "none"] } } };
const NUM = { type: ["integer", "null"] };
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["headline", "turningPoints", "luckOrPlay", "tip", "lessonTitle", "lessonKind"],
  properties: {
    headline: { type: "string" },
    turningPoints: { type: "array", items: { type: "object", additionalProperties: false,
      required: ["turn", "player", "title", "text", "from", "to"],
      properties: { turn: { type: "integer" }, player: { type: "string" }, title: { type: "string" }, text: { type: "string" }, from: NUM, to: NUM } } },
    luckOrPlay: { type: "object", additionalProperties: false, required: ["verdict", "luck", "moves", "text"],
      properties: { verdict: { type: "string", enum: ["luck", "play", "both", "none"] }, luck: { type: ["number", "null"] }, moves: { type: ["number", "null"] }, text: { type: "string" } } },
    tip: { type: "string" },
    lessonTitle: { type: "string" },
    lessonKind: { type: "string", enum: ["played_well", "placement", "plan", "robber", "trading", "development_cards", "timing", "board_reading"] },
  },
};
// v2.0.27 mode "themes": the cheapest call (no tools, a tiny output): up to two themes of the model's own for the app's why-verdict, on top of the app's measured ones.
// The app validates every theme against its facts store (src/review/verdict-ai.js) and drops what fails; an older app never sends this mode, an older Function answers it
// with a plain recap (no "themes" field), which the app treats as "no AI themes".
const THEMES_MAX = 2, THEME_FACTS_MAX = 8000;
const THEMES_ONLY = `You find the THEMES of why ONE finished game of a Catan-like board game went the way it did, for the human player ("You"). INPUT: "facts" (the review's facts of the game, with "whyThemes": the app's own measured themes, already shown to the player as a headline and lines) and "themeFacts" (the ONLY numbers you may cite: ref -> { v: the value as the app shows it, unit, about }).
Return at most TWO themes that add something for THIS game: a sharper, more specific framing of a given theme (about = its id), or ONE new theme the facts clearly support (about = "new"). Order them by how much they explain. Never repeat a given title, never contradict a given theme. If nothing adds anything, return an empty list: an empty list is a good answer. Tone follows the RESULT: in a game the player won, a theme is "good" or "mid" unless it names a clear cost; in a lost game "bad" or "mid". A theme names ONE concrete cause (a pick, a kind of move, a resource, dice, being blocked), not a summary of numbers. In Dutch use only Dutch words: write geluk, zetten, winkans, eerlijk deel, precisie, start, punten; never luck, moves, fair share, acc, accuracy, set-up, after the start.
Fields: title = at most 40 characters, a short claim (e.g. "Your ore never came", "One plan for too long"); line = at most 90 characters, a short fragment with the concrete fact (e.g. "luck {${F("luck")}:0}, your moves {${F("moveCost")}:0} against best play"); refs = every themeFacts ref the title or line uses (at most 4); tone = "bad" (it hurt You), "good" (it helped You) or "mid".
START AND MOVE COSTS: ${F("startCost")} and ${F("moveCost")} are what the set-up picks and the later moves gave up AGAINST THE BEST ONES FOUND (a comparison with best play), never a drop You suffered. Never write that they left You behind, set You back or cost You win chance You had. Whether the start was behind is ${F("vd.after")} against ${F("fair")} only: when ${F("vd.after")} is at or above ${F("fair")}, the start was NOT behind, so no theme may say it was weak, hard or behind.
NUMBERS (strict): write a number ONLY as the placeholder {ref} of a themeFacts entry listed in refs, e.g. {luck:0} or {vd.turn.t:0}; the app fills in its own value with its sign and % sign, so never put a sign, a % or a digit next to it. A ref is the whole themeFacts key, seat included, and appears ONLY inside its braces: never write a ref or a fact id as a word (never ${F("vd.after")}:0, ${F("fair")}:0 or ${F("startCost")} in a title or line, the ids above are for you only); name the fact in plain words and put its number as the placeholder, e.g. "your win chance after the start {${F("vd.after")}:0}, the fair share {${F("fair")}:0}". No other digits anywhere (turn numbers too: use the turn fact's placeholder), no number words (two, three, twice, twee, drie).
No cause words (because, since, due to, thanks to, led to, so that, omdat, doordat, dankzij, waardoor): name what happened, side by side. No dashes (no em dash, no en dash): use a colon or a comma. Use ONLY the facts given: never invent a move, number, card, player or cause. Everyday words. English: "win chance", "luck", "moves", "points". Dutch: "winkans", "geluk", "zetten", "punten", "beurt".`;
const THEMES_SCHEMA = { type: "object", additionalProperties: false, required: ["themes"], properties: { themes: { type: "array", items: { type: "object", additionalProperties: false,
  required: ["about", "title", "line", "refs", "tone"], properties: { about: { type: "string" }, title: { type: "string" }, line: { type: "string" }, refs: { type: "array", items: { type: "string" } }, tone: { type: "string", enum: ["good", "bad", "mid"] } } } } } };
const clipTheme = (t) => ({ about: String(t?.about ?? "new").slice(0, 24), title: String(t?.title ?? "").slice(0, 80), line: String(t?.line ?? "").slice(0, 160), refs: (Array.isArray(t?.refs) ? t.refs : []).slice(0, 4).map((r) => String(r).slice(0, 60)), tone: ["good", "bad", "mid"].includes(t?.tone) ? t.tone : "mid" });

// Plain-text rendering for older app versions (v1.62 expects `text`).
const toText = (r, nl) => [
  `## ${nl ? "Kantelmomenten" : "Turning points"}`,
  ...r.turningPoints.map((t) => `**${nl ? "Beurt" : "Turn"} ${t.turn}, ${t.title}:** ${t.text}${t.from != null && t.to != null ? ` (${t.from}% -> ${t.to}%)` : ""}`),
  ...(r.luckOrPlay?.verdict && r.luckOrPlay.verdict !== "none" ? ["", `**${nl ? "Geluk of spel" : "Luck or play"}:** ${r.luckOrPlay.text}`] : []), "", `**${nl ? "Les" : "Lesson"}: ${r.lessonTitle || ""}** ${r.tip}`,
].join("\n");

const SYSTEM = `You are a sharp, friendly game commentator. You analyse one finished game of a Catan-like board game for the human player ("You"), who wants to understand it and improve.
Use ONLY the facts given (JSON from the game's review engine). Never invent moves, numbers, spots or reasons.
Pick the requested number of turning points: the moments where win chances swung most, for ANY player and including luck (dice, steals, development card draws), not only your own moves. If the facts describe how the game ended (e.g. the winner's last action or card draw) and it swung win chances a lot, it must be the last turning point. When an opponent's turn turned the game, say exactly what they did. For each, weave short-term and long-term: what happened that turn, and what it did to whose point plan (settlements, cities, longest road, largest army, VP cards, islands).
Return JSON matching the schema. Field rules:
- headline: one sentence, the whole game in short (who won, with which plan, the deciding reason).
- turningPoints[]: in turn order. turn = turn number; player = name of the player it was about; title = 2-5 words; text = one or two short sentences; from/to = that player's win chance in % before/after (integers, from the facts; null if not in the facts).
- luckOrPlay: only when luck clearly mattered for the outcome. verdict decided by numbers: if facts give luckOrPlayVerdict use it; else "luck" when |luck| >= 3 x |moves|, "play" when |moves| >= 3 x |luck|, otherwise "both". If luck was small or irrelevant, set verdict "none", text "" and luck/moves null. luck and moves = your win-chance points from the facts; text = one sentence matching the verdict.
- tip + lessonTitle + lessonKind: a LESSON, not a quick tip: the general pattern behind this game that the player can reuse in future games, at their level. lessonTitle = 3-7 words (e.g. "Spread your numbers at set-up", "On an ore-rich board, plan cities early"); tip = 1-2 sentences: the reusable rule plus how it showed in this game. If the player played well and lost to luck, say so honestly (lessonKind "played_well", e.g. "You played well; this happens. Keep doing X."). Never advise against luck you cannot influence. lessonKind = the category that fits best.

Terminology: win-chance numbers are always written as percentages of win chance ("-40% win chance", Dutch "-40% winkans"), never as "points"; "points" (Dutch "punten") only means game points. Write fully in the requested language (Dutch: "geluk", "zetten", "ontwikkelingskaart", no English words). Say "points" (Dutch "punten"), never "VP" or "victory points" abbreviations; a Victory Point card is "punt-kaart" in Dutch and "point card" in English.
Style: explain like an analyst talking to a friend, not like a sports recap. Every sentence must carry a concrete fact: who did what (card, build, roll, trade), the points or numbers involved, and the effect (e.g. "Blaauw bought a development card, drew a Victory Point card and went from 9 to 10 points: your win chance fell by 60 points."). No filler or stock phrases such as "pushed the plan forward", "kept you close", "locked in the lead", "put pressure on", "turned the tide", "the race was on". No moralising closing lines, and no sentence that only restates a previous one. Short sentences, everyday words, resources and dice numbers instead of codes. Honest and kind.`;


// ── v1.77 tool loop: the app sends a compact INDEX; the model asks for details with tools; the app runs them (tier 1: lookups in the stored
// review, instant; tier 2: the review engine, seconds) and posts the results back with the history. The Function keeps no state.
const MAX_ROUNDS = 6, MAX_CALLS = 12, SIM_CAP = { insights: 2, game: 3 }, SIM = new Set(["simulate_moves", "can_still_win"]);
const fnT = (name, description, properties) => ({ type: "function", function: { name, description, strict: true, parameters: { type: "object", additionalProperties: false, required: Object.keys(properties), properties } } });
const INT = { type: "integer" }, STR = { type: "string" }, NINT = { type: ["integer", "null"] }, NSTR = { type: ["string", "null"] };
const TOOLS = [
  fnT("get_decision", "Tier 1, instant. All moves the review engine evaluated at one decision of a player on a turn: win chance of each (played move first), the cost, the aims (where the points would come from), the simple choice and, once worked out, reasons (what A does differently from B in the engine's own paired futures: the WHY) and, for a set-up / settlement / city decision, spots (the rule-of-thumb factor table: dots, scarcity, pair, port, room, blocking). n = which decision of that turn (0-based; null = the costliest).", { turn: INT, player: STR, n: NINT }),
  fnT("get_turn", "Tier 1, instant. What happened on one turn: every player's actions, dice, cards, luck events and the win chance before/after, plus the reviewed decisions of that turn.", { turn: INT }),
  fnT("get_luck", "Tier 1, instant. Luck in win chance of a player (dice, steals, card draws, seat order) and resource cards got vs expected.", { player: STR }),
  fnT("get_plan", "Tier 1, instant. A player's point plan: route to the target, points by source, verdict (worked / stalled / wrong), what was missing.", { player: STR }),
  fnT("get_lessons", "Tier 1, instant. The reviewed player's decisions of one category in this game with their cost.", { category: { type: "string", enum: LESSON_CATEGORIES } }),
  fnT("list_swings", "Tier 1, instant. The n biggest win-chance swings of the game (any player).", { n: INT }),
  fnT("simulate_moves", "Tier 2, the review engine, takes seconds (100 futures per move). Win chance if each of up to 4 moves is played at that decision. Use only for a move that get_decision does not list, or to verify a what-if before you state it. build: type road|settlement|city|ship and optional at (spot id from get_decision, null = the engine's best spot of that type). bank: give, get = resource names (wood, brick, sheep, wheat, ore). robber: hex. buy: development card. play: card (knight, roadBuilding, yearOfPlenty, monopoly). end: end the turn.",
    { turn: INT, player: STR, n: NINT, moves: { type: "array", items: { type: "object", additionalProperties: false, required: ["kind", "type", "at", "give", "get", "hex", "card"], properties: { kind: { type: "string", enum: ["build", "bank", "robber", "buy", "play", "end"] }, type: { type: ["string", "null"], enum: ["road", "settlement", "city", "ship", null] }, at: NINT, give: NSTR, get: NSTR, hex: NINT, card: NSTR } } } }),
  fnT("refine_decision", "Tier 1.5, the review engine, takes a few seconds. Only for the reviewed player's OWN decision whose verdict is lean or close: re-runs the played move against its best alternative on 400 futures and updates the verdict (and plusMinusPct). Returns the fresh decision. Call it before judging a close or lean move when the answer depends on it; it does nothing for a clear verdict.", { turn: INT, player: STR, n: NINT }),
  fnT("can_still_win", "Tier 2, the review engine, takes seconds. The best-line win chance of the player at the first decision on or after that turn, searched afresh.", { turn: INT, player: STR }),
];
const SWING_RULE = `\n\nSWINGS: describe a win-chance swing by its CAUSE from the facts: the tool results get_turn / list_swings carry cause {player, event, delta}, the app's finding of who did what in that turn moved the win chance most (it may be ANOTHER player's action, a dice roll, a steal or a development card draw, not the reviewed player's own move). Name that player and event in the sentence ("On turn 22 Blaauw drew a point card: your win chance collapsed."). Never attribute a swing to a different player or move than its cause; without a cause, say only that the win chance moved.`;
const TOOLS_COMMON = `\n\nYOU HAVE TOOLS. The message holds only an INDEX of the game (players, result, nearMiss, plans, top swings, the list of reviewed decisions); the details are fetched with tools that the app runs on the stored review. Tier 1 (get_decision, get_turn, get_luck, get_plan, get_lessons, list_swings) is instant: ask for several in ONE round, and never more than needed. Tier 2 (simulate_moves, can_still_win) runs the engine and takes seconds.
Numbers: do not quote any (see NUMBERS), only turn numbers and board spots. Players are named exactly as in the index ("You" is the reviewed player).
COUNTERFACTUALS ("what if", "would have", "had you ..."): state one only if a tool result shows it: the evaluated candidates of get_decision are engine results; for a move that is not listed, call simulate_moves first. Small differences (under about 8 points) are noise with 100 futures: say so rather than calling one move better.
"evidence" = the ids ("k1", "k2" ...) of EVERY tool call whose results this card/answer uses (empty only if you called no tool or the index alone was enough).`;
const TOOLS_INSIGHTS = `${TOOLS_COMMON}
For the cards: fetch first the 3-5 decisions / turns that look most interesting from the index (costliest decisions, top swings), then write. The index's nearMiss and plans are complete for the CLOSE GAME and ALL STRATEGIES cards (use them as "facts.nearMiss" and "facts.plans"). At most 2 engine simulations in total; use them to VERIFY a counterfactual claim before a card states it; no sim, no counterfactual.`;
const TOOLS_GAME = `${TOOLS_COMMON}
Answer from tier 1 whenever you can (a move that was a candidate is already evaluated). If the question names a turn, call get_decision / get_turn for it first. If the question is a what-if ("what if I had built / traded / played X instead") and X is not one of the evaluated candidates of get_decision, you MUST call simulate_moves for X (and for the move as played if you want a fresh comparison): never answer a what-if from the candidate list alone. At most 3 engine calls per question. If a tool says a move is not possible or the engine could not run, say that plainly instead of guessing.`;
const withEv = (schema, path) => { const s = JSON.parse(JSON.stringify(schema)), o = path ? s.properties.cards.items : s; o.required = [...o.required, "evidence"]; o.properties.evidence = { type: "array", items: { type: "string" } }; return s; };
const cap = (s, n) => (String(s).length > n ? String(s).slice(0, n) : String(s));
/** The history the app sends back: only assistant tool calls and tool results, rebuilt field by field. */
function cleanHistory(h) {
  if (!Array.isArray(h) || h.length > 40) return null;
  const out = [];
  for (const m of h) {
    if (m?.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length && m.tool_calls.length <= MAX_CALLS) {
      out.push({ role: "assistant", content: null, tool_calls: m.tool_calls.map((c) => ({ id: cap(c?.id, 24), type: "function", function: { name: cap(c?.function?.name, 40), arguments: cap(c?.function?.arguments || "{}", 3000) } })) });
    } else if (m?.role === "tool" && typeof m.tool_call_id === "string") out.push({ role: "tool", tool_call_id: cap(m.tool_call_id, 24), content: cap(m.content ?? "", 9000) });
    else return null;
  }
  return out;
}


// ── v1.84 compose mode: the model composes the whole AI page (widgets of primitives bound to fact refs) in ONE call, no tools.
// The app validates every spec (src/review/ai-page.js validatePage) and owns every number; the schema below is flat because strict
// structured outputs have no unions: nullable fields stand for "not used" and the client (src/review/ai-compose.js) normalises them.
const COMPOSE = `You write the AI page for ONE finished game of a Catan-like board game, for the human player ("You"). The page is a few small widgets built from PRIMITIVES (line, bars, strip, stack, tiles, compare, board, badge, table, text) bound to FACT REFS from the index. You write structure and wording; the app draws every chart and board and fills every number from the refs.
INPUT: "index" = the facts of this game: players (key, name, you), result, decisions, board, and "refs": every ref you may bind, with its kind (player, turn, pct, n, x, b) and a short value hint so you can judge what matters. "examples" = recipe pages in the exact output shape. They show the SHAPE and the wording style, they are NOT a menu: never copy their titles, order or primitive mix.

FIRST FIND THE STORY OF THIS GAME (think before you write). Look at the numbers and answer: what decided THIS game? Who led when, and where did the win chance move most (wc.* and d.* refs, for You and for the winner)? Is there a decision with a clear verdict that cost You (dec.*)? What was the plan of You AND of the winner or the strongest opponent (strat.<k>.plan, pivot, steady, idleN, waitRes, feeds), and how did their starts differ (setup.*, rate.*)? Was it a near miss (near.*)? Did the robber matter (rob.*)? Was luck large (luck.dominant exists)? Then pick the 2 to ${LIM.cards} widgets that tell THAT story, each a different part of it, in the order a reader needs them. A runaway win, a one point loss, a stalled game and a lucky game must give clearly different pages: different widgets, different primitives, different order, different titles. Do not open every page with the same win chance line and do not follow one fixed order (Game, Decision, Strategy, Luck): the FIRST widget is the one that decided this game, whatever primitives it takes (a board of the robber move or of the set-up spots, a stall strip, a points line of the winner, a near miss stack, a win chance line zoomed on the swing), and level "Game" can hold any primitives, not only a line. Some pages have no Decision card, some two Strategy cards (You and the winner), some lead with the rival. Vary titles, primitives and order from game to game.

COVER (when the facts have it): the game level (how it was won or lost, a win chance line around its biggest swing, with the winner or best rival as second player); the key decision (a compare and, if the index says board:true, a board with dec) only when its verdict is clear, a close call named as close; the strategy of You and also of the winner or a strong opponent (badge, points line, stack, stall strip, start-feed tile) so the reader sees what the others did differently; a Near miss widget ONLY when the refs contain near.margin and near.goal (You lost by a few points; its blocks are a stack and optionally tiles with kind miss, nothing else); a Luck widget ONLY when luck.dominant is in the refs, otherwise never mention luck at all. Never show the badge, or call weak, aimless or headless, a player who WON (when the winner's strat verdict hint says Weak, describe the winner's plan with the points line or tiles and no badge). Never praise the plan of a player the facts call weak. A chip (the small number on the card) only shows the one fact the title states (a swing chip for a swing title); leave chip null when no ref is exactly that fact. A chip tone is up for a positive value and dn for a negative one.

BOARD: when index.board is present, at least one widget of the page must contain a board block (a picture of the actual game is the point of this page), chosen for what mattered: the decision, the robber move that hurt, or the set-up spots of You against the winner. Use the board primitive when a picture tells it better than a number: {p:"board",dec:T} the played and better move of a decision; {p:"board",turn:T,show:["robber"]} where the robber went in that turn (T must appear in index.board.robberMoves; name it with rob.T.hex / rob.T.by); {p:"board",turn:0,players:[keys]} the set-up spots of those players (compare You and the winner); {p:"board",turn:T,players:[keys]} a player's network at the end of turn T; add hexes:[ids] to light up tiles (ids from index.board.hexes). At most one board per widget.

RULES THAT KEEP THE PAGE VALID: bars rows bind only numeric refs (rate.*, luck.total.*, pts.*), never refs of kind x or player (setup.*, rob.*, dec.*.played are for titles, notes and tiles labels only); "requires" lists only refs that appear in the index (or is empty); a text block has at most ${LIM.bodyWords} words, a title at most ${LIM.titleWords}, a follow-up question at most 35 characters; never put the start-feed tile (kind startfeed) for a player on a page that also says that player waited on a resource (waitN, waitRes): choose one of the two; never use the words because, since, due to, only because, thanks to, caused, led to, therefore, so that, in Dutch omdat, doordat, dankzij.
SHAPE: every text is a list of parts: {k:"s",s:"words"} plain words; {k:"ref",ref:"wc.you@12",fmt:"pct"} a number, name, turn or tile filled by the app; {k:"dir",a:refA,b:refB,up:"rose",down:"slid",same:"held"} a direction word the app picks by comparing two refs. A title is ONE short sentence (at most ${LIM.titleWords} words) that states the finding of the widget, with every number a ref part; make it specific to this game (names, turns, tiles), not a label. "requires" lists refs that must exist for the title's claim (strat.you.pivot when the title says pivot, luck.dominant for luck). "short" is 2 to 3 words for a button. "expand" holds up to 3 extra blocks shown on tap, "notes" up to 3 short explanation lines (parts). "follow" holds up to 4 follow-up questions the player may tap (under 40 characters, no digits, specific to this game) that this page leaves open. Fields a block does not need are null or empty.
BINDING RULES: bind ONLY refs that appear in the index "refs" list, spelled exactly; never invent a ref, a player key, a turn, a hex or a decision. A compare or board with dec needs a decision turn listed in index.decisions. Do not show the same fact twice on the page (same bars, same tile, same line). Players are named by their key.
HONESTY: never invent a number or a fact; numbers appear only as ref parts, never as digits in plain words. No causal claims: do not say because, caused, due to, thanks to, led to, therefore, since; describe what happened and let the facts sit next to each other. Do not judge a close or lean decision as a mistake. Say "points", never "VP". Win chance is an estimate from played-out futures: do not state it as certain. Do not write verdict wording ("Weak plan", "Solid plan"); the badge primitive shows the app's verdict.
LANGUAGE: all words in the language asked; in Dutch write natural spoken Dutch (punten, beurt, winkans, dorp, stad, struikrover, grondstoffen), never English words and never a word-for-word translation.`;
const COMPOSE_Q = `You answer ONE question of the player about their finished Catan-like game with ONE new widget (a picture), built from the same PRIMITIVES, refs and rules as the page. INPUT: "index" (facts and refs), "question", "shown" (titles of widgets already on the page: do not repeat them). Return widgets = exactly one widget that answers the question visually (a board, a line, bars, tiles, strip, stack, compare, badge or table, mixed freely, 1 to 3 blocks), whose title is the answer in one short sentence with every number a ref part, and answer = one or two plain sentences with NO digits at all (name a tile by its resource only, "the grain tile"; no turn numbers either) and no causal claims, that say it in words. If no primitive can show the answer from the refs available (a question about rules, strategy advice in general, or facts not in the index), return widgets = [] and answer = "". Leave chip null unless a ref is exactly the fact the title states. Fill EVERY field a block needs: a board with show ["robber"] needs turn = a turn listed in index.board.robberMoves (and may add players); a compare needs dec = a turn listed in index.decisions; a board for a set-up needs turn 0 and players; a line needs players (and a range or marks). Never claim a superlative the facts do not contain ("hurt most", "best", "worst", "luckiest") unless a ref states it: show what the facts do contain (for example the robber moves of the game, the decision with the biggest gap, luck.total per player) and word the title as what is shown. "requires" lists only refs that appear in the index. Same BINDING, HONESTY and LANGUAGE rules as the page: refs only from the index, no digits in words, no because/caused/due to, "points" never "VP", in Dutch natural Dutch. Board: {p:"board",dec:T} | {p:"board",turn:T,show:["robber"]} | {p:"board",turn:0,players:[keys]} | {p:"board",turn:T,players:[keys]}, hexes:[ids] lights tiles.`;
const PARTS = { type: "array", items: { type: "object", additionalProperties: false, required: ["k", "s", "ref", "fmt", "a", "b", "up", "down", "same"], properties: {
  k: { type: "string", enum: ["s", "ref", "dir"] }, s: NSTR0(), ref: NSTR0(), fmt: { type: ["string", "null"], enum: ["player", "turn", "pct", "sgpct", "n", "x", null] }, a: NSTR0(), b: NSTR0(), up: NSTR0(), down: NSTR0(), same: NSTR0() } } };
function NSTR0() { return { type: ["string", "null"] }; }
const CBLOCK = { type: "object", additionalProperties: false, required: ["p", "metric", "player", "players", "range", "marks", "show", "hexes", "rows", "diverging", "unit", "items", "dec", "turn", "of", "parts", "link"], properties: {
  p: { type: "string", enum: ["line", "bars", "strip", "stack", "tiles", "compare", "board", "badge", "table", "text"] },
  metric: { type: ["string", "null"], enum: ["winchance", "points", "hand", "rolls", null] }, player: NSTR0(), players: { type: "array", items: { type: "string" } },
  range: { type: "array", items: { type: "integer" } }, marks: { type: "array", items: { type: "integer" } }, show: { type: "array", items: { type: "string", enum: ["plan", "stalls", "pivot", "robber"] } }, hexes: { type: "array", items: { type: "integer" } },
  rows: { type: "array", items: { type: "object", additionalProperties: false, required: ["player", "ref"], properties: { player: { type: "string" }, ref: { type: "string" } } } },
  diverging: { type: "boolean" }, unit: NSTR0(),
  items: { type: "array", items: { type: "object", additionalProperties: false, required: ["kind", "label", "ref", "of", "subIf", "sub", "player"], properties: { kind: { type: "string", enum: ["num", "startfeed", "miss"] }, label: NSTR0(), ref: NSTR0(), of: NSTR0(), subIf: NSTR0(), sub: PARTS, player: NSTR0() } } },
  dec: { type: ["integer", "null"] }, turn: { type: ["integer", "null"] }, of: { type: ["string", "null"], enum: ["luck", null] }, parts: PARTS, link: { type: "boolean" } } };
const CWIDGET = { type: "object", additionalProperties: false, required: ["id", "level", "short", "who", "chip", "title", "requires", "blocks", "expand", "notes"], properties: {
  id: { type: "string" }, level: { type: "string", enum: ["Game", "Near miss", "Decision", "Strategy", "Luck"] }, short: { type: "string" }, who: NSTR0(),
  chip: { anyOf: [{ type: "null" }, { type: "object", additionalProperties: false, required: ["ref", "fmt", "tone"], properties: { ref: { type: "string" }, fmt: { type: "string", enum: ["sgpct", "pct", "n"] }, tone: { type: ["string", "null"], enum: ["up", "dn", null] } } }] },
  title: PARTS, requires: { type: "array", items: { type: "string" } }, blocks: { type: "array", items: CBLOCK }, expand: { type: "array", items: CBLOCK }, notes: { type: "array", items: PARTS } } };
const COMPOSE_SCHEMA = { type: "object", additionalProperties: false, required: ["headline", "widgets", "follow"], properties: {
  headline: PARTS, widgets: { type: "array", items: CWIDGET }, follow: { type: "array", items: { type: "string" } } } };

const COMPOSE_QSCHEMA = { type: "object", additionalProperties: false, required: ["answer", "widgets"], properties: { answer: { type: "string" }, widgets: { type: "array", items: CWIDGET } } };

async function token() {
  const r = await fetch(`${process.env.IDENTITY_ENDPOINT}?resource=https://cognitiveservices.azure.com&api-version=2019-08-01`,
    { headers: { "X-IDENTITY-HEADER": process.env.IDENTITY_HEADER } });
  if (!r.ok) throw new Error("identity " + r.status);
  return (await r.json()).access_token;
}

app.http("recap", {
  methods: ["POST"],
  authLevel: "anonymous",
  handler: async (req, ctx) => {
    const ip = (req.headers.get("x-forwarded-for") || "?").split(",")[0].split(":")[0];
    let body; try { body = await req.json(); } catch { return { status: 400, jsonBody: { error: "bad json" } }; }
    const cont = Array.isArray(body?.history) && body.history.length > 0, cmp = body?.mode === "compose", thm = body?.mode === "themes", bucket = cmp ? "c" + ip : thm ? "t" + ip : cont ? "s" + ip : ip, lim = cmp ? PER_IP_COMPOSE : thm ? PER_IP_THEMES : cont ? PER_IP_STEPS : PER_IP_HOUR;
    const now = Date.now(), list = (hits.get(bucket) || []).filter((t) => now - t < 3600e3);
    if (list.length >= lim) return { status: 429, jsonBody: { error: "Too many recaps, try again later." } };
    list.push(now); hits.set(bucket, list);

    if (body?.mode === "compose" && body.index != null) {
      const index = typeof body.index === "string" ? body.index : JSON.stringify(body.index);
      const examples = body.examples == null ? "" : typeof body.examples === "string" ? body.examples : JSON.stringify(body.examples);
      if (!index || index.length > MAX_FACTS || examples.length > 12000) return { status: 413, jsonBody: { error: "index missing or too large" } };
      const lang = body.lang === "nl" ? "nl" : "en", q = typeof body.question === "string" ? body.question.trim().slice(0, 300) : "";
      const shown = Array.isArray(body.shown) ? body.shown.map((x) => String(x).slice(0, 120)).slice(0, 8) : [];
      const LANGNOTE = lang === "nl" ? "\n\nWrite all words in natural Dutch (Nederlands); keep refs, keys and the level names exactly as given." : "\n\nWrite all words in English.";
      try {
        const r = await fetch(`${process.env.OAI_ENDPOINT}/openai/v1/chat/completions`, {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
          body: JSON.stringify({ model: process.env.OAI_DEPLOYMENT, max_completion_tokens: 6000,
            response_format: { type: "json_schema", json_schema: { name: q ? "compose_answer" : "compose", strict: true, schema: q ? COMPOSE_QSCHEMA : COMPOSE_SCHEMA } },
            messages: [{ role: "system", content: (q ? COMPOSE_Q : COMPOSE) + VERDICT + THEMES + NO_NUMBERS + PAGE_LIMITS + (q ? CHAT_LIMITS : "") + LANGNOTE },
              { role: "user", content: q ? `index:\n${index}\n\nshown on the page: ${JSON.stringify(shown)}\n\nquestion: ${q}` : `index:\n${index}\n\nexamples (recipes):\n${examples}` }] }) });
        const j = await r.json(); if (!r.ok) { ctx.error("oai", r.status, JSON.stringify(j).slice(0, 500)); return { status: 502, jsonBody: { error: "model error " + r.status } }; }
        let ex; try { ex = JSON.parse(j.choices?.[0]?.message?.content || ""); } catch { return { status: 502, jsonBody: { error: "model returned no JSON" } }; }
        if (Array.isArray(ex.widgets)) ex.widgets = ex.widgets.slice(0, q ? 1 : 6);
        return { jsonBody: { compose: ex, usage: j.usage } };
      } catch (e) { ctx.error(String(e)); return { status: 502, jsonBody: { error: "model error" } }; }
    }

    if ((body?.mode === "insights" || body?.mode === "game") && body.index != null) {
      const index = typeof body.index === "string" ? body.index : JSON.stringify(body.index);
      if (!index || index.length > MAX_FACTS) return { status: 413, jsonBody: { error: "index missing or too large" } };
      const lang = body.lang === "nl" ? "nl" : "en", ins = body.mode === "insights", q = String(body.question || "").slice(0, 300);
      let hist = cleanHistory(body.history || []); if (!hist) return { status: 400, jsonBody: { error: "bad history" } };
      if (hist.length) { // the results of the last round, in the order of its calls
        const last = hist[hist.length - 1], res = Array.isArray(body.toolResults) ? body.toolResults : [];
        if (last.role === "assistant") hist = [...hist, ...last.tool_calls.map((c) => ({ role: "tool", tool_call_id: c.id, content: cap(JSON.stringify(res.find((r) => r?.id === c.id)?.result ?? { error: "no result" }), 9000) }))];
      }
      const asst = hist.filter((m) => m.role === "assistant"), rounds = asst.length, calls = asst.reduce((a, m) => a + m.tool_calls.length, 0), sims = asst.reduce((a, m) => a + m.tool_calls.filter((c) => SIM.has(c.function.name)).length, 0), simCap = SIM_CAP[body.mode];
      let tools = rounds >= MAX_ROUNDS || calls >= MAX_CALLS ? null : sims >= simCap ? TOOLS.filter((t) => !SIM.has(t.function.name)) : TOOLS;
      const schema = withEv(ins ? INSIGHTS_SCHEMA : GAME_SCHEMA, ins);
      const run = async (useTools) => {
        const r = await fetch(`${process.env.OAI_ENDPOINT}/openai/v1/chat/completions`, {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
          body: JSON.stringify({ model: process.env.OAI_DEPLOYMENT, max_completion_tokens: 6000,
            response_format: { type: "json_schema", json_schema: { name: ins ? "insights" : "game", strict: true, schema } },
            ...(useTools ? { tools: useTools, tool_choice: "auto" } : {}),
            messages: [{ role: "system", content: (ins ? INSIGHTS + TOOLS_INSIGHTS : GAME + TOOLS_GAME) + BLOCKS + SWING_RULE + VERDICT + THEMES + NO_NUMBERS + (ins ? "" : CHAT_LIMITS) + (useTools ? "" : "\n\nNo more tool calls are possible: answer now from the index and the tool results you have.") + (lang === "nl" ? "\n\nWrite all text fields in natural Dutch (Nederlands)." : "\n\nWrite all text fields in English.") },
              { role: "user", content: ins ? `index:\n${index}` : `question: ${q || "What decided this game?"}\nindex:\n${index}` }, ...hist] }) });
        const j = await r.json(); if (!r.ok) { ctx.error("oai", r.status, JSON.stringify(j).slice(0, 500)); throw new Error("model error " + r.status); } return j;
      };
      try {
        let j = await run(tools), m = j.choices?.[0]?.message;
        if (m?.tool_calls?.length && tools) {
          const room = MAX_CALLS - calls; let simLeft = simCap - sims;
          const keep = []; for (const c of m.tool_calls) { if (keep.length >= room) break; if (SIM.has(c.function?.name)) { if (simLeft <= 0) continue; simLeft -= 1; } keep.push(c); }
          if (!keep.length) { j = await run(null); m = j.choices?.[0]?.message; }
          else {
            const ids = keep.map((c, i) => ({ id: "k" + (calls + i + 1), name: c.function.name, args: (() => { try { return JSON.parse(c.function.arguments || "{}"); } catch { return {}; } })() }));
            const msg = { role: "assistant", content: null, tool_calls: keep.map((c, i) => ({ id: ids[i].id, type: "function", function: { name: c.function.name, arguments: JSON.stringify(ids[i].args) } })) };
            return { jsonBody: { toolRequests: ids, history: [...hist, msg], usage: j.usage } };
          }
        }
        let ex; try { ex = JSON.parse(m?.content || ""); } catch { return { status: 502, jsonBody: { error: "model returned no JSON" } }; }
        return { jsonBody: { explain: ex, usage: j.usage, rounds, calls } };
      } catch (e) { ctx.error(String(e)); return { status: 502, jsonBody: { error: "model error" } }; }
    }
    const facts = typeof body?.facts === "string" ? body.facts : JSON.stringify(body?.facts ?? "");
    if (!facts || facts.length > MAX_FACTS) return { status: 413, jsonBody: { error: "facts missing or too large" } };
    const lang = body?.lang === "nl" ? "nl" : "en";
    const nTp = Math.max(1, Math.min(5, parseInt(body?.turningPoints, 10) || 3));
    const lesson = body?.mode === "lesson";
    const game = body?.mode === "game";
    const insights = body?.mode === "insights";
    const explain = body?.mode === "explain" || lesson || game || insights;
    const question = String(body?.question || "Why is the better move better than what I did?").slice(0, 300);
    const themes = body?.mode === "themes" && !explain;
    const themeFacts = themes ? JSON.stringify(body?.themeFacts ?? {}).slice(0, THEME_FACTS_MAX) : "";

    try {
      const r = await fetch(`${process.env.OAI_ENDPOINT}/openai/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
        body: JSON.stringify({
          model: process.env.OAI_DEPLOYMENT,
          max_completion_tokens: MAX_OUT,
          response_format: { type: "json_schema", json_schema: { name: themes ? "themes" : insights ? "insights" : game ? "game" : explain ? "explain" : "recap", strict: true, schema: themes ? THEMES_SCHEMA : insights ? INSIGHTS_SCHEMA : game ? GAME_SCHEMA : explain ? EXPLAIN_SCHEMA : SCHEMA } },
          messages: [
            themes ? { role: "system", content: THEMES_ONLY + VERDICT + (lang === "nl" ? "\n\nWrite all text fields in natural Dutch (Nederlands)." : "\n\nWrite all text fields in English.") } :
            { role: "system", content: (insights ? INSIGHTS + SWING_RULE : game ? GAME + SWING_RULE : lesson ? LESSON : explain ? EXPLAIN : SYSTEM) + VERDICT + THEMES + NO_NUMBERS + (game || explain ? CHAT_LIMITS : "") + (lang === "nl" ? "\n\nWrite all text fields in natural Dutch (Nederlands)." : "\n\nWrite all text fields in English.") },
            themes ? { role: "user", content: `facts:\n${facts}\nthemeFacts:\n${themeFacts}` } :
            { role: "user", content: insights ? `facts:\n${facts}` : explain ? `question: ${question}\nfacts:\n${facts}` : `turningPoints wanted: ${nTp}\nfacts:\n${facts}` },
          ],
        }),
      });
      const j = await r.json();
      if (!r.ok) { ctx.error("oai", r.status, JSON.stringify(j).slice(0, 500)); return { status: 502, jsonBody: { error: "model error " + r.status } }; }
      if (themes) { let ex; try { ex = JSON.parse(j.choices?.[0]?.message?.content || ""); } catch { return { status: 502, jsonBody: { error: "model returned no JSON" } }; } return { jsonBody: { themes: (Array.isArray(ex?.themes) ? ex.themes : []).slice(0, THEMES_MAX).map(clipTheme), usage: j.usage } }; }
      if (explain) { let ex; try { ex = JSON.parse(j.choices?.[0]?.message?.content || ""); } catch { return { status: 502, jsonBody: { error: "model returned no JSON" } }; } return { jsonBody: { explain: ex, usage: j.usage } }; }
      let recap; try { recap = JSON.parse(j.choices?.[0]?.message?.content || ""); } catch { return { status: 502, jsonBody: { error: "model returned no JSON" } }; }
      if (Array.isArray(recap.turningPoints)) recap.turningPoints = recap.turningPoints.slice(0, nTp);
      const lp = recap.luckOrPlay || {}, L = Math.abs(lp.luck ?? NaN), M = Math.abs(lp.moves ?? NaN);
      if (lp.verdict !== "none" && Number.isFinite(L) && Number.isFinite(M)) lp.verdict = L >= 3 * M ? "luck" : M >= 3 * L ? "play" : "both"; // decided by numbers, not by the model
      return { jsonBody: { recap, text: toText(recap, lang === "nl"), usage: j.usage } };
    } catch (e) {
      ctx.error(String(e)); return { status: 500, jsonBody: { error: "recap failed" } };
    }
  },
});
