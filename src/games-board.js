// w48 GAMES LEADERBOARD (client). Off when the API address is empty (src/leaderboard-config.js): then nothing here shows and nothing is sent.
//   - opt-in: nothing is sent until you press Join on the board. Then, after each game you finish against bots (not pass & play, not the Lab),
//     a SUMMARY is sent: date, mode, players, bot levels, your points, won/lost, accuracy (once the review is final). No moves, no replay.
//     The history (src/history.js) fires "colonist:gameSaved" with the game's entry; offline: queued in localStorage and sent later.
//   - identity: the same device id as the Daily puzzle board (localStorage "colonist.lb.v1", X-Device-Id). Joining makes a games identity on the
//     server and shows a RECOVERY CODE once (kept on this phone to show again); "Enter your code" on another phone links that phone to it.
//   - the nickname is the Daily puzzle nickname (one name on both boards).
//   - backfill: w54 automatic (no box): joining also sends the summaries of the finished games already in Past games (the newest 100 of the last
//     400 days, 2+ min), once per account; someone who joined before w54 and never backfilled (games/me says backfill: true) is sent them once
//     on the next app start or board open. The (i) says so.
//   - w57 the board is made at the app start (src/game.js boot), so its listener is up also after a reload straight back into a game; a
//     catch-up (start, board open, back online) sends the finished games of the last 3 days that never reached the server. A refusal (400,
//     429 day_cap) is kept with its reason (the last 5) and Settings says it in a line; a 403 says "Signed out on this phone".
//   - boards: Played / Time / Win % / Accuracy × All / Classic / Rush / Seafarers × All time / Month / Week / Today (w54: a period row, All time
//     first and the default; only a chosen period is remembered). Self-reported: said behind the (i) of the title row. An empty period says
//     which ("Nobody played today yet") and, when you are joined, your all-time place ("Today: no games yet. All time: #1 · 4 games"), with
//     one tap to All time; "not on it yet" only when you have no games at all.
//   - Settings: status, recovery code (show, new, new + sign out other phones), remove me.
//   - w53 a one-time name prompt on Home (maybePrompt): once per phone, also once for everyone who had the app before; Skip is remembered
//     (localStorage "colonist.lbname.v1"); joining there is the same join as on the board (with the backfill) and shows the code right after.
// Server: api/src/lib/games.js. Text: GLB_TX in src/leaderboard-text.js (EN + NL); the screens are data-i18n-skip. Styles: themes/daily.css (.glb-*).
import * as CFG from "./leaderboard-config.js";
import { GLB_TX } from "./leaderboard-text.js";
import { isNL } from "./i18n.js";
import { oicon } from "./ui-icons.js";
import * as LB from "./leaderboard.js";
import { profileMini } from "./bot-profiles.js";
import { dayIdOf } from "./sim/index.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const GT = (k, vars) => { const v = GLB_TX[k] ? GLB_TX[k][isNL() ? 1 : 0] : k; return vars ? v.replace(/\{(\w+)\}/g, (_, x) => vars[x] ?? "") : v; };
const NICK_RE = /^[\p{L}\p{N} _-]{2,16}$/u;
const tidy = (s) => String(s || "").normalize("NFC").trim().replace(/\s+/g, " ");
const BACK = `<svg viewBox="0 0 24 24" aria-hidden="true" class="ic" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5 7.5 12l7 7"/></svg>`;
const INFO = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/></svg>`;
const XS = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M7 7l10 10M17 7 7 17"/></svg>`;
const DOWN = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6.5 9.5 5.5 5.5 5.5-5.5"/></svg>`;
const say = async (text) => { try { (await import("./toast.js")).toast?.({ text, icon: "check" }); } catch (_) {} };
const CHEV = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>`;

// ── storage ──
export const GKEY = "colonist.glb.v1";
const ls = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (_) { return null; } };
function load() { try { const d = JSON.parse(ls()?.getItem(GKEY) || "null"); if (d && typeof d === "object") return { queue: [], sent: {}, ...d }; } catch (_) {} return { queue: [], sent: {} }; }
function save(d) { try { const ids = Object.keys(d.sent || {}); if (ids.length > 400) for (const k of ids.slice(0, ids.length - 400)) delete d.sent[k]; ls()?.setItem(GKEY, JSON.stringify(d)); } catch (_) {} }
const device = () => (LB.lbDevice ? LB.lbDevice() : null);
const req = (m, p, b) => (LB.lbReq ? LB.lbReq(m, p, b) : Promise.resolve({ status: 0, body: {} }));
// w53 the one-time name prompt: "joined" / "skip" once answered (absent: not asked yet, also for everyone who had the app before)
export const ASK_KEY = "colonist.lbname.v1";
const askState = () => { try { return ls()?.getItem(ASK_KEY) || ""; } catch (_) { return ""; } };
function setAsk(v) { try { ls()?.setItem(ASK_KEY, v); } catch (_) {} }
const puzzleData = () => { try { return JSON.parse(ls()?.getItem(LB.KEY || "colonist.lb.v1") || "null"); } catch (_) { return null; } };
const puzzleNick = () => { try { return JSON.parse(ls()?.getItem(LB.KEY || "colonist.lb.v1") || "null")?.nick || ""; } catch (_) { return ""; } };

/** The summary the server takes for one Past-games entry, or null (pass & play, a table game, no seat of yours). Nothing else leaves the phone. */
export function summaryOf(m) {
  if (!m || m.hot || m.me == null || (m.result !== "won" && m.result !== "lost") || !Array.isArray(m.seats) || !m.id) return null;
  const you = m.seats.find((s) => s.you); if (!you) return null;
  const mode = m.board === "double" ? "big" : /sea/.test(String(m.board || "")) ? "seafarers" : m.mode === "rush" ? "rush" : "classic"; // w51 the Big board: its own mode
  if (mode === "big" && !bigOn()) return null; // not sent until the server knows the mode (src/leaderboard-config.js GAMES_BIG)
  const g = { id: String(m.id), end: m.end, mode, n: m.seats.length, bots: m.seats.filter((s) => !s.you).map((s) => (s.custom ? "custom" : s.prof || "custom")), pts: m.pts, vp: you.vp | 0, won: m.result === "won", ms: Math.round(m.ms || 0), turns: m.turns | 0 };
  if (m.acc != null && !m.prov && Number.isFinite(+m.acc)) g.acc = Math.round(m.acc * 10) / 10; // only a final review's accuracy
  { const wi = m.seats[m.winner], ahead = m.seats.filter((s, i) => !s.you && ((s.vp | 0) > g.vp || s === wi)).length; g.place = g.won ? 1 : Math.min(g.n, Math.max(2, 1 + ahead)); } // w62 your place (the points' place bonus); a server from before w62 ignores it
  return g;
}

const LIVE_AGE = 3 * 864e5, CATCHUP_MS = 2500; // w57 the server takes a live game up to 3 days old (api/src/lib/games.js LIVE_AGE); catch-up a moment after the start
const WHY = ["too_fast", "too_old", "day_cap", "bad_duration", "bad_turns", "bad_end", "bad_points", "bad_players", "bad_mode"];
/** w57 a refusal's reason as a short phrase ("played too fast"); anything else: "not accepted". */
const whyText = (w) => GT(WHY.includes(w) ? "why_" + w : "why_other");
// w62 the pages you swipe through (default: 7 days); a page = a server board (scope + sort) or "you" (from this phone's Past games)
export const PAGES = [{ k: "week", scope: "7d", sort: "points", t: "pgWeek", sh: "shWeek", per: "perWeek", ic: "clock" }, { k: "all", scope: "all", sort: "points", t: "pgAll", sh: "shAll", per: "perAll", ic: "trophy" }, { k: "acc", scope: "all", sort: "acc", t: "pgAcc", sh: "shAcc", per: "perAcc", ic: "target" }, { k: "played", scope: "all", sort: "games", t: "pgPlayed", sh: "shPlayed", per: "perPlayed", ic: "dice" }, { k: "you", t: "pgYou", sh: "shYou", ic: "bars" }]; // r2: Most played is all time;
const SW_SLOP = 10, SW_DIST = 0.25, SW_FLING = 0.4, SW_RUBBER = 0.3, SW_MS = 200, SW_EASE = "cubic-bezier(.2,.8,.3,1)"; // = src/post-install.js
const MOMENT_MS = 2 * 864e5;
const reduced = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (_) { return false; } };
const UP = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2.5 10 8.5H2Z" fill="currentColor"/></svg>`, DN = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 9.5 2 3.5h8Z" fill="currentColor"/></svg>`;
const CUP = `<svg class="glb-cupi" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v5a5 5 0 0 1-10 0Z" fill="#F2C94C" stroke="#9A6B00" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 5H4.5a2.5 2.5 0 0 0 3 3.6M17 5h2.5a2.5 2.5 0 0 1-3 3.6" fill="none" stroke="#9A6B00" stroke-width="1.6" stroke-linecap="round"/><path d="M12 13v4M8.5 20.5h7l-1-3.5h-5Z" fill="#E3B544" stroke="#9A6B00" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const CROWN = `<svg viewBox="0 0 32 20" aria-hidden="true"><path d="M3 17 1.5 4.5l8 6L16 1l6.5 9.5 8-6L29 17Z" fill="#F2C94C" stroke="#9A6B00" stroke-width="1.6" stroke-linejoin="round"/><circle cx="16" cy="12" r="2" fill="#C0392B"/></svg>`;
const FLAME = `<svg class="glb-flame" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5 1-2 1-5 0-9Z" fill="#E8743B" stroke="#9A3A0B" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const DOTS = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="18.5" cy="12" r="2" fill="currentColor"/></svg>`;
// an initial disc per name: one of 8 colours (picked from the name, the same on every phone), white text
const AV_C = ["#2E7D6B", "#B5562B", "#5A62B8", "#9B4F96", "#3E7CB1", "#7A8B2F", "#B8455B", "#6D5A45"];
const avC = (n) => { let h = 0; for (const ch of String(n || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0; return AV_C[h % AV_C.length]; };
function avatar(nick, me = false, big = false) { const c = [...String(nick || "?").trim()][0] || "?"; return `<span class="glb-av${big ? " glb-av-l" : ""}${me ? " me" : ""}" style="--av:${avC(nick)}" aria-hidden="true">${esc(c.toLocaleUpperCase())}</span>`; }
const when = (t) => { try { return new Date(t).toLocaleDateString(isNL() ? "nl-NL" : "en-GB", { day: "numeric", month: "short" }); } catch (_) { return ""; } };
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
  const td = dayIdOf(now), ago = (m) => td - dayIdOf(m.end); // r3 the server's 7 days: today and the 6 days before (Amsterdam days), so the tile and the board count the same period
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
const bigOn = () => CFG.GAMES_BIG === true;
const MODES_ALL = ["all", "classic", "rush", "seafarers", "big"], MODES = { includes: (k) => modesOn().includes(k) };
const modesOn = () => MODES_ALL.filter((k) => k !== "big" || bigOn()); // w51 "big" (Roar Special) only once the server takes it
const PICK_T = { mode: { all: "pmAll", classic: "mClassic", rush: "mRush", seafarers: "mSea", big: "mBig" }, scope: { today: "pToday", week: "pWeek", month: "pMonth", all: "pAll" } };
const MODE_T = { all: "mAll", classic: "mClassic", rush: "mRush", seafarers: "mSea", big: "mBig" }, SORT_T = { games: "sGames", time: "sTime", win: "sWin", acc: "sAcc" };
/** w53 time played: "12 h 40 m" / "12 u 40 m" (minutes as two digits: "5 u 09 m"); under an hour "35 m"; unknown (a row from before the server summed it) "–". */
export function fmtTime(ms) {
  if (ms == null || !Number.isFinite(+ms)) return "–";
  const m = Math.round(+ms / 60e3), h = Math.floor(m / 60);
  return h ? `${h} ${GT("hU")} ${String(m % 60).padStart(2, "0")} m` : `${m} m`; // w53 "5 u 09 m": the "u"/"h" lines up down the column
}

export class GamesBoard {
  constructor() {
    this.cache = {}; this.state = {}; this.el = null; this.view = "board"; this.busy = null; this.game = null; this.me = null;
    const v = (() => { try { return JSON.parse(ls()?.getItem("colonist.glb.view") || "null") || {}; } catch (_) { return {}; } })();
    this.mode = MODES.includes(v.mode) ? v.mode : "all"; this.page = "week"; this.alt = {}; // w62 always opens on 7 days (points); only the mode is remembered
    // w57 one listener per page, whoever makes the board first (the app start, see boot()): a game that ends after a reload straight back
    // into it (no Home in between) is still sent
    if (typeof document !== "undefined" && !document.__glbListen) {
      try { document.__glbListen = true; document.addEventListener("colonist:gameSaved", (e) => gamesBoard().afterGame(e.detail)); addEventListener("online", () => gamesBoard().catchUp()); } catch (_) {}
    }
  }
  /** w57 the app start (src/game.js), Home or not: the listener above is up from now on, and once Past games are read, the games of the last
   *  3 days that never reached the server are sent (catchUp). A backfill owed from before w54 goes first (once, as refreshLink does it). */
  boot(game) {
    if (game && !this.game) this.game = game;
    if (this._booted || typeof document === "undefined") return; this._booted = true;
    const H = this.game?.hist; if (!this.on() || !H) return;
    Promise.resolve().then(() => H.open()).catch(() => {}).then(() => setTimeout(async () => {
      try { if (this.joined() && !load().bf && !this._bfCheck) { this._bfCheck = true; await this.sync(); } } catch (_) {}
      this.catchUp();
    }, CATCHUP_MS));
  }
  on() { return CFG.GAMES_ON !== false && !!CFG.lbApi(); }
  data() { return load(); }
  /** Joined here, and still the same device id (the Daily puzzle's "Remove me" makes a new one: then this phone is signed out). */
  joined() { const d = load(); return !!d.joined && d.dev === device(); }

  // ── sending ──
  /** A game was saved in Past games (at game over, and again when its review moves on). */
  afterGame(m) {
    if (!this.on() || !this.joined()) return;
    const g = summaryOf(m); if (!g || g.ms < 120e3) return;
    const d = load(), was = d.sent[g.id] || 0;
    if (was === 2 || (was === 1 && g.acc == null)) return; // sent, and nothing new (only an accuracy may follow)
    d.queue = d.queue.filter((x) => x.id !== g.id).concat([g]).slice(-60); save(d);
    this.flush();
  }
  /** w57 catch up: the finished games in Past games of the last 3 days (the server takes a live game up to LIVE_AGE old) that never reached
   *  the server (a game-over event that nobody heard, say), queued and sent. Only once the backfill is done (it covers everything before). */
  catchUp() {
    if (!this.on() || !this.joined()) return Promise.resolve();
    const H = this.game?.hist;
    if (!load().bf || !H || this._cuBusy) return this.flush();
    this._cuBusy = true;
    return Promise.resolve().then(() => H.open()).catch(() => {}).then(() => {
      const d = load(), now = Date.now(), from = now - LIVE_AGE + 3600e3, add = [];
      for (const m of H.metas || []) {
        const g = summaryOf(m); if (!g || g.ms < 120e3 || !(g.end > from) || g.end > now + 300e3) continue;
        const was = d.sent[g.id] || 0;
        if (was === 2 || (was === 1 && g.acc == null)) continue; // the rule of afterGame
        if (d.queue.some((x) => x.id === g.id && (x.acc ?? null) === (g.acc ?? null))) continue;
        add.push(g);
      }
      if (add.length) { const ids = new Set(add.map((g) => g.id)); d.queue = d.queue.filter((x) => !ids.has(x.id)).concat(add.sort((a, b) => a.end - b.end)).slice(-60); save(d); }
    }).finally(() => { this._cuBusy = false; }).then(() => this.flush());
  }
  /** Send the queue. Keeps a game on a network error / 5xx / 429 slow_down; drops it on a refusal. */
  flush() {
    if (!this.on() || !this.joined()) return Promise.resolve();
    if (this.busy) return this.busy;
    this.busy = (async () => {
      let sentOne = false; const tried = new Set(); // a game queued while this runs (its accuracy, say) is sent in the same run
      for (let g; (g = load().queue.find((x) => !tried.has(x.id + ":" + (x.acc ?? "")))); ) {
        tried.add(g.id + ":" + (g.acc ?? ""));
        const r = await req("POST", "games/result", { game: g });
        if (r.status === 0 || r.status >= 500 || r.status === 404 || (r.status === 429 && r.body.error !== "day_cap")) break; // 404: the server has no games routes (yet / rolled back): keep
        const d = load(); d.queue = d.queue.filter((x) => x.id !== g.id);
        if (r.status === 403) { d.joined = false; d.signedOut = true; d.queue = []; save(d); break; } // signed out from another phone
        if (r.status === 400 || r.status === 429) d.refused = (d.refused || []).filter((x) => x.id !== g.id).concat([{ id: g.id, why: String(r.body?.error || r.body?.why || "").slice(0, 32), at: Date.now() }]).slice(-5); // w57 why it does not count (Settings says so)
        d.sent[g.id] = r.status === 200 ? (g.acc != null ? 2 : 1) : 2;
        if (r.status === 200 && !r.body.dup) { d.games = (d.games | 0) + 1; sentOne = true; }
        const gp = r.status !== 200 ? 0 : !r.body.dup ? r.body.gp | 0 : r.body.accSet ? r.body.gpAdd | 0 : 0; // w62 the points this report earned (a server from before w62 says nothing)
        if (gp > 0 && g.end > Date.now() - 864e5) { d.moment = { gp: (d.moment?.gp | 0) + gp, snap: d.moment ? d.moment.snap : d.snap || null, at: Date.now() }; if (r.body.accSet) sentOne = true; }
        save(d);
      }
      if (sentOne) { this.cache = {}; this.alt = {}; this.refreshLink(true); } // the Play card's "This week: #5 · 6 games" (w57 the boards only refetched when a game went in: a catch-up with nothing to send leaves the open board alone)
    })().finally(() => { this.busy = null; if (this.el && this.view === "board") { this.paint(); if (this.part !== "daily" && (this.page === "you" || !this.cache[this.key()])) this.load(); } });
    return this.busy;
  }

  // ── the entry points: a link card (Play tab) and the Settings group ──
  linkHtml() {
    if (!this.on()) return "";
    return `<button type="button" class="sh-card dl-link glb-link" data-glb-open data-i18n-skip><span class="dl-link-ic">${oicon("trophy")}</span><span class="dl-link-t"><b>${esc(GT("open"))}</b><small data-glb-linksub>${esc(this.linkSub())}</small></span>${CHEV}</button>`;
  }
  /** w53 the card's subline: joined, your week ("This week: #5 · 6 games", from the last week board fetched); else what the boards show. */
  linkSub() {
    if (!this.joined()) return GT("openSub");
    const mo = load().moment; if (mo?.gp > 0 && Date.now() - (mo.at || 0) < MOMENT_MS) return GT("linkMo", { p: mo.gp, u: GT(mo.gp === 1 ? "pt1" : "ptN") }); // w62 a game just went in: the board has a moment for you
    const me = this.linkMe; if (!me) return GT("setOn", { nick: load().nick || "" });
    const n = me.games | 0, p = me.pts | 0, u = GT(p === 1 ? "pt1" : "ptN");
    return !n ? GT("linkNone7") : me.rank && me.ok !== false ? GT("linkPts", { r: me.rank, p, u }) : GT("linkPtsN", { p, u }); // w62 "7 days: #5 · 84 points"
  }
  bindLink(root, game) {
    if (!this.on()) return;
    if (game && !this.game) this.game = game; // w54 the backfill owed from before reads Past games through it
    root.querySelectorAll("[data-glb-open]").forEach((b) => b.addEventListener("click", () => { game?.sfx?.click?.(); this.show(game); }));
    this.refreshLink();
  }
  /** Your week for the Play card: one small fetch, at most every 2 minutes (the API allows 240 per 10), or now (`force`, the board just closed). */
  refreshLink(force = false) {
    const paint = () => { if (typeof document !== "undefined") document.querySelectorAll("[data-glb-linksub]").forEach((e) => { e.textContent = this.linkSub(); }); };
    paint();
    if (this.joined() && !load().bf && !this._bfCheck) { this._bfCheck = true; this.sync(); } // w54 app start: a backfill owed from before w54 (once)
    if (!this.joined() || (!force && Date.now() - (this.linkAt || 0) < 120e3)) return;
    this.linkAt = Date.now();
    req("GET", "games/board?scope=7d&mode=all&sort=points").then((r) => { if (r.status === 200 && r.body.me) { this.linkMe = r.body.me; if (!load().moment) this.seen(r.body); paint(); } });
  }

  // ── the sheet ──
  /** The board as the Leaderboard TAB root when Home is up (the tab bar stays; Back / another tab closes it), else as a sheet of its own
   *  (Settings opened from a running game). The Play card and Settings "Open" come here. */
  show(game = this.game) {
    const c = game?.home?.chrome;
    if (game?.home?.open && c) { if (game.settingsUI?.el) game.settingsUI.close(); c.go("board"); }
    else this.open(game);
  }
  open(game = this.game, { tab = false } = {}) {
    if (typeof document === "undefined" || !this.on()) return;
    this.game = game || null; this.close(true); this.view = "board"; this.tabMode = !!tab;
    this.page = "week"; this.menuOpen = false; this.momentShow = null; this._histReady = false; // w62 every open starts on 7 days
    if (!tab || !this.dailyLb() || this.part !== "daily") this.part = "games"; // the tab remembers the Daily puzzle part; the first open (and the sheet) shows Games
    const el = document.createElement("div");
    el.className = `hs glb${tab ? " glb-tab" : ""}${this.part === "daily" ? " glb-part-daily" : ""}`; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "glbH"); el.setAttribute("data-i18n-skip", "");
    el.innerHTML = `<div class="hs-bar"><button type="button" class="hs-x" data-glb="close" aria-label="${esc(GT("back"))}">${BACK}</button><div class="glb-bt"><h3 id="glbH">${esc(GT(tab ? "tabT" : "title"))}</h3><div class="glb-ptabs" data-glb-parts></div></div>${this.infoBtn("self", " glb-i-bar")}</div><div class="hs-scroll glb-scroll"></div>`;
    this.el = el;
    el.addEventListener("click", (e) => this.onClick(e));
    el.addEventListener("input", (e) => { if (e.target.matches("#glbNick, #glbCode")) this.err(""); });
    el.addEventListener("submit", (e) => { e.preventDefault(); const f = e.target.closest("[data-glb-form]"); if (f?.dataset.glbForm === "join") this.submitJoin(f); else if (f) this.submitEnter(false); });
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); this.view === "board" ? this.close() : this.go("board"); } }); // also Back (src/nav.js layer "gamesboard")
    document.body.appendChild(el);
    this.paint();
    setTimeout(() => { try { el.querySelector(".hs-x").focus({ preventScroll: true }); } catch (_) {} }, 30);
    this.bindSwipe(el); // w62 swipe between the pages
    this.sync().then(() => { this.catchUp(); this.load(); }); // w57 catchUp sends the queue too
    // w53 the board stays fresh while open: again when the app comes back to the front, and every minute while it is in view (well inside the rate limit)
    const fresh = () => { if (this.el && this.view === "board" && this.part !== "daily" && document.visibilityState !== "hidden") this.load(); };
    this._vis = () => { if (document.visibilityState === "visible") fresh(); };
    document.addEventListener("visibilitychange", this._vis);
    this._iv = setInterval(fresh, 60e3);
  }
  close(quiet = false) {
    const was = !!this.el; this.el?.remove(); this.el = null; try { this._io?.disconnect(); } catch (_) {}
    if (this._vis) { document.removeEventListener("visibilitychange", this._vis); this._vis = null; }
    if (this._iv) { clearInterval(this._iv); this._iv = 0; }
    if (was && !quiet && this.on()) this.refreshLink(true); // the Play card under it: your week now
  }
  go(view) { this.view = view; this.paint(); try { this.el?.querySelector(".glb-scroll")?.scrollTo(0, 0); } catch (_) {} }
  /** The server's word on this device (joined? signed out by another phone?). */
  async sync() {
    const r = await req("GET", "games/me");
    if (r.status !== 200) return;
    this.me = r.body; const d = load();
    if (r.body.joined) { Object.assign(d, { joined: true, dev: device(), nick: r.body.nick, games: r.body.games, signedOut: false }); if (r.body.backfill === false) d.bf = true; }
    else if (d.joined) { d.joined = false; d.relink = true; d.signedOut = true; }
    if (!r.body.joined && r.body.nick && !d.nick) d.nick = r.body.nick;
    save(d);
    if (this.el) this.paint();
    if (r.body.joined && r.body.backfill === true && !d.bf) await this.backfill(); // w54 joined before the backfill was automatic: once
  }
  // ── w62 the board: pages you swipe through (7 days · All time · Accuracy · Most played · You), a podium, movement, trophies ──
  pg() { return PAGES.find((p) => p.k === this.page) || PAGES[0]; }
  get scope() { return this.pg().scope || "7d"; }
  get sort() { return this.pg().sort || "points"; }
  key() { return `${this.scope}|${this.mode}|${this.sort}`; }
  /** a board kept for a look elsewhere (cache, or one fetch at a time per key): null when it failed. */
  fetchB(scope, mode, sort) {
    const k = `${scope}|${mode}|${sort}`;
    if (this.cache[k]) return Promise.resolve(this.cache[k]);
    this.inflight = this.inflight || {};
    return (this.inflight[k] = this.inflight[k] || req("GET", `games/board?scope=${scope}&mode=${mode}&sort=${sort}`).then((r) => {
      delete this.inflight[k];
      if (r.status === 200 && Array.isArray(r.body.top)) { this.cache[k] = r.body; this.state[k] = "ok"; this.seen(r.body); return r.body; }
      if (!this.cache[k]) this.state[k] = "err";
      return null;
    }));
  }
  async load({ quiet = false } = {}) {
    if (this.page === "you") { this.ensureHist(); return; }
    const k = this.key();
    const r = await req("GET", `games/board?scope=${this.scope}&mode=${this.mode}&sort=${this.sort}`);
    if (r.status === 200 && Array.isArray(r.body.top)) { this.cache[k] = r.body; this.state[k] = "ok"; this.seen(r.body); if (this.scope === "7d" && this.sort === "points" && this.mode === "all" && r.body.me) this.linkMe = r.body.me; } else if (!this.cache[k]) this.state[k] = "err"; // a failed refresh keeps the last board
    if (!quiet && this.el && this.view === "board" && k === this.key()) this.paintBody();
    this.preload();
  }
  /** the pages beside this one, fetched quietly, so a swipe lands on a full board */
  preload() {
    const i = PAGES.findIndex((p) => p.k === this.page);
    for (const p of [PAGES[i - 1], PAGES[i + 1]]) if (p?.scope && !this.cache[`${p.scope}|${this.mode}|${p.sort}`]) this.fetchB(p.scope, this.mode, p.sort);
  }
  remember() { try { ls()?.setItem("colonist.glb.view", JSON.stringify({ mode: this.mode, v: 3 })); } catch (_) {} }
  /** w62 a 7-day points board with you on it: the "+24 points" moment once a game went in (who you passed since the last look), else the
   *  snapshot the next moment compares with. */
  seen(b) {
    if (!b || b.scope !== "7d" || b.sort !== "points" || b.mode !== "all" || !b.me) return;
    const d = load(), me = b.me, ranked = me.ok !== false && me.rank;
    if (d.moment && !(Date.now() - (d.moment.at || 0) < MOMENT_MS)) delete d.moment; // a moment nobody came to see is let go after 2 days
    const snap = ranked ? { r: me.rank, p: me.pts | 0, above: (b.top || []).filter((x) => x.rank < me.rank && !x.me).map((x) => x.nick) } : { r: null, p: me.pts | 0, above: [] };
    if (d.moment && this.el && this.view === "board" && this.part !== "daily" && this.page === "week") {
      const before = d.moment.snap, now = new Map((b.top || []).map((x) => [x.nick, x.rank]));
      const passed = ranked && before ? before.above.filter((n) => !now.has(n) || now.get(n) > me.rank) : [];
      this.momentShow = { gp: d.moment.gp | 0, passed, rank: ranked ? me.rank : null, t: Date.now() };
      delete d.moment; d.snap = snap; save(d);
    } else if (!d.moment) { d.snap = snap; save(d); }
  }

  paint() {
    if (!this.el) return;
    const sc = this.el.querySelector(".glb-scroll");
    const daily = this.view === "board" && this.part === "daily" && this.dailyLb();
    this.el.classList.toggle("glb-part-daily", !!daily);
    const parts = this.partHtml(), pt = this.el.querySelector("[data-glb-parts]"); // w53 R4: the switch IS the title row (header-style), not a control row of its own
    if (pt) pt.innerHTML = parts; this.el.classList.toggle("glb-has-parts", !!parts);
    sc.innerHTML = (this.view === "join" ? this.joinHtml() : this.view === "code" ? this.codeHtml() : this.view === "enter" ? this.enterHtml() : daily ? daily.cardHtml() : this.boardHtml());
    if (daily) daily.bind(sc);
    this.afterBody();
    { const d = sc.querySelector(".glb-dots"), c = d?.querySelector(".glb-dot.on"); if (c) { const dr = d.getBoundingClientRect(), cr = c.getBoundingClientRect(); if (cr.left < dr.left + 28 && d.scrollLeft > 0) d.scrollLeft += cr.left - dr.left - 30; else if (cr.right > dr.right - 40) d.scrollLeft += cr.right - dr.right + 44; }
      if (d) { const fade = () => d.classList.toggle("sl", d.scrollLeft > 2); fade(); d.addEventListener("scroll", fade, { passive: true }); } } // r3 a fade on the side with more chips // r2 the current page's chip in view
    if (this.view === "join" || this.view === "enter") setTimeout(() => { try { sc.querySelector("input[type=text]")?.focus({ preventScroll: true }); } catch (_) {} }, 30);
  }
  /** w53 the Daily puzzle board (src/leaderboard.js), when this app has one: the tab shows it too. */
  dailyLb() { const lb = this.game?.dailyUi?.pz?.lb; return lb?.on?.() ? lb : null; }
  /** In the tab: "Games  Daily puzzle" as the title row, header-style. */
  partHtml() {
    if (!this.tabMode || !this.dailyLb() || this.view !== "board") return "";
    return `<div class="glb-parts" role="radiogroup" aria-label="${esc(GT("tabT"))}">${["games", "daily"].map((k) => `<button type="button" role="radio" data-glb-part="${k}" aria-checked="${this.part === k}" class="${this.part === k ? "on" : ""}">${esc(GT(k === "games" ? "partGames" : "partDaily"))}</button>`).join("")}</div>`;
  }
  paintBody() { const b = this.el?.querySelector("[data-glb-body]"); if (b) b.innerHTML = this.bodyHtml(); this.afterBody(); }
  /** after a body is drawn: the moment's count-up, once */
  afterBody() {
    const n = this.el?.querySelector(".glb-mo-n:not(.done)"); if (!n) return;
    n.classList.add("done");
    const to = +n.dataset.to || 0; if (reduced() || to <= 1) return;
    const t0 = performance.now(), D = 700;
    const step = (t) => { const k = Math.min(1, (t - t0) / D); n.textContent = "+" + Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1 && n.isConnected) requestAnimationFrame(step); };
    n.textContent = "+0"; requestAnimationFrame(step);
  }

  /** w53 an (i) tap: the details stay out of sight until asked for. `id` names the detail; it stays open across repaints. */
  infoBtn(id, cls = "", label = "") { const on = !!this.more?.[id]; return `<button type="button" class="glb-i${cls}" data-glb-i="${id}" aria-expanded="${on}" aria-controls="glbM-${id}"${label ? "" : ` aria-label="${esc(GT("info"))}"`}>${label ? `<span class="glb-tag">${esc(label)}</span>` : ""}${INFO}</button>`; }
  infoHtml(id, key, extra = "") { return `<div class="glb-more" id="glbM-${id}"${this.more?.[id] ? "" : " hidden"}>${[].concat(key).map((k) => `<p>${esc(GT(k))}</p>`).join("")}${extra}</div>`; }
  /** r2 "How you earn points" as a short list (the (i) of the title row) */
  ptsHtml() { return `<p class="glb-more-h">${esc(GT("ptsH"))}</p><ul class="glb-more-ul">${["ptsB1", "ptsB2", "ptsB3", "ptsB4", "ptsB5", "ptsB6"].map((k) => `<li>${esc(GT(k))}</li>`).join("")}</ul>`; }
  toggleInfo(b, root) { this.more = this.more || {}; const id = b.dataset.glbI, on = !this.more[id]; this.more[id] = on; b.setAttribute("aria-expanded", String(on)); const p = root.querySelector(`#glbM-${id}`); if (p) p.hidden = !on; }
  /** the page row: a short name per page (the current one a pill with its icon; a tap goes there), scrolling sideways when it does not fit;
   *  the ⋯ menu pinned at the end (never scrolled away); dots under it say where you are (r2: the chips were bare icons) */
  pagerHtml() {
    const on = this.mode !== "all", i = PAGES.findIndex((p) => p.k === this.page);
    const chips = PAGES.map((p) => { const cur = p.k === this.page; return `<button type="button" role="tab" class="glb-dot${cur ? " on" : ""}" data-glb-page="${p.k}" aria-selected="${cur}" aria-label="${esc(GT(p.t))}">${cur ? oicon(p.ic) : ""}<span class="glb-dot-l">${esc(GT(p.sh))}</span></button>`; }).join("");
    const dots = `<div class="glb-pdots" role="img" aria-label="${esc(GT("pageN", { i: i + 1, n: PAGES.length }))}">${PAGES.map((p) => `<i${p.k === this.page ? ' class="on"' : ""}></i>`).join("")}</div>`;
    return `<div class="glb-pager"><div class="glb-dots" role="tablist" aria-label="${esc(GT("pages"))}" data-noswipe>${chips}</div><button type="button" class="glb-menu-b${on ? " on" : ""}" data-glb="menu" aria-expanded="${!!this.menuOpen}" aria-controls="glbMenu" aria-label="${esc(GT("menu"))}">${on ? oicon("sliders") : DOTS}</button></div>${dots}`;
  }
  /** the ⋯ menu: the mode filter, and your entry (name, recovery code): out of the way, one tap away */
  menuHtml() {
    if (!this.menuOpen) return "";
    const d = load(), j = this.joined();
    return `<div class="glb-menu" id="glbMenu"><p class="glb-menu-h">${esc(GT("menuMode"))}</p><div class="glb-mlist" role="radiogroup" aria-label="${esc(GT("menuMode"))}">${modesOn().map((k) => `<button type="button" role="radio" aria-checked="${k === this.mode}" class="glb-mopt${k === this.mode ? " on" : ""}" data-glb-mode="${k}">${esc(GT(PICK_T.mode[k]))}</button>`).join("")}</div>
      ${j ? `<button type="button" class="sh-set-row sh-set-link glb-rowbtn" data-glb="code"><span class="sh-set-t"><b>${esc(GT("setOn", { nick: d.nick || "" }))}</b><small>${esc(GT((d.games | 0) === 1 ? "setSub1" : "setSub", { n: d.games | 0 }))}</small></span>${CHEV}</button>` : ""}</div>`; // r3 the subline: your games only (the code is one tap further)
  }
  boardHtml() {
    const d = load(), j = this.joined();
    const chip = this.mode !== "all" ? `<div class="glb-mchips"><button type="button" class="glb-mchip" data-glb="modeall" aria-label="${esc(GT("modeClear", { m: GT(PICK_T.mode[this.mode]) }))}">${esc(GT(PICK_T.mode[this.mode]))}${XS}</button></div>` : "";
    const head = `<section class="glb-board2" aria-labelledby="glbBH"><h2 id="glbBH" class="glb-vh">${esc(GT("title"))}</h2>${this.pagerHtml()}${this.menuHtml()}${chip}
      <div class="glb-pages" data-glb-pages><div class="glb-page glb-pg-${this.page}" data-glb-body aria-live="polite">${this.bodyHtml()}</div></div></section>`;
    return this.infoHtml("self", [], this.ptsHtml() + `<p>${esc(GT("selfMore"))}</p>`) + (j ? head : this.ctaHtml(d) + head); // w53 not joined: the way in comes first
  }
  bodyHtml() {
    if (this.page === "you") return this.youHtml();
    const k = this.key(), b = this.cache[k], st = this.state[k];
    if (!b) return st === "err" ? `<div class="plb-err" role="status"><b>${esc(GT("offline"))}</b><small>${esc(GT("offlineSub"))}</small><button type="button" class="btn sm" data-glb="retry">${esc(GT("retry"))}</button></div>` : `<p class="plb-msg">${esc(GT("loading"))}</p>`;
    const sort = this.sort, j = this.joined(), top = b.top || [], me = b.me, inTop = top.some((x) => x.me);
    const accTxt = (v) => (v == null ? "–" : isNL() ? v.toFixed(1).replace(".", ",") : v.toFixed(1));
    const unit = (n) => GT(n === 1 ? "pt1" : "ptN");
    const valOf = (x) => (sort === "points" ? `${x.pts ?? "–"}` : sort === "acc" ? `${accTxt(x.acc)}%` : `${x.games}`);
    const valU = (x) => (sort === "points" ? GT("ptShort") : sort === "games" ? GT(x.games === 1 ? "gmU1" : "gmUN") : ""); // r3 Most played: "13 spellen"
    const gN = (n) => (n === 1 ? GT("games1") : GT("gamesN", { n }));
    const sub = (x) => (sort === "points" ? GT("subPts", { g: gN(x.games), w: x.win }) : sort === "acc" ? GT("revN", { n: x.accN | 0 }) : fmtTime(x.time));
    const mv = (x) => (x.nw ? `<span class="glb-mv nw" title="${esc(GT("mvNewL"))}">${esc(GT("mvNew"))}</span>` : x.mv > 0 ? `<span class="glb-mv up" aria-label="${esc(GT("mvUp", { n: x.mv }))}">${UP}${x.mv}</span>` : x.mv < 0 ? `<span class="glb-mv dn" aria-label="${esc(GT("mvDown", { n: -x.mv }))}">${DN}${-x.mv}</span>` : `<span class="glb-mv" aria-hidden="true"></span>`); // r3 no change: no mark (only what moved stands out)
    const cup = (x) => (x.cups ? `<span class="glb-cup" role="img" aria-label="${esc(GT("cups", { n: x.cups }))}">${CUP}${x.cups > 1 ? `<i>×${x.cups}</i>` : ""}</span>` : "");
    const why = (x) => GT(sort === "acc" ? "fromRev" : "fromN", { n: b.min | 0, k: Math.max(1, (b.min | 0) - (sort === "acc" ? x.accN | 0 : x.games | 0)) });
    const mo = this.momentShow, hit = (x) => !!(mo && x.nick && mo.passed.includes(x.nick) && this.page === "week" && this.mode === "all"); // r2 the one you passed lights up too
    const rc = new Map(); for (const x of inTop ? top : top.concat(me && me.rank ? [me] : [])) if (x.rank) rc.set(x.rank, (rc.get(x.rank) || 0) + 1);
    const rk = (r) => (r == null ? "–" : rc.get(r) > 1 ? "=" + r : String(r)); // r3 a shared place says so: "=7"
    const up = (x) => !!(mo && x.me && this.page === "week" && this.mode === "all"); // r3 the moment: your own place celebrates
    const accOut = sort === "acc" && !(me && me.ok !== false && me.rank); // r2 Accuracy without you on it: the foot says why
    const row = (x) => `<li class="glb-li${x.me ? " me" : ""}${hit(x) ? " glb-hit" : ""}${up(x) ? " glb-up" : ""}"${x.me ? ' aria-current="true" id="glbMe"' : ""}><span class="glb-rk2">${rk(x.rank)}</span>${avatar(x.nick, x.me)}<span class="glb-who"><span class="glb-nick"><span class="glb-nm">${esc(x.nick || "")}</span>${cup(x)}${x.me ? `<em class="plb-you">${esc(GT("you"))}</em>` : ""}${hit(x) ? `<em class="glb-passed">${esc(GT("mvPassed"))}</em>` : ""}</span><small>${esc(sub(x))}</small></span>${mv(x)}<b class="glb-v">${esc(valOf(x))}${valU(x) ? `<small>${esc(valU(x))}</small>` : ""}</b>${x.me && x.ok === false && sort !== "acc" ? `<small class="glb-why">${esc(why(x))}</small>` : ""}</li>`;
    let html = "";
    // the moment: "+24 points · you passed Rosa!" (once, right after a game went in)
    if (mo && this.page === "week" && this.mode === "all") {
      const t = mo.passed.length ? GT(mo.passed.length > 1 ? "moPassedN" : "moPassed", { n: mo.passed[mo.passed.length - 1], k: mo.passed.length - 1 }) : mo.rank ? GT("moRank", { r: mo.rank }) : GT("moPlain");
      html += `<div class="glb-moment${mo.passed.length ? " big" : ""}" role="status"><span class="glb-conf" aria-hidden="true">${"<i></i>".repeat(14)}</span><b class="glb-mo-n" data-to="${mo.gp}">+${mo.gp}</b><span class="glb-mo-t">${esc(mo.gp === 1 ? t.replace(GT("ptN"), GT("pt1")) : t)}</span></div>`;
    }
    let card = "";
    card += `<p class="glb-per">${esc(GT(this.pg().per))}</p>`;
    if (b.champ && this.page === "week" && this.mode === "all") card += `<p class="glb-champ">${CUP}<span>${b.champ.me ? `<b>${esc(GT("champMe"))}</b>` : esc(GT("champ", { n: "\u0000" })).replace("\u0000", `<b>${esc(b.champ.nick)}</b>`)} <small>${b.champ.pts} ${esc(unit(b.champ.pts))}</small></span></p>`;
    if (!top.length) {
      card += `<p class="plb-msg glb-empty">${esc(this.mode === "all" ? GT(b.scope === "all" ? "empty" : "empty_" + b.scope) : GT("emptyMode", { t: GT(b.scope === "all" ? "empty" : "empty_" + b.scope), m: GT(PICK_T.mode[this.mode]) }))}</p>`;
      if (b.scope !== "all") card += `<button type="button" class="nm-b glb-show" data-glb-page="all">${esc(GT("showAll"))}</button>`;
    } else {
      // the podium: 2 · 1 · 3, a crown on #1, gold / silver / bronze steps; an empty step says it is free
      const pod = [1, 0, 2].map((i) => { const x = top[i]; const r = x ? x.rank : i + 1;
        return x ? `<li class="glb-pd glb-pd${i + 1}${x.me ? " me" : ""}${hit(x) ? " glb-hit" : ""}${up(x) ? " glb-up" : ""}">${i === 0 ? `<span class="glb-crown" aria-hidden="true">${CROWN}</span>` : ""}${avatar(x.nick, x.me, true)}<b class="glb-pd-n">${esc(x.nick)}${cup(x)}</b><span class="glb-pd-v">${esc(valOf(x))}${valU(x) ? ` <small>${esc(valU(x))}</small>` : ""}</span>${mv(x)}<span class="glb-pd-b glb-r${Math.min(3, r)}" aria-label="#${r}">${rk(r)}</span></li>`
          : `<li class="glb-pd glb-pd${i + 1} free"><span class="glb-av glb-av-l ghost" aria-hidden="true">?</span><b class="glb-pd-n">${esc(GT("free"))}</b><span class="glb-pd-v">&nbsp;</span><span class="glb-mv"></span><span class="glb-pd-b">${i + 1}</span></li>`; }).join("");
      card += `<ol class="glb-pod" aria-label="${esc(GT("podium"))}">${pod}</ol>`;
      card += this.hintHtml(b);
    }
    html += `<section class="sh-card glb-podcard">${card}</section>`;
    let list = top.length > 3 ? `<ol class="glb-l" start="4">${top.slice(3).map(row).join("")}</ol>` : "";
    if (me && !inTop && me.nick && me.games > 0 && !accOut) list += `<ol class="glb-l glb-mine">${row(me)}</ol>`;
    else if (j && !inTop && !accOut && !(me && me.games > 0) && !(top.length && top.length < 3 && sort !== "acc")) list += `<p class="glb-zero">${esc(GT("playToJoin"))}</p>`;
    // r2 a podium with a free step: an invitation to take it (not on Accuracy: that needs reviewed games)
    let inv = "";
    if (top.length && top.length < 3 && sort !== "acc") inv = `<div class="glb-inv"><span class="glb-av glb-av-l ghost" aria-hidden="true">${top.length + 1}</span><b>${esc(GT(inTop ? "invFree" : "invTake", { n: top.length + 1 }))}</b><button type="button" class="btn primary sm glb-inv-b" data-glb="play">${esc(GT("invPlay"))}</button></div>`;
    // r3 Accuracy without you: an invitation with how far you are (0/10), not a placeholder row
    if (accOut) { const n = Math.max(1, b.min | 0), a = Math.min(n, me?.accN | 0), k = Math.max(1, n - a); inv = `<div class="glb-inv glb-inv-acc"><div class="glb-inv-t"><b>${esc(k === 1 ? GT("accJoin1") : GT("accJoin", { k }))}</b><span class="glb-inv-p"><span class="glb-bar" aria-hidden="true"><i style="width:${Math.round((1000 * a) / n) / 10}%"></i></span><small>${esc(GT("accOf", { a, n }))}</small></span></div><button type="button" class="btn primary sm glb-inv-b" data-glb="play">${esc(GT("invPlay"))}</button></div>`; }
    const min = b.min && sort === "acc" && !accOut ? GT("minNoteAcc", { n: b.min }) : "";
    if ((b.count | 0) && !accOut) list += `<p class="plb-note glb-foot"><span>${b.count | 0} ${esc(GT((b.count | 0) === 1 ? "player" : "players"))}${this.mode !== "all" ? ` · ${esc(GT(PICK_T.mode[this.mode]))}` : ""}</span>${min ? `<span>${esc(min)}</span>` : ""}</p>`;
    list = inv + list; // the invitation and the player count in one card
    if (list) html += `<section class="sh-card glb-lcard">${list}</section>`;
    return html;
  }
  /** your progress line: "6 points to pass Rosa · 18 to #1" with a bar (how close you are to the one above); #1: "12 points ahead of Bram"
   *  with the bar split into Bram's part and your lead. The fill follows from the numbers alone (no grow animation: r2). */
  hintHtml(b) {
    const me = b.me, top = b.top || [];
    if (!me || me.ok === false || !me.rank || this.sort === "acc") return "";
    const v = (x) => (this.sort === "points" ? x.pts | 0 : x.games | 0), u = (n) => (this.sort === "points" ? `${n} ${GT(n === 1 ? "pt1" : "ptN")}` : n === 1 ? GT("games1") : GT("gamesN", { n }));
    const pc = (f) => Math.round(Math.max(0.04, Math.min(1, f)) * 1000) / 10;
    let t, bar;
    if (me.rank === 1) {
      const two = me.lead || (() => { const x = top.find((y) => !y.me && v(y) < v(me)); return x ? { nick: x.nick, gap: v(me) - v(x) } : null; })();
      if (!two) { t = GT("leadAlone"); bar = ""; }
      else { t = GT("leadOn", { g: u(two.gap), n: two.nick }); const f = pc((v(me) - two.gap) / Math.max(1, v(me))); bar = `<span class="glb-bar lead" aria-hidden="true"><i style="width:${f}%"></i><s style="width:${Math.round((100 - f) * 10) / 10}%"></s></span>`; }
    } else if (me.next) {
      const g = me.next.gap + 1, first = top[0], toTop = first ? v(first) - v(me) + 1 : null;
      t = me.next.rank === 1 ? GT("toNextTop", { g: u(g), n: me.next.nick }) : GT("toNext", { g: u(g), n: me.next.nick }) + (toTop ? ` · ${GT("toTop", { g: toTop })}` : "");
      bar = `<span class="glb-bar" aria-hidden="true"><i style="width:${pc(v(me) / Math.max(1, v(me) + g))}%"></i></span>`;
    } else return "";
    return `<div class="glb-hint2${bar ? "" : " nobar"}"><span class="glb-hint-r">#${me.rank}</span><span class="glb-hint-t">${esc(t)}</span>${bar}</div>`;
  }

  // ── w62 the "You" page: fun numbers from this phone's own Past games (never sent; nothing from the server) ──
  ensureHist() {
    const H = this.game?.hist; if (!H || this._histReady || this._histWait) return;
    this._histWait = true;
    Promise.resolve().then(() => H.open()).catch(() => {}).then(() => { this._histWait = false; this._histReady = true; if (this.el && this.page === "you") this.paintBody(); });
  }
  youHtml() {
    const H = this.game?.hist; if (!H) return `<p class="plb-msg">${esc(GT("youNone"))}</p>`;
    if (!this._histReady) { this.ensureHist(); return `<p class="plb-msg">${esc(GT("loading"))}</p>`; }
    const S = youStats(H.metas || [], Date.now());
    if (!S) return `<p class="glb-zero">${esc(GT("youNone"))}</p>`;
    const tap = (id, inner, cls = "") => (id ? `<button type="button" class="glb-tile tap${cls}" data-glb-game="${esc(id)}" aria-label="${esc(GT("stOpen"))}">${inner}${CHEV}</button>` : `<div class="glb-tile${cls}">${inner}</div>`);
    const lv = (k) => GT("lv_" + k), tiles = [];
    const T = (h, v, s = "") => `<span class="glb-tl-h">${esc(h)}</span><b class="glb-tl-v">${v}</b>${s ? `<small class="glb-tl-s">${s}</small>` : ""}`;
    if (S.n >= 3) tiles.push(tap(null, T(GT("stStreak"), S.cur ? `${FLAME}${esc(GT("stStreakV", { n: S.cur }))}` : esc(GT("stNoStreak")), esc(GT("stBest", { n: S.best }))), S.cur >= 3 ? " hot" : ""));
    tiles.push(tap(null, `<span class="glb-ring" style="--p:${S.winP}" aria-hidden="true"><i>${S.winP}%</i></span>` + T(GT("stWin"), `${S.winP}%`, esc(GT("stWinV", { w: S.wins, n: S.n }))), " ring"));
    const dW = S.wk - S.pw;
    const lb = this.cache["7d|all|points"]?.me, lbN = lb && this.joined() ? lb.games | 0 : null; // r2 the board counts only what reached the server: say both
    tiles.push(tap(null, T(GT("stWeek"), esc(S.wk === 1 ? GT("games1") : GT("gamesN", { n: S.wk })), `${esc(GT("stWeekPh"))}${lbN != null ? ` · ${esc(GT("stWeekLb", { n: lbN }))}` : ""}`) + `<small class="glb-tl-s">${dW > 0 ? `<span class="up">${UP}</span>` : dW < 0 ? `<span class="dn">${DN}</span>` : ""}<span>${esc(dW > 0 ? GT("stWeekUp", { d: dW }) : dW < 0 ? GT("stWeekDown", { d: -dW }) : GT("stWeekSame"))}</span></small>`)); // r3 the same period as the 7 days board; both counts named
    tiles.push(tap(null, T(GT("stTime"), esc(fmtTime(S.ms)), esc(S.n === 1 ? GT("games1") : GT("gamesN", { n: S.n })))));
    if (S.tough) tiles.push(tap(S.tough.id, T(GT("stTough"), esc(lv(S.tough.k)), `<span class="glb-lvi">${profileMini(S.tough.k, 15)}</span>${esc(when(S.tough.end))}`)));
    if (S.fast) tiles.push(tap(S.fast.id, T(GT("stFast"), esc(fmtTime(S.fast.ms)), esc(GT("turnsN", { n: S.fast.turns | 0 })))));
    if (S.acc) tiles.push(tap(S.acc.id, T(GT("stAcc"), `${esc(isNL() ? S.acc.acc.toFixed(1).replace(".", ",") : S.acc.acc.toFixed(1))}%`, esc(when(S.acc.end)))));
    if (S.rival) tiles.push(tap(null, T(GT("stRival"), esc(lv(S.rival.k)), `<span class="glb-lvi">${profileMini(S.rival.k, 15)}</span>${esc(GT("stRivalV", { n: S.rival.n }))}`), " rival"));
    let strip = "";
    if (S.levels.length) {
      // r2 one row per level (name · bar · % · won/played): the names stay whole on one line
      strip = `<div class="glb-tile glb-lvls"><span class="glb-tl-h">${esc(GT("stLevels"))}</span><small class="glb-tl-s glb-lv-sub">${esc(GT("stLevelsSub"))}</small><ul class="glb-strip">${S.levels.map((l) => `<li class="glb-sb" role="img" aria-label="${esc(lv(l.k))}: ${l.w}/${l.n}"><span class="glb-sb-k"><span class="glb-lvi">${profileMini(l.k, 13)}</span><small>${esc(lv(l.k))}</small></span><span class="glb-sb-c"><i style="width:${Math.max(3, Math.round((100 * l.w) / l.n))}%"></i></span><b>${Math.round((100 * l.w) / l.n)}%</b><small class="glb-sb-n">${l.w}/${l.n}</small></li>`).join("")}</ul></div>`;
    }
    return `<div class="glb-you"><h3 class="glb-vh">${esc(GT("youT"))}</h3><div class="glb-tiles">${tiles.join("")}</div>${strip}<p class="plb-note glb-foot"><span>${esc(GT("youSrc"))}</span></p></div>`;
  }
  /** a tile's game opens in Review (or on its end screen when it cannot be reviewed) */
  openGame(id) {
    const g = this.game; if (!g || !id) return;
    this.close(true);
    try { g.home?.chrome?.go?.("play"); } catch (_) {}
    try { (g._histOpenGame ? g._histOpenGame(id) : g.histView?.(id, "review")); } catch (_) {}
  }
  setPage(k, from = null) {
    if (!PAGES.some((p) => p.k === k) || k === this.page) return;
    this.page = k; this.menuOpen = false; this.paint();
    const pe = this.el?.querySelector(".glb-page");
    if (pe && from != null && !reduced()) pe.animate([{ transform: `translateX(${from}px)` }, { transform: "none" }], { duration: 200, easing: SW_EASE });
    try { this.el?.querySelector(".glb-scroll")?.scrollTo(0, 0); } catch (_) {}
    if (k === "you") this.ensureHist(); else if (!this.cache[this.key()]) this.load(); else this.preload();
  }
  /** w62 swipe between the pages: the page follows the finger after a 10 px axis lock (vertical stays the browser's scroll), goes on past a
   *  quarter of the width or a flick, rubber band at the ends (the pattern of src/post-install.js bindTabSwipe). Passive listeners. */
  bindSwipe(el) {
    let s = null;
    const live = () => this.el === el && this.view === "board" && this.part !== "daily" && !!el.querySelector(".glb-page");
    const pageEl = () => el.querySelector(".glb-page");
    const idx = () => PAGES.findIndex((p) => p.k === this.page);
    const off = (n) => { n.removeEventListener("touchmove", move); n.removeEventListener("touchend", end); n.removeEventListener("touchcancel", cancel); };
    const draw = () => { if (!s) return; s.raf = 0; const p = pageEl(); if (p) p.style.transform = s.off ? `translateX(${s.off}px)` : ""; };
    const clear = (a) => { if (a.raf) cancelAnimationFrame(a.raf); const p = pageEl(); if (p) p.style.transform = ""; };
    const spring = (a) => { const o = a.off; clear(a); const p = pageEl(); if (p && o && !a.still) p.animate([{ transform: `translateX(${o}px)` }, { transform: "none" }], { duration: Math.min(SW_MS, 80 + Math.abs(o)), easing: SW_EASE }); };
    el.addEventListener("touchstart", (e) => {
      if (s) { const a = s; s = null; off(a.n); spring(a); }
      if (e.touches.length !== 1 || !live()) return;
      const t = e.target, p = e.touches[0];
      if (!(t instanceof Element) || !t.closest(".glb-scroll") || t.closest("input, textarea, select, .glb-menu, [data-noswipe]")) return;
      if (p.clientX < 16 || p.clientX > innerWidth - 16) return; // the screen edge is the system's back gesture
      s = { x: p.clientX, y: p.clientY, n: t, lock: null, off: 0, ox: 0, raf: 0, still: reduced(), pts: [{ x: p.clientX, t: e.timeStamp }] };
      t.addEventListener("touchmove", move, { passive: true }); t.addEventListener("touchend", end, { passive: true }); t.addEventListener("touchcancel", cancel, { passive: true });
    }, { passive: true });
    const move = (e) => {
      if (!s || s.n !== e.currentTarget) return;
      if (e.touches.length > 1) { const a = s; s = null; off(a.n); spring(a); return; }
      const p = e.touches[0], dx = p.clientX - s.x, dy = p.clientY - s.y;
      if (!s.lock) {
        if (Math.hypot(dx, dy) < SW_SLOP) return;
        if (Math.abs(dx) <= 1.2 * Math.abs(dy)) { const a = s; s = null; off(a.n); return; } // vertical: the browser's scroll
        s.lock = "h"; s.ox = Math.sign(dx) * Math.min(SW_SLOP, Math.abs(dx));
      }
      s.pts.push({ x: p.clientX, t: e.timeStamp }); if (s.pts.length > 12) s.pts.shift();
      const k = idx(), nx = PAGES[k + (dx < 0 ? 1 : -1)], d = dx - s.ox;
      s.off = Math.round((nx ? d : d * SW_RUBBER) * 10) / 10;
      if (!s.raf && !s.still) s.raf = requestAnimationFrame(draw);
    };
    const cancel = (e) => { off(e.currentTarget); if (s && s.n === e.currentTarget) { const a = s; s = null; clear(a); } };
    const end = (e) => {
      off(e.currentTarget); if (!s || s.n !== e.currentTarget) return;
      const a = s; s = null;
      if (e.touches.length || a.lock !== "h" || !live()) { clear(a); return; }
      const p = e.changedTouches[0], dx = p.clientX - a.x, T = e.timeStamp; a.pts.push({ x: p.clientX, t: T });
      let q = a.pts.find((o) => T - o.t <= 100 && T - o.t > 0); // the speed over the last ~100 ms; moves the browser merged into one: up to 200 ms back
      if (!q || Math.abs(p.clientX - q.x) < 2) q = [...a.pts].reverse().find((o) => T - o.t > 100 && T - o.t <= 200) || q;
      const v = q && T > q.t ? (p.clientX - q.x) / (T - q.t) : 0;
      const W = pageEl()?.clientWidth || innerWidth;
      this._sw = { dx, v: Math.round(v * 100) / 100, n: a.pts.length }; // (read by tests/games-board-w62.js)
      const dir = Math.abs(v) > SW_FLING ? (Math.sign(v) === Math.sign(dx) ? Math.sign(dx) : 0) : Math.abs(dx) > SW_DIST * W ? Math.sign(dx) : 0;
      const nx = dir ? PAGES[idx() + (dir < 0 ? 1 : -1)] : null;
      if (!nx) { spring(a); return; }
      const o = a.off; clear(a);
      this.setPage(nx.k, a.still ? null : Math.round(o + (dir < 0 ? W : -W)));
    };
  }
  ctaHtml(d) {
    // w53 R4: one row: Join, "I have a code" as a text link, and the (i) (name public + what is sent)
    return `<section class="sh-card glb-card glb-cta" aria-labelledby="glbJH"><h2 id="glbJH" class="glb-vh">${esc(GT("joinT"))}</h2>
      ${d.relink ? `<p class="glb-warn" role="status">${esc(GT("relink"))}</p>` : ""}
      <div class="glb-cta-row"><button type="button" class="nm-done glb-go" data-glb="join">${esc(GT("join"))}</button><button type="button" class="glb-txt" data-glb="enter">${esc(GT("haveCode"))}</button>${this.infoBtn("cta")}</div>
      <p class="glb-more" id="glbM-cta"${this.more?.cta ? "" : " hidden"}>${esc(GT("joinP"))} ${esc(GT("joinMore"))}</p></section>`;
  }
  /** "Your name is public." with the (i) for what is sent. */
  pubLine(id, key = "joinP") { return `<div class="glb-line"><p class="glb-p">${esc(GT(key))}</p>${this.infoBtn(id)}</div>${this.infoHtml(id, "joinMore")}`; }
  mineHtml(d) {
    return `<section class="sh-card glb-card" aria-labelledby="glbMH"><h2 id="glbMH">${esc(GT("setOn", { nick: d.nick || "" }))}</h2>
      <p class="glb-p">${esc(GT((d.games | 0) === 1 ? "setSub1" : "setSub", { n: d.games | 0 }))}</p>
      <button type="button" class="sh-set-row sh-set-link glb-rowbtn" data-glb="code"><span class="sh-set-t"><b>${esc(GT("showCode"))}</b><small>${esc(GT("showCodeSub"))}</small></span>${CHEV}</button></section>`;
  }
  /** Past games the server takes as a backfill: 2+ min, finished, of the last 400 days (BACKFILL_AGE), the newest 100 (BACKFILL_MAX). */
  eligible() { const ms = this.game?.hist?.metas || [], now = Date.now(); return ms.map(summaryOf).filter((g) => g && g.ms >= 120e3 && g.end <= now && g.end > now - 399 * 864e5).sort((a, b) => b.end - a.end).slice(0, 100); }
  /** w54 the one-time backfill, automatic: right after joining, or once for an account that joined before (games/me: backfill true).
   *  The server marks it done whatever it took (also with no games), so it never runs twice; nor does this phone (d.bf). */
  async backfill() {
    const d0 = load(), H = this.game?.hist; if (!d0.joined || d0.bf || this._bfBusy || !H) return; this._bfBusy = true; // no history yet: later, never an empty "done"
    try {
      try { await H.open(); } catch (_) {} // Past games read in full first
      const games = this.eligible();
      const b = await req("POST", "games/backfill", { games });
      if (b.status === 200 || (b.status === 409 && b.body?.error === "backfill_done")) {
        const x = load(); x.bf = true;
        if (b.status === 200) { for (const g of games) x.sent[g.id] = g.acc != null ? 2 : 1; x.games = (x.games | 0) + (b.body.added | 0); }
        save(x);
        if ((b.body?.added | 0) > 0) { this.cache = {}; this.alt = {}; if (this.el && this.view === "board") { this.paint(); this.load(); } this.refreshLink(true); } // the board and the Play card with them
      }
    } finally { this._bfBusy = false; }
  }
  joinHtml() {
    const d = load(), nick = d.nick || puzzleNick() || this.me?.nick || "", n = this.eligible().length;
    return `<form class="sh-card glb-card glb-form" data-glb-form="join" novalidate><h2>${esc(GT("joinT"))}</h2>
      ${this.pubLine("join")}
      <label class="plb-lab" for="glbNick">${esc(GT("nickLabel"))}</label>
      <input class="nm-in plb-in" type="text" id="glbNick" maxlength="16" autocomplete="nickname" autocapitalize="words" spellcheck="false" value="${esc(nick)}" aria-describedby="glbNickH glbErr">
      <p class="glb-hint" id="glbNickH">${esc(GT("nickHint"))}</p>
      <p class="plb-sheet-err" id="glbErr" role="alert"></p>
      <div class="glb-btns"><button type="button" class="nm-b" data-glb="board">${esc(GT("back"))}</button><button type="submit" class="nm-done glb-go">${esc(GT("join"))}</button></div></form>`;
  }
  codeHtml() {
    const d = load(), fresh = !!this.freshCode;
    const code = d.code ? `<p class="glb-code" aria-label="${esc(GT("codeT"))}">${esc(d.code)}</p><div class="glb-btns"><button type="button" class="nm-b" data-glb="copy">${esc(GT("copy"))}</button><button type="button" class="nm-done glb-go" data-glb="${fresh ? "saved" : "board"}">${esc(fresh ? GT("saved") : GT("back"))}</button></div>` : `<p class="glb-warn">${esc(GT("noCode"))}</p><div class="glb-btns"><button type="button" class="nm-b" data-glb="board">${esc(GT("back"))}</button></div>`; // w62 reached from the ⋯ menu: always a way back
    return `<section class="sh-card glb-card" aria-labelledby="glbCH"><h2 id="glbCH">${esc(GT("codeT"))}</h2><div class="glb-line"><p class="glb-p">${esc(GT("codeP"))}</p>${this.infoBtn("code")}</div>${this.infoHtml("code", "codeMore")}${code}
      <p class="plb-sheet-err" id="glbErr" role="status"></p></section>
      ${fresh ? "" : `<section class="sh-card glb-card"><button type="button" class="sh-set-row sh-set-link glb-rowbtn" data-glb="rotate"><span class="sh-set-t"><b>${esc(GT("newCode"))}</b><small>${esc(GT("newCodeSub"))}</small></span></button>
      <button type="button" class="sh-set-row sh-set-link glb-rowbtn" data-glb="signout"><span class="sh-set-t"><b>${esc(GT("signOut"))}</b><small>${esc(GT("signOutSub"))}</small></span></button>
</section>`}`;
  }
  enterHtml() {
    return `<form class="sh-card glb-card glb-form" data-glb-form="enter" novalidate><h2>${esc(GT("enterT"))}</h2>
      <label class="plb-lab glb-vh" for="glbCode">${esc(GT("codeLabel"))}</label>
      <p class="glb-hint" id="glbCodeH">${esc(GT("enterHint"))}</p>
      <input class="nm-in plb-in glb-codein" type="text" id="glbCode" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" aria-describedby="glbCodeH glbErr" placeholder="XXXX-XXXX-XXXX-XXXX">
      <p class="plb-sheet-err" id="glbErr" role="alert"></p>
      <div class="glb-btns"><button type="button" class="nm-b" data-glb="board">${esc(GT("back"))}</button><button type="submit" class="nm-done glb-go">${esc(GT("link"))}</button></div></form>`;
  }

  /** The error line under a field, and the field itself marked (red border, aria-invalid) while it shows. */
  err(html) {
    const e = this.el?.querySelector("#glbErr"); if (e) e.innerHTML = html;
    const i = this.el?.querySelector("#glbNick, #glbCode"); if (i) { i.classList.toggle("bad", !!html); if (html) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid"); }
  }
  async onClick(e) {
    const t = e.target;
    const a = t.closest("[data-glb]"), inf = t.closest("[data-glb-i]");
    if (inf) { this.toggleInfo(inf, this.el); return; }
    const pt = t.closest("[data-glb-part]");
    if (pt) { if (pt.dataset.glbPart !== this.part) { this.part = pt.dataset.glbPart; this.paint(); if (this.part === "games" && !this.cache[this.key()]) this.load(); } return; }
    const pg = t.closest("[data-glb-page]"), md = t.closest("[data-glb-mode]"), gm = t.closest("[data-glb-game]");
    if (pg) { this.setPage(pg.dataset.glbPage); return; } // w62 a page dot, or "Show all time"
    if (md) { this.mode = md.dataset.glbMode; this.menuOpen = false; this.remember(); this.paint(); if (this.page !== "you" && !this.cache[this.key()]) this.load(); try { this.el?.querySelector("[data-glb=menu]")?.focus({ preventScroll: true }); } catch (_) {} return; }
    if (gm) { this.openGame(gm.dataset.glbGame); return; } // w62 a tile of the You page: that game in Review
    if (!a) return;
    const k = a.dataset.glb;
    if (k === "close") this.close();
    else if (k === "me") { const r = this.el.querySelector("#glbMe"); if (r) { r.scrollIntoView({ block: "center", behavior: matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); r.classList.remove("flash"); void r.offsetWidth; r.classList.add("flash"); } }
    else if (k === "play") { const g = this.game; this.close(true); try { g?.home?.chrome?.go?.("play"); } catch (_) {} } // r2 the invitation's Play
    else if (k === "retry") { this.state[this.key()] = null; this.paintBody(); this.flush().then(() => this.load()); }
    else if (k === "join" || k === "enter" || k === "board" || k === "code") { this.freshCode = false; this.menuOpen = false; this.go(k); }
    else if (k === "modeall") { this.mode = "all"; this.remember(); this.paint(); if (this.page !== "you") this.load(); try { this.el?.querySelector("[data-glb=menu]")?.focus({ preventScroll: true }); } catch (_) {} } // R6 the mode chip's ✕
    else if (k === "menu") { this.menuOpen = !this.menuOpen; this.paint(); try { this.el?.querySelector(this.menuOpen ? ".glb-mopt.on" : "[data-glb=menu]")?.focus({ preventScroll: true }); } catch (_) {} } // w62 the ⋯ menu: mode + your entry
    else if (k === "saved") { this.freshCode = false; this.go("board"); this.load(); }
    else if (k === "copy") { const d = load(); try { await navigator.clipboard.writeText(d.code); a.textContent = GT("copied"); } catch (_) { const p = this.el.querySelector(".glb-code"); try { const r = document.createRange(); r.selectNodeContents(p); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } catch (__) {} } }
    else if (k === "rotate" || k === "signout") {
      a.disabled = true; const r = await req("POST", "games/code", k === "signout" ? { signOut: true } : {}); a.disabled = false;
      if (r.status !== 200) { this.err(esc(GT("failed"))); return; }
      const d = load(); d.code = r.body.code; save(d); this.freshCode = true; this.paint();
      if (k === "signout") this.err(esc(GT("signedOut", { n: r.body.signedOut | 0 })));
    }
    else if (k === "use") { const i = this.el.querySelector("#glbNick"); if (i) i.value = a.dataset.v; this.err(""); }
    else if (k === "replace") this.submitEnter(true);
  }
  /** The join itself (the board's form and the Home prompt share it): { ok, code } or { err } (html, may hold a "Use name2" button). */
  async doJoin(nick) {
    nick = tidy(nick);
    if (!NICK_RE.test(nick) || !/[\p{L}\p{N}]/u.test(nick)) return { err: esc(GT("badNick")) };
    const r = await req("POST", "games/join", { nick });
    if (r.status === 409 && r.body.error === "taken") return { err: `${esc(GT("taken"))}${r.body.suggest ? ` <button type="button" class="nm-b" data-glb="use" data-v="${esc(r.body.suggest)}">${esc(GT("takeIt", { s: r.body.suggest }))}</button>` : ""}` };
    if (r.status === 400) return { err: esc(GT("badNick")) };
    if (r.status !== 200 && !(r.status === 409 && r.body.error === "joined")) return { err: esc(GT("failed")) };
    const d = load(); Object.assign(d, { joined: true, dev: device(), nick: r.body.nick || nick, relink: false, games: 0, bf: false, signedOut: false, refused: [] }); if (r.body.code) d.code = r.body.code; save(d);
    try { const p = JSON.parse(ls()?.getItem(LB.KEY || "colonist.lb.v1") || "null"); if (p && !p.optOut) { p.nick = r.body.nick || nick; p.nickPending = false; p.asked = true; ls()?.setItem(LB.KEY || "colonist.lb.v1", JSON.stringify(p)); } } catch (_) {} // one name on both boards
    await this.backfill(); // w54 your Past games come along (no box): the (i) says so
    setAsk("joined"); this.cache = {};
    this.linkMe = { games: 0, rank: null }; this.refreshLink(true); // the Play card: "This week: no games yet" at once, then the server's word (a backfill may add some)
    return { ok: true, code: r.body.code || null, nick: r.body.nick || nick };
  }
  async submitJoin(form) {
    const btn = form.querySelector(".glb-go"); btn.disabled = true; btn.textContent = GT("joining");
    const r = await this.doJoin(form.querySelector("#glbNick").value);
    btn.disabled = false; btn.textContent = GT("join");
    if (!r.ok) { this.err(r.err); return; }
    this.freshCode = !!r.code; this.go(r.code ? "code" : "board"); this.load();
  }
  async submitEnter(replace = false) {
    const raw = this.el.querySelector("#glbCode")?.value || "";
    if (raw.replace(/[\s-]/g, "").length !== 16) { this.err(esc(GT("badCode"))); return; }
    const btn = this.el.querySelector(".glb-go"); if (btn) btn.disabled = true;
    const r = await req("POST", "games/claim", { code: raw, ...(replace ? { replace: true } : {}) });
    if (btn) btn.disabled = false;
    if (r.status === 404 || r.status === 400) { this.err(esc(GT("badCode"))); return; }
    if (r.status === 429) { this.err(esc(GT("slow"))); return; }
    if (r.status === 409 && r.body.error === "linked") { this.err(`${esc(GT("replaceQ", { n: r.body.games | 0 }))} <button type="button" class="nm-b" data-glb="replace">${esc(GT("replaceGo"))}</button>`); return; }
    if (r.status !== 200) { this.err(esc(GT("failed"))); return; }
    const d = load(); Object.assign(d, { joined: true, dev: device(), nick: r.body.nick, code: raw.toUpperCase().replace(/[\s-]/g, "").match(/.{4}/g).join("-"), relink: false, games: r.body.games | 0, signedOut: false }); save(d);
    this.cache = {}; this.linkAt = 0; this.go("board"); this.load(); this.flush();
    say(GT("linked", { nick: r.body.nick || "" }));
    this.sync(); // the server's count of this name's games (the Settings line and the board)
  }

  // ── w53 the one-time name prompt (Home, Play tab, after the splash) ──
  /** Called whenever Home shows. Asks once: not when joined, answered before, opted out of the puzzle board, offline, or the server
   *  already knows this phone. Waits (up to a minute) while anything else is on screen: the splash, a sheet, a toast, another tab, an update. */
  maybePrompt(game) {
    if (typeof document === "undefined" || !this.on() || this._askT || this.askEl || askState() || this.joined() || puzzleData()?.optOut) return;
    let tries = 0;
    const tick = async () => {
      this._askT = 0;
      if (askState() || this.joined() || this.askEl) return;
      const st = this.askBlocked(game);
      if (st === "gone") return; // left Home (a game started): asked the next time Home opens
      if (st) { if (tries++ < 120) this._askT = setTimeout(tick, 500); return; }
      if (!this.me) { await this.sync(); if (!this.me) return; } // offline: not now
      if (this.joined()) { setAsk("joined"); return; } // the server knows this phone
      if (this.askBlocked(game)) { this._askT = setTimeout(tick, 500); return; }
      this.openAsk(game);
    };
    this._askT = setTimeout(tick, 1200);
  }
  askBlocked(g) {
    const h = g?.home;
    if (!h?.open || !g.onboardingHold) return "gone";
    if (h.tab !== "play" || !h.histReady || document.getElementById("splash") || window.__colonistUpdate) return "wait";
    if ((h.chrome && h.chrome.current() !== "play") || this.el) return "wait";
    if (document.querySelector(".nm-sheet, .sh-sheet-wrap, .tm-modal, .hs, .welcome, .dl-screen, .sh-toast")) return "wait";
    return "";
  }
  openAsk(game) {
    this.game = game || this.game; this.askEl?.remove();
    const d = load(), nick = d.nick || puzzleNick() || this.me?.nick || "", n = this.eligible().length;
    const el = document.createElement("div");
    el.className = "nm-sheet glb-ask"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "glbAskH"); el.setAttribute("data-i18n-skip", "");
    el.innerHTML = `<form class="nm-card glb-ask-card" novalidate tabindex="-1">
      <div class="glb-ask-h"><span class="glb-ask-ic" aria-hidden="true">${oicon("trophy")}</span><h3 id="glbAskH">${esc(GT("askT"))}</h3></div>
      ${this.pubLine("ask", "askP")}
      <label class="plb-lab glb-vh" for="glbNick">${esc(GT("nickLabel"))}</label>
      <input class="nm-in plb-in" type="text" id="glbNick" maxlength="16" autocomplete="nickname" autocapitalize="words" spellcheck="false" value="${esc(nick)}" placeholder="${esc(GT("nickLabel"))}" aria-describedby="glbErr">
      <p class="plb-sheet-err" id="glbErr" role="alert"></p>
      <div class="glb-btns"><button type="button" class="nm-b" data-glb-ask="skip" data-close>${esc(GT("skip"))}</button><button type="submit" class="nm-done glb-go">${esc(GT("join"))}</button></div></form>`;
    this.askEl = el;
    const err = (html) => { const e = el.querySelector("#glbErr"); if (e) e.innerHTML = html; const i = el.querySelector("#glbNick"); if (i) { i.classList.toggle("bad", !!html); if (html) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid"); } };
    el.addEventListener("click", async (e) => {
      const t = e.target, inf = t.closest("[data-glb-i]"), a = t.closest("[data-glb-ask], [data-glb]");
      if (inf) { this.toggleInfo(inf, el); return; }
      const k = a?.dataset.glbAsk || a?.dataset.glb;
      if (k === "skip") this.skipAsk();
      else if (k === "done") this.closeAsk();
      else if (k === "use") { el.querySelector("#glbNick").value = a.dataset.v; err(""); }
      else if (k === "copy") { try { await navigator.clipboard.writeText(load().code); a.textContent = GT("copied"); } catch (_) { const p = el.querySelector(".glb-code"); try { const r = document.createRange(); r.selectNodeContents(p); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } catch (__) {} } }
    });
    el.addEventListener("input", () => err(""));
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); el.querySelector("[data-close]")?.click(); } });
    el.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = el.querySelector("form"), btn = f.querySelector(".glb-go"); btn.disabled = true; btn.textContent = GT("joining");
      const r = await this.doJoin(f.querySelector("#glbNick").value);
      btn.disabled = false; btn.textContent = GT("join");
      if (!r.ok) { err(r.err); return; }
      if (!r.code) { this.closeAsk(); try { (await import("./toast.js")).toast?.({ text: GT("doneT", { nick: r.nick }), icon: "check" }); } catch (_) {} return; }
      this.askCode(r.nick);
    });
    document.body.appendChild(el);
    setTimeout(() => { try { el.querySelector("form").focus({ preventScroll: true }); } catch (_) {} }, 30); // no keyboard pops up by itself: Skip is one tap
  }
  /** Right after joining: the recovery code, compact, with Copy. */
  askCode(nick) {
    const el = this.askEl; if (!el) return;
    el.querySelector("form").outerHTML = `<div class="nm-card glb-ask-card" tabindex="-1">
      <div class="glb-ask-h"><span class="glb-ask-ic ok" aria-hidden="true">${oicon("check")}</span><h3 id="glbAskH">${esc(GT("doneT", { nick }))}</h3></div>
      <div class="glb-line"><p class="glb-p"><b>${esc(GT("codeT"))}</b> · ${esc(GT("codeP"))}</p>${this.infoBtn("acode")}</div>${this.infoHtml("acode", "codeMore")}
      <p class="glb-code" aria-label="${esc(GT("codeT"))}">${esc(load().code || "")}</p>
      <div class="glb-btns"><button type="button" class="nm-b" data-glb-ask="copy">${esc(GT("copy"))}</button><button type="button" class="nm-done glb-go" data-glb-ask="done" data-close>${esc(GT("done"))}</button></div></div>`;
    setTimeout(() => { try { el.querySelector(".glb-ask-card").focus({ preventScroll: true }); } catch (_) {} }, 30);
  }
  skipAsk() {
    setAsk("skip");
    const p = puzzleData() || { queue: [] }; if (!p.nick) { p.asked = true; try { ls()?.setItem(LB.KEY || "colonist.lb.v1", JSON.stringify(p)); } catch (_) {} } // the Daily puzzle does not ask again either
    this.closeAsk();
  }
  closeAsk() { this.askEl?.remove(); this.askEl = null; }

  // ── Settings ──
  settingsHtml() {
    if (!this.on()) return "";
    const d = load(), j = this.joined();
    // w57 a game the server would not take says why (the last of them; of the last 30 days); signed out from another phone: said here
    const ref = j ? (d.refused || []).filter((x) => x && Date.now() - (x.at || 0) < 30 * 864e5) : [];
    const note = ref.length ? `<small class="glb-note" data-glb-refused>${esc(GT(ref.length === 1 ? "refused1" : "refusedN", { n: ref.length, why: whyText(ref[ref.length - 1].why) }))}</small>` : "";
    return `<section class="sh-group glb-set" aria-labelledby="shGlbH" data-i18n-skip><h2 class="sh-group-h" id="shGlbH">${esc(GT("setT"))}</h2><div class="sh-group-card">
      <div class="sh-set-row"><div class="sh-set-t"><b>${esc(j ? GT("setOn", { nick: d.nick || "" }) : GT("setOff"))}</b><small${!j && d.signedOut ? " class=\"glb-note\" data-glb-signedout" : ""}>${esc(j ? GT((d.games | 0) === 1 ? "setSub1" : "setSub", { n: d.games | 0 }) : d.signedOut ? GT("signedOutHere") : GT("openSub"))}</small>${note}</div><button type="button" class="btn sm" data-glb-set="open">${esc(GT("setOpen"))}</button></div>
      ${j ? `<button type="button" class="sh-set-row sh-set-link plb-remove" data-glb-set="remove"><span class="sh-set-t"><b>${esc(GT("remove"))}</b><small data-glb-rmsg>${esc(GT(this.nameShared() ? "removeSubP" : "removeSub"))}</small></span></button>` : ""}</div></section>`;
  }
  /** The name is also this phone's Daily puzzle name: removing the games entry keeps it there (api deleteGamesMe). */
  nameShared() { const p = puzzleData(); return !!(p?.nick && !p.optOut && tidy(p.nick).toLowerCase() === tidy(load().nick).toLowerCase());
  }
  bindSettings(body, rerender, game) {
    if (!this.on()) return;
    body.querySelector('[data-glb-set="open"]')?.addEventListener("click", () => this.show(game));
    const rm = body.querySelector('[data-glb-set="remove"]');
    LB.armRemove(rm, GT("remove"), GT("removeSure"), async () => {
      const r = await req("DELETE", "games/me");
      if (r.status !== 200) { rm.querySelector("[data-glb-rmsg]").textContent = GT("failed"); return false; }
      save({ queue: [], sent: {} }); this.cache = {}; this.linkMe = null;
      rerender?.(); say(GT("removed"));
      return true;
    });
  }
}

let one = null;
/** The one games board of the app (made on first use; it listens for finished games from then on). */
export function gamesBoard() { return one || (one = new GamesBoard()); }
