// v2.0.16 DAILY PUZZLE, the pure part: one position from a real (bot) game, "find the best move". No DOM: it runs in the page and in Node.
// The positions and their scores are made ahead of time (tools/puzzles/gen.mjs + build.mjs: seeded bot games, the post-game review's Monte Carlo on every
// decision, only positions where the best move clearly beats the next one) and shipped as src/puzzles/bank.json, so the phone does no search.
//   the day -> the bank index (Amsterdam date, the same for everyone), grading a pick (the review's classes and limits), the streak, the storage.
import { dayIdOf, streakOf } from "./daily.js";
import { LIMITS, SETUP_LIMITS } from "./review/score.js";

export const BANK_URL = "./src/puzzles/bank.json";
let bankP = null;
/** The bank (fetched once): { v, geo, names, list: [puzzle] }. */
export function loadBank(url = BANK_URL) {
  if (!bankP) bankP = fetch(url).then((r) => { if (!r.ok) throw new Error("bank " + r.status); return r.json(); }).catch((e) => { bankP = null; throw e; });
  return bankP;
}
/** The bank index of a day: the bank is shuffled once at build time, the days walk through it in order (a new bank keeps the walk). */
export const indexOf = (day, n) => (n > 0 ? (((day - 1) % n) + n) % n : 0);
export const today = () => dayIdOf();

/** The grade of option ci of puzzle p: { cls: best | good | could | mistake | blunder, loss (whole win-chance points, ≥ 0), best: index of the best }. */
export function grade(p, ci) {
  const c = p.c || [], best = 0, pick = c[ci];
  if (!pick) return null;
  const loss = Math.max(0, c[best].w - pick.w); // in win-% points (the bank stores %)
  const lim = p.k === "setup" ? SETUP_LIMITS : LIMITS;
  const cls = ci === best ? "best" : lim.find(([at]) => loss < at)[1];
  return { cls, loss: Math.round(loss), best };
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
