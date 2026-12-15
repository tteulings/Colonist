// w70 FEEDBACK: "Report a problem" and "My reports". Off when the API address is empty (src/leaderboard-config.js lbApi()): then nothing of it shows.
//   - the form (a bottom sheet): category chips (Bug / Idea / Bots / Other), the text (2-2000 characters), a SCREENSHOT of the screen as it was when the
//     form was opened (src/feedback-shot.js; the player sees it and can remove it; when the capture fails: "Add a picture" from a file), in a game a
//     checkbox "Send the game position along" (on) and a small TIMELINE of the last moments ("Now", "-1 turn", ...) with the board at that moment
//     (src/post-map.js boardMap, the review's board): the player picks where it went wrong. A privacy line says what is sent, and that it may be
//     looked at with the help of AI.
//   - the moments: while a game runs, the last state of every turn is kept IN MEMORY only (at most HIST_N turns, at most HIST_CHARS characters);
//     it is never stored, and sent only with a report (as `hist`, the chosen moment as `state`).
//   - send: POST /api/feedback with the device id of the leaderboards (X-Device-Id; the server keeps only its hash). Offline or a server hiccup:
//     the report waits in localStorage (without the history, and without the picture when the storage is full) and goes when back online.
//   - "My reports": GET /api/feedback/mine; each report with date, first line, status (New / Seen / Fixed / Won't fix), our answer and, apart and
//     labelled, an AI suggestion. A new answer (or suggestion) puts a dot on the Settings gear and the "My reports" row until the list is opened.
// The screens are data-i18n-skip and read their words from FB_TX ([en, nl]).
import { lbApi } from "./leaderboard-config.js";
import { lbDevice } from "./leaderboard.js";
import { isNL, lang } from "./i18n.js";
import { oicon } from "./ui-icons.js";
import { captureScreen, compressFile } from "./feedback-shot.js";
import { boardMap } from "./post-map.js";
import { APP_VERSION } from "./themes/settings-ui.js"; // (a cycle: settings-ui imports this file; the version is read only when a report is made)

const KEY = "colonist.fb.v1";
const HIST_N = 20, HIST_CHARS = 2e6, SEND_HIST_CHARS = 1150000, STATE_MAX = 600000, TEXT_MAX = 2000;
const POLL_MS = 6 * 3600e3;
export const FB_TX = {
  report: ["Report a problem", "Probleem melden"],
  reportSub: ["With a picture of this screen", "Met een plaatje van dit scherm"],
  mine: ["My reports", "Mijn meldingen"],
  mineSub: ["Status and our answer", "Status en ons antwoord"],
  help: ["Help", "Hulp"],
  close: ["Close", "Sluiten"],
  cat: ["What kind?", "Wat voor melding?"],
  bug: ["Bug", "Fout"], idea: ["Idea", "Idee"], bots: ["Bots", "Bots"], other: ["Other", "Anders"],
  textL: ["What went wrong?", "Wat ging er mis?"],
  textP: ["Tell us what you saw and what you expected.", "Vertel wat je zag en wat je verwachtte."],
  shot: ["Picture of the screen", "Plaatje van het scherm"],
  shooting: ["Taking a picture of the screen…", "Plaatje van het scherm maken…"],
  noShot: ["No picture.", "Geen plaatje."],
  shotFail: ["The picture did not work. You can add one yourself.", "Het plaatje lukte niet. Je kunt er zelf een toevoegen."],
  rmShot: ["Remove the picture", "Plaatje weghalen"],
  addPic: ["Add a picture", "Plaatje toevoegen"],
  moment: ["Which moment?", "Welk moment?"],
  momentSub: ["Pick when it went wrong. The board shows that moment.", "Kies wanneer het misging. Het bord laat dat moment zien."],
  now: ["Now", "Nu"], turn1: ["−1 turn", "−1 beurt"], turnN: ["−{n} turns", "−{n} beurten"],
  stateBox: ["Send the game position along", "Stuur de stand van het potje mee"],
  privacy: ["Sent: your text, the picture, the app version, screen size, theme and language{g}. No name, no e-mail.", "We sturen: je tekst, het plaatje, de appversie, schermmaat, thema en taal{g}. Geen naam, geen e-mail."],
  privacyG: [", and the game position with its last turns", ", en de stand van het potje met de laatste beurten"],
  consent: ["Your report, screenshot and game position are looked at to fix the problem, also with the help of AI.", "Je melding, screenshot en spelstand worden bekeken om het probleem op te lossen, ook met hulp van AI."],
  send: ["Send", "Versturen"], sending: ["Sending…", "Versturen…"],
  sent: ["Thanks! Your report is sent.", "Bedankt! Je melding is verstuurd."],
  queued: ["Saved. It is sent when you are online.", "Bewaard. Hij gaat mee zodra je online bent."],
  short: ["Write a few words first.", "Schrijf eerst een paar woorden."],
  long: ["At most 2000 characters.", "Maximaal 2000 tekens."],
  cap: ["You sent 10 reports today. Try again tomorrow.", "Je stuurde vandaag al 10 meldingen. Probeer het morgen weer."],
  refused: ["The report was not accepted.", "De melding werd niet aangenomen."],
  loading: ["Loading your reports…", "Je meldingen laden…"],
  empty: ["No reports yet. Something odd? Report it from the menu during a game, or here.", "Nog geen meldingen. Iets vreemds? Meld het via het menu tijdens een potje, of hier."],
  offline: ["Not reachable. Your list shows what this phone knows.", "Niet bereikbaar. De lijst toont wat deze telefoon weet."],
  waiting: ["Waiting to send", "Wacht op verzenden"],
  st_new: ["New", "Nieuw"], st_seen: ["Seen", "Bekeken"], st_fixed: ["Fixed", "Opgelost"], st_wont: ["Won't fix", "Wordt niet opgelost"],
  answer: ["Our answer", "Ons antwoord"],
  aiSug: ["Suggestion (AI)", "Suggestie (AI)"],
  aiNote: ["Made by AI, not checked yet. Our own answer follows.", "Gemaakt door AI, nog niet nagekeken. Ons eigen antwoord volgt."],
  fresh: ["New answer", "Nieuw antwoord"],
  picShort: ["picture", "plaatje"], stateShort: ["game position", "spelstand"],
  newCount: ["{n} new", "{n} nieuw"],
};
export const T = (k, vars) => { const v = FB_TX[k] ? FB_TX[k][isNL() ? 1 : 0] : k; return vars ? v.replace(/\{(\w+)\}/g, (_, x) => vars[x] ?? "") : v; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ls = () => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (_) { return null; } };
function load() { try { const d = JSON.parse(ls()?.getItem(KEY) || "null"); if (d && typeof d === "object") return { queue: [], items: [], seen: {}, ids: [], last: 0, ...d }; } catch (_) {} return { queue: [], items: [], seen: {}, ids: [], last: 0 }; }
function save(d) { try { ls()?.setItem(KEY, JSON.stringify(d)); return true; } catch (_) { return false; } }
export const ICON_FLAG = `<svg class="ic oi" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>`;
const ICON_LIST = `<svg class="ic oi" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>`;
const ICON_PIC = `<svg class="ic oi" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/></svg>`;

/** One request with this device's id (a longer timeout than the leaderboards: a report carries a picture). { status (0 = offline), body } */
async function req(method, path, body, ms = 30000) {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null, t = ctl ? setTimeout(() => ctl.abort(), ms) : 0;
  try {
    const r = await fetch(lbApi() + "/api/" + path, { method, cache: "no-store", headers: { ...(body ? { "Content-Type": "application/json" } : {}), "X-Device-Id": lbDevice() }, body: body ? JSON.stringify(body) : undefined, signal: ctl?.signal });
    let j = null; try { j = await r.json(); } catch (_) {}
    return { status: r.status, body: j || {} };
  } catch (_) { return { status: 0, body: {} }; } finally { clearTimeout(t); }
}

// ── the moments of the running game (memory only) ──
class Moments {
  constructor() { this.list = []; this.gid = null; this.chars = 0; }
  /** After a save of the running game: the last state of each turn (json: the string the save just wrote). */
  note(g, json) {
    if (!json || g._histView || g.onboardingHold) return;
    const gid = g.stats?.id ?? null; if (gid !== this.gid) { this.list = []; this.chars = 0; this.gid = gid; }
    const turn = g.turn | 0, e = { turn, at: Date.now(), ev: g.stats?.ev?.length ?? null, cp: g.currentPlayerIndex, phase: g.phase, state: json };
    const last = this.list[this.list.length - 1];
    if (last && last.turn === turn) { this.chars -= last.state.length; this.list[this.list.length - 1] = e; } else this.list.push(e);
    this.chars += json.length;
    while (this.list.length > HIST_N + 1 || (this.chars > HIST_CHARS && this.list.length > 1)) this.chars -= this.list.shift().state.length;
  }
  /** The moments for the form: [{ k: 0 now | turns back, turn, ev, state }], now first. */
  pick(g) {
    if (!g || g._histView || (g.stats?.id ?? null) !== this.gid) return [];
    let now = null; try { now = JSON.stringify(g.serializeState()); } catch (_) { return []; }
    const turn = g.turn | 0, out = [{ k: 0, turn, ev: g.stats?.ev?.length ?? null, at: Date.now(), state: now }];
    for (let i = this.list.length - 1; i >= 0; i--) { const m = this.list[i]; if (m.turn < turn) out.push({ k: turn - m.turn, turn: m.turn, ev: m.ev, at: m.at, state: m.state }); }
    return out.slice(0, HIST_N + 1);
  }
}

export class Feedback {
  constructor() { this.moments = new Moments(); this.busy = null; this.game = null; this.loaded = false; this.err = false; }
  on() { return !!lbApi(); }
  data() { return load(); }

  /** At the start (src/game.js): hear the game's saves (the moments), send what waits, look for new answers now and then. */
  boot(g) {
    this.game = g;
    if (!this.on() || this._booted) return; this._booted = true;
    try {
      const orig = g.saveToStorage;
      if (typeof orig === "function") g.saveToStorage = function (...a) { const r = orig.apply(this, a); try { fb.moments.note(this, this._lastSavedJson); } catch (_) {} return r; };
    } catch (_) {}
    try { addEventListener("online", () => this.flush().then(() => this.poll(true))); } catch (_) {}
    setTimeout(() => { this.flush().then(() => this.poll()); }, 4000);
    this.paintBadge();
  }

  // ── context ──
  context(g, { pick = 0, n = 0 } = {}) {
    const d = document, b = d.body, html = d.documentElement;
    const gameOpen = this.gameOpen(g);
    const route = g?.home?.open ? "home/" + (b.dataset.shTab || "play") : g?._histView ? "past-game" : g?.daily ? "daily" : "game";
    const tops = [...d.querySelectorAll(".tm-modal, .sh-sheet-wrap, .nm-sheet")].filter((e) => !e.classList.contains("fb-sheet")).map((e) => e.className.split(" ").slice(0, 3).join("."));
    const c = { v: APP_VERSION, route, over: tops.slice(0, 4), w: innerWidth, h: innerHeight, dpr: +(devicePixelRatio || 1).toFixed(2),
      standalone: matchMedia("(display-mode: standalone)").matches, theme: html.dataset.theme || "", palette: html.dataset.palette || "", textsize: html.dataset.textsize || "", lang: lang(), ua: navigator.userAgent.slice(0, 200) };
    if (gameOpen) Object.assign(c, { board: g.settings?.board || "", mode: g.settings?.mode || "", players: g.players?.length || 0, bots: g._botLevelLabel?.() || "", turn: g.turn | 0, phase: g.phase || "", gid: String(g.stats?.id ?? ""), moments: n, pick });
    return c;
  }
  gameOpen(g) { return !!(g && !g.home?.open && !g._histView && g.players?.length && !g.onboardingHold && g.geometry); }

  // ── the form ──
  /** Open the form. from: "pause" | "settings" | "home". The screen is read at once (before the sheet is drawn): the sheets in `skip` are left out. */
  openForm(g = this.game, { from = "settings", onClose } = {}) {
    if (!this.on() || typeof document === "undefined") return null;
    document.querySelector(".fb-sheet")?.remove();
    const shotP = captureScreen({ skip: ".fb-sheet, .menu-sheet, .tm-settings, .sh-toast" });
    const moments = this.gameOpen(g) ? this.moments.pick(g) : [];
    const st = { cat: "bug", shot: null, shooting: true, withState: moments.length > 0, pick: 0, sending: false, err: "" };
    const el = document.createElement("div");
    el.className = "sh-sheet-wrap tm-modal fb-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "fbT"); el.setAttribute("data-i18n-skip", "");
    const chips = ["bug", "idea", "bots", "other"].map((k) => `<button type="button" role="radio" data-fb-cat="${k}" aria-checked="${k === st.cat}" class="${k === st.cat ? "on" : ""}">${esc(T(k))}</button>`).join("");
    el.innerHTML = `<div class="sh-sheet fb-card" role="document"><div class="sh-grab" aria-hidden="true"></div>
      <header class="sh-sheet-head"><h2 id="fbT" tabindex="-1">${esc(T("report"))}</h2><button type="button" class="sh-x" data-fb-x aria-label="${esc(T("close"))}">${oicon("close")}</button></header>
      <form class="sh-sheet-body fb-body" novalidate>
        <div class="fb-sec"><span class="fb-lab" id="fbCatL">${esc(T("cat"))}</span><div class="sh-seg fb-cats" role="radiogroup" aria-labelledby="fbCatL">${chips}</div></div>
        <div class="fb-sec"><label class="fb-lab" for="fbText">${esc(T("textL"))}</label><textarea id="fbText" class="fb-text" rows="4" maxlength="${TEXT_MAX}" placeholder="${esc(T("textP"))}"></textarea><small class="fb-count" aria-live="polite"></small></div>
        <div class="fb-sec fb-shot-sec"><span class="fb-lab">${esc(T("shot"))}</span><div class="fb-shot" data-fb-shot></div></div>
        ${moments.length ? `<div class="fb-sec fb-moments"><label class="fb-check"><input type="checkbox" data-fb-state checked> <span>${esc(T("stateBox"))}</span></label><div class="fb-mom" data-fb-mom></div></div>` : ""}
        <p class="fb-privacy" data-fb-privacy></p>
        <p class="fb-consent">${esc(T("consent"))}</p>
        <p class="fb-err" role="alert" data-fb-err></p>
      </form>
      <div class="sh-sheet-foot"><button type="button" class="btn primary fb-send" data-fb-send>${esc(T("send"))}</button></div></div>`;
    const $ = (s) => el.querySelector(s), ta = $("#fbText");
    const close = () => { el.remove(); document.removeEventListener("keydown", onKey); onClose?.(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    const paintShot = () => {
      const box = $("[data-fb-shot]");
      if (st.shooting) { box.innerHTML = `<div class="fb-shot-wait">${esc(T("shooting"))}</div>`; return; }
      if (st.shot) { box.innerHTML = `<figure class="fb-thumb"><img alt="${esc(T("shot"))}" src="${st.shot.url}" data-fb-img><button type="button" class="fb-thumb-x" data-fb-rm aria-label="${esc(T("rmShot"))}">${oicon("close")}</button></figure>`; return; }
      box.innerHTML = `<div class="fb-shot-none"><small>${esc(st.failed ? T("shotFail") : T("noShot"))}</small><label class="btn sm fb-add">${ICON_PIC}<span>${esc(T("addPic"))}</span><input type="file" accept="image/*" data-fb-file hidden></label></div>`;
    };
    const paintPrivacy = () => { $("[data-fb-privacy]").textContent = T("privacy", { g: st.withState ? T("privacyG") : "" }); };
    const paintMoments = () => {
      const box = $("[data-fb-mom]"); if (!box) return;
      if (!st.withState) { box.innerHTML = ""; return; }
      const lab = (m) => (m.k === 0 ? T("now") : m.k === 1 ? T("turn1") : T("turnN", { n: m.k }));
      const cur = moments[st.pick];
      let map = ""; try { map = g && cur.ev != null ? boardMap(g, { always: true, upto: cur.ev, live: false, fit: Math.min(innerWidth, 500) - 72, label: lab(cur) }) : ""; } catch (_) { map = ""; }
      box.innerHTML = `<span class="fb-lab" id="fbMomL">${esc(T("moment"))}</span><small class="fb-sub">${esc(T("momentSub"))}</small>
        <div class="fb-tl" role="radiogroup" aria-labelledby="fbMomL">${moments.map((m, i) => `<button type="button" role="radio" data-fb-pick="${i}" aria-checked="${i === st.pick}" class="${i === st.pick ? "on" : ""}">${esc(lab(m))}</button>`).join("")}</div>
        ${map ? `<div class="fb-prev" data-fb-prev>${map}</div>` : ""}`;
    };
    paintShot(); paintPrivacy(); paintMoments();
    el.addEventListener("click", async (e) => {
      if (e.target === el || e.target.closest("[data-fb-x]")) { close(); return; }
      const c = e.target.closest("[data-fb-cat]");
      if (c) { st.cat = c.dataset.fbCat; el.querySelectorAll("[data-fb-cat]").forEach((x) => { const on = x === c; x.classList.toggle("on", on); x.setAttribute("aria-checked", String(on)); }); return; }
      if (e.target.closest("[data-fb-rm]")) { st.shot = null; st.failed = false; paintShot(); return; }
      const p = e.target.closest("[data-fb-pick]");
      if (p) { st.pick = +p.dataset.fbPick; paintMoments(); el.querySelector(`[data-fb-pick="${st.pick}"]`)?.focus({ preventScroll: true }); return; }
      if (e.target.closest("[data-fb-send]")) this.sendForm(g, st, ta.value, moments, el, close);
    });
    el.addEventListener("change", async (e) => {
      if (e.target.matches("[data-fb-state]")) { st.withState = e.target.checked; paintMoments(); paintPrivacy(); }
      if (e.target.matches("[data-fb-file]") && e.target.files?.[0]) { st.shooting = true; paintShot(); st.shot = await compressFile(e.target.files[0]); st.shooting = false; st.failed = !st.shot; paintShot(); }
    });
    ta.addEventListener("input", () => { const n = ta.value.length; el.querySelector(".fb-count").textContent = n > TEXT_MAX - 200 ? `${n}/${TEXT_MAX}` : ""; if (st.err) { st.err = ""; $("[data-fb-err]").textContent = ""; } });
    let y0 = null;
    el.addEventListener("pointerdown", (e) => { if (e.target.closest(".sh-grab, .sh-sheet-head") && !e.target.closest("button")) y0 = e.clientY; });
    el.addEventListener("pointerup", (e) => { if (y0 != null && e.clientY - y0 > 70) close(); y0 = null; });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(el);
    $("#fbT")?.focus({ preventScroll: true });
    shotP.then((s) => { st.shot = s; st.shooting = false; st.failed = !s; if (el.isConnected) paintShot(); });
    this.form = { el, st, shotP };
    return el;
  }

  async sendForm(g, st, raw, moments, el, close) {
    if (st.sending) return;
    const text = String(raw || "").trim(), err = el.querySelector("[data-fb-err]"), btn = el.querySelector("[data-fb-send]");
    const fail = (k) => { st.err = k; err.textContent = T(k); };
    if (text.length < 2) { fail("short"); el.querySelector("#fbText")?.focus(); return; }
    if (text.length > TEXT_MAX) { fail("long"); return; }
    if (st.shooting) { btn.disabled = true; btn.textContent = T("sending"); await this.form?.shotP; }
    st.sending = true; btn.disabled = true; btn.textContent = T("sending");
    const body = { text, cat: st.cat, ctx: this.context(g, { pick: st.withState ? moments[st.pick]?.k ?? 0 : null, n: st.withState ? moments.length : 0 }) };
    if (st.shot) body.shot = st.shot.url;
    if (st.withState && moments.length) {
      const m = moments[st.pick]; if (m && m.state.length <= STATE_MAX) body.state = m.state;
      const hist = []; let n = 0; for (const x of moments) { if (n + x.state.length > SEND_HIST_CHARS) break; n += x.state.length; hist.push({ k: x.k, turn: x.turn, at: x.at, ev: x.ev, state: x.state }); }
      if (hist.length > 1) body.hist = JSON.stringify(hist);
    }
    const r = await this.post(body);
    st.sending = false; btn.disabled = false; btn.textContent = T("send");
    if (r.ok || r.queued) {
      close();
      try { (await import("./toast.js")).toast?.({ text: r.ok ? T("sent") : T("queued"), icon: "check" }); } catch (_) {}
      return;
    }
    fail(r.why === "day_cap" || r.why === "slow_down" ? "cap" : r.why === "too_long" ? "long" : r.why === "no_text" ? "short" : "refused");
  }

  /** Send one report now, or queue it. { ok, id } | { queued } | { why } */
  async post(body) {
    let r = await req("POST", "feedback", body);
    // too big for the server (413, or a part over its limit): the history first, then the state go
    for (const drop of ["hist", "state"]) if ((r.status === 413 || /_too_big$/.test(r.body?.error || "")) && body[drop]) { delete body[drop]; r = await req("POST", "feedback", body); }
    if (r.status === 200 && r.body.id) { this.remember(r.body.id, body); return { ok: true, id: r.body.id }; }
    if (r.status === 0 || r.status >= 500) return this.queue(body) ? { queued: true } : { why: "storage" };
    return { why: r.body?.error || "refused" };
  }
  remember(id, body) {
    const d = load(); if (!d.ids.includes(id)) d.ids.unshift(id); d.ids = d.ids.slice(0, 100);
    if (!d.items.some((x) => x.id === id)) d.items.unshift({ id, cat: body.cat, text: body.text, at: Date.now(), st: "new", ans: "", ansAt: 0, aiSug: "", aiAt: 0, shot: !!body.shot, state: !!body.state });
    d.last = 0; save(d);
  }
  queue(body) {
    const d = load(), item = { key: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), body: { ...body } };
    delete item.body.hist; // the history is too big to keep: the chosen moment stays
    d.queue = [...d.queue, item].slice(-5);
    if (save(d)) return true;
    delete item.body.shot; if (save(d)) return true;
    delete item.body.state; return save(d);
  }
  /** Send what waits. */
  flush() {
    if (!this.on()) return Promise.resolve();
    if (this.busy) return this.busy;
    this.busy = (async () => {
      for (const q of load().queue.slice()) {
        const r = await req("POST", "feedback", q.body);
        if (r.status === 0 || r.status >= 500 || r.status === 429) break;
        const d = load(); d.queue = d.queue.filter((x) => x.key !== q.key); save(d);
        if (r.status === 200 && r.body.id) this.remember(r.body.id, q.body);
      }
    })().finally(() => { this.busy = null; });
    return this.busy;
  }
  /** Look for answers: at most every 6 hours (force: now), and only when this phone ever sent a report. */
  async poll(force = false) {
    const d = load(); if (!this.on() || !d.ids.length) return;
    if (!force && Date.now() - (d.last || 0) < POLL_MS) return;
    await this.fetchMine();
  }
  async fetchMine() {
    const r = await req("GET", "feedback/mine", null, 10000);
    const d = load();
    if (r.status === 200 && Array.isArray(r.body.items)) { d.items = r.body.items; d.last = Date.now(); for (const x of d.items) if (!d.ids.includes(x.id)) d.ids.push(x.id); save(d); this.err = false; }
    else this.err = true;
    this.loaded = true; this.paintBadge();
    return d.items;
  }

  // ── new answers ──
  fresh(x, d = load()) { const t = Math.max(x.ansAt || 0, x.aiAt || 0); return t > 0 && t > (d.seen[x.id] || 0); }
  newCount() { const d = load(); return d.items.filter((x) => this.fresh(x, d)).length; }
  markSeen() { const d = load(); for (const x of d.items) { const t = Math.max(x.ansAt || 0, x.aiAt || 0); if (t) d.seen[x.id] = t; } save(d); this.paintBadge(); }
  paintBadge() {
    if (typeof document === "undefined") return;
    const n = this.on() ? this.newCount() : 0;
    document.querySelectorAll(".sh-gear").forEach((g) => g.classList.toggle("fb-dot", n > 0));
    document.querySelectorAll("[data-fb-badge]").forEach((b) => { b.hidden = !n; b.textContent = n ? T("newCount", { n }) : ""; });
  }

  // ── My reports ──
  async openMine({ onClose } = {}) {
    if (!this.on() || typeof document === "undefined") return null;
    document.querySelector(".fb-mine")?.remove();
    const el = document.createElement("div");
    el.className = "sh-sheet-wrap tm-modal fb-mine"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "fbMT"); el.setAttribute("data-i18n-skip", "");
    el.innerHTML = `<div class="sh-sheet fb-card" role="document"><div class="sh-grab" aria-hidden="true"></div>
      <header class="sh-sheet-head"><h2 id="fbMT" tabindex="-1">${esc(T("mine"))}</h2><button type="button" class="sh-x" data-fb-x aria-label="${esc(T("close"))}">${oicon("close")}</button></header>
      <div class="sh-sheet-body fb-list" data-fb-list><p class="fb-note">${esc(T("loading"))}</p></div>
      <div class="sh-sheet-foot"><button type="button" class="btn fb-new-btn" data-fb-new>${ICON_FLAG}<span>${esc(T("report"))}</span></button></div></div>`;
    const close = () => { el.remove(); document.removeEventListener("keydown", onKey); onClose?.(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    el.addEventListener("click", (e) => {
      if (e.target === el || e.target.closest("[data-fb-x]")) close();
      else if (e.target.closest("[data-fb-new]")) { el.remove(); document.removeEventListener("keydown", onKey); this.openForm(this.game, { from: "mine", onClose }); }
    });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(el);
    el.querySelector("#fbMT")?.focus({ preventScroll: true });
    const before = load(); this.paintMine(el, before, true);
    await this.flush();
    await this.fetchMine();
    if (!el.isConnected) return el;
    this.paintMine(el, load(), false, before);
    this.markSeen();
    return el;
  }
  paintMine(el, d, first, before = d) {
    const box = el.querySelector("[data-fb-list]"); if (!box) return;
    const loc = isNL() ? "nl-NL" : "en-GB", day = (t) => new Date(t).toLocaleDateString(loc, { day: "numeric", month: "short", year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
    const waiting = d.queue.map((q) => ({ id: "q" + q.key, cat: q.body.cat, text: q.body.text, at: q.at, st: "wait", ans: "", aiSug: "" }));
    const all = [...waiting, ...d.items];
    if (first && !all.length) return;
    const head = !first && this.err ? `<p class="fb-note fb-off">${esc(T("offline"))}</p>` : "";
    if (!all.length) { box.innerHTML = head + `<p class="fb-note">${esc(T("empty"))}</p>`; return; }
    box.innerHTML = head + `<ul class="fb-items">${all.map((x) => {
      const line = String(x.text || "").split("\n")[0], fresh = x.st !== "wait" && this.fresh(x, before);
      const chip = x.st === "wait" ? `<span class="fb-st fb-st-wait">${esc(T("waiting"))}</span>` : `<span class="fb-st fb-st-${esc(x.st)}">${esc(T("st_" + x.st))}</span>`;
      return `<li class="fb-item${fresh ? " fresh" : ""}" data-fb-item="${esc(x.id)}"><div class="fb-item-top"><span class="fb-date">${esc(day(x.at))} · ${esc(T(x.cat || "other"))}</span>${chip}</div>
        <p class="fb-line">${esc(line)}</p>
        ${x.ans ? `<div class="fb-ans"><b>${esc(T("answer"))}${fresh && x.ansAt > (before.seen[x.id] || 0) ? ` <span class="fb-fresh">${esc(T("fresh"))}</span>` : ""}</b><p>${esc(x.ans)}</p></div>` : ""}
        ${x.aiSug ? `<div class="fb-ai"><b>${esc(T("aiSug"))}${fresh && x.aiAt > (before.seen[x.id] || 0) && !(x.ansAt > (before.seen[x.id] || 0)) ? ` <span class="fb-fresh">${esc(T("fresh"))}</span>` : ""}</b><p>${esc(x.aiSug)}</p><small>${esc(T("aiNote"))}</small></div>` : ""}
      </li>`;
    }).join("")}</ul>`;
  }

  // ── Settings: a group "Help" ──
  settingsHtml() {
    if (!this.on()) return "";
    const n = this.newCount(), chev = `<svg class="sh-chev" viewBox="0 0 20 20" aria-hidden="true" width="18" height="18"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    return `<section class="sh-group fb-set" aria-labelledby="shFbH" data-i18n-skip><h2 class="sh-group-h" id="shFbH">${esc(T("help"))}</h2><div class="sh-group-card">
      <button type="button" class="sh-set-row sh-set-link" data-fb-go="report"><span class="sh-set-t"><b>${esc(T("report"))}</b><small>${esc(T("reportSub"))}</small></span>${chev}</button>
      <button type="button" class="sh-set-row sh-set-link" data-fb-go="mine"><span class="sh-set-t"><b>${esc(T("mine"))}</b><small>${esc(T("mineSub"))}</small></span><span class="fb-badge" data-fb-badge${n ? "" : " hidden"}>${n ? esc(T("newCount", { n })) : ""}</span>${chev}</button>
    </div></section>`;
  }
  bindSettings(body, g, settings) {
    body.querySelectorAll("[data-fb-go]").forEach((b) => b.addEventListener("click", () => {
      const back = () => { if (settings?.el && settings.view === "main") settings.renderBody(true); };
      if (b.dataset.fbGo === "report") this.openForm(g, { from: "settings", onClose: back });
      else this.openMine({ onClose: back });
    }));
  }
}

const fb = new Feedback();
/** The one feedback object of the app. */
export const feedback = () => fb;
