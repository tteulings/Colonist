// v2.0.26 THE MEASUREMENTS behind the why-verdict's concrete themes (src/review/verdict.js). Pure reads of the finished game and its review; no DOM, no engine, nothing guessed:
// every function returns null (the theme stays silent) when its data is missing. It REUSES the review's existing detectors:
//   moves    the review's decisions (post-model decide() output) with their kinds (coach-rules kindOfDecision, bestKindOf): what the review found the better move
//   board    the board replay of ai-mech (mechRaw, stateAt, reachOf, isLegal, robberLosses): free settlement spots, the points in reach, cards lost to the robber
//   hand     ai-strat stratOf (every seat, to compare): the turns that ended with 4+ cards and no new point, and the resource that was missing
//   stats    the game's stats digest (g._st): discards and the cards collected per resource
import { kindOfDecision, kindOf, bestKindOf, phaseLimits } from "./coach-rules.js";
import { mechRaw, stateAt, reachOf, isLegal, robberLosses, R5 } from "./ai-mech.js";
import { PIPS, PIECE_LIMITS, limitsOf } from "../sim/index.js";
import { stratOf, handLog, ptsByTurn } from "./ai-strat.js";
import { TH } from "./verdict.js";

const tryv = (f, d = null) => { try { const v = f(); return v === undefined ? d : v; } catch (_) { return d; } };
const PLAY = /^Play /i;

/** The move a weaker decision missed, by what the review found better: "city" | "settle" | "card" | "spend" | "road" | null (first match). */
export function missOf(d) {
  const pl = String(d?.x?.label || ""), bl = String(d?.x?.best?.label || ""); if (!bl) return null;
  const pk = kindOf(pl), bk = bestKindOf(bl);
  if (bk === "city" && pk !== "city") return "city";
  if (bk === "settlement" && pk !== "settlement") return "settle";
  if ((PLAY.test(bl) && !PLAY.test(pl)) || (bk === "card" && pk !== "card")) return "card";
  if (pk === "end" && bk !== "end") return "spend";
  if (pk === "road" && bk === "road") return "road";
  return null;
}
/** The move themes: per kind { n, cost, top } over the weaker moves (kinds could and err: never a close call, a set-up pick or an out-of-scope move), cost in whole % of win chance,
 *  scaled like the moves total (scale = the capped moves cost / the raw sum, <= 1) so a theme never costs more than the waterfall's moves row. */
export function moveThemes(ds, scale = 1) {
  const out = {}; if (!Array.isArray(ds)) return null; const k = Math.max(0, Math.min(1, scale));
  ds.forEach((d) => {
    const kd = kindOfDecision(d); if (kd !== "could" && kd !== "err") return;
    const t = missOf(d); if (!t || !(d.gp > 0)) return;
    const o = (out[t] ||= { n: 0, raw: 0, top: 0 }); o.n += 1; o.raw += d.gp; o.top = Math.max(o.top, d.gp * k);
  });
  Object.values(out).forEach((o) => { o.cost = Math.round(o.raw * k); o.top = Math.round(o.top); delete o.raw; });
  return out;
}

/** composed "turn": the weaker move (kinds could / err) that cost the most: { t (its turn), cost (scaled like moveThemes), pk (kind played), bk (kind of the better move), kind (missOf) } or null */
export function topMiss(ds, scale = 1) {
  if (!Array.isArray(ds)) return null; const k = Math.max(0, Math.min(1, scale));
  const d = ds.filter((x) => ["could", "err"].includes(kindOfDecision(x)) && x.gp > 0 && x.x?.best?.label).sort((a, b) => b.gp - a.gp || a.i - b.i)[0]; if (!d) return null;
  return { t: d.t ?? d.x?.t ?? null, cost: Math.round(d.gp * k), pk: kindOf(d.x.label), bk: bestKindOf(d.x.best.label), kind: missOf(d) };
}
/** composed "cold": the dice numbers seat q's buildings stood on at the end of the opening that came up at most TH.coldShare of the rolls expected over the whole game (>= TH.coldExp expected).
 *  dice: the stats digest's count per total, N: the rolls. { nums: [{ num, obs, exp }] (at most two, the most expected first), obs, exp (their sums, exp rounded) } or null */
export function coldDice(raw, dice, N, q) {
  if (!raw?.ev?.length || !dice || !(N > 0)) return null; const T = lastTurn(raw), st = stateAt(raw, Math.max(1, phaseLimits(T).opening[1])), on = new Set();
  st.own.forEach(([o], n) => { if (o === q) raw.nodes[n].hx.forEach((h) => { const x = raw.hexes[h]; if (x.num && R5.includes(x.res)) on.add(x.num); }); });
  const nums = [...on].map((num) => ({ num, obs: dice[num] ?? 0, exp: (N * (PIPS[num] || 0)) / 36 })).filter((x) => x.exp >= TH.coldExp && x.obs <= x.exp * TH.coldShare)
    .sort((a, b) => b.exp - a.exp || a.num - b.num).slice(0, 2).map((x) => ({ ...x, exp: Math.round(x.exp) }));
  return nums.length ? { nums, obs: nums.reduce((a, x) => a + x.obs, 0), exp: nums.reduce((a, x) => a + x.exp, 0) } : null;
}
/** composed "event" (v2.0.27): the single luck event of seat q's own list (the Luck tab's, g._lkList: rolls, steals, drawn cards) that moved its win chance most.
 *  list: [{ ev: { kind, roll }, w (share), own }], turnOf(ev) -> the turn or null. { t, w (whole %), kind: "dice" | "seven" | "steal" | "dev", roll (dice and seven) } or null */
export function luckEvent(list, turnOf) {
  if (!Array.isArray(list)) return null;
  const x = list.filter((e) => e?.own && e.ev && Number.isFinite(e.w)).sort((a, b) => Math.abs(b.w) - Math.abs(a.w) || (a.ev.s ?? 0) - (b.ev.s ?? 0))[0]; if (!x) return null;
  const t = tryv(() => turnOf(x.ev)), e = x.ev, kind = e.kind === "dice" ? (e.roll === 7 ? "seven" : "dice") : e.kind === "steal" || e.kind === "dev" ? e.kind : null;
  if (!kind || !Number.isFinite(t)) return null;
  return { t, w: Math.round(x.w * 100), kind, ...(e.kind === "dice" ? { roll: e.roll } : {}) };
}

const numbered = (raw, n) => raw.nodes[n].hx.some((h) => raw.hexes[h].num && R5.includes(raw.hexes[h].res));
/** free settlement spots (distance rule, on a numbered tile) within `roads` roads of seat q's network in state st */
export const freeSpots = (raw, st, q, roads) => { let c = 0; reachOf(raw, st, q, roads).forEach((_, n) => { if (isLegal(raw, st, n) && numbered(raw, n)) c += 1; }); return c; };
const piecesOf = (st, q) => { let s = 0, c = 0; st.own.forEach(([o, m]) => { if (o === q) { if (m === 2) c += 1; else s += 1; } }); return { s, c }; };
const lastTurn = (raw) => raw.ev.reduce((a, e) => Math.max(a, e[0]), 0);

/** boxed: { n: turns with no free spot within TH.boxRoads roads while a settlement was still left to place, T: turns }. */
export function boxedIn(raw, q, lim = PIECE_LIMITS) { // lim: the variant's pieces (w69; the island: 5 settlements)
  if (!raw?.ev?.length) return null; const T = lastTurn(raw); if (T < 1) return null;
  let n = 0; for (let t = 1; t <= T; t++) { const st = stateAt(raw, t); if (piecesOf(st, q).s >= lim.settlement) continue; if (!freeSpots(raw, st, q, TH.boxRoads)) n += 1; }
  return { n, T };
}
/** ceiling: the most points seat q could still reach on any turn of the end phase from the board: buildings + free spots within TH.ceilRoads roads (at most 5 settlements and 4 cities on the island, the variant's limits elsewhere,
 *  every building a city where pieces allow) + what it held besides buildings (awards, point cards). vp[t]: q's points at the end of turn t (the game's own record). { max, T }. */
export function ceilingOf(raw, q, vp, lim = PIECE_LIMITS) { // lim: the variant's pieces (w69; the island: 5 / 4)
  if (!raw?.ev?.length || !Array.isArray(vp)) return null; const T = lastTurn(raw), L = phaseLimits(T), [a, b] = L.end; if (b < a) return null;
  let max = -1;
  for (let t = a; t <= b; t++) {
    const st = stateAt(raw, t), { s, c } = piecesOf(st, q), held = (vp[t] ?? vp[vp.length - 1] ?? 0) - s - 2 * c;
    const B = s + c + Math.min(freeSpots(raw, st, q, TH.ceilRoads), lim.settlement - s), pts = Math.min(B, lim.settlement + lim.city) + Math.min(lim.city, B) + Math.max(0, held);
    max = Math.max(max, pts);
  }
  return max < 0 ? null : { max, T };
}
/** robbed: { n: cards stolen from seat q or blocked on its tiles over the game, next: the most of any other seat } */
export function robbedOf(raw, n, q) {
  if (!raw?.ev?.length) return null; const T = lastTurn(raw), per = Array(n).fill(0);
  for (let t = 1; t <= T; t++) for (let p = 0; p < n; p++) { const r = robberLosses(raw, t, p); per[p] += r.cards + r.stolen; }
  return { n: per[q], next: Math.max(0, ...per.filter((_, p) => p !== q)) };
}
/** scarce: the resource seat q collected least of: { res, n, other (the most any other seat collected of it), T } (the stats digest's production per resource) */
export function scarceOf(st, q, T) {
  const pr = st?.prod; if (!pr?.[q]) return null; let best = null;
  R5.forEach((r, i) => { const n = pr[q][i] ?? 0, other = Math.max(0, ...pr.map((row, p) => (p === q ? 0 : row?.[i] ?? 0))); if (!best || n < best.n || (n === best.n && other > best.other)) best = { res: r, n, other, T }; });
  return best;
}

/** Everything the concrete themes read, for seat q of game g with its post-model m. scale: the moves' cap scale (costOf: moves / raw). Missing parts are null. */
export function measureThemes(g, m, { scale = 1 } = {}) {
  const q = m.pid, st = g._st, raw = tryv(() => g._ldRaw?.()) || tryv(() => mechRaw(g)), vp = tryv(() => ptsByTurn(handLog(g), q));
  const T = raw?.ev?.length ? lastTurn(raw) : null;
  const n = g.players.length, sks = Array.from({ length: n }, (_, p) => tryv(() => stratOf(g, p, null))), sk = sks[q], other = (f) => Math.max(0, ...sks.map((x, p) => (p === q || !x ? 0 : f(x, p))));
  return {
    mv: tryv(() => moveThemes(m.ds, scale)),
    box: tryv(() => boxedIn(raw, q, limitsOf(g))),
    ceil: tryv(() => ceilingOf(raw, q, vp, limitsOf(g))),
    stuck: sk ? { n: sk.idleN, T: sk.turns, res: sk.waitRes || null, next: other((x) => x.idleN) } : null,
    disc: tryv(() => (Number.isFinite(st.discarded[q]) ? { n: st.discarded[q], next: Math.max(0, ...st.discarded.filter((_, p) => p !== q)) } : null)),
    rob: tryv(() => robbedOf(raw, n, q)),
    scarce: T ? tryv(() => scarceOf(st, q, T)) : null,
    top: tryv(() => topMiss(m.ds, scale)),
    cold: tryv(() => coldDice(raw, st.dice, st.rolls ?? st.N, q)),
    ev: tryv(() => (g.isRush?.() ? null : luckEvent(g._lkList(q), (e) => { const w = /^T(\d+)$/.exec(g._lkWhen(e)); return w ? +w[1] : null; }))),
  };
}
