// w48 GAMES LEADERBOARD (client). Off when the API address is empty (src/leaderboard-config.js): then nothing here shows and nothing is sent.
//   - opt-in: nothing is sent until you press Join on the board. Then, after each game you finish against bots (not pass & play, not the Lab),
//     a SUMMARY is sent: date, mode, players, bot levels, your points, won/lost, accuracy (once the review is final). No moves, no replay.
//     The history (src/history.js) fires "colonist:gameSaved" with the game's entry; offline: queued in localStorage and sent later.
//   - identity: the same device id as the Daily puzzle board (localStorage "colonist.lb.v1", X-Device-Id). Joining makes a games identity on the
//     server and shows a RECOVERY CODE once (kept on this phone to show again); "Enter your code" on another phone links that phone to it.
//   - the nickname is the Daily puzzle nickname (one name on both boards).
//   - backfill: when joining, a checkbox (off by default) also sends the summaries of the finished games already in Past games, once.
//   - boards: Games / Win % / Accuracy × All / Classic / Rush / Seafarers × Today / Week / Month / All time, labelled self-reported.
//   - Settings: status, recovery code (show, new, new + sign out other phones), remove me.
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
const CHEV = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 5 7 7-7 7"/></svg>`;

// ── storage ──
export const GKEY = "colonist.glb.v1";
const ls = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (_) { return null; } };
function load() { try { const d = JSON.parse(ls()?.getItem(GKEY) || "null"); if (d && typeof d === "object") return { queue: [], sent: {}, ...d }; } catch (_) {} return { queue: [], sent: {} }; }
function save(d) { try { const ids = Object.keys(d.sent || {}); if (ids.length > 400) for (const k of ids.slice(0, ids.length - 400)) delete d.sent[k]; ls()?.setItem(GKEY, JSON.stringify(d)); } catch (_) {} }
const device = () => (LB.lbDevice ? LB.lbDevice() : null);
const req = (m, p, b) => (LB.lbReq ? LB.lbReq(m, p, b) : Promise.resolve({ status: 0, body: {} }));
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

const bigOn = () => CFG.GAMES_BIG === true;
const SORTS = ["games", "win", "acc"], SCOPES = ["today", "week", "month", "all"];
const MODES_ALL = ["all", "classic", "rush", "seafarers", "big"], MODES = { includes: (k) => modesOn().includes(k) };
const modesOn = () => MODES_ALL.filter((k) => k !== "big" || bigOn()); // w51 "big" only once the server takes it
const MODE_T = { all: "mAll", classic: "mClassic", rush: "mRush", seafarers: "mSea", big: "mBig" }, SORT_T = { games: "sGames", win: "sWin", acc: "sAcc" };

export class GamesBoard {
  constructor() {
    this.cache = {}; this.state = {}; this.el = null; this.view = "board"; this.busy = null; this.game = null; this.me = null;
    const v = (() => { try { return JSON.parse(ls()?.getItem("colonist.glb.view") || "null") || {}; } catch (_) { return {}; } })();
    this.sort = SORTS.includes(v.sort) ? v.sort : "games"; this.mode = MODES.includes(v.mode) ? v.mode : "all"; this.scope = SCOPES.includes(v.scope) ? v.scope : "week";
    if (typeof document !== "undefined") {
      try { document.addEventListener("colonist:gameSaved", (e) => this.afterGame(e.detail)); addEventListener("online", () => this.flush()); } catch (_) {}
    }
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
  /** Send the queue. Keeps a game on a network error / 5xx / 429 slow_down; drops it on a refusal. */
  flush() {
    if (!this.on() || !this.joined()) return Promise.resolve();
    if (this.busy) return this.busy;
    this.busy = (async () => {
      const tried = new Set(); // a game queued while this runs (its accuracy, say) is sent in the same run
      for (let g; (g = load().queue.find((x) => !tried.has(x.id + ":" + (x.acc ?? "")))); ) {
        tried.add(g.id + ":" + (g.acc ?? ""));
        const r = await req("POST", "games/result", { game: g });
        if (r.status === 0 || r.status >= 500 || r.status === 404 || (r.status === 429 && r.body.error !== "day_cap")) break; // 404: the server has no games routes (yet / rolled back): keep
        const d = load(); d.queue = d.queue.filter((x) => x.id !== g.id);
        if (r.status === 403) { d.joined = false; d.queue = []; save(d); break; } // signed out from another phone
        d.sent[g.id] = r.status === 200 ? (g.acc != null ? 2 : 1) : 2;
        if (r.status === 200 && !r.body.dup) d.games = (d.games | 0) + 1;
        save(d);
      }
      this.cache = {};
    })().finally(() => { this.busy = null; if (this.el && this.view === "board") this.paint(); });
    return this.busy;
  }

  // ── the entry points: a link card (Play tab) and the Settings group ──
  linkHtml() {
    if (!this.on()) return "";
    return `<button type="button" class="sh-card dl-link glb-link" data-glb-open data-i18n-skip><span class="dl-link-ic">${oicon("trophy")}</span><span class="dl-link-t"><b>${esc(GT("open"))}</b><small>${esc(GT("openSub"))}</small></span>${CHEV}</button>`;
  }
  bindLink(root, game) { if (!this.on()) return; root.querySelectorAll("[data-glb-open]").forEach((b) => b.addEventListener("click", () => { game?.sfx?.click?.(); this.open(game); })); }

  // ── the sheet ──
  open(game = this.game) {
    if (typeof document === "undefined" || !this.on()) return;
    this.game = game || null; this.close(); this.view = "board";
    const el = document.createElement("div");
    el.className = "hs glb"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "glbH"); el.setAttribute("data-i18n-skip", "");
    el.innerHTML = `<div class="hs-bar"><button type="button" class="hs-x" data-glb="close" aria-label="${esc(GT("back"))}">${BACK}</button><div><h3 id="glbH">${esc(GT("title"))}</h3><small>${esc(GT("selfShort"))}</small></div></div><div class="hs-scroll glb-scroll"></div>`;
    this.el = el;
    el.addEventListener("click", (e) => this.onClick(e));
    el.addEventListener("input", (e) => { if (e.target.matches("#glbNick, #glbCode")) this.err(""); });
    el.addEventListener("submit", (e) => { e.preventDefault(); const f = e.target.closest("[data-glb-form]"); if (f?.dataset.glbForm === "join") this.submitJoin(f); else if (f) this.submitEnter(false); });
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); this.view === "board" ? this.close() : this.go("board"); } });
    document.body.appendChild(el);
    this.paint();
    setTimeout(() => { try { el.querySelector(".hs-x").focus({ preventScroll: true }); } catch (_) {} }, 30);
    this.sync().then(() => { this.flush(); this.load(); });
  }
  close() { this.el?.remove(); this.el = null; }
  go(view) { this.view = view; this.paint(); try { this.el?.querySelector(".glb-scroll")?.scrollTo(0, 0); } catch (_) {} }
  /** The server's word on this device (joined? signed out by another phone?). */
  async sync() {
    const r = await req("GET", "games/me");
    if (r.status !== 200) return;
    this.me = r.body; const d = load();
    if (r.body.joined) { Object.assign(d, { joined: true, dev: device(), nick: r.body.nick, games: r.body.games }); }
    else if (d.joined) { d.joined = false; d.relink = true; }
    if (!r.body.joined && r.body.nick && !d.nick) d.nick = r.body.nick;
    save(d);
    if (this.el) this.paint();
  }
  key() { return `${this.scope}|${this.mode}|${this.sort}`; }
  async load() {
    const k = this.key();
    const r = await req("GET", `games/board?scope=${this.scope}&mode=${this.mode}&sort=${this.sort}`);
    if (r.status === 200 && Array.isArray(r.body.top)) { this.cache[k] = r.body; this.state[k] = "ok"; } else this.state[k] = "err";
    if (this.el && this.view === "board" && k === this.key()) this.paintBody();
  }
  remember() { try { ls()?.setItem("colonist.glb.view", JSON.stringify({ sort: this.sort, mode: this.mode, scope: this.scope })); } catch (_) {} }

  paint() {
    if (!this.el) return;
    const sc = this.el.querySelector(".glb-scroll");
    sc.innerHTML = this.view === "join" ? this.joinHtml() : this.view === "code" ? this.codeHtml() : this.view === "enter" ? this.enterHtml() : this.boardHtml();
    if (this.view === "join" || this.view === "enter") setTimeout(() => { try { sc.querySelector("input[type=text]")?.focus({ preventScroll: true }); } catch (_) {} }, 30);
  }
  paintBody() { const b = this.el?.querySelector("[data-glb-body]"); if (b) b.innerHTML = this.bodyHtml(); }

  seg(name, keys, cur, label, txt) {
    return `<div class="sh-seg glb-seg" role="radiogroup" aria-label="${esc(label)}">${keys.map((k) => `<button type="button" role="radio" data-glb-${name}="${k}" aria-checked="${k === cur}" class="${k === cur ? "on" : ""}">${esc(GT(txt(k)))}</button>`).join("")}</div>`;
  }
  boardHtml() {
    const d = load(), j = this.joined();
    const head = `<section class="sh-card glb-card" aria-labelledby="glbBH"><h2 id="glbBH" class="glb-vh">${esc(GT("title"))}</h2>
      ${this.seg("sort", SORTS, this.sort, GT("sort"), (k) => SORT_T[k])}
      <div class="glb-chips" role="radiogroup" aria-label="${esc(GT("modeL"))}">${modesOn().map((k) => `<button type="button" role="radio" data-glb-mode="${k}" aria-checked="${k === this.mode}" class="${k === this.mode ? "on" : ""}">${esc(GT(MODE_T[k]))}</button>`).join("")}</div>
      ${this.seg("scope", SCOPES, this.scope, GT("scope"), (k) => k)}
      <div class="glb-body" data-glb-body aria-live="polite">${this.bodyHtml()}</div>
      <p class="glb-self">${esc(GT("self"))}</p></section>`;
    const foot = j ? this.mineHtml(d) : this.ctaHtml(d);
    return head + foot;
  }
  bodyHtml() {
    const k = this.key(), b = this.cache[k], st = this.state[k];
    if (!b) return st === "err" ? `<div class="plb-err" role="status"><b>${esc(GT("offline"))}</b><small>${esc(GT("offlineSub"))}</small><button type="button" class="btn sm" data-glb="retry">${esc(GT("retry"))}</button></div>` : `<p class="plb-msg">${esc(GT("loading"))}</p>`;
    // w49 every row shows Games and Win % side by side (the sorted one in bold); accuracy is the subline, or a third column when sorting by it
    const accTxt = (x) => (x.acc == null ? "–" : (isNL() ? x.acc.toFixed(1).replace(".", ",") : x.acc.toFixed(1)));
    const accCol = this.sort === "acc";
    const cell = (k, t) => `<b class="glb-c${this.sort === k ? " on" : ""}">${esc(t)}</b>`;
    const sub = (x) => (accCol ? `${x.accN} ${GT("reviewed")}` : x.acc == null ? `${x.wins} ${GT("won")}` : `${GT("sAcc")} ${accTxt(x)}`);
    const row = (x) => `<li class="plb-row glb-row${accCol ? " c3" : ""}${x.me ? " me" : ""}"${x.me ? ' aria-current="true"' : ""}><span class="plb-rank">${x.rank ?? "–"}</span><span class="glb-who"><span class="plb-nick">${esc(x.nick || "")}${x.me ? ` <em class="plb-you">${esc(GT("you"))}</em>` : ""}</span><small>${esc(x.me && x.ok === false ? GT("notYet") + " · " + sub(x) : sub(x))}</small></span>${cell("games", String(x.games))}${cell("win", `${x.win}%`)}${accCol ? cell("acc", accTxt(x)) : ""}</li>`;
    const headRow = `<div class="plb-row glb-row glb-hd${accCol ? " c3" : ""}" aria-hidden="true"><span></span><span></span><small class="glb-c">${esc(GT("sGames"))}</small><small class="glb-c">${esc(GT("sWin"))}</small>${accCol ? `<small class="glb-c">${esc(GT("sAcc"))}</small>` : ""}</div>`;
    const top = b.top || [];
    let html = top.length ? `${headRow}<ol class="plb-list">${top.map(row).join("")}</ol>` : `<p class="plb-msg">${esc(GT("empty"))}</p>`;
    if (b.me && !top.some((x) => x.me) && b.me.nick && (b.me.games > 0)) html += `<ol class="plb-list plb-mine">${row(b.me)}</ol>`;
    if (b.min) html += `<p class="plb-note">${esc(this.sort === "acc" ? GT("minNoteAcc", { n: b.min }) : GT("minNote", { what: GT("sWin"), n: b.min }))}</p>`;
    html += `<p class="plb-note">${b.count | 0} ${esc(GT((b.count | 0) === 1 ? "player" : "players"))}</p>`;
    return html;
  }
  ctaHtml(d) {
    return `<section class="sh-card glb-card glb-cta" aria-labelledby="glbJH"><h2 id="glbJH">${esc(GT("joinT"))}</h2>
      ${d.relink ? `<p class="glb-warn" role="status">${esc(GT("relink"))}</p>` : ""}
      <p class="glb-p">${esc(GT("joinP"))}</p>
      <button type="button" class="btn primary block" data-glb="join">${esc(GT("join"))}</button>
      <button type="button" class="btn block glb-alt" data-glb="enter">${esc(GT("haveCode"))}</button></section>`;
  }
  mineHtml(d) {
    return `<section class="sh-card glb-card" aria-labelledby="glbMH"><h2 id="glbMH">${esc(GT("setOn", { nick: d.nick || "" }))}</h2>
      <p class="glb-p">${esc(GT((d.games | 0) === 1 ? "setSub1" : "setSub", { n: d.games | 0 }))}</p>
      <button type="button" class="sh-set-row sh-set-link glb-rowbtn" data-glb="code"><span class="sh-set-t"><b>${esc(GT("showCode"))}</b><small>${esc(GT("showCodeSub"))}</small></span>${CHEV}</button></section>`;
  }
  eligible() { const ms = this.game?.hist?.metas || []; return ms.map(summaryOf).filter((g) => g && g.ms >= 120e3 && g.end <= Date.now()); }
  joinHtml() {
    const d = load(), nick = d.nick || puzzleNick() || this.me?.nick || "", n = this.eligible().length;
    return `<form class="sh-card glb-card glb-form" data-glb-form="join" novalidate><h2>${esc(GT("joinT"))}</h2>
      <p class="glb-p">${esc(GT("joinP"))}</p>
      <label class="plb-lab" for="glbNick">${esc(GT("nickLabel"))}</label>
      <input class="nm-in plb-in" type="text" id="glbNick" maxlength="16" autocomplete="nickname" autocapitalize="words" spellcheck="false" value="${esc(nick)}" aria-describedby="glbNickH glbErr">
      <p class="glb-hint" id="glbNickH">${esc(GT("nickHint"))}</p>
      ${n ? `<label class="glb-check"><input type="checkbox" id="glbBf"><span><b>${esc(GT("backfill", { n }))}</b><small>${esc(GT("backfillSub"))}</small></span></label>` : ""}
      <p class="plb-sheet-err" id="glbErr" role="alert"></p>
      <div class="glb-btns"><button type="button" class="nm-b" data-glb="board">${esc(GT("back"))}</button><button type="submit" class="nm-done glb-go">${esc(GT("join"))}</button></div></form>`;
  }
  codeHtml() {
    const d = load(), fresh = !!this.freshCode;
    const code = d.code ? `<p class="glb-code" aria-label="${esc(GT("codeT"))}">${esc(d.code)}</p><div class="glb-btns"><button type="button" class="nm-b" data-glb="copy">${esc(GT("copy"))}</button><button type="button" class="nm-done glb-go" data-glb="${fresh ? "saved" : "board"}">${esc(fresh ? GT("saved") : GT("back"))}</button></div>` : `<p class="glb-warn">${esc(GT("noCode"))}</p>`;
    return `<section class="sh-card glb-card" aria-labelledby="glbCH"><h2 id="glbCH">${esc(GT("codeT"))}</h2><p class="glb-p">${esc(GT("codeP"))}</p>${code}
      <p class="plb-sheet-err" id="glbErr" role="status"></p></section>
      ${fresh ? "" : `<section class="sh-card glb-card"><button type="button" class="sh-set-row sh-set-link glb-rowbtn" data-glb="rotate"><span class="sh-set-t"><b>${esc(GT("newCode"))}</b><small>${esc(GT("newCodeSub"))}</small></span></button>
      <button type="button" class="sh-set-row sh-set-link glb-rowbtn" data-glb="signout"><span class="sh-set-t"><b>${esc(GT("signOut"))}</b><small>${esc(GT("signOutSub"))}</small></span></button>
</section>`}`;
  }
  enterHtml() {
    return `<form class="sh-card glb-card glb-form" data-glb-form="enter" novalidate><h2>${esc(GT("enterT"))}</h2><p class="glb-p">${esc(GT("enterP"))}</p>
      <label class="plb-lab" for="glbCode">${esc(GT("codeLabel"))}</label>
      <input class="nm-in plb-in glb-codein" type="text" id="glbCode" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" aria-describedby="glbErr" placeholder="XXXX-XXXX-XXXX-XXXX">
      <p class="plb-sheet-err" id="glbErr" role="alert"></p>
      <div class="glb-btns"><button type="button" class="nm-b" data-glb="board">${esc(GT("back"))}</button><button type="submit" class="nm-done glb-go">${esc(GT("link"))}</button></div></form>`;
  }

  err(html) { const e = this.el?.querySelector("#glbErr"); if (e) e.innerHTML = html; }
  async onClick(e) {
    const t = e.target;
    const s = t.closest("[data-glb-sort]"), m = t.closest("[data-glb-mode]"), sc = t.closest("[data-glb-scope]"), a = t.closest("[data-glb]");
    if (s || m || sc) {
      if (s) this.sort = s.dataset.glbSort; if (m) this.mode = m.dataset.glbMode; if (sc) this.scope = sc.dataset.glbScope;
      this.remember(); this.paint(); if (!this.cache[this.key()]) this.load(); return;
    }
    if (!a) return;
    const k = a.dataset.glb;
    if (k === "close") this.close();
    else if (k === "retry") { this.state[this.key()] = null; this.paintBody(); this.flush().then(() => this.load()); }
    else if (k === "join" || k === "enter" || k === "board" || k === "code") { this.freshCode = false; this.go(k); }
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
  async submitJoin(form) {
    const nick = tidy(form.querySelector("#glbNick").value), bf = !!form.querySelector("#glbBf")?.checked;
    if (!NICK_RE.test(nick) || !/[\p{L}\p{N}]/u.test(nick)) { this.err(esc(GT("badNick"))); return; }
    const btn = form.querySelector(".glb-go"); btn.disabled = true; btn.textContent = GT("joining");
    const r = await req("POST", "games/join", { nick });
    btn.disabled = false; btn.textContent = GT("join");
    if (r.status === 409 && r.body.error === "taken") { this.err(`${esc(GT("taken"))}${r.body.suggest ? ` <button type="button" class="nm-b" data-glb="use" data-v="${esc(r.body.suggest)}">${esc(GT("takeIt", { s: r.body.suggest }))}</button>` : ""}`); return; }
    if (r.status === 400) { this.err(esc(GT("badNick"))); return; }
    if (r.status !== 200 && !(r.status === 409 && r.body.error === "joined")) { this.err(esc(GT("failed"))); return; }
    const d = load(); Object.assign(d, { joined: true, dev: device(), nick: r.body.nick || nick, relink: false, games: 0 }); if (r.body.code) d.code = r.body.code; save(d);
    try { const p = JSON.parse(ls()?.getItem(LB.KEY || "colonist.lb.v1") || "null"); if (p && !p.optOut) { p.nick = r.body.nick || nick; p.nickPending = false; p.asked = true; ls()?.setItem(LB.KEY || "colonist.lb.v1", JSON.stringify(p)); } } catch (_) {} // one name on both boards
    if (bf) { // the one-time backfill, with consent (the box was ticked)
      const games = this.eligible().slice(0, 100);
      const b = await req("POST", "games/backfill", { games });
      if (b.status === 200) { const x = load(); for (const g of games) x.sent[g.id] = g.acc != null ? 2 : 1; x.games = (x.games | 0) + (b.body.added | 0); save(x); }
    }
    this.cache = {}; this.freshCode = !!r.body.code; this.go(r.body.code ? "code" : "board"); this.load();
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
    const d = load(); Object.assign(d, { joined: true, dev: device(), nick: r.body.nick, code: raw.toUpperCase().replace(/[\s-]/g, "").match(/.{4}/g).join("-"), relink: false, games: r.body.games | 0 }); save(d);
    this.cache = {}; this.go("board"); this.load(); this.flush();
    try { (await import("./toast.js")).toast?.(GT("linked", { nick: r.body.nick || "" })); } catch (_) {}
  }

  // ── Settings ──
  settingsHtml() {
    if (!this.on()) return "";
    const d = load(), j = this.joined();
    return `<section class="sh-group glb-set" aria-labelledby="shGlbH" data-i18n-skip><h2 class="sh-group-h" id="shGlbH">${esc(GT("setT"))}</h2><div class="sh-group-card">
      <div class="sh-set-row"><div class="sh-set-t"><b>${esc(j ? GT("setOn", { nick: d.nick || "" }) : GT("setOff"))}</b><small>${esc(j ? GT((d.games | 0) === 1 ? "setSub1" : "setSub", { n: d.games | 0 }) : GT("openSub"))}</small></div><button type="button" class="btn sm" data-glb-set="open">${esc(GT("setOpen"))}</button></div>
      ${j ? `<button type="button" class="sh-set-row sh-set-link plb-remove" data-glb-set="remove"><span class="sh-set-t"><b>${esc(GT("remove"))}</b><small data-glb-rmsg>${esc(GT("removeSub"))}</small></span></button>` : ""}</div></section>`;
  }
  bindSettings(body, rerender, game) {
    if (!this.on()) return;
    body.querySelector('[data-glb-set="open"]')?.addEventListener("click", () => this.open(game));
    const rm = body.querySelector('[data-glb-set="remove"]');
    rm?.addEventListener("click", async () => {
      const msg = rm.querySelector("[data-glb-rmsg]");
      if (rm.dataset.sure !== "1") { rm.dataset.sure = "1"; rm.querySelector("b").textContent = GT("removeSure"); return; }
      rm.disabled = true;
      const r = await req("DELETE", "games/me");
      rm.disabled = false;
      if (r.status !== 200) { rm.dataset.sure = ""; rm.querySelector("b").textContent = GT("remove"); msg.textContent = GT("failed"); return; }
      save({ queue: [], sent: {} }); this.cache = {};
      rerender?.();
    });
  }
}

let one = null;
/** The one games board of the app (made on first use; it listens for finished games from then on). */
export function gamesBoard() { return one || (one = new GamesBoard()); }
