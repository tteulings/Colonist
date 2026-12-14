// v1.99 Post-game UI: swaps the v1.98 review screens (Overview, Win chance, Luck, Moves, player page, end-screen scorecard, (i)) for the v1.99 ones (v2.0.43: Spel, Start, Moves, Strategy, Luck).
// Loaded after installReviewGame in src/game.js; nothing else in the v1.98 review changes (step view, AI tab, progress, saving).
import { esc } from "./review-ui.js";
import { summarize, modelOfId } from "./sim/index.js";
import { modelOf } from "./post-model.js";
import { scoreHtml, infoSheet, numbersSheet } from "./post-ui.js";
import { movesTab, startTab, strategyTab, luckTab, playerTab } from "./post-tabs.js";
import { installPostHist } from "./post-hist.js";
import { gameTab, gameWhen, askBtn, openChat, installGame, GW } from "./post-game.js";
import { isNL } from "./i18n.js";

// v2.0.43 the Spel tab (src/post-game.js) is the first tab and opens by default: it replaces Past game, the Overview and the Key points page (the AI tab, back as the last tab, holds the model's page and the chat)
const TABS = [["game", "Game"], ["start", "Start"], ["moves", "Moves"], ["strategy", "Strategy"], ["luck", "Luck"]];
/** an old tab name (a saved state, an old link) and where it goes now */
export const TAB_ALIAS = { overview: "game", home: "game", win: "game", pastgames: "game" };
// w59 a quick horizontal swipe on the tabbed review moves to the next (left) or previous (right) tab, through the same click as the tab bar; no wrap.
// Ignored when it starts on something with its own horizontal gesture: a sideways scroller, a drag chart or board (touch-action none / pan-y only),
// a form control, the step view's card, a sheet or popup. Passive listeners: vertical scroll is never blocked.
const SW_SKIP = "input, textarea, select, [contenteditable], .rs-stage, .rs-card, .px-mapw, .px-map, [data-rvwc], [data-noswipe]";
function swipeBlocked(t, root) {
  if (!(t instanceof Element) || t.closest(SW_SKIP)) return true;
  for (let n = t; n && n !== root; n = n.parentElement) {
    const cs = getComputedStyle(n), ta = cs.touchAction;
    if (ta === "none" || (ta.includes("pan-y") && !ta.includes("pan-x"))) return true;
    if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(cs.overflowX)) return true;
  }
  return false;
}
function bindTabSwipe(g, el) {
  if (el._pxSwipe) return; el._pxSwipe = true;
  let s = null;
  const live = () => g._rvEl === el && g._rvStep == null && !g._rvMid && !g._pxBoardEl?.isConnected && el.querySelector(":scope > .rv-tabs");
  el.addEventListener("touchstart", (e) => {
    s = null;
    if (e.touches.length !== 1 || !live()) return;
    const t = e.target, p = e.touches[0];
    if (!(t instanceof Element) || !t.closest(".rv-scroll, .rv-tabs") || t.closest(".rv-pop, .px-sheet") || swipeBlocked(t, el)) return;
    if (p.clientX < 16 || p.clientX > innerWidth - 16) return; // the screen edge is the system's back gesture
    s = { x: p.clientX, y: p.clientY, t: e.timeStamp, n: t };
    t.addEventListener("touchmove", move, { passive: true }); t.addEventListener("touchend", end, { passive: true }); t.addEventListener("touchcancel", cancel, { passive: true });
  }, { passive: true });
  // move / end / cancel are heard on the touched node itself: they are always sent to it, and a live redraw (a luck or W run's tick) can take it
  // out of the frame mid-swipe, after which they no longer bubble up to el
  const off = (n) => { n.removeEventListener("touchmove", move); n.removeEventListener("touchend", end); n.removeEventListener("touchcancel", cancel); };
  const move = (e) => { if (s && e.touches.length > 1) s = null; };
  const cancel = (e) => { off(e.currentTarget); s = null; };
  const end = (e) => {
    off(e.currentTarget); if (e.touches.length) { s = null; return; }
    const a = s; s = null; if (!a || a.n !== e.currentTarget || !live()) return;
    const p = e.changedTouches[0], dx = p.clientX - a.x, dy = p.clientY - a.y;
    if (Math.abs(dx) <= 60 || Math.abs(dx) <= 1.5 * Math.abs(dy) || e.timeStamp - a.t >= 600) return; // (event times: a busy main thread does not stretch the swipe)
    const bs = [...el.querySelectorAll(":scope > .rv-tabs [data-rvt]")], k = bs.findIndex((b) => b.classList.contains("on")), nx = bs[k + (dx < 0 ? 1 : -1)];
    if (k < 0 || !nx) return; // no wrap at the ends
    g._rvSwipeIn = matchMedia("(prefers-reduced-motion: reduce)").matches ? null : dx < 0 ? -1 : 1;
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
    const when = gameWhen(this), sub = `${when ? `<span class="gm-when" data-i18n-skip>${esc(when)}</span> · ` : ""}${mm ? mm.F.ph("{n} of {n2} decisions scored", { n: ["scored"], n2: ["decisions"] }) : `${ds.length} decisions`}${prov ? " · provisional" : model ? ` · ${model}` : ""}`;
    const bar = tab === "player" ? part.bar : this._rvBar(sub, label || "Game").replace(/<h3 class="ht">[\s\S]*?<\/h3>/, `<h3 class="ht" data-i18n-skip>${esc(G.tab)}${label ? ` · ${esc(nl ? { Start: "Start", Moves: "Zetten", Strategy: "Strategie", Luck: "Geluk", AI: "AI" }[label] : label)}` : ""}</h3>`).replace('<button type="button" class="rv-btn rv-i" data-rvinfo', `${askBtn(this)}<button type="button" class="rv-btn rv-i" data-rvinfo`);
    el.innerHTML = `${bar}${tab === "player" ? "" : this._rvTabsBar(tab)}
      <div class="rv-scroll">${part.html}</div>${part.foot || ""}`;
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
    if (sw) { const sc = el.querySelector(".rv-scroll"); sc?.classList.add(sw < 0 ? "px-swin-l" : "px-swin-r"); sc?.addEventListener("animationend", () => sc.classList.remove("px-swin-l", "px-swin-r"), { once: true }); }
    const tb = el.querySelector(".rv-tabs"), on = tb?.querySelector("button.on");
    if (on && tb.scrollWidth > tb.clientWidth) { const l = on.offsetLeft - tb.offsetLeft; if (l < tb.scrollLeft || l + on.offsetWidth > tb.scrollLeft + tb.clientWidth) tb.scrollLeft = l - (tb.clientWidth - on.offsetWidth) / 2; } // the chosen tab stays in sight when the bar ever scrolls
  };
  installPostHist(Cls);
  installGame(Cls);
}
