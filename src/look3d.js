// w84 THE LOOK FOLLOWS THE BOARD: with Board on 3D the avatars and the large icons are pictures of small 3D models (assets/look3d/*.webp, made with
// exp/icons3d); with Board on Flat everything stays drawn, in every style. No markup changes and nothing moves: the pictures go INTO the symbols of
// the sprite (src/themes/manager.js), next to the drawing, and themes/avatar.css shows one of the two (--i2 / --i3) from <html data-look3d>. So a
// switch turns every place at once, without a reload. The setting counts, not what is on screen: while the 3D board steps aside for a pick the look
// stays 3D. If 3D gave up on this device (Settings shows Flat) the drawings are back. The pictures are fetched when 3D is chosen, never before, and
// kept as data URLs; until they are there, or offline without them, the drawings stay.
import { board3dOn } from "./board3d-view.js";
import { effectivePalette, charOf } from "./themes/manager.js";
import { brooch, SEAT_PERSONAS } from "./themes/portraits.js";

const DIR = "./assets/look3d/", SEATS = ["red", "blue", "orange", "green", "ivory", "purple"];
const PIECES = ["road", "settlement", "city", "ship"], RES = ["wood", "brick", "sheep", "wheat", "ore"], THINGS = ["devcard", "knight", "robber", "pirate", "dice", "trade", "build", "trophy", "crown"];
/** Sprite icon -> picture (the other icons are signs, not things, and stay drawn). */
const ICONS = { devcard: "devcard", knight: "knight", robber: "robber", pirate: "pirate", dice: "dice", trade: "trade", build: "build", moveShip: "ship", ...Object.fromEntries([...PIECES, ...RES].map((k) => [k, k])) };
/** Hand cards: the soft ground and the pictures on it: [picture, x, y, width] in the 250 x 350 card. */
const CARDS = { wood: ["#D5E6BF"], brick: ["#F6D2BA"], sheep: ["#E0EFBC"], wheat: ["#FCEBB4"], ore: ["#D3DDE9"], knight: ["#F0D5CF"],
  roadBuilding: ["#E9DEC6", ["road", 163, 116, 138], ["road", 87, 160, 138]], yearOfPlenty: ["#DDEBC8", ["wheat", 86, 122, 138], ["ore", 162, 162, 122]], monopoly: ["#E6DBF0", ["crown", 125, 142, 176]], victoryPoint: ["#FBE9B8", ["trophy", 125, 142, 180]] };
const night = () => effectivePalette() === "night" && ["A", "paper"].includes(document.documentElement.dataset.board || "A"), color = () => SEATS[charOf(0)] || "red";
const face = (i, n) => `b-${SEAT_PERSONAS[i]}${n ? "-night" : ""}`, name = (k) => (PIECES.includes(k) ? `${k}-${color()}` : k);
const DARK = new Set([1, 3]); // Blaauw and Groen: dark hair or a dark cap, so a lighter ground behind the face in the evening
const have = new Map(), busy = new Map(); // picture -> data URL; picture -> its running fetch
const wanted = () => [...SEAT_PERSONAS.map((_, i) => face(i, night())), ...PIECES.map(name), ...RES, ...THINGS];

function load(id) {
  if (have.has(id)) return Promise.resolve();
  if (!busy.has(id)) busy.set(id, (async () => {
    try {
      const r = await fetch(`${DIR}${id}.webp`); if (!r.ok) return;
      const b = await r.blob(), url = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(b); });
      const m = new Image(); m.src = url; await m.decode(); have.set(id, url);
    } catch (_) { /* offline: the drawing stays, the next try comes with the network */ } finally { busy.delete(id); }
  })());
  return busy.get(id);
}

const NS = "http://www.w3.org/2000/svg", BOX = 'x="-50" y="-50" width="100" height="100"';
/** The picture next to the drawing in one symbol (again and again: only the picture is renewed). */
function put(id, html, over = false) { // over: the drawing stays under it (a card keeps its own frame and name)
  const s = document.getElementById(id); if (!s || !html) return;
  let g = s.querySelector(":scope > .l3"); if (g?.dataset.k === html.length + html.slice(-60)) return;
  if (!g) { const old = over ? null : document.createElementNS(NS, "g"); if (old) { old.setAttribute("style", "display:var(--i2,inline)"); old.append(...s.childNodes); s.append(old); } g = document.createElementNS(NS, "g"); g.setAttribute("class", "l3"); g.setAttribute("style", "display:var(--i3,none)"); s.append(g); }
  g.innerHTML = html; g.dataset.k = html.length + html.slice(-60);
}
/** The drawing alone again (this seat's colour is still on its way). */
function drawn(id) { const g = document.querySelector(`#${id} > .l3`); if (!g) return; g.previousElementSibling.replaceWith(...g.previousElementSibling.childNodes); g.remove(); }
function paint() {
  const sprite = document.getElementById("themeSprite"); if (!sprite) return false;
  const n = night(), F = SEAT_PERSONAS.map((_, i) => have.get(face(i, n)) || have.get(face(i, !n))); if (F.some((u) => !u)) return false;
  let defs = sprite.querySelector(".l3-av"); if (!defs) { defs = document.createElementNS(NS, "defs"); defs.setAttribute("class", "l3-av"); sprite.append(defs); }
  const art = F.map((u, i) => `<circle r="50" style="fill:color-mix(in srgb, ${i === 4 ? "#B8A57E" : `var(--c${i})`} ${n ? 34 : 26}%, ${n ? (DARK.has(i) ? "#8FA3AC" : "#22323B") : "#FFF8EC"})"/><image href="${u}" ${BOX}/><g style="--pc:var(--c${i})">${brooch(SEAT_PERSONAS[i], "#000", true)}</g>`);
  defs.innerHTML = art.map((a, i) => `<symbol id="av3-${i}" viewBox="-50 -50 100 100">${a}</symbol>`).join("");
  art.forEach((_, i) => put(`av-${i}`, `<use href="#av3-${i}" ${BOX}/>`));
  for (const [k, p] of Object.entries(ICONS)) { const u = have.get(name(p)); if (u) put(`ic-${k}`, `<image href="${u}" x="-54" y="-54" width="108" height="108" style="transform:var(--l3s,none)"/>`); else drawn(`ic-${k}`); }
  const H = document.documentElement.dataset.board === "C" ? 236 : 256; // the picture part of a card: Silhouette has its name higher up
  for (const [k, [bg, ...pics]] of Object.entries(CARDS)) {
    const list = pics.length ? pics : [[k, 125, 142, 196]], im = list.map(([p, x, y, w]) => [have.get(name(p)), x, y, w]); if (im.some(([u]) => !u)) continue;
    const g = `<rect x="14" y="14" width="222" height="${H}" rx="11" fill="${bg}"/><rect x="14" y="14" width="222" height="${H}" rx="11" fill="#0E2430" style="opacity:var(--l3n,0)"/><g style="transform:var(--l3c,none)"><ellipse cx="125" cy="222" rx="82" ry="17" fill="#3A2E20" opacity=".13"/>${im.map(([u, x, y, w]) => `<image href="${u}" x="${x - w / 2}" y="${y - w / 2}" width="${w}" height="${w}"/>`).join("")}</g>`; // --l3n: a darker panel in the evening; --l3c: smaller and higher where a count covers the lower half (your hand)
    put(`card-${k}`, g, true); put(`cardm-${k}`, g, true);
  }
  return true;
}

let again = 0, tries = 0; // the quiet next try for a picture that did not come
/** Bring the look in step with the setting. */
export function syncLook3d() {
  const root = document.documentElement;
  if (!board3dOn()) { delete root.dataset.look3d; return; }
  if (paint()) root.dataset.look3d = "on"; // what is there already, at once
  const left = () => wanted().filter((id) => !have.has(id)), miss = left(); clearTimeout(again); if (!miss.length) { tries = 0; return; }
  Promise.all(miss.map(load)).then(() => {
    if (!board3dOn()) return; if (paint()) root.dataset.look3d = "on";
    if (!left().length) tries = 0; else if (navigator.onLine !== false && tries < 6) { clearTimeout(again); again = setTimeout(syncLook3d, 15000 * 2 ** tries); tries += 1; } // one picture that did not come would keep the whole look drawn: ask again quietly, after 15 s, 30 s, 1 min ... 8 min
  });
}
if (typeof document !== "undefined") {
  ["colonist:sprite", "colonist:look", "colonist:palette", "colonist:board3d", "colonist:board3d-pick"].forEach((e) => document.addEventListener(e, syncLook3d));
  window.addEventListener("online", () => { tries = 0; syncLook3d(); });
}
