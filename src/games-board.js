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
  return g;
}

const LIVE_AGE = 3 * 864e5, CATCHUP_MS = 2500; // w57 the server takes a live game up to 3 days old (api/src/lib/games.js LIVE_AGE); catch-up a moment after the start
const WHY = ["too_fast", "too_old", "day_cap", "bad_duration", "bad_turns", "bad_end", "bad_points", "bad_players", "bad_mode"];
/** w57 a refusal's reason as a short phrase ("played too fast"); anything else: "not accepted". */
const whyText = (w) => GT(WHY.includes(w) ? "why_" + w : "why_other");
const SORTS = ["games", "time", "win", "acc"], SCOPES = ["today", "week", "month", "all"];
const bigOn = () => CFG.GAMES_BIG === true;
const MODES_ALL = ["all", "classic", "rush", "seafarers", "big"], MODES = { includes: (k) => modesOn().includes(k) };
const modesOn = () => MODES_ALL.filter((k) => k !== "big" || bigOn()); // w51 "big" (Roar Special) only once the server takes it
const PERIODS = ["all", "month", "week", "today"], SEG_P = { all: "segAll", month: "segMonth", week: "segWeek", today: "segToday" }; // w54 All time first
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
    this.sort = SORTS.includes(v.sort) ? v.sort : "games"; this.mode = MODES.includes(v.mode) ? v.mode : "all"; this.scopeSet = v.v === 2 && SCOPES.includes(v.scope); this.scope = this.scopeSet ? v.scope : "all"; this.alt = {}; // w54 All time unless you chose a period (v2: before w54 the period was saved without a choice)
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
        save(d);
      }
      if (sentOne) { this.cache = {}; this.alt = {}; this.refreshLink(true); } // the Play card's "This week: #5 · 6 games" (w57 the boards only refetched when a game went in: a catch-up with nothing to send leaves the open board alone)
    })().finally(() => { this.busy = null; if (this.el && this.view === "board") { this.paint(); if (this.part !== "daily" && !this.cache[this.key()]) this.load(); } });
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
    const me = this.linkMe; if (!me) return GT("setOn", { nick: load().nick || "" });
    const n = me.games | 0, g = GT(n === 1 ? "game" : "games");
    return !n ? GT("linkNone") : me.rank ? GT("linkMe", { r: me.rank, n, g }) : GT("linkMeN", { n, g });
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
    req("GET", "games/board?scope=week&mode=all&sort=games").then((r) => { if (r.status === 200 && r.body.me) { this.linkMe = r.body.me; paint(); } });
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
    el.addEventListener("change", (e) => { const x = e.target.closest("[data-glb-sel]"); if (!x) return; this[x.dataset.glbSel] = x.value; if (x.dataset.glbSel === "scope") this.scopeSet = true; this.remember(); this.paint(); if (!this.cache[this.key()]) this.load(); });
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
  key() { return `${this.scope}|${this.mode}|${this.sort}`; }
  /** w54 a board kept for a look elsewhere (cache, or one fetch at a time per key): null when it failed. */
  fetchB(scope, mode, sort) {
    const k = `${scope}|${mode}|${sort}`;
    if (this.cache[k]) return Promise.resolve(this.cache[k]);
    this.inflight = this.inflight || {};
    return (this.inflight[k] = this.inflight[k] || req("GET", `games/board?scope=${scope}&mode=${mode}&sort=${sort}`).then((r) => {
      delete this.inflight[k];
      if (r.status === 200 && Array.isArray(r.body.top)) { this.cache[k] = r.body; this.state[k] = "ok"; return r.body; }
      return null;
    }));
  }
  /** w54 an empty period, or you not in it: the all-time board (fetched once, cached) says whether there is anything, and your all-time place. */
  async probe() {
    const k = this.key(), b = this.cache[k]; if (!b) return;
    const needBoard = !(b.top || []).length, needMe = this.joined() && !(b.me && b.me.games > 0);
    const x = (!needBoard && !needMe) || this.scope === "all" ? null : await this.fetchB("all", this.mode, this.sort), alt = {};
    if ((!needBoard && !needMe) || this.scope === "all") {} // nothing to look up: this is all time
    else if (!x) alt.fail = true;
    else { if (needBoard && (x.top || []).length) alt.board = "all"; if (needMe && x.me && x.me.games > 0) alt.me = { s: "all", me: x.me }; }
    this.alt[k] = alt;
    if (this.el && this.view === "board" && k === this.key()) this.paintBody();
  }
  async load({ quiet = false } = {}) {
    const k = this.key();
    const r = await req("GET", `games/board?scope=${this.scope}&mode=${this.mode}&sort=${this.sort}`);
    if (r.status === 200 && Array.isArray(r.body.top)) { this.cache[k] = r.body; this.state[k] = "ok"; if (this.scope === "week" && this.mode === "all" && r.body.me) this.linkMe = r.body.me; } else if (!this.cache[k]) this.state[k] = "err"; // a failed refresh keeps the last board
    if (!quiet && this.el && this.view === "board" && k === this.key()) { this.paintBody(); this.probe(); }
  }
  remember() { try { ls()?.setItem("colonist.glb.view", JSON.stringify({ sort: this.sort, mode: this.mode, ...(this.scopeSet ? { scope: this.scope, v: 2 } : {}) })); } catch (_) {} }

  paint() {
    if (!this.el) return;
    const sc = this.el.querySelector(".glb-scroll");
    const daily = this.view === "board" && this.part === "daily" && this.dailyLb();
    this.el.classList.toggle("glb-part-daily", !!daily);
    const parts = this.partHtml(), pt = this.el.querySelector("[data-glb-parts]"); // w53 R4: the switch IS the title row (header-style), not a control row of its own
    if (pt) pt.innerHTML = parts; this.el.classList.toggle("glb-has-parts", !!parts);
    sc.innerHTML = (this.view === "join" ? this.joinHtml() : this.view === "code" ? this.codeHtml() : this.view === "enter" ? this.enterHtml() : daily ? daily.cardHtml() : this.boardHtml());
    if (daily) daily.bind(sc);
    this.watchMe();
    if (this.view === "join" || this.view === "enter") setTimeout(() => { try { sc.querySelector("input[type=text]")?.focus({ preventScroll: true }); } catch (_) {} }, 30);
  }
  /** w53 the Daily puzzle board (src/leaderboard.js), when this app has one: the tab shows it too. */
  dailyLb() { const lb = this.game?.dailyUi?.pz?.lb; return lb?.on?.() ? lb : null; }
  /** In the tab: "Games  Daily puzzle" as the title row, header-style (underlined, not a segmented control: the Played/Time sort below is one). */
  partHtml() {
    if (!this.tabMode || !this.dailyLb() || this.view !== "board") return "";
    return `<div class="glb-parts" role="radiogroup" aria-label="${esc(GT("tabT"))}">${["games", "daily"].map((k) => `<button type="button" role="radio" data-glb-part="${k}" aria-checked="${this.part === k}" class="${this.part === k ? "on" : ""}">${esc(GT(k === "games" ? "partGames" : "partDaily"))}</button>`).join("")}</div>`;
  }
  paintBody() { const b = this.el?.querySelector("[data-glb-body]"); if (b) b.innerHTML = this.bodyHtml(); this.watchMe(); }
  /** w53 the "You: #59" chip hides while your own row is in view. */
  watchMe() {
    try { this._io?.disconnect(); } catch (_) {}
    const sc = this.el?.querySelector(".glb-scroll"), row = sc?.querySelector("#glbMe"), chip = sc?.querySelector(".glb-mechip");
    if (!row || !chip || typeof IntersectionObserver === "undefined") return;
    // w58 decide at once, before the next frame: a repaint (the minute refresh, back to the front) drew the chip shown and the observer only
    // hid it a frame later, so with your row in view (you at #1) the chip blinked on every refresh
    try { const a = sc.getBoundingClientRect(), r = row.getBoundingClientRect(), vis = Math.max(0, Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top)); chip.classList.toggle("off", r.height > 0 && vis / r.height >= 0.6); } catch (_) {}
    this._io = new IntersectionObserver((es) => { for (const e of es) chip.classList.toggle("off", e.isIntersecting); }, { root: sc, threshold: 0.6 });
    this._io.observe(row);
  }

  /** w53 an (i) tap: the details stay out of sight until asked for. `id` names the detail; it stays open across repaints. */
  infoBtn(id, cls = "", label = "") { const on = !!this.more?.[id]; return `<button type="button" class="glb-i${cls}" data-glb-i="${id}" aria-expanded="${on}" aria-controls="glbM-${id}"${label ? "" : ` aria-label="${esc(GT("info"))}"`}>${label ? `<span class="glb-tag">${esc(label)}</span>` : ""}${INFO}</button>`; }
  infoHtml(id, key) { return `<p class="glb-more" id="glbM-${id}"${this.more?.[id] ? "" : " hidden"}>${esc(GT(key))}</p>`; }
  toggleInfo(b, root) { this.more = this.more || {}; const id = b.dataset.glbI, on = !this.more[id]; this.more[id] = on; b.setAttribute("aria-expanded", String(on)); const p = root.querySelector(`#glbM-${id}`); if (p) p.hidden = !on; }
  seg(name, keys, cur, label, txt) {
    return `<div class="sh-seg glb-seg" role="radiogroup" aria-label="${esc(label)}">${keys.map((k) => `<button type="button" role="radio" data-glb-${name}="${k}" aria-checked="${k === cur}" class="${k === cur ? "on" : ""}">${esc(GT(txt(k)))}</button>`).join("")}</div>`;
  }
  /** w53 a compact picker (a native select dressed as a chip): Mode and Period sit in one row. */
  pick(name, keys, label, txt) {
    return `<label class="glb-sel${this[name] !== keys[0] && name === "mode" ? " on" : ""}"><span class="glb-vh">${esc(label)}</span><select data-glb-sel="${name}">${keys.map((k) => `<option value="${k}"${k === this[name] ? " selected" : ""}>${esc(GT(txt(k)))}</option>`).join("")}</select>${DOWN}</label>`;
  }
  /** w54 Mode: a compact picker beside the period row; its face says "All" (R6), or, filtering, a teal sliders icon with the mode as a chip below. */
  modePick() {
    const on = this.mode !== "all";
    return `<label class="glb-sel glb-mode${on ? " on" : ""}"><span class="glb-mode-f" aria-hidden="true">${on ? oicon("sliders") : esc(GT("mAll"))}</span><span class="glb-vh">${esc(GT("modeL"))}</span><select data-glb-sel="mode" aria-label="${esc(GT("modeL"))}">${modesOn().map((k) => `<option value="${k}"${k === this.mode ? " selected" : ""}>${esc(GT(PICK_T.mode[k]))}</option>`).join("")}</select>${DOWN}</label>`;
  }
  boardHtml() {
    const d = load(), j = this.joined();
    const head = `<section class="sh-card glb-card glb-board" aria-labelledby="glbBH"><h2 id="glbBH" class="glb-vh">${esc(GT("title"))}</h2>
      ${this.seg("sort", SORTS, this.sort, GT("sort"), (k) => SORT_T[k])}
      <div class="glb-filt">${this.seg("scope", PERIODS, this.scope, GT("scope"), (k) => SEG_P[k])}${this.modePick()}</div>
      ${this.mode !== "all" ? `<div class="glb-mchips"><button type="button" class="glb-mchip" data-glb="modeall" aria-label="${esc(GT("modeClear", { m: GT(PICK_T.mode[this.mode]) }))}">${esc(GT(PICK_T.mode[this.mode]))}${XS}</button></div>` : ""}
      <div class="glb-body" data-glb-body aria-live="polite">${this.bodyHtml()}</div></section>`;
    return this.infoHtml("self", "selfMore") + (j ? head + this.mineHtml(d) : this.ctaHtml(d) + head); // w53 not joined: the way in comes first
  }
  bodyHtml() {
    const k = this.key(), b = this.cache[k], st = this.state[k];
    if (!b) return st === "err" ? `<div class="plb-err" role="status"><b>${esc(GT("offline"))}</b><small>${esc(GT("offlineSub"))}</small><button type="button" class="btn sm" data-glb="retry">${esc(GT("retry"))}</button></div>` : `<p class="plb-msg">${esc(GT("loading"))}</p>`;
    // w49 every row shows Games and Win % side by side (the sorted one in bold); w53 + Time played. Three number columns: Games, Time and
    // Win % (Accuracy in place of Win % when sorting by it); what is left goes to the subline.
    const accTxt = (x) => (x.acc == null ? "–" : (isNL() ? x.acc.toFixed(1).replace(".", ",") : x.acc.toFixed(1)));
    const accCol = this.sort === "acc", j = this.joined();
    const cell = (k, t) => `<b class="glb-c${k === "time" ? " glb-t" : ""}${this.sort === k ? " on" : ""}">${esc(t)}</b>`;
    const sub = (x) => (accCol ? GT("winSub", { n: x.win }) : x.acc == null ? `${x.wins} ${GT("won")}` : `${GT("sAcc")} ${accTxt(x)}`);
    // w53 not ranked yet: say what it takes ("From 10 games (4 to go)"), on as many lines as it needs
    const why = (x) => {
      if (this.sort === "time") return GT("timeUnknown");
      const min = b.min | 0, have = accCol ? x.accN | 0 : x.games | 0;
      return GT(accCol ? "fromRev" : "fromN", { n: min, k: Math.max(1, min - have) });
    };
    const notRanked = (x) => x.me && x.ok === false;
    const row = (x) => `<li class="plb-row glb-row${x.me ? " me" : ""}"${x.me ? ' aria-current="true" id="glbMe"' : ""}><span class="plb-rank glb-rk${x.rank >= 1 && x.rank <= 3 ? " glb-r" + x.rank : ""}">${x.rank ?? "–"}</span><span class="glb-who"><span class="plb-nick glb-nick"><span class="glb-nm">${esc(x.nick || "")}</span>${x.me ? `<em class="plb-you">${esc(GT("you"))}</em>` : ""}</span><small>${esc(sub(x))}</small></span>${cell("games", String(x.games))}${cell("time", fmtTime(x.time))}${accCol ? cell("acc", accTxt(x)) : cell("win", `${x.win}%`)}${notRanked(x) ? `<small class="glb-why">${esc(why(x))}</small>` : ""}</li>`;
    const hd = (k, key, t = "") => `<small class="glb-c${t}${this.sort === k ? " on" : ""}" aria-hidden="true">${esc(GT(key))}</small>`;
    const top = b.top || [], me = b.me, inTop = top.some((x) => x.me);
    // w53 your place sits in the column-header band, which sticks to the top while the list scrolls; a tap jumps to your row.
    // It hides while your own row is in view (an IntersectionObserver, see watchMe).
    const left = me && me.ok === false && this.sort !== "time" ? Math.max(1, (b.min | 0) - (accCol ? me.accN | 0 : me.games | 0)) : 0; // not ranked yet: "You: 3 to go"
    const r0 = me && me.ok !== false && me.rank ? "#" + me.rank : "–";
    const chip = j && me && me.games > 0
      ? `<button type="button" class="glb-mechip" data-glb="me" aria-label="${esc(GT("meJump", { r: me.ok !== false && me.rank ? "#" + me.rank : GT("notRanked"), n: me.games, g: GT(me.games === 1 ? "game" : "games") }))}">${esc(this.mode !== "all" ? (left ? GT("meChipKM", { k: left, m: GT(PICK_T.mode[this.mode]) }) : GT("meChipM", { r: r0, m: GT(PICK_T.mode[this.mode]) })) : left ? GT("meChipK", { k: left }) : GT("meChip", { r: r0 }))}</button>` : "";
    const headRow = `<div class="plb-row glb-row glb-hd"><span class="glb-hd-me">${chip}</span>${hd("games", "sGames")}${hd("time", "sTime", " glb-t")}${accCol ? hd("acc", "sAcc") : hd("win", "sWin")}</div>`;
    // w54 an empty period says which ("Nobody played today yet"), and offers the nearest period with rows; joined but not in this period:
    // where you are instead ("Today: no games yet. This month: #1 · 2 games"), never "not on it yet" (that is only for no games at all)
    const alt = this.alt[k], P = (s) => GT(PICK_T.scope[s]), lc = (t) => t.charAt(0).toLocaleLowerCase() + t.slice(1);
    let to = !top.length && alt?.board ? alt.board : null;
    let html = (top.length ? `${headRow}<ol class="plb-list">${top.map(row).join("")}</ol>` : `<p class="plb-msg glb-empty">${esc(this.mode === "all" ? GT(this.scope === "all" ? "empty" : "empty_" + this.scope) : GT("emptyMode", { t: GT(this.scope === "all" ? "empty" : "empty_" + this.scope), m: GT(PICK_T.mode[this.mode]) }))}</p>`);
    if (me && !inTop && me.nick && me.games > 0) html += `<ol class="plb-list plb-mine">${row(me)}</ol>`;
    else if (j && !inTop && (!me || !(me.games > 0))) {
      const m = alt?.me?.me;
      if (m) { html += `<p class="glb-zero glb-else">${esc(GT("meElse", { q: lc(P(alt.me.s)), r: m.ok !== false && m.rank ? "#" + m.rank : GT("notRanked"), n: m.games, g: GT(m.games === 1 ? "game" : "games") }))}</p>`; to = to || alt.me.s; }
      else if (alt && !alt.fail && this.mode === "all") html += `<p class="glb-zero">${esc(GT("zeroMe"))}</p>`; // no games at all: not on it yet (a mode filter: the empty line says enough)
    }
    if (to) html += `<button type="button" class="nm-b glb-show" data-glb-scope="${to}">${esc(GT("showP", { p: lc(P(to)) }))}</button>`;
    const mineShown = me && !inTop && me.nick && me.games > 0 && me.ok === false; // your row already says what it takes
    const min = b.min && this.sort !== "games" && this.sort !== "time" && !mineShown ? (accCol ? GT("minNoteAcc", { n: b.min }) : GT("minNote", { what: GT("sWin"), n: b.min })) : "";
    if (b.count | 0) html += `<p class="plb-note glb-foot"><span>${b.count | 0} ${esc(GT((b.count | 0) === 1 ? "player" : "players"))}${this.mode !== "all" ? ` · ${esc(GT(PICK_T.mode[this.mode]))}` : ""}</span>${min ? `<span>${esc(min)}</span>` : ""}</p>`;
    return html;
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
    const code = d.code ? `<p class="glb-code" aria-label="${esc(GT("codeT"))}">${esc(d.code)}</p><div class="glb-btns"><button type="button" class="nm-b" data-glb="copy">${esc(GT("copy"))}</button><button type="button" class="nm-done glb-go" data-glb="${fresh ? "saved" : "board"}">${esc(fresh ? GT("saved") : GT("back"))}</button></div>` : `<p class="glb-warn">${esc(GT("noCode"))}</p>`;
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
    const s = t.closest("[data-glb-sort]"), a = t.closest("[data-glb]"), inf = t.closest("[data-glb-i]");
    if (inf) { this.toggleInfo(inf, this.el); return; }
    const pt = t.closest("[data-glb-part]");
    if (pt) { if (pt.dataset.glbPart !== this.part) { this.part = pt.dataset.glbPart; this.paint(); if (this.part === "games" && !this.cache[this.key()]) this.load(); } return; }
    const sp = t.closest("[data-glb-scope]");
    if (sp) { this.scope = sp.dataset.glbScope; this.scopeSet = true; this.remember(); this.paint(); this.load(); return; } // w54 "Show this month"
    if (s) { this.sort = s.dataset.glbSort; this.remember(); this.paint(); if (!this.cache[this.key()]) this.load(); return; } // Mode and Period: the pickers' "change"
    if (!a) return;
    const k = a.dataset.glb;
    if (k === "close") this.close();
    else if (k === "me") { const r = this.el.querySelector("#glbMe"); if (r) { r.scrollIntoView({ block: "center", behavior: matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); r.classList.remove("flash"); void r.offsetWidth; r.classList.add("flash"); } }
    else if (k === "retry") { this.state[this.key()] = null; this.paintBody(); this.flush().then(() => this.load()); }
    else if (k === "join" || k === "enter" || k === "board" || k === "code") { this.freshCode = false; this.go(k); }
    else if (k === "modeall") { this.mode = "all"; this.remember(); this.paint(); this.load(); try { this.el?.querySelector("[data-glb-sel=mode]")?.focus({ preventScroll: true }); } catch (_) {} } // R6 the mode chip's ✕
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
