// w64 YOUR HIGHLIGHTS on Past games (Review tab): the fun numbers that were the leaderboard's "You" page (w62), now under "Your progress".
// Computed from this device's own game history (src/history.js metas), never from the server: they work offline and count every finished
// game against bots on this device (not pass & play). Streak, last 7 days, time played, toughest bot beaten, fastest win, best accuracy,
// your rival (the bot that beat you most), and wins per strongest bot. A tile with a game opens it (Review).
// Text: GLB_TX in src/leaderboard-text.js (EN + NL), so the block is data-i18n-skip. Styles: themes/post.css (.pxf-*).
import { GLB_TX } from "./leaderboard-text.js";
import { isNL } from "./i18n.js";
import { profileMini } from "./bot-profiles.js";
import { dayIdOf } from "./sim/index.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const GT = (k, vars) => { const v = GLB_TX[k] ? GLB_TX[k][isNL() ? 1 : 0] : k; return vars ? v.replace(/\{(\w+)\}/g, (_, x) => vars[x] ?? "") : v; };
const when = (t) => { try { return new Date(t).toLocaleDateString(isNL() ? "nl-NL" : "en-GB", { day: "numeric", month: "short" }); } catch (_) { return ""; } };
const CHEV = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>`;
const FLAME = `<svg class="pxf-flame" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5 1-2 1-5 0-9Z" fill="#E8743B" stroke="#9A3A0B" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const UP = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2.5 10 8.5H2Z" fill="currentColor"/></svg>`, DN = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 9.5 2 3.5h8Z" fill="currentColor"/></svg>`;

/** w53 time played: "12 h 40 m" / "12 u 40 m" (minutes as two digits: "5 u 09 m"); under an hour "35 m"; unknown "–". */
export function fmtTime(ms) {
  if (ms == null || !Number.isFinite(+ms)) return "–";
  const m = Math.round(+ms / 60e3), h = Math.floor(m / 60);
  return h ? `${h} ${GT("hU")} ${String(m % 60).padStart(2, "0")} m` : `${m} m`;
}

// bot levels from weak to strong (the measured ratings, src/bot-stats.js RATING); "custom" has no place on it
const LV_ORDER = ["simple", "beginner", "intermediate", "shark", "trader", "builder", "expert", "master", "super", "superplus", "grandmaster"];
/** w62 your numbers from Past games (finished games against bots with you at the table, not pass & play), or null when there are none. */
export function youStats(metas, now) {
  const gs = (metas || []).filter((m) => m && !m.hot && m.me != null && (m.result === "won" || m.result === "lost") && Array.isArray(m.seats) && m.end).sort((a, b) => a.end - b.end);
  if (!gs.length) return null;
  const won = (m) => m.result === "won", bots = (m) => m.seats.filter((x) => !x.you && !x.custom && LV_ORDER.includes(x.prof));
  const top = (m) => bots(m).map((x) => x.prof).sort((a, b) => LV_ORDER.indexOf(b) - LV_ORDER.indexOf(a))[0] || null;
  let cur = 0, best = 0, run = 0; for (const m of gs) { run = won(m) ? run + 1 : 0; best = Math.max(best, run); } cur = run;
  const wins = gs.filter(won), S = { n: gs.length, wins: wins.length, winP: Math.round((100 * wins.length) / gs.length), cur, best };
  const td = dayIdOf(now), ago = (m) => td - dayIdOf(m.end); // the leaderboard's 7 days: today and the 6 days before (Amsterdam days)
  S.wk = gs.filter((m) => ago(m) >= 0 && ago(m) < 7).length; S.pw = gs.filter((m) => ago(m) >= 7 && ago(m) < 14).length;
  S.ms = gs.reduce((a, m) => a + (+m.ms || 0), 0);
  const tough = wins.map((m) => ({ m, k: top(m) })).filter((x) => x.k).sort((a, b) => LV_ORDER.indexOf(b.k) - LV_ORDER.indexOf(a.k) || b.m.end - a.m.end)[0];
  if (tough) S.tough = { id: tough.m.id, k: tough.k, end: tough.m.end };
  const fast = wins.filter((m) => +m.ms >= 120e3).sort((a, b) => a.ms - b.ms)[0]; if (fast && wins.length >= 2) S.fast = { id: fast.id, ms: fast.ms, turns: fast.turns };
  const acc = gs.filter((m) => m.acc != null && !m.prov && Number.isFinite(+m.acc)).sort((a, b) => b.acc - a.acc || b.end - a.end)[0]; if (acc) S.acc = { id: acc.id, acc: +acc.acc, end: acc.end };
  const lv = new Map(); for (const m of gs) { const k = top(m); if (!k) continue; const o = lv.get(k) || { k, n: 0, w: 0 }; o.n += 1; if (won(m)) o.w += 1; lv.set(k, o); }
  S.levels = gs.length >= 3 ? [...lv.values()].sort((a, b) => LV_ORDER.indexOf(a.k) - LV_ORDER.indexOf(b.k)).slice(-6) : [];
  const riv = new Map(); for (const m of gs) { if (won(m)) continue; const w = m.seats[m.winner]; if (w && !w.you && !w.custom && LV_ORDER.includes(w.prof)) riv.set(w.prof, (riv.get(w.prof) || 0) + 1); }
  const r = [...riv.entries()].sort((a, b) => b[1] - a[1] || LV_ORDER.indexOf(b[0]) - LV_ORDER.indexOf(a[0]))[0]; if (r && r[1] >= 2) S.rival = { k: r[0], n: r[1] };
  return S;
}

/** The "Your highlights" card for Past games (or "" without a finished game against bots). A tile with a game carries data-pxfgame. */
export function pastStatsHtml(metas, now = Date.now()) {
  const S = youStats(metas, now); if (!S) return "";
  const lv = (k) => GT("lv_" + k), tiles = [];
  const long = (v) => String(v).replace(/<[^>]*>/g, "").length > 10; // "Grootmeester", "Superexpert+": a size smaller, never broken mid-word
  const T = (h, v, s = "") => `<span class="pxf-h">${esc(h)}</span><b class="pxf-v${long(v) ? " l" : ""}">${v}</b>${s ? `<small class="pxf-s">${s}</small>` : ""}`;
  const tile = (id, inner, cls = "") => (id ? `<button type="button" class="pxf-t tap${cls}" data-pxfgame="${esc(id)}" aria-label="${esc(GT("stOpen"))}">${inner}${CHEV}</button>` : `<div class="pxf-t${cls}">${inner}</div>`);
  if (S.n >= 3) tiles.push(tile(null, T(GT("stStreak"), S.cur ? `${FLAME}${esc(GT("stStreakV", { n: S.cur }))}` : esc(GT("stNoStreak")), esc(GT("stBest", { n: S.best }))), S.cur >= 3 ? " hot" : ""));
  const dW = S.wk - S.pw;
  tiles.push(tile(null, T(GT("stWeek"), esc(S.wk === 1 ? GT("games1") : GT("gamesN", { n: S.wk })), `${dW > 0 ? `<span class="up">${UP}</span>` : dW < 0 ? `<span class="dn">${DN}</span>` : ""}<span>${esc(dW > 0 ? GT("stWeekUp", { d: dW }) : dW < 0 ? GT("stWeekDown", { d: -dW }) : GT("stWeekSame"))}</span>`)));
  tiles.push(tile(null, T(GT("stTime"), esc(fmtTime(S.ms)), esc(S.n === 1 ? GT("games1") : GT("gamesN", { n: S.n })))));
  if (S.tough) tiles.push(tile(S.tough.id, T(GT("stTough"), esc(lv(S.tough.k)), `<span class="pxf-lvi">${profileMini(S.tough.k, 14)}</span>${esc(when(S.tough.end))}`)));
  if (S.fast) tiles.push(tile(S.fast.id, T(GT("stFast"), esc(fmtTime(S.fast.ms)), esc(GT("turnsN", { n: S.fast.turns | 0 })))));
  if (S.acc) tiles.push(tile(S.acc.id, T(GT("stAcc"), `${esc(isNL() ? S.acc.acc.toFixed(1).replace(".", ",") : S.acc.acc.toFixed(1))}%`, esc(when(S.acc.end)))));
  if (S.rival) tiles.push(tile(null, T(GT("stRival"), esc(lv(S.rival.k)), `<span class="pxf-lvi">${profileMini(S.rival.k, 14)}</span>${esc(GT("stRivalV", { n: S.rival.n }))}`), " rival"));
  const strip = S.levels.length ? `<div class="pxf-lvls"><p class="pxf-lh"><b>${esc(GT("stLevels"))}</b><small>${esc(GT("stLevelsSub"))}</small></p><ul class="pxf-strip">${S.levels.map((l) => { const p = Math.round((100 * l.w) / l.n); return `<li class="pxf-sb" role="img" aria-label="${esc(lv(l.k))}: ${l.w}/${l.n}"><span class="pxf-sb-k"><span class="pxf-lvi">${profileMini(l.k, 13)}</span><small>${esc(lv(l.k))}</small></span><span class="pxf-sb-c"><i style="width:${Math.max(3, p)}%"></i></span><b>${p}%</b><small class="pxf-sb-n">${l.w}/${l.n}</small></li>`; }).join("")}</ul></div>` : "";
  return `<section class="px-card rv-card pxf" aria-labelledby="pxfH" data-i18n-skip><div class="rv-gt"><b id="pxfH">${esc(GT("pxfT"))}</b></div><div class="pxf-tiles">${tiles.join("")}</div>${strip}</section>`;
}
