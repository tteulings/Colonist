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
