// v1.99.3 The lake tile of the Lake map, for every SVG theme: a hex of water (radius 100, like a terrain tile) with a darker rim and a few ripples.
// Drawn by src/themes/board-renderer.js where a hex has `lake` (the engine treats it as the desert: no number, pays nobody, the robber starts there).
import { hexPath } from "./themes/art-util.js";

const isNight = () => typeof document !== "undefined" && ["night", "dusk"].includes(document.documentElement.dataset.palette);

export function lakeTile() {
  const c = isNight() ? { a: "#2A7B86", b: "#17505E", rim: "#0E3440", wave: "rgba(190,230,236,.45)", glow: "rgba(150,210,220,.16)" }
    : { a: "#5CC0CF", b: "#2F93A8", rim: "#1F7488", wave: "rgba(255,255,255,.6)", glow: "rgba(255,255,255,.22)" };
  const ripple = (x, y, w) => `<path d="M${x - w},${y} q${w / 2},-${w / 3} ${w},0 t${w},0" fill="none" stroke="${c.wave}" stroke-width="5" stroke-linecap="round"/>`;
  return `<defs><linearGradient id="lk-g" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset="1" stop-color="${c.b}"/></linearGradient><clipPath id="lk-c"><path d="${hexPath(0, 0, 100)}"/></clipPath></defs>
    <g clip-path="url(#lk-c)"><path d="${hexPath(0, 0, 100)}" fill="url(#lk-g)"/>
    <path d="M-100,-52 Q-40,-76 20,-58 Q64,-70 100,-50 V-100 H-100Z" fill="${c.glow}"/>
    ${ripple(-52, -18, 22)}${ripple(10, 34, 26)}${ripple(30, -52, 16)}${ripple(-64, 52, 14)}
    <path d="${hexPath(0, 0, 96)}" fill="none" stroke="${c.rim}" stroke-width="9" opacity=".75"/></g>`;
}

/** w81 Fog: the tile of a hex under the fog (radius 100, like a terrain tile): a pale, slightly blue haze with soft cloud banks drifting across it,
 *  so it reads as "not seen yet" next to the terrain in every theme. Drawn by src/themes/board-renderer.js where a hex's resource is "fog". */
export function fogTile() {
  const c = isNight() ? { a: "#6E7C8B", b: "#4E5B69", cloud: "rgba(205,214,224,.55)", cloud2: "rgba(230,236,242,.35)", rim: "#3C4753" }
    : { a: "#E9EEF3", b: "#C6D0DA", cloud: "rgba(255,255,255,.9)", cloud2: "rgba(255,255,255,.6)", rim: "#A9B5C2" };
  const bank = (x, y, w, f) => `<path d="M${x - w},${y} a${w * 0.42},${w * 0.42} 0 0 1 ${w * 0.62},-${w * 0.34} a${w * 0.55},${w * 0.55} 0 0 1 ${w * 0.95},-${w * 0.08} a${w * 0.4},${w * 0.4} 0 0 1 ${w * 0.43},${w * 0.42} z" fill="${f}"/>`;
  return `<defs><linearGradient id="fg-g" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset="1" stop-color="${c.b}"/></linearGradient><clipPath id="fg-c"><path d="${hexPath(0, 0, 100)}"/></clipPath></defs>
    <g clip-path="url(#fg-c)"><path d="${hexPath(0, 0, 100)}" fill="url(#fg-g)"/>
    ${bank(-30, -34, 46, c.cloud2)}${bank(40, -6, 40, c.cloud)}${bank(-40, 30, 52, c.cloud)}${bank(30, 58, 36, c.cloud2)}${bank(-70, -2, 26, c.cloud2)}
    <path d="${hexPath(0, 0, 96)}" fill="none" stroke="${c.rim}" stroke-width="6" stroke-dasharray="14 10" opacity=".55"/></g>`;
}
