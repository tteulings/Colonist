# v1.99 post-game glossary: one definition per number

Every number on a post-game screen is a fact of ONE store (`src/post-facts.js`, built with the model in `src/post-model.js`, one store per review and seat).
A fact is `{ id, seat, unit, value, label, source }`. The screens never calculate a displayed number: they ask the store for a fact id and the formatter writes it by its unit.
Every rendered number carries `data-fact="<id>:<seat>"`; `tests/facts199-ui.js` fails on any visible number that is not a fact (explicit allow-list inside the test).

If a definition here conflicts with an older rule in `analysis-v199.md` or `decisions-v199.md`, this file wins and the conflict is listed at the bottom.

## Units and how they are written

| unit | what | EN example | NL example | rule |
|---|---|---|---|---|
| `wc` | a win chance | `38%` | `38%` | whole percent, never signed |
| `wcDelta` | a change of win chance (a cost, a swing, luck) | `+7%` / `−8%` / `±0%` | same, decimal comma if needed | always signed, real minus sign (U+2212); a pill shows ▲ (green) for plus and ▼ (tinted red) for minus, for every player; `±0` is neutral. With the word: `+7% win chance` / `+7% winkans` |
| `lead` | how far a best move was ahead of the next option, in win-chance points | `+17% lead` | `+17% voorsprong` | written with the % sign and the word lead / voorsprong, never as a plain win chance (it is a gap between two options, not a chance) |
| `pts` | game points | `3 points` / `3` | `3 punten` / `3` | whole numbers; "points" always means game points (visible points before the end; hidden point cards only in the final score) |
| `count` | a count | `12 dots`, `3 turns` | `12 stippen` | whole numbers; ordinal form `1st` / `1e` for ranks |
| `cards` | a card difference against expectation | `+2 cards`, `1 card` | `+2 kaarten`, `1 kaart` | signed, singular for 1; spelled out as `Cards from dice: −6 cards against expected` / `Kaarten uit dobbelstenen: −6 kaarten t.o.v. verwachting` |
| `acc` | Accuracy 0 to 100 | `90` | `90` | no unit sign; the word is `Accuracy` / `Precisie`, no other accuracy word |
| `turn` | a turn number | `Turn 12` | `Beurt 12` | label only (allow-listed in the audit) |
| `margin` | the ± of one move | `±1.5%` | `±1,5%` | win-chance points; one decimal |
| `rate` | win chance lost per scored move | `0.2%` | `0,2%` | one decimal |

Numbers are written in the language's style (Dutch decimal comma). A fact id renders with the same digits and sign on every screen.

## Concepts

| id (store) | NL label | EN label | unit | sign | definition | source |
|---|---|---|---|---|---|---|
| `winkans` (`pick*.win`, `end`, `mv.<i>.B`, `tl.from/to`) | Winkans | Win chance | wc | none | The review's estimate of the chance to win, in percent, after a given move (`B`) or at the end of your last move. The best alternative's value is `A`. | review results `win`; `score.js decide` |
| `fair` | Eerlijk deel | Fair share | wc | none | The seat's start win chance before anything happened: 100 / number of players (25% at 4). | `decide` `base` |
| `startCost` | Startkosten | Start picks | wcDelta | ≤ 0 | The RAW win-chance difference between your start picks and the best spot checked for each pick (A − B), summed over both picks. Never corrected for noise, never scaled by the cap. Shown negative. | `analysis-facts bySeat.raw.start`, `post-facts costOf` |
| `moveCost` | Zetkosten | Moves | wcDelta | ≤ 0 | The cost of ALL your scored moves after the start, against best play (the sum of every move's gap). Together they cannot cost more than the best win chance you held (the cap); the note "Together your moves cannot cost more than …" shows when that bound applies. | `costOf` |
| `movesTotal` | Zetten totaal | Moves in total | wcDelta | ≤ 0 | `startCost + moveCost`. The one number that the headline, the connecting line, the tiles, the Moves tab, the player page and the Numbers sheet call the cost of your own play. | `costOf` |
| `errCost`, `otherCost` | Echte fouten, Overige zetten | Real errors, Other moves | wcDelta | ≤ 0 | The two parts of `moveCost`: clear errors after the start, every other scored move. `errCost + otherCost = moveCost`. | `costOf` |
| `phase.<k>` | Opening / Middenspel / Eindspel | Opening / Midgame / End | wcDelta | ≤ 0 | The real errors of one phase (dynamic thirds); the three add up to `errCost`. | `post-facts` |
| `luck` | Geluk | Luck | wcDelta | either | Dice + steals + drawn cards + seat order, per seat, as win chance. Each seat is its OWN estimate: unbalanced, no zero-sum claim anywhere. Seat order is zero-sum on its own (`lkSeat`). | `luckSplit` |
| `others` | Wat de anderen deden | What the others did | wcDelta | either | The remainder of the waterfall (one row; its sub-line is only a PART of it: `of which {y}'s rolls (turns 2 and 14): +21%`): `end − fair − startCost − moveCost − luck` (their moves and luck plus what the estimates cannot tell apart). Muted, hatched, never used as a cause in the headline. | `waterfall` |
| `lead.<i>` | Voorsprong | Lead | lead | + | How far a best move was ahead of the next option, in win-chance points (`+17% voorsprong`). A decision's own quantity, not the chance of winning. | `nextBestGain` |
| class "Real error" (`errors`) | Echte fout | Real error | count | – | A mistake, a blunder or a missed chance: a gap of at least twice the move's own margin (about 6% when none is stored). Start picks follow their own limits (could be better from 5%, mistake from 10%, blunder from 18%). A close call is never an error. | `isClearError` |
| class "Weaker" (`fam.could`) | Zwakker | Weaker | count | – | Every other weaker move that is not a real error (w42: was "Could be better"). | `clsOf` |
| class "Good" (`fam.good`) | Goed | Good | count | – | w42: strong moves and close calls in one (`fam.strong + fam.close`): the best move or about as good as the best within its own margin. | `tallyKinds` |
| quality row (`q.great` .. `q.blunder`, per seat) | Geweldig · Goed · Zwakker · Fout · Blunder | Great · Good · Weaker · Mistake · Blunder | count | – | w42 (choice B): Great = the best move with the next option 8+ points behind, cost nothing. Good = the old Best, Good and Close rows in one: the best move or about as good as the best (a close call, or a move whose cost lies within its noise); a star (Good ★, `starOf`) only when it was CLEARLY the best: every other option at least 2 points AND 2 of its standard errors behind. Weaker: every other weaker move that is not a clear error (a mistake in set-up or outside the analysis too). Mistake = a REAL error ("Echte fout") of class could / mistake / missed (a missed chance counts as a mistake). Blunder = a real error of class blunder. Mistake + Blunder = the real errors. No decision of "no real choice". | `qualityOf`, `starOf` (coach-rules) |
| scored decisions by quality (`q.n`, per seat) | Beoordeelde zetten | Moves scored | count | – | The five rows added up = `scored` = `fam.strong + fam.close + fam.could + fam.err + fam.out + fam.start`. | `tallyQuality` |
| `margin` (`mv.<i>.margin`) | Marge (±) | Margin (±) | margin | ± | The move's own uncertainty. A gap under twice the margin is not an error. | `seOf` |
| `decisions`, `oneOption`, `scored` | Beslissingen: totaal, één zinnige optie, beoordeeld | Decisions: total, one sensible option, scored | count | – | `decisions` = every choice the recorder saw; `oneOption` = those with one sensible option (not scored); `scored` = the rest. `decisions = oneOption + scored`; `scored = errors + startN + otherN`. | `realErrors`, `post-facts` |
| `pts`, `src.<kind>`, `tempo.<phase>` | Punten | Points | pts | – | Game points: final per seat, per source (settlements, cities, …), gained per phase. "Visible points" at a turn exclude hidden point cards (replayed from the log). | `stats`, `tempo` |
| Accuracy (`acc`) | Precisie | Accuracy | acc | – | How often a seat was near the best move; 0 to 100. Shown for ALL seats. Not a win chance and not summed over games. | `summarize` |
| `pick<n>.dots`, `…bestDots` | Stippen | Dots | count | – | How often a start spot's numbers roll, summed (more dots = more income). Explained once on each start card. | `spotOf` |
| `mom.<step>.d/.move/.dice/.rest` | Beurt-uitslag (zet / worp / rest) | Key moment (move / dice / rest) | wcDelta | either | One step's swing of the seat's win chance, split in what the seat's own move did, what the roll did and the rest. `move + dice + rest = d`. | `swings` |
| `hl.rolls` | Worpen van X | X's rolls | wcDelta | either | The dice parts of the key moments rolled by ONE other player, on the side of the result (8% or more together). Shown in the headline and on the Others row. | `headPlan` |
| Precisie (the word) | Precisie | Accuracy | – | – | The only accuracy words. | – |
| `lim.*`, `target`, `ph.<k>.from/to` | Grenzen | Limits | count / wc / turn | – | Constants the texts quote (error rule 6%, start limits, phase ranges, win target, number of turns), so even a rule's number is a fact. | `post-facts` |

## Daily puzzle (v2.0.16, not a post-game screen, same words)

The Daily puzzle (`Dagpuzzel`, `src/puzzle-ui.js`) is one position from a bot game, scored ahead of time by the review's Standard engine (`tools/puzzles/`). It uses the words above:
the grade is the review class of the pick (`Best move ★` / `Beste zet ★` (w42: only when clearly the best, 2+ points ahead), `Good` / `Goed`, `Weaker` / `Zwakker`, `Mistake` / `Fout`, `Blunder`; limits of `score.js`, set-up with its own limits),
the cost is a `wcDelta` (`−7% win chance against the best move` / `−7% winkans tegenover de beste zet`), the best pick shows its `lead` (`+12% lead over the next option` / `+12% voorsprong op de volgende optie`)
and every option's win chance is a `wc` (whole percent). The whole-game daily run of v1.99.5 is now the `Daily challenge` / `Dagspel`.

## Start trainer (v2.0.21, practice only)

The `Start trainer` / `Starttrainer` (Daily puzzle tab, `src/puzzle-ui.js` openTrainer) serves set-up puzzles from `src/puzzles/setup-bank.json` back to back
(`tools/puzzles/gen-setup.mjs` + `build-setup.mjs`: Island, Balanced island / `Evenwichtig eiland`, Lake / `Meer`, Isthmus / `Landengte`, Random shape / `Willekeurige vorm`; 3-4 players).
Same grades and set-up limits as the Daily puzzle. `First spot` / `Eerste plek`, `Second spot` / `Tweede plek`, `start spot` / `startplek`, `dots` / `stippen`.
`This session: 3 of 5 best` / `Deze sessie: 3 van 5 beste` is the session score; the per-spot stats live on the device (`colonist.starttrainer.v1`).
It never counts for the streak or the leaderboard. The practice filter: `All / Start / Build / Trade / Cards / Robber` = `Alles / Start / Bouwen / Ruilen / Kaarten / Rover`.

## Leaderboard (Daily puzzle, v2.0.17)

Texts live in `src/leaderboard-text.js` ([en, nl]); the screens are data-i18n-skip like the Daily puzzle. Off while `LB_API` (`src/leaderboard-config.js`) is empty.

| EN | NL | definition |
|---|---|---|
| Leaderboard | Ranglijst | the online list of the Daily puzzle (not the bots' `Bot leaderboard`) |
| Today / This week / This month | Vandaag / Deze week / Deze maand | the board's period, Amsterdam days; a week starts on Monday, a month on the 1st |
| points (`pts` / `pt`) | punten (`pt`) | per day from the grade of the FIRST answer of the day's puzzle: Best 3, Good 2, Could be better 1, Mistake / Blunder 0; summed over the period. Speed never counts. Not game points |
| place | plaats | 1 + the number of listed players with more points; equal points share a place (1, 1, 3) |
| days | dagen | days with an answer in the period |
| nickname | bijnaam | 2-16 letters, digits, spaces, `_` or `-`, unique ignoring case; the only thing shown about a player |
| you (own row) | jij | your row is lit; without a nickname it reads `You (no nickname)` / `Jij (geen bijnaam)` and is not in the list itself |
| Leaderboard not reachable | Ranglijst niet bereikbaar | the API failed or the phone is offline; the puzzle works as always and the answer is sent later |
| Remove me from the leaderboard | Haal mij van de ranglijst | deletes the nickname and every answer of this phone on the server |

## Past games (Review tab, v2.0.24)

A row unfolds to the final points and two buttons. There is no game sheet in between any more: the standings (with bot levels, points, Accuracy, Luck) are the Result card of the review's Overview.

| EN | NL | definition |
|---|---|---|
| Open | Open | goes straight to the post-game review of that game (it starts or queues there when the game was not checked yet); a game that cannot be reviewed (pass & play without a person, no recording, no background review in this browser) opens on its end screen |
| More for this game (⋯) | Meer voor dit spel | the button that opens the menu below (aria-label; the button shows ⋯) |
| Game actions | Spelacties | the menu (aria-label) |
| Replay | Terugkijken | the game again, move by move |
| Stats | Cijfers | the end screen of that game (Result card, charts) |
| Keep with a star / Unstar | Bewaar met een ster / Ster weg | a starred game is kept when old games are cleared; the row shows a small star |
| Export file + size | Exporteer bestand + grootte | the game as a JSON file (`colonist-DATE-ID.json`), size in B / KB |
| Delete → Delete for good? | Verwijder → Definitief verwijderen? | the first tap asks (3 seconds), the second removes the game |

## The waterfall (Overview) and the headline

`fair + startCost + moveCost + luck + others = end`, exactly, in whole percent. Own steps (start picks, moves, luck) are tinted ▲▼ pills; `others` is hatched and muted.
Sub-lines (one checkable fact each): start picks (`pick 1 29% instead of 38%`), moves (`biggest miss: turn 13, … ( −4% )`), luck (`biggest roll: Groen rolled 6 in turn 14 (+12%)`), others (`Groen's rolls in turns 2 and 14: +21%` when the headline names them).

The headline leads with the biggest OWN-controlled part (start picks, the biggest single miss, or the best move when it is worth 8% or more), names luck only when it is large (own luck 8% or more, or one other player's rolls 8% or more on the side of the result) and then with the roller's name, all in win chance. Every number in it is the same fact id as a row of the waterfall or a key moment.

## The why-verdict (v2.0.25, Overview verdict card and the top of the AI tab)

One short headline about WHY the game went this way, plus ONE line of facts (`na de start 9% winkans (eerlijk deel 25%) · geluk −14% · je zetten −3%`). Rule and thresholds: `src/review/verdict.js` (TH); tests: `tests/verdict2026.js`.

| id (store) | NL label | EN label | unit | definition |
|---|---|---|---|---|
| `vd.after` | Winkans na de start | Win chance after the start | wc | The MEASURED win chance right after the set-up: board, seat and both start picks together (the first value of the round line). |
| `vd.peak` | Hoogste winkans | Highest win chance | wc | The highest win chance held after the set-up (end of each round). |

Start part = `vd.after − fair − lkSeat` (the seat order is already in `luck`, so it is not counted twice). Moves = `moveCost` (only the moves after the start; not judged with fewer than 5 scored moves). Luck = the Luck tab's `luck`. F = `fair`.

| bucket | NL | EN | when (first match) |
|---|---|---|---|
| lost · hopeless | Kansloos vanaf het begin | No chance from the start | (after ≤ F/2 and peak ≤ F) or (after and peak ≤ 0.6 F), and F − after ≥ the moves' cost |
| lost · badluck | Pech gehad / Dikke pech | Bad luck / Really bad luck | luck ≤ −10% and the biggest cost (≥ moves, ≥ start); blunt at ≤ −20% and ≥ twice the moves |
| lost · moves | Je zetten kostten het meest | Your moves cost the most | moves ≤ −10% and the biggest cost, and no concrete theme names them (v2.0.26: a concrete theme takes this headline) |
| lost · close | Nipt: beslist aan het eind | Close game, decided at the end | your points ≥ target − 2 |
| lost · outplayed | Afgetroefd: de winnaar speelde sterk | Outplayed: the winner played well | the winner's Precisie ≥ yours + 5 |
| lost · start | Een lastige start | A hard start | start ≤ −F/3 |
| lost · even | Geen één duidelijke oorzaak | No single clear cause | otherwise |
| won · lucky | Geluk hielp mee / Dikke mazzel | Luck helped / Lucky win | luck ≥ +10% and ≥ the start part; blunt at ≥ +20% and ≥ twice the moves |
| won · despite | Gewonnen ondanks pech / ondanks een zwakke start | Won despite bad luck / a weak start | luck ≤ −10% or start ≤ −F/3 (the bigger) |
| won · strong | Gewonnen vanuit een sterke start | Won from a strong start | start ≥ F |
| won · close | Nipt: beslist aan het eind | Close game, decided at the end | the runner-up has ≥ target − 1 points |
| won · play / loose | Gewonnen door je spel / Gewonnen, al kostten je zetten veel | Won by your play / Won, though your moves cost a lot | moves > −15% / otherwise |

### v2.0.26 themes

Several themes can be true at once. The headline is the bucket above, except that a CONCRETE theme replaces "Your moves cost the most" (a move theme first) and "No single clear cause" (at score ≥ 6). Up to 3 other themes that fired are short lines under it (`.px-vdt`): the outcome themes above (badluck, start, close, outplayed, lucky, despite..., strong) and the concrete ones below. Rules, thresholds (`TH`) and the full catalogue: `src/review/verdict.js`; the measurements: `src/review/verdict-data.js`. A theme's numbers are facts `vd.<theme>.*`, put only when it fired.

| theme | NL | EN | fires when | facts |
|---|---|---|---|---|
| city / settle / card / spend / road | Je miste steden / dorpen · Ontwikkelingskaarten bleven liggen · Te vroeg je beurt beëindigd · Wegen op de verkeerde plek | You missed cities / settlements · Development cards left unused · Ended turns too early · Roads in the wrong place | the review's weaker moves (kinds could / err) whose better move was a city / settlement / card / a trade or build instead of ending / another road: ≥ 2 moves (or one ≥ 8%) costing ≥ 5% together (scaled like `moveCost`) | `vd.<t>.n`, `vd.<t>.cost` |
| boxed | Ingebouwd: geen ruimte meer | Built in: no room to grow | ≥ 5 turns and ≥ 30% of the game without a free settlement spot within 2 roads, a settlement still in stock | `vd.boxed.n`, `.T`, `.r` |
| ceiling | Nooit genoeg punten binnen bereik | Never enough points in reach | lost; on every turn of the end phase buildings + free spots within 3 roads (as cities where pieces allow) + awards and point cards held < target | `vd.ceiling.max`, `.target` |
| stuck | Vast: wachten op <grondstof> | Stuck waiting for <resource> | ≥ 6 turns and ≥ 50% of the game ending with 4+ cards and no new point, ≥ 2 more than any other player | `vd.stuck.n`, `.h` |
| discard | Veel kaarten afgelegd | Many cards discarded | ≥ 10 cards discarded on sevens, ≥ 3 more than any other player | `vd.discard.n` |
| robbed | Veel bestolen en geblokkeerd | Stolen and blocked a lot | ≥ 10 cards stolen or blocked on your tiles, ≥ 4 more than any other player | `vd.robbed.n`, `.next` |
| scarce | Bijna geen <grondstof> | Hardly any <resource> | ≤ 2 cards of a resource in ≥ 12 turns, another player ≥ 8, and it is what your stuck turns waited for | `vd.scarce.n`, `.T`, `.other` |
| turn (composed) | Beurt <t> kostte het meest | Turn <t> cost the most | one weaker move cost ≥ 8% and ≥ 40% of the moves; the line names what was played and what was better | `vd.turn.t`, `.cost` |
| cold (composed) | Je <6 en 8> vielen bijna nooit | Your <6 and 8> hardly rolled | a number your buildings stood on at the end of the opening, ≥ 5 rolls expected, came ≤ 40% of that, and your luck ≤ −5% | `vd.cold.num1`, `.num2`, `.obs`, `.exp` |

The catalogue is a set of examples: the COMPOSED themes are built for the game from its own numbers (the turn, the moves, the dice numbers), deterministically. The same themes (title with its numbers, role headline / also, composed or not) go to the AI recap and chat as `whyThemes` (post-model `vdThemesFor`); the Function's prompt (azure/recap-fn THEMES) may add at most one theme of its own, citing given facts only. The UI never waits for the model.

## Conflicts with earlier rules (flagged, not invented)

1. `analysis-v199.md` "Ledger": "Set-up is the seat plus your two start spots". Since round 6 the seat order is part of Luck ("ONE luck number"), so Start picks are the picks only. This file follows round 6 (and the Variant C README).
2. `analysis-v199.md` "Pillars … Start picks −6%" and the earlier "measured −11%, counted −9%": the start cost was scaled together with the other moves when the cap applied. Now the start is raw and only the moves after it are capped. The pillar numbers can therefore differ from v1.99 round 8 in the 8 of 37 calibration games where the cap binds (e.g. `s101`: the start now shows its raw −29%).
3. `analysis-v199.md` "Moves cost = what every miss lost". The Moves tab used to call `start + moves` "Moves cost" while the ledger tile called `moves` "Moves". Now: `startCost`, `moveCost`, `movesTotal`, three names, one meaning each.
4. `analysis-v199.md` headline example "the others fell away (+111%) and luck helped (+51%), despite 68% lost to your moves" is superseded by the PO-approved headline (own part first, luck only when large and with the roller's name); `others` is never a cause in a headline of a win.
5. `analysis-v199.md` Moves tab "Best moves: with the next-best gain" used "+14%": round 1 made it `+14 lead` (no %); round 2 (check 7.0) writes `+14% lead`, because it is a win-chance gap and a unit-less number next to % elsewhere read as a different quantity.
6. `decisions-v199.md` "Luck is shown as win chance … with a Cards switch": kept. Steals, discards and the 7 stay in win chance in Cards mode; a turn group is in cards when one of its events has a card figure, else in win chance (before, one group could sum cards and win chance).
7. The review engine's own explanation sentences ("Reaches Grain 4, Grain 10 (this road, 8 dice dots)", `src/review/why.js`) contain tile numbers and dot counts that are not yet facts: marked `data-explain` and allow-listed by the audit. Open item.
8. Round 2 (check 7.0): the minus sign is U+2212 everywhere; a move row's class word is neutral when the shown cost is negative (never a green word next to a red number); "Small differences" lists the close calls and is hidden when there are none; on a bot's page the human player is "the human player" (never "you"); move labels and the engine's why sentences are written in the app language by `src/post-text.js` (ports, Longest road, Largest army and robber items are dropped, a fragment the grammar does not know fails `tests/text199.js`).
