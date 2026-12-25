// Theme registry + persistence + lazy fonts + motion preference + DOM sprite.
// A theme = CSS tokens on [data-theme="<id>"] (themes/*.css) + one art module (src/themes/<name>/art.js).
// Themes: A Sunny Island, B Wooden Board Game, C Silhouette, Classic, Paper.
import { timePhase, estimatePlace } from "./daylight.js";
import sunny from "./sunny/art.js";
import wood from "./wood/art.js";
import silhouette from "./silhouette/art.js";
import classic from "./classic/art.js";
import paper from "./paper/art.js";
import { RESOURCE_KEYS, DEV_KEYS } from "./art-util.js";
import { addExtraSeats, applyExtraSeatTokens, applySeatTokens, cleanLook, currentLook, setSeatLook, permuteSeats } from "./seats.js";
import { SEAT_PERSONAS } from "./portraits.js";
import { seaIcons } from "../seafarers/art.js"; // ⚓ Seafarers icons (themes may draw their own)
import { CI_SPRITE, ciSymbol } from "../ui-icons.js";
import * as UI_ICON_SET from "../ui-icons.js"; // namespace: a stale cached ui-icons.js without setCiSkin must not stop the app // v2.0.32 the one flat icon set for the chip concepts

export const THEMES = { A: sunny, B: wood, C: silhouette, classic, paper };
Object.values(THEMES).forEach(addExtraSeats); // seats 5–6 (5–6 player games)
applyExtraSeatTokens();
export const THEME_ORDER = ["A", "B", "C", "classic", "paper"];
export const DEFAULT_THEME = "A";
const THEME_KEY = "colonist.theme";
const MOTION_KEY = "colonist.motion";

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } },
};

export function storedThemeId() {
  const id = store.get(THEME_KEY);
  return THEMES[id] ? id : DEFAULT_THEME;
}
export function saveThemeId(id) { store.set(THEME_KEY, id); }

// ── motion ───────────────────────────────────────────────────────────────
// "full" | "reduced" | "system" (follow prefers-reduced-motion)
export function motionPref() {
  const v = store.get(MOTION_KEY);
  return v === "full" || v === "reduced" ? v : "system";
}
const mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
export function motionReduced() {
  const p = motionPref();
  return p === "reduced" || (p === "system" && !!mq?.matches);
}
// v1.91 avatar animations (blink, breathing, reactions): Settings > Avatar animations, default on
const AVANIM_KEY = "colonist.avatarAnim";
export const avatarAnimOn = () => store.get(AVANIM_KEY) !== "off";
export function applyAvatarAttr() { if (typeof document !== "undefined") document.documentElement.dataset.avanim = avatarAnimOn() ? "on" : "off"; }
export function setAvatarAnim(on) { store.set(AVANIM_KEY, on ? "on" : "off"); applyAvatarAttr(); }
export function setMotionPref(v) {
  store.set(MOTION_KEY, v);
  applyMotionAttr();
}
// Sunny Island colour palette: "light" (default) | "vivid" | "night" (v0.85). Contract: scratchpad/palette-contract.md
// colonist.palette = the palette you picked; colonist.paletteAuto = "on" follows the system: Night while the OS is in
// dark mode, otherwise your day palette (colonist.dayPalette, the last Light / Vivid you picked). The head script in
// index.html / lab.html runs the same rule before first paint, so there is no light flash.
const PALETTE_KEY = "colonist.palette", AUTO_KEY = "colonist.paletteAuto", DAY_KEY = "colonist.dayPalette", PHASE_KEY = "colonist.autoPalette";
// v1.04 proposal (dusk-104): + "dusk", and colonist.paletteAuto = "time" — Auto · time of day: your day palette by day,
// Dusk around sunset / sunrise, Night after dark (src/themes/daylight.js; place estimated from the time zone, no
// location permission). "on" (Follow system) stays as Auto's second source.
const PALETTES = ["light", "vivid", "dusk", "night"];
const darkMq = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
export function palettePref() { const v = store.get(PALETTE_KEY); return PALETTES.includes(v) ? v : "light"; }
/** false | "system" | "time" */
// v1.99: anyone who never chose a palette (neither key stored) follows the phone: Auto (system) is the default; any explicit pick keeps working as before
export function paletteChosen() { return store.get(AUTO_KEY) != null || store.get(PALETTE_KEY) != null; }
export function paletteAutoMode() { const v = store.get(AUTO_KEY); if (v == null && store.get(PALETTE_KEY) == null) return "system"; return v === "on" ? "system" : v === "time" ? "time" : false; }
export function paletteAuto() { return !!paletteAutoMode(); }
export function dayPalette() { const v = store.get(DAY_KEY); return v === "vivid" ? "vivid" : palettePref() === "vivid" ? "vivid" : "light"; }
export function systemDark() { return !!darkMq?.matches; }
/** Test / mockup hook: ?clock=19:05 (or window.__colonistClock = Date) pins the time Auto reads. */
function clockNow() {
  if (typeof window !== "undefined" && window.__colonistClock) return new Date(window.__colonistClock);
  const m = typeof location !== "undefined" && /[?&]clock=(\d{1,2}):(\d{2})/.exec(location.search);
  if (m) { const d = new Date(); d.setHours(+m[1], +m[2], 0, 0); return d; }
  return new Date();
}
export function autoTimeInfo(now = clockNow()) { return timePhase(now, estimatePlace(now)); }
/** The palette on screen: your pick, or Auto (time of day / follow system). */
export function effectivePalette() {
  const mode = paletteAutoMode();
  if (mode === "time") { const ph = autoTimeInfo().phase; return ph === "day" ? dayPalette() : ph; }
  if (mode === "system") return systemDark() ? "night" : dayPalette();
  return palettePref();
}
/** v1.93.2: the next 14 days of phase edges [[ms, "day|dusk|night"], ..., [end, last]] for the index.html head script, so a
 *  launch hours (or days) after the last one still paints the right palette on the first frame (a stale "last palette" flipped
 *  light -> dark). v1.95: sampled from timePhase() itself (15 min steps, edges refined to 1 s) instead of chaining its `next`,
 *  so it matches effectivePalette() at every instant (the chain drifted over midnight, in white nights and on DST days). */
const SCHED_DAYS = 14;
function storeSched() {
  try {
    const t0 = clockNow().getTime(), place = estimatePlace(new Date(t0)), key = place.tz + "|" + place.how;
    try { const cur = JSON.parse(store.get("colonist.autoSched")); // still good: same place, starts before now, > 12 days left
      if (cur && store.get("colonist.autoSchedKey") === key && cur[0][0] <= t0 && cur[cur.length - 1][0] - t0 > 12 * 864e5) return; } catch (_) { /* rebuild */ }
    const at = (ms) => timePhase(new Date(ms), place).phase;
    const out = []; let prev = at(t0); out.push([t0, prev]);
    for (let t = t0 + 900000; t <= t0 + SCHED_DAYS * 864e5; t += 900000) {
      const p = at(t); if (p === prev) continue;
      let lo = t - 900000, hi = t;
      while (hi - lo > 1000) { const mid = Math.floor((lo + hi) / 2); if (at(mid) === prev) lo = mid; else hi = mid; }
      out.push([hi, p]); prev = p;
    }
    out.push([t0 + SCHED_DAYS * 864e5, prev]);
    store.set("colonist.autoSched", JSON.stringify(out)); store.set("colonist.autoSchedKey", key);
  } catch (_) { /* optional */ }
}
function applyPaletteAttr({ soft = false } = {}) {
  const p = effectivePalette();
  if (paletteAutoMode() === "time") { store.set(PHASE_KEY, p); storeSched(); } // the index.html head script paints this before first frame
  if (document.documentElement.dataset.palette === p) return;
  const root = document.documentElement;
  if (soft) { // a slow cross-fade instead of a jump (CSS: html.pal-fade; game.js fades a snapshot of the board)
    root.classList.add("pal-fade");
    window.clearTimeout(applyPaletteAttr._t);
    applyPaletteAttr._t = window.setTimeout(() => root.classList.remove("pal-fade"), 2400);
  }
  root.dataset.palette = p;
  const tc = document.querySelector('meta[name="theme-color"]');
  if (tc) tc.content = root.dataset.theme === "A" && p === "night" ? "#0E1B22" : root.dataset.theme === "A" && p === "dusk" ? "#1D1828" : "#2d6888";
  window.__tcFinal = tc.content;
  document.dispatchEvent(new CustomEvent("colonist:palette", { detail: { palette: p, soft } }));
}
/** Pick a palette: an explicit pick switches Auto off. */
export function setPalette(v) {
  const p = PALETTES.includes(v) ? v : "light";
  if (p === "light" || p === "vivid") store.set(DAY_KEY, p);
  store.set(AUTO_KEY, "off");
  store.set(PALETTE_KEY, p);
  applyPaletteAttr();
}
/** mode: false | true (= "system", the v0.85 switch) | "system" | "time" */
export function setPaletteAuto(mode) {
  const m = mode === true ? "system" : mode;
  store.set(AUTO_KEY, m === "system" ? "on" : m === "time" ? "time" : "off");
  applyPaletteAttr();
}
darkMq?.addEventListener?.("change", () => { if (paletteAutoMode() === "system") applyPaletteAttr({ soft: true }); });
/** Auto · time of day: called every minute and by the game at calm moments (a new turn, a Rush roll, the home
 *  screen). The game may hold the switch while you are mid-action (window.__colonistPaletteGate returns false);
 *  the next tick or turn picks it up. The switch itself is a ~1.2 s cross-fade. */
export function paletteTick() {
  if (paletteAutoMode() !== "time") return;
  const gate = typeof window !== "undefined" && window.__colonistPaletteGate;
  if (gate && !gate()) return;
  applyPaletteAttr({ soft: true });
}
if (typeof window !== "undefined") window.setInterval(paletteTick, 60000);
if (typeof document !== "undefined" && paletteAutoMode() === "time") applyPaletteAttr(); // correct a stale first paint
export function applyMotionAttr() {
  applyAvatarAttr();
  document.documentElement.dataset.motion = motionReduced() ? "reduced" : "full";
}
mq?.addEventListener?.("change", applyMotionAttr);

// ── fonts (Google Fonts, per theme, loaded lazily) ───────────────────────
export function prefetchFonts(theme) {
  if (!theme?.fonts?.url || document.querySelector(`link[data-font="${theme.id}"]`)) return;
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = theme.fonts.url;
  l.dataset.font = theme.id;
  document.head.append(l);
}
/** Resolves once the theme's fonts are usable (or after a short timeout — system fallbacks apply). */
export async function loadFonts(theme) {
  if (!theme?.fonts) return;
  prefetchFonts(theme);
  const wait = Promise.all(theme.fonts.families.map((fam) => document.fonts.load(`400 24px "${fam}"`).catch(() => null)));
  await Promise.race([wait, new Promise((r) => setTimeout(r, 2500))]);
}

// ── DOM sprite: icons, cards, avatars, dice as <symbol>s ─────────────────
// Seat → portrait (src/themes/portraits.js): Rosa Roodhart (you), Blaauw, Van Geelen, Groenewoud, De Wit, Pimpel
export const SEAT_PRESETS = SEAT_PERSONAS;
export const BOT_PROFILE = {
  rosa: { name: "You", botName: "Roodhart", full: "Rosa Roodhart", tag: "Your colony" },
  blaauw: { name: "Blaauw", full: "Mevrouw Blaauw van Draet", tag: "The Trader" },
  geelen: { name: "Geelen", full: "Kolonel Van Geelen", tag: "The Builder" },
  groenewoud: { name: "Groen", full: "Dominee Groenewoud", tag: "The Shark" },
  dewit: { name: "De Wit", full: "Mevrouw De Wit", tag: "Seat 5" },
  pimpel: { name: "Pimpel", full: "Professor Pimpel", tag: "Seat 6" },
};
let LIVE_T = null; const LIVE = [];
// v1.99.3 characters: a seat shows the character LOOK[seat] (a permutation of the six; src/themes/seats.js). The sprite holds one
// portrait per CHARACTER (#av-N, N = character), so a look never rebuilds it; avatarSvg(seat) maps seat -> character.
export { cleanLook };
export const getLook = currentLook;
export const charOf = (seat) => currentLook()[seat] ?? seat;
export const personaOf = (seat) => SEAT_PERSONAS[charOf(seat)];
/** Make the table show these characters: re-point every theme's seat colours, the colour tokens and the ivory marker. Returns true when it changed. */
export function setLook(v) {
  const next = cleanLook(v), cur = currentLook();
  if (next.every((c, i) => c === cur[i])) return false;
  setSeatLook(next);
  Object.values(THEMES).forEach((T) => permuteSeats(T, next));
  if (LIVE_T) applySeatTokens(LIVE_T);
  if (typeof document !== "undefined") { const iv = next.indexOf(4); if (iv === 4) delete document.documentElement.dataset.ivory; else document.documentElement.dataset.ivory = String(iv); document.dispatchEvent(new CustomEvent("colonist:look")); }
  return true;
}
/** The rigged portrait of a character for the current theme (cached), for the inline (animated) avatars. */
const liveArt = (ch) => (LIVE[ch] ??= (() => { try { return LIVE_T?.avatar?.(SEAT_PRESETS[ch], true) || ""; } catch (_) { return ""; } })());
export function buildSprite(T) {
  LIVE_T = T; LIVE.length = 0;
  UI_ICON_SET.setCiSkin?.(T.ci);
  UI_ICON_SET.setOiSkin?.(T.oi);
  let s = `<svg id="themeSprite" class="sprites" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>${T.uiDefs ? T.uiDefs() : ""}`;
  // the Menu glyph: three lines unless the theme draws its own; the default ⚓ ship icon in neutral ink (a build icon is UI, not a seat colour)
  const icons = { menu: `<path d="M-30 -22H30M-30 0H30M-30 22H30" stroke="currentColor" stroke-width="9" stroke-linecap="round" fill="none"/>`, ...seaIcons(T.youPc || { base: "#22313A", dark: "#16222A", light: "#4A5A64", line: "#0E161B" }, T.palette?.ink), ...T.icons };
  // v2.0.32 the concepts the player chips show (cards, development cards, knights, road, points, dice, bank, trade) use the one flat duotone
  // set (src/ui-icons.js) in every theme, so the trade sheet, the dock, the log and the dialogs speak the same icon language as the chips
  for (const [k, g] of Object.entries(CI_SPRITE)) icons[k] = ciSymbol(g);
  for (const [k, v] of Object.entries(icons)) s += `<symbol id="ic-${k}" viewBox="-50 -50 100 100" overflow="visible">${v}</symbol>`;
  for (const k of [...RESOURCE_KEYS, ...DEV_KEYS]) s += `<symbol id="card-${k}" viewBox="0 0 250 350">${T.card(k)}</symbol><symbol id="cardm-${k}" viewBox="0 0 250 350">${T.card(k, true)}</symbol>`;
  s += `<symbol id="card-back" viewBox="0 0 250 350">${T.cardBack()}</symbol>`;
  SEAT_PRESETS.forEach((p, i) => { s += `<symbol id="av-${i}" viewBox="-50 -50 100 100">${T.avatar(p)}</symbol>`; });
  for (let n = 1; n <= 6; n += 1) s += `<symbol id="die-${n}" viewBox="-50 -50 100 100" overflow="visible">${T.die(n)}</symbol>`;
  return s + "</defs></svg>";
}
export function installSprite(T) {
  applySeatTokens(T); // v0.78: UI seat colours = this theme's pieces (also re-run on a palette change)
  document.getElementById("themeSprite")?.remove();
  document.body.insertAdjacentHTML("afterbegin", buildSprite(T));
  document.dispatchEvent(new CustomEvent("colonist:sprite")); // w84 src/look3d.js puts the 3D pictures in again (Board on 3D)
}

// ── tiny markup helpers shared by the DOM UI ─────────────────────────────
export const icon = (n, cls = "") => `<svg class="ic ${cls}" viewBox="-50 -50 100 100" aria-hidden="true"><use href="#ic-${n}" x="-50" y="-50" width="100" height="100"/></svg>`;
/** v0.75 player chip stat for knights played / road length, only once it means something (knights > 0, a road
 *  of 3+) or for the holder of the award (Largest army / Longest road): then the number sits on a gold pill with
 *  "+2" — gold is never a seat colour. Returns "" when there is nothing to show (keeps the chips calm). */
export function awardStat(stat, n, held, title, ic, mk = icon) {
  if (!held && n < (stat === "road" ? 3 : 1)) return "";
  return `<span data-stat="${stat}"${held ? ' class="award"' : ""} title="${title}">${mk(ic)}${n}${held ? '<b class="aw-plus">+2</b>' : ""}</span>`;
}
export const avatarSvg = (seat, cls = "") => `<span class="avatar pc-${seat} ${cls}" data-ch="${charOf(seat)}"><svg viewBox="-50 -50 100 100" aria-hidden="true"><use href="#av-${charOf(seat)}" x="-50" y="-50" width="100" height="100"/></svg></span>`;
/** A portrait of a CHARACTER in its own colour, whatever seat (or none) it sits in: the character sheet, the picker, past games saved with another look. */
export const chStyle = (c) => `--pc:var(--c${c});--pc-text:var(--c${c}-text);--pc-ink:var(--c${c}-ink);--pc-light:var(--c${c}-light);--pc-dark:var(--c${c}-dark);--pc-line:var(--c${c}-line)`;
/** w84 the 3D portrait in an animated (inline) avatar: an empty reference until src/look3d.js has the pictures; themes/avatar.css shows one or the other. */
export const av3 = (c) => `<use class="av3" href="#av3-${c}" x="-50" y="-50" width="100" height="100"/>`;
export const avatarChar = (c, cls = "", live = false) => {
  const art = live && avatarAnimOn() ? liveArt(c) : "";
  return `<span class="avatar ch-${c}${art ? " av-live" : ""} ${cls}" data-ch="${c}" style="${chStyle(c)}"><svg viewBox="-50 -50 100 100" aria-hidden="true">${art ? av3(c) + art : `<use href="#av-${c}" x="-50" y="-50" width="100" height="100"/>`}</svg></span>`;
};
/** An avatar that can animate: the portrait drawn inline with its rig groups (themes without a rig, or Settings off: the plain sprite avatar). */
export function avatarLive(seat, cls = "") {
  const art = avatarAnimOn() ? liveArt(charOf(seat)) : "";
  if (!art) return avatarSvg(seat, cls);
  return `<span class="avatar pc-${seat} av-live ${cls}" data-ch="${charOf(seat)}"><svg viewBox="-50 -50 100 100" aria-hidden="true">${av3(charOf(seat))}${art}</svg></span>`;
}
export const dieSvg = (n, cls = "") => `<svg class="die ${cls}" viewBox="-50 -50 100 100" aria-hidden="true"><use href="#die-${n}" x="-50" y="-50" width="100" height="100"/></svg>`;
export const cardSvg = (k, big = false) => `<svg viewBox="0 0 250 350" aria-hidden="true"><use href="#${big ? "card" : "cardm"}-${k}"/></svg>`;
export const cardBackSvg = () => `<svg viewBox="0 0 250 350" aria-hidden="true"><use href="#card-back"/></svg>`;
