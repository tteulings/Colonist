// v1.23 The numbers behind the Bots page (leaderboard, strength ladder, strength-vs-accuracy chart), in ONE place.
// Every number says what it is: value, interval, n, how it was measured, which code version, when, and a label:
//   "measured"    an experiment of exactly this set-up
//   "estimate"    worked out from other experiments, NOT a measurement (the source says how)
//   "early test"  a first run, not final
//   "unknown"     no number yet
// Classic island, 4 players (10 VP): every bot. v1.34 Rush, 5 players, 6 players and Seafarers: the Expert, the Master and the
// Super Expert+ (MODE_STATS); every other bot there is "not measured".
// To re-measure (the scoring bots' figures are from the v1.03 code; Master and the Super Experts from bot-125): replace the entry, keep the set-up text honest, change code/date.
// Review accuracy lives in review/bands.js (one source with the review screen); its SE and n are read from there.
// w74 HONEST (eerlijk gemeten, 2.0.74, dec 2026): since v2.0.73 the search bots see only public information. Master, Super Expert,
// Super Expert+ and Grandmaster were measured again against 3 Hard bots (VS_EXPERTS) and in two duels (DUELS); RATING was refitted.
// Raw runs: ~/colonist-stats-out/honest (E-*, H-*), kept per game in tests/fixtures/honest-2074.json; numbers: scripts/bot-stats-honest.mjs.
// Their figures against 3 Medium bots (BOT_STATS.win, leak: true) are older and were not measured again; they only order the pickers.
import { botBand } from "./sim/index.js";

export const SETUPS = {
  vs3int: "One bot against 3 Medium bots, Classic island, 4 players, 10 points. 2000 games (500 boards x 4 seats, paired seeds, seat rotated). 95% interval.",
  vsExpert: "One Master against 3 Hard bots, Classic island, 4 players, 10 points, same seat as the Hard bot it is compared with. 500 games (common random numbers). 95% interval.",
  vs3intMaster: "One bot against 3 Medium bots, Classic island, 4 players, 10 points. 800 games (200 boards x 4 seats, paired seeds, seat rotated). The Master searches as in the app (100 futures, at most 0.5 s). 95% interval.",
  vs3intFixed: "One bot against 3 Medium bots, Classic island, 4 players, 10 points. 400 games (100 boards x 4 seats, paired seeds, seat rotated). Searched WITHOUT a time limit, with a fixed budget (1000 futures, 14 turns deep, 18 in set-up, early stop), so the machine's speed does not change the result; in the app the search stops at 3 s. 95% interval.",
  vs3intApp: "One bot against 3 Medium bots, Classic island, 4 players, 10 points. 200 games (50 boards x 4 seats, paired seeds, seat rotated). Searched with the app's budgets counted in futures (Super Expert and Super Expert+ 545 a move, Grandmaster 1090, 14 turns deep, 18 in set-up, early stop) on the app's clock rules, so the figure is what the app plays. 95% interval.",
  h2h: "Super Expert, Super Expert+ and 2 Hard bots at one table, Classic island, 4 players, 10 points; per board 8 games (4 seat orders, the two Supers swapped). Both without a time limit. 95% interval.",
  duel: "Two search bots and 2 Hard bots at one table, Classic island, 4 players, 10 points, the app's budgets (Super Expert and Super Expert+ 545 futures a move, Grandmaster 1090): 100 deals played twice, the second time with the two bots swapped (200 games). Honest: every bot sees only public information. Code 2.0.74, December 2026. 95% interval.",
  review: "The bot's own moves scored by the deep review check (k 0.10), 300 positions, the seat plays on as Hard. Bootstrap standard error (SE).",
  vsExperts: "One bot against 3 Hard bots (the best bot without a search), Classic island, 4 players, 10 points: 200 games, seat rotated, the app's budgets (Master 100 futures a move, Super Expert and Super Expert+ 545, Grandmaster 1090). Honest: every bot sees only public information. Code 2.0.74, December 2026. A fair share is 25%; the Hard bot itself is 25 by construction. 95% interval (Wilson).",
  rating: "One number from every valid Classic table: the scoring bots against 3 Medium bots (2000 games each) and the honest search bot runs (each against 3 Hard bots, the duels Grandmaster / Super Expert+ and Super Expert / Super Expert+; code 2.0.74, December 2026). The chance to win a game is the softmax of the players' ratings (Plackett-Luce, Bradley-Terry for one winner), Elo scale (+400 = 10x the odds), Medium = 1000, ± 95% bootstrap over the games. The search bots' older tables, played while they could see hidden cards, are left out.",
  // v1.34 the other game types (scratchpad eng130/h/rate: gm.mjs runs, one jsonl line per game). Expert, Master and Super Expert+ played the
  // same boards and seats, so each is also compared with the Expert in the same seat (paired).
  modeRush: "One bot against 3 Medium bots, island, 4 players, 10 points, Rush searched as turn-by-turn play (the way the bots see Rush): 50 boards x 4 seats, seat rotated. The search gets what a phone does in a quarter of a second (about 20 futures, an estimate), the set-up its full budget. Not modelled: the clock itself. 95% interval.",
  modeFive: "One bot against 4 Medium bots, island, 5 players, 10 points: 40 boards x 5 seats, seat rotated. The search bots with the futures a move shown in the table (the app's: Master 100, Super Expert 545, Grandmaster 1090; the Super Expert+ was measured at 1000, not the app's 545), no time limit for the 1000-future run, the others with the app's clock. 95% interval.",
  modeSix: "One bot against 5 Medium bots, island, 6 players, 10 points: 34 boards x 6 seats, seat rotated. The search bots with the futures a move shown in the table (the app's: Master 100, Super Expert 545, Grandmaster 1090; the Super Expert+ was measured at 1000, not the app's 545). 95% interval.",
  modeSea: "One bot against 3 Medium bots, Seafarers (Heading for New Shores), 4 players, 14 points: 50 boards x 4 seats, seat rotated. The search bots score futures with the Seafarers model; futures a move as shown in the table (the app plays Master 100, Super Expert and Super Expert+ 182, Grandmaster 363 there; the Super Expert+ was measured at 1000, no time limit). 95% interval.",
};
const WIN = (p, ci) => ({ v: p, ci, n: 2000, setup: "vs3int", code: "v1.03", date: "2026-11-04", label: "measured" });

/** Classic, 4 players. win.v = percent, win.ci = ± 95% (measured only). */
export const BOT_STATS = {
  simple: { win: WIN(4.7, 0.9) },
  beginner: { win: WIN(11.2, 1.4) },
  intermediate: { win: WIN(25.0, 1.9) },
  shark: { win: WIN(28.8, 2.0) },
  trader: { win: WIN(29.1, 2.0) },
  builder: { win: WIN(36.7, 2.1) },
  expert: { win: WIN(41.1, 2.2) },
  // bot-125 MEASURED in the standard set-up (vs 3 Intermediates, paired seeds, seat rotated). The Super Experts searched WITHOUT a time
  // limit (fixed budget), so machine load did not change their strength; in the app they stop at 3 s. Master as in the app (0.5 s cap).
  // Expert keeps its 2000-game figure; on the same 800 boards as the Master it won 40.9% (±3.4).
  master: {
    win: { v: 55.6, ci: 3.4, n: 800, setup: "vs3intMaster", code: "v1.28 engine (bot-125)", date: "2026-11-09", label: "measured", leak: true,
      src: "On the same 800 boards and seats as the Hard bot (40.9%): +14.8 pp (±4.3). Measured before 2.0.73, when the search bots could see hidden cards (they now see only public information, like you); not measured again. The honest figure: against 3 Hard bots (VS_EXPERTS)." },
    vsExpert: { v: 8.4, ci: 5.4, n: 500, setup: "vsExpert", code: "v0.91", date: "2026-11-04", label: "measured", own: { v: 33.4, ci: 4.1 } },
  },
  super: {
    // v1.43 replaced: the figure of the app's budget (545 futures), 200 games (scratchpad eng130/runs/rate-classic-X5.jsonl)
    win: { v: 64.0, ci: 6.7, n: 200, setup: "vs3intApp", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", leak: true,
      src: "Measured at the app's 545 futures a move. Paired with the Hard bot on the same boards: +23.0 pp (±9.3). Earlier, at 1000 futures a move (no time limit): 71.0% (±4.4, 400 games). Measured before 2.0.73, when the search bots could see hidden cards (they now see only public information, like you); not measured again. The honest figure: against 3 Hard bots (VS_EXPERTS)." },
  },
  grandmaster: {
    // v1.43 measured against 3 Intermediates at the app's 1090 futures; also head to head with the Super Expert+ (eng-130 E1 v2, scratchpad eng130/h/gm-app2)
    win: { v: 70.0, ci: 6.4, n: 200, setup: "vs3intApp", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", leak: true,
      src: "Measured at the app's 1090 futures a move. Paired with the Hard bot on the same boards: +29.0 pp (±8.3). Measured before 2.0.73, when the search bots could see hidden cards (they now see only public information, like you); not measured again. The honest figure: against 3 Hard bots (VS_EXPERTS)." },
    // w74 honest duel (DUELS["grandmaster-superplus"]); before 2.0.73 (hidden cards visible): 48.0% against 25.0%, 100 games
    h2h: { n: 200, gm: 37.5, gmci: 6.7, sp: 36.5, spci: 6.7, diff: 1.0, diffci: 11.0, higher: 50.2, higherci: 6.1, setup: "duel", code: "2.0.74", date: "2026-12-16", label: "measured", honest: true },
  },
  superplus: {
    win: { v: 69.0, ci: 6.4, n: 200, setup: "vs3intApp", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", leak: true,
      src: "Measured at the app's 545 futures a move. Paired with the Hard bot on the same boards: +28.0 pp (±8.7). Earlier, at 1000 futures a move (no time limit): 71.5% (±4.4, 400 games), a tie with the Super Expert at that setting (+0.5 pp, ±5.4). Measured before 2.0.73, when the search bots could see hidden cards (they now see only public information, like you); not measured again. The honest figure: against 3 Hard bots (VS_EXPERTS). Head to head with the Super Expert, honest (2 Hard bots at the table, 200 games): see DUELS." },
    // w74 honest duel with the Super Expert (DUELS["super-superplus"]); before 2.0.73 (hidden cards visible, 1000 futures): 41.1% against 28.6%, 112 games
    h2h: { n: 200, sg: 42.0, sgci: 6.8, se: 36.5, seci: 6.7, higher: 50.0, higherci: 7.1, diff: 5.5, diffci: 12.5, setup: "duel", code: "2.0.74", date: "2026-12-16", label: "measured", honest: true },
  },
};

/** v1.34 the other game types: one bot vs Medium bots (SETUPS.modeRush / modeFive / modeSix / modeSea), with n and ± 95%. vsE: the same
 *  boards and seats with the Hard bot there, paired difference in points. A bot not listed here is "not measured" in that tab. */
export const MODE_STATS = {
  rush: {
    superplus: { v: 63.5, ci: 6.7, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "20 futures (a quarter of a second)", vsE: {"v": 22.5, "ci": 9.4, "n": 200}, src: "Same boards and seats as the Hard bot: +22.5 pp (\u00b19.4)." },
    super: { v: 46.0, ci: 9.8, n: 100, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "20 futures (a quarter of a second)", vsE: {"v": 5.0, "ci": 13.5, "n": 100}, src: "100 games (25 boards), a run of half the size. Same boards and seats as the Hard bot: +5.0 pp (\u00b113.5)." },
    master: { v: 46.5, ci: 6.9, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "100 futures, 0.25 s cap", vsE: {"v": 5.5, "ci": 8.2, "n": 200}, src: "Same boards and seats as the Hard bot: +5.5 pp (\u00b18.2)." },
    expert: { v: 41.0, ci: 6.8, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "no search" },
    builder: { v: 34.0, ci: 6.6, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -7.0, "ci": 7.4, "n": 200}, src: "Same boards and seats as the Hard bot: -7.0 pp (\u00b17.4)." },
    trader: { v: 27.5, ci: 6.2, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -13.5, "ci": 8.4, "n": 200}, src: "Same boards and seats as the Hard bot: -13.5 pp (\u00b18.4)." },
    shark: { v: 32.5, ci: 6.5, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -8.5, "ci": 8.5, "n": 200}, src: "Same boards and seats as the Hard bot: -8.5 pp (\u00b18.5)." },
    intermediate: { v: 25.0, ci: 6.0, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -16.0, "ci": 8.6, "n": 200}, src: "Same boards and seats as the Hard bot: -16.0 pp (\u00b18.6)." },
    beginner: { v: 8.0, ci: 3.8, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -33.0, "ci": 7.9, "n": 200}, src: "Same boards and seats as the Hard bot: -33.0 pp (\u00b17.9)." },
    simple: { v: 3.0, ci: 2.4, n: 200, setup: "modeRush", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -38.0, "ci": 6.9, "n": 200}, src: "Same boards and seats as the Hard bot: -38.0 pp (\u00b16.9)." },
  },
  five: {
    grandmaster: { v: 54.0, ci: 9.8, n: 100, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "1090 futures", vsE: {"v": 28.0, "ci": 12.5, "n": 100}, src: "100 games (20 boards), a run of half the size. Same boards and seats as the Hard bot: +28.0 pp (\u00b112.5)." },
    superplus: { v: 51.0, ci: 6.9, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "1000 futures", vsE: {"v": 23.5, "ci": 9.3, "n": 200}, src: "Measured at 1000 futures a move (no time limit); the app plays 545 here (not re-measured). Same boards and seats as the Hard bot: +23.5 pp (\u00b19.3)." },
    super: { v: 44.0, ci: 9.7, n: 100, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "545 futures", vsE: {"v": 18.0, "ci": 12.6, "n": 100}, src: "100 games (20 boards), a run of half the size. Same boards and seats as the Hard bot: +18.0 pp (\u00b112.6)." },
    master: { v: 39.0, ci: 6.8, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "100 futures", vsE: {"v": 11.5, "ci": 8.6, "n": 200}, src: "Same boards and seats as the Hard bot: +11.5 pp (\u00b18.6)." },
    expert: { v: 27.5, ci: 6.2, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "no search" },
    builder: { v: 24.0, ci: 5.9, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -3.5, "ci": 7.7, "n": 200}, src: "Same boards and seats as the Hard bot: -3.5 pp (\u00b17.7)." },
    trader: { v: 24.0, ci: 5.9, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -3.5, "ci": 8.6, "n": 200}, src: "Same boards and seats as the Hard bot: -3.5 pp (\u00b18.6)." },
    shark: { v: 18.0, ci: 5.3, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -9.5, "ci": 7.3, "n": 200}, src: "Same boards and seats as the Hard bot: -9.5 pp (\u00b17.3)." },
    intermediate: { v: 20.0, ci: 5.5, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -7.5, "ci": 7.7, "n": 200}, src: "Same boards and seats as the Hard bot: -7.5 pp (\u00b17.7)." },
    beginner: { v: 6.0, ci: 3.3, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -21.5, "ci": 6.6, "n": 200}, src: "Same boards and seats as the Hard bot: -21.5 pp (\u00b16.6)." },
    simple: { v: 2.0, ci: 1.9, n: 200, setup: "modeFive", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -25.5, "ci": 6.5, "n": 200}, src: "Same boards and seats as the Hard bot: -25.5 pp (\u00b16.5)." },
  },
  six: {
    grandmaster: { v: 51.1, ci: 10.3, n: 90, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "1090 futures", prov: true, vsE: {"v": 31.1, "ci": 13.4, "n": 90}, src: "Provisional: the run was stopped at 90 games (204 planned). Same boards and seats as the Hard bot: +31.1 pp (\u00b113.4)." },
    superplus: { v: 51.5, ci: 6.9, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "1000 futures", vsE: {"v": 25.5, "ci": 8.8, "n": 204}, src: "Measured at 1000 futures a move (no time limit); the app plays 545 here (not re-measured). Same boards and seats as the Hard bot: +25.5 pp (\u00b18.8)." },
    super: { v: 44.1, ci: 9.6, n: 102, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "545 futures", vsE: {"v": 22.5, "ci": 11.9, "n": 102}, src: "102 games (17 boards), a run of half the size. Same boards and seats as the Hard bot: +22.5 pp (\u00b111.9)." },
    master: { v: 37.7, ci: 6.7, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "100 futures", vsE: {"v": 11.8, "ci": 7.8, "n": 204}, src: "Same boards and seats as the Hard bot: +11.8 pp (\u00b17.8)." },
    expert: { v: 26.0, ci: 6.0, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "no search" },
    builder: { v: 22.5, ci: 5.7, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -3.4, "ci": 7.0, "n": 204}, src: "Same boards and seats as the Hard bot: -3.4 pp (\u00b17.0)." },
    trader: { v: 19.1, ci: 5.4, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -6.9, "ci": 7.8, "n": 204}, src: "Same boards and seats as the Hard bot: -6.9 pp (\u00b17.8)." },
    shark: { v: 17.2, ci: 5.2, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -8.8, "ci": 7.1, "n": 204}, src: "Same boards and seats as the Hard bot: -8.8 pp (\u00b17.1)." },
    intermediate: { v: 16.7, ci: 5.1, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -9.3, "ci": 8.2, "n": 204}, src: "Same boards and seats as the Hard bot: -9.3 pp (\u00b18.2)." },
    beginner: { v: 1.5, ci: 1.7, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -24.5, "ci": 5.9, "n": 204}, src: "Same boards and seats as the Hard bot: -24.5 pp (\u00b15.9)." },
    simple: { v: 1.0, ci: 1.4, n: 204, setup: "modeSix", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -25.0, "ci": 6.0, "n": 204}, src: "Same boards and seats as the Hard bot: -25.0 pp (\u00b16.0)." },
  },
  sea: {
    superplus: { v: 70.0, ci: 9.0, n: 100, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "1000 futures", vsE: {"v": 46.0, "ci": 11.6, "n": 100}, src: "Measured at 1000 futures a move (no time limit); the app plays 182 a move in Seafarers (not re-measured). 100 games (25 boards), a run of half the size. Same boards and seats as the Hard bot: +46.0 pp (\u00b111.6)." },
    master: { v: 52.5, ci: 6.9, n: 200, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "100 futures", vsE: {"v": 22.0, "ci": 9.0, "n": 200}, src: "Same boards and seats as the Hard bot: +22.0 pp (\u00b19.0)." },
    expert: { v: 30.5, ci: 6.4, n: 200, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "no search" },
    builder: { v: 25.0, ci: 6.0, n: 200, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -5.5, "ci": 6.4, "n": 200}, src: "Same boards and seats as the Hard bot: -5.5 pp (\u00b16.4)." },
    trader: { v: 29.5, ci: 6.3, n: 200, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -1.0, "ci": 8.9, "n": 200}, src: "Same boards and seats as the Hard bot: -1.0 pp (\u00b18.9)." },
    shark: { v: 27.5, ci: 6.2, n: 200, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -3.0, "ci": 7.7, "n": 200}, src: "Same boards and seats as the Hard bot: -3.0 pp (\u00b17.7)." },
    intermediate: { v: 25.0, ci: 6.0, n: 200, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -5.5, "ci": 8.2, "n": 200}, src: "Same boards and seats as the Hard bot: -5.5 pp (\u00b18.2)." },
    beginner: { v: 4.5, ci: 2.9, n: 200, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -26.0, "ci": 7.3, "n": 200}, src: "Same boards and seats as the Hard bot: -26.0 pp (\u00b17.3)." },
    simple: { v: 0.5, ci: 1.0, n: 200, setup: "modeSea", code: "v1.31 engine (eng-131)", date: "2026-11-11", label: "measured", fut: "scoring bot, no search", vsE: {"v": -30.0, "ci": 6.5, "n": 200}, src: "Same boards and seats as the Hard bot: -30.0 pp (\u00b16.5)." },
  },
};

/** v1.43 Classic, two more measures. VS_EXPERTS: one bot against 3 Hard bots (the best bot without a search), the same boards and
 *  seats rotated (200 games), the app's budgets; a fair share is 25%, the Hard bot itself is 25 by construction. RATING: one number from
 *  every valid Classic table (Plackett-Luce: the chance to win a game is the softmax of the seats' ratings; Elo scale, Medium = 1000;
 *  ± 95% bootstrap over the games). w74: both from the honest runs, generated by scripts/bot-stats-honest.mjs (was eng130/h/bt.py). */
// w74 honest (eerlijk gemeten, 2.0.74, dec 2026): k wins in n games, v ± ci (normal), lo-hi = Wilson 95%. Before 2.0.73 (hidden cards visible): Master 30.5,
// Super Expert 41.0, Super Expert+ 56.0, Grandmaster 58.5.
export const VS_EXPERTS = {
  expert: { v: 25.0, ci: 0.0, n: 0, note: "fair share by construction" },
  master: { v: 35.5, ci: 6.6, lo: 29.2, hi: 42.3, n: 200, k: 71, setup: "vsExperts", code: "2.0.74", date: "2026-12-16", label: "measured", honest: true },
  super: { v: 49.0, ci: 6.9, lo: 42.2, hi: 55.9, n: 200, k: 98, setup: "vsExperts", code: "2.0.74", date: "2026-12-16", label: "measured", honest: true },
  superplus: { v: 61.0, ci: 6.8, lo: 54.1, hi: 67.5, n: 200, k: 122, setup: "vsExperts", code: "2.0.74", date: "2026-12-16", label: "measured", honest: true },
  grandmaster: { v: 60.5, ci: 6.8, lo: 53.6, hi: 67.0, n: 200, k: 121, setup: "vsExperts", code: "2.0.74", date: "2026-12-16", label: "measured", honest: true },
};
/** w74 the honest duels (SETUPS.duel): x and y with 2 Hard bots, both halves pooled. kx/ky wins of 200, xv/yv %, ± ci and Wilson lo-hi; hard = a Hard
 *  bot's share a seat; diff = x minus y per swapped pair (pp, ± 95%); higher = how often x finished above y (%, ± 95%). */
export const DUELS = {
  "grandmaster-superplus": { x: "grandmaster", y: "superplus", n: 200, pairs: 100, kx: 75, ky: 73, xv: 37.5, xci: 6.7, xlo: 31.1, xhi: 44.4, yv: 36.5, yci: 6.7, ylo: 30.1, yhi: 43.4, hard: 13.0, diff: 1.0, diffci: 11.0, higher: 50.2, higherci: 6.1, setup: "duel", code: "2.0.74", date: "2026-12-16", label: "measured", honest: true },
  "super-superplus": { x: "super", y: "superplus", n: 200, pairs: 100, kx: 73, ky: 84, xv: 36.5, xci: 6.7, xlo: 30.1, xhi: 43.4, yv: 42.0, yci: 6.8, ylo: 35.4, yhi: 48.9, hard: 10.8, diff: -5.5, diffci: 12.5, higher: 50.0, higherci: 7.1, setup: "duel", code: "2.0.74", date: "2026-12-16", label: "measured", honest: true },
};
/** w74 where the honest figures come from (the Bots page shows it). */
export const HONEST = { code: "2.0.74", date: "2026-12-16", nl: "eerlijk gemeten, 2.0.74, dec 2026", en: "honestly measured, 2.0.74, Dec 2026" };
/** w74 statistically level: the gap between two bots' win rates against 3 Hard bots is within its 95% error (two independent runs:
 *  ±sqrt(ci1² + ci2²)) AND, when they met in a duel, the duel's gap is within its own ±. (Overlapping ranges alone are not enough.) */
export function level(a, b) {
  const A = VS_EXPERTS[a], B = VS_EXPERTS[b], d = DUELS[`${a}-${b}`] || DUELS[`${b}-${a}`];
  return !!(A?.honest && B?.honest && Math.abs(A.v - B.v) <= Math.hypot(A.ci, B.ci) && (!d || Math.abs(d.diff) <= d.diffci));
}
// w74 refitted (scripts/bot-stats-honest.mjs). Before (v1.43, with the search bots' leaky tables): Grandmaster 1374 ±31, Super Expert+ 1332 ±34, Super Expert
// 1277 ±37, Master 1222 ±21, Hard 1136 ±16, Builder 1096 ±15, Trader 1036 ±17, Shark 1034 ±18, Easy 831 ±23, Simple 668 ±37.
export const RATING = {"grandmaster": {"v": 1358, "ci": 35, "games": 400}, "superplus": {"v": 1354, "ci": 33, "games": 600}, "super": {"v": 1314, "ci": 38, "games": 400}, "master": {"v": 1206, "ci": 50, "games": 200}, "expert": {"v": 1124, "ci": 15, "games": 3200}, "builder": {"v": 1096, "ci": 15, "games": 2000}, "trader": {"v": 1036, "ci": 16, "games": 2000}, "shark": {"v": 1034, "ci": 17, "games": 2000}, "intermediate": {"v": 1000, "ci": 0, "games": 12000}, "beginner": {"v": 832, "ci": 24, "games": 2000}, "simple": {"v": 669, "ci": 41, "games": 2000}};
/** The Classic figure a list shows for a bot: "win" (vs 3 Medium bots), "vse" (vs 3 Hard bots) or "rating". */
export function metricOf(key, metric = "win") {
  if (metric === "vse") { const x = VS_EXPERTS[key]; return x ? { ...x, label: "measured" } : { v: null, ci: null, label: "unknown" }; }
  if (metric === "rating") { const x = RATING[key]; return x ? { ...x, label: "measured", rating: true } : { v: null, ci: null, label: "unknown" }; }
  return winOf(key);
}

/** Review accuracy of a bot level: { v, se, n, setup, code, date, label } (from review/bands.js) or an "unknown" entry. */
export function accOf(key, label) {
  const b = botBand(label);
  return b ? { v: b[0], se: b[1], n: 300, setup: "review", code: "v1.21", date: "2026-11-08", label: "measured" }
    : { v: null, se: null, n: null, setup: null, code: null, date: null, label: "unknown" };
}
/** Win chance of a bot in a tab ("classic" by default; v1.34 also rush / five / six / sea for the bots in MODE_STATS). */
export const winOf = (key, tab = "classic") => (tab === "classic" ? BOT_STATS[key]?.win : MODE_STATS[tab]?.[key]) || { v: null, ci: null, label: "unknown" };
/** lab-131: preset keys strongest first, by the measured win chance above (one source for every bot picker, so the order
 *  follows the numbers). A key without a measured figure (a new preset) leads, in the given order; ties keep the given order. */
export function byStrength(keys) {
  const w = (k) => { const x = winOf(k); return x.label === "measured" && x.v != null ? x.v : Infinity; };
  const L = keys.slice().sort((a, b) => w(b) - w(a) || keys.indexOf(a) - keys.indexOf(b)), i = L.indexOf("engine");
  if (i >= 0) { L.splice(i, 1); const at = L.indexOf("superplus"); L.splice(at < 0 ? L.length : at + 1, 0, "engine"); } // the new engine (test) has no such figure and must not look like the strongest: right below Super Expert+
  return L;
}

/** Do two ± ranges overlap? (value ± half-width) */
export const rangesOverlap = (a, ah, b, bh) => a - ah <= b + bh && b - bh <= a + ah;

/** Fair share of one seat by table size: 25% at 4 players, 20% at 5, 17% at 6. */
export const FAIR = { classic: 25, rush: 25, five: 20, six: 16.7, sea: 25 };

/** Which tab a finished game belongs to. v1.34: 5 and 6 players are two tabs. */
import { isMapBoard, isSeaBoard } from "./sim/index.js"; // v1.99.3 Lake, Isthmus, Random shape games are in no strength tab
export const tabOf = (m) => (isSeaBoard(m.board) ? "sea" : isMapBoard(m.board) || m.board === "fog" ? "map" : m.board === "double" ? "big" : m.n >= 6 ? "six" : m.n === 5 ? "five" : m.mode === "rush" ? "rush" : "classic");
/** Tabs with the full measurement (every bot, accuracy, charts). The others have MODE_STATS for a few bots. */
export const MEASURED_TABS = new Set(["classic"]);
