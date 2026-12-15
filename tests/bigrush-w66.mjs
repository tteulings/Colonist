// w66 Rush on Roar Special (board "double", the Big board): headless.   node tests/bigrush-w66.mjs   [GAMES=n per seat count, default 2]
// 1. settings: normalizeSettings keeps Rush on the Big board (it was Classic only, w51), still seats 3 at least, still 13 points whatever the
//    setting; pass & play stays Classic only (Rush clears the other humans); the Island is unchanged;
// 2. the variant: rushOf("double") is true; the Past games label reads "Rush · Roar Special" (nl and en), Classic still "Roar Special";
// 3. bot games, Rush on the Big board at 3 / 4 / 6 players with expert and superplus at the table (app Rush budgets, the clock brakes lifted
//    as in scripts/tournament.mjs): every game finishes with a winner at 13+, no exceptions, a sane length; the game is dealt as the Big board
//    (38 hexes, 38 cards a resource, 50 development cards, 7 / 5 / 20 pieces), the cards add up at the end (bank + hands = 38 each), never
//    more pieces than the limits, no build window (Rush has none) and the target is 13.
import { g, H, playGame, budgetFor } from "./golden/lib.mjs";
import * as M from "../src/sim/index.js";

let fails = 0, checks = 0;
const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };
const RES = ["wood", "brick", "sheep", "wheat", "ore"];

// ── 1. settings ──
{
  const s = H.normalizeSettings({ board: "double", mode: "rush", numBots: 3, winPoints: 7 });
  ok(s.board === "double" && s.mode === "rush", "settings: Rush stays Rush on the Big board", { board: s.board, mode: s.mode });
  const s1 = H.normalizeSettings({ board: "double", mode: "rush", numBots: 1 });
  ok(s1.numBots === 2 && s1.mode === "rush", "settings: still 3 players at least on the Big board, in Rush too", { n: s1.numBots, mode: s1.mode });
  const s6 = H.normalizeSettings({ board: "double", mode: "rush", numBots: 5 });
  ok(s6.numBots === 5 && s6.mode === "rush", "settings: 6 players in Rush on the Big board", { n: s6.numBots });
  const hot = H.normalizeSettings({ board: "double", mode: "rush", numBots: 3, humans: [true, false, false, false, false] });
  ok(hot.humans.every((h) => !h) && !M.hotseatOn(hot), "settings: pass & play stays Classic only (Rush clears the other humans)", hot.humans);
  const hotC = H.normalizeSettings({ board: "double", mode: "classic", numBots: 3, humans: [true, false, false, false, false] });
  ok(hotC.humans[0] === true && M.hotseatOn(hotC), "settings: pass & play on the Big board in Classic as before");
  ok(M.winPointsOf("double", s) === 13, "settings: 13 points in Rush on the Big board too (the target does not follow the setting)", M.winPointsOf("double", s));
  const isl = H.normalizeSettings({ board: "island", mode: "rush", numBots: 3, winPoints: 8 });
  ok(isl.mode === "rush" && M.winPointsOf("island", isl) === 8, "settings: the Island's Rush and target unchanged");
}

// ── 2. the variant ──
ok(M.rushOf("double") && M.rushOf(M.VARIANTS.double) && M.VARIANT_IDS.every((id) => M.rushOf(id)), "variant: every variant plays Rush now, the Big board included");
ok(M.variantLabel({ board: "double", mode: "rush" }) === "Rush · Roar Special" && M.variantLabel({ board: "double", mode: "rush" }, "nl") === "Rush · Roar Special", "variant: the Past games label is \"Rush · Roar Special\" (en and nl)", M.variantLabel({ board: "double", mode: "rush" }));
ok(M.variantLabel({ board: "double", mode: "classic" }) === "Roar Special" && M.variantLabel({ board: "double" }, "nl") === "Roar Special", "variant: Classic on the Big board still reads \"Roar Special\"");
ok(M.variantLabel({ board: "island", mode: "rush" }) === "Rush" && M.variantLabel({ board: "lake", mode: "rush" }) === "Rush · Lake", "variant: the other labels unchanged");

// ── 3. bot games ──
const SEARCH = ["master", "super", "superplus", "grandmaster"];
const budgetOf = (pre) => (SEARCH.includes(pre) ? { ...budgetFor(pre, true, false), wallCapMs: 1e9, capMs: 1e9 } : null); // scripts/tournament.mjs budgetOf (rush)
const SEATS = { 3: ["expert", "superplus", "intermediate"], 4: ["superplus", "expert", "master", "shark"], 6: ["expert", "superplus", "grandmaster", "simple", "trader", "builder"] };
const GAMES = Math.max(1, +(process.env.GAMES || 2));
const out = {};
for (const n of [3, 4, 6]) for (let i = 0; i < GAMES; i += 1) {
  const seats = SEATS[n].map((_, k) => SEATS[n][(k + i) % n]); // rotate the seats
  let start = null, r = null, err = null, sbp = false;
  const t0 = Date.now();
  try {
    r = playGame({ id: "bigrush", seed: 6600 + n * 10 + i, seats, board: "double", mode: "rush", map: i % 2 ? "balanced" : "random", seatBudgets: seats.map(budgetOf),
      onStart: (gg) => {
        start = { mode: gg.settings.mode, rush: gg.isRush(), hexes: gg.geometry.hexes.length, bank: gg.bankSize, deck: gg.devDeck.length, wp: gg.winPoints, players: gg.players.length, cards: RES.map((k) => gg.bank[k]) };
        const end = gg.endTurn?.bind(gg); // the build window would start here (it never does in Rush)
        if (end) gg.endTurn = (...a) => { const x = end(...a); if (gg.phase === "sbp" || gg.sbp) sbp = true; return x; };
      } });
  } catch (e) { err = String(e.stack || e).split("\n").slice(0, 3).join(" | "); }
  const ms = Date.now() - t0;
  const P = g.players;
  const lim = P.every((p) => p.settlements.size <= 7 && p.cities.size <= 5 && p.roads.size <= 20);
  const cards = RES.every((k) => g.bank[k] + P.reduce((a, p) => a + p.resources[k], 0) === 38);
  const key = `${n}p`; (out[key] ||= []).push(r ? `${r.turns}r ${r.vp[r.winner]}vp s${r.winner} ${seats[r.winner]} ${ms}ms` : "ERR");
  ok(!err && start && start.mode === "rush" && start.rush && start.hexes === 38 && start.bank === 38 && start.deck === 50 && start.wp === 13 && start.players === n && start.cards.every((c) => c === 38),
    `bots ${key} game ${i + 1}: Rush on the Big board is dealt (38 hexes, 38 a resource, 50 development cards, 13 points)`, err || start);
  ok(!err && r && r.winner != null && r.vp[r.winner] >= 13, `bots ${key} game ${i + 1}: finishes with a winner at 13+`, err || r && { vp: r.vp, w: r.winner });
  ok(!err && r && r.turns >= 15 && r.turns <= 300, `bots ${key} game ${i + 1}: a sane length (15-300 rolls)`, r && r.turns);
  ok(lim && cards && g.devDeck.length <= 50 && !sbp && !g.sbp, `bots ${key} game ${i + 1}: pieces within 7 / 5 / 20, the cards add up to 38 each, no build window`, { lim, cards, deck: g.devDeck.length, sbp });
  ok(M.limitsOf(g.settings).settlement === 7 && M.limitsOf(g.settings).city === 5 && M.limitsOf(g.settings).road === 20, `bots ${key} game ${i + 1}: the Big board's piece limits apply`);
}
console.log("BIG RUSH GAMES " + JSON.stringify(out));
console.log(`${checks - fails}/${checks} checks passed${fails ? `, ${fails} FAILED` : ""}`);
process.exit(fails ? 1 : 0);
