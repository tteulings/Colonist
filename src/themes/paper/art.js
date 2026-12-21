// THEME "Paper" (NL "Papier"): a paper cut-out island. Stacked sheets of coloured paper with torn edges (the white paper
// core shows along each tear), a soft shadow under every layer, a light paper grain and flat resource motifs. All art is
// SVG made here (board, pieces, cards, dice, icons); the UI chrome and portraits are Sunny Island's (chrome: "A").
import { f, rng, hexPath, pipCount, pierD, wrap, RES_NAME, DEV_NAME, CARD_TEXT } from "../art-util.js";
import sunny from "../sunny/art.js";
import { pirateSpec } from "../../seafarers/art.js";
import { SEAT_PC_DAY, SEAT_PC_NIGHT, SEAT_TEXT_DAY, SEAT_TEXT_NIGHT, seatSet } from "../seats.js";

const PALETTES = {
  light: {
    // sea sheets from deep to shallow, then foam and two sand sheets
    coast: ["#2F86A3", "#52AFC0", "#96D6CF", "#FBF8EE", "#E9CC8F", "#D7AE6C"],
    core: "#FFFDF4", shadow: ".34", grain: ".36", ink: "#33302B",
    wood: ["#83B466", "#2F6E45", "#1E5236", "#A6CD7E"],
    brick: ["#E58A5E", "#C0553A", "#9A3B29", "#F6B48A"],
    sheep: ["#B5D566", "#98C052", "#7FAA42", "#CDE584"],
    wheat: ["#F3C54B", "#E2A62E", "#C8861C", "#FADB7C"],
    ore: ["#B9C3D1", "#6F7C93", "#4F5B74", "#D3DAE3"],
    desert: ["#EAD3A0", "#DCBB7C", "#C49C5E", "#F5E5BE"],
    wool: "#FFFDF6", wool2: "#E4DCC8", face: "#3A332E", trunk: "#7A5236", snow: "#FFFDF6",
    token: { fill: "#FFFBEF", ring: "#FFFFFF", inner: "#E2D2AE", ink: "#33302B", hot: "#BC3A22" },
    pill: "#FFFBEF", pier: ["#8A6440", "#C79A66"],
  },
  night: {
    coast: ["#0F2E45", "#17475C", "#235F6B", "#7FA9A8", "#8F7B55", "#7A6644"],
    core: "#B9C2BC", shadow: ".55", grain: ".36", ink: "#1E2226",
    wood: ["#3F6E4C", "#274C3A", "#1B392E", "#527F55"],
    brick: ["#A4604A", "#8A4636", "#6F332A", "#BA765A"],
    sheep: ["#7D9752", "#688244", "#546C38", "#91A862"],
    wheat: ["#B8954A", "#9C7830", "#805F22", "#CCAC62"],
    ore: ["#6B7690", "#4E5872", "#3A425A", "#8892AA"],
    desert: ["#A8956C", "#937D54", "#7A6541", "#BBA880"],
    wool: "#D9D8CC", wool2: "#B4B2A6", face: "#252322", trunk: "#4E3626", snow: "#D5DCE4",
    token: { fill: "#EDE4CC", ring: "#F8F1DC", inner: "#CDBE98", ink: "#1E2226", hot: "#A8301C" },
    pill: "#EDE4CC", pier: ["#4A3826", "#80654A"],
  },
};
const P = {};
const PC = seatSet(SEAT_PC_DAY);
const TEXT = { ...SEAT_TEXT_DAY };
const tokenStyle = {
  r: 27, font: "'Outfit', system-ui, sans-serif", weight: "700", size: 25, hotSize: 29, dy: 7.5, hotDy: 8.5, pipY: 16, pipR: 2.2, pipGap: 5.4,
  labelFont: "'Figtree', system-ui, sans-serif",
};
let paletteId = null, palKey = null;
const tornDisc = (r, amp, seed) => torn(Array.from({ length: 12 }, (_, i) => [r * Math.cos((i * Math.PI) / 6), r * Math.sin((i * Math.PI) / 6)]), amp, seed, 4.5);
function applyPalette(id) {
  const k = id === "night" || id === "dusk" ? "night" : "light";
  paletteId = id || "light";
  if (k === palKey) return false;
  palKey = k;
  Object.assign(P, PALETTES[k]);
  const pc = k === "night" ? SEAT_PC_NIGHT : SEAT_PC_DAY;
  for (const s of Object.keys(PC)) Object.assign(PC[s], pc[s]);
  Object.assign(TEXT, k === "night" ? SEAT_TEXT_NIGHT : SEAT_TEXT_DAY);
  Object.assign(tokenStyle, P.token);
  tokenStyle.torn = [[tornDisc(28, 1.8, 31), P.core], [tornDisc(23.6, 1.9, 47), k === "night" ? P.token.fill : "#F4E7C8"]];
  Object.assign(P, { forest: P.wood, terra: P.brick, pasture: P.sheep, slate: P.ore, sand: P.coast[4] }); // the names the renderer's first-frame fallback board reads
  return true;
}
applyPalette((typeof document !== "undefined" && document.documentElement?.dataset?.palette) || "light");
const night = () => palKey === "night";

/* ---------------------------------------------------------------- paper
   A small papercraft diorama. One light, from the upper left: lit faces on the left, shaded faces on the right, and every
   standing piece lays its shadow to the lower right. Sheets are torn by hand: ragged edges, an uneven white core, loose
   fibres and a coarse grain. Everything stays inside its own hex; tokens, roads and pieces are drawn above it. */
const SH = "#101A20";
/** A closed ragged path: every edge is broken into short steps with a slow wobble and a fine nick. */
function torn(pts, amp, seed, step = 7) {
  const r = rng(seed);
  let d = "";
  pts.forEach(([ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / step)), nx = (by - ay) / L, ny = -(bx - ax) / L;
    let drift = 0;
    for (let k = 0; k < n; k += 1) {
      const t = (k + (k ? (r() - 0.5) * 0.8 : 0)) / n;
      drift = drift * 0.6 + (r() - 0.5) * amp * 1.3;
      const o = k ? drift + (r() - 0.5) * amp * 1.1 : 0;
      d += (d ? "L" : "M") + f(ax + (bx - ax) * t + nx * o) + "," + f(ay + (by - ay) * t + ny * o);
    }
  });
  return d + "Z";
}
const corners = (cx, cy, r) => Array.from({ length: 6 }, (_, i) => { const a = ((60 * i - 30) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
/** A sheet lying a little above the one under it: soft shadow, then the sheet. */
const cut = (d, fill, dx = 2, dy = 2.6) => `<path d="${d}" transform="translate(${f(dx)} ${f(dy)})" fill="${SH}" opacity="${P.shadow}"/><path d="${d}" fill="${fill}"/>`;
/** Loose paper fibres: short hairs scattered over a box, light and dark. */
function fibres(seed, n, x0, y0, w, h) {
  const r = rng(seed);
  let lt = "", dk = "";
  for (let i = 0; i < n; i += 1) {
    const x = x0 + r() * w, y = y0 + r() * h, a = r() * 6.28, l = 2.5 + r() * 6;
    const seg = `M${f(x)},${f(y)}q${f(Math.cos(a) * l * 0.5 + (r() - 0.5) * 3)},${f(Math.sin(a) * l * 0.5 + (r() - 0.5) * 3)} ${f(Math.cos(a) * l)},${f(Math.sin(a) * l)}`;
    if (i % 2) lt += seg; else dk += seg;
  }
  return `<path d="${lt}" fill="none" stroke="#FFFDF0" stroke-width=".9" opacity=".5"/><path d="${dk}" fill="none" stroke="#3A2A18" stroke-width=".8" opacity=".3"/>`;
}
/** A torn strip of ground from height y down, its ragged white core showing along the tear. */
function sheet(y, lift, fill, seed) {
  const r = rng(seed), top = [], core = [];
  for (let x = -104; x <= 104; x += 6.5) {
    const py = y - lift * Math.sin(((x + 104) / 208) * Math.PI * (1 + (seed % 3) * 0.5)) + (r() - 0.5) * 9;
    top.push(`${f(x)},${f(py)}`);
    core.push(`${f(x + (r() - 0.5) * 5)},${f(py - 3.5 - r() * 6.5)}`);
  }
  const d = `M${top.join("L")}L104,110L-104,110Z`, c = `M${core.join("L")}L104,110L-104,110Z`;
  return `<path d="${c}" transform="translate(2 -3)" fill="${SH}" opacity="${f(P.shadow * 0.7)}"/><path d="${c}" fill="${P.core}" opacity=".95"/><path d="${d}" fill="${fill}"/>`;
}

const tornBox = (x, y, w, h, amp, seed) => torn([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], amp, seed, 11);

/* ---------------------------------------------------------------- pop-up motifs: (x, y) is where it stands */
/** The shadow a standing silhouette (drawn around 0,0) lays on the ground, to the lower right. */
const cast = (d, k = 1) => `<path d="${d}" transform="matrix(1 0 ${f(-0.72 * k)} ${f(-0.34 * k)} 0 0)" fill="${SH}" opacity="${f(P.shadow * 1.25)}"/>`;
const POP = 1.22;
const at = (x, y, s, ground, body) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * POP)})">${ground}<g filter="url(#p-pop)">${body}</g></g>`;
const shade = (d, o = 0.24) => `<path d="${d}" fill="#0C1A24" opacity="${o}"/>`;
const edge = (d, o = 0.75) => `<path d="${d}" fill="none" stroke="${P.core}" stroke-width="1.6" stroke-linejoin="round" opacity="${o}"/>`;
function pine(x, y, s, c) {
  const all = "M0,-62L12,-44L7,-43L18,-27L11,-27L23,-8L3,-9L3,0L-4,0L-4,-9L-23,-7L-11,-27L-18,-26L-7,-43L-12,-43Z";
  return at(x, y, s, cast(all), `<path d="M-4,-10h7v10h-7Z" fill="${P.trunk}"/><path d="M0,-62L12,-44L7,-43L18,-27L11,-27L23,-8L-23,-7L-11,-27L-18,-26L-7,-43L-12,-43Z" fill="${c}"/>${shade("M0,-62L12,-44L7,-43L18,-27L11,-27L23,-8L2,-8Z", 0.3)}${edge("M0,-62L-12,-43L-7,-43L-18,-26L-11,-27L-23,-7", 0.55)}`);
}
function peak(x, y, s, c, w = 34, h = 58) {
  const all = `M${-w},0L${f(-w * 0.55)},${f(-h * 0.5)}L${f(-w * 0.4)},${f(-h * 0.47)}L-2,${-h}L${f(w * 0.42)},${f(-h * 0.55)}L${w},-3L4,6Z`;
  const cap = `M-2,${-h}L${f(w * 0.42)},${f(-h * 0.55)}L${f(w * 0.22)},${f(-h * 0.6)}L${f(w * 0.12)},${f(-h * 0.48)}L-3,${f(-h * 0.62)}L${f(-w * 0.2)},${f(-h * 0.52)}L${f(-w * 0.27)},${f(-h * 0.66)}Z`;
  return at(x, y, s, cast(all, 0.8), `<path d="${all}" fill="${c}"/>${shade(`M-2,${-h}L${f(w * 0.42)},${f(-h * 0.55)}L${w},-3L4,6L-1,${f(-h * 0.3)}L5,${f(-h * 0.6)}Z`, 0.36)}<path d="${cap}" fill="${P.snow}"/>${shade(`M-2,${-h}L${f(w * 0.42)},${f(-h * 0.55)}L${f(w * 0.22)},${f(-h * 0.6)}L${f(w * 0.12)},${f(-h * 0.48)}L2,${f(-h * 0.7)}Z`, 0.18)}${edge(`M${-w},0L${f(-w * 0.55)},${f(-h * 0.5)}L${f(-w * 0.4)},${f(-h * 0.47)}L-2,${-h}`, 0.65)}`);
}
function sheep(x, y, s, flip = 1) {
  const wool = "M-22,-18Q-27,-30 -15,-30Q-13,-40 -1,-35Q9,-42 15,-31Q27,-30 22,-19Q28,-9 16,-8Q10,-1 1,-7Q-9,0 -15,-8Q-27,-8 -22,-18Z";
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * flip * POP)} ${f(s * POP)})">${cast(wool, 0.75)}<g filter="url(#p-pop)"><path d="M-13,-10v10M-5,-10v11M7,-10v10M14,-10v9" stroke="${P.face}" stroke-width="4.4"/><path d="${wool}" fill="${P.wool}" stroke="${P.wool2}" stroke-width="1.6"/><path d="M-22,-18Q-8,-7 0,-15Q10,-6 22,-19Q28,-9 16,-8Q10,-1 1,-7Q-9,0 -15,-8Q-27,-8 -22,-18Z" fill="${P.wool2}"/><path d="M13,-32Q21,-40 29,-33Q32,-24 27,-17Q19,-14 16,-21Z" fill="${P.face}"/><path d="M16,-33Q8,-37 7,-29Q12,-28 17,-29Z" fill="${P.face}"/><circle cx="24" cy="-29" r="2" fill="${P.wool}"/></g></g>`;
}
/** A standing wheat tuft: a tied bundle with three heads of ears. */
function tuft(x, y, s) {
  const gold = night() ? "#D9BC6C" : "#FFE588", deep = P.wheat[2];
  const all = "M-9,0L-6,-18L-20,-34L-13,-44L-6,-34L-6,-48L0,-56L6,-48L6,-34L13,-44L20,-34L6,-18L9,0Z";
  return at(x, y, s, cast(all, 0.8), `<path d="${all}" fill="${gold}" stroke="${deep}" stroke-width="2" stroke-linejoin="round"/>${shade("M0,-56L6,-48L6,-34L13,-44L20,-34L6,-18L9,0L1,0Z", 0.2)}<path d="M-3,0L-3,-20L-13,-36M0,0V-48M3,0L3,-20L13,-36" fill="none" stroke="${deep}" stroke-width="2"/><path d="M-8,-19H8V-13H-8Z" fill="${P.brick[1]}"/>`);
}
/** A brick kiln: a domed oven with a chimney. */
function kiln(x, y, s) {
  const dome = "M-30,0V-18Q-28,-42 -2,-42Q24,-42 26,-18V0Z", chim = "M5,-36V-58H18V-30Z";
  return at(x, y, s, cast(dome, 0.8) + cast(chim, 0.8), `<path d="${chim}" fill="${P.brick[1]}"/>${shade("M12,-58H18V-30L12,-33Z", 0.3)}<path d="M3,-62H20V-56H3Z" fill="${P.brick[3]}"/><path d="${dome}" fill="${P.brick[3]}"/>${shade("M-2,-42Q24,-42 26,-18V0H9Q13,-32 -2,-42Z", 0.28)}<path d="M-28,-22H24M-30,-11H26M-16,-33H14M-18,-22v11M0,-33v11M13,-22v11M-9,-11v11M17,-11v11" stroke="${P.brick[2]}" stroke-width="1.8" fill="none"/><path d="M-13,0V-10Q-12,-19 -3,-19Q6,-19 7,-10V0Z" fill="#35150E"/><path d="M-8,0Q-9,-9 -3,-12Q4,-8 2,0Z" fill="#FFB13B"/>${edge("M-30,0V-18Q-28,-42 -2,-42", 0.6)}`);
}
/** A stack of bricks: front, top and right face. */
function bricks(x, y, s) {
  const one = (bx, by) => `<path d="M${bx},${by}l7,-6h22l-7,6Z" fill="${P.brick[3]}"/><path d="M${bx + 22},${by}l7,-6v11l-7,6Z" fill="${P.brick[2]}"/><path d="M${bx},${by}h22v11h-22Z" fill="${P.brick[1]}" stroke="${P.core}" stroke-width="1" stroke-opacity=".7"/>`;
  return at(x, y, s, cast("M-25,0V-22H23V0Z", 0.9), `${one(-25, -11)}${one(-1, -11)}${one(-13, -22)}`);
}
const cactus = (x, y, s) => {
  const d = "M-6,0V-44Q-6,-52 0,-52Q7,-52 7,-44V-24H13V-34Q13,-39 17,-39Q22,-39 22,-34V-16H7V0ZM-6,-18H-21V-30Q-21,-35 -17,-35Q-12,-35 -12,-30V-26H-6Z";
  return at(x, y, s, cast(d), `<path d="${d}" fill="${night() ? "#557A58" : "#6E9B62"}"/>${shade("M0,-52Q7,-52 7,-44V-24H13V-34Q13,-39 17,-39Q22,-39 22,-34V-16H7V0H0Z", 0.28)}`);
};

// few, large motifs in the ring outside the number disc (centre 0,6, radius about 38), back to front
// The number disc (radius about 37 at 0,6) lies on top of the big piece: its outline stays clear all round it.
const SCN = {
  wood: () => sheet(20, 16, P.wood[3], 12) + pine(27, 50, 1.55, P.wood[2]) + pine(-22, 68, 1.82, P.wood[1]),
  brick: () => sheet(30, 10, P.brick[1], 23) + kiln(3, -30, 1.04) + bricks(0, 79, 1.55),
  sheep: () => sheet(26, 10, P.sheep[1], 33) + sheep(-4, -31, 1.3) + sheep(3, 79, 1.12, -1),
  wheat: () => sheet(24, 14, P.wheat[1], 43) + tuft(0, 76, 2.25),
  ore: () => sheet(30, 10, P.ore[3], 52) + peak(-2, 56, 2.1, P.ore[2], 36, 62),
  desert: () => `<circle cx="30" cy="-42" r="24" fill="${night() ? "#E8E2C8" : "#F0A93C"}" filter="url(#p-pop)"/>` + sheet(6, 22, P.desert[1], 62) + sheet(48, -14, P.desert[2], 64) + cactus(-34, 52, 1.55),
};
const BASE = (t) => P[t] || P.wheat;

/* ---------------------------------------------------------------- board layers */
const tear = (id, seed, freq, scale) => `<filter id="${id}" x="-12%" y="-12%" width="124%" height="124%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/></filter>`;
const boardDefs = () => `<clipPath id="p-hex"><path d="${torn(corners(0, 0, 88.2), 3, 9, 8)}"/></clipPath>
  <filter id="p-grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="4" seed="4" result="a"/><feTurbulence type="fractalNoise" baseFrequency=".34" numOctaves="2" seed="9" result="b"/><feComposite in="a" in2="b" operator="arithmetic" k2=".65" k3=".35" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .25  0 0 0 0 .17  0 0 0 0 .08  -1.9 0 0 0 .95" result="dk"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 .99  0 0 0 0 .93  1.9 0 0 0 -.95" result="lt"/><feMerge result="m"><feMergeNode in="dk"/><feMergeNode in="lt"/></feMerge><feComposite in="m" in2="SourceAlpha" operator="in"/></filter>
  ${tear("p-tear", 8, ".06", 17)}${tear("p-fine", 15, ".13", 9)}${tear("p-wave", 21, ".032", 32)}
  <filter id="p-pop" x="-35%" y="-35%" width="180%" height="180%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".13" numOctaves="3" seed="6" result="n"/><feMorphology in="SourceAlpha" operator="dilate" radius="3.1" result="m"/><feDisplacementMap in="m" in2="n" scale="6.5" xChannelSelector="R" yChannelSelector="G" result="mt"/><feFlood flood-color="${P.core}"/><feComposite in2="mt" operator="in" result="rim"/><feDropShadow in="rim" dx="3" dy="4.5" stdDeviation="1.4" flood-color="#14222A" flood-opacity=".42" result="s"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="g"/><feMerge><feMergeNode in="s"/><feMergeNode in="g"/></feMerge></filter>
  <filter id="p-soft" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="5"/></filter>
  <filter id="p-shadow" x="-20%" y="-20%" width="145%" height="160%"><feDropShadow dx="3.5" dy="4.5" stdDeviation="2" flood-color="#14222A" flood-opacity=".46"/></filter>
  <filter id="p-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>`;

/** The coast: thick torn card sheets stacked on the sea, each with a side wall, the island itself standing highest. */
function island(centers) {
  const u = (grow) => centers.map((h) => hexPath(h.x, h.y, 100 + grow)).join(" ");
  const shift = (grow, dy) => centers.map((h) => hexPath(h.x, h.y + dy, 100 + grow)).join(" ");
  const layer = (grow, lift, fill, t, sw) => {
    const body = (d, c, extra = "") => `<path d="${d}" fill="${c}" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round"${extra}/>`;
    const d = u(grow);
    let wall = "";
    for (let y = lift; y > 0; y -= 3) wall += body(shift(grow, y), fill);
    return `<g filter="url(#p-soft)" opacity="${f(P.shadow * 1.5)}" transform="translate(${f(8 + lift * 0.4)} ${lift + 8})"><g filter="url(#${t})">${body(d, "#08202C")}</g></g>
      <g filter="url(#${t})">${wall}</g><g filter="url(#${t})" opacity=".3">${(() => { let w = ""; for (let y = lift; y > 0; y -= 3) w += body(shift(grow, y), "#0A1A22"); return w; })()}</g>
      <g filter="url(#p-fine)" transform="translate(-1 -2)"><g filter="url(#${t})"><path d="${d}" fill="${P.core}" stroke="${P.core}" stroke-width="${sw + 9}" stroke-linejoin="round"/></g></g><g filter="url(#${t})" transform="translate(0 1)">${body(d, fill)}</g>
      <g filter="url(#${t})"><g filter="url(#p-grain)" opacity="${P.grain}">${body(d, "#000")}</g></g>`;
  };
  const [c0, c1, c2, c3, c4, c5] = P.coast;
  return layer(42, 9, c2, "p-wave", 20) + layer(14, 8, c4, "p-tear", 10) + layer(0, 9, c5, "p-tear", 8);
}
/** A tile: a thick torn card slab (side wall below), a ragged white core and the scene on top. */
function tile(t) {
  const b = BASE(t), top = torn(corners(0, 0, 90.5), 2.7, 5, 8), core = torn(corners(0, -0.5, 95.6), 3.1, 13, 7);
  let wall = "";
  for (let y = 6; y > 0; y -= 2) wall += `<path d="${top}" transform="translate(0 ${y})" fill="${b[2]}"/>`;
  return `<path d="${top}" transform="translate(4 10)" fill="${SH}" opacity="${f(P.shadow * 0.8)}"/>${wall}<g opacity=".34">${wall.replace(new RegExp(b[2], "g"), "#0A1416")}</g><path d="${core}" fill="${P.core}"/><g clip-path="url(#p-hex)"><rect x="-103" y="-103" width="206" height="206" fill="${b[0]}"/>${(SCN[t] || (() => sheet(38, 8, b[2], 72)))()}<rect x="-103" y="-103" width="206" height="206" filter="url(#p-grain)" opacity="${P.grain}"/></g>`;
}
const glow = () => `<path d="${hexPath(0, 0, 93)}" fill="none" stroke="#FFF2A8" stroke-width="16" filter="url(#p-glow)"/><path d="${hexPath(0, 0, 89)}" fill="#FFF6C8" opacity=".18" stroke="#FFFDF0" stroke-width="5"/>`;

/* ---------------------------------------------------------------- harbours: a paper label, plank strips, a folded boat */
const TONE = { wood: "#2F7A46", brick: "#C8552F", sheep: "#74A82C", wheat: "#D8940F", ore: "#66758F" };
const MINI = {
  wood: () => resShape("wood"), brick: () => resShape("brick"), sheep: () => resShape("sheep"), wheat: () => resShape("wheat"), ore: () => resShape("ore"),
};
const boat = (sh, flip) => `<g transform="translate(${f(sh.x)} ${f(sh.y + 13 * sh.scale)}) scale(${f(flip * sh.scale)} ${f(sh.scale)})" filter="url(#p-shadow)"><path d="M-1,-40L22,-3H-1Z" fill="${night() ? "#D6D2C2" : "#FFFBEF"}"/><path d="M-5,-30L-19,-3H-5Z" fill="#E8694A"/><path d="M-3,-40V2" stroke="#6A4A30" stroke-width="2"/><path d="M-28,1H28L17,15H-18Z" fill="#B07B4C"/><path d="M-28,1H28L24,6H-25Z" fill="#D19D68"/></g>`;
function port(p) {
  const q = p.badge, s = p.s || 1, tone = p.res ? TONE[p.res] : "#8A7B62";
  const pier = (pr) => { const d = pierD(pr); return `<path d="${d}" fill="none" stroke="${P.pier[0]}" stroke-width="${f(7 * s)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${P.pier[1]}" stroke-width="${f(3.6 * s)}" stroke-dasharray="${f(5 * s)} ${f(2 * s)}" stroke-linejoin="round"/>`; };
  const R = (fill, grow, seed, extra = "") => { const x = q.x - q.w / 2 - grow, y = q.y - q.h / 2 - grow, w = q.w + 2 * grow, h = q.h + 2 * grow; return `<path d="${torn([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], 1.25 * s, seed, 4.5 * s)}" fill="${fill}" ${extra}/>`; };
  const ic = q.icon, n = Math.round(Math.abs(q.x * 7 + q.y * 3)) + 2;
  const svg = `<g><g filter="url(#p-shadow)">${p.piers.map(pier).join("")}</g>${q.ship && !p.noBoat ? boat(q.ship, q.ship.flip) : ""}
    <g filter="url(#p-shadow)">${R(P.core, 2.6 * s, n)}${R(tone, 0.7 * s, n + 1)}${R(P.pill, -1.9 * s, n + 2)}</g>
    ${ic ? `<g transform="translate(${f(ic.x)} ${f(ic.y)}) scale(${+(ic.size / 56).toFixed(4)})">${MINI[p.res]()}</g>` : ""}</g>`;
  return { svg, labels: [{ x: q.text.x, y: q.text.y, text: p.ratio, size: q.text.size, color: P.token.ink, weight: 800 }], tick: { fill: tone, line: "rgba(40,30,20,.65)" } };
}

/* ---------------------------------------------------------------- pieces: folded card houses with thickness, a lit roof, a door and windows */
const CREAM = "#FFF3D6", WOOD = "#7A4E2C";
/** Door / window paper: cream, or brown on a pale (ivory) house. `trim` marks them for the night lamps. */
const trim = (c) => (parseInt(c.base.slice(1, 3), 16) + parseInt(c.base.slice(3, 5), 16) + parseInt(c.base.slice(5, 7), 16) > 620 ? WOOD : CREAM);
const win = (c, d) => ({ d, fill: trim(c), stroke: c.line, sw: 1.4, trim: true });
const home = (c) => [
  { d: "M-12,17 L20,17 L38,23 L36,8 L18,0Z", fill: SH, op: 0.34, shadow: true },
  // the card's thickness: the outline once more, a step behind
  { d: "M-15,20 V-4 L-1,-20 L11,-26 L26,-8 L24,-6 V14 L13,20Z", fill: c.line, stroke: c.line, sw: 2, body: true },
  { d: "M10,17 V-7 L22,-12 V11Z", fill: c.dark, stroke: c.line, sw: 1.8, body: true },
  { d: "M13,-22 V-31 H19 V-16Z", fill: c.base, stroke: c.line, sw: 1.8, body: true },
  { d: "M-18,17 V-8 L-4,-23 L10,-8 V17Z", fill: c.base, stroke: c.line, sw: 2, body: true },
  { d: "M-4,-26 L9,-30 L26,-10 L12,-6Z", fill: c.light, stroke: c.line, sw: 2, body: true },
  { d: "M-23,-5 L-4,-27 L14,-6 L9,-2 L-4,-18 L-18,-1Z", fill: c.dark, stroke: c.line, sw: 1.8, body: true },
  { d: "M-21,-5.5 L-4,-25 L-3,-23 L-19,-4Z", fill: c.light },
  win(c, "M-12,17 V2 Q-7.5,-3 -3,2 V17Z"),
  win(c, "M0,0 H7.5 V8 H0Z"),
  { d: "M3.75,0 V8 M0,4 H7.5", stroke: c.line, sw: 1.1 },
];
// a city is a long hall with a tall pointed tower and a pennant: a different silhouette, not just a bigger house
const cityArt = (c) => [
  { d: "M-24,19 L30,19 L50,26 L48,6 L28,-6Z", fill: SH, op: 0.34, shadow: true },
  { d: "M-28,22 V3 L-22,-9 H2 L14,-33 L22,-36 L36,-18 L33,-16 V16 L25,22Z", fill: c.line, stroke: c.line, sw: 2, body: true },
  { d: "M23,19 V-17 L32,-21 V14Z", fill: c.dark, stroke: c.line, sw: 1.8, body: true },
  { d: "M20,-32 V-45", stroke: c.line, sw: 2.6, cap: "round" },
  { d: "M20,-45 L34,-41.5 L20,-37.5Z", fill: c.light, stroke: c.line, sw: 1.6, body: true },
  { d: "M-31,19 V-1 H3 V19Z", fill: c.base, stroke: c.line, sw: 2, body: true },
  { d: "M-34,1 L-26,-12 H4 L2,1Z", fill: c.light, stroke: c.line, sw: 2, body: true },
  { d: "M0,19 V-18 L11.5,-31 L23,-18 V19Z", fill: c.base, stroke: c.line, sw: 2, body: true },
  { d: "M11.5,-33 L20,-37 L36,-19 L26,-15Z", fill: c.light, stroke: c.line, sw: 2, body: true },
  { d: "M-4,-16 L11.5,-35 L27,-16 L23,-13 L11.5,-27 L0,-13Z", fill: c.dark, stroke: c.line, sw: 1.8, body: true },
  win(c, "M-26,5 H-18 V13 H-26Z M-13,5 H-5 V13 H-13Z"),
  win(c, "M7,-14 Q11.5,-21 16,-14 V-6 H7Z"),
  win(c, "M6,19 V7 Q11.5,1 17,7 V19Z"),
  { d: "M-22,5 V13 M-9,5 V13", stroke: c.line, sw: 1.1 },
];
const litWin = (spec) => spec.map((s) => (s.trim ? { ...s, fill: "#FFD27A" } : s));
/** A folded paper boat: thick hull, two big sails and a pennant in the seat's colour. */
const paperShip = (c) => [
  { el: "ellipse", cx: 4, cy: 17, rx: 28, ry: 5, fill: SH, op: 0.34, shadow: true },
  { d: "M-25,4 H29 L19,19 H-15Z", fill: c.line, stroke: c.line, sw: 2, body: true },
  { d: "M-28,1 H26 L16,15 H-18Z", fill: c.base, stroke: c.line, sw: 2, body: true },
  { d: "M-28,1 H26 L22,6 H-24Z", fill: c.light },
  { d: "M-1,1 V-34", stroke: c.line, sw: 2.6, cap: "round" },
  { d: "M2,-30 L23,-3 H2Z", fill: "#FFFBEF", stroke: c.line, sw: 1.8, body: true },
  { d: "M-4,-24 L-20,-3 H-4Z", fill: c.base, stroke: c.line, sw: 1.8, body: true },
  { d: "M-1,-34 L-13,-31 L-1,-27Z", fill: c.base, stroke: c.line, sw: 1.4 },
];
const robberSpec = [
  { d: "M-10,32 L14,32 L40,36 L38,24 L14,18Z", fill: SH, op: 0.36, shadow: true },
  { d: "M-16,32 Q-17,10 -8,0 Q-15,-7 -12,-18 Q-9,-33 0,-33 Q9,-33 12,-18 Q15,-7 8,0 Q17,10 16,32Z", fill: "#50575F", stroke: "#F6F1E2", sw: 2.6, body: true },
  { d: "M0,-33 Q9,-33 12,-18 Q15,-7 8,0 Q17,10 16,32 L2,32 L5,0 L1,-14Z", fill: "#2C3137" },
  { d: "M-10,-15 H10 L8,-7 Q0,-4 -8,-7Z", fill: "#14171B" },
  { el: "circle", cx: -4, cy: -11, r: 1.9, fill: "#FFF4D8" },
  { el: "circle", cx: 4, cy: -11, r: 1.9, fill: "#FFF4D8" },
];

/* ---------------------------------------------------------------- cards: torn paper pictures on card stock (names and counts stay as they are) */
const RES = ["wood", "brick", "sheep", "wheat", "ore"];
// one big motif per resource, standing at (0,0), roughly 190 wide and 170 high
const HERO = {
  wood: () => pine(0, 34, 3.05, P.wood[1]),
  brick: () => kiln(3, 24, 2.9),
  sheep: () => sheep(-6, 24, 3.6),
  wheat: () => tuft(0, 32, 2.75),
  ore: () => peak(0, 24, 3.1, P.ore[2], 33, 58),
};
const paperPiece = (body) => `<g filter="url(#p-pop)">${body}</g>`;
const DEV_ART = {
  knight: () => paperPiece(`<path d="M-55,-52H45Q45,30 -5,62Q-55,30 -55,-52Z" fill="#2F66B0"/><path d="M-5,-52H45Q45,30 -5,62Z" fill="#0C1A24" opacity=".25"/><path d="M-14,-40H4V-12H30V6H4V40H-14V6H-40V-12H-14Z" fill="${CREAM}"/>`),
  roadBuilding: () => paperPiece(`<path d="M-92,44L-22,-4L-6,20L-76,68Z" fill="#B07B4C"/><path d="M-6,-12L78,30L66,56L-18,14Z" fill="#C89463"/><path d="M-70,42L-30,15M2,6L60,35" stroke="${CREAM}" stroke-width="6" stroke-dasharray="12 9" fill="none"/><path d="M-38,-12V-54L-6,-86L26,-54V-12Z" fill="#D9623E"/><path d="M-46,-50L-6,-92L34,-50L24,-44L-6,-74L-36,-44Z" fill="#8E3322"/><path d="M-16,-12V-36H4V-12Z" fill="${CREAM}"/>`),
  yearOfPlenty: () => paperPiece(`<circle cx="-30" cy="-22" r="30" fill="#D9493A"/><circle cx="24" cy="-32" r="28" fill="#F0B43C"/><path d="M-72,-8H72L54,58H-54Z" fill="#C08A50"/><path d="M-78,-16H78V2H-78Z" fill="#DDAE70"/>`),
  monopoly: () => paperPiece(`<path d="M-72,40L-84,-52L-42,-14L0,-74L42,-14L84,-52L72,40Z" fill="#F2BE3A"/><path d="M0,-74L42,-14L84,-52L72,40H0Z" fill="#7A4A08" opacity=".22"/><path d="M-74,30H74V58H-74Z" fill="#D89A1C"/>`),
  victoryPoint: () => paperPiece(`<path d="M-44,18L-62,82L-34,70L-18,92L-2,30ZM44,18L62,82L34,70L18,92L2,30Z" fill="#C8452F"/><circle cx="0" cy="-12" r="66" fill="#F2BE3A"/><circle cx="0" cy="-12" r="50" fill="${CREAM}"/><path d="M0,-52L11,-27L38,-24L18,-5L24,22L0,8L-24,22L-18,-5L-38,-24L-11,-27Z" fill="#D89A1C"/>`),
};
const DEV_TONE = { knight: ["#BFD6E8", "#8FB4D2"], roadBuilding: ["#F1D9B0", "#A9C47A"], yearOfPlenty: ["#F6E3A8", "#A9C47A"], monopoly: ["#E7CDE4", "#B795C0"], victoryPoint: ["#BFE0D2", "#86BFA8"] };
function card(k, mini) {
  const res = RES.includes(k), id = "pc" + k + (mini ? "m" : ""), name = RES_NAME[k] || DEV_NAME[k], nt = night();
  const W = mini ? { x: 16, y: 16, w: 218, h: 254 } : { x: 20, y: 20, w: 210, h: 194 };
  const cx = W.x + W.w / 2, base = W.y + (mini ? 158 : W.h - 36), s = mini ? 0.82 : 0.8; // small hand cards: the count and name lie over the lower half
  const [bg, ground] = res ? (k === "sheep" ? [night() ? "#2E5560" : "#BFE2EC", P.sheep[1]] : k === "ore" ? [P.ore[3], P.ore[1]] : [P[k][3], P[k][0]]) : DEV_TONE[k];
  const edgeD = tornBox(W.x, W.y, W.w, W.h, 4.2, k.length * 31 + 2);
  const hill = sheet(0, 12, ground, k.length + 3);
  const art = res ? HERO[k]() : DEV_ART[k]();
  const stock = nt ? "#22323A" : "#FFFBEF", ink = nt ? "#F3E8DE" : "#33302B", tone = res ? TONE[k] : "#6A5A44", ty = mini ? 318 : 268;
  return `<defs><clipPath id="${id}"><path d="${edgeD}"/></clipPath><clipPath id="${id}-s"><path d="${tornBox(11, 11, 228, 328, 4, 8)}"/></clipPath></defs>
    <path d="${tornBox(3, 3, 244, 344, 4.5, 5)}" fill="${P.core}" stroke="${nt ? "#3A4C55" : "#B39F74"}" stroke-width="3"/><path d="${tornBox(11, 11, 228, 328, 4, 8)}" fill="${stock}"/><rect x="2" y="2" width="246" height="346" rx="14" filter="url(#p-grain)" clip-path="url(#${id}-s)" opacity="${f(P.grain * 0.5)}"/>
    <path d="${edgeD}" transform="translate(4 5)" fill="${SH}" opacity=".3"/><path d="${edgeD}" fill="${P.core}" stroke="${P.core}" stroke-width="11" stroke-linejoin="round"/>
    <g clip-path="url(#${id})"><rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" fill="${bg}"/><g transform="translate(${cx} ${base - 4}) scale(1.25 1)">${hill}</g>
      <g transform="translate(${cx} ${res ? base : base - (mini ? 56 : 48)}) scale(${res ? s : s * 1.18})">${art}</g><rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" filter="url(#p-grain)" opacity="${f(P.grain * 0.6)}"/></g>
    <rect x="${W.x + 6}" y="${ty - 34}" width="${W.w - 12}" height="5" rx="2.5" fill="${tone}"/>
    ${mini ? `<text x="125" y="${ty + 10}" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="${name.length > 11 ? 27 : 36}" fill="${ink}">${name}</text>`
      : `<text x="125" y="248" text-anchor="middle" font-family="Figtree, system-ui, sans-serif" font-weight="700" font-size="10" letter-spacing="2.6" fill="${tone}">${res ? "RESOURCE" : "DEVELOPMENT"}</text>
    <text x="125" y="${ty + 8}" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="${name.length > 11 ? 25 : 30}" fill="${ink}">${name}</text>
    <text x="125" y="${ty + 36}" text-anchor="middle" font-family="Figtree, system-ui, sans-serif" font-weight="500" font-size="13" fill="${nt ? "#AEBABD" : "#5E5A50"}">${wrap(CARD_TEXT[k], 30).map((l, i, a) => `<tspan x="125" dy="${i ? 16 : 0}">${l}${i < a.length - 1 ? " " : ""}</tspan>`).join("")}</text>`}`;
}
/** Card back: stacked sea sheets around a little paper island. */
function cardBack() {
  const [c0, c1, c2] = P.coast, hex = (r, fill, seed) => cut(torn(corners(125, 175, r), 4, seed), fill, 4, 6);
  return `<path d="${tornBox(3, 3, 244, 344, 4.5, 5)}" fill="${P.core}"/><path d="${tornBox(13, 13, 224, 324, 5, 11)}" fill="${c0}"/>
    ${hex(104, c1, 3)}${hex(84, c2, 4)}${hex(64, P.core, 5)}${hex(56, P.wood[0], 6)}<g transform="translate(122 208)">${pine(-4, 0, 1.35, P.wood[2])}</g>
    <rect x="14" y="14" width="222" height="322" filter="url(#p-grain)" opacity="${P.grain}"/>`;
}
/* ---------------------------------------------------------------- icons: flat paper cut-outs on the -50..50 box.
   Each icon is one cut shape: a shadow, a cream rim (so it reads on dark glass and on paper alike), then the coloured
   sheets. No filters and no detail under ~6 units: they are drawn down to 11 px. */
const IC = { ink: "#3B342C", red: "#C8452F", gold: "#F2BE3A", amber: "#D8940F", blue: "#2F66B0", green: "#3E8A50", teal: "#2F8A8A", slate: "#66758F", brown: "#96623A", tan: "#D9AE76", cream: "#FFF8E6" };
/** parts = [[path, colour], ...], the first ones give the outline */
function ic(parts, extra = "") {
  const all = parts.map((q) => q[0]).join("");
  const rim = (c, t = "") => `<path d="${all}" fill="${c}" stroke="${c}" stroke-width="11" stroke-linejoin="round"${t}/>`;
  return `${rim(SH, ' transform="translate(3 5)" opacity=".34"')}${rim(IC.cream)}${parts.map(([d, c]) => `<path d="${d}" fill="${c}"/>`).join("")}${extra}`;
}
/** A fold: the shaded half of a piece. */
const fold = (d, o = 0.22) => `<path d="${d}" fill="${SH}" opacity="${o}"/>`;
const disc = (x, y, r) => `M${x - r},${y}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0Z`;
const box = (x, y, w, h) => `M${x},${y}h${w}v${h}h${-w}Z`;
const STAR = (x, y, r) => "M" + Array.from({ length: 10 }, (_, i) => { const a = (i * 36 - 90) * Math.PI / 180, q = i % 2 ? r * 0.45 : r; return `${f(x + q * Math.cos(a))},${f(y + q * Math.sin(a))}`; }).join("L") + "Z";
const HOUSE = "M-28,32V-4L-6,-28L16,-4V32Z";
const glass = (plus) => ic([["M8,8L18,0L40,24Q42,30 37,35Q32,40 26,36L2,16Z", IC.brown], [disc(-8, -8, 28), IC.blue]], `<circle cx="-8" cy="-8" r="19" fill="${IC.cream}"/><path d="${box(-20, -12, 24, 8)}${plus ? box(-12, -20, 8, 24) : ""}" fill="${IC.ink}"/>`);
/** The five resources, two or three big pieces each (icons and harbour labels). */
function resShape(k) {
  if (k === "wood") return ic([["M0,-42L36,28H-36Z", IC.green], [box(-8, 28, 16, 14), IC.brown]], fold("M0,-42L36,28H0Z"));
  if (k === "brick") return ic([[box(-40, 2, 80, 34), IC.red], [box(-24, -34, 48, 34), "#E06A4C"]], fold(box(-40, 24, 80, 12) + box(-24, -12, 48, 12)) + `<path d="M0,2V36" stroke="${IC.cream}" stroke-width="6"/>`);
  if (k === "sheep") {
    const wool = "M-36,4Q-42,-20 -20,-22Q-10,-40 6,-28Q28,-36 28,-12Q40,8 22,18Q8,30 -6,20Q-30,30 -36,4Z";
    return ic([[box(-20, 14, 11, 24) + box(6, 14, 11, 24), IC.ink], [wool, "#FFFDF4"], [disc(27, -10, 16), IC.ink]], `<path d="${wool}" fill="none" stroke="${IC.ink}" stroke-width="5"/><path d="${disc(27, -10, 16)}" fill="${IC.ink}"/>`);
  }
  if (k === "wheat") {
    const d = "M-10,40V8Q-40,-2 -36,-34Q-16,-30 -10,-12Q-20,-30 0,-44Q20,-30 10,-12Q16,-30 36,-34Q40,-2 10,8V40Z";
    return ic([[d, IC.gold]], fold("M0,-44Q20,-30 10,-12Q16,-30 36,-34Q40,-2 10,8V40H0Z", 0.18) + `<path d="${box(-16, 12, 32, 10)}" fill="${IC.red}"/>`);
  }
  return ic([["M-44,32L-10,-36L44,32Z", IC.slate]], fold("M-10,-36L44,32H4Z", 0.3) + `<path d="M-10,-36L6,-16L-2,-19L-10,-10L-16,-17L-23,-10Z" fill="${IC.cream}"/>`);
}
function paperIcons() {
  const gear = "M" + Array.from({ length: 24 }, (_, i) => { const a = (i * 15 - 7.5) * Math.PI / 180, r = i % 4 < 2 ? 40 : 28; return `${f(r * Math.cos(a))},${f(r * Math.sin(a))}`; }).join("L") + "Z";
  const I = {
    cards: ic([["M-38,-24L-6,-36L12,26L-20,36Z", IC.red], ["M-4,-32H36V34H-4Z", IC.gold]], fold("M-4,-32H6V34H-4Z", 0.16)),
    devcard: ic([["M-28,-40H28V40H-28Z", "#8A55A8"], [STAR(0, 0, 24), IC.gold]], fold("M0,-40H28V40H0Z", 0.16)),
    knight: ic([["M-34,-38H34Q36,18 0,42Q-36,18 -34,-38Z", IC.blue]], `<path d="M-7,-26H7V-9H23V6H7V26H-7V6H-23V-9H-7Z" fill="${IC.cream}"/>` + fold("M0,-38H34Q36,18 0,42Z", 0.18)),
    road: ic([["M-42,22L20,-40L42,-18L-20,42Z", IC.brown]], fold("M-31,32L31,-29L42,-18L-20,42Z")),
    trophy: ic([["M-28,-38H28V-8Q26,14 7,17V26H22V40H-22V26H-7V17Q-26,14 -28,-8Z", IC.gold]], fold("M0,-38H28V-8Q26,14 7,17V26H22V40H0Z", 0.18)),
    crown: ic([["M-40,32L-42,-28L-18,-6L0,-40L18,-6L42,-28L40,32Z", IC.gold]], `<path d="${box(-40, 16, 80, 16)}" fill="${IC.amber}"/>`),
    die: ic([["M-38,-38H38V38H-38Z", IC.red]], fold("M20,-38H38V38H-38V20H20Z") + `<path d="${disc(-18, -18, 9)}${disc(0, 0, 9)}${disc(18, 18, 9)}" fill="${IC.cream}"/>`),
    bank: ic([["M0,-42L42,-14H-42Z", IC.amber], [box(-34, -8, 19, 32) + box(15, -8, 19, 32), IC.tan], [box(-42, 24, 84, 15), IC.ink]]),
    trade: ic([["M-40,-30H4V-44L40,-20L4,4V-10H-40Z", IC.amber], ["M40,10H-4V-4L-40,20L-4,44V30H40Z", IC.teal]]),
    build: ic([["M-6,-8L10,8L-22,42L-38,26Z", IC.brown], ["M-28,-20L2,-44L42,-4L22,14Z", IC.slate]], fold("M-13,-32L42,-4L22,14Z", 0.2)),
    settlement: ic([["M-30,38V-6H30V38Z", "#8B97A8"], ["M-42,-2L0,-42L42,-2Z", IC.red]], fold("M0,-2H30V38H0Z", 0.18) + `<path d="${box(-10, 14, 20, 24)}" fill="${IC.cream}"/>`),
    city: ic([[box(-40, 4, 44, 34), "#8B97A8"], ["M0,38V-22L20,-42L40,-22V38Z", "#66758F"], ["M-44,6L-32,-14H0V6Z", IC.red]], `<path d="M-6,-18L20,-44L46,-18L40,-12L20,-32L0,-12Z" fill="${IC.red}"/><path d="${box(12, -10, 16, 16)}${box(-28, 16, 16, 14)}" fill="${IC.cream}"/>`),
    ship: ic([["M-42,14H42L26,40H-26Z", IC.brown], ["M-4,-42L36,6H-4Z", "#FFFDF4"], ["M-10,-28L-36,6H-10Z", IC.red]], `<path d="M-4,-42L36,6H-4Z" fill="none" stroke="${IC.ink}" stroke-width="4" stroke-linejoin="round"/>`),
    robber: ic([["M-26,42Q-26,14 -10,4Q-20,-4 -18,-20Q-16,-42 0,-42Q16,-42 18,-20Q20,-4 10,4Q26,14 26,42Z", "#50575F"]], fold("M0,-42Q16,-42 18,-20Q20,-4 10,4Q26,14 26,42H0Z", 0.3) + `<path d="${disc(-7, -20, 4.5)}${disc(7, -20, 4.5)}" fill="${IC.cream}"/>`),
    island: ic([["M-40,16Q-22,-30 0,-24Q22,-30 40,16Z", IC.green], [box(-44, 18, 88, 20), IC.blue]]),
    fit: ic([["M-40,-40H-8V-24H-24V-8H-40Z", IC.blue], ["M40,-40H8V-24H24V-8H40Z", IC.blue], ["M-40,40H-8V24H-24V8H-40Z", IC.blue], ["M40,40H8V24H24V8H40Z", IC.blue]]),
    zoomIn: glass(true), zoomOut: glass(false),
    menu: ic([[box(-38, -36, 76, 18), IC.red], [box(-38, -9, 76, 18), IC.amber], [box(-38, 18, 76, 18), IC.teal]]),
    log: ic([["M-30,-40H16L32,-24V40H-30Z", "#F1E2BE"], ["M16,-40V-24H32Z", IC.tan]], `<path d="${box(-18, -12, 36, 10)}${box(-18, 10, 36, 10)}" fill="${IC.ink}"/>`),
    endTurn: ic([["M-36,-36L4,0L-36,36Z", IC.green], ["M0,-36L40,0L0,36Z", "#59A96A"]]),
    hint: ic([["M0,-42Q30,-40 30,-12Q30,2 15,12V20H-15V12Q-30,2 -30,-12Q-30,-40 0,-42Z", IC.gold], [box(-15, 24, 30, 17), IC.slate]]),
    settings: ic([[gear, IC.slate]], `<path d="${disc(0, 0, 13)}" fill="${IC.cream}"/>`),
    close: `<g transform="scale(.72)">${ic([["M-24,-38L0,-14L24,-38L38,-24L14,0L38,24L24,38L0,14L-24,38L-38,24L-14,0L-38,-24Z", "#8B867A"]])}</g>`,
    check: ic([["M-42,2L-28,-13L-12,3L28,-37L43,-22L-12,33Z", IC.green]]),
    chevron: ic([["M-36,-18L-24,-30L0,-6L24,-30L36,-18L0,20Z", IC.ink]]),
    plus: ic([["M-11,-36H11V-11H36V11H11V36H-11V11H-36V-11H-11Z", IC.green]]),
    minus: ic([[box(-36, -11, 72, 22), IC.red]]),
    undo: ic([["M-40,-14L-10,-40V-27Q36,-28 36,10Q34,36 6,40L2,24Q19,20 19,9Q18,-4 -10,-3V12Z", IC.blue]]),
    clock: ic([[disc(0, 0, 40), IC.blue]], `<path d="${disc(0, 0, 28)}" fill="${IC.cream}"/><path d="M-5,-20H5V-4L17,5L11,13L-5,2Z" fill="${IC.ink}"/>`),
    book: ic([["M-42,-30Q-20,-38 0,-24V38Q-20,24 -42,32Z", IC.teal], ["M42,-30Q20,-38 0,-24V38Q20,24 42,32Z", "#4BAAAA"]]),
    bars: ic([[box(-40, 6, 22, 32), IC.teal], [box(-11, -38, 22, 76), IC.amber], [box(18, -14, 22, 52), IC.red]]),
    home: ic([["M-30,38V-6H30V38Z", IC.tan], ["M-42,-2L0,-42L42,-2Z", IC.brown]], `<path d="${box(-10, 14, 20, 24)}" fill="${IC.ink}"/>`),
    info: ic([[disc(0, 0, 40), IC.blue]], `<path d="${box(-7, -8, 14, 30)}${disc(0, -21, 8)}" fill="${IC.cream}"/>`),
    target: ic([[disc(0, 0, 40), IC.red]], `<path d="${disc(0, 0, 25)}" fill="${IC.cream}"/><path d="${disc(0, 0, 11)}" fill="${IC.red}"/>`),
    sliders: ic([[box(-40, -23, 80, 10) + box(-40, 15, 80, 10), IC.slate], [disc(14, -18, 15), IC.amber], [disc(-14, 20, 15), IC.teal]]),
    roadBuilding: ic([["M-42,22L-10,-10L8,8L-24,40Z", IC.brown], ["M-2,-18L22,-42L42,-22L18,2Z", IC.tan]]),
    yearOfPlenty: ic([[disc(-14, -16, 20), IC.red], [disc(18, -20, 18), IC.gold], ["M-40,-4H40L28,38H-28Z", IC.brown]]),
    monopoly: ic([["M-40,32L-42,-28L-18,-6L0,-40L18,-6L42,-28L40,32Z", "#8A55A8"]], `<path d="${disc(0, 12, 11)}" fill="${IC.gold}"/>`),
    victoryPoint: ic([["M-24,4L-34,42L-12,34L0,46L6,8ZM24,4L34,42L12,34L0,46L-6,8Z", IC.red], [disc(0, -10, 32), IC.gold]], `<path d="${STAR(0, -10, 20)}" fill="${IC.cream}"/>`),
  };
  for (const k of ["wood", "brick", "sheep", "wheat", "ore"]) I[k] = resShape(k);
  return I;
}
/** The sprite icons: the paper set, under the UI's other names too. */
function spriteIcons() {
  const I = paperIcons();
  return { ...I, dice: I.die, vp: I.trophy, history: I.log, largestArmy: I.knight, longestRoad: I.road, tradeRoute: I.road };
}
/** The flat duotone glyphs of the chips and dialogs (src/ui-icons.js, 24-grid): the same cut-outs, scaled. */
const ciSkin = () => Object.fromEntries(Object.entries(paperIcons()).filter(([k]) => ["cards", "devcard", "knight", "road", "trophy", "crown", "die", "bank", "trade", "settlement", "city", "ship", "robber", "island"].includes(k)).map(([k, v]) => [k, `<g transform="translate(12 12) scale(.245)" stroke="none">${v}</g>`]));
/** The outline chrome icons (menus and sheets) that have a paper cut-out too. */
const oiSkin = () => { const I = paperIcons(); return Object.fromEntries(Object.entries({ settings: I.settings, close: I.close, check: I.check, clock: I.clock, book: I.book, bars: I.bars, home: I.home, info: I.info, target: I.target, sliders: I.sliders, history: I.log, dice: I.die }).map(([k, v]) => [k, `<g transform="translate(12 12) scale(.235)" stroke="none">${v}</g>`])); };
/** A paper die: a thick cream card with dark torn-out dots. */
const PIPS = { 1: [[0, 0]], 2: [[-13, -13], [13, 13]], 3: [[-14, -14], [0, 0], [14, 14]], 4: [[-13, -13], [13, -13], [-13, 13], [13, 13]], 5: [[-14, -14], [14, -14], [0, 0], [-14, 14], [14, 14]], 6: [[-13, -15], [13, -15], [-13, 0], [13, 0], [-13, 15], [13, 15]] };
function die(n) {
  const face = torn([[-34, -34], [30, -34], [30, 30], [-34, 30]], 1.6, n + 40, 8);
  return `<path d="${face}" transform="translate(7 9)" fill="${SH}" opacity=".28"/><path d="${face}" transform="translate(5 5)" fill="#B59B6C"/><path d="${face}" fill="#FFFBEF" stroke="#A8906A" stroke-width="2"/>${PIPS[n].map(([x, y]) => `<circle cx="${x - 2}" cy="${y - 2}" r="6.4" fill="${n === 1 ? IC.red : IC.ink}"/>`).join("")}`;
}

const paper = {
  id: "paper",
  chrome: "A", // <html data-theme>: the UI chrome is Sunny Island's; data-board="paper" tints the sea (themes/theme-paper.css)
  name: "Paper",
  mood: "Cut-out paper island: torn coasts, layered sheets, soft shadows.",
  sample: "Aa",
  sampleFont: "Outfit,system-ui,sans-serif",
  fonts: { families: ["Outfit", "Figtree"] },
  paletteDots: ["#52AFC0", "#5C9A55", "#F3C54B", "#DE7C54", "#98A4B6"],
  confettiColors: ["#DE7C54", "#F3C54B", "#52AFC0", "#FFFBEF", "#5C9A55"],
  motion: sunny.motion,
  seatKeys: ["red", "blue", "orange", "green"],
  textColors: TEXT,
  pc: PC,
  setPalette(id) { const a = sunny.setPalette(id), b = applyPalette(id); return a || b; }, // cards and icons are Sunny's
  get paletteId() { return paletteId; },
  palette: P,
  canvasArt: true,
  boardDefs, island, tile, glow, port, tokenStyle,
  get dimFill() { return night() ? "rgba(4,12,18,.5)" : "rgba(30,42,46,.38)"; },
  get seatPaper() { return sunny.seatPaper; },
  get seaColors() { return [P.coast[2], P.coast[1], P.coast[0]]; },
  pieces: { settlement: (c) => (night() ? litWin(home(c)) : home(c)), city: (c) => (night() ? litWin(cityArt(c)) : cityArt(c)), plainSettlement: home, plainCity: cityArt, robber: robberSpec, settlementDy: -2, cityDy: -4 },
  sea: {
    ship: (c) => paperShip(c),
    pirate: pirateSpec(),
    goldTile: () => tile("gold"),
    seaMark: { line: "rgba(255,255,255,.16)", wave: "rgba(240,252,248,.45)" },
    lane: "rgba(255,255,255,.9)",
    chip: { fill: "#F3D27A", ring: "#8A6A2C", ink: "#4A3A12" },
  },
  get road() { return night() ? { shadow: "rgba(0,8,12,.55)", outer: 15, inner: 10.5, hi: 3, trim: 21, rim: "rgba(255,240,205,.7)", rimW: 3 } : { shadow: "rgba(16,26,32,.45)", outer: 15, inner: 10.5, hi: 3, trim: 21, rim: "rgba(255,253,244,.9)", rimW: 3 }; },
  get rim() { return night() ? "rgba(255,240,205,.8)" : "rgba(255,253,244,.92)"; },
  rimW: 4,
  get hint() { return night() ? { halo: "rgba(255,214,140,.35)", fill: "#EDE4CC", ring: "#F0B45C", dot: "#F0B45C" } : { halo: "rgba(255,250,230,.45)", fill: "#FFFBEF", ring: "#D9623E", dot: "#D9623E" }; },
  get confirm() { return night() ? { fill: "#F0B45C", ring: "#1A2A30" } : { fill: "#D9714E", ring: "#FFF9F2" }; },
  robberDx: 46, robberDy: -12, tokenDy: 6,
  get icons() { return { ...sunny.icons, ...spriteIcons() }; },
  get ci() { return ciSkin(); },
  get oi() { return oiSkin(); },
  card, cardBack, avatar: sunny.avatar, avatarTone: sunny.avatarTone, die,
  swatch: () => `<svg viewBox="0 0 36 36"><rect width="36" height="36" fill="${P.coast[0]}"/><path d="M0,15 L9,11 L18,17 L27,10 L36,14 V36 H0Z" fill="${P.coast[2]}"/><path d="M0,23 L10,18 L19,24 L28,19 L36,23 V36 H0Z" fill="#FFFDF4"/><path d="M0,26 L10,21 L19,27 L28,22 L36,26 V36 H0Z" fill="${P.wood[0]}"/></svg>`,
  uiDefs: () => sunny.uiDefs() + boardDefs(), // the card and icon cut-outs use the paper filters
  pipCount,
};

export default paper;
