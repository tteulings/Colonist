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
    core: "#FFFDF4", shadow: ".36", grain: ".3", ink: "#33302B",
    wood: ["#5C9A55", "#2F6B45", "#1F5138", "#7DB368"],
    brick: ["#DE7C54", "#C45A3A", "#A4412C", "#F0A074"],
    sheep: ["#B5D566", "#98C052", "#7FAA42", "#CDE584"],
    wheat: ["#F3C54B", "#E2A62E", "#C8861C", "#FADB7C"],
    ore: ["#98A4B6", "#6F7C93", "#535F77", "#C3CCD8"],
    desert: ["#EAD3A0", "#DCBB7C", "#C49C5E", "#F5E5BE"],
    wool: "#FFFDF6", wool2: "#E4DCC8", face: "#3A332E", trunk: "#7A5236", snow: "#FFFDF6",
    token: { fill: "#FFFBEF", ring: "#FFFFFF", inner: "#E2D2AE", ink: "#33302B", hot: "#BC3A22" },
    pill: "#FFFBEF", pier: ["#8A6440", "#C79A66"],
  },
  night: {
    coast: ["#0F2E45", "#17475C", "#235F6B", "#7FA9A8", "#8F7B55", "#7A6644"],
    core: "#B9C2BC", shadow: ".55", grain: ".34", ink: "#1E2226",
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

/* ---------------------------------------------------------------- paper */
/** A closed path through pts with small random nicks along every edge: a torn sheet. */
function torn(pts, amp, seed, step = 11) {
  const r = rng(seed);
  let d = "";
  pts.forEach(([ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / step)), nx = (by - ay) / L, ny = -(bx - ax) / L;
    for (let k = 0; k < n; k += 1) {
      const t = (k + (k ? (r() - 0.5) * 0.6 : 0)) / n, o = k ? (r() - 0.5) * 2 * amp : 0;
      d += (d ? "L" : "M") + f(ax + (bx - ax) * t + nx * o) + "," + f(ay + (by - ay) * t + ny * o);
    }
  });
  return d + "Z";
}
const corners = (cx, cy, r) => Array.from({ length: 6 }, (_, i) => { const a = ((60 * i - 30) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
/** One cut-out: its drop shadow (two offset copies, cheap), then the sheet. */
const cut = (d, fill, dx = 2, dy = 3.4) => `<path d="${d}" transform="translate(${dx * 1.5} ${dy * 1.5})" fill="#152026" opacity="${f(P.shadow * 0.35)}"/><path d="${d}" transform="translate(${f(dx * 0.7)} ${f(dy * 0.7)})" fill="#152026" opacity="${f(P.shadow * 0.75)}"/><path d="${d}" fill="${fill}"/>`;
/** A torn strip across the whole tile from height y down, with its white core along the tear. */
function sheet(y, lift, fill, seed) {
  const r = rng(seed), pts = [];
  for (let x = -104; x <= 104; x += 13) pts.push([x, y - lift * Math.sin(((x + 104) / 208) * Math.PI * (1 + (seed % 3) * 0.5)) + (r() - 0.5) * 6]);
  const top = pts.map(([x, py]) => `${f(x)},${f(py)}`).join("L");
  const d = `M${top}L104,110L-104,110Z`;
  return `<path d="${d}" transform="translate(1 -5)" fill="#152026" opacity="${f(P.shadow * 0.5)}"/><path d="${d}" transform="translate(0 -2.4)" fill="${P.core}" opacity=".9"/><path d="${d}" fill="${fill}"/>`;
}

/* ---------------------------------------------------------------- motifs (flat cut shapes) */
function pine(x, y, s, c) {
  const d = `M${f(x)},${f(y - 34 * s)}L${f(x + 11 * s)},${f(y - 17 * s)}L${f(x + 6 * s)},${f(y - 17 * s)}L${f(x + 15 * s)},${f(y - 2 * s)}L${f(x + 8 * s)},${f(y - 2 * s)}L${f(x + 18 * s)},${f(y + 13 * s)}L${f(x - 18 * s)},${f(y + 13 * s)}L${f(x - 8 * s)},${f(y - 2 * s)}L${f(x - 15 * s)},${f(y - 2 * s)}L${f(x - 6 * s)},${f(y - 17 * s)}L${f(x - 11 * s)},${f(y - 17 * s)}Z`;
  return `<path d="M${f(x - 3 * s)},${f(y + 12 * s)}h${f(6 * s)}v${f(9 * s)}h${f(-6 * s)}Z" fill="${P.trunk}"/>${cut(d, c)}<path d="M${f(x)},${f(y - 34 * s)}L${f(x - 11 * s)},${f(y - 17 * s)}L${f(x - 6 * s)},${f(y - 17 * s)}L${f(x - 15 * s)},${f(y - 2 * s)}L${f(x - 8 * s)},${f(y - 2 * s)}L${f(x - 18 * s)},${f(y + 13 * s)}L${f(x)},${f(y + 13 * s)}Z" fill="#FFF" opacity=".12"/>`;
}
function sheep(x, y, s, flip = 1) {
  const c = [[-13, 0, 9], [-5, -7, 11], [8, -6, 10], [14, 1, 8], [5, 5, 10], [-6, 5, 10], [0, 0, 12]];
  const body = (fill, dx = 0, dy = 0) => `<g fill="${fill}" transform="translate(${dx} ${dy})">${c.map(([a, b, r]) => `<circle cx="${a}" cy="${b}" r="${r}"/>`).join("")}</g>`;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * flip)} ${f(s)})"><path d="M-10,8v11M-3,9v11M6,9v11M12,7v11" stroke="${P.face}" stroke-width="3.6"/><g opacity="${f(P.shadow * 0.9)}">${body("#152026", 3, 4)}</g>${body(P.wool)}<ellipse cx="19" cy="-5" rx="8" ry="10" fill="${P.face}" transform="rotate(-18 19 -5)"/><ellipse cx="13" cy="-11" rx="6" ry="3" fill="${P.face}" transform="rotate(25 13 -11)"/><circle cx="21" cy="-7" r="1.7" fill="${P.wool}"/></g>`;
}
function ear(x, y, s, rot) {
  const grain = (gx, gy, a) => `<ellipse cx="${gx}" cy="${gy}" rx="4.2" ry="8" transform="rotate(${a} ${gx} ${gy})"/>`;
  const g = grain(0, -30, 0) + grain(-6, -20, -32) + grain(6, -20, 32) + grain(-6, -8, -32) + grain(6, -8, 32);
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${s})"><path d="M0,22V-22" stroke="${P.wheat[2]}" stroke-width="3.2"/><g fill="#152026" opacity="${f(P.shadow * 0.8)}" transform="translate(2.5 3.5)">${g}</g><g fill="${night() ? "#E0C478" : "#FFF0B0"}" stroke="${P.wheat[2]}" stroke-width="1.4">${g}</g></g>`;
}
function peak(x, y, w, h, c) {
  const d = `M${f(x - w)},${f(y)}L${f(x - w * 0.12)},${f(y - h)}L${f(x + w * 0.1)},${f(y - h * 0.94)}L${f(x + w)},${f(y)}Z`;
  const cap = `M${f(x - w * 0.12)},${f(y - h)}L${f(x + w * 0.1)},${f(y - h * 0.94)}L${f(x + w * 0.42)},${f(y - h * 0.58)}L${f(x + w * 0.2)},${f(y - h * 0.66)}L${f(x + w * 0.02)},${f(y - h * 0.52)}L${f(x - w * 0.18)},${f(y - h * 0.67)}L${f(x - w * 0.43)},${f(y - h * 0.62)}Z`;
  return `${cut(d, c, 3, 3)}<path d="M${f(x - w * 0.12)},${f(y - h)}L${f(x + w * 0.1)},${f(y - h * 0.94)}L${f(x + w)},${f(y)}L${f(x + w * 0.2)},${f(y)}Z" fill="#101828" opacity=".2"/><path d="${cap}" fill="${P.snow}"/>`;
}
function bricks(x, y, s) {
  const one = (bx, by) => cut(`M${bx},${by}h22v12h-22Z`, P.brick[3], 1.5, 2.2) + `<path d="M${bx + 1.5},${by + 2}h19" stroke="#FFF" stroke-opacity=".35" stroke-width="2"/>`;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">${one(-24, 0)}${one(1, 0)}${one(-12, -13.5)}</g>`;
}
const cactus = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${cut("M-5,18V-20Q-5,-27 0,-27Q5,-27 5,-20V-2H10V-12Q10,-16 13.5,-16Q17,-16 17,-12V5H5V18ZM-5,4H-17V-7Q-17,-11 -13.5,-11Q-10,-11 -10,-7V-3H-5Z", night() ? "#557A58" : "#6E9B62")}</g>`;

// every motif stays in the ring outside the number disc (centre 0,6, radius about 38)
const SCN = {
  wood: () => sheet(-30, 7, P.wood[3], 11) + pine(-28, -50, 0.92, P.wood[1]) + pine(8, -62, 1.05, P.wood[2]) + pine(40, -42, 0.9, P.wood[1]) + sheet(38, 9, P.wood[1], 12) + pine(-57, 6, 0.95, P.wood[2]) + pine(60, 12, 0.95, P.wood[2]) + pine(-33, 54, 0.95, P.wood[2]) + pine(2, 68, 0.8, P.wood[3]) + pine(34, 54, 0.92, P.wood[2]),
  brick: () => sheet(-34, 16, P.brick[1], 22) + bricks(-22, -55, 1.15) + bricks(30, -47, 0.95) + sheet(38, 8, P.brick[2], 23) + sheet(60, -6, P.brick[1], 25) + bricks(-42, 56, 1.05) + bricks(22, 62, 1.2),
  sheep: () => sheet(-28, 12, P.sheep[1], 31) + sheep(-24, -55, 0.95) + sheep(34, -46, 0.8, -1) + sheet(36, 8, P.sheep[2], 33) + sheep(-36, 55, 0.9) + sheep(31, 58, 1.02, -1),
  wheat: () => sheet(-36, 6, P.wheat[1], 41) + ear(-42, -44, 0.95, -14) + ear(-16, -55, 1.02, -5) + ear(12, -55, 1.02, 5) + ear(40, -45, 0.95, 14) + sheet(30, 10, P.wheat[2], 43) + sheet(52, -5, P.wheat[1], 45) + ear(-48, 40, 0.9, -12) + ear(-22, 62, 1, -6) + ear(5, 67, 1, 0) + ear(32, 60, 1, 8) + ear(55, 39, 0.9, 14),
  ore: () => peak(-31, -26, 34, 46, P.ore[1]) + peak(30, -28, 30, 37, P.ore[1]) + peak(3, -30, 36, 60, P.ore[2]) + sheet(38, 10, P.ore[1], 52) + peak(-36, 76, 30, 34, P.ore[2]) + peak(30, 78, 34, 40, P.ore[2]) + sheet(70, 4, P.ore[2], 53),
  desert: () => `<circle cx="31" cy="-52" r="15" fill="${night() ? "#E8E2C8" : "#F0A93C"}"/>` + sheet(-22, 12, P.desert[1], 61) + cactus(-34, -38, 1) + sheet(34, 10, P.desert[2], 62) + sheet(56, -8, P.desert[1], 64) + cactus(44, 50, 0.72),
};
const BASE = (t) => P[t] || P.wheat;

/* ---------------------------------------------------------------- board layers */
const HEX_D = () => torn(corners(0, 0, 95), 1.5, 5);
const boardDefs = () => `<clipPath id="p-hex"><path d="${torn(corners(0, 0, 91.6), 1.5, 9)}"/></clipPath>
  <filter id="p-grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".32" numOctaves="3" seed="4" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .22  0 0 0 0 .16  0 0 0 0 .1  -3.2 0 0 0 1.55" result="dk"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 .94  3.2 0 0 0 -1.75" result="lt"/><feMerge result="m"><feMergeNode in="dk"/><feMergeNode in="lt"/></feMerge><feComposite in="m" in2="SourceAlpha" operator="in"/></filter>
  <filter id="p-tear" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="8"/><feDisplacementMap in="SourceGraphic" scale="13" xChannelSelector="R" yChannelSelector="G"/></filter>
  <filter id="p-wave" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".014" numOctaves="2" seed="21"/><feDisplacementMap in="SourceGraphic" scale="34" xChannelSelector="R" yChannelSelector="G"/></filter>
  <filter id="p-soft" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="4"/></filter>
  <filter id="p-shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="2.5" dy="4" stdDeviation="2.2" flood-color="#14222A" flood-opacity=".42"/></filter>
  <filter id="p-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>`;

/** The coast: a stack of torn sheets over the sea, each casting a shadow on the one below. */
function island(centers) {
  const u = (grow) => centers.map((h) => hexPath(h.x, h.y, 100 + grow)).join(" ");
  const layer = (grow, fill, core, wave) => {
    const d = u(grow), body = (c, extra = "") => `<path d="${d}" fill="${c}" stroke="${c}" stroke-width="${wave ? 24 : 10}" stroke-linejoin="round"${extra}/>`;
    const t = wave ? "p-wave" : "p-tear";
    return `<g filter="url(#p-soft)" opacity="${f(P.shadow * 1.25)}" transform="translate(5 9)"><g filter="url(#${t})">${body("#0C2230")}</g></g>
      ${core ? `<g filter="url(#${t})" transform="translate(-1.5 -3)">${body(P.core)}</g>` : ""}<g filter="url(#${t})">${body(fill)}</g>
      <g filter="url(#${t})"><g filter="url(#p-grain)" opacity="${P.grain}">${body("#000")}</g></g>`;
  };
  const [c0, c1, c2, c3, c4, c5] = P.coast;
  return layer(74, c0, true, true) + layer(52, c1, true, true) + layer(33, c2, true, true) + layer(20, c3, false) + layer(13, c4, false) + layer(2, c5, false);
}
function tile(t) {
  const b = BASE(t), d = HEX_D();
  return `${cut(d, P.core, 1.8, 3)}<g clip-path="url(#p-hex)"><rect x="-103" y="-103" width="206" height="206" fill="${b[0]}"/>${(SCN[t] || (() => sheet(-20, 10, b[1], 71) + sheet(38, 8, b[2], 72)))()}<rect x="-103" y="-103" width="206" height="206" filter="url(#p-grain)" opacity="${P.grain}"/></g>`;
}
const glow = () => `<path d="${hexPath(0, 0, 95)}" fill="none" stroke="#FFF2A8" stroke-width="16" filter="url(#p-glow)"/><path d="${hexPath(0, 0, 91)}" fill="#FFF6C8" opacity=".18" stroke="#FFFDF0" stroke-width="5"/>`;

/* ---------------------------------------------------------------- harbours: a paper label, plank strips, a folded boat */
const TONE = { wood: "#2F7A46", brick: "#C8552F", sheep: "#74A82C", wheat: "#D8940F", ore: "#66758F" };
const MINI = {
  wood: () => pine(0, 12, 1.15, P.wood[1]),
  brick: () => bricks(1, 4, 1.5),
  sheep: () => sheep(-2, 0, 1.3),
  wheat: () => ear(-9, 8, 0.85, -16) + ear(9, 8, 0.85, 16) + ear(0, 9, 0.95, 0),
  ore: () => peak(-10, 24, 24, 34, P.ore[1]) + peak(10, 24, 26, 46, P.ore[2]),
};
const boat = (sh, flip) => `<g transform="translate(${f(sh.x)} ${f(sh.y + 13 * sh.scale)}) scale(${f(flip * sh.scale)} ${f(sh.scale)})" filter="url(#p-shadow)"><path d="M-1,-40L22,-3H-1Z" fill="${night() ? "#D6D2C2" : "#FFFBEF"}"/><path d="M-5,-30L-19,-3H-5Z" fill="#E8694A"/><path d="M-3,-40V2" stroke="#6A4A30" stroke-width="2"/><path d="M-28,1H28L17,15H-18Z" fill="#B07B4C"/><path d="M-28,1H28L24,6H-25Z" fill="#D19D68"/></g>`;
function port(p) {
  const q = p.badge, s = p.s || 1, tone = p.res ? TONE[p.res] : "#8A7B62";
  const pier = (pr) => { const d = pierD(pr); return `<path d="${d}" fill="none" stroke="${P.pier[0]}" stroke-width="${f(7 * s)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${P.pier[1]}" stroke-width="${f(3.6 * s)}" stroke-dasharray="${f(5 * s)} ${f(2 * s)}" stroke-linejoin="round"/>`; };
  const R = (fill, extra = "", grow = 0) => `<rect x="${f(q.x - q.w / 2 - grow)}" y="${f(q.y - q.h / 2 - grow)}" width="${f(q.w + 2 * grow)}" height="${f(q.h + 2 * grow)}" rx="${f(5 * s)}" fill="${fill}" ${extra}/>`;
  const ic = q.icon;
  const svg = `<g><g filter="url(#p-shadow)">${p.piers.map(pier).join("")}</g>${q.ship && !p.noBoat ? boat(q.ship, q.ship.flip) : ""}
    ${R(P.pill, 'filter="url(#p-shadow)"')}${R("none", `stroke="${tone}" stroke-width="${f(2.6 * s)}"`, -1.3 * s)}
    ${ic ? `<g transform="translate(${f(ic.x)} ${f(ic.y)}) scale(${+(ic.size / 52).toFixed(4)})">${MINI[p.res]()}</g>` : ""}</g>`;
  return { svg, labels: [{ x: q.text.x, y: q.text.y, text: p.ratio, size: q.text.size, color: P.token.ink, weight: 800 }], tick: { fill: tone, line: "rgba(40,30,20,.65)" } };
}

/* ---------------------------------------------------------------- pieces: cut card, offset shadow, one highlight */
const SH = "#101A20";
const home = (c) => [
  { d: "M-14,19 H22 V0 L5,-18 L-14,0Z", fill: SH, op: 0.38, shadow: true },
  { d: "M-16,16 V-4 L0,-20 L16,-4 V16Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { d: "M-20,-3 L0,-23 L20,-3 L15,2 L0,-13 L-15,2Z", fill: c.dark, stroke: c.line, sw: 2.2, body: true },
  { d: "M-17,-4.5 L0,-21 L2,-19 L-14,-2.5Z", fill: c.light, op: 0.9 },
  { d: "M-5,16 V5 H5 V16Z", fill: "#FFF8E6", stroke: c.line, sw: 1.2 },
];
const cityArt = (c) => [
  { d: "M-24,22 H33 V-8 L18,-24 L4,-10 V4 H-24Z", fill: SH, op: 0.38, shadow: true },
  { d: "M-29,18 V1 H0 V18Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { d: "M-31,2 L-25,-7 H1 V2Z", fill: c.dark, stroke: c.line, sw: 2.2, body: true },
  { d: "M-2,18 V-17 L13,-31 L28,-17 V18Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { d: "M-5,-16 L13,-34 L31,-16 L27,-12 L13,-25 L-1,-12Z", fill: c.dark, stroke: c.line, sw: 2.2, body: true },
  { d: "M-2,-18 L13,-32 L15,-30 L1,-16Z", fill: c.light, op: 0.9 },
  { d: "M7,-10 h12 v9 h-12Z M9,6 h8 v12 h-8Z M-23,6 h7 v7 h-7Z M-12,6 h7 v7 h-7Z", fill: "#FFF8E6", stroke: c.line, sw: 1.2 },
];
const litWin = (spec) => spec.map((s) => (s.fill === "#FFF8E6" ? { ...s, fill: "#FFD27A" } : s));
const robberSpec = [
  { d: "M-11,35 Q-13,14 -4,4 Q-9,-2 -8,-12 Q-6,-28 4,-28 Q14,-28 16,-12 Q17,-2 12,4 Q21,14 19,35Z", fill: SH, op: 0.38, shadow: true },
  { d: "M-15,32 Q-17,10 -8,0 Q-14,-6 -12,-16 Q-9,-32 0,-32 Q9,-32 12,-16 Q14,-6 8,0 Q17,10 15,32Z", fill: "#454B52", stroke: "#F6F1E2", sw: 2.4, body: true },
  { d: "M-10,-14 H10 L8,-6 Q0,-3 -8,-6Z", fill: "#1B1F24" },
  { el: "circle", cx: -4, cy: -10, r: 1.7, fill: "#FFF4D8" },
  { el: "circle", cx: 4, cy: -10, r: 1.7, fill: "#FFF4D8" },
  { d: "M-13,32 Q-12,16 -6,8 L0,12 L6,8 Q12,16 13,32Z", fill: "#2C3137" },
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
