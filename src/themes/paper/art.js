// THEME "Paper" (NL "Papier"): a paper cut-out island. Stacked sheets of coloured paper with torn edges (the white paper
// core shows along each tear), a soft shadow under every layer, a light paper grain and flat resource motifs. All art is
// SVG made here; the UI chrome, cards, icons, dice and portraits are Sunny Island's (chrome: "A"), only the board differs.
import { f, rng, hexPath, pipCount, pierD } from "../art-util.js";
import sunny from "../sunny/art.js";
import { shipSpec, pirateSpec } from "../../seafarers/art.js";
import { SEAT_PC_DAY, SEAT_PC_NIGHT, SEAT_TEXT_DAY, SEAT_TEXT_NIGHT, seatSet } from "../seats.js";

const PALETTES = {
  light: {
    // sea sheets from deep to shallow, then foam and two sand sheets
    coast: ["#2F86A3", "#52AFC0", "#96D6CF", "#FBF8EE", "#E9CC8F", "#D7AE6C"],
    core: "#FFFDF4", shadow: ".34", grain: ".24", ink: "#33302B",
    wood: ["#86B865", "#2F6E45", "#1E5236", "#A6CD7E"],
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
    core: "#B9C2BC", shadow: ".55", grain: ".24", ink: "#1E2226",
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
    const py = y - lift * Math.sin(((x + 104) / 208) * Math.PI * (1 + (seed % 3) * 0.5)) + (r() - 0.5) * 6.5;
    top.push(`${f(x)},${f(py)}`);
    core.push(`${f(x + (r() - 0.5) * 4)},${f(py - 2 - r() * 4.5)}`);
  }
  const d = `M${top.join("L")}L104,110L-104,110Z`, c = `M${core.join("L")}L104,110L-104,110Z`;
  return `<path d="${c}" transform="translate(2 -3)" fill="${SH}" opacity="${f(P.shadow * 0.7)}"/><path d="${c}" fill="${P.core}" opacity=".95"/><path d="${d}" fill="${fill}"/>`;
}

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
const SCN = {
  wood: () => sheet(-26, 7, P.wood[3], 11) + pine(-24, -30, 1.02, P.wood[1]) + pine(22, -34, 0.94, P.wood[2]) + sheet(46, 9, P.wood[0], 12) + pine(-56, 34, 0.94, P.wood[2]) + pine(56, 36, 0.98, P.wood[1]),
  brick: () => sheet(-30, 10, P.brick[2], 22) + kiln(-9, -32, 1.04) + sheet(46, 9, P.brick[1], 23) + bricks(-30, 70, 1.12) + bricks(33, 69, 1),
  sheep: () => sheet(-24, 10, P.sheep[1], 31) + sheep(-17, -37, 1.12) + sheet(43, 8, P.sheep[2], 33) + sheep(-31, 68, 0.98) + sheep(34, 70, 0.98, -1),
  wheat: () => sheet(-28, 6, P.wheat[2], 41) + tuft(-27, -32, 1.02) + tuft(20, -35, 1.1) + sheet(42, 10, P.wheat[1], 43) + tuft(-54, 34, 0.9) + tuft(54, 34, 0.9) + tuft(2, 79, 0.82),
  ore: () => peak(-25, -28, 0.94, P.ore[1], 34, 56) + peak(19, -27, 1.04, P.ore[2], 36, 60) + sheet(44, 10, P.ore[3], 52) + peak(-28, 72, 0.82, P.ore[2], 33, 40) + peak(28, 75, 0.86, P.ore[1], 33, 40),
  desert: () => sheet(-22, 14, P.desert[1], 61) + cactus(-26, -31, 0.98) + peak(28, -30, 0.72, P.desert[2], 40, 36).replace(new RegExp(P.snow, "g"), P.desert[3]) + sheet(42, 10, P.desert[2], 62) + sheet(64, -8, P.desert[1], 64) + cactus(30, 74, 0.64),
};
const BASE = (t) => P[t] || P.wheat;

/* ---------------------------------------------------------------- board layers */
const tear = (id, seed, freq, scale) => `<filter id="${id}" x="-12%" y="-12%" width="124%" height="124%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/></filter>`;
const boardDefs = () => `<clipPath id="p-hex"><path d="${torn(corners(0, 0, 90), 2.4, 9)}"/></clipPath>
  <filter id="p-grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".3" numOctaves="3" seed="4" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .22  0 0 0 0 .15  0 0 0 0 .08  -5 0 0 0 2.45" result="dk"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 .99  0 0 0 0 .92  5 0 0 0 -2.7" result="lt"/><feMerge result="m"><feMergeNode in="dk"/><feMergeNode in="lt"/></feMerge><feComposite in="m" in2="SourceAlpha" operator="in"/></filter>
  ${tear("p-tear", 8, ".035", 14)}${tear("p-fine", 15, ".11", 7)}${tear("p-wave", 21, ".017", 34)}
  <filter id="p-pop" x="-30%" y="-30%" width="170%" height="170%" color-interpolation-filters="sRGB"><feMorphology in="SourceAlpha" operator="dilate" radius="2.4" result="m"/><feFlood flood-color="${P.core}"/><feComposite in2="m" operator="in" result="rim"/><feDropShadow in="rim" dx="2.5" dy="3" stdDeviation="1.2" flood-color="#14222A" flood-opacity=".4" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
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
      <g filter="url(#p-fine)" transform="translate(-1 -2)"><g filter="url(#${t})"><path d="${d}" fill="${P.core}" stroke="${P.core}" stroke-width="${sw + 4}" stroke-linejoin="round"/></g></g><g filter="url(#${t})" transform="translate(0 1)">${body(d, fill)}</g>
      <g filter="url(#${t})"><g filter="url(#p-grain)" opacity="${P.grain}">${body(d, "#000")}</g></g>`;
  };
  const [c0, c1, c2, c3, c4, c5] = P.coast;
  return layer(70, 9, c0, "p-wave", 26) + layer(47, 9, c1, "p-wave", 24) + layer(29, 8, c2, "p-wave", 20) + layer(17, 3, c3, "p-tear", 9) + layer(8, 7, c4, "p-tear", 9) + layer(0, 9, c5, "p-tear", 8);
}
/** A tile: a thick torn card slab (side wall below), a ragged white core and the scene on top. */
function tile(t) {
  const b = BASE(t), top = torn(corners(0, 0, 92), 2.6, 5), core = torn(corners(0, -0.5, 94.8), 3.2, 13);
  let wall = "";
  for (let y = 8; y > 0; y -= 2) wall += `<path d="${top}" transform="translate(0 ${y})" fill="${b[2]}"/>`;
  return `<path d="${top}" transform="translate(4 10)" fill="${SH}" opacity="${f(P.shadow * 0.8)}"/>${wall}<g opacity=".34">${wall.replace(new RegExp(b[2], "g"), "#0A1416")}</g><path d="${core}" fill="${P.core}"/><g clip-path="url(#p-hex)"><rect x="-103" y="-103" width="206" height="206" fill="${b[0]}"/>${(SCN[t] || (() => sheet(-20, 10, b[1], 71) + sheet(38, 8, b[2], 72)))()}<rect x="-103" y="-103" width="206" height="206" filter="url(#p-grain)" opacity="${P.grain}"/>${fibres(t.length * 97 + t.charCodeAt(0), 34, -92, -92, 184, 184)}</g>`;
}
const glow = () => `<path d="${hexPath(0, 0, 93)}" fill="none" stroke="#FFF2A8" stroke-width="16" filter="url(#p-glow)"/><path d="${hexPath(0, 0, 89)}" fill="#FFF6C8" opacity=".18" stroke="#FFFDF0" stroke-width="5"/>`;

/* ---------------------------------------------------------------- harbours: a paper label, plank strips, a folded boat */
const TONE = { wood: "#2F7A46", brick: "#C8552F", sheep: "#74A82C", wheat: "#D8940F", ore: "#66758F" };
const MINI = {
  wood: () => pine(-3, 21, 0.62, P.wood[1]),
  brick: () => bricks(-2, 16, 1.03),
  sheep: () => sheep(-3, 19, 0.86),
  wheat: () => tuft(0, 22, 0.69),
  ore: () => peak(-9, 18, 0.62, P.ore[1], 26, 44) + peak(9, 20, 0.71, P.ore[2], 28, 52),
};
const boat = (sh, flip) => `<g transform="translate(${f(sh.x)} ${f(sh.y + 13 * sh.scale)}) scale(${f(flip * sh.scale)} ${f(sh.scale)})" filter="url(#p-shadow)"><path d="M-1,-40L22,-3H-1Z" fill="${night() ? "#D6D2C2" : "#FFFBEF"}"/><path d="M-5,-30L-19,-3H-5Z" fill="#E8694A"/><path d="M-3,-40V2" stroke="#6A4A30" stroke-width="2"/><path d="M-28,1H28L17,15H-18Z" fill="#B07B4C"/><path d="M-28,1H28L24,6H-25Z" fill="#D19D68"/></g>`;
function port(p) {
  const q = p.badge, s = p.s || 1, tone = p.res ? TONE[p.res] : "#8A7B62";
  const pier = (pr) => { const d = pierD(pr); return `<path d="${d}" fill="none" stroke="${P.pier[0]}" stroke-width="${f(7 * s)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${P.pier[1]}" stroke-width="${f(3.6 * s)}" stroke-dasharray="${f(5 * s)} ${f(2 * s)}" stroke-linejoin="round"/>`; };
  const R = (fill, extra = "", grow = 0) => `<rect x="${f(q.x - q.w / 2 - grow)}" y="${f(q.y - q.h / 2 - grow)}" width="${f(q.w + 2 * grow)}" height="${f(q.h + 2 * grow)}" rx="${f(5 * s)}" fill="${fill}" ${extra}/>`;
  const ic = q.icon;
  const svg = `<g><g filter="url(#p-shadow)">${p.piers.map(pier).join("")}</g>${q.ship && !p.noBoat ? boat(q.ship, q.ship.flip) : ""}
    <g filter="url(#p-shadow)">${R("#B59B6C", `transform="translate(0 ${f(3 * s)})"`)}${R(P.pill)}</g>${R("none", `stroke="${tone}" stroke-width="${f(2.6 * s)}"`, -1.3 * s)}
    ${ic ? `<g transform="translate(${f(ic.x)} ${f(ic.y)}) scale(${+(ic.size / 52).toFixed(4)})">${MINI[p.res]()}</g>` : ""}</g>`;
  return { svg, labels: [{ x: q.text.x, y: q.text.y, text: p.ratio, size: q.text.size, color: P.token.ink, weight: 800 }], tick: { fill: tone, line: "rgba(40,30,20,.65)" } };
}

/* ---------------------------------------------------------------- pieces: folded card models with a lit left, a shaded right and a cast shadow */
const WIN = "#FFF8E6";
const home = (c) => [
  { d: "M-14,16 L14,16 L34,21 L32,10 L13,2Z", fill: SH, op: 0.36, shadow: true },
  { d: "M5,17 V-4 L17,-10 V11Z", fill: c.dark, stroke: c.line, sw: 2.2, body: true },
  { d: "M-17,17 V-4 L-6,-19 L5,-4 V17Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { d: "M-6,-21 L6,-27 L20,-9 L8,-3Z", fill: c.light, stroke: c.line, sw: 2.2, body: true },
  { d: "M-20,-3 L-6,-21 L8,-3 L4,0 L-6,-14 L-16,0Z", fill: c.base, stroke: c.line, sw: 1.6, body: true },
  { d: "M-10,17 V6 H-2 V17Z", fill: WIN, stroke: c.line, sw: 1.2 },
];
const cityArt = (c) => [
  { d: "M-26,19 L22,19 L46,24 L44,8 L22,-4Z", fill: SH, op: 0.36, shadow: true },
  { d: "M-29,19 V2 H-2 V19Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { d: "M-31,3 L-22,-6 H3 L-2,3Z", fill: c.light, stroke: c.line, sw: 2.2, body: true },
  { d: "M16,19 V-14 L29,-20 V12Z", fill: c.dark, stroke: c.line, sw: 2.2, body: true },
  { d: "M-4,19 V-14 L6,-30 L16,-14 V19Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { d: "M6,-32 L19,-38 L32,-19 L19,-13Z", fill: c.light, stroke: c.line, sw: 2.2, body: true },
  { d: "M-7,-13 L6,-32 L19,-13 L15,-10 L6,-25 L-3,-10Z", fill: c.base, stroke: c.line, sw: 1.6, body: true },
  { d: "M2,-12 h8 v8 h-8Z M2,7 h8 v12 h-8Z M-23,7 h7 v7 h-7Z M-13,7 h7 v7 h-7Z", fill: WIN, stroke: c.line, sw: 1.2 },
];
const litWin = (spec) => spec.map((s) => (s.fill === WIN ? { ...s, fill: "#FFD27A" } : s));
const robberSpec = [
  { d: "M-10,32 L14,32 L40,36 L38,24 L14,18Z", fill: SH, op: 0.36, shadow: true },
  { d: "M-16,32 Q-17,10 -8,0 Q-15,-7 -12,-18 Q-9,-33 0,-33 Q9,-33 12,-18 Q15,-7 8,0 Q17,10 16,32Z", fill: "#50575F", stroke: "#F6F1E2", sw: 2.6, body: true },
  { d: "M0,-33 Q9,-33 12,-18 Q15,-7 8,0 Q17,10 16,32 L2,32 L5,0 L1,-14Z", fill: "#2C3137" },
  { d: "M-10,-15 H10 L8,-7 Q0,-4 -8,-7Z", fill: "#14171B" },
  { el: "circle", cx: -4, cy: -11, r: 1.9, fill: "#FFF4D8" },
  { el: "circle", cx: 4, cy: -11, r: 1.9, fill: "#FFF4D8" },
];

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
    ship: (c) => shipSpec(c, { sail: "#FFFBEF", sail2: "#EFE4C8" }),
    pirate: pirateSpec(),
    goldTile: () => tile("gold"),
    seaMark: { line: "rgba(255,255,255,.16)", wave: "rgba(240,252,248,.45)" },
    lane: "rgba(255,255,255,.9)",
    chip: { fill: "#F3D27A", ring: "#8A6A2C", ink: "#4A3A12" },
  },
  get road() { return night() ? { shadow: "rgba(0,8,12,.55)", outer: 14, inner: 10, hi: 2.2, trim: 21, rim: "rgba(255,240,205,.7)", rimW: 3 } : { shadow: "rgba(16,26,32,.4)", outer: 14, inner: 10, hi: 2.2, trim: 21, rim: "rgba(255,253,244,.9)", rimW: 3 }; },
  get rim() { return night() ? "rgba(255,240,205,.8)" : "rgba(255,253,244,.92)"; },
  rimW: 4,
  get hint() { return night() ? { halo: "rgba(255,214,140,.35)", fill: "#EDE4CC", ring: "#F0B45C", dot: "#F0B45C" } : { halo: "rgba(255,250,230,.45)", fill: "#FFFBEF", ring: "#D9623E", dot: "#D9623E" }; },
  get confirm() { return night() ? { fill: "#F0B45C", ring: "#1A2A30" } : { fill: "#D9714E", ring: "#FFF9F2" }; },
  robberDx: 46, robberDy: -12, tokenDy: 6,
  get icons() { return sunny.icons; },
  card: sunny.card, cardBack: sunny.cardBack, avatar: sunny.avatar, avatarTone: sunny.avatarTone, die: sunny.die,
  swatch: () => `<svg viewBox="0 0 36 36"><rect width="36" height="36" fill="${P.coast[0]}"/><path d="M0,15 L9,11 L18,17 L27,10 L36,14 V36 H0Z" fill="${P.coast[2]}"/><path d="M0,23 L10,18 L19,24 L28,19 L36,23 V36 H0Z" fill="#FFFDF4"/><path d="M0,26 L10,21 L19,27 L28,22 L36,26 V36 H0Z" fill="${P.wood[0]}"/></svg>`,
  uiDefs: () => sunny.uiDefs(),
  pipCount,
};

export default paper;
