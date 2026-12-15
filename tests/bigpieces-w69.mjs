// w69 the piece limits on Roar Special (board "double", the Big board: 7 settlements / 5 cities / 20 roads): headless.   node tests/bigpieces-w69.mjs
// A player's report (2.0.72-73, Classic on the Big board): "Had opeens 7 dorpen. Terwijl er stond 5. En later waren m'n dorpen opeens wel op."
// The engine allowed 7 (DOUBLE_LIMITS) but the points tooltip (tap the points, long press a chip: src/game.js _showVPTooltip) read a fixed
// "Settlements (n/5)", "Cities (n/4)" and "Roads n/15" since v0.36; the build menu read "5 left" (taken for the total). Checks:
// 1. the engine on the Big board: piecesLeft 7 / 5 / 20 from the start, settlements up to 7 and not an 8th, an upgrade gives the settlement back
//    (5 cities at most), the build menu's tools() agree; the classic island keeps 5 / 4 / 15;
// 2. the save: serializeState -> loadFromStorage keeps the variant and the counts (7 settlements stay legal, an 8th stays refused);
// 3. the tooltip: "Settlements 7 of 7 built", "Cities n of 5 built", "Roads n of 20 built" on the Big board, "of 5", "of 4", "of 15" on the island; Dutch "Dorpen 7 van 7 gebouwd";
// 4. the build menu: "n of 7 left" (Dutch "nog n van 7"); 5. the review (ai-facts aiRoute / aiNearMiss, verdict-data boxedIn / ceilingOf) reads the
//    variant's limits: a 6th settlement is still a candidate on the Big board, never on the island.
import { g, playGame } from "./golden/lib.mjs";
import * as M from "../src/sim/index.js";
import * as AF from "../src/review/ai-facts.js";
import * as VD from "../src/review/verdict-data.js";

let fails = 0, checks = 0;
const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };
const RICH = { wood: 30, brick: 30, sheep: 30, wheat: 30, ore: 30 };

/** the tooltip's html for player p (the element _showVPTooltip appends to the body) */
function tipHtml(p) {
  const made = [], ce = document.createElement; // (the test DOM: every node a stub that keeps what is set on it)
  document.createElement = (...a) => { const el = ce(...a); made.push(el); return el; };
  try { g._showVPTooltip(p, document.body); } finally { delete document.createElement; g._hideVPTooltip?.(); }
  const tip = made.find((el) => el.id === "vpTooltip");
  return typeof tip?.innerHTML === "string" ? tip.innerHTML : "";
}
/** 5. the review: a line of 10 corners, seat 0 holds 5 settlements (0, 2, 4, 6, 8: no free corner left). On the island it is full (not boxed in, the
 *  ceiling 5 + 4 cities = 9 points); with the Big board's 7 / 5 it still has settlements to place (boxed in from turn 4 on) and a ceiling of 5 + 5 = 10. */
const tryNear = (p) => { // the review's own fields, set for the call and put back (_rvPid: the reviewed seat, _st: the stats digest)
  const k = { pid: g._rvPid, st: g._st }; g._rvPid = p.id; g._st = k.st || { prod: [] };
  try { return AF.aiNearMiss(g, { by: new Map() }); } catch (e) { return { err: String(e) }; } finally { g._rvPid = k.pid; g._st = k.st; }
};
function reviewChecks(p, big) {
  const lim = M.limitsOf(g);
  ok(lim.settlement === (big ? 7 : 5) && lim.city === (big ? 5 : 4), `review: limitsOf(game) is ${big ? "7 / 5" : "5 / 4"}`, lim);
  const raw = { n: 2, r0: null, hexes: [{ id: 0, res: "wood", num: 8 }], nodes: Array.from({ length: 10 }, (_, i) => ({ nb: [i - 1, i + 1].filter((x) => x >= 0 && x < 10), hx: [0], ports: [] })),
    edges: Array.from({ length: 9 }, (_, i) => ({ a: i, b: i + 1 })), ev: [[0, "b", 0, "s", 0], [1, "b", 0, "s", 2], [2, "b", 0, "s", 4], [3, "b", 0, "s", 6], [4, "b", 0, "s", 8], [8, "b", 0, "r", 0]] };
  const bx = VD.boxedIn(raw, 0, lim), ce = VD.ceilingOf(raw, 0, Array(9).fill(5), lim);
  ok(bx.T === 8 && bx.n === (big ? 5 : 0), `review: boxedIn ${big ? "counts the 5 turns at 5 settlements with no free corner (2 of 7 still to place)" : "skips the turns at 5 of 5 settlements"}`, bx);
  ok(ce?.max === (big ? 10 : 9), `review: the points ceiling ${big ? "5 settlements + 5 cities = 10" : "5 + 4 cities = 9"}`, ce);
  // aiNearMiss: a lost game at 5 settlements, no city: a 6th settlement is a candidate on the Big board only
  const keep = { s: p.settlements, c: p.cities, res: p.resources, w: g.winner, lr: g.longestRoadHolder, la: g.largestArmyHolder };
  p.settlements = new Set([...keep.s, ...keep.c, ...g.geometry.nodes.map((n) => n.id)].filter((x, i, A) => A.indexOf(x) === i).slice(0, 5)); p.cities = new Set(); p.resources = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }; g.winner = g.players[1];
  g.longestRoadHolder = p.id; g.largestArmyHolder = p.id; // (no road / army candidate: a city (5 cards) or a settlement (4 cards) is the nearest point)
  try {
    const nm = tryNear(p);
    ok(nm?.needed?.kind === (big ? "settlement" : "city"), `review: near miss at 5 settlements names ${big ? "a 6th settlement (7 on the Big board)" : "a city (no 6th settlement on the island)"}`, nm?.needed ?? nm);
    const src = String(AF.aiNearMiss) + String(AF.aiRoute);
    ok(!/size < [45]\b/.test(src), "review: aiRoute / aiNearMiss read no fixed 5 / 4");
  } finally { p.settlements = keep.s; p.cities = keep.c; p.resources = keep.res; g.winner = keep.w; g.longestRoadHolder = keep.lr; g.largestArmyHolder = keep.la; }
}
/** free spots for p's next settlement anywhere (set-up rule: no road needed) */
const spots = (p) => g.geometry.nodes.filter((n) => g.canBuildSettlement(p, n.id, true)).map((n) => n.id);

function dealt(board) {
  playGame({ id: "w69", seed: 6901, seats: ["expert", "expert", "expert", "expert"], board, mode: "classic", map: "random", stopTurn: 2 });
  g.winner = null;
  return g.players[0];
}

// ── 1. the engine on the Big board ──
let p = dealt("double");
ok(g.variant?.id === "double" && g.settings.board === "double", "engine: a Big-board game", g.variant?.id);
const lim = M.limitsOf("double");
ok(lim.settlement === 7 && lim.city === 5 && lim.road === 20, "engine: the Big board's limits are 7 / 5 / 20", lim);
const tot = (t) => g.piecesLeft(p, t) + (t === "road" ? p.roads.size : t === "city" ? p.cities.size : p.settlements.size);
ok(tot("settlement") === 7 && tot("city") === 5 && tot("road") === 20, "engine: built + left = 7 / 5 / 20", { s: tot("settlement"), c: tot("city"), r: tot("road") });
p.resources = { ...RICH };
let placed = 0;
while (g.piecesLeft(p, "settlement") > 0) { const s = spots(p); if (!s.length) break; ok(g.placeSettlement(p, s[0], true), "engine: settlement placed", s[0]); placed += 1; }
ok(p.settlements.size + p.cities.size === 7 && p.settlements.size === 7 - p.cities.size, "engine: 7 settlements on the board", { s: p.settlements.size, c: p.cities.size });
ok(g.piecesLeft(p, "settlement") === 0 && !spots(p).some((n) => g.canBuildSettlement(p, n, true)) && spots(p).length === 0, "engine: an 8th settlement is refused");
ok(!g.api || g.api.tools(p.id).settlement.ok === false, "engine: the build menu's tools() say no settlement", g.api?.tools(p.id).settlement);
const s0 = [...p.settlements][0];
ok(g.placeCity(p, s0), "engine: a city upgrade");
ok(g.piecesLeft(p, "settlement") === 1 && g.piecesLeft(p, "city") === 4 - (p.cities.size - 1), "engine: the upgrade gives the settlement piece back", { s: g.piecesLeft(p, "settlement"), c: g.piecesLeft(p, "city") });
for (const n of [...p.settlements]) if (g.piecesLeft(p, "city") > 0) g.placeCity(p, n);
ok(p.cities.size === 5 && g.piecesLeft(p, "city") === 0, "engine: 5 cities at most", p.cities.size);
ok(!g.canBuildCity(p, [...p.settlements][0]), "engine: a 6th city is refused");
for (let i = 0; i < 6 && g.piecesLeft(p, "settlement") > 0; i++) { const s = spots(p); if (!s.length) break; g.placeSettlement(p, s[0], true); }
ok(p.settlements.size + p.cities.size <= 12 && p.settlements.size <= 7 && g.piecesLeft(p, "settlement") === 7 - p.settlements.size, "engine: after the upgrades settlements again, never more than 7", { s: p.settlements.size, c: p.cities.size });

// ── 3. the tooltip (Big board) ──
let h = tipHtml(p);
ok(new RegExp(`Settlements ${p.settlements.size} of 7 built<`).test(h), "tooltip: \"Settlements n of 7\" on the Big board", h.match(/Settlements [^<]*/)?.[0]);
ok(new RegExp(`Cities ${p.cities.size} of 5 built<`).test(h), "tooltip: \"Cities n of 5\" on the Big board", h.match(/Cities [^<]*/)?.[0]);
ok(new RegExp(`>${p.roads.size} of 20 built<`).test(h), "tooltip: roads n of 20 on the Big board", h.match(/Roads.{0,80}/)?.[0]);
ok(!/of 4 built<|of 15 built<|Settlements \d+ of 5 built</.test(h) && !/\/\d+\)?</.test(h), "tooltip: no classic 5 / 4 / 15 left on the Big board, no \"n/m\" form");

// ── 4. the build menu ──
ok(g._piecesLeftText(p, "settlement") === `${7 - p.settlements.size} of 7 left` && g._piecesLeftText(p, "city") === "0 of 5 left" && g._piecesLeftText(p, "road") === `${20 - p.roads.size} of 20 left`,
  "build menu: \"n of 7 left\", \"0 of 5 left\", \"n of 20 left\"", [g._piecesLeftText(p, "settlement"), g._piecesLeftText(p, "city"), g._piecesLeftText(p, "road")]);
reviewChecks(p, true);

// ── 2. the save ──
{
  const before = { s: [...p.settlements], c: [...p.cities], r: [...p.roads] };
  const data = JSON.parse(JSON.stringify(g.serializeState()));
  g.resetGame(); // the next game's state in between (the island's limits would be 5 / 4 / 15)
  ok(g.loadFromStorage(data), "save: the game loads");
  const q = g.players[0];
  ok(g.variant?.id === "double", "save: the variant comes back", g.variant?.id);
  ok(JSON.stringify([...q.settlements]) === JSON.stringify(before.s) && JSON.stringify([...q.cities]) === JSON.stringify(before.c), "save: the pieces come back");
  ok(g.piecesLeft(q, "settlement") === 7 - q.settlements.size && g.piecesLeft(q, "city") === 5 - q.cities.size && g.piecesLeft(q, "road") === 20 - q.roads.size, "save: pieces left after the reload are the Big board's",
    { s: g.piecesLeft(q, "settlement"), c: g.piecesLeft(q, "city"), r: g.piecesLeft(q, "road") });
  const hh = tipHtml(q);
  ok(new RegExp(`Settlements ${q.settlements.size} of 7 built<`).test(hh), "save: the tooltip still reads \"of 7\" after the reload", hh.match(/Settlements [^<]*/)?.[0]);
}

// ── Dutch ──
{
  const I = await import("../src/i18n.js");
  const was = I.langChoice();
  I.setLang("nl"); await import("../src/i18n-nl.js"); for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); // the tables load, then tr() reads them
  const nl = I.tr("Settlements 7 of 7 built"), nlc = I.tr("Cities 3 of 5 built"), left = I.tr("5 of 7 left"), road = I.tr("2 of 20 built");
  ok(nl === "Dorpen 7 van 7 gebouwd" && nlc === "Steden 3 van 5 gebouwd" && left === "nog 5 van 7" && road === "2 van 20 gebouwd", "nl: \"Dorpen 7 van 7 gebouwd\", \"Steden 3 van 5 gebouwd\", \"nog 5 van 7\", \"2 van 20 gebouwd\"", { nl, nlc, left, road });
  I.setLang(was || null);
}

// ── 1b / 3b. the island keeps 5 / 4 / 15 ──
p = dealt("island");
ok(g.piecesLeft(p, "settlement") + p.settlements.size === 5 && g.piecesLeft(p, "city") + p.cities.size === 4 && g.piecesLeft(p, "road") + p.roads.size === 15, "island: 5 / 4 / 15 as before");
h = tipHtml(p);
ok(new RegExp(`Settlements ${p.settlements.size} of 5 built<`).test(h) && new RegExp(`Cities ${p.cities.size} of 4 built<`).test(h) && new RegExp(`>${p.roads.size} of 15 built<`).test(h), "island: the tooltip reads of 5, of 4, of 15",
  [h.match(/Settlements [^<]*/)?.[0], h.match(/Cities [^<]*/)?.[0]]);
ok(g._piecesLeftText(p, "settlement") === `${5 - p.settlements.size} of 5 left` && g._piecesLeftText(p, "city") === "4 of 4 left", "island: build menu \"n of 5 left\", \"4 of 4 left\"", g._piecesLeftText(p, "settlement"));
reviewChecks(p, false);

console.log(`${fails ? "FAIL" : "PASS"} bigpieces-w69: ${checks - fails}/${checks} checks`);
process.exit(fails ? 1 : 0);
