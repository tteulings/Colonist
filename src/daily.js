// v1.99.5 DAILY PUZZLE, page side: the storage of the runs and records (localStorage, every access in try/catch) and the share link.
// The pure part (the day, the score, the code, the text) moved into the package (src/sim/rules/daily.js, lane R); this old path re-exports it.
export { DAILY_RULES, DAILY_TURN_LIMIT as TURN_LIMIT, DAILY_WIN_POINTS as WIN_POINTS, DAILY_TZ as TZ, dailyNowMs as nowMs, xmur3, dailyMulberry32 as mulberry32, amsterdam, dayIdOf, dateOfDay, dayIdOfDate, msToNextDay, seedOf, dayDef, DAY_SETTINGS, dayLook, kindOf, rankOf, compareDays as compare, streakOf, encodeDay as encode, decodeDay as decode, dayLabel, monthName, resultLine, shareText, DAILY_KEYS as KEYS } from "./sim/index.js";
import { DAILY_RULES, DAILY_TURN_LIMIT as TURN_LIMIT, DAILY_KEYS as KEYS } from "./sim/index.js";

export const dayLink = (code, base = "") => `${base || (typeof location !== "undefined" ? location.origin + location.pathname : "")}#dag=${code}`;

// ── storage ──
const ls = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (_) { return null; } };
const rd = (k) => { try { return ls()?.getItem(k) ?? null; } catch (_) { return null; } };
const wr = (k, v) => { try { ls()?.setItem(k, v); return true; } catch (_) { return false; } };
const jr = (k, fb) => { try { const r = rd(k); return r ? JSON.parse(r) : fb; } catch (_) { return fb; } };
/** { "328": { w, t, p, code, bot, pc, n, h, ts, rules } } */
export const loadDays = () => { const d = jr(KEYS.days, {}); return d && typeof d === "object" ? d : {}; };
export function saveDay(day, rec) { const d = loadDays(); d[day] = rec; wr(KEYS.days, JSON.stringify(d)); wr(KEYS.last, String(day)); return d; }
export function patchDay(day, patch) { const d = loadDays(); if (!d[day]) return null; d[day] = { ...d[day], ...patch }; wr(KEYS.days, JSON.stringify(d)); return d[day]; }
/** The saved run in short: { day, turn, rules, practice } or null (the full game state is in the same key, written by the game). */
export function loadRunMeta() {
  const raw = rd(KEYS.run); if (!raw) return null;
  try { const s = JSON.parse(raw); if (!s?.daily || s.winnerId != null) return null; return { day: s.daily.day, rules: s.daily.rules, turn: Math.min(TURN_LIMIT, s.turn || 1), startedAt: s.daily.startedAt || 0 }; } catch (_) { return null; }
}
export const clearRun = () => { try { ls()?.removeItem(KEYS.run); } catch (_) { /* private mode */ } };
export const introSeen = () => rd(KEYS.seen) === "1";
export const markIntroSeen = () => wr(KEYS.seen, "1");
export const loadBot = (day) => { const b = jr(KEYS.bot, {}); return b?.[`${DAILY_RULES}:${day}`]; };
export function saveBot(day, v) { const b = jr(KEYS.bot, {}); const keys = Object.keys(b); if (keys.length > 60) delete b[keys[0]]; b[`${DAILY_RULES}:${day}`] = v; wr(KEYS.bot, JSON.stringify(b)); }
/** Today's state for the cards: "open" | "busy" (a run on disk) | "done" (record) | "late" (a run from an earlier day) | "practice" (clock set back). */
export function stateOf(today, days = loadDays(), run = loadRunMeta()) {
  const last = Number(rd(KEYS.last)) || 0;
  if (days[today]) return "done";
  if (run && run.day === today) return "busy";
  if (run && run.day < today) return "late";
  if (last > today) return "practice";
  return "open";
}
