// w83 the picture on a map card (start screen and New game sheet): the drawing in the chosen board style (src/map-thumbs.js) and, when Board is on 3D, a still
// picture of the 3D board over it (assets/start3d/, about 13 to 20 KB each, fetched only then; the service worker keeps what was fetched). Until that picture is
// there, or without internet, the drawing shows: a card is never empty. The cards on screen follow at once when the style, the night mode or Board changes.
import { mapThumbSrc, mapThumbReady, thumbKey, styleThumbSrc } from "./map-thumbs.js";
import { effectivePalette, THEMES, THEME_ORDER } from "./themes/manager.js";
import * as B3D from "./board3d-view.js"; // (a namespace: a stale cached older file must not stop the app during an update)
const { board3dOn, worldShown } = B3D, table = () => !!B3D.board3dTable?.(); // w90 the game table; the maps it has: TABLE_MAPS
const WORLD = ["island", "seafarers", "randsea", "fog", "double", "lake", "isthmus", "shape"]; // the maps with a picture of the realistic world (assets/start3d/<id>-world.webp)
const dark = () => effectivePalette() === "night", src = (id) => `./assets/${table() && (B3D.TABLE_MAPS || ["island"]).includes(id) ? `table3d/${id === "island" ? "card" : id}` : `start3d/${WORLD.includes(id) && worldShown(seats, id) ? `${id}-world` : id}`}${dark() ? "-night" : ""}.webp`;
let seats = 4;
/** How many players are chosen: a card shows the look that opens with that many (worldShown in src/board3d-view.js). */
export const mapSeats = (n) => { seats = n; };
const loaded = new Set(); // pictures this page has shown: a card written again shows them straight away
const key = () => (board3dOn() ? `${table() ? "table" : "3d"}:${dark() ? 1 : 0}${worldShown(seats) ? "w" : ""}:` : "") + thumbKey();
const flat = (id) => `<img class="hm-map-2d${thumbKey().endsWith(":day") ? " mt-day" : ""}" alt="" draggable="false" decoding="sync" src="${mapThumbSrc(id)}">`; // mt-day: a style with one daylight board (dimmed on a dark screen, themes/shell.css)
const inner = (id) => { if (!board3dOn()) return flat(id); const s = src(id), has = loaded.has(s); return `${flat(id)}<img class="hm-map-3d${has ? " in" : ""}" alt="" draggable="false" decoding="${has ? "sync" : "async"}"${has ? "" : ' loading="lazy"'} src="${s}">`; };
/** w110, w114 The styles, one list for the start screen and Settings: [id, name, picture, group]. The pictures show the SAME small piece of board in every style, close up, taken from
 *  the real boards (assets/styles/), so that what differs is the style. A drawing of that piece lies under each picture: it shows until the picture is there, or without internet. */
const MODES = { "3d": ["light", "night"], table: ["light", "night"], A: ["light", "vivid", "dusk", "night"], paper: ["light", "vivid", "dusk", "night"] };
export const styles = () => {
  const pal = effectivePalette(), pic = (id) => { const m = MODES[id], day = m ? "" : ' class="mt-day"', f = `${id}${m && m.includes(pal) && pal !== "light" ? `-${pal}` : ""}`; return `<img${day} alt="" draggable="false" src="${styleThumbSrc(THEMES[id] ? id : "A")}"><img class="sty-ph${m ? "" : " mt-day"}" alt="" draggable="false" decoding="async" src="./assets/styles/${f}.webp">`; }; // (mt-day: a style with one daylight board, dimmed on a dark screen)
  return [["3d", "3D world", pic("3d"), "3D"], ["table", "Game table", pic("table"), "3D"], ...THEME_ORDER.map((id) => [id, THEMES[id].name, pic(id), "Drawn"])];
};
const styleNow = () => B3D.lookId?.() || "A", CHECK = '<i class="sty-ok"></i>';
const styleLine = (board) => { const id = styleNow(), [, name, pic] = styles().find((s) => s[0] === id) || styles()[2], note = B3D.styleNote?.(id, board) || ""; return `<span class="sty-pic" aria-hidden="true">${pic}</span><span class="sty-t"><b>${name}</b>${note ? `<small>${note}</small>` : ""}</span><span class="sty-go">Change</span>`; };
const lineKey = (board) => [styleNow(), effectivePalette(), B3D.styleNote?.(styleNow(), board) || ""].join();
/** w114 The chosen style as one line: its picture, its name, "Change". A tap opens the sheet with all of them. `board`: the map that is chosen, for the line that says what shows there instead. `label`: the id of the word "Style" beside it, read out before the name. */
export const styleLineHtml = (board = "island", label = "") => `<button type="button" class="sty-line"${label ? ` id="${label}B" aria-labelledby="${label} ${label}B"` : ""} data-style-open data-board="${board}" data-style="${styleNow()}" data-key="${lineKey(board)}" aria-haspopup="dialog">${styleLine(board)}</button>`;
/** The lines and the open sheet follow the style, the light and the map; what is right already stays as it is. */
export function repaintStyles(board) {
  document.querySelectorAll("[data-style-open]").forEach((b) => { if (board && b.closest(".sh-home")) b.dataset.board = board; const k = lineKey(b.dataset.board); if (b.dataset.key !== k) { b.dataset.key = k; b.dataset.style = styleNow(); b.innerHTML = styleLine(b.dataset.board); } });
  document.querySelectorAll(".sty-card").forEach((c) => { const on = c.dataset.look === styleNow(); c.classList.toggle("on", on); c.setAttribute("aria-checked", String(on)); });
}
/** All styles, large, in two groups. One tap chooses and closes. */
export function openStyles(from) {
  document.querySelector(".sty-sheet")?.remove(); const all = styles(), now = styleNow(), el = document.createElement("div");
  const card = ([id, name, pic]) => `<button type="button" role="radio" class="sty-card${id === now ? " on" : ""}" data-look="${id}" aria-checked="${id === now}"><span class="sty-pic" aria-hidden="true">${pic}${CHECK}</span><b>${name}</b></button>`;
  const group = (g, n) => `<section><h3 id="styG${n}">${g}</h3><div class="sty-cards" role="radiogroup" aria-labelledby="styG${n}">${all.filter((s) => s[3] === g).map(card).join("")}</div></section>`;
  el.className = "sh-sheet-wrap tm-modal sty-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "styT");
  el.innerHTML = `<div class="sh-sheet" role="document"><div class="sh-grab" aria-hidden="true"></div><header class="sh-sheet-head"><h2 id="styT" tabindex="-1">Style</h2><button type="button" class="sh-x" data-x aria-label="Close"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header><div class="sh-sheet-body">${group("3D", 1)}${group("Drawn", 2)}</div></div>`;
  const close = () => { el.remove(); const b = from?.isConnected ? from : document.querySelector("[data-style-open]"); b?.focus({ preventScroll: true }); };
  el.addEventListener("click", (e) => { const c = e.target.closest("[data-look]"); if (c) { close(); B3D.pickLook?.(c.dataset.look); /* (also the one that is chosen: after 3D stopped that tries again) */ } else if (e.target === el || e.target.closest("[data-x]")) close(); });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; } const l = [...el.querySelectorAll("button")], i = l.indexOf(document.activeElement);
    if (e.key === "Tab") { e.preventDefault(); l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length].focus(); } const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], c = [...el.querySelectorAll(".sty-card")], k = c.indexOf(document.activeElement); if (d && k >= 0) { e.preventDefault(); c[(k + d + c.length) % c.length].focus(); }
  });
  document.body.appendChild(el); const on = el.querySelector(".sty-card.on"); (on || el.querySelector("h2")).focus({ preventScroll: true }); on?.scrollIntoView({ block: "nearest" });
}
let later = 0;
/** The picture box of map `id`; `over` = what lies on the picture (the check, "New"). `wait`: a card outside the first view gets its picture just after the first paint. */
export const mapPicHtml = (id, over = "", wait = false) => {
  const w = wait && !mapThumbReady(id); if (w && !later) later = requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { later = 0; repaintMapPics(); }, 30)));
  return `<span class="hm-map-th" data-map="${id}"><span class="hm-map-pic" data-key="${w ? "" : key()}">${w ? "" : inner(id)}</span>${over}</span>`;
};
/** Every map card on screen that was drawn for another style, light or Board gets its new picture; the card itself, its focus and the scroll stay. */
export function repaintMapPics() { const k = key(); document.querySelectorAll(".hm-map-th[data-map]").forEach((th) => { const p = th.firstElementChild; if (p.dataset.key !== k) { p.dataset.key = k; p.innerHTML = inner(th.dataset.map); } }); }
if (typeof document !== "undefined" && typeof MutationObserver === "function") {
  const pic = (e) => e.target?.classList?.contains("hm-map-3d");
  document.addEventListener("load", (e) => { if (pic(e)) { loaded.add(e.target.getAttribute("src")); e.target.classList.add("in"); } }, true); // (load and error do not bubble)
  document.addEventListener("error", (e) => { if (e.target?.classList?.contains("sty-ph")) e.target.remove(); /* a style picture: the drawing under it stays */ if (pic(e)) { e.target.closest(".hm-map-pic").dataset.key = ""; e.target.remove(); } }, true);
  window.addEventListener("online", repaintMapPics); // the ones that failed try again
  document.addEventListener("click", (e) => { const b = e.target.closest?.("[data-style-open]"); if (b) openStyles(b); });
  new MutationObserver(() => { repaintMapPics(); repaintStyles(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-board", "data-theme", "data-palette"] }); // runs after the whole switch, so the style has its new colours
  for (const ev of ["colonist:board3d", "colonist:board3d-pick"]) document.addEventListener(ev, () => { repaintMapPics(); repaintStyles(); }); // 3D stopped or came back; Flat / 3D picked here or in Settings
}
