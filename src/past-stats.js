// w64 YOUR HIGHLIGHTS on Past games (Review tab): the fun numbers that were the leaderboard's "You" page (w62), now under "Your progress".
// Computed from this device's own game history (src/history.js metas), never from the server: they work offline and count every finished
// game against bots on this device (not pass & play). Streak, last 7 days, time played, toughest bot beaten, fastest win, best accuracy,
// your rival (the bot that beat you most, head to head), and wins per bot level. A tile with a game opens it (Review). w64 r2: a part of
// the "Your progress" card, 4 tiles and "Show all"; an icon and an accent per tile.
// Text: GLB_TX in src/leaderboard-text.js (EN + NL), so the block is data-i18n-skip. Styles: themes/post.css (.pxf-*).
import { GLB_TX } from "./leaderboard-text.js";
import { isNL } from "./i18n.js";
import { profileMini } from "./bot-profiles.js";
import { dayIdOf } from "./sim/index.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const GT = (k, vars) => { const v = GLB_TX[k] ? GLB_TX[k][isNL() ? 1 : 0] : k; return vars ? v.replace(/\{(\w+)\}/g, (_, x) => vars[x] ?? "") : v; };
const when = (t) => { try { return new Date(t).toLocaleDateString(isNL() ? "nl-NL" : "en-GB", { day: "numeric", month: "short" }); } catch (_) { return ""; } };
const CHEV = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>`;

/** w53 time played: "12 h 40 m" / "12 u 40 m" (minutes as two digits: "5 u 09 m"); under an hour "35 m"; unknown "–". */
// w68 one time format: compact in tables ("1u45" / "1h45", "35m"); spaced as a hero number and in tiles (fmtTime: "8 u 45 m")
export function fmtTimeC(ms) {
  if (ms == null || !Number.isFinite(+ms)) return "";
  const m = Math.round(+ms / 60e3), h = Math.floor(m / 60);
  return h ? `${h}${GT("hU")}${String(m % 60).padStart(2, "0")}` : `${m}m`;
}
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
  const long = gs.filter((m) => +m.ms >= 120e3).sort((a, b) => b.ms - a.ms || b.end - a.end)[0]; if (long && gs.length >= 2) S.long = { id: long.id, ms: +long.ms, turns: long.turns, won: long.result === "won" }; // w68 the longest game (time played is a headline of Your progress now)
  const acc = gs.filter((m) => m.acc != null && !m.prov && Number.isFinite(+m.acc)).sort((a, b) => b.acc - a.acc || b.end - a.end)[0]; if (acc) S.acc = { id: acc.id, acc: +acc.acc, end: acc.end };
  const lv = new Map(); for (const m of gs) { const k = top(m); if (!k) continue; const o = lv.get(k) || { k, n: 0, w: 0 }; o.n += 1; if (won(m)) o.w += 1; lv.set(k, o); }
  S.levels = gs.length >= 3 ? [...lv.values()].sort((a, b) => LV_ORDER.indexOf(a.k) - LV_ORDER.indexOf(b.k)).slice(-6) : [];
  const riv = new Map(); for (const m of gs) { if (won(m)) continue; const w = m.seats[m.winner]; if (w && !w.you && !w.custom && LV_ORDER.includes(w.prof)) riv.set(w.prof, (riv.get(w.prof) || 0) + 1); }
  const r = [...riv.entries()].sort((a, b) => b[1] - a[1] || LV_ORDER.indexOf(b[0]) - LV_ORDER.indexOf(a[0]))[0]; if (r && r[1] >= 2) { const met = gs.filter((m) => m.seats.some((x) => !x.you && !x.custom && x.prof === r[0])); S.rival = { k: r[0], n: r[1], w: met.filter(won).length, g: met.length }; } // w64 head to head: your wins in the games with it at the table, its wins over you
  return S;
}

// w64 an icon and an accent per tile (24-unit line icons, currentColor)
const SV = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  streak: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5 1-2 1-5 0-9Z" fill="currentColor"/></svg>`,
  week: SV(`<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`),
  long: SV(`<path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 4 5 4 8.5s-4 4.5-4 8.5M16 3.5c0 4-4 5-4 8.5s4 4.5 4 8.5"/>`),
  time: SV(`<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>`),
  tough: SV(`<path d="M7 4h10v4a5 5 0 0 1-10 0Z"/><path d="M7 6H4.5a2.5 2.5 0 0 0 3 3M17 6h2.5a2.5 2.5 0 0 1-3 3M12 13v4M8.5 20h7"/>`),
  fast: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2 5 13.5h6L10 22l9-12h-6.2Z" fill="currentColor"/></svg>`,
  acc: SV(`<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>`),
  rival: SV(`<path d="M4 4l9 9M4 4h4M4 4v4M20 4l-9 9M20 4h-4M20 4v4M7 15l-3 3 2 2 3-3M17 15l3 3-2 2-3-3"/>`),
};
const ACC = { streak: "#E8743B", week: "#1F8A8A", time: "#3E7CB1", long: "#3E7CB1", tough: "#C99A1E", fast: "#7A5BC4", acc: "#2E8B57", rival: "#C0392B" };
const MINUS = "−";

/** "Your highlights" for Past games, as a part of the "Your progress" card (or "" without a finished game against bots). The first 4 tiles,
 *  the rest behind "Show all" (`all`: shown). A tile with a game carries data-pxfgame; the toggle data-pxfall. */
export function pastStatsHtml(metas, now = Date.now(), { all = false } = {}) {
  const S = youStats(metas, now); if (!S) return "";
  const lv = (k) => GT("lv_" + k), tiles = [];
  const long = (v) => String(v).replace(/<[^>]*>/g, "").length > 10; // "Grootmeester", "Superexpert+": a size smaller, never broken mid-word
  const T = (k, h, v, s = "") => `<span class="pxf-top"><span class="pxf-ic">${IC[k]}</span><span class="pxf-h">${esc(h)}</span></span><b class="pxf-v${long(v) ? " l" : ""}">${v}</b>${s ? `<small class="pxf-s">${s}</small>` : ""}`;
  const tile = (k, id, inner, cls = "", label = "") => (id ? `<button type="button" class="pxf-t tap${cls}" style="--a:${ACC[k]}" data-pxf="${k}" data-pxfgame="${esc(id)}" aria-label="${esc(label)}${label ? ". " : ""}${esc(GT("stOpen"))}">${inner}${CHEV}</button>` : `<div class="pxf-t${cls}" style="--a:${ACC[k]}" data-pxf="${k}">${inner}</div>`);
  if (S.n >= 3) { const rec = S.cur > 0 && S.cur === S.best; tiles.push(tile("streak", null, T("streak", GT("stStreak"), S.cur ? esc(GT("stStreakV", { n: S.cur })) : esc(GT("stNoStreak")), rec ? `<span class="pxf-badge">${esc(GT("pxfRec"))}</span>` : esc(GT("stBest", { n: S.best }))), S.cur >= 3 ? " hot" : "")); }
  if (S.tough) { const v = esc(lv(S.tough.k)), su = `<span class="pxf-lvi">${profileMini(S.tough.k, 14)}</span>${esc(when(S.tough.end))}`; tiles.push(tile("tough", S.tough.id, T("tough", GT("stTough"), v, su), "", `${GT("stTough")}: ${lv(S.tough.k)}, ${when(S.tough.end)}`)); }
  if (S.rival) {
    const b = lv(S.rival.k); // head to head: you won w of the g games with it at the table; it beat you n times
    const v = `<span class="pxf-h2h"><span class="w">${S.rival.w}</span> – <span class="l">${S.rival.n}</span></span>`, su = `<span class="pxf-lvi">${profileMini(S.rival.k, 14)}</span>${esc(GT("pxfYou"))} · ${esc(b)}`; // "2 – 4" big (yours green, theirs red); "Jij · Meester" under it
    tiles.push(tile("rival", null, T("rival", GT("stRival"), v, su), " rival").replace('data-pxf="rival">', `data-pxf="rival" role="group" aria-label="${esc(GT("stRival"))}: ${esc(GT("pxfH2H", { w: S.rival.w, b, l: S.rival.n }))}">`));
  }
  if (S.acc) { const a = `${isNL() ? S.acc.acc.toFixed(1).replace(".", ",") : S.acc.acc.toFixed(1)}%`; tiles.push(tile("acc", S.acc.id, T("acc", GT("stAcc"), esc(a), esc(when(S.acc.end))), "", `${GT("stAcc")}: ${a}, ${when(S.acc.end)}`)); }
  if (S.fast) tiles.push(tile("fast", S.fast.id, T("fast", GT("stFast"), esc(fmtTime(S.fast.ms)), esc(GT("turnsN", { n: S.fast.turns | 0 }))), "", `${GT("stFast")}: ${fmtTime(S.fast.ms)}`));
  { const d = S.wk - S.pw, chip = d > 0 ? `+${d}` : d < 0 ? `${MINUS}${-d}` : "=";
    const v = `${esc(S.wk === 1 ? GT("games1") : GT("gamesN", { n: S.wk }))}<span class="pxf-d${d > 0 ? " up" : d < 0 ? " dn" : ""}" aria-label="${esc(d > 0 ? GT("stWeekUp", { d }) : d < 0 ? GT("stWeekDown", { d: -d }) : GT("stWeekSame"))}">${chip}</span>`;
    tiles.push(tile("week", null, T("week", GT("stWeek"), v, esc(GT("pxfWkD"))))); }
  if (S.long) tiles.push(tile("long", S.long.id, T("long", GT("stLong"), esc(fmtTime(S.long.ms)), esc(`${GT("turnsN", { n: S.long.turns | 0 })} \u00b7 ${GT(S.long.won ? "pxfWon" : "pxfLost")}`)), "", `${GT("stLong")}: ${fmtTime(S.long.ms)}`)); // w68 in place of Time played (a headline now)
  const FEW = 3; // fewer games than this against a level: its bar faded and striped
  const strip = S.levels.length ? `<div class="pxf-lvls"><p class="pxf-lh"><b>${esc(GT("stLevels"))}</b><small>${esc(GT("stLevelsSub"))}</small></p><ul class="pxf-strip">${S.levels.map((l) => { const p = Math.round((100 * l.w) / l.n), few = l.n < FEW; return `<li class="pxf-sb${few ? " few" : ""}" role="img" aria-label="${esc(lv(l.k))}: ${l.w}/${l.n}${few ? ", " + esc(GT("pxfFew")) : ""}"><span class="pxf-sb-k"><span class="pxf-lvi">${profileMini(l.k, 13)}</span><small>${esc(lv(l.k))}</small></span><span class="pxf-sb-c"><i style="width:${Math.max(3, p)}%"></i></span><b>${p}%</b><small class="pxf-sb-n">${l.w}/${l.n}</small></li>`; }).join("")}</ul>${S.levels.some((l) => l.n < FEW) ? `<p class="pxf-fewl"><i aria-hidden="true"></i>${esc(GT("pxfFewL", { n: FEW }))}</p>` : ""}</div>` : "";
  const more = tiles.length > 4 || !!strip, shown = all || !more ? tiles : tiles.slice(0, 4);
  const btn = more ? `<button type="button" class="pxf-more" data-pxfall aria-expanded="${all}" aria-controls="pxfBody">${esc(GT(all ? "pxfLess" : "pxfAll"))}<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${all ? "m6.5 14.5 5.5-5.5 5.5 5.5" : "m6.5 9.5 5.5 5.5 5.5-5.5"}"/></svg></button>` : "";
  return `<div class="pxf" role="group" aria-labelledby="pxfH" data-i18n-skip><h4 class="pxf-hd" id="pxfH">${esc(GT("pxfT"))}</h4><div class="pxf-tiles" id="pxfBody">${shown.join("")}</div>${all ? strip : ""}${btn}</div>`;
}
