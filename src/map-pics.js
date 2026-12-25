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
/** w110 The styles, one list for the start screen and Settings: [id, name, picture]. A picture of the 3D board lies over a drawing, which shows until it is there, or without internet. */
export const styles = () => {
  const drawn = (id) => `<img${id === "A" || id === "paper" ? "" : ' class="mt-day"'} alt="" draggable="false" src="${styleThumbSrc(id)}">`, photo = (f) => `${drawn("A")}<img class="st-lk-3d" alt="" draggable="false" src="./assets/${f}${dark() ? "-night" : ""}.webp">`; // (mt-day: a style with one daylight board, dimmed on a dark screen)
  return [["3d", "3D world", photo(`start3d/island${worldShown() ? "-world" : ""}`)], ["table", "Game table", photo("table3d/card")], ...THEME_ORDER.map((id) => [id, THEMES[id].name, drawn(id)])];
};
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
  document.addEventListener("error", (e) => { if (e.target?.classList?.contains("st-lk-3d")) e.target.remove(); /* the style cards, here and in Settings: the drawing under it stays */ if (pic(e)) { e.target.closest(".hm-map-pic").dataset.key = ""; e.target.remove(); } }, true);
  window.addEventListener("online", repaintMapPics); // the ones that failed try again
  new MutationObserver(repaintMapPics).observe(document.documentElement, { attributes: true, attributeFilter: ["data-board", "data-theme", "data-palette"] }); // runs after the whole switch, so the style has its new colours
  for (const ev of ["colonist:board3d", "colonist:board3d-pick"]) document.addEventListener(ev, repaintMapPics); // 3D stopped or came back; Flat / 3D picked here or in Settings
}
