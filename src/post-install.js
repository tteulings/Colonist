// v1.99 Post-game UI: swaps the v1.98 review screens (Overview, Win chance, Luck, Moves, player page, end-screen scorecard, (i)) for the v1.99 ones (v2.0.43: Spel, Start, Moves, Strategy, Luck).
// Loaded after installReviewGame in src/game.js; nothing else in the v1.98 review changes (step view, AI tab, progress, saving).
import { esc } from "./review-ui.js";
import { summarize, modelOfId } from "./sim/index.js";
import { modelOf } from "./post-model.js";
import { scoreHtml, infoSheet, numbersSheet } from "./post-ui.js";
import { classicMark } from "./review-engine.js";
import { movesTab, startTab, strategyTab, luckTab, playerTab } from "./post-tabs.js";
import { installPostHist } from "./post-hist.js";
import { gameTab, gameWhen, gameDay, askBtn, openChat, installGame, GW } from "./post-game.js";
import { isNL } from "./i18n.js";

// v2.0.43 the Spel tab (src/post-game.js) is the first tab and opens by default: it replaces Past game, the Overview and the Key points page (the AI tab, back as the last tab, holds the model's page and the chat)
const TABS = [["game", "Game"], ["start", "Start"], ["moves", "Moves"], ["strategy", "Strategy"], ["luck", "Luck"]];
/** an old tab name (a saved state, an old link) and where it goes now */
export const TAB_ALIAS = { overview: "game", home: "game", win: "game", pastgames: "game" };
// w59/w61 swiping the tabbed review moves to the next (left) or previous (right) tab, through the same click as the tab bar; no wrap.
// w61 a native pager feel: after 10px the gesture locks to an axis; a vertical one is left wholly to the browser, a horizontal one moves the tab's content
// with the finger (rubber band at the first / last tab) and on release goes on when it went past a quarter of the width or was flicked (> 0.4 px/ms),
// else springs back. No time limit. The scroll area has touch-action: pan-y (themes/post.css), so Chrome never takes the sideways move for itself.
// Ignored when it starts on something with a real horizontal gesture of its own: a sideways scroller (one that overflows), the win-chance drag chart,
// anything with touch-action none, a form control, the step view, a sheet or popup, the screen edges. Passive listeners: vertical scroll is never blocked.
const SW_SKIP = "input, textarea, select, [contenteditable], .rs-stage, .rs-card, [data-rvwc], .rvw-c, [data-noswipe]";
function swipeBlocked(t, root) {
  if (!(t instanceof Element) || t.closest(SW_SKIP)) return true;
  for (let n = t; n && n !== root; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.touchAction === "none") return true;
    if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(cs.overflowX) && !n.classList.contains("rv-scroll")) return true;
  }
  return false;
}
const SW_SLOP = 10, SW_DIST = 0.25, SW_FLING = 0.4, SW_RUBBER = 0.3, SW_MS = 200, SW_EASE = "cubic-bezier(.2,.8,.3,1)";
function bindTabSwipe(g, el) {
  if (el._pxSwipe) return; el._pxSwipe = true;
  let s = null;
  const live = () => g._rvEl === el && g._rvStep == null && !g._rvMid && !g._pxBoardEl?.isConnected && el.querySelector(":scope > .rv-tabs");
  const scr = () => el.querySelector(":scope > .rv-scroll");
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tabs = () => { const bs = [...el.querySelectorAll(":scope > .rv-tabs [data-rvt]")], k = bs.findIndex((b) => b.classList.contains("on")); return { bs, k }; };
  // the drawn offset goes on whatever .rv-scroll is current: a live redraw mid-drag swaps it, and the old one is let go clean
  const apply = () => {
    if (!s) return; s.raf = 0;
    if (s.lock !== "h" || s.still) return;
    if (!live()) { abort(); return; }
    const sc = scr(); if (s.sc && s.sc !== sc) s.sc.style.transform = "";
    s.sc = sc; if (sc) sc.style.transform = s.off ? `translateX(${s.off}px)` : "";
  };
  el._pxSwipeApply = () => { if (s && s.lock === "h") apply(); };
  const clear = (a) => { if (!a) return; if (a.raf) cancelAnimationFrame(a.raf); a.raf = 0; if (a.sc) a.sc.style.transform = ""; const sc = scr(); if (sc && sc !== a.sc) sc.style.transform = ""; };
  const springBack = (a) => {
    const sc = a.sc && a.sc.isConnected ? a.sc : null, off = a.off; clear(a);
    if (sc && off && !a.still && live()) sc.animate([{ transform: `translateX(${off}px)` }, { transform: "none" }], { duration: Math.min(SW_MS, 80 + Math.abs(off)), easing: SW_EASE });
  };
  const abort = () => { const a = s; s = null; if (a) { if (a.n) off(a.n); clear(a); } };
  el.addEventListener("touchstart", (e) => {
    if (s) { const a = s; s = null; off(a.n); springBack(a); } // a second finger: no swipe
    if (e.touches.length !== 1 || !live()) return;
    const t = e.target, p = e.touches[0];
    if (!(t instanceof Element) || !t.closest(".rv-scroll, .rv-tabs") || t.closest(".rv-pop, .px-sheet") || swipeBlocked(t, el)) return;
    if (p.clientX < 16 || p.clientX > innerWidth - 16) return; // the screen edge is the system's back gesture
    s = { x: p.clientX, y: p.clientY, n: t, lock: null, off: 0, ox: 0, raf: 0, sc: null, still: still(), pts: [{ x: p.clientX, t: e.timeStamp }] };
    t.addEventListener("touchmove", move, { passive: true }); t.addEventListener("touchend", end, { passive: true }); t.addEventListener("touchcancel", cancel, { passive: true });
  }, { passive: true });
  // move / end / cancel are heard on the touched node itself: they are always sent to it, and a live redraw (a luck or W run's tick) can take it
  // out of the frame mid-swipe, after which they no longer bubble up to el
  const off = (n) => { n.removeEventListener("touchmove", move); n.removeEventListener("touchend", end); n.removeEventListener("touchcancel", cancel); };
  const move = (e) => {
    if (!s || s.n !== e.currentTarget) return;
    if (e.touches.length > 1) { const a = s; s = null; off(a.n); springBack(a); return; }
    const p = e.touches[0], dx = p.clientX - s.x, dy = p.clientY - s.y;
    if (!s.lock) {
      if (Math.hypot(dx, dy) < SW_SLOP) return;
      if (Math.abs(dx) <= 1.2 * Math.abs(dy)) { const a = s; s = null; off(a.n); return; } // vertical: the browser's scroll
      s.lock = "h"; s.ox = Math.sign(dx) * Math.min(SW_SLOP, Math.abs(dx));
    }
    s.pts.push({ x: p.clientX, t: e.timeStamp }); if (s.pts.length > 12) s.pts.shift();
    const { bs, k } = tabs(), nx = bs[k + (dx < 0 ? 1 : -1)], d = dx - s.ox;
    s.off = Math.round((k >= 0 && nx ? d : d * SW_RUBBER) * 10) / 10; // rubber band at the first / last tab
    if (!s.raf && !s.still) s.raf = requestAnimationFrame(apply);
  };
  const cancel = (e) => { off(e.currentTarget); if (s && s.n === e.currentTarget) { const a = s; s = null; clear(a); } };
  const end = (e) => {
    off(e.currentTarget); if (!s || s.n !== e.currentTarget) return;
    const a = s; s = null;
    if (e.touches.length || a.lock !== "h" || !live()) { clear(a); return; }
    const p = e.changedTouches[0], dx = p.clientX - a.x, T = e.timeStamp;
    a.pts.push({ x: p.clientX, t: T });
    // the speed over the last ~100 ms (event times: a busy main thread does not stretch the swipe)
    const q = a.pts.find((o) => T - o.t <= 100 && T - o.t > 0) || a.pts[a.pts.length - 2], v = q && T > q.t ? (p.clientX - q.x) / (T - q.t) : 0;
    const W = (a.sc || scr() || el).clientWidth || innerWidth;
    // a flick decides (one back toward the start cancels); else the distance does
    const dir = Math.abs(v) > SW_FLING ? (Math.sign(v) === Math.sign(dx) ? Math.sign(dx) : 0) : Math.abs(dx) > SW_DIST * W ? Math.sign(dx) : 0;
    const { bs, k } = tabs(), nx = dir && k >= 0 ? bs[k + (dir < 0 ? 1 : -1)] : null;
    if (!nx) { springBack(a); return; } // too short / slow, or no wrap at the ends
    const offNow = a.off; clear(a);
    // the new tab comes in from the side the finger moved away from, picking up where the old content was let go
    g._rvSwipeIn = a.still ? null : { dir, from: Math.round(offNow + (dir < 0 ? W : -W)) };
    try { nx.click(); } finally { g._rvSwipeIn = null; }
  };
}
export function installPost(Cls) {
  const P = Cls.prototype;
  P._rvScoreHtml = function () { return scoreHtml(this); };
  P._rvTabsBar = function (on) {
    const T = TABS.map(([k, l]) => [k, k === "game" ? GW[isNL() ? "nl" : "en"].tab : l]); if (this._aiAvail?.()) T.push(["ai", "AI"]); // v2.0.43 the AI tab is back, last
    return `<div class="rv-tabs px-tabs t5${T.length > 5 ? " t6" : ""}" role="tablist" aria-label="Game review">${T.map(([k, l]) => `<button type="button" role="tab" class="${k === on ? "on" : ""}" aria-selected="${k === on}" data-rvt="${k}"${k === "game" ? " data-i18n-skip" : ""}>${l}</button>`).join("")}</div>`;
  };
  P._rvTabGame = function () { return gameTab(this); };
  P._rvTabMoves = function (ds, res, rv) { return movesTab(this, ds, res, rv); };
  P._rvTabLuck = function (ds) { return luckTab(this, ds); };
  P._rvTabStart = function (ds, rv) { return startTab(this, ds, rv); };
  P._rvTabStrategy = function (ds, rv) { return strategyTab(this, ds, rv); };
  P._rvTabPlayer = function (ds, rv, prov) { return playerTab(this, ds, rv, prov); };
  P._rvShowInfo = function () { this._rvInfoOpen = false; infoSheet(this, "error"); };
  P._pxNumbers = function () { return numbersSheet(this); };
  // the review frame: the v2.0.43 tabs (an old tab name from an older session or link maps to Spel; "ai" is the AI tab again)
  P._rvOverview = function (ds, res, rv) {
    if (this._rvMid) return this._rvOverviewMid(ds, res, rv);
    const el = this._rvEl, pid = this._rvPid, prov = !this._rvReviewComplete(pid);
    if (TAB_ALIAS[this._rvTab]) this._rvTab = TAB_ALIAS[this._rvTab];
    const tab = (this._rvTab = ["game", "start", "moves", "strategy", "luck", "player", ...(this._aiAvail?.() ? ["ai"] : [])].includes(this._rvTab) ? this._rvTab : "game");
    this._rvWinOff2?.(); this._rvWinOff2 = null;
    this._rvT = this._rvTotals(ds);
    const part = { game: () => this._rvTabGame(), start: () => this._rvTabStart(ds, rv), moves: () => this._rvTabMoves(ds, res, rv), strategy: () => this._rvTabStrategy(ds, rv), luck: () => this._rvTabLuck(ds), player: () => this._rvTabPlayer(ds, rv, prov), ai: () => this._rvTabAi(ds, rv, prov) }[tab]();
    const sMap = (el._pxScr ||= {}), cur = el.querySelector(".rv-scroll")?.scrollTop || 0; if (this._rvTabDrawn) sMap[this._rvTabDrawn] = cur; const scroll = this._rvTabDrawn === `${pid}|${tab}` ? cur : (tab === "moves" || tab === "start" ? sMap[`${pid}|${tab}`] || 0 : 0);
    this._rvTabDrawn = `${pid}|${tab}`;
    el.className = "rv rs tm px";
    const pop0 = el.querySelector(".rv-pop"), sh = el.querySelector(".px-sheet");
    const nl = isNL(), G = GW[nl ? "nl" : "en"], label = { game: "", start: "Start", moves: "Moves", strategy: "Strategy", luck: "Luck", ai: "AI" }[tab] ?? "";
    // the bar (v2.0.43): "Game" / "Game · Start" ..., when the game was played, how many decisions are scored; an "Ask" button for the chat on Spel
    const mm = tab === "player" ? null : (() => { try { return modelOf(this, pid); } catch (_) { return null; } })();
    const model = ({ quick: "Quick model, rough", deep: "Deep model" })[modelOfId(rv.engId)];
    // w63 two forms: the full line (wide; "33 of 48" never breaks) and on a narrow phone a short one on one line, "24 nov · 33/48"
    const when = gameWhen(this), day = gameDay(this), nb = "\u00a0", F = mm?.F;
    const full = F ? `<span data-i18n-skip>${F.n("scored")}${nb}${nl ? `van${nb}de` : "of"}${nb}${F.n("decisions")} ${nl ? "beslissingen beoordeeld" : "decisions scored"}</span>` : `${ds.length} decisions`;
    const short = F ? `<span data-i18n-skip>${F.n("scored")}/${F.n("decisions")}</span>` : `${ds.length} decisions`;
    const sub = `<span class="rv-sl">${when ? `<span class="gm-when" data-i18n-skip>${esc(when)}</span> · ` : ""}${full}${prov ? " · provisional" : model ? ` · ${model}` : ""}</span>`
      + `<span class="rv-ss">${day && !prov /* the narrow line stays one line; beside the progress ring only the day */ ? `<span data-i18n-skip>${esc(day)}</span><span class="rv-sn"> · ${short}</span>` : short}${prov ? " · provisional" : ""}</span>`;
    const bar = tab === "player" ? part.bar : this._rvBar(sub, label || "Game").replace(/<h3 class="ht">[\s\S]*?<\/h3>/, `<h3 class="ht" data-i18n-skip>${label ? `<span class="rv-tp">${esc(G.tab)} · </span>${esc(nl ? { Start: "Start", Moves: "Zetten", Strategy: "Strategie", Luck: "Geluk", AI: "AI" }[label] : label)}` : esc(G.tab)}</h3>`).replace('<button type="button" class="rv-btn rv-i" data-rvinfo', `${askBtn(this)}<button type="button" class="rv-btn rv-i" data-rvinfo`);
    el.innerHTML = `${bar}${tab === "player" ? "" : this._rvTabsBar(tab)}
      <div class="rv-scroll">${["start", "moves", "strategy"].includes(tab) ? classicMark(this) : ""}${part.html}</div>${part.foot || ""}`;
    el.querySelector(".rv-scroll").scrollTop = scroll;
    if (pop0) el.appendChild(pop0);
    if (sh) el.appendChild(sh);
    this._rvBindTop(el); this._raBind?.(el); this._rcBind?.(el); this._rvBindTable(el); this._rvBindMoves?.(el);
    el.querySelectorAll("[data-rvt]").forEach((b) => b.addEventListener("click", () => { const bk = b.dataset.rvpp && this._aiBack?.R === this._rv ? this._aiBack : null; if (bk) { this._aiBack = null; this._aiScrollY ??= 0; if (bk.pid !== this._rvPid) this._rvOpenReview(bk.pid, { tab: "game" }); else { this._rvTab = "game"; this._rvDrawReview(); } return; } if (this._rvTab !== b.dataset.rvt || b.dataset.rvpp) { this._rvTab = b.dataset.rvt; this._rvDrawReview(); } }, { once: false }));
    el.querySelectorAll("[data-rvj]").forEach((b) => b.addEventListener("click", () => { this._rvQ = b.dataset.rvq || "all"; this._rvEnterStep(+b.dataset.rvj); }));
    el.querySelectorAll("[data-gmask]").forEach((b) => b.addEventListener("click", () => openChat(this)));
    part.bind?.(el);
    this._rvChipSync?.();
    bindTabSwipe(this, el);
    const sw = this._rvSwipeIn; this._rvSwipeIn = null;
    if (sw) el.querySelector(":scope > .rv-scroll")?.animate([{ transform: `translateX(${sw.from}px)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.2,.8,.3,1)" }); // w61 a swiped-to tab slides in (no fill: nothing stays behind)
    else el._pxSwipeApply?.(); // a live redraw mid-drag: the finger's offset goes on the new content
    const tb = el.querySelector(".rv-tabs"), on = tb?.querySelector("button.on");
    if (on && tb.scrollWidth > tb.clientWidth) { const l = on.offsetLeft - tb.offsetLeft; if (l < tb.scrollLeft || l + on.offsetWidth > tb.scrollLeft + tb.clientWidth) tb.scrollLeft = l - (tb.clientWidth - on.offsetWidth) / 2; } // the chosen tab stays in sight when the bar ever scrolls
  };
  installPostHist(Cls);
  installGame(Cls);
}
