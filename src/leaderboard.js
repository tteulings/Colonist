// v2.0.17 DAILY PUZZLE LEADERBOARD (client). Off when the API address is empty (src/leaderboard-config.js): then nothing here shows.
//   - identity: a random device id (crypto.randomUUID) in localStorage and a self-chosen nickname; no account, no email. The server keeps only a hash of the id.
//   - after the FIRST answer of a day (never a practice puzzle) the answer { day, puzzleIndex, choice } is queued and sent; the server grades it itself.
//     Offline or a server hiccup: it stays in the queue and is sent later (tab open, back online, next answer). The puzzle never waits for it.
//   - the card on the Daily puzzle tab: Today / This week / This month, the top list with your own row lit, "not reachable" when it fails.
//   - Settings: change the nickname, remove me (DELETE /api/me).
// Text: src/leaderboard-text.js (EN + NL), the screens are data-i18n-skip.
import { lbApi } from "./leaderboard-config.js";
import { LB_TX } from "./leaderboard-text.js";
import { isNL } from "./i18n.js";
import { oicon, uicon } from "./ui-icons.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const T = (k, vars) => { const v = LB_TX[k] ? LB_TX[k][isNL() ? 1 : 0] : k; return vars ? v.replace(/\{(\w+)\}/g, (_, x) => vars[x] ?? "") : v; };
const NICK_RE = /^[\p{L}\p{N} _-]{2,16}$/u;
export const tidyNick = (s) => String(s || "").normalize("NFC").trim().replace(/\s+/g, " ");

// ── storage ──
export const KEY = "colonist.lb.v1";
const GKEY = "colonist.glb.v1"; // the games leaderboard's storage (src/games-board.js): read here for the shared name only
const gamesData = () => { try { return JSON.parse(localStorage.getItem(GKEY) || "null") || {}; } catch (_) { return {}; } };
const gamesJoined = () => { const g = gamesData(); return !!g.joined && g.dev === load().dev; };
const toastText = async (text) => { try { (await import("./toast.js")).toast?.({ text, icon: "check" }); } catch (_) {} };
const ls = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (_) { return null; } };
function load() { try { const d = JSON.parse(ls()?.getItem(KEY) || "null"); if (d && typeof d === "object") return { queue: [], ...d }; } catch (_) {} return { queue: [] }; }
function save(d) { try { ls()?.setItem(KEY, JSON.stringify(d)); } catch (_) {} }
const uuid = () => {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (_) {}
  const b = new Uint8Array(16); try { crypto.getRandomValues(b); } catch (_) { for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/** w48 the device id (made on first use), shared with the games leaderboard (src/games-board.js): one device, one id, one hash on the server. */
export function lbDevice() { const d = load(); if (!d.dev) { d.dev = uuid(); save(d); } return d.dev; }
/** w48 one request to the leaderboard API with this device's id: { status (0 = offline / timeout), body }. */
export async function lbReq(method, path, body) {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null, t = ctl ? setTimeout(() => ctl.abort(), 8000) : 0;
  try {
    const r = await fetch(lbApi() + "/api/" + path, { method, cache: "no-store", headers: { ...(body ? { "Content-Type": "application/json" } : {}), "X-Device-Id": lbDevice() }, body: body ? JSON.stringify(body) : undefined, signal: ctl?.signal });
    let j = null; try { j = await r.json(); } catch (_) {}
    return { status: r.status, body: j || {} };
  } catch (_) { return { status: 0, body: {} }; } finally { clearTimeout(t); }
}

/** w53 a two-tap remove row (Settings, both leaderboards): the first tap arms it (filled red, "Tap again to remove") for 4 seconds, then it
 *  goes back by itself; the second tap runs `go` (which returns false on a failure: the row goes back too). */
export function armRemove(rm, label, sure, go) {
  if (!rm) return;
  let t = 0;
  const reset = () => { clearTimeout(t); rm.dataset.sure = ""; rm.classList.remove("sure"); rm.querySelector("b").textContent = label; };
  rm.addEventListener("click", async () => {
    if (rm.dataset.sure !== "1") { rm.dataset.sure = "1"; rm.classList.add("sure"); rm.querySelector("b").textContent = sure; clearTimeout(t); t = setTimeout(reset, 4000); return; }
    clearTimeout(t); rm.disabled = true;
    const ok = await go();
    rm.disabled = false; if (ok === false) reset();
  });
}

export class Leaderboard {
  constructor() { this.cache = {}; this.state = {}; this.scope = "today"; this.busy = null; this.lastErr = false; try { const s = ls()?.getItem("colonist.lb.scope"); if (["today", "week", "month"].includes(s)) this.scope = s; } catch (_) {} if (this.on()) { try { addEventListener("online", () => this.flush()); } catch (_) {} } }
  on() { return !!lbApi(); }
  data() { return load(); }
  dev() { return lbDevice(); }
  nick() { return load().nick || null; }

  req(method, path, body) { return lbReq(method, path, body); }

  // ── the answer ──
  /** After the first answer of a day (src/puzzle-ui.js check()). rec: { day, index, choice }. */
  afterAnswer(rec) {
    if (!this.on()) return;
    const d = load(); if (d.optOut) return;
    if (!d.queue.some((q) => q.day === rec.day)) d.queue.push({ day: rec.day, puzzleIndex: rec.index, choice: rec.choice });
    save(d);
    if (!d.nick && !d.asked) this.openSheet({ first: true, onDone: () => this.flush() });
    else this.flush();
  }
  /** Send what is queued. Keeps an item on a network error / 5xx / 429; drops it on a refusal (old day, wrong puzzle). */
  flush() {
    if (!this.on()) return Promise.resolve();
    if (this.busy) return this.busy;
    this.busy = (async () => {
      let d = load();
      if (d.optOut) return;
      if (d.nick && d.nickPending) {
        const r = await this.req("POST", "nick", { deviceId: this.dev(), nick: d.nick });
        d = load();
        if (r.status === 200) { d.nickPending = false; save(d); }
        else if (r.status === 409 || r.status === 400) { d.nick = null; d.nickPending = false; d.asked = false; save(d); }
      }
      for (const q of load().queue.slice()) {
        const cur = load();
        const r = await this.req("POST", "answer", { deviceId: this.dev(), nick: cur.nickPending ? undefined : cur.nick || undefined, ...q });
        if (r.status === 0 || r.status >= 429) { this.lastErr = true; break; }
        const nd = load(); nd.queue = nd.queue.filter((x) => x.day !== q.day);
        if (r.status === 200) { nd.last = { day: q.day, points: r.body.points, rank: r.body.rank, grade: r.body.grade }; if (r.body.nick && !nd.nickPending) nd.nick = r.body.nick; }
        save(nd); this.lastErr = false;
      }
      this.cache = {}; // the boards changed
    })().finally(() => { this.busy = null; this.paint(); });
    this.paint();
    return this.busy;
  }

  /** The line under the reveal of a day's puzzle. */
  lineText(day) {
    const d = load();
    if (!this.on() || d.optOut) return "";
    if (d.last?.day === day) { const p = d.last.points | 0, u = T(p === 1 ? "pt" : "pts"); return d.last.rank ? T("sent", { p, u, r: d.last.rank }) : T("sentNoRank", { p, u }); }
    if (d.queue.some((q) => q.day === day)) return this.lastErr ? T("queued") : T("sending");
    return "";
  }
  lineHtml(day) { if (!this.on() || load().optOut) return ""; return `<p class="plb-line" data-lb-line="${day}" aria-live="polite">${esc(this.lineText(day))}</p>`; }

  // ── the card on the Daily puzzle tab ──
  cardHtml() {
    if (!this.on()) return "";
    const sc = this.scope, seg = ["today", "week", "month"].map((k) => `<button type="button" role="radio" data-lb-scope="${k}" aria-checked="${k === sc}" class="${k === sc ? "on" : ""}">${esc(T(k))}</button>`).join("");
    return `<section class="sh-card plb-card" aria-labelledby="lbH" data-i18n-skip data-lb-card><div class="sh-card-head"><h2 id="lbH">${uicon("trophy")}${esc(T("title"))}</h2></div>
      <div class="plb-ruleline"><p class="plb-rule">${esc(T("rule"))}</p><button type="button" class="glb-i" data-lb-a="rule" aria-expanded="${!!this.ruleOpen}" aria-controls="lbRuleM" aria-label="${esc(T("info"))}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/></svg></button></div>
      <p class="glb-more" id="lbRuleM"${this.ruleOpen ? "" : " hidden"}>${esc(T("ruleMore"))}</p>
      <div class="sh-seg plb-seg" role="radiogroup" aria-label="${esc(T("scope"))}">${seg}</div>
      <div class="plb-body" data-lb-body aria-live="polite">${this.bodyHtml()}</div></section>`;
  }
  bodyHtml() {
    const sc = this.scope, b = this.cache[sc], st = this.state[sc], d = load();
    if (!b) return st === "err" ? this.errHtml() : `<p class="plb-msg">${esc(T("loading"))}</p>`;
    const showDays = sc !== "today";
    const row = (x) => `<li class="plb-row${x.me ? " me" : ""}"${x.me ? ' aria-current="true"' : ""}><span class="plb-rank">${x.rank ?? "–"}</span><span class="plb-nick">${x.nick ? esc(x.nick) : esc(T("noNick"))}${x.me && x.nick ? ` <em class="plb-you">${esc(T("you"))}</em>` : ""}</span>${showDays ? `<small class="plb-days">${x.days} ${esc(T(x.days === 1 ? "day" : "days"))}</small>` : ""}<b class="plb-pts">${x.points} <small>${esc(T(x.points === 1 ? "pt" : "pts"))}</small></b></li>`;
    const top = b.top || [], inTop = top.some((x) => x.me);
    let list = top.length ? `<ol class="plb-list">${top.map(row).join("")}</ol>` : `<p class="plb-msg">${esc(T("empty"))}</p>`;
    if (b.me && !inTop && (b.me.days > 0 || b.me.nick)) list += `<ol class="plb-list plb-mine">${row({ ...b.me, me: true })}</ol>`;
    const n = b.count | 0;
    const foot = d.optOut ? `<button type="button" class="nm-done plb-go" data-lb-a="nick">${esc(T("join"))}</button>`
      : !d.nick ? `<button type="button" class="nm-done plb-go" data-lb-a="nick">${esc(T("choose"))}</button>` // w53 the button says it all; R4: the standard bold centred button (the old .btn was beige in the tab, in dark too)
      : `<p class="plb-note">${n} ${esc(T(n === 1 ? "player" : "players"))}</p>`;
    return list + (st === "err" ? `<p class="plb-note plb-stale">${esc(T("offline"))}</p>` : "") + foot;
  }
  errHtml() { return `<div class="plb-err" role="status"><b>${esc(T("offline"))}</b><small>${esc(T("offlineSub"))}</small><button type="button" class="btn sm" data-lb-a="retry">${esc(T("retry"))}</button></div>`; }
  paint() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("[data-lb-body]").forEach((e) => { e.innerHTML = this.bodyHtml(); });
    document.querySelectorAll("[data-lb-scope]").forEach((b) => { const on = b.dataset.lbScope === this.scope; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
    document.querySelectorAll("[data-lb-line]").forEach((e) => { e.textContent = this.lineText(+e.dataset.lbLine); });
  }
  async load(scope = this.scope) {
    if (!this.on()) return;
    const r = await this.req("GET", "board?scope=" + scope);
    if (r.status === 200 && Array.isArray(r.body.top)) { this.cache[scope] = r.body; this.state[scope] = "ok"; } else this.state[scope] = "err";
    if (scope === this.scope) this.paint();
  }
  /** Wire the card (the tab is re-rendered with innerHTML, so this runs after every render). */
  bind(root) {
    if (!this.on()) return;
    const card = root.querySelector("[data-lb-card]"); if (!card) return;
    card.addEventListener("click", (e) => {
      const s = e.target.closest("[data-lb-scope]"), a = e.target.closest("[data-lb-a]");
      if (s) { this.scope = s.dataset.lbScope; try { ls()?.setItem("colonist.lb.scope", this.scope); } catch (_) {} this.paint(); this.load(); }
      else if (a?.dataset.lbA === "retry") { this.state[this.scope] = null; this.paint(); this.flush().then(() => this.load()); }
      else if (a?.dataset.lbA === "rule") { this.ruleOpen = !this.ruleOpen; a.setAttribute("aria-expanded", String(this.ruleOpen)); const m = card.querySelector("#lbRuleM"); if (m) m.hidden = !this.ruleOpen; }
      else if (a?.dataset.lbA === "nick") this.openSheet({ onDone: () => this.flush().then(() => this.load()) });
    });
    (load().queue.length ? this.flush() : Promise.resolve()).then(() => this.load());
  }

  // ── the nickname sheet ──
  openSheet({ first = false, onDone } = {}) {
    if (typeof document === "undefined") return;
    document.querySelector(".plb-sheet")?.remove();
    const d = load(), el = document.createElement("div");
    el.className = "nm-sheet plb-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "lbSh"); el.setAttribute("data-i18n-skip", "");
    // w53 the same pattern as the games prompt (src/games-board.js openAsk): icon + title, one line, the field (prefilled with the games name), no keyboard by itself
    const nick0 = d.nick || (gamesJoined() ? gamesData().nick : "") || "";
    el.innerHTML = `<form class="nm-card plb-sheet-card" novalidate tabindex="-1"><div class="glb-ask-h"><span class="glb-ask-ic" aria-hidden="true">${oicon("trophy")}</span><h3 id="lbSh">${esc(T("sheetT"))}</h3>${first ? "" : `<button type="button" class="nm-x" data-lb-s="close" aria-label="${esc(T("close"))}">${oicon("close")}</button>`}</div>
      <p class="plb-sheet-p">${esc(T("sheetP"))}</p>
      <label class="plb-lab" for="lbNick">${esc(T("nickLabel"))}</label>
      <input class="nm-in plb-in" id="lbNick" name="nick" maxlength="16" autocomplete="nickname" autocapitalize="words" spellcheck="false" value="${esc(nick0)}" placeholder="${esc(T("nickLabel"))}" aria-describedby="lbHint lbErr">
      <p class="plb-hint" id="lbHint">${esc(T("nickHint"))}</p>
      <p class="plb-sheet-err" id="lbErr" role="alert"></p>
      <div class="plb-sheet-btns">${first ? `<button type="button" class="nm-b" data-lb-s="skip">${esc(T("skip"))}</button>` : ""}<button type="submit" class="nm-done plb-save">${esc(T("save"))}</button></div></form>`;
    const finish = () => { el.remove(); onDone?.(); };
    const err = (html) => { el.querySelector(".plb-sheet-err").innerHTML = html; const i = el.querySelector(".plb-in"); i.classList.toggle("bad", !!html && html !== esc(T("savedLater"))); };
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lb-s]");
      if (e.target === el || b?.dataset.lbS === "skip" || b?.dataset.lbS === "close") { if (first) { const x = load(); x.asked = true; save(x); } finish(); return; }
      if (b?.dataset.lbS === "use") { el.querySelector(".plb-in").value = b.dataset.v; err(""); }
    });
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); if (first) { const x = load(); x.asked = true; save(x); } finish(); } });
    el.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const nick = tidyNick(el.querySelector(".plb-in").value);
      if (!NICK_RE.test(nick) || !/[\p{L}\p{N}]/u.test(nick)) { err(esc(T("badNick"))); return; }
      const btn = el.querySelector(".plb-save"); btn.disabled = true;
      const r = await this.req("POST", "nick", { deviceId: this.dev(), nick });
      btn.disabled = false;
      const x = load();
      if (r.status === 200) { Object.assign(x, { nick: r.body.nick || nick, nickPending: false, asked: true, optOut: false }); save(x); this.cache = {}; finish(); return; }
      if (r.status === 409) { err(`${esc(T("taken"))}${r.body.suggest ? ` <button type="button" class="nm-b" data-lb-s="use" data-v="${esc(r.body.suggest)}">${esc(T("takeIt", { s: r.body.suggest }))}</button>` : ""}`); return; }
      if (r.status === 400) { err(esc(T("badNick"))); return; }
      Object.assign(x, { nick, nickPending: true, asked: true, optOut: false }); save(x); // offline: keep it, send it later
      err(esc(T("savedLater"))); setTimeout(finish, 900);
    });
    document.body.appendChild(el);
    setTimeout(() => { try { el.querySelector("form").focus({ preventScroll: true }); } catch (_) {} }, 50); // w53 no keyboard by itself (as the games prompt)
  }

  // ── Settings ──
  /** The current state in one line (HTML), for the row that opens these settings where there is no games leaderboard. */
  settingsValue() { if (!this.on()) return ""; const d = load(); return esc(`${T("setNick")}: ${d.optOut ? T("optedOut") : d.nick || T("setNickNone")}`); }
  settingsHtml() {
    if (!this.on()) return "";
    const d = load();
    return `<section class="sh-group plb-set" aria-labelledby="shLbH" data-i18n-skip><h2 class="sh-group-h" id="shLbH">${esc(T("setT"))}</h2><div class="sh-group-card">
      <div class="sh-set-row"><div class="sh-set-t"><b>${esc(T("setNick"))}: <span class="plb-set-nick">${d.optOut ? esc(T("optedOut")) : d.nick ? esc(d.nick) : esc(T("setNickNone"))}</span></b><small>${esc(T("setNickSub"))}</small></div><button type="button" class="btn sm" data-lb-set="nick">${esc(d.optOut ? T("join") : T("change"))}</button></div>
      ${d.optOut ? "" : `<button type="button" class="sh-set-row sh-set-link plb-remove" data-lb-set="remove"><span class="sh-set-t"><b>${esc(T("remove"))}</b><small data-lb-rmsg>${esc(T(gamesJoined() ? "removeSubG" : "removeSub"))}</small></span></button>`}</div></section>`;
  }
  bindSettings(body, rerender) {
    if (!this.on()) return;
    body.querySelector('[data-lb-set="nick"]')?.addEventListener("click", () => this.openSheet({ onDone: () => { rerender?.(); this.flush(); } }));
    const rm = body.querySelector('[data-lb-set="remove"]');
    armRemove(rm, T("remove"), T("removeSure"), async () => {
      const r = await this.req("DELETE", "me", { deviceId: this.dev() });
      if (r.status !== 200) { rm.querySelector("[data-lb-rmsg]").textContent = T("removeFail"); return false; }
      save({ queue: [], optOut: true, asked: true }); // a fresh device id next time: nothing links the old one to this phone
      this.cache = {};
      rerender?.(); toastText(T("removed"));
      return true;
    });
  }
}
