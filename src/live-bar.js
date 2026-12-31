// v1.59 Live win chance: an optional thin bar under the player strip (Settings > Game, or the Menu sheet).
// The numbers are the Quick review model's: the boosted-tree leaf straight on the position (gbmProbs, ~1 ms), never a search.
// It reads the game and changes nothing; it runs after the position has settled (debounced, idle), never while a bot searches.
// v1.99.9: no bar any more: the numbers ride on the player chips (see _lbDraw). Everything below about "the bar" means those numbers.
// v1.60 "Keep refining": like a chess engine's eval bar it keeps deepening while the position stands still. The quick value shows at once,
// then ONE background worker (src/master/worker.js "live") plays futures of the position (20 turns of normal bot play each, the gbm leaf at
// the end, the Standard review's way) in batches of 10 up to 400 and posts the running average; the bar moves toward it and its end says
// how many futures it stands on. A new position cancels the job; a searching bot or a hidden tab pauses it. The worker has its own RNG.
import { gbmProbs } from "./sim/index.js";
import { t } from "./i18n.js";
import { avatarSvg } from "./themes/manager.js";

const KEY = "colonist_live_win";
/** v2.0.3 three ways to show it: "off", "bar" (a thin bar under the ticker) or "chips" (a % on each player chip).
 *  Stored "on" (the old switch) means "bar"; never chosen means "bar"; stored "off" stays "off". */
// v2.0.5: off unless the player chose it (as before v2.0.4); an old stored "on" means the bar
export const liveWinMode = () => { try { const v = localStorage.getItem(KEY); return v === "chips" ? "chips" : v === "bar" || v === "on" ? "bar" : "off"; } catch (_) { return "off"; } };
export const liveWinOn = () => liveWinMode() !== "off";
export function setLiveWin(mode) {
  const m = mode === true ? "bar" : mode === false ? "off" : (mode === "chips" || mode === "off") ? mode : "bar";
  try { localStorage.setItem(KEY, m); } catch (_) {}
  window.dispatchEvent(new CustomEvent("livewin-change", { detail: m }));
}
const RKEY = "colonist_live_refine";
/** "Keep refining" (default on whenever the live bar is on). */
export const liveRefineOn = () => { try { return localStorage.getItem(RKEY) !== "off"; } catch (_) { return true; } };
export function setLiveRefine(on) {
  try { localStorage.setItem(RKEY, on ? "on" : "off"); } catch (_) {}
  window.dispatchEvent(new CustomEvent("livewin-change", { detail: liveWinOn() }));
}
/** w48 a game's futures seed; never from Math.random (the game's own stream stays untouched). */
const lbSeed = () => { try { return crypto.getRandomValues(new Uint32Array(1))[0]; } catch (_) { return (Date.now() ^ Math.round(performance.now() * 1000)) >>> 0; } };
const NOTE = "From simulated games, more precise as the dots fill. Not a promise.", NOTE_Q = "Quick model, a rough guide. Not a promise."; // w48 the tap note: futures, or the quick model where none run
export const LIVE_MC = { cap: 400, batch: 10, depth: 20 };

export const LiveBarMixin = {
  /** Called from render(): cheap; schedules an evaluation only when the position changed. */
  _lbTick() {
    if (!this._lbInit) {
      this._lbInit = true;
      window.addEventListener("livewin-change", () => { this._lbKey = null; this._lbApply(); this._lbTick(); });
    }
    const on = liveWinOn() && !this.hotseat && this.players?.length && this.geometry;
    // v2.0.28 off: the page is searched once, then only while numbers are shown (a .lb-pct exists only while _lbW is set; this runs on every render)
    if (!on) { this._lbStop(); if (this._lbW || (this._lbEl && !this._lbEl.hidden) || !this._lbOffSeen) { this._lbOffSeen = true; if (this._lbW || document.querySelector(".lb-pct, #liveBar")) this._lbClear(); } return; }
    this._lbOffSeen = false;
    const P = this.players;
    if (this._lbPl !== P) { this._lbPl = P; this._lbW = null; this._lbSeed = lbSeed(); } // a new game: the old numbers are not shown; w48 its own futures seed
    const key = [this.turn, this.phase, this.currentPlayerIndex, this.setupPhase ? 1 : 0, this.winner ? 1 : 0, this.robberHexId,
      ...P.map((p) => `${p.victoryPoints}.${p.settlements.size}.${p.cities.size}.${p.roads.size}.${p.ships?.size ?? 0}`)].join("|");
    if (key === this._lbKey) return;
    this._lbKey = key;
    this._lbStop(); // a new position: the running job is dropped at once
    clearTimeout(this._lbTimer);
    this._lbTimer = setTimeout(() => this._lbRun(key), 350);
  },
  _lbRun(key) {
    if (key !== this._lbKey) return;
    if (this._masterBusy) { this._lbTimer = setTimeout(() => this._lbRun(key), 500); return; } // never while a bot searches
    const go = () => {
      if (key !== this._lbKey || !liveWinOn()) return;
      let w = null;
      const t0 = performance.now();
      try { w = gbmProbs(this); } catch (_) { w = null; }
      const ms = performance.now() - t0;
      const s = (window.__lbStats ||= { n: 0, ms: 0, max: 0, last: null }); s.n++; s.ms += ms; s.max = Math.max(s.max, ms); s.last = w;
      // w48 like a chess engine's bar: where futures will be played the quick model is never drawn (in the set-up it is ~10 points off the
      // futures and swings ~15 points a placement; in the main game ~5 points off). The numbers on show stay until the new position's first
      // batch, then each batch eases the bar to the running average while the precision dots fill. While the futures only pause (a pending
      // robber, discards, the special build phase) the last futures value stays; the quick model is shown only where no futures can run.
      this._lbQuick = w;
      const deep = this._lbCanDeep(), hold = !deep && this._lbNn > 0 && this._lbW && this._lbPausable();
      // a new game with nothing of its own on show yet: an even split (empty dots) until the first batch, never the last game's bar
      if (deep) { if (!this._lbW) this._lbDraw(this.players.map(() => 1 / this.players.length), 0); this._lbPrec(0); }
      else if (!hold) this._lbDraw(w, 0);
      this._lbDeep(key);
    };
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 1200 }); else setTimeout(go, 0);
  },
  _lbStop() {
    this._lbJob = null;
    if (this._lbWorker) { try { this._lbWorker.postMessage({ type: "live", op: "stop" }); } catch (_) {} }
    clearInterval(this._lbPoll); this._lbPoll = null;
  },
  /** Can the futures be played from here? A settled turn start or main phase of a turn-based game (not Rush, a pending 7).
   *  w48: and the set-up: each future first finishes the set-up with the seats' own policies (src/master/worker.js liveFuture). */
  _lbCanDeep() {
    return liveRefineOn() && !this.winner && this.settings?.mode !== "rush" && (this.phase === "pre_roll" || this.phase === "main")
      && !this.sbp && this.pendingAction !== "robber" && typeof Worker !== "undefined" && !this._lbBroken;
  },
  /** w48 a game where futures run, at a position where they only pause (not Rush, Keep refining on, a worker, no winner). */
  _lbPausable() {
    return liveRefineOn() && !this.winner && this.settings?.mode !== "rush" && typeof Worker !== "undefined" && !this._lbBroken;
  },
  /** w48 the precision dots of the bar (like an engine's depth): 0 to 4 filled as the futures go 10 / 50 / 150 / 400; none: the quick model. */
  _lbPrec(n) {
    const e = this._lbEl?.querySelector(".lb-prec");
    if (!e) return;
    e.dataset.l = String(n >= LIVE_MC.cap ? 4 : n >= 150 ? 3 : n >= 50 ? 2 : n >= 10 ? 1 : 0);
    e.title = n ? this._lbModel(n) : "";
  },
  _lbDeep(key) {
    if (key !== this._lbKey || !this._lbCanDeep()) return;
    if (!this._lbWorker) {
      try {
        const w = new Worker(new URL("./master/worker.js?v=2241", import.meta.url), { type: "module" });
        w.addEventListener("message", (e) => {
          const m = e.data;
          if (m.type === "live" && m.job === this._lbJob) { this._lbN = m.n; this._lbDraw(m.p, m.n); const s = (window.__lbStats ||= { n: 0, ms: 0, max: 0, last: null }); s.deep = { n: m.n, p: m.p }; }
        });
        w.addEventListener("error", () => { this._lbBroken = true; setTimeout(() => { this._lbBroken = false; }, 30000); try { w.terminate(); } catch (_) {} this._lbWorker = null; this._lbJob = null; });
        this._lbWorker = w;
        this._lbReady = new Promise((res) => { const f = (e) => { if (e.data?.type === "ready") { w.removeEventListener("message", f); res(true); } }; w.addEventListener("message", f); setTimeout(() => res(false), 10000); });
      } catch (_) { this._lbBroken = true; setTimeout(() => { this._lbBroken = false; }, 30000); return; }
    }
    const job = (this._lbJobSeq = (this._lbJobSeq || 0) + 1);
    this._lbJob = job;
    const st = this.serializeState();
    delete st.logEntries; delete st.stats;
    if (st.pendingAction) st.pendingAction = null;
    const trk = this._aiTrkOut();
    const humans = this.players.map((p) => !!p.isHuman);
    // w48 seed: one per game, so every position plays its futures on the same streams (common random numbers): a placement or a build
    // moves the numbers by what it changed, not by a fresh draw of dice (set-up: the largest seat move per placement 0.8 points, was 9 with fresh seeds)
    const msg = { type: "live", op: "start", job, state: st, trk, turnSerial: this.turnSerial, seat: this.currentPlayerIndex, humans, seed: this._lbSeed, ...LIVE_MC };
    this._lbReady.then((ok) => {
      if (this._lbJob !== job || key !== this._lbKey) return;
      if (!ok) { this._lbDraw(this._lbQuick, 0); return; } // w48 no worker after all: the quick model rather than nothing
      this._lbWorker.postMessage(msg);
      this._lbPaused = false;
      clearInterval(this._lbPoll);
      // pause while a bot searches or the tab is hidden; resume after
      this._lbPoll = setInterval(() => {
        if (this._lbJob !== job) return;
        const stop = document.hidden || !!this._masterBusy;
        if (stop !== this._lbPaused) { this._lbPaused = stop; this._lbWorker.postMessage({ type: "live", op: stop ? "pause" : "resume", job }); }
        if (this._lbN >= LIVE_MC.cap) { clearInterval(this._lbPoll); this._lbPoll = null; }
      }, 250);
      this._lbN = 0;
    });
  },
  /** v1.99.9 no separate bar row: each player's win chance is a small number in the player strip (and the scoreboard row on wide screens).
   *  The numbers are shown as the model gives them (rounded, never rescaled to hit 100); the model label sits in the tap-a-player info and the tooltip. */
  _lbModel(n = this._lbNn) { return n ? t("{n} games simulated", { n }) : t("quick"); },
  _lbSumNote(w = this._lbW) {
    const sum = w ? w.reduce((a, b) => a + b, 0) : 1;
    return Math.abs(sum - 1) > 0.03 ? t("They add up to {x}%, as the model gives them", { x: Math.round(sum * 100) }) : "";
  },
  /** The win chance of seat i as { pct, title } (null while off or not yet known). */
  _lbOf(i) {
    if (liveWinMode() !== "chips" || !this._lbW || this.hotseat || !Number.isFinite(this._lbW[i])) return null;
    const pct = Math.round(this._lbW[i] * 100) + "%", note = this._lbSumNote();
    return { pct, title: `${t("Win chance")} ${pct} (${this._lbModel()})${note ? ". " + note : ""}` };
  },
  /** Markup for the chip / scoreboard row being built right now (so a re-render never loses the number). */
  _lbPctHtml(i) {
    const o = this._lbOf(i);
    return o ? `<em class="lb-pct" title="${o.title}" aria-hidden="true">${o.pct}</em>` : "";
  },
  _lbAria(i) { const o = this._lbOf(i); return o ? `, ${t("Win chance")} ${o.pct}` : ""; },
  _lbClear() {
    this._lbW = null;
    document.querySelectorAll(".lb-pct").forEach((e) => e.remove());
    document.querySelectorAll("[data-lb-base]").forEach((c) => { c.setAttribute("aria-label", c.dataset.lbBase); delete c.dataset.lbBase; });
    if (this._lbEl) this._lbEl.hidden = true;
  },
  /** The setting changed: show the right form from the numbers already known, no re-render, no new evaluation. */
  _lbApply() {
    const m = liveWinMode();
    if (m !== "chips") {
      document.querySelectorAll(".lb-pct").forEach((e) => e.remove());
      document.querySelectorAll("[data-lb-base]").forEach((c) => { c.setAttribute("aria-label", c.dataset.lbBase); delete c.dataset.lbBase; });
    }
    if (m !== "bar" && this._lbEl) this._lbEl.hidden = true;
    if (m === "off") { this._lbW = null; window.__lbPct = []; return; }
    if (this._lbW) this._lbDraw(this._lbW, this._lbNn || 0);
  },
  /** v2.0.3 the bar: one thin row under the ticker (~10 px). Segments in the player colours, in seat order; a % only inside a segment wide enough. */
  _lbEnsure() {
    if (this._lbEl && this._lbEl.isConnected) return this._lbEl;
    // v2.0.31 always under the journal line: in Rush the line lives in the Rush HUD (after #mtop), so the bar goes after the HUD
    const host = document.querySelector("#rushHud") || document.querySelector("#mtop");
    if (!host) return null;
    const el = document.createElement("div");
    el.id = "liveBar"; el.className = "livebar"; el.hidden = true; el.setAttribute("role", "img");
    el.innerHTML = `<div class="lb-row"><div class="lb-track"></div><span class="lb-prec" data-l="0" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="lb-depth"></span></div><div class="lb-note" hidden>${t(NOTE)}</div>`;
    el.addEventListener("click", () => {
      const n = el.querySelector(".lb-note");
      if (n.hidden) n.textContent = `${t(this._lbNn ? NOTE : NOTE_Q)} (${this._lbModel(this._lbNn)})`; // v2.0.31 the depth ("400×", "quick") is told here, not on the bar
      n.hidden = !n.hidden;
      clearTimeout(this._lbNoteT); if (!n.hidden) this._lbNoteT = setTimeout(() => { n.hidden = true; }, 4000);
    });
    host.insertAdjacentElement("afterend", el);
    return (this._lbEl = el);
  },
  _lbDrawBar(w, n) {
    const el = this._lbEnsure();
    if (!el) return;
    const P = this.players, track = el.querySelector(".lb-track");
    el.querySelector(".lb-depth").textContent = n ? `${n}×` : t("quick");
    el.querySelector(".lb-depth").title = this._lbModel(n);
    this._lbPrec(n);
    const me = P.findIndex((p) => p.isHuman);
    if (track.children.length !== P.length || this._lbBarPl !== P) {
      this._lbBarPl = P;
      // v2.0.31 the seat colour tokens of the chips (p.color was a darker piece shade) and the seat's portrait at the start of a
      // segment wide enough for it, so a segment is not told by its colour alone
      track.innerHTML = P.map((p, i) => `<i class="lb-seg pc-${i}${i === me ? " me" : ""}">${avatarSvg(i, "lb-av")}<b></b></i>`).join("");
    }
    const pct = w.map((x) => Math.round(x * 100));
    P.forEach((p, i) => {
      const seg = track.children[i];
      if (!seg) return;
      seg.style.flexGrow = String(Math.max(w[i], 0.002));
      seg.querySelector("b").textContent = w[i] >= 0.13 ? pct[i] + "%" : ""; // a label only where the segment is wide enough to read it
      seg.classList.toggle("nav", w[i] < 0.06); // too narrow for the portrait
      seg.title = `${i === me ? t("You") : p.name} ${pct[i]}%`;
    });
    const note = this._lbSumNote(w);
    el.setAttribute("aria-label", `${t("Win chance")} (${this._lbModel(n)}): ` + P.map((p, i) => `${i === me ? t("You") : p.name} ${pct[i]}%`).join(", ") + (note ? ". " + note : ""));
    el.hidden = false;
  },
  _lbDraw(w, n = 0) {
    if (!w || !w.length || w.length !== this.players?.length || w.some((x) => !Number.isFinite(x))) { this._lbClear(); return; }
    this._lbW = w; this._lbNn = n;
    const mode = liveWinMode();
    if (mode === "off") return;
    if (mode === "bar") { this._lbDrawBar(w, n); window.__lbPct = this.players.map((_, i) => Math.round(w[i] * 100) + "%"); return; }
    if (this._lbEl) this._lbEl.hidden = true;
    // the live elements are updated in place (fixed-width tabular numbers; a short fade marks a change, no movement)
    document.querySelectorAll(".pstrip .pchip[data-seat], #scoreboard .prow[data-seat]").forEach((c) => {
      const i = Number(c.dataset.seat), o = this._lbOf(i);
      if (!o) return;
      const host = c.classList.contains("pchip") ? c.querySelector(".row") : c.querySelector(".stats");
      if (!host) return;
      let e = host.querySelector(".lb-pct");
      if (!e) { host.insertAdjacentHTML("beforeend", this._lbPctHtml(i)); e = host.querySelector(".lb-pct"); }
      else if (e.textContent !== o.pct) { e.textContent = o.pct; e.classList.remove("tk"); void e.offsetWidth; e.classList.add("tk"); }
      e.title = o.title;
      const base = c.dataset.lbBase ?? (c.dataset.lbBase = (c.getAttribute("aria-label") || "").replace(new RegExp(`, ${t("Win chance")} \\d+%$`, "i"), ""));
      if (c.classList.contains("pchip")) c.setAttribute("aria-label", base + this._lbAria(i));
    });
    window.__lbPct = this.players.map((_, i) => this._lbOf(i)?.pct);
  },
};
