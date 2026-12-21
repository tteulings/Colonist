// v1.99.3 The lake tile of the Lake map, for every SVG theme: a hex of water (radius 100, like a terrain tile) with a darker rim and a few ripples.
// Drawn by src/themes/board-renderer.js where a hex has `lake` (the engine treats it as the desert: no number, pays nobody, the robber starts there).
import { hexPath } from "./themes/art-util.js";

const isNight = () => typeof document !== "undefined" && ["night", "dusk"].includes(document.documentElement.dataset.palette);

/** sand (w81 Fog): a sandy shore for a rim, so a lake found in the fog reads as water inside the land, not as a picked tile. */
export function lakeTile(sand = false, night = isNight()) {
  const c = night ? { a: "#2A7B86", b: "#17505E", rim: "#0E3440", wave: "rgba(190,230,236,.45)", glow: "rgba(150,210,220,.16)" }
    : { a: "#5CC0CF", b: "#2F93A8", rim: "#1F7488", wave: "rgba(255,255,255,.6)", glow: "rgba(255,255,255,.22)" };
  const ripple = (x, y, w) => `<path d="M${x - w},${y} q${w / 2},-${w / 3} ${w},0 t${w},0" fill="none" stroke="${c.wave}" stroke-width="5" stroke-linecap="round"/>`;
  return `<defs><linearGradient id="lk-g" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset="1" stop-color="${c.b}"/></linearGradient><clipPath id="lk-c"><path d="${hexPath(0, 0, 100)}"/></clipPath></defs>
    <g clip-path="url(#lk-c)"><path d="${hexPath(0, 0, 100)}" fill="url(#lk-g)"/>
    <path d="M-100,-52 Q-40,-76 20,-58 Q64,-70 100,-50 V-100 H-100Z" fill="${c.glow}"/>
    ${ripple(-52, -18, 22)}${ripple(10, 34, 26)}${ripple(30, -52, 16)}${ripple(-64, 52, 14)}
    <path d="${hexPath(0, 0, sand ? 94 : 96)}" fill="none" stroke="${sand ? (night ? "#B9A77E" : "#E6D3A3") : c.rim}" stroke-width="${sand ? 13 : 9}" opacity="${sand ? 0.95 : 0.75}"/></g>`;
}

/** w81 Fog: the tile of a hex under the fog (radius 100, like a terrain tile): a pale, slightly blue haze with soft cloud banks drifting across it,
 *  so it reads as "not seen yet" next to the terrain in every theme. Drawn by src/themes/board-renderer.js where a hex's resource is "fog". */
/** w81 r3 Fog: a stretch of open sea that came out of the fog: its own water tile (deeper than the shallows, a few wave lines, a faint edge),
 *  so it reads as sea that was found, not as a gap in the fog or a selected hex. */
export function fogSeaTile(night = isNight()) {
  const c = night ? { a: "#1F6A79", b: "#144B59", wave: "rgba(190,232,238,.42)", edge: "rgba(150,215,225,.22)" }
    : { a: "#5DB6C8", b: "#3C93AB", wave: "rgba(255,255,255,.55)", edge: "rgba(255,255,255,.28)" };
  const wave = (x, y, w) => `<path d="M${x - w},${y} q${w / 4},-7 ${w / 2},0 t${w / 2},0 t${w / 2},0 t${w / 2},0" fill="none" stroke="${c.wave}" stroke-width="4" stroke-linecap="round"/>`;
  return `<defs><linearGradient id="fs-g" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset="1" stop-color="${c.b}"/></linearGradient><clipPath id="fs-c"><path d="${hexPath(0, 0, 101)}"/></clipPath></defs>
    <g clip-path="url(#fs-c)"><path d="${hexPath(0, 0, 101)}" fill="url(#fs-g)"/>${wave(-34, -38, 44)}${wave(22, -2, 50)}${wave(-40, 36, 40)}${wave(30, 62, 34)}
    <path d="${hexPath(0, 0, 97)}" fill="none" stroke="${c.edge}" stroke-width="3"/></g>`;
}

export function fogTile(night = isNight()) {
  // (w81 r2: lighter than v1 in the dark; in the light theme a cool grey-blue, never the brightest thing on the board; one look over land and sea)
  const c = night ? { a: "#8B98A6", b: "#717E8D", cloud: "rgba(226,233,240,.5)", cloud2: "rgba(236,241,246,.32)", rim: "#5A6776" } // (r3: a shade darker than the night land)
    : { a: "#DCE6EC", b: "#C8D5DE", cloud: "rgba(244,248,251,.8)", cloud2: "rgba(244,248,251,.5)", rim: "#9FAFBC" };
  const bank = (x, y, w, f) => `<path d="M${x - w},${y} a${w * 0.42},${w * 0.42} 0 0 1 ${w * 0.62},-${w * 0.34} a${w * 0.55},${w * 0.55} 0 0 1 ${w * 0.95},-${w * 0.08} a${w * 0.4},${w * 0.4} 0 0 1 ${w * 0.43},${w * 0.42} z" fill="${f}"/>`;
  return `<defs><linearGradient id="fg-g" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset="1" stop-color="${c.b}"/></linearGradient><clipPath id="fg-c"><path d="${hexPath(0, 0, 100)}"/></clipPath></defs>
    <g clip-path="url(#fg-c)"><path d="${hexPath(0, 0, 100)}" fill="url(#fg-g)"/>
    ${bank(-30, -34, 46, c.cloud2)}${bank(40, -6, 40, c.cloud)}${bank(-40, 30, 52, c.cloud)}${bank(30, 58, 36, c.cloud2)}${bank(-70, -2, 26, c.cloud2)}
    <path d="${hexPath(0, 0, 96)}" fill="none" stroke="${c.rim}" stroke-width="5" stroke-dasharray="14 10" opacity=".38"/></g>`;
}
