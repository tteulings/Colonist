// v2.0.16 DAILY PUZZLE, the pure part: one position from a real (bot) game, "find the best move". No DOM: it runs in the page and in Node.
// The positions and their scores are made ahead of time (tools/puzzles/gen.mjs + build.mjs: seeded bot games, the post-game review's Monte Carlo on every
// decision, only positions where the best move clearly beats the next one) and shipped as src/puzzles/bank.json, so the phone does no search.
//   the day -> the bank index (Amsterdam date, the same for everyone), grading a pick (the review's classes and limits), the streak, the storage.
import { dayIdOf, streakOf, grade } from "./sim/index.js";
import { scoreable, spotTier, robberTier, moveTier, spotScore, ENGINE_ONLY } from "./rule-tiers.js";
import { LEVELS } from "./puzzles/levels.js";
export { LEVELS };
export { grade } from "./sim/index.js"; // S5: the grade lives in the package (src/sim/review/grade.js); this path keeps exporting it

export const BANK_URL = "./src/puzzles/bank.json";
let bankP = null, dailyBank = null; // (dailyBank: the loaded daily bank, findOf's board when a caller gives no bank)
/** The bank (fetched once): { v, geo, names, list: [puzzle] }. */
export function loadBank(url = BANK_URL) {
  if (!bankP) bankP = fetch(url).then((r) => { if (!r.ok) throw new Error("bank " + r.status); return r.json(); }).then((j) => { if (url === BANK_URL) dailyBank = j; return j; }).catch((e) => { bankP = null; throw e; });
  return bankP;
}
/** The bank index of a day: the bank is shuffled once at build time, the days walk through it in order (a new bank keeps the walk). */
export const indexOf = (day, n) => (n > 0 ? (((day - 1) % n) + n) % n : 0);
export const today = () => dayIdOf();

// ── w48 DIFFICULTY and the DAY WALK (calibrated on the bank: tools/puzzles/README-w48 numbers in the w48 report). The bank's own d (build.mjs: gap 12+ easy, 7+ medium,
// one step harder when the bot missed it) labelled a 55 / 46 / 46 puzzle (a 9-point lead, 3 options) Medium; the label now comes from the stored win chances. ──
/** the gap (win-% points) from the best option to the next: the size of the lesson */
export const gapOf = (p) => (p?.c?.length > 1 ? p.c[0].w - p.c[1].w : 0);
// ── w55 FINDABILITY: the engine knows the best option, but a lesson needs a rule a player can use. The shared rule tiers (src/rule-tiers.js: Basis, Gevorderd,
// Expert, built from the Basic, Advanced and Expert bots' own levels) say which is the lowest tier whose rules already pick the engine's best; the puzzle is that hard.
// None of them ("engine-only", tier 0): Hard, and the reveal says the rules miss it. findOf(p, bank) -> { tier: 0-3, rule: [en, nl] }. ──
const findMemo = new WeakMap();
export { ENGINE_ONLY };
export function findOf(p, bank) {
  if (!p) return { tier: 0, rule: ENGINE_ONLY };
  bank ||= dailyBank?.list?.includes(p) ? dailyBank : null; // (2.0.60 fix: a caller without the bank (My days) got no board, so a start spot or robber puzzle read Hard and that stuck in the memo)
  const memo = findMemo.get(p); if (memo) return memo;
  const c = p.c || []; let r = { tier: 1, rule: ENGINE_ONLY };
  if (c.length >= 2) {
    let g = null; try { let geo = bank?.geo; if (p.g && bank?.geos?.[p.g]) geo = expandGeo(bank.geos[p.g]); if (geo) g = scoreable(puzzleGame({ ...bank, geo }, p)); } catch (_) { g = null; }
    const me = { id: 0, settlements: [], cities: [], resources: {}, publicVictoryPoints: p.vp?.[0] ?? 0 };
    (p.pc || []).forEach(([q, k, id]) => { if (q === 0 && k === "s") me.settlements.push(id); if (q === 0 && k === "c") me.cities.push(id); });
    if (g) g.players = g.players.map((q, k) => (k === 0 ? me : { id: k, publicVictoryPoints: p.vp?.[k] ?? 0, resources: { wood: p.cards?.[k] ?? 0 } })); // (the hands: their public size)
    try {
      if (p.k === "setup") r = g && c.every((o) => o.f?.node != null) ? spotTier(g, me, c.map((o) => o.f.node)) : { tier: 0, rule: ENGINE_ONLY };
      else if (p.k === "robber" && g && c.every((o) => o.f?.hex != null)) { r = robberTier(g, me, c.map((o) => o.f.hex)); r.hexes = c.map((o) => hexPlayers(g, o.f.hex)); } // (the reveal: who each tile hits)
      else r = moveTier(c.map((o) => String(o.l || "")), g ? (k, tier) => { // (critic 5: the spot an option builds on or heads to, by the tier's own spot score)
        const f = c[k].f; if (!f || !/^(Road|Settlement|Trade .*then (Road|Settlement))/.test(String(c[k].l || "")) && !/, then (Road|Settlement)/.test(String(c[k].l || ""))) return null;
        const ns = f.node != null ? [f.node] : f.edge != null ? (g.geometry.edges[f.edge]?.nodes || []) : [];
        const v = ns.map((n) => spotScore(g, me, n, tier)).filter((x) => x != null); return v.length ? Math.max(...v) : null;
      } : null);
    } catch (_) { r = { tier: 0, rule: ENGINE_ONLY }; }
  }
  if (bank) findMemo.set(p, r); return r; // (never remember a result made without the board)
}
/** the opponents on a tile: [{ q, dots (their buildings' dots on it: a city counts twice) }] */
function hexPlayers(g, hex) {
  const H = g.geometry.hexes[hex], out = {}; if (!H) return [];
  const dots = H.number ? 6 - Math.abs(7 - H.number) : 0;
  g.geometry.nodes.forEach((n) => { if (n.owner == null || n.owner === 0 || !n.adjacentHexes.includes(hex)) return; out[n.owner] = (out[n.owner] || 0) + dots * (n.structure === "city" ? 2 : 1); });
  return Object.entries(out).map(([q, d]) => ({ q: +q, dots: d }));
}
/** the difficulty 1 easy, 2 medium, 3 hard: w55 the tier whose rule finds the best (engine-only: hard), one step harder when the lead is under 5 points
 *  (a close call is harder to be sure of). (Before w55: the lead alone, 9+ easy, 6-9 medium, with a step for 3 or 5 options.) */
export function difficultyOf(p, bank) {
  const c = p?.c || []; if (c.length < 2) return p?.d || 2;
  const { tier } = findOf(p, bank);
  return Math.min(3, (tier || 3) + (gapOf(p) < 5 ? 1 : 0));
}
/** an OBVIOUS puzzle: the next-best option is a Blunder by the review's own limits (12+ points behind; a start spot 18+), so there is nothing to find */
export const obvious = (p) => grade(p, 1)?.cls === "blunder";
/** the day's puzzle: the day walks through the puzzles that are not obvious, in bank order (the server, api/src/lib/core.js dayIndex, walks the same list from
 *  api/grades.json: a puzzle whose second letter is x). A bank without any: the plain walk.
 *  w55 from day LEVELS.cut (17 Dec 2026) the BALANCED walk (walkOf): at most a third Hard, never two Hard days in a row; the days before keep the w48 walk.
 *  The letters are frozen (src/puzzles/levels.js = api/levels.json); a bank they don't fit (size or puzzle ids) keeps the w48 walk on both sides. */
export function dayIndex(day, list) {
  const ok = []; (list || []).forEach((p, i) => { if (!obvious(p)) ok.push(i); });
  if (!ok.length) return indexOf(day, (list || []).length);
  if (day >= LEVELS.cut && levelsFit(list)) { const W = walkOf(LEVELS.lv, ok); if (W.length) return W[indexOf(day - LEVELS.cut + 1, W.length)]; }
  return ok[indexOf(day, ok.length)];
}
let fitMemo = null;
const levelsFit = (list) => { if (fitMemo?.list !== list) fitMemo = { list, ok: list.length === LEVELS.n && srcHash(list) === LEVELS.h }; return fitMemo.ok; };
// ── the balanced walk: the SAME code as api/src/lib/core.js walkOf / srcHash (tests/puzzle-walk.mjs and api/test/core.test.js check day by day) ──
/** FNV-1a over the puzzle ids joined by commas, 8 hex digits */
export const srcHash = (list) => { let h = 0x811c9dc5; for (const ch of list.map((p) => p.src).join(",")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
/** the walk from the letters and the walkable puzzles (bank order): Easy and Medium in order, the Hard ones (h, then the engine-only z) spread evenly
 *  between them, at most one Hard per two others (the surplus z puzzles stay in practice) */
export function walkOf(lv, ok) {
  const E = ok.filter((i) => lv[i] === "e" || lv[i] === "m"), Hd = ok.filter((i) => lv[i] === "h").concat(ok.filter((i) => lv[i] === "z"));
  const H = Math.min(Hd.length, Math.floor(E.length / 2)), T = E.length + H, out = []; let e = 0, h = 0;
  for (let i = 0; i < T; i++) out.push(Math.floor(((i + 1) * H) / T) > Math.floor((i * H) / T) ? Hd[h++] : E[e++]);
  return out;
}

export const GOOD = new Set(["best", "good"]);

// ── storage (localStorage, every access in try/catch) ──
export const KEY = "colonist.puzzle.v1";
const ls = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (_) { return null; } };
export function loadAll() {
  try { const raw = ls()?.getItem(KEY); const d = raw ? JSON.parse(raw) : null; return d && typeof d === "object" && d.days ? d : { days: {}, practice: 0 }; } catch (_) { return { days: {}, practice: 0 }; }
}
function saveAll(d) { try { ls()?.setItem(KEY, JSON.stringify(d)); return true; } catch (_) { return false; } }
/** The answer of a day: { i (bank index), c (option), cls, loss, ts } or undefined. */
export const answerOf = (day) => loadAll().days[day];
/** Save the FIRST answer of a day (a second tap the same day changes nothing). Returns the saved answer. */
export function answer(day, rec) {
  const d = loadAll();
  if (!d.days[day]) { d.days[day] = { ...rec, ts: Date.now() }; saveAll(d); }
  return d.days[day];
}
export function countPractice() { const d = loadAll(); d.practice = (d.practice || 0) + 1; saveAll(d); return d.practice; }
/** { cur, best, played, won }: consecutive days with an answer (any grade), alive until the end of the day after the last one. won = Best or Good. */
export function streak(day = today()) {
  const days = loadAll().days, m = {};
  Object.keys(days).forEach((k) => { m[k] = { w: GOOD.has(days[k].cls) }; });
  return streakOf(m, day);
}

// ── v2.0.21 the Start trainer's boards: a compact layout per board (Island, Lake, Isthmus, Random shape) instead of the whole geometry ──
const SQ3 = Math.sqrt(3);
const r4 = (v) => Math.round(v * 1e4) / 1e4;
/** a game geometry -> { s: hex size, x, y: the first hex's centre, ax: [[q, r, lake?]] } (the hexes in the game's own order) */
export function packGeo(G) {
  const h0 = G.hexes[0];
  return { s: r4(G.hexSize), x: r4(h0.center.x), y: r4(h0.center.y), ax: G.hexes.map((h) => (h.lake ? [h.q, h.r, 1] : [h.q, h.r])) };
}
/** the compact layout -> the bank's geometry ({ hexSize, hexes: [{ id, sea, center, corners, lake }], nodes: [{ x, y }], edges: [{ nodes, hexIds }] }),
 *  built the way the game builds its board (src/game.js createBoardGeometry: corners at -30 + 60 k degrees, a node per rounded point, an edge per corner pair), so the ids match */
export function expandGeo(c) {
  const s = c.s, [q0, rr0] = c.ax[0], nodes = [], edges = [], hexes = [], nk = new Map(), ek = new Map();
  const node = (pt) => { const k = `${Math.round(pt.x * 10) / 10},${Math.round(pt.y * 10) / 10}`; if (!nk.has(k)) { nk.set(k, nodes.length); nodes.push({ x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 }); } return nk.get(k); };
  const edge = (a, b) => { const k = a < b ? `${a}:${b}` : `${b}:${a}`; if (!ek.has(k)) { ek.set(k, edges.length); edges.push({ nodes: [a, b], hexIds: [] }); } return ek.get(k); };
  c.ax.forEach(([q, r, lake], id) => {
    const center = { x: c.x + s * SQ3 * ((q - q0) + (r - rr0) / 2), y: c.y + s * 1.5 * (r - rr0) };
    const corners = []; for (let i = 0; i < 6; i++) { const a = ((60 * i - 30) * Math.PI) / 180; corners.push({ x: center.x + s * Math.cos(a), y: center.y + s * Math.sin(a) }); }
    const ids = corners.map(node);
    for (let i = 0; i < 6; i++) { const e = edges[edge(ids[i], ids[(i + 1) % 6])]; if (!e.hexIds.includes(id)) e.hexIds.push(id); }
    hexes.push({ id, sea: 0, center, corners, ...(lake ? { lake: 1 } : {}) });
  });
  return { hexSize: s, hexes, nodes, edges };
}

// ── v2.0.21 START TRAINER: set-up puzzles back to back from their own bank (src/puzzles/setup-bank.json, tools/puzzles/gen-setup.mjs). Practice only:
// it never reads or writes the days, the streak or the leaderboard (the Daily puzzle's bank.json and its indices stay as they are). ──
export const SETUP_URL = "./src/puzzles/setup-bank.json";
let setupP = null;
/** The set-up bank (fetched once): { v, names, geos: { key: compact layout }, list: [puzzle + m, g, pos] }. */
export function loadSetupBank(url = SETUP_URL) {
  if (!setupP) setupP = fetch(url).then((r) => { if (!r.ok) throw new Error("setup bank " + r.status); return r.json(); }).catch((e) => { setupP = null; throw e; });
  return setupP;
}
export const TKEY = "colonist.starttrainer.v1";
const blankT = () => ({ p1: { n: 0, best: 0, good: 0 }, p2: { n: 0, best: 0, good: 0 }, last: [] });
/** the trainer's own stats: per first / second spot { n, best, good } and the last 20 grades (1 = best or good) */
export function trainerStats() {
  try { const raw = ls()?.getItem(TKEY); const d = raw ? JSON.parse(raw) : null; return d && d.p1 && d.p2 ? { ...blankT(), ...d } : blankT(); } catch (_) { return blankT(); }
}
export function trainerCount(sn, cls) {
  const d = trainerStats(), k = sn === 2 ? "p2" : "p1";
  d[k].n += 1; if (cls === "best") d[k].best += 1; if (GOOD.has(cls)) d[k].good += 1;
  d.last = [...(d.last || []), GOOD.has(cls) ? 1 : 0].slice(-20);
  try { ls()?.setItem(TKEY, JSON.stringify(d)); } catch (_) { /* private mode: the session score still counts */ }
  return d;
}

// ── w55 the position of a puzzle as a game-shaped object (moved here from src/puzzle-board.js, which draws it): pure, so the difficulty can read the board ──
const RES = { w: "wood", b: "brick", s: "sheep", g: "wheat", o: "ore", d: "desert" };
/** the position of puzzle p as a game-shaped object the board renderer can draw (geometry, ports, pieces, robber) */
export function puzzleGame(bank, p) {
  const G = bank.geo, codes = String(p.h || "").split(" ");
  let li = 0;
  const hexes = G.hexes.map((h, id) => {
    const base = { id, center: { ...h.center }, corners: h.corners.map((c) => ({ ...c })), ...(h.lake ? { lake: true } : {}) }; // v2.0.21 the Lake map's lake (a desert drawn as water)
    if (h.sea) return { ...base, resource: "sea", number: 0 };
    const c = codes[li++] || "d";
    return { ...base, resource: RES[c[0]] || "desert", number: +c.slice(1) || 0 };
  });
  const nodes = G.nodes.map((n, id) => ({ id, x: n.x, y: n.y, owner: null, structure: null, adjacentHexes: [], edgeIds: [], neighbors: [], ports: [] }));
  const edges = G.edges.map((e, id) => ({ id, nodes: [...e.nodes], hexIds: [...(e.hexIds || [])], owner: null }));
  edges.forEach((e) => e.nodes.forEach((n, j) => {
    const nd = nodes[n]; nd.edgeIds.push(e.id);
    const o = e.nodes[1 - j]; if (!nd.neighbors.includes(o)) nd.neighbors.push(o);
    e.hexIds.forEach((h) => { if (!nd.adjacentHexes.includes(h)) nd.adjacentHexes.push(h); });
  }));
  hexes.forEach((h) => { h.nodes = []; h.edges = []; });
  edges.forEach((e) => e.hexIds.forEach((h) => { if (!hexes[h]) return; hexes[h].edges.push(e.id); e.nodes.forEach((n) => { if (!hexes[h].nodes.includes(n)) hexes[h].nodes.push(n); }); }));
  const xs = hexes.map((h) => h.center.x), ys = hexes.map((h) => h.center.y);
  const geometry = { hexSize: G.hexSize, centerX: (Math.min(...xs) + Math.max(...xs)) / 2, centerY: (Math.min(...ys) + Math.max(...ys)) / 2, hexes, nodes, edges };
  const ports = String(p.pt || "").split(" ").filter(Boolean).map((s) => { const m = /^(\d+)([a-z])$/.exec(s); return m ? { edgeId: +m[1], type: m[2] === "a" ? "any" : RES[m[2]] } : null; }).filter(Boolean);
  const seats = Math.max(4, (p.vp || []).length);
  (p.pc || []).forEach(([q, k, id]) => {
    if (k === "r" || k === "h") { const e = edges[id]; if (e) { e.owner = q; if (k === "h") e.ship = true; } return; }
    const n = nodes[id]; if (!n) return;
    n.owner = q; n.structure = k === "c" ? "city" : "settlement";
  });
  return {
    geometry, ports, sea: null, robberHexId: p.rb ?? null, players: Array.from({ length: seats }, (_, id) => ({ id })),
    isMobileLayout: true, gameGen: 0, highlightRoll: null, settings: p.m && p.m !== "island" && p.m !== "balanced" ? { board: p.m } : {}, mapShape: p.m === "shape" ? true : null, // v2.0.21 Start trainer maps winner: null, setupPhase: false, pendingAction: null, currentPlayer: null, confirmBuild: null,
    view: { scale: 1, offsetX: 0, offsetY: 0 }, pixelRatio: 1, ctx: null, boardWidth: 1, boardHeight: 1, _fitScale: 1,
    _legalPlacementSpots: () => null,
  };
}

