// Settings: one short page (Board, Appearance, Game, More, Help) with the rest one layer deeper (More colours, During the game, Review and win chance,
// Motion and gestures, Bots, Leaderboards and privacy, About Katan). Every link row shows its current value. Applies instantly.
// The sound, pace and build controls come from index.html (#settingsDrawer body, moved here so their listeners stay intact).
import { seasonOn, setSeasonOn } from "./season.js"; // w92 the seasonal look
import { refreshAvatars } from "../avatar-anim.js";
import { boardLifePref, setBoardLifePref } from "./board-life.js"; // w80
import { THEMES, THEME_ORDER, motionReduced, motionPref, setMotionPref, avatarAnimOn, setAvatarAnim, palettePref, setPalette, paletteAutoMode, autoTimeInfo, setPaletteAuto, effectivePalette, dayPalette, prefetchFonts, avatarSvg, storedThemeId } from "./manager.js";
import { dateLocale } from "../i18n.js";

import { Names } from "../names.js";
import { explainOn, setExplain } from "../shell.js";
import { toast } from "../toast.js";

const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
import { liveWinMode, setLiveWin, liveRefineOn, setLiveRefine } from "../live-bar.js";
import { recapPoints, setRecapPoints } from "../review-recap.js";
import { langChoice, setLang } from "../i18n.js";
import { motionSettingsHtml, vibrationRowHtml, bindMotionSettings } from "../motion-settings.js"; // w71 shake level + test meter, end-turn gesture, vibration
import { shakeSupported, shakeLevel } from "../shake-roll.js";
import { readPref, writePref } from "../review/depth.js";
import { reviewModel } from "../review/evaluate.js"; // w72 one depth choice (the card, Review again, Settings)
import { t as tt, lang, onLang } from "../i18n.js";
import * as B3D from "../board3d-view.js"; // w81, w85 (namespaces: a stale cached older file must not stop the app during an update)
import * as MT from "../map-thumbs.js"; // w85 the pictures of the themes
import { setupSpotsPref, SETUP_SPOTS_KEY } from "../review/evaluate.js"; // w48 Start spots in review: All / Fast
import { gamesBoard } from "../games-board.js"; // w48 the games leaderboard group
import { feedback } from "../feedback.js"; // w70 Help: Report a problem, My reports

/** v1.67 Text size (Compact / Normal / Large): a device preference, applied to <html data-textsize> (themes/base.css scales it). */
export function getTextSize() { try { const v = localStorage.getItem("colonist_textsize"); return v === "normal" || v === "large" ? v : "compact"; } catch (_) { return "compact"; } }
export function setTextSize(v) { try { localStorage.setItem("colonist_textsize", v); } catch (_) {} document.documentElement.dataset.textsize = v; window.__colonistAppH?.(); window.dispatchEvent(new Event("resize")); }
try { document.documentElement.dataset.textsize = getTextSize(); window.__colonistAppH?.(); } catch (_) {}
/** Shown in Settings › About and on the settings button; bumped with every release. */
export const APP_VERSION = "2.2.10";

/** v1.34 Settings: the running version and "Check for updates" (index.html: reg.update() + a version compare). */
function versionRow() {
  const row = document.createElement("div");
  row.className = "st-row st-version";
  row.innerHTML = `<div><b>Version v${APP_VERSION}</b><small data-upd-msg>Updates install by themselves; a reload starts them.</small></div><button type="button" class="btn" data-upd-check>Check for updates</button>`;
  const msg = row.querySelector("[data-upd-msg]"), btn = row.querySelector("[data-upd-check]");
  const ready = (v) => {
    msg.textContent = v ? `v${v} is ready. Your game is saved.` : "A new version is ready. Your game is saved.";
    btn.textContent = v ? `Update to v${v}` : "Update now"; btn.classList.add("primary"); btn.disabled = false;
    btn.onclick = () => { btn.disabled = true; btn.textContent = "Starting…"; if (window.__colonistReload) window.__colonistReload(btn); else window.location.reload(); };
  };
  const known = window.__colonistUpdate;
  if (known && known.version !== APP_VERSION) { ready(known.version); return row; }
  btn.onclick = async () => {
    if (!window.__colonistCheckUpdate) { msg.textContent = "Updates are checked in the installed app."; return; }
    btn.disabled = true; btn.textContent = "Checking…"; msg.textContent = "Looking for a new version…";
    let r = null;
    try { r = await window.__colonistCheckUpdate(); } catch (_) { /* offline */ }
    if (r?.ready) { ready(r.latest); return; }
    btn.disabled = false; btn.textContent = "Check for updates";
    msg.textContent = r?.latest ? `Up to date (v${r.current || APP_VERSION})` : "Couldn't check. Are you offline?";
  };
  return row;
}

/** One line of real viewport numbers for bug reports (Settings › About). */
function viewportDebug() {
  const vv = window.visualViewport, d = document.documentElement;
  const mode = ["fullscreen", "standalone", "minimal-ui"].find((m) => matchMedia(`(display-mode: ${m})`).matches) || "browser";
  let sab = 0, sat = 0;
  try {
    const p = document.createElement("div");
    p.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
    document.body.appendChild(p); const cs = getComputedStyle(p); sat = parseFloat(cs.paddingTop) || 0; sab = parseFloat(cs.paddingBottom) || 0; p.remove();
  } catch (e) { /* ignore */ }
  const app = document.getElementById("app");
  const r = (n) => Math.round(n * 10) / 10;
  return `Viewport: inner ${innerHeight} · visual ${vv ? r(vv.height) : "–"} · client ${d.clientHeight} · app ${app ? r(app.getBoundingClientRect().height) : "–"} (--app-h ${d.style.getPropertyValue("--app-h") || "–"}) · screen ${screen.height} (avail ${screen.availHeight}) · ${mode} · safe-area top ${r(sat)} bottom ${r(sab)}`;
}

const CHEV = `<svg class="sh-chev" viewBox="0 0 20 20" aria-hidden="true" width="18" height="18"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const BACK = `<svg viewBox="0 0 20 20" aria-hidden="true" width="20" height="20"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const seg = (attr, label, items, on) => `<div class="sh-seg" role="radiogroup" aria-label="${label}">${items.map(([v, l, x]) => `<button type="button" role="radio" ${attr}="${v}" aria-checked="${String(v) === String(on)}" class="${String(v) === String(on) ? "on" : ""}"${x || ""}>${l}</button>`).join("")}</div>`;
const swBtn = (attr, on, labelledby) => `<button type="button" class="sh-switch${on ? " on" : ""}" role="switch" aria-checked="${on}" aria-labelledby="${labelledby}" ${attr}><i></i></button>`;

/** One row: name, a short line, the control. `side`: the name beside the choices where they fit (else above them). */
const row = (t, sub, right = "", id = "", side = false) => `<div class="sh-set-row${side ? " sh-set-side" : right.includes('class="sh-seg') ? " sh-set-col" : ""}"><div class="sh-set-t"${id ? ` id="${id}"` : ""}><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</div>${right}</div>`;
/** A row that opens something. `sub` is an English text for the localizer; val() is one that is already in the app's language. */
const link = (k, t, sub, ic = "") => `<button type="button" class="sh-set-row sh-set-link" data-go="${k}"><span class="sh-set-t"><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</span>${ic}${CHEV}</button>`;
const val = (html) => `<span data-i18n-skip>${html}</span>`;
const LIVE_NAME = { off: "Off", bar: "Bar", chips: "On players" }, DEPTH_NAME = { std: "Standard", deep: "Deep", super: "Super deep" };
const DEPTH_SUB = { std: "A quick overview.", deep: "The whole game accurately. You can keep playing.", super: "Only the moves you tap, very precise." }; // the line of the chosen one
const CONFIRM_NAME = { always: "Always", unsure: "When unsure", never: "Never" }, MOTION_NAME = { full: "Full", reduced: "Reduced", system: "Follow system" }, SHAKE_NAME = { off: "Off", normal: "Normal", firm: "Firm" };
const LAYERS = { colours: "More colours", play: "During the game", review: "Review and win chance", motion: "Motion and gestures", bots: "Bots", boards: "Leaderboards and privacy", about: "About Katan" };
const reviewDepth = () => { try { reviewModel(); return readPref().depth; } catch (_) { return "std"; } }; // (w72 the one stored choice; an old model choice is carried over first)
const lifeSub = () => (motionReduced() ? "Stands still while motion is reduced." : "Boats, sheep, smoke and fields."); // (no such row in 3D: it is the drawn board that lives)
const { board3dOn, board3dSub } = B3D, lookId = () => (B3D.lookId ? B3D.lookId() : board3dOn() ? "3d" : storedThemeId()), pickLook = (id) => (B3D.pickLook ? B3D.pickLook(id) : B3D.setBoard3d(id === "3d"));
const lookSub = () => board3dSub() || THEMES[lookId()].mood; // what the chosen theme is, or why 3D is not there now
const stylePic = (id) => `<img${id === "A" || id === "paper" ? "" : ' class="mt-day"'} alt="" draggable="false" src="${MT.styleThumbSrc?.(id) || ""}">`; // (mt-day: a style with one daylight board, dimmed on a dark screen)

/** Settings (level 2, back arrow): the main page and its layers.
 *  open(target, { from }): a layer's name ("colours" | "play" | "review" | "motion" | "bots" | "boards" | "about") opens that layer, "game" scrolls to the Game group,
 *  anything else is the top of the page; from "pause" makes Back return to the Pause sheet. */
export class SettingsUI {
  constructor(game) {
    this.game = game;
    this.el = null;
    this.tab = "look";
    this.view = "main";
    this.from = "tab";
    // Move the game controls (and bot personalities) out of the legacy drawer, once.
    const body = document.querySelector("#settingsDrawer .settings-float-body");
    const pane = () => { const d = document.createElement("div"); d.className = "st-game"; return d; };
    this.gamePane = pane(); // what no screen shows any more (New game, the hidden legacy buttons): kept for the listeners in game.js
    this.soundPane = pane(); this.playPane = pane(); this.botPane = pane(); this.devPane = pane();
    this.panes = [this.soundPane, this.playPane, this.botPane, this.devPane];
    if (body) {
      const put = (to, ...els) => els.forEach((e) => e && to.appendChild(e)), q = (x) => body.querySelector(x);
      const strat = q(".ai-strategy-section");
      if (strat) strat.open = true;
      const speed = document.createElement("div"); speed.className = "st-speed";
      put(speed, q('label[for="speedRange"]'), q("#speedRange"), q(".st-range-ends"));
      put(this.soundPane, q("#soundToggle")?.closest("label"), q(".st-volume"), speed);
      put(this.playPane, q("#confirmModeRow"), q("#undoModeRow"), q("#aiAnalysisToggle")?.closest("label"));
      put(this.botPane, strat);
      put(this.devPane, q(".dev-tools"));
      while (body.firstChild) this.gamePane.appendChild(body.firstChild);
    }
    // v1.34: the Game pane is already out of the document here, so its "Katan … v1.03" line is set through it
    [document, this.gamePane].forEach((root) => root.querySelectorAll(".app-version, .version-label").forEach((el) => { el.textContent = `v${APP_VERSION}`; }));
    // v0.85: Follow system can flip the palette while Settings is open (the OS goes dark): keep the controls in step
    document.addEventListener("colonist:palette", () => this.renderBody(true));
    onLang(() => this.renderBody(true)); // the values on the link rows are written in the app's language
    for (const ev of ["colonist:board3d", "colonist:board3d-pick"]) document.addEventListener(ev, () => { this.syncBoard(); renderQuickToggle(document.querySelector("#themeToggle"), this.game); }); // w81 3D stopped or came back; w85 another theme picked
  }

  open(tab = "look", { from } = {}) {
    this.tab = tab;
    this.from = from || "tab";
    this.view = LAYERS[tab] && (tab !== "boards" || this.boardsOn()) ? tab : "main";
    this.mainTop = null;
    this.close();
    const el = document.createElement("div");
    el.className = "tm-settings tm-modal sh-settings";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Settings");
    el.innerHTML = `<div class="st-card sh-page"><header class="sh-appbar"><button type="button" class="st-close sh-back" aria-label="Back">${BACK}</button><h1 tabindex="-1">Settings</h1></header><div class="st-body"></div></div>`;
    el.querySelector(".st-close").addEventListener("click", () => this.backStep());
    this.onKey = (e) => { if (e.key === "Escape") this.backStep(); };
    document.addEventListener("keydown", this.onKey);
    document.body.appendChild(el);
    this.el = el;
    this.renderBody();
    el.querySelector("h1")?.focus({ preventScroll: true });
    if (tab === "game") el.querySelector("#shGameH")?.scrollIntoView({ block: "start" });
  }

  /** One layer deeper. */
  go(view) {
    this.mainTop = this.el.querySelector(".st-body").scrollTop;
    this.view = view; this.renderBody(); this.el.querySelector("h1")?.focus({ preventScroll: true });
  }

  /** Back arrow, Escape and the back gesture: a layer goes back to the page (on the row it came from), the page goes back to where Settings was opened from. */
  backStep() {
    if (this.view === "main") { this.back(); return; }
    const was = this.view, top = this.mainTop;
    this.view = "main"; this.renderBody();
    if (top != null) this.el.querySelector(".st-body").scrollTop = top;
    const row = this.el.querySelector(`[data-go="${was}"]`); row?.focus({ preventScroll: top != null });
    if (row && top != null) { row.style.scrollMarginBlock = "8px"; row.scrollIntoView({ block: "nearest" }); } // w90 a row that was cut off by the edge of the screen when it was pressed is whole in view afterwards
  }
  back() {
    const from = this.from;
    this.close();
    if (from === "pause" && !this.game.home?.open) this.game.menu?.show();
  }

  close() {
    if (!this.el) return;
    // park the moved game controls so they survive
    this.panes.forEach((p) => p.remove());
    this.el.remove();
    this.el = null;
    document.removeEventListener("keydown", this.onKey);
  }

  /** The title of the page / layer and the back button's label */
  bar(title) {
    const h = this.el.querySelector(".sh-appbar h1"); if (h) h.textContent = title;
    this.el.querySelector(".st-close").setAttribute("aria-label", this.view === "main" ? "Back" : "Back to Settings");
  }

  /** A card of rows; without a title where the layer's own title says it. */
  group(id, title, inner) { return `<section class="sh-group" ${title ? `aria-labelledby="${id}"><h2 class="sh-group-h" id="${id}">${title}</h2>` : ">"}<div class="sh-group-card">${inner}</div></section>`; }

  renderBody(keep = false) {
    if (!this.el) return;
    const body = this.el.querySelector(".st-body"), F = "button, a, input, summary";
    const sc = keep ? body.scrollTop : 0, at = keep && body.contains(document.activeElement) ? [...body.querySelectorAll(F)].indexOf(document.activeElement) : -1;
    this.panes.forEach((p) => p.remove());
    ({ main: () => this.renderMain(body), colours: () => this.renderColours(body), play: () => this.renderPlay(body), review: () => this.renderReview(body), motion: () => this.renderMotion(body), bots: () => this.renderBots(body), boards: () => this.renderBoards(body), about: () => this.renderAbout(body) })[this.view]();
    this.bind(body);
    body.scrollTop = sc;
    if (at >= 0) body.querySelectorAll(F)[at]?.focus({ preventScroll: true }); // a choice that draws the page again keeps the keyboard where it was
    this.bar(LAYERS[this.view] || "Settings");
  }
  mount(k, el) { this.el.querySelector(`[data-mount="${k}"]`)?.replaceWith(el); }

  /** The one theme picker: five flat themes, 3D and Game table (the words of the Board row on the start screen) (a still of the 3D board over a drawing, which shows until the still is there, or without internet). */
  boardHtml() {
    const look = lookId(), dark = effectivePalette() === "night"; // (by dusk the day picture, as on the start screen: src/map-pics.js)
    const card = (id, name, pic) => `<button type="button" class="st-lk${id === look ? " on" : ""}" role="radio" data-look="${id}" aria-checked="${id === look}"><span class="st-lk-pic" aria-hidden="true">${pic}<i></i></span><span class="st-lk-n">${name}</span></button>`;
    return `<div class="st-lk-row"><div class="st-lks" role="radiogroup" aria-labelledby="shBoardH" aria-describedby="shLkT">${THEME_ORDER.map((id) => card(id, esc(THEMES[id].name), stylePic(id))).join("")}${card("3d", "<span data-i18n-skip>3D</span>", `${stylePic("A")}<img class="st-lk-3d" alt="" draggable="false" src="./assets/start3d/island${B3D.worldShown?.() ? "-world" : ""}${dark ? "-night" : ""}.webp">`)}${card("table", "Game table", `${stylePic("A")}<img class="st-lk-3d" alt="" draggable="false" src="./assets/table3d/card${dark ? "-night" : ""}.webp">`)}</div><small id="shLkT" role="status">${lookSub()}</small></div>`;
  }
  /** Another theme was picked, or 3D stopped or came back: the cards and the rows that depend on it follow; nothing else is drawn again. */
  syncBoard() {
    const el = this.el; if (!el || this.view !== "main") return;
    const look = lookId(), $ = (x) => el.querySelector(x);
    el.querySelectorAll("[data-look]").forEach((b) => { const o = b.dataset.look === look; b.classList.toggle("on", o); b.setAttribute("aria-checked", String(o)); });
    $("#shLkT").innerHTML = lookSub(); $("#shLbT").closest(".sh-set-row").hidden = board3dOn();
    $("#shColT").innerHTML = `<b>Colours</b>${this.colourSub()}`; $('[data-go="colours"]').hidden = !this.sunny();
  }
  /** Are the colour modes for this theme? (Sunny Island, Paper, and so 3D island) */
  sunny() { return (this.game.theme?.chrome || this.game.theme?.id) === "A"; }
  colourSub() { return this.sunny() ? "" : "<small>Only for Sunny Island and Paper.</small>"; }

  boardsOn() { return !!(this.game.dailyUi?.pz?.lb?.on() || gamesBoard().on()); }
  /** What the "Leaderboards and privacy" row says: your name there, or why not. */
  boardsValue() { return gamesBoard().settingsValue() || this.game.dailyUi?.pz?.lb?.settingsValue() || ""; }

  renderMain(body) {
    const g = this.game, me = Names.me();
    const mode = paletteAutoMode(), pal = palettePref(), colour = mode ? "auto" : pal === "light" ? "light" : pal === "night" ? "night" : "";
    const two = (a, b, c, d) => val(esc(`${tt(a)}: ${b} · ${tt(c)}: ${d}`)), low = (x) => tt(x).toLowerCase();
    const upd = window.__colonistUpdate, newer = upd && upd.version !== APP_VERSION;
    const lv = shakeLevel(), shake = lv === "light" ? (lang() === "nl" ? "zacht" : "light") : low(SHAKE_NAME[lv] || "Off");
    body.innerHTML = `
      <section class="sh-profile" aria-label="Profile"><span class="sh-profile-av" aria-hidden="true">${g.profileAvatarHtml?.() || avatarSvg(0, "sh-av")}</span><div class="sh-set-t"><b>${me ? esc(me) : "You"}</b><small>Your character and name</small></div><button type="button" class="btn sm" data-go="character">Change</button></section>
      ${this.group("shBoardH", "Board", this.boardHtml() +
        row("Living board", lifeSub(), swBtn("data-life", boardLifePref(), "shLbT"), "shLbT").replace(">", `${board3dOn() ? " hidden" : ""}>`))}
      ${this.group("shLookH", "Appearance",
        row("Colours", this.sunny() ? "" : "Only for Sunny Island and Paper.", seg("data-pal", "Colours", [["auto", "Auto"], ["light", "Light"], ["night", "Dark"]], colour), "shColT", true) +
        link("colours", "More colours", val(esc(`${tt("Vivid")}, ${tt("Dusk").toLowerCase()}, ${tt("Time of day").toLowerCase()}`))).replace(">", `${this.sunny() ? "" : " hidden"}>`) +
        row("Seasonal look", "Snow and warm lights from 1 December to 6 January.", swBtn("data-season", seasonOn(), "shSeT"), "shSeT") +
        row("Text size", "", seg("data-ts", "Text size", [["compact", "Small"], ["normal", "Normal"], ["large", "Large"]], getTextSize()), "shTsT", true) +
        row("Language", "", seg("data-lang", "Language", [["en", "English", " data-i18n-skip"], ["nl", "Nederlands", " data-i18n-skip"]], langChoice() || "en"), "shLgT", true))}
      ${this.group("shGameH", "Game", `<div data-mount="sound"></div>` + vibrationRowHtml({ row, swBtn }))}
      ${this.group("shMoreH", "More",
        link("play", "During the game", two("Confirming", low(CONFIRM_NAME[g._confirmLevel()]), "Undo", low(g.undoMode === "always" ? "Always" : "8 seconds"))) +
        link("review", "Review and win chance", two("Win chance", low(LIVE_NAME[liveWinMode()]), "Review", low(DEPTH_NAME[reviewDepth()] || "Standard"))) +
        link("motion", "Motion and gestures", shakeSupported() ? two("Motion", low(MOTION_NAME[motionPref()] || "Full"), "Shake", shake) : val(esc(`${tt("Motion")}: ${low(MOTION_NAME[motionPref()] || "Full")}`))) +
        link("bots", "Bots", g._botLevelLabel?.() ? val(esc(tt(g._botLevelLabel()).replace(/^Bots: /, ""))) : "Who is strongest, and how they play") +
        (this.boardsOn() ? link("boards", "Leaderboards and privacy", val(this.boardsValue())) : "") +
        link("about", "About Katan", val(esc(`${newer ? tt("Version {x} is ready", { x: upd.version }) : tt("Version {x}", { x: APP_VERSION })} · ${tt("save your data")}`))))}
      ${feedback().settingsHtml(link("intro", esc(tt("How does Katan work?")), esc(tt("Cards, robber, winning"))))}`;
    this.mount("sound", this.soundPane);
    body.querySelectorAll(".st-lk-3d").forEach((i) => i.addEventListener("error", (e) => e.target.remove()));
  }

  /** Layer: placing, undo, the bots' thoughts, the explained set-up */
  renderPlay(body) {
    body.innerHTML = this.group("", "", `<div data-mount="play"></div>` + row("Explain the set-up", "For new games", swBtn("data-explain", explainOn(this.game), "shExT"), "shExT"));
    this.mount("play", this.playPane);
    this.game._renderConfirmSetting?.();
  }

  renderReview(body) {
    let auto = true; try { auto = localStorage.getItem("colonist_review_auto") !== "off"; } catch (_) {}
    body.innerHTML = this.group("shWinH", "Win chance",
      row("Live win chance", "A thin bar under the players, or a number on each player.", seg("data-live", "Live win chance", [["off", "Off"], ["bar", "Bar"], ["chips", "On players"]], liveWinMode()), "shLwT") +
      row("Keep refining", "The win chance gets more precise while you think. Off saves battery.", swBtn("data-refine", liveRefineOn(), "shLrT"), "shLrT")) +
    this.group("shRvH", "Review",
      row("Review automatically after a game", "Checks your moves in the background.", swBtn("data-rvauto", auto, "shRaT"), "shRaT") +
      row("Review depth", DEPTH_SUB[reviewDepth()] || DEPTH_SUB.std, seg("data-rvlevel", "Review depth", [["std", "Standard"], ["deep", "Deep"], ["super", "Super deep"]], reviewDepth()), "shRmT") +
      row("Start spots in review", "All: checks every free spot (about +30 s on a Deep review). Top picks: only the most likely ones.", seg("data-rvspots", "Start spots in review", [["all", "All"], ["fast", "Top picks"]], setupSpotsPref()), "shRsT") +
      row("Recap turning points", "How many moments the recap tells about.", seg("data-pts", "Recap turning points", [2, 3, 4].map((k) => [k, String(k)]), recapPoints()), "shRpT"));
  }

  renderMotion(body) {
    body.innerHTML = this.group("shMotionH", "Motion",
      row("Motion", "Reduced replaces travel and spin with short fades.", seg("data-motion", "Motion", [["full", "Full"], ["reduced", "Reduced"], ["system", "Follow system"]], motionPref()), "shMoT") +
      row("Avatar animations", "Blinking, reactions and the turn pulse on the portraits.", swBtn("data-avanim", avatarAnimOn(), "shAvT"), "shAvT")) + motionSettingsHtml({ row, seg, swBtn });
  }

  renderBots(body) {
    body.innerHTML = this.group("", "", link("profiles", "Leaderboard and profiles", "Who is strongest, and how you do against each bot")) + this.group("shBotH", "Bot personalities", `<div data-mount="bots"></div>`);
    this.mount("bots", this.botPane);
  }

  renderBoards(body) {
    body.innerHTML = (gamesBoard().settingsHtml() || "") + (this.game.dailyUi?.pz?.lb?.settingsHtml() || "");
  }

  renderAbout(body) {
    body.innerHTML = this.group("", "", `<div data-mount="version"></div>` +
        link("export", "Save my data", "Games, results and settings as a file") +
        `<a class="sh-set-row sh-set-link" href="./lab.html"><span class="sh-set-t"><b>AI Lab</b><small>For curious players</small></span>${CHEV}</a>` +
        `<details class="sh-dev"><summary><b>Developer</b><small>Let a bot play for you, screen details</small></summary><div data-mount="dev"></div></details>`) +
      `<p class="sh-set-note">Katan, a settle-and-trade island game against friendly bots. Keyboard: R roll dice · E end turn · 1–3 build · B buy card · T trade · V fit board · Esc cancel.</p>`;
    this.mount("version", versionRow());
    this.devPane.querySelector(".st-vpinfo")?.remove();
    const vp = document.createElement("details");
    vp.className = "st-vpinfo"; vp.setAttribute("data-i18n-skip", "");
    vp.innerHTML = `<summary>${esc(tt("Screen details"))}</summary><p class="sub st-screen">Screen: ${innerWidth}×${innerHeight} @${+(window.devicePixelRatio || 1).toFixed(2)}x${matchMedia("(display-mode: standalone)").matches ? " · installed app" : ""}</p><p class="sub st-viewport">${viewportDebug()}</p>`;
    this.devPane.appendChild(vp);
    this.mount("dev", this.devPane);
  }

  /** The controls of the page or layer that was just drawn. */
  bind(body) {
    const g = this.game, again = () => this.renderBody(true);
    const on = (sel, fn) => body.querySelectorAll(sel).forEach((b) => b.addEventListener("click", fn));
    const pick = (sel, attr, fn) => on(sel, (e) => { const b = e.currentTarget; b.parentElement.querySelectorAll("button").forEach((x) => { const o = x === b; x.classList.toggle("on", o); x.setAttribute("aria-checked", String(o)); }); fn(b.getAttribute(attr)); });
    const sw = (sel, fn) => on(sel, (e) => { const b = e.currentTarget, v = b.getAttribute("aria-checked") !== "true"; b.classList.toggle("on", v); b.setAttribute("aria-checked", String(v)); fn(v); });
    on("[data-pal]", (e) => { const v = e.currentTarget.dataset.pal; if (v === "auto") setPaletteAuto(paletteAutoMode() === "time" ? "time" : "system"); else setPalette(v === "night" ? "night" : "light"); g.requestBoardDraw?.(); again(); });
    pick("[data-ts]", "data-ts", (v) => { setTextSize(v); });
    body.querySelectorAll("[data-look]").forEach((b) => { if (THEMES[b.dataset.look]) b.addEventListener("pointerenter", () => prefetchFonts(THEMES[b.dataset.look])); });
    on("[data-look]", (e) => pickLook(e.currentTarget.dataset.look)); // (the cards follow the event: syncBoard)
    pick("[data-lang]", "data-lang", (v) => { setLang(v); });
    pick("[data-live]", "data-live", (v) => setLiveWin(v));
    sw("[data-refine]", setLiveRefine);
    sw("[data-life]", (v) => { setBoardLifePref(v); g.boardLife?.changed(); }); // w80 Living board
    sw("[data-season]", (v) => { setSeasonOn(v); g.requestBoardDraw?.(); g._b3d?.seasonChanged?.(); }); // w92 the seasonal look: off (or on) at once
    bindMotionSettings(body); // w71 (src/motion-settings.js); iOS: the tap asks for motion access
    sw("[data-rvauto]", (v) => { try { localStorage.setItem("colonist_review_auto", v ? "on" : "off"); } catch (_) {} });
    pick("[data-rvlevel]", "data-rvlevel", (v) => { writePref({ depth: v }); body.querySelector("#shRmT small").textContent = DEPTH_SUB[v]; g._raPick = null; try { g._dpRefresh?.(); g._raRedraw?.(); } catch (_) {} }); // w72 the card and Review again follow
    pick("[data-rvspots]", "data-rvspots", (v) => { try { localStorage.setItem(SETUP_SPOTS_KEY, v === "fast" ? "fast" : "all"); } catch (_) {} }); // w48 Start spots in review
    pick("[data-pts]", "data-pts", (v) => setRecapPoints(v));
    sw("[data-explain]", setExplain);
    pick("[data-motion]", "data-motion", (v) => { setMotionPref(v); g.boardLife?.changed(); g.requestBoardDraw(); });
    sw("[data-avanim]", (v) => { setAvatarAnim(v); g.render(); refreshAvatars(); });
    if (this.view === "boards") { g.dailyUi?.pz?.lb?.bindSettings(body, again); gamesBoard().bindSettings(body, again, g); }
    if (this.view === "main") feedback().bindSettings(body, g, this);
    on("[data-go]", (e) => {
      const k = e.currentTarget.dataset.go;
      if (LAYERS[k]) this.go(k);
      else if (k === "intro") { this.close(); g.onboarding?.showIntro(0, false); }
      else if (k === "profiles") g.botsOpen?.();
      else if (k === "character") g.openCharacterSheet?.({ onClose: again });
      else if (k === "export") this.exportData(e.currentTarget);
    });
  }

  /** Save my data: the settings and every finished game of this device as one JSON file. */
  async exportData(btn) {
    const g = this.game; btn.disabled = true;
    try {
      const out = { app: "katan", version: APP_VERSION, exported: new Date().toISOString(), settings: {}, games: [] };
      try { for (let i = 0; i < localStorage.length; i += 1) { const k = localStorage.key(i); if (/^colonist/.test(k) && !/^colonist\.(auto|live|hist)/.test(k)) out.settings[k] = localStorage.getItem(k); } } catch (_) { /* storage blocked */ }
      try { await g.hist.open(); for (const m of g.hist.metas.slice(0, 500)) { const r = await g.hist.get(m.id); if (r) out.games.push({ id: m.id, meta: m, ...r }); } } catch (_) { /* no history */ }
      const blob = new Blob([JSON.stringify(out)], { type: "application/json" }), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `katan-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast({ text: "File saved", icon: "check" });
    } catch (_) { toast({ text: "Couldn't save the file" }); }
    btn.disabled = false;
  }

  /** Layer: the extra colour modes */
  renderColours(body) {
    const g = this.game, on = this.sunny(), mode = paletteAutoMode(), pcur = mode ? "auto" : palettePref();
    const shown = effectivePalette(), NAME = { light: "Light", vivid: "Vivid", dusk: "Dusk", night: "Night" };
    const hm = (ms) => new Date(ms).toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit" });
    let autoLine = "";
    if (mode === "time") {
      const t = autoTimeInfo(), ne = t.edges?.find((e) => e[0] === t.next);
      autoLine = `Now ${NAME[shown]}${ne ? ` · ${NAME[ne[1] === "day" ? dayPalette() : ne[1]]} from ${hm(ne[0])}` : ""}`;
    } else if (mode === "system") autoLine = `Now ${NAME[shown]}`;
    body.innerHTML = `${this.group("", "", `<div class="sh-set-row sh-set-col${on ? "" : " st-row-off"}"><div class="sh-set-t"><b>Colours</b><small>${on ? "Light is soft · Vivid is bold · Dusk is golden hour · Night is calm and dark." : "Only for Sunny Island and Paper."}</small></div>
          <div class="sh-seg sh-seg5" role="radiogroup" aria-label="Colours"${on ? "" : ` aria-disabled="true"`}>${[["light", "Light"], ["vivid", "Vivid"], ["dusk", "Dusk"], ["night", "Night"], ["auto", "Auto"]].map(([v, l]) => `<button type="button" role="radio" data-palette="${v}" aria-checked="${pcur === v}" class="${pcur === v ? "on" : ""}"${on ? "" : " disabled"}>${l}</button>`).join("")}</div></div>
          ${mode && on ? `<div class="sh-set-row sh-set-col"><div class="sh-set-t"><b>Auto follows</b><small>${autoLine}</small></div>
          <div class="sh-seg" role="radiogroup" aria-label="Auto follows">${[["time", "Time of day"], ["system", "Phone dark mode"]].map(([v, l]) => `<button type="button" role="radio" data-pal-auto="${v}" class="${mode === v ? "on" : ""}" aria-checked="${mode === v}">${l}</button>`).join("")}</div></div>` : ""}`)}`;
    body.querySelectorAll("button[data-palette]").forEach((b) => b.addEventListener("click", () => { if (b.dataset.palette === "auto") setPaletteAuto(paletteAutoMode() || "time"); else setPalette(b.dataset.palette); g.requestBoardDraw(); this.renderBody(true); }));
    body.querySelectorAll("[data-pal-auto]").forEach((b) => b.addEventListener("click", () => { setPaletteAuto(b.dataset.palAuto); g.requestBoardDraw(); this.renderBody(true); }));
  }
}

const SWATCH_3D = `<svg viewBox="0 0 36 36"><rect width="36" height="36" fill="#2C93A6"/><path d="M4,17 L18,9 L32,17 V22 L18,30 L4,22Z" fill="#B98A4E"/><path d="M4,17 L18,9 L32,17 L18,25Z" fill="#8CBF5A"/><path d="M18,20 V13 L22,10.5 L26,13 V17.5Z" fill="#FFF6E2"/><path d="M16.8,13.4 L22,8 L27.2,13.4 L22,11.6Z" fill="#C8502A"/></svg>`;
const SWATCH_TABLE = `<svg viewBox="0 0 36 36"><rect width="36" height="36" fill="#7A4B27"/><path d="M0,11 H36 M0,25 H36" stroke="#5E381C" stroke-width="1.2"/><path d="M18,6 L28.4,12 V24 L18,30 L7.6,24 V12Z" fill="#C9A66E"/><path d="M18,5 L28.4,11 V23 L18,29 L7.6,23 V11Z" fill="#7FA24B"/><circle cx="18" cy="17" r="6" fill="#FBF6E8"/><circle cx="18" cy="17" r="2" fill="#B5301C"/></svg>`;
/** Round theme swatches (top bar on desktop). */
export function renderQuickToggle(container, game, after) {
  if (!container) return; const look = lookId(), all = [...THEME_ORDER.map((id) => [id, THEMES[id].name, THEMES[id].swatch()]), ["3d", "3D", SWATCH_3D], ["table", "Game table", SWATCH_TABLE]];
  container.innerHTML = all.map(([id, name, pic]) => `<button type="button" role="radio" data-q="${id}" aria-checked="${id === look}" class="${id === look ? "on" : ""}" title="${name}" aria-label="${name}">${pic}</button>`).join("");
  container.querySelectorAll("[data-q]").forEach((b) => {
    if (THEMES[b.dataset.q]) b.addEventListener("pointerenter", () => prefetchFonts(THEMES[b.dataset.q]));
    b.addEventListener("click", () => { pickLook(b.dataset.q); after?.(); });
  });
}
