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
    wood: ["#3F7A48", "#1F4E30", "#2C5A35"],
    brick: ["#D4734E", "#A23E2A", "#A8523A"],
    sheep: ["#A9CD6A", "#F6F8E2", "#83A94C"],
    wheat: ["#EFBE45", "#B87A12", "#C4922A"],
    ore: ["#929DB1", "#4D5975", "#69748C"],
    gold: ["#FFD91F", "#FFF08A", "#C28F00"],
    desert: ["#E7CD97", "#EFA53A", "#C2A46A"],
    token: { fill: "#FFFBEF", ring: "#FFFFFF", inner: "#E2D2AE", ink: "#33302B", hot: "#BC3A22" },
    pill: "#FFFBEF", pier: ["#8A6440", "#C79A66"],
  },
  night: {
    coast: ["#0F2E45", "#17475C", "#235F6B", "#7FA9A8", "#8F7B55", "#7A6644"],
    core: "#B9C2BC", shadow: ".55", grain: ".36", ink: "#1E2226",
    wood: ["#2F5A3C", "#18382A", "#1F4030"],
    brick: ["#995441", "#6E3025", "#733C2F"],
    sheep: ["#86A45A", "#D8DEC0", "#678045"],
    wheat: ["#B39245", "#7A5718", "#8A6E30"],
    ore: ["#69748C", "#353E58", "#4C556C"],
    gold: ["#DDB016", "#F3D85C", "#8F6C00"],
    desert: ["#A8936A", "#B88238", "#83714F"],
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
const tornDisc = (r, amp, seed) => torn(Array.from({ length: 12 }, (_, i) => [r * Math.cos((i * Math.PI) / 6), r * Math.sin((i * Math.PI) / 6)]), amp, seed, 6);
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
  tokenStyle.torn = [[tornDisc(29, 2.4, 31), P.core], [tornDisc(24, 2, 47), k === "night" ? P.token.fill : "#F4E7C8"]];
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

/* ---------------------------------------------------------------- motifs: no drawings, just torn scraps of paper. The colour
   of the tile says what it is; one rough shape confirms it (and keeps wood and wool apart without colour). */
const oval = (rx, ry, n = 9) => Array.from({ length: n }, (_, i) => [rx * Math.cos((i * 2 * Math.PI) / n), ry * Math.sin((i * 2 * Math.PI) / n)]);
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const SHAPES = {
  wood: [[[0, -40], [43, 32], [-43, 32]]], // one triangle
  sheep: [oval(46, 31)], // one round wad
  brick: [rect(-46, 3, 44, 29), rect(3, 3, 44, 29), rect(-22, -32, 44, 29)], // three blocks
  wheat: [[[-12, 37], [-44, -26], [-26, -36], [0, 34]], [[-10, 37], [-9, -42], [9, -42], [10, 37]], [[0, 34], [26, -36], [44, -26], [12, 37]]], // three strips
  ore: [[[-45, 30], [-32, -10], [-8, -34], [20, -22], [45, 30]]], // one angular lump
  desert: [oval(28, 28)],
  gold: [[[-43, 12], [-30, -13], [-7, -25], [17, -19], [43, 4], [30, 23], [-22, 25]]], // a nugget
};
/** A part's ragged colour sheet, and the wider torn white core under it. */
function scrapPaths(pts, amp, seed, rim, step = 8) {
  const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
  const out = pts.map(([x, y]) => { const L = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / L) * rim, y + ((y - cy) / L) * rim]; });
  return [torn(out, amp * 1.25, seed + 7, step), torn(pts, amp, seed, step)];
}
function scraps(k, fill, x = 0, y = 0, s = 1) {
  const body = SHAPES[k].map((pts, i) => {
    const [core, top] = scrapPaths(pts, 2.6, k.length * 17 + i * 5 + 3, 5.5);
    return `<path d="${core}" transform="translate(4 6)" fill="${SH}" opacity="${f(P.shadow * 0.85)}"/><path d="${core}" fill="${P.core}"/><path d="${top}" fill="${fill}"/>`;
  }).join("");
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})">${body}</g>`;
}
// above the number disc, one shape per tile; the rest of the tile is plain colour
const SCN = Object.fromEntries(["wood", "brick", "sheep", "wheat", "ore", "desert"].map((k) => [k, () => scraps(k, P[k][1], 0, -54, k === "desert" ? 0.82 : 0.7)]));
// gold stands out from grain: a metallic yellow tile with a torn double rim, and a big dark-edged nugget with lit facets
SCN.gold = () => {
  const [, shine, deep] = P.gold, [edge, body] = scrapPaths(SHAPES.gold[0], 2.2, 91, 6);
  const ring = (r, col, w, seed) => `<path d="${torn(corners(0, 0, r), 2.6, seed, 8)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round"/>`;
  return ring(78, P.core, 6, 92) + ring(70, deep, 3.5, 93)
    + `<g transform="translate(0 -52)"><path d="${edge}" transform="translate(4 6)" fill="${SH}" opacity="${P.shadow}"/><path d="${edge}" fill="#4A3300"/><path d="${body}" fill="${shine}"/>`
    + `<path d="${torn([[-7, -25], [17, -19], [43, 4], [30, 23], [8, 2]], 1.6, 94, 8)}" fill="${deep}"/><path d="${torn([[-28, -10], [-7, -21], [-3, -6], [-21, 3]], 1.2, 95, 7)}" fill="#FFFDF0"/></g>`;
};
const BASE = (t) => P[t] || P.wheat;

/* ---------------------------------------------------------------- board layers */
const tear = (id, seed, freq, scale) => `<filter id="${id}" x="-12%" y="-12%" width="124%" height="124%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/></filter>`;
const boardDefs = () => `<clipPath id="p-hex"><path d="${torn(corners(0, 0, 87), 3.9, 9, 9)}"/></clipPath>
  <filter id="p-grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="4" seed="4" result="a"/><feTurbulence type="fractalNoise" baseFrequency=".34" numOctaves="2" seed="9" result="b"/><feComposite in="a" in2="b" operator="arithmetic" k2=".65" k3=".35" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .25  0 0 0 0 .17  0 0 0 0 .08  -1.9 0 0 0 .95" result="dk"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 .99  0 0 0 0 .93  1.9 0 0 0 -.95" result="lt"/><feMerge result="m"><feMergeNode in="dk"/><feMergeNode in="lt"/></feMerge><feComposite in="m" in2="SourceAlpha" operator="in"/></filter>
  ${tear("p-tear", 8, ".055", 22)}${tear("p-fine", 15, ".12", 12)}${tear("p-wave", 21, ".032", 37)}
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
  const b = BASE(t), top = torn(corners(0, 0, 90), 3.4, 5, 9), core = torn(corners(0, -0.5, 95), 3.9, 13, 8);
  let wall = "";
  for (let y = 6; y > 0; y -= 2) wall += `<path d="${top}" transform="translate(0 ${y})" fill="${b[2]}"/>`;
  return `<path d="${top}" transform="translate(4 10)" fill="${SH}" opacity="${f(P.shadow * 0.8)}"/>${wall}<g opacity=".34">${wall.replace(new RegExp(b[2], "g"), "#0A1416")}</g><path d="${core}" fill="${P.core}"/><g clip-path="url(#p-hex)"><rect x="-103" y="-103" width="206" height="206" fill="${b[0]}"/>${SCN[t] ? SCN[t]() : ""}<rect x="-103" y="-103" width="206" height="206" filter="url(#p-grain)" opacity="${P.grain}"/></g>`;
}
const glow = () => `<path d="${hexPath(0, 0, 93)}" fill="none" stroke="#FFF2A8" stroke-width="16" filter="url(#p-glow)"/><path d="${hexPath(0, 0, 89)}" fill="#FFF6C8" opacity=".18" stroke="#FFFDF0" stroke-width="5"/>`;

/* ---------------------------------------------------------------- harbours: a paper label, plank strips, a folded boat */
const TONE = { wood: "#2F6B40", brick: "#C8593A", sheep: "#7FA93C", wheat: "#D8991C", ore: "#66728E" };
const MINI = {
  wood: () => resShape("wood"), brick: () => resShape("brick"), sheep: () => `<g transform="translate(-6 0) scale(.8)">${sheepMark()}</g>`, wheat: () => resShape("wheat"), ore: () => resShape("ore"),
};
const boat = (sh, flip) => `<g transform="translate(${f(sh.x)} ${f(sh.y + 13 * sh.scale)}) scale(${f(flip * sh.scale)} ${f(sh.scale)})" filter="url(#p-shadow)"><path d="M-1,-40L22,-3H-1Z" fill="${night() ? "#D6D2C2" : "#FFFBEF"}"/><path d="M-5,-30L-19,-3H-5Z" fill="#E8694A"/><path d="M-3,-40V2" stroke="#6A4A30" stroke-width="2"/><path d="M-28,1H28L17,15H-18Z" fill="#B07B4C"/><path d="M-28,1H28L24,6H-25Z" fill="#D19D68"/></g>`;
function port(p) {
  const q = p.badge, s = p.s || 1, tone = p.res ? TONE[p.res] : "#8A7B62";
  const pier = (pr) => { const d = pierD(pr); return `<path d="${d}" fill="none" stroke="${P.pier[0]}" stroke-width="${f(7 * s)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${P.pier[1]}" stroke-width="${f(3.6 * s)}" stroke-dasharray="${f(5 * s)} ${f(2 * s)}" stroke-linejoin="round"/>`; };
  const R = (fill, grow, seed, extra = "") => { const x = q.x - q.w / 2 - grow, y = q.y - q.h / 2 - grow, w = q.w + 2 * grow, h = q.h + 2 * grow; return `<path d="${torn([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], 1.8 * s, seed, 6 * s)}" fill="${fill}" ${extra}/>`; };
  const ic = q.icon, n = Math.round(Math.abs(q.x * 7 + q.y * 3)) + 2;
  const svg = `<g><g filter="url(#p-shadow)">${p.piers.map(pier).join("")}</g>${q.ship && !p.noBoat ? boat(q.ship, q.ship.flip) : ""}
    <g filter="url(#p-shadow)">${R(P.core, 3.5 * s, n)}${R(tone, 1.2 * s, n + 1)}${R(P.pill, -2.2 * s, n + 2)}</g>
    ${ic ? `<g transform="translate(${f(ic.x)} ${f(ic.y)}) scale(${+(ic.size / 56).toFixed(4)})">${MINI[p.res]()}</g>` : ""}</g>`;
  return { svg, labels: [{ x: q.text.x, y: q.text.y, text: p.ratio, size: q.text.size, color: P.token.ink, weight: 800 }], tick: { fill: tone, line: "rgba(40,30,20,.65)" } };
}

/* ---------------------------------------------------------------- pieces: torn paper scraps like the tiles. A thin white
   core with a dark edge round a sheet in the seat's colour. A settlement is one small house shape; a city is a long hall
   with a tall pointed tower, so the two differ by silhouette. */
const CREAM = "#FFF3D6", WOOD = "#7A4E2C";
/** Door paper: cream, or brown on a pale (ivory) house. `trim` marks it for the night lamps. */
const trim = (c) => (parseInt(c.base.slice(1, 3), 16) + parseInt(c.base.slice(3, 5), 16) + parseInt(c.base.slice(5, 7), 16) > 620 ? WOOD : CREAM);
const scrap = (pts, seed, rim = 3.2, amp = 1.3) => scrapPaths(pts, amp, seed, rim, 7);
const HOUSE_P = scrap([[-17, 17], [-17, -5], [0, -21], [17, -5], [17, 17]], 61), HOUSE_ROOF = torn([[-17, -5], [0, -21], [17, -5]], 1.3, 62, 7);
const CITY_P = scrap([[-28, 19], [-28, -3], [-1, -3], [-1, -19], [13, -34], [27, -19], [27, 19]], 71), CITY_ROOF = torn([[-1, -19], [13, -34], [27, -19]], 1.3, 72, 7);
const HALL_ROOF = torn([[-28, -3], [-1, -3], [-1, 5], [-28, 5]], 1, 73, 7);
const HOUSE_CH = scrap([[6, -6], [6, -26], [13, -26], [13, -6]], 64, 2.8), CITY_CH = scrap([[19, -20], [19, -35], [26, -35], [26, -18]], 76, 2.8), HALL_CH = scrap([[-25, 0], [-25, -15], [-18, -15], [-18, 0]], 77, 2.8);
const DOOR = torn([[-4, 17], [-4, 5], [4, 5], [4, 17]], 0.6, 63, 6), CITY_DOOR = torn([[9, 19], [9, 6], [17, 6], [17, 19]], 0.6, 74, 6);
const CITY_WIN = torn([[-20, 9], [-12, 9], [-12, 16], [-20, 16]], 0.5, 75, 5);
/** The shadow, then the white core with the piece's dark edge. */
const base = ([core, sheetD], c, fill) => [
  { d: core, fill: SH, op: 0.34, shadow: true, shift: true },
  { d: core, fill: P.core, stroke: c.line, sw: 1.6, body: true },
  { d: sheetD, fill },
];
const lay = (spec) => spec.map((q) => (q.shift ? { ...q, d: q.d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, x, y) => `${f(+x + 5)},${f(+y + 5)}`) } : q));
const door = (c, d) => ({ d, fill: trim(c), trim: true });
const chim = (spec) => spec.map((q) => ({ ...q, chimney: true }));
const home = (c) => lay([...chim(base(HOUSE_CH, c, c.dark)), ...base(HOUSE_P, c, c.base), { d: HOUSE_ROOF, fill: c.dark }, door(c, DOOR)]);
const cityArt = (c) => lay([...chim(base(CITY_CH, c, c.dark)), ...chim(base(HALL_CH, c, c.dark)), ...base(CITY_P, c, c.base), { d: CITY_ROOF, fill: c.dark }, { d: HALL_ROOF, fill: c.dark }, door(c, CITY_DOOR), door(c, CITY_WIN)]);
const litWin = (spec) => spec.map((s) => (s.trim ? { ...s, fill: "#FFD27A" } : s));
/** A paper boat: one hull scrap and one sail scrap. */
const HULL = scrap([[-25, 3], [26, 3], [16, 17], [-16, 17]], 81), SAIL = scrap([[-1, -30], [21, -5], [-19, -5]], 82);
const paperShip = (c) => lay([...base(HULL, c, c.dark), ...base(SAIL, c, c.base).slice(1)]);
const ROBBER = scrap([[-16, 32], [-13, 9], [-6, 0], [-13, -11], [-9, -27], [0, -32], [9, -27], [13, -11], [6, 0], [13, 9], [16, 32]], 91);
const robberSpec = () => lay([
  ...base(ROBBER, { line: "#1F2327" }, "#3B4147"),
  { el: "circle", cx: -4, cy: -13, r: 2.2, fill: "#FFF4D8" },
  { el: "circle", cx: 4, cy: -13, r: 2.2, fill: "#FFF4D8" },
]);
/** The ship on the sea (src/seafarers/render.js draws it): hull, deck and two sails as torn outlines. */
const TORN_SHIP = {
  hull: torn([[7.6, 0], [3.4, -3.6], [-7.5, -3.4], [-7.5, 3.4], [3.4, 3.6]], 0.55, 101, 2.2),
  deck: torn([[4.6, 0], [2, -1.9], [-5.4, -1.8], [-5.4, 1.8], [2, 1.9]], 0.3, 102, 2),
  main: torn([[-0.9, -12.6], [-6.8, -2.4], [-0.9, -2.4]], 0.55, 103, 2.2),
  jib: torn([[0.9, -11], [5, -2.4], [0.9, -2.4]], 0.45, 104, 2.2),
};
/** A road: a torn strip from p to q, `width` across. */
function tornRoad(p, q, width) {
  const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, h = width / 2, e = h * 0.6;
  const pt = (o, along, side) => [o.x + ux * along - uy * side, o.y + uy * along + ux * side];
  return torn([pt(p, -e, -h), pt(q, e, -h), pt(q, e, h), pt(p, -e, h)], Math.min(2.2, width * 0.14), Math.abs(Math.round(p.x * 3 + p.y * 7)) + 1, 9);
}

/* ---------------------------------------------------------------- cards: torn paper pictures on card stock (names and counts stay as they are) */
const RES = ["wood", "brick", "sheep", "wheat", "ore"];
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
  const cx = W.x + W.w / 2, base = W.y + (mini ? 158 : W.h - 36), s = mini ? 1.7 : 1.6; // small hand cards: the count and name lie over the lower half
  const [bg, ground] = res ? [P[k][0], P[k][0]] : DEV_TONE[k];
  const edgeD = tornBox(W.x, W.y, W.w, W.h, 5.2, k.length * 31 + 2);
  const hill = sheet(0, 12, ground, k.length + 3);
  const art = res ? scraps(k, P[k][1], cx, W.y + (mini ? 84 : 94), s) : DEV_ART[k]();
  const stock = nt ? "#22323A" : "#FFFBEF", ink = nt ? "#F3E8DE" : "#33302B", tone = res ? TONE[k] : "#6A5A44", ty = mini ? 318 : 268;
  return `<defs><clipPath id="${id}"><path d="${edgeD}"/></clipPath><clipPath id="${id}-s"><path d="${tornBox(12, 12, 226, 326, 4.8, 8)}"/></clipPath></defs>
    <path d="${tornBox(4, 4, 242, 342, 5.5, 5)}" fill="${P.core}" stroke="${nt ? "#3A4C55" : "#B39F74"}" stroke-width="3"/><path d="${tornBox(12, 12, 226, 326, 4.8, 8)}" fill="${stock}"/><rect x="2" y="2" width="246" height="346" rx="14" filter="url(#p-grain)" clip-path="url(#${id}-s)" opacity="${f(P.grain * 0.5)}"/>
    <path d="${edgeD}" transform="translate(4 5)" fill="${SH}" opacity=".3"/><path d="${edgeD}" fill="${P.core}" stroke="${P.core}" stroke-width="11" stroke-linejoin="round"/>
    <g clip-path="url(#${id})"><rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" fill="${bg}"/>${res ? art : `<g transform="translate(${cx} ${base - 4}) scale(1.25 1)">${hill}</g><g transform="translate(${cx} ${base - (mini ? 56 : 48)}) scale(${mini ? 0.97 : 0.94})">${art}</g>`}<rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" filter="url(#p-grain)" opacity="${f(P.grain * 0.6)}"/></g>
    <rect x="${W.x + 6}" y="${ty - 34}" width="${W.w - 12}" height="5" rx="2.5" fill="${tone}"/>
    ${mini ? `<text x="125" y="${ty + 10}" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="${name.length > 11 ? 27 : 36}" fill="${ink}">${name}</text>`
      : `<text x="125" y="248" text-anchor="middle" font-family="Figtree, system-ui, sans-serif" font-weight="700" font-size="10" letter-spacing="2.6" fill="${tone}">${res ? "RESOURCE" : "DEVELOPMENT"}</text>
    <text x="125" y="${ty + 8}" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="${name.length > 11 ? 25 : 30}" fill="${ink}">${name}</text>
    <text x="125" y="${ty + 36}" text-anchor="middle" font-family="Figtree, system-ui, sans-serif" font-weight="500" font-size="13" fill="${nt ? "#AEBABD" : "#5E5A50"}">${wrap(CARD_TEXT[k], 30).map((l, i, a) => `<tspan x="125" dy="${i ? 16 : 0}">${l}${i < a.length - 1 ? " " : ""}</tspan>`).join("")}</text>`}`;
}
/** Card back: stacked sea sheets around a little paper island. */
function cardBack() {
  const [c0, c1, c2] = P.coast, hex = (r, fill, seed) => cut(torn(corners(125, 175, r), 5, seed, 10), fill, 4, 6);
  return `<path d="${tornBox(4, 4, 242, 342, 5.5, 5)}" fill="${P.core}"/><path d="${tornBox(14, 14, 222, 322, 5.8, 11)}" fill="${c0}"/>
    ${hex(104, c1, 3)}${hex(84, c2, 4)}${hex(64, P.core, 5)}${hex(56, P.wood[0], 6)}${scraps("wood", P.wood[1], 125, 176, 0.8)}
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
/** The five resources (icons and harbour labels): the tile's shape in the tile's colour, roughly torn. */
const RES_IC = { wood: "#2F6B40", brick: "#C8593A", sheep: "#98C254", wheat: "#E5AB2C", ore: "#66728E" };
const resShape = (k) => ic(SHAPES[k].map((pts, i) => [torn(pts, 2.4, k.length * 13 + i * 5 + 1, 11), RES_IC[k]]));
/** The wool harbour's mark: the wad of wool with legs and a dark head, so it reads as a sheep. */
function sheepMark() {
  const wool = "M-36,2Q-44,-18 -24,-20Q-20,-40 0,-30Q18,-42 24,-22Q42,-16 34,4Q42,22 18,22Q4,34 -10,22Q-34,30 -36,2Z";
  return ic([[box(-22, 16, 11, 24) + box(6, 16, 11, 24), IC.ink], [wool, RES_IC.sheep], [disc(30, -10, 17), IC.ink]], `<path d="${disc(35, -14, 4)}" fill="${IC.cream}"/>`);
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

function thumb() {
  const pos = [[0, 0], [28, 0], [-28, 0], [14, 24.2], [-14, 24.2], [14, -24.2], [-14, -24.2]];
  const kinds = ["desert", "wheat", "wood", "brick", "ore", "sheep", "wood"];
  const tiles = pos.map(([x, y], i) => {
    const k = kinds[i];
    return `<path d="${torn(corners(x, y, 17.5), 1.1, i + 3, 5)}" fill="${P.core}"/><path d="${torn(corners(x, y, 14.6), 0.9, i + 21, 5)}" fill="${P[k][0]}"/>${k === "desert" ? "" : scraps(k, P[k][1], x, y, 0.17)}`;
  }).join("");
  return `<svg viewBox="-80 -45 160 90" preserveAspectRatio="xMidYMid slice"><rect x="-80" y="-45" width="160" height="90" fill="${P.coast[0]}"/><path d="${torn(corners(0, 0, 50), 3, 41, 6)}" fill="${P.coast[2]}"/><path d="${torn(corners(0, 0, 45), 2.4, 43, 6)}" fill="${P.coast[4]}"/>${tiles}</svg>`;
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
  pieces: { settlement: (c) => (night() ? litWin(home(c)) : home(c)), city: (c) => (night() ? litWin(cityArt(c)) : cityArt(c)), plainSettlement: home, plainCity: cityArt, get robber() { return robberSpec(); }, settlementDy: -2, cityDy: -4, chimneys: { settlement: [[9.5, -27]], city: [[22.5, -36], [-21.5, -16]] } },
  sea: {
    ship: (c) => paperShip(c),
    hull: TORN_SHIP,
    pirate: pirateSpec(),
    goldTile: () => tile("gold"),
    seaMark: { line: "rgba(255,255,255,.16)", wave: "rgba(240,252,248,.45)" },
    lane: "rgba(255,255,255,.9)",
    chip: { fill: "#F3D27A", ring: "#8A6A2C", ink: "#4A3A12" },
  },
  get road() { return night() ? { torn: tornRoad, shadow: "rgba(0,8,12,.55)", outer: 15, inner: 10.5, hi: 3, trim: 21, rim: "rgba(255,240,205,.7)", rimW: 3 } : { torn: tornRoad, shadow: "rgba(16,26,32,.45)", outer: 15, inner: 10.5, hi: 3, trim: 21, rim: "rgba(255,253,244,.9)", rimW: 3 }; },
  get rim() { return night() ? "rgba(255,240,205,.8)" : "rgba(255,253,244,.92)"; },
  rimW: 4,
  get hint() { return night() ? { halo: "rgba(255,214,140,.35)", fill: "#EDE4CC", ring: "#F0B45C", dot: "#F0B45C" } : { halo: "rgba(255,250,230,.45)", fill: "#FFFBEF", ring: "#D9623E", dot: "#D9623E" }; },
  get confirm() { return night() ? { fill: "#F0B45C", ring: "#1A2A30" } : { fill: "#D9714E", ring: "#FFF9F2" }; },
  robberDx: 46, robberDy: -12, tokenDy: 15,
  get icons() { return { ...sunny.icons, ...spriteIcons() }; },
  get ci() { return ciSkin(); },
  get oi() { return oiSkin(); },
  card, cardBack, avatar: sunny.avatar, avatarTone: sunny.avatarTone, die,
  swatch: () => `<svg viewBox="0 0 36 36"><rect width="36" height="36" fill="${P.coast[0]}"/><path d="M0,15 L9,11 L18,17 L27,10 L36,14 V36 H0Z" fill="${P.coast[2]}"/><path d="M0,23 L10,18 L19,24 L28,19 L36,23 V36 H0Z" fill="#FFFDF4"/><path d="M0,26 L10,21 L19,27 L28,22 L36,26 V36 H0Z" fill="${P.wood[0]}"/></svg>`,
  uiDefs: () => sunny.uiDefs() + boardDefs(), // the card and icon cut-outs use the paper filters
  pipCount,
  thumb, // the picker's preview: seven torn tiles on the sea
};

export default paper;
