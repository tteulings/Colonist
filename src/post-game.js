// v2.0.43 THE SPEL TAB ("Spel" / "Game"): the review's first tab. It replaces three screens: Past game (the end screen of a saved game), the Overview and the Key points page.
// Top to bottom: the header (the end screen's own: winner portrait, who won, points and turn; turns / minutes / your place; then ONE verdict box), the Move quality table
// (points under the names; Great .. Blunder, Start, Luck, Accuracy, Moves scored: src/post-ui.js qualityCard), the win chance chart with the key moments (timelineCard), at most 3 key points as short lines (src/post-home.js homeBlock),
// a link to the AI tab, "More about this game" (Timelapse, Final board, Game stats) and a sticky bar with Replay and Rematch.
// While the review runs the same rows and boxes are there: your own numbers provisional, the others "…", the verdict and the key points "still measuring".
// Back goes to where the review was opened from (the Past games list, the end screen, Home); see installGame.
import { esc, IC } from "./review-ui.js";
import { isNL, dateLocale } from "./i18n.js";
import { ready, vdBlock, qualityCard, progressCard, cards, verdictSpans, seatRunning, luckSettled, timelineCard } from "./post-ui.js";
import { homeAvail, homeBlock, bindHome, homeState } from "./post-home.js";
import { bindPost } from "./post-ui.js";

const tryv = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };

/** the words of the tab (the rest goes through the localizer) */
export const GW = {
  en: { tab: "Game", aiLink: "More from the AI", ask: "Ask", askL: "Ask about this game", vdWait: "The verdict follows when the win chance line is measured", stats: "Game stats", back: "Back to the review" },
  nl: { tab: "Spel", aiLink: "Meer uitleg van de AI", ask: "Vraag", askL: "Vraag iets over dit spel", vdWait: "Het oordeel volgt als de winkanslijn gemeten is", stats: "Spelcijfers", back: "Terug naar de review" },
};
const W = () => GW[isNL() ? "nl" : "en"];

/** "di 24 nov · 18:36": when the game ended (its Past games entry), or "" */
export function gameWhen(g) {
  const id = g._histView?.id ?? g.stats?.id, m = id != null ? tryv(() => g.hist?.metas?.find((x) => x.id === id)) : null; if (!m?.end) return "";
  const d = new Date(m.end), loc = tryv(() => dateLocale(), undefined);
  return `${d.toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "short" })} · ${d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", hour12: false })}`;
}

/** the header card: the end screen's header and boxes, then the verdict (themes that are also key points are left out: they show once, as the item) */
function headCard(g, m, themes, K) {
  const P = tryv(() => g._stRecapParts(g._st)); if (!P) return "";
  const own = homeAvail(g);
  // the AI themes (src/review-vd-ai.js): each on the key point it fits; one that fits none goes under the verdict, as on the old Overview
  const skip = new Set([...themes, "outplayed"]); // ("outplayed" only restates the table's Precisie row right below)
  const vd = m && m.you ? vdBlock(m, { cls: "gm-vd", skip, llm: K?.pending ? "" : tryv(() => g._vdAiHtml?.(m, "", K?.aiUsed || new Set()), "") || "" }) : "";
  // no why-verdict: while your review or the win chance line still runs its place is kept ("follows"); otherwise (a thin game, somebody else's page) the one-sentence headline
  const running = own && (!m || tryv(() => seatRunning(g, g._rvPid), false) || (!tryv(() => luckSettled(g), true) && !tryv(() => g._ldReady?.(), null)));
  const wait = !vd && running ? `<p class="kp-vdw gm-vdw" role="status" data-i18n-skip><i class="kp-sk" aria-hidden="true"></i><span>${esc(W().vdWait)}</span></p>` : ""; // (no verdict yet: its place is kept)
  const hl = !vd && !wait && m ? `<p class="px-hl2 gm-hl">${tryv(() => verdictSpans(m), "")}</p>` : "";
  return `<section class="rv-card px-card gs-recap gm-head" data-gmhead aria-label="Recap">${P.rhead}${P.ov}${vd || wait || hl}</section>`;
}

/** the tab: { html, bind, foot } */
export function gameTab(g) {
  const pid = g._rvPid, r = ready(g, pid), m = r.m, own = homeAvail(g);
  const K = own ? tryv(() => homeBlock(g, m), null) : null;
  const themes = K?.themes || new Set();
  const parts = [["head", () => headCard(g, m, themes, K)]];
  if (m) parts.push(["quality", () => qualityCard(g, m) || progressCard(g, pid)]); else parts.push(["progress", () => progressCard(g, pid)]); // (no seat scored yet: the check's own card in the table's place)
  if (m) parts.push(["timeline", () => timelineCard(g, m)]); // the win chance of every player with the key moments marked (each pin opens the board at that turn)
  if (K) parts.push(["kern", () => K.html]);
  if (own && tryv(() => g._aiAvail?.(), false)) parts.push(["ailink", () => `<button type="button" class="rv-card gm-ailink" data-gmai data-i18n-skip><i class="px-aim">AI</i><span>${esc(W().aiLink)}</span>${IC.chev}</button>`]); // the AI tab: the model's own page and the chat
  parts.push(["more", () => tryv(() => g._stGameMoreHtml(), "")]);
  const extra = `${tryv(() => g._rcBox?.(true), "") || ""}${tryv(() => g._raBox?.(), "") || ""}`; // the AI lesson (its chat row is the chat card) and Review again
  const html = `<div class="gm" data-gm-page>${cards(parts)}${extra}</div>`;
  const foot = tryv(() => g._stGameFootHtml(), "") || "";
  return { html, foot, bind: (el) => { tryv(() => bindPost(g, el, m)); if (own) tryv(() => bindHome(g, el, m)); bindGame(g, el); } };
}

function bindGame(g, el) {
  const on = (sel, fn) => el.querySelectorAll(sel).forEach((b) => b.addEventListener("click", fn));
  on("[data-gmtl]", () => g._gmPlay("timelapse"));
  on("[data-gmai]", () => { g._rvStep = null; g._rvTab = "ai"; g._rvDrawReview(); });
  on("[data-gmreplay]", () => g._gmPlay("replay"));
  on("[data-gmsee]", () => g._gmSeeBoard());
  on("[data-gmstats]", () => g._gmStatsOpen());
  on("[data-gmrematch]", () => { g.removeGameOverOverlay(); g.stopAutoplay?.(); g.startNewGame({ ...g.settings }); });
  on("[data-gmchange]", () => { g.removeGameOverOverlay(); g.stopAutoplay?.(); g._showDifficultyModal?.(); });
}

/** the "Ask" button of the review's top bar (every tab): the AI tab, scrolled to its chat (the question box) */
export function askBtn(g) {
  if (!homeAvail(g) || !tryv(() => g._aiAvail?.(), false)) return "";
  return `<button type="button" class="rv-btn gm-ask" data-gmask aria-label="${esc(W().askL)}" data-i18n-skip><span>${esc(W().ask)}</span></button>`;
}
export function openChat(g) {
  g._rvStep = null; g._rvTab = "ai"; g._rvDrawReview();
  setTimeout(() => { const c = g._rvEl?.querySelector("[data-aiask]"); c?.scrollIntoView?.({ block: "end" }); c?.querySelector("[data-aiin]")?.focus?.({ preventScroll: true }); }, 60);
}

/** the methods: replay / timelapse / final board / game stats from inside the review, each coming back to it */
export function installGame(Cls) {
  const P = Cls.prototype;
  P._gmPlay = function (mode) {
    if (!this._st) return;
    if (this._rvEl) { this._rvBackToReview = true; this._rvEl.hidden = true; } // (src/review-game.js installReviewGame: the replay's way out comes back to the review)
    this._rpStart(mode);
    if (!this._rpUi && this._rvEl) { this._rvBackToReview = false; this._rvEl.hidden = false; }
  };
  /** the rule-based key points of your own review, ranked (src/review/home-items.js): input facts for the AI tab's composed page. [{ id, turn, from, to, effect }] */
  P._gmKeyPoints = function () {
    const m = ready(this, this._rvPid).m; if (!m?.you) return null;
    const S = homeState(this, m); if (S.pending) return null;
    const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
    return S.items.map((x) => ({ id: x.id, turn: x.T ?? x.t ?? null, from: x.a ?? null, to: x.b ?? null, effect: r1(x.eff), ...(x.theme ? { theme: x.theme } : {}) }));
  };
  P._gmSeeBoard = function () {
    const el = this._rvEl; if (!el) return;
    el.hidden = true; this.render?.();
    document.querySelector(".gs-seeback")?.remove();
    const b = document.createElement("button");
    b.type = "button"; b.className = "gs-seeback gm-seeback"; b.setAttribute("aria-label", W().back); b.dataset.i18nSkip = "";
    b.innerHTML = `<svg class="ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>${esc(W().tab)}`;
    b.addEventListener("click", () => { b.remove(); if (el.isConnected && this._rvEl === el) { el.hidden = false; this._rvDrawReview(); } });
    this._stHost().appendChild(b);
  };
  /** Game stats (the end screen's points race, dice, cards, maps, key moments) as a page over the review */
  P._gmStatsOpen = function () {
    if (!this._st || !this._rvEl) return;
    this._gmStatsClose();
    const d = document.createElement("div");
    d.className = "rv tm px gm-stats"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", W().stats);
    d.innerHTML = `<div class="rv-bar"><button type="button" class="rv-btn" data-gmstatsx aria-label="${esc(W().back)}">${IC.back}</button><div><h3 class="ht" data-i18n-skip>${esc(W().stats)}</h3>${gameWhen(this) ? `<small class="gm-when" data-i18n-skip>${esc(gameWhen(this))}</small>` : ""}</div></div><div class="rv-scroll gm-stsc">${tryv(() => this._stStatsTabsHtml(), "")}</div>`;
    this._stHost().appendChild(d);
    this._gmStatsEl = d;
    d.querySelector("[data-gmstatsx]").addEventListener("click", () => this._gmStatsClose());
    d.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => this._stTab(b.dataset.tab, false, d)));
    tryv(() => this._stTab("race", true, d));
  };
  P._gmStatsClose = function () { this._stMapStop?.(); this._gmStatsEl?.remove(); this._gmStatsEl = null; };
  const close = P._rvCloseReview;
  P._rvCloseReview = function (...a) { this._gmStatsClose?.(); document.querySelector(".gm-seeback")?.remove(); return close.apply(this, a); };
}
