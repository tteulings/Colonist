// THEME A — "Sunny Island"
// Light, warm, Mediterranean. Stylised-naturalistic terrain painted in flat tones with soft
// gradients; no black outlines — every shape is edged in a darker tint of its own colour.
// One light source (upper-left). UI accent = terracotta. All art is plain SVG strings in art
// units (hex radius 100); the board renderer rasterises it once per size (see board-renderer.js).
import { f, rng, HEX, hexPath, pipCount, wrap, RES_NAME, DEV_NAME, CARD_TEXT, RESOURCE_KEYS, pierD } from "../art-util.js";
import { UI_ICONS } from "./ui-icons.js";
import { portrait } from "../portraits.js";
import { shipSpec, pirateSpec, seaIcons } from "../../seafarers/art.js"; // ⚓ Seafarers pieces / icons
import { SEAT_PC_DAY, SEAT_PC_NIGHT, SEAT_TEXT_DAY, SEAT_TEXT_NIGHT } from "../seats.js";
import { look as seasonLook, roofSnow } from "../season.js";
// w92 the seasonal look (season.js): snow on the tree tops, the peaks, the coast and the tile edges (read at bake time)
const snowy = () => !!seasonLook()?.snow;
const SNOW = "#FBFDFF", SNOW2 = "#D6E2EC";

// Three colour palettes, chosen with <html data-palette="light|vivid|night"> (default light). P / PC / TEXT
// are mutated in place by setPalette(), so every art function reads the active palette at bake time.
// v0.85 "night": a calm night-time island (approved mockup scratchpad/dark83/mock/night-board.js) — deep blue-teal sea,
// moonlit muted terrain, cream number tokens and harbour pills, pieces one step brighter than Light with a warm lamp
// rim, and houses with their lights on (lamp #FFD27A, see litHome / litCity). No animation: the lights never flicker.
const PALETTES = {
  vivid: {
    P: {
      sea0: "#1488B6", sea1: "#22AECB", sea2: "#4DD0D8", shallow: "#A4ECE6", foam: "#E6FAF4", sand: "#EED6A0", sand2: "#D9BA78",
      olive: ["#7FB23E", "#5A8A26", "#B2DA72"], forest: ["#2E8A3F", "#1D6A2E", "#5CB35D"], cypress: ["#2A7A42", "#1A5A2E", "#56A866"],
      pasture: ["#9AD658", "#74B436", "#CBEF92"], wheat: ["#F5BB2A", "#D69810", "#FCDA72"], terra: ["#E35D33", "#B5421E", "#F49068"],
      slate: ["#7B93B6", "#566F96", "#B3C5DE"], desert: ["#F1D79E", "#D9B672", "#F9EAC6"], wall: "#F7F2E6", roof: "#D9714E", ink: "#26303A",
    },
    // Pieces (v0.78): red / blue / orange / green / ivory / purple tuned to the vivid board's saturation; `line` = a deep
    // tint of the piece's own hue (the board edges every shape in a darker tint of its colour), drawn ~1.5px
    PC: SEAT_PC_DAY, // v0.96: the shared stronger seat colours (themes/seats.js)
    TEXT: SEAT_TEXT_DAY,
  },
  light: {
    P: {
      sea0: "#2B8C98", sea1: "#3CA9B0", sea2: "#6ACBC3", shallow: "#A6E4D6", foam: "#D9F0E6", sand: "#E4D0A2", sand2: "#D3BA84",
      olive: ["#8AAE58", "#6A8E42", "#B5D184"], forest: ["#5E9A55", "#457A42", "#8CC077"], cypress: ["#4A8250", "#356A3D", "#73A86C"],
      pasture: ["#B8D57A", "#97B95C", "#D6EAA2"], wheat: ["#EDC25E", "#D3A341", "#F8DA8E"], terra: ["#E07E5A", "#C0623F", "#F0A584"],
      slate: ["#93A2B4", "#728399", "#C3CEDB"], desert: ["#F0DAA8", "#DCBF85", "#F8EBCB"], wall: "#F7F2E6", roof: "#D9714E", ink: "#2E3A3D",
    },
    PC: SEAT_PC_DAY, // v0.96: the shared stronger seat colours (themes/seats.js)
    TEXT: SEAT_TEXT_DAY,
  },
  // v1.04 proposal (dusk-104) "dusk": golden hour — a deep indigo sea with mauve shallows and peach foam, terrain in warm
  // low sunlight (a step darker and warmer than Light, much brighter than Night), sand lit orange. Built on the night
  // family: lit houses, harbour lanterns, cream tokens, luminous pieces with a warm rim, dark plum UI (sunny-dusk.css).
  dusk: {
    P: {
      sea0: "#262B54", sea1: "#3A4374", sea2: "#5B5B8C", shallow: "#84688E", foam: "#F4C9A8", sand: "#D9A778", sand2: "#B07F57",
      olive: ["#8C9A55", "#6A7A3E", "#B5BC78"], forest: ["#4D7B4D", "#38603B", "#7AA268"], cypress: ["#426A47", "#2E4F34", "#68905F"],
      pasture: ["#A6B661", "#84954A", "#CACB88"], wheat: ["#E5A848", "#C0842E", "#F3C97A"], terra: ["#D26C4C", "#A64D35", "#EC9675"],
      slate: ["#8A87A8", "#69678A", "#B2ADCA"], desert: ["#E2B888", "#C39664", "#F0D2A8"], wall: "#EBDCCB", roof: "#C9614A", ink: "#2A2433",
    },
    // Night's seat colours, but a lighter violet for purple and a darker outline: on Night's deep violet the piece fill /
    // outline ratio is only 2.4:1; here 3.4:1 (fill #7A4CC0 vs outline #12061F), still apart from blue (#6AB0FF)
    PC: { ...SEAT_PC_NIGHT, purple: { base: "#7A4CC0", dark: "#5A2E98", light: "#A98AE0", line: "#12061F" } },
    TEXT: SEAT_TEXT_NIGHT,
  },
  night: {
    P: {
      // deep blue-teal sea, moonlit sand; terrain muted + cooled but each keeps its own hue family
      sea0: "#0C2A35", sea1: "#123E4A", sea2: "#1B5460", shallow: "#2A6B6E", foam: "#8CC2BC", sand: "#9C8B68", sand2: "#7A6C50",
      olive: ["#6A8550", "#4F683A", "#8FA874"], forest: ["#3F7150", "#2C543B", "#5F8E68"], cypress: ["#36634A", "#264834", "#568160"],
      pasture: ["#86A35E", "#68824A", "#A9C083"], wheat: ["#D1A84E", "#A88433", "#E3C67E"], terra: ["#BC6A50", "#954C38", "#D48C74"],
      slate: ["#7787A0", "#5A6982", "#A3B1C6"], desert: ["#C2AE88", "#A08C68", "#D6C6A2"], wall: "#DCD5C4", roof: "#BC6A50", ink: "#26303A",
    },
    // pieces one step brighter / more luminous than Light so they "glow" against the night board; the line is still a
    // deep tint of the hue. Chips + badges derive from these (applySeatTokens).
    PC: SEAT_PC_NIGHT, // v0.96: the shared stronger seat colours (themes/seats.js)
    // on the dark sheet a seat's text is the piece's LIGHT tone (seats.js lightens further only where it would miss AA)
    TEXT: SEAT_TEXT_NIGHT,
  },
};
const NIGHT_SHEET = "#172630"; // the night --sheet: seat text is checked against it
const DUSK_SHEET = "#2A2236"; // v1.04 proposal: the dusk --sheet (plum)
const LAMP = "#FFD27A", LAMP_CORE = "#FFE7B0"; // lamplight (lit windows, harbour lanterns)
const dusk = () => paletteId === "dusk";
const night = () => paletteId === "night" || paletteId === "dusk"; // v1.04 proposal: dusk shares the night art (lights on)
const P = {};
const PC = { red: {}, blue: {}, orange: {}, green: {}, ivory: {}, purple: {} };
// v0.75: Road / Settlement / City / Ship icons (build sheet, dock, costs) are UI, so neutral ink rather than a seat colour
const BUILD_INK = { base: "#22313A", dark: "#16222A", light: "#4A5A64", line: "#0E161B" };
const TEXT = {};
let paletteId = null;
let tokenRef = null; // the number-token style (set below; applyPalette swaps its colours)
const clonePal = (o) => JSON.parse(JSON.stringify(o));
function applyPalette(id) {
  const k = PALETTES[id] ? id : "light";
  if (k === paletteId) return false;
  paletteId = k;
  const src = clonePal(PALETTES[k]);
  Object.assign(P, src.P);
  for (const s of Object.keys(PC)) Object.assign(PC[s], src.PC[s]);
  Object.assign(TEXT, src.TEXT);
  if (tokenRef) Object.assign(tokenRef, k === "night" || k === "dusk" ? TOKEN[k] : { ...TOKEN.day, ink: P.ink });
  return true;
}
const docPalette = () => (typeof document !== "undefined" && document.documentElement?.dataset?.palette) || "light";
applyPalette(docPalette());

/* ------------------------------------------------------------------ props */
const sh = (x, y, rx, ry, o = 0.18) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="#24301F" opacity="${o}"/>`;
function roundTree(x, y, r, c = P.forest) {
  return sh(x + r * 0.5, y + 1, r * 1.05, r * 0.38) +
    `<path d="M${f(x)},${f(y)} V${f(y - r * 0.9)}" stroke="#6B5A43" stroke-width="${f(r * 0.18)}" stroke-linecap="round"/>` +
    `<circle cx="${f(x)}" cy="${f(y - r * 1.25)}" r="${f(r)}" fill="${c[0]}" stroke="${c[1]}" stroke-width="1"/>` +
    `<path d="M${f(x + r * 0.1)},${f(y - r * 2.22)} A${f(r)},${f(r)} 0 0 1 ${f(x + r)},${f(y - r * 1.2)} A${f(r)},${f(r)} 0 0 1 ${f(x + r * 0.1)},${f(y - r * 0.27)} A${f(r * 1.3)},${f(r * 1.3)} 0 0 0 ${f(x + r * 0.1)},${f(y - r * 2.22)}Z" fill="${c[1]}" opacity=".5"/>` +
    `<circle cx="${f(x - r * 0.35)}" cy="${f(y - r * 1.6)}" r="${f(r * 0.38)}" fill="${c[2]}" opacity=".75"/>` +
    (snowy() ? `<path d="M${f(x - r * 0.86)},${f(y - r * 1.75)} A${f(r)},${f(r)} 0 0 1 ${f(x + r * 0.86)},${f(y - r * 1.75)} Q${f(x + r * 0.5)},${f(y - r * 1.5)} ${f(x + r * 0.2)},${f(y - r * 1.72)} Q${f(x - r * 0.15)},${f(y - r * 1.48)} ${f(x - r * 0.45)},${f(y - r * 1.7)} Q${f(x - r * 0.7)},${f(y - r * 1.55)} ${f(x - r * 0.86)},${f(y - r * 1.75)}Z" fill="${SNOW}" stroke="${SNOW2}" stroke-width=".8"/>` : "");
}
function cypress(x, y, h, c = P.cypress) {
  const w = h * 0.17;
  return sh(x + h * 0.22, y + 1, h * 0.3, h * 0.07) +
    `<path d="M${f(x)},${f(y - h)} C${f(x + w * 1.4)},${f(y - h * 0.55)} ${f(x + w * 1.2)},${f(y - h * 0.05)} ${f(x)},${f(y)} C${f(x - w * 1.2)},${f(y - h * 0.05)} ${f(x - w * 1.4)},${f(y - h * 0.55)} ${f(x)},${f(y - h)}Z" fill="${c[0]}" stroke="${c[1]}" stroke-width="1"/>` +
    `<path d="M${f(x)},${f(y - h)} C${f(x + w * 1.4)},${f(y - h * 0.55)} ${f(x + w * 1.2)},${f(y - h * 0.05)} ${f(x)},${f(y)} C${f(x + w * 0.5)},${f(y - h * 0.3)} ${f(x + w * 0.6)},${f(y - h * 0.7)} ${f(x)},${f(y - h)}Z" fill="${c[1]}" opacity=".55"/>` +
    `<path d="M${f(x - w * 0.5)},${f(y - h * 0.7)} Q${f(x - w * 0.8)},${f(y - h * 0.4)} ${f(x - w * 0.5)},${f(y - h * 0.15)}" stroke="${c[2]}" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".8"/>` +
    (snowy() ? `<path d="M${f(x)},${f(y - h)} C${f(x + w * 0.9)},${f(y - h * 0.82)} ${f(x + w * 1.05)},${f(y - h * 0.7)} ${f(x + w * 1.1)},${f(y - h * 0.66)} Q${f(x + w * 0.4)},${f(y - h * 0.6)} ${f(x)},${f(y - h * 0.68)} Q${f(x - w * 0.5)},${f(y - h * 0.6)} ${f(x - w * 1.1)},${f(y - h * 0.66)} C${f(x - w * 1.05)},${f(y - h * 0.7)} ${f(x - w * 0.9)},${f(y - h * 0.82)} ${f(x)},${f(y - h)}Z" fill="${SNOW}" stroke="${SNOW2}" stroke-width=".7"/>` : "");
}
function sheep(x, y, s = 1, flip = false) {
  const k = flip ? -1 : 1;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * k)} ${f(s)})">${sh(1.5, 4.5, 8, 2.2, 0.2)}
    <path d="M-4,3 v3.4 M3,3 v3.4" stroke="#4A4740" stroke-width="1.4" stroke-linecap="round"/>
    <ellipse cx="0" cy="0" rx="7.4" ry="5" fill="#FBF8F0" stroke="#B8B09E" stroke-width=".9"/>
    <ellipse cx="1.6" cy="1.6" rx="5" ry="2.8" fill="#DCD5C6" opacity=".7"/>
    <ellipse cx="7.4" cy="-1.6" rx="2.6" ry="2.1" fill="#4A4740"/></g>`;
}
function rock(x, y, s, c = P.slate) {
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">${sh(2, 0, 8, 2, 0.2)}<path d="M-8,0 L-6,-5 L-1,-8 L6,-5 L8,0 Z" fill="${c[0]}" stroke="${c[1]}" stroke-width=".9" stroke-linejoin="round"/><path d="M-1,-8 L6,-5 L8,0 L1,0 Z" fill="${c[1]}" opacity=".7"/><path d="M-6,-5 L-1,-8 L-1.5,-3.5 Z" fill="${c[2]}"/></g>`;
}
const tuft = (x, y, c, s = 1) => `<path d="M${f(x - 3 * s)},${f(y)} q.6,-4 1.4,-5 M${f(x)},${f(y)} q0,-5 .4,-7 M${f(x + 2.6 * s)},${f(y)} q.4,-4 1.6,-5" stroke="${c}" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;

/* ------------------------------------------------------------------ terrain scenes
   Calm, readable tiles: one ground gradient (light from the upper-left), a few large props with
   clear silhouettes, kept in the ring between the number token and the tile edge so the corners
   and edges — where settlements and roads stand — stay quiet. No buildings on tiles (they read as
   player pieces). */
function ground(id, c, light = 0.55) {
  return `<defs><linearGradient id="ag-${id}" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="${c[2]}"/><stop offset="${light}" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs><rect x="-120" y="-120" width="240" height="240" fill="url(#ag-${id})"/>`;
}
const snowPatches = (list) => list.map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${SNOW}" opacity=".9"/><ellipse cx="${x + rx * 0.35}" cy="${y + ry * 0.2}" rx="${rx * 0.55}" ry="${ry * 0.7}" fill="${SNOW}" opacity=".9"/>`).join("");
const sortY = (items) => items.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join("");
const SCN = {
  wood() {
    let s = ground("wood", P.forest, 0.45);
    s += `<path d="M-120,-24 Q-40,-52 30,-34 Q80,-22 120,-40 V-120 H-120Z" fill="${P.forest[1]}" opacity=".18"/>`;
    const it = [
      [-44, cypress(-48, -30, 34)], [-52, roundTree(14, -50, 12)],
      [32, roundTree(-52, 40, 12, P.olive)], [62, cypress(-18, 66, 30)], [60, roundTree(36, 58, 12)],
    ];
    if (snowy()) s += snowPatches([[-14, -68, 15, 2.6], [-60, 8, 11, 2.2]]); // (flat and few: round dabs read as sheep)
    return s + sortY(it);
  },
  sheep() {
    let s = ground("sheep", P.pasture, 0.45);
    s += `<path d="M-120,-34 Q-50,-62 10,-44 Q60,-30 120,-54 V-120 H-120Z" fill="${P.pasture[2]}" opacity=".55"/>`;
    s += `<path d="M-120,58 Q-40,36 30,54 Q80,64 120,48 V120 H-120Z" fill="${P.pasture[1]}" opacity=".3"/>`;
    [[-56, 18], [-30, -66], [52, -62], [62, 40], [-8, 72], [26, 66]].forEach(([x, y]) => { s += tuft(x, y, P.pasture[1], 1); });
    s += roundTree(-60, -20, 9, P.olive);
    s += [[-34, -44, 1.45], [24, -58, 1.35, 1], [-44, 46, 1.4, 1], [44, 48, 1.45]].map(([x, y, k, fl]) => sheep(x, y, k, fl)).join("");
    return s;
  },
  wheat() {
    let s = ground("wheat", P.wheat, 0.5);
    // three fields with soft rows (low-contrast stripes) split by quiet field edges
    const rows = (id, c1, c2, ang, w = 9) => `<pattern id="${id}" width="${w}" height="${w}" patternUnits="userSpaceOnUse" patternTransform="rotate(${ang})"><rect width="${w}" height="${w}" fill="${c1}"/><rect width="${w}" height="2" fill="${c2}" opacity=".55"/></pattern>`;
    s += `<defs>${rows("awa", P.wheat[0], P.wheat[1], -24)}${rows("awb", P.wheat[2], P.wheat[0], 30)}${rows("awc", P.wheat[0], P.wheat[1], 64, 10)}</defs>`;
    s += `<path d="M-120,-40 L0,-120 L120,-40 L120,-8 Q0,-34 -120,4Z" fill="url(#awb)"/>
          <path d="M-120,4 Q0,-34 120,-8 L120,40 Q10,18 -120,52Z" fill="url(#awa)"/>
          <path d="M-120,52 Q10,18 120,40 V120 H-120Z" fill="url(#awc)"/>`;
    s += `<g stroke="${P.wheat[1]}" stroke-width="1.6" fill="none" opacity=".55"><path d="M-120,4 Q0,-34 120,-8 M-120,52 Q10,18 120,40"/></g>`;
    const sheaf = (x, y) => `${sh(x + 3, y + 1, 7, 1.8)}<path d="M${x - 6},${y} Q${x - 5},${y - 11} ${x},${y - 13} Q${x + 5},${y - 11} ${x + 6},${y} Z" fill="${P.wheat[2]}" stroke="${P.wheat[1]}" stroke-width="1"/><path d="M${x - 5},${y - 5} H${x + 5}" stroke="${P.wheat[1]}" stroke-width="1.4"/>`;
    s += cypress(-56, -14, 26) + cypress(-40, -22, 22) + roundTree(54, -36, 10, P.olive);
    s += sheaf(-46, 62) + sheaf(-28, 68) + sheaf(48, 64);
    return s;
  },
  brick() {
    let s = ground("brick", P.terra, 0.5);
    for (let i = 0; i < 2; i += 1) {
      const y = -30 + i * 50;
      s += `<path d="M-120,${y} Q-30,${y - 22} 20,${y - 8} Q70,${y + 4} 120,${y - 16}" stroke="${P.terra[1]}" stroke-width="1.6" fill="none" opacity=".35"/>`;
    }
    s += `<g transform="translate(-22 -54)"><ellipse rx="30" ry="13" fill="${P.terra[1]}" stroke="${P.terra[1]}" stroke-width="1"/><ellipse cy="3" rx="21" ry="8" fill="#8A4528" opacity=".85"/><path d="M-30,0 A30,13 0 0 0 30,0" stroke="${P.terra[2]}" stroke-width="1.8" fill="none"/></g>`;
    const stack = (x, y) => {
      let t = sh(x + 6, y + 1.5, 16, 3.2, 0.22);
      for (let row = 0; row < 3; row += 1) for (let i = 0; i < 3 - row; i += 1) {
        const bx = x - 14 + i * 10 + row * 5, by = y - 5 - row * 5;
        t += `<rect x="${bx}" y="${by}" width="10" height="5" fill="${P.terra[0]}" stroke="${P.terra[1]}" stroke-width=".8"/><rect x="${bx}" y="${by}" width="10" height="1.4" fill="${P.terra[2]}"/>`;
      }
      return t;
    };
    s += stack(-46, 62) + stack(30, 70);
    s += cypress(60, -40, 26);
    return s;
  },
  ore() {
    let s = ground("ore", P.slate, 0.45);
    const mtn = (px, py, base, half, snow = true) => {
      const L = px - half, R = px + half;
      return `<path d="M${f(L)},${f(base)} L${f(px)},${f(py)} L${f(R)},${f(base)}Z" fill="${P.slate[0]}" stroke="${P.slate[1]}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M${f(px)},${f(py)} L${f(R)},${f(base)} L${f(px + half * 0.12)},${f(base)} L${f(px + half * 0.04)},${f(py + (base - py) * 0.5)}Z" fill="${P.slate[1]}" opacity=".85"/>
        <path d="M${f(px)},${f(py)} L${f(px - half * 0.45)},${f(py + (base - py) * 0.55)} L${f(px - half * 0.1)},${f(py + (base - py) * 0.45)}Z" fill="${P.slate[2]}" opacity=".9"/>
        ${snow || snowy() ? (() => { const q = snowy() ? 1.75 : 1, H = base - py; return `<path d="M${f(px)},${f(py)} L${f(px + half * 0.22 * q)},${f(py + H * 0.2 * q)} L${f(px + half * 0.05 * q)},${f(py + H * 0.17 * q)} L${f(px - half * 0.12 * q)},${f(py + H * 0.24 * q)} L${f(px - half * 0.22 * q)},${f(py + H * 0.19 * q)}Z" fill="${snowy() ? SNOW : "#F4F6F8"}"${snowy() ? ` stroke="${SNOW2}" stroke-width=".8" stroke-linejoin="round"` : ""}/>`; })() : ""}`;
    };
    s += mtn(-30, -86, -22, 44) + mtn(28, -92, -26, 48);
    s += mtn(-40, 38, 80, 32, false);
    if (snowy()) s += snowPatches([[52, 44, 12, 3.6], [-6, 74, 14, 4], [-66, 12, 10, 3.2]]);
    s += rock(58, 22, 1.4) + rock(40, 70, 1.1);
    return s;
  },
  // ⚓ Seafarers: gold field — warm ochre ground, three nuggets and a glint, same calm composition as the others
  gold() {
    let s = ground("gold", ["#E9C35A", "#C9962E", "#F6DE94"], 0.45);
    s += `<path d="M-120,-30 Q-50,-58 10,-40 Q60,-54 120,-34 V-120 H-120Z" fill="#B98A2A" opacity=".22"/>`;
    s += `<path d="M-120,58 Q-30,34 30,54 Q70,46 120,56 V120 H-120Z" fill="#B98A2A" opacity=".28"/>`;
    s += `<g transform="translate(-44 -40) scale(1.25)">${nug(0, 0, 1, "#F4D46A", "#D9A93A", "#FFF0B0").replace(/#4E5C6E/g, "#8A6420")}</g>`;
    s += `<g transform="translate(48 -30) scale(.95)">${nug(0, 0, 1, "#F1CC5A", "#D19E32", "#FFEFAE").replace(/#4E5C6E/g, "#8A6420")}</g>`;
    s += `<g transform="translate(-30 62) scale(.9)">${nug(0, 0, 1, "#F1CC5A", "#D19E32", "#FFEFAE").replace(/#4E5C6E/g, "#8A6420")}</g>`;
    s += rock(50, 64, 1.2, ["#C9A35A", "#A07C3A", "#E6CB8A"]) + cypress(-64, 6, 22);
    s += `<path d="M30,40 l2,-6 2,6 6,2 -6,2 -2,6 -2,-6 -6,-2Z" fill="#FFFFFF" opacity=".9"/><path d="M-62,-6 l1.4,-4 1.4,4 4,1.4 -4,1.4 -1.4,4 -1.4,-4 -4,-1.4Z" fill="#FFFFFF" opacity=".8"/>`;
    return s;
  },
  desert() {
    let s = ground("desert", P.desert, 0.45);
    s += `<path d="M-120,-40 Q-50,-68 10,-46 Q60,-60 120,-40 V-120 H-120Z" fill="${P.desert[1]}" opacity=".4"/><path d="M-120,-40 Q-50,-68 10,-46 Q60,-60 120,-40" stroke="${P.desert[2]}" stroke-width="2.2" fill="none"/>`;
    s += `<path d="M-120,56 Q-30,28 30,50 Q70,40 120,52 V120 H-120Z" fill="${P.desert[1]}" opacity=".5"/><path d="M-120,56 Q-30,28 30,50 Q70,40 120,52" stroke="${P.desert[2]}" stroke-width="2.2" fill="none"/>`;
    const agave = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})">${sh(4, 1, 10, 2.2)}${[-60, -30, 0, 30, 60].map((a) => `<path d="M0,0 Q${f(Math.sin((a * Math.PI) / 180) * 6)},-8 ${f(Math.sin((a * Math.PI) / 180) * 12)},${f(-14 + Math.abs(a) / 8)}" stroke="#6E9468" stroke-width="2.8" fill="none" stroke-linecap="round"/>`).join("")}</g>`;
    s += (snowy() ? "" : agave(-44, -26, 1.4)) + agave(-30, 70, 1.1) + rock(50, 66, 1.2, P.desert); // (w92: the decorated fir stands where the first agave was)
    return s;
  },
};

/* ------------------------------------------------------------------ pieces (canvas specs)
   A spec is a list of primitive shapes in art units; the board renderer draws it with Path2D, the
   DOM icons serialise the same spec to SVG — one source for both. `body` shapes form the
   silhouette: the renderer strokes them with a light rim first so pieces pop on any tile. */
/** A brick chimney (x, y = bottom-left, hidden under the roof that is drawn after it; w wide, h tall), with a cap. Its top
 *  centre is listed in pieces.chimneys, where the living board's smoke starts. */
const chimney = (c, x, y, w, h) => [
  { d: `M${x},${y} V${y - h} H${x + w} V${y}Z`, fill: "#A0543C", stroke: c.line, sw: 2, body: true, chimney: true },
  { d: `M${x - 1},${y - h} H${x + w + 1} V${y - h + 2.6} H${x - 1}Z`, fill: "#7A3A28", stroke: c.line, sw: 1.4, chimney: true },
];
const home = (c) => [
  { el: "ellipse", cx: 4, cy: 16, rx: 21, ry: 5.5, fill: "#14201F", op: 0.34, shadow: true },
  { d: "M5,16 V-1 L15,-7 V10Z", fill: c.dark, stroke: c.line, sw: 2.2, body: true },
  ...chimney(c, 8, -10, 5, 19),
  { d: "M-6,-18 L6,-2 L17,-8 L5,-24Z", fill: c.light, stroke: c.line, sw: 2.2, body: true },
  { d: "M-17,16 V-2 L-6,-18 L6,-2 V16Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { d: "M-9,5 h6 v11 h-6Z", fill: c.line, op: 0.55 },
];
const cityArt = (c) => [
  { el: "ellipse", cx: 4, cy: 19, rx: 31, ry: 6.5, fill: "#14201F", op: 0.34, shadow: true },
  ...chimney(c, -25, -2, 4.6, 13),
  { d: "M-28,18 V2 H-6 V18Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { d: "M-28,2 L-22,-5 H0 L-6,2Z", fill: c.light, stroke: c.line, sw: 2.2, body: true },
  { d: "M14,18 V-10 L23,-15 V13Z", fill: c.dark, stroke: c.line, sw: 2.2, body: true },
  ...chimney(c, 15, -14, 5, 22),
  { d: "M1,-30 L14,-10 L23,-15 L10,-34Z", fill: c.light, stroke: c.line, sw: 2.2, body: true },
  { d: "M-12,18 V-10 L1,-30 L14,-10 V18Z", fill: c.base, stroke: c.line, sw: 2.2, body: true },
  { el: "circle", cx: 1, cy: -10, r: 3.4, fill: c.line, op: 0.5 },
  { d: "M-2,6 h6 v12 h-6Z", fill: c.line, op: 0.55 },
  { d: "M-23,7 h4 v5 h-4Z M-15,7 h4 v5 h-4Z", fill: c.line, op: 0.45 },
];
// v0.85 night: houses with their lights on — door + two windows + a gable window, a faint warm pool on the ground
// (drawSpec `glow`: a soft elliptical radial fade). Static: no flicker, no animation. The robber stays dark.
const lit = (s, d, op) => (s.d === d ? { d, fill: LAMP, op } : s);
const litHome = (c) => {
  const sp = home(c).map((s) => lit(s, "M-9,5 h6 v11 h-6Z", 0.95));
  sp.splice(1, 0, { el: "ellipse", cx: 4, cy: 14, rx: 34, ry: 12, glow: "255,200,110", op: 0.42 });
  sp.push({ d: "M-14,-2 h4 v4 h-4Z M1,-2 h4 v4 h-4Z", fill: LAMP, op: 0.9 }, { d: "M8.5,2 l3,-1.8 v4 l-3,1.8Z", fill: LAMP, op: 0.7 });
  return sp;
};
const litCity = (c) => {
  const sp = cityArt(c).map((s) => lit(lit(s, "M-2,6 h6 v12 h-6Z", 0.95), "M-23,7 h4 v5 h-4Z M-15,7 h4 v5 h-4Z", 0.9));
  sp.splice(1, 0, { el: "ellipse", cx: 2, cy: 17, rx: 46, ry: 14, glow: "255,200,110", op: 0.42 });
  sp.push({ d: "M-6,-6 h4 v5 h-4Z M5,-6 h4 v5 h-4Z", fill: LAMP, op: 0.85 }, { d: "M17,-2 l3,-1.7 v4.5 l-3,1.7Z", fill: LAMP, op: 0.65 });
  return sp;
};
const robberSpec = [
  { el: "ellipse", cx: 3, cy: 32, rx: 18, ry: 5, fill: "#14201F", op: 0.34, shadow: true },
  { d: "M-15,32 Q-17,10 -8,0 Q-14,-6 -12,-16 Q-9,-32 0,-32 Q9,-32 12,-16 Q14,-6 8,0 Q17,10 15,32 Z", fill: "#3F474D", stroke: "#0E1114", sw: 2, body: true },
  { d: "M0,-32 Q9,-32 12,-16 Q14,-6 8,0 Q17,10 15,32 L4,32 Q10,8 3,0 Q10,-12 0,-32Z", fill: "#262C30" },
  { d: "M-8,-22 Q-5,-29 0,-29", stroke: "#7A868C", sw: 2, cap: "round" },
  { d: "M-7,-12 Q0,-8 7,-12 V-8 Q0,-4 -7,-8Z", fill: "#14181B" },
  { el: "circle", cx: -3, cy: -10, r: 1.3, fill: "#F2E8D0" },
  { el: "circle", cx: 3, cy: -10, r: 1.3, fill: "#F2E8D0" },
];

/** Serialise a canvas spec to SVG markup (used by DOM icons). */
function specSvg(spec) {
  return spec.map((s) => {
    const paint = `fill="${s.fill || "none"}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.sw || 1}" stroke-linejoin="round"` : ""}${s.cap ? ` stroke-linecap="${s.cap}"` : ""}${s.op != null ? ` opacity="${s.op}"` : ""}`;
    if (s.el === "ellipse") return `<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" ${paint}/>`;
    if (s.el === "circle") return `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" ${paint}/>`;
    return `<path d="${s.d}" ${paint}/>`;
  }).join("");
}
const homeSvg = (c) => specSvg(home(c));
const citySvg = (c) => specSvg(cityArt(c));
const robberSvg = specSvg(robberSpec);

/* ------------------------------------------------------------------ icons
   One style: flat two-tone fills, outline = darker tint of the fill, light from the upper-left. */
const o = (c, w = 2) => `stroke="${c}" stroke-width="${w}" stroke-linejoin="round"`;
const ICONS = {};
const nug = (x, y, k, c1, c2, c3) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-16,8 L-12,-8 L0,-14 L13,-7 L16,8 L4,13Z" fill="${c1}" ${o("#4E5C6E", 1.8)}/><path d="M0,-14 L13,-7 L16,8 L4,13 L2,-2Z" fill="${c2}"/><path d="M-12,-8 L0,-14 L2,-2 L-9,1Z" fill="${c3}"/><path d="M-16,8 L-12,-8 L0,-14 L13,-7 L16,8 L4,13Z" fill="none" ${o("#4E5C6E", 1.8)}/></g>`;
const PIPS = { 1: [[0, 0]], 2: [[-13, -13], [13, 13]], 3: [[-13, -13], [0, 0], [13, 13]], 4: [[-13, -13], [13, -13], [-13, 13], [13, 13]], 5: [[-13, -13], [13, -13], [0, 0], [-13, 13], [13, 13]], 6: [[-13, -15], [13, -15], [-13, 0], [13, 0], [-13, 15], [13, 15]] };
const dieFace = (n, x = 0, y = 0, r = 0, s = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><rect x="-32" y="-30" width="66" height="66" rx="14" fill="#D9CFB8"/><rect x="-34" y="-34" width="66" height="66" rx="14" fill="#FBF6EA" ${o("#A69A7E", 2)}/>${PIPS[n].map(([px, py]) => `<circle cx="${px - 1}" cy="${py - 1}" r="5.6" fill="${n === 1 ? P.roof : P.ink}"/>`).join("")}</g>`;
const gear = (() => {
  let d = "";
  for (let i = 0; i < 16; i += 1) {
    const a = (i * Math.PI) / 8, r = i % 2 ? 28 : 36;
    d += (i ? "L" : "M") + f(Math.cos(a - 0.14) * r) + "," + f(Math.sin(a - 0.14) * r) + " L" + f(Math.cos(a + 0.14) * r) + "," + f(Math.sin(a + 0.14) * r) + " ";
  }
  return d + "Z";
})();
const zoom = (plus) => `<circle cx="-6" cy="-6" r="22" fill="none" stroke="currentColor" stroke-width="6"/><path d="M10,10 L30,30" stroke="currentColor" stroke-width="8" stroke-linecap="round"/><path d="M-16,-6 h20${plus ? " M-6,-16 v20" : ""}" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>`;
/** (Re)build the icon set from the active palette. */
function buildIcons() {
ICONS.wood = `${sh(4, 40, 34, 5, 0.14)}<g ${o("#4A3726")}><rect x="-34" y="18" width="64" height="12" rx="6" fill="#B48A5E"/><rect x="-26" y="6" width="58" height="12" rx="6" fill="#C79C6C"/></g><g ${o("#4A3726")}><circle cx="-34" cy="24" r="6" fill="#E3C9A0"/><circle cx="-26" cy="12" r="6" fill="#E3C9A0"/></g><circle cx="-34" cy="24" r="2.4" fill="none" stroke="#B48A5E" stroke-width="1.2"/><circle cx="-26" cy="12" r="2.4" fill="none" stroke="#B48A5E" stroke-width="1.2"/>
  <path d="M14,-44 C24,-30 26,-10 14,4 C2,-10 4,-30 14,-44Z" fill="${P.cypress[0]}" ${o(P.cypress[1])}/><path d="M14,-44 C24,-30 26,-10 14,4 C18,-14 18,-30 14,-44Z" fill="${P.cypress[1]}"/>
  <circle cx="-8" cy="-16" r="15" fill="${P.forest[0]}" ${o(P.forest[1])}/><path d="M-8,-1 V8" stroke="#6B5A43" stroke-width="3"/><circle cx="-13" cy="-21" r="6" fill="${P.forest[2]}"/>`;
ICONS.brick = `${sh(4, 38, 38, 5, 0.14)}${[[-30, 16], [0, 16], [-15, -2], [15, -2], [0, -20]].map(([x, y]) => `<g ${o("#7E3C22")}><path d="M${x},${y} l6,-5 h24 l-6,5Z" fill="${P.terra[2]}"/><path d="M${x + 24},${y} l6,-5 v14 l-6,5Z" fill="${P.terra[1]}"/><rect x="${x}" y="${y}" width="24" height="14" fill="${P.terra[0]}"/></g>`).join("")}`;
ICONS.sheep = `${sh(4, 36, 34, 5, 0.14)}<path d="M-14,20 v14 M10,20 v14 M-4,22 v12 M20,18 v14" stroke="#4A4740" stroke-width="4" stroke-linecap="round"/>
  <path d="M-30,6 Q-34,-14 -16,-18 Q-10,-30 6,-24 Q22,-30 28,-14 Q38,-4 30,12 Q24,26 4,24 Q-18,28 -26,18 Q-36,16 -30,6Z" fill="#F7F3EA" ${o("#A9A190")}/>
  <path d="M30,-14 Q38,-4 30,12 Q24,26 4,24 Q20,14 30,-14Z" fill="#DDD6C6"/><ellipse cx="-30" cy="-6" rx="11" ry="9" fill="#4A4740" ${o("#2F2D29")}/><circle cx="-33" cy="-8" r="1.6" fill="#F7F3EA"/>`;
ICONS.wheat = `${sh(0, 40, 24, 4, 0.14)}${[[-16, -2, -16], [0, -10, 0], [16, -2, 16]].map(([, y, r]) => `<g transform="rotate(${r} 0 36)"><path d="M0,36 V${y + 30}" stroke="#A8833A" stroke-width="3"/><g transform="translate(0 ${y})">${[0, 1, 2, 3].map((k) => `<ellipse cx="-5" cy="${18 - k * 11}" rx="5.4" ry="8" fill="${P.wheat[k % 2 ? 0 : 2]}" stroke="#A8833A" stroke-width="1.6" transform="rotate(-24 -5 ${18 - k * 11})"/><ellipse cx="5" cy="${18 - k * 11}" rx="5.4" ry="8" fill="${P.wheat[k % 2 ? 2 : 0]}" stroke="#A8833A" stroke-width="1.6" transform="rotate(24 5 ${18 - k * 11})"/>`).join("")}<ellipse cx="0" cy="-26" rx="5" ry="8" fill="${P.wheat[2]}" stroke="#A8833A" stroke-width="1.6"/></g></g>`).join("")}<rect x="-12" y="26" width="24" height="6" rx="2" fill="${P.roof}" stroke="#8E4429" stroke-width="1.4"/>`;
ICONS.ore = `${sh(4, 38, 38, 5, 0.14)}${nug(-16, 22, 1.25, "#9AA9BB", "#71839A", "#D2DCE7")}${nug(18, 24, 1.05, "#8797AB", "#64758C", "#C6D2DE")}${nug(2, -4, 1.35, "#A9B7C7", "#7C8DA3", "#E3EAF1")}<path d="M-2,-22 l2,-6 2,6 6,2 -6,2 -2,6 -2,-6 -6,-2Z" fill="#FFFFFF"/><path d="M26,6 l1.4,-4 1.4,4 4,1.4 -4,1.4 -1.4,4 -1.4,-4 -4,-1.4Z" fill="#F4F7FA"/>`;
ICONS.desert = `${sh(0, 38, 40, 5, 0.14)}<path d="M-44,36 Q-20,10 6,22 Q26,8 44,24 V36Z" fill="${P.desert[0]}" ${o(P.desert[1])}/><g transform="translate(-6 18)">${[-60, -30, 0, 30, 60].map((a) => `<path d="M0,0 Q${f(Math.sin((a * Math.PI) / 180) * 10)},-14 ${f(Math.sin((a * Math.PI) / 180) * 22)},${f(-26 + Math.abs(a) / 6)}" stroke="#7E9A78" stroke-width="5" fill="none" stroke-linecap="round"/>`).join("")}</g><circle cx="24" cy="-26" r="10" fill="#EBC46A" opacity=".9"/>`;
ICONS.knight = `${sh(2, 42, 30, 5, 0.14)}<g transform="rotate(-36)"><rect x="-3" y="-50" width="6" height="64" rx="2" fill="#D9DEE0" ${o("#7F8A90", 1.6)}/><rect x="-12" y="14" width="24" height="5" rx="2" fill="#C9A04A" ${o("#8A6A2C", 1.4)}/><rect x="-2.5" y="19" width="5" height="14" fill="#7A5A3C"/></g>
  <path d="M-28,-28 H28 V0 Q28,28 0,40 Q-28,28 -28,0Z" fill="${PC.red.base}" ${o(PC.red.dark)}/><path d="M0,-28 H28 V0 Q28,28 0,40Z" fill="${PC.red.dark}" opacity=".45"/><path d="M-22,-22 H22 V0 Q22,22 0,32 Q-22,22 -22,0Z" fill="none" stroke="#E2C27A" stroke-width="1.6"/>
  <path d="M-10,16 V-4 h-3 v-9 h5 v4 h4 v-4 h8 v4 h4 v-4 h5 v9 h-3 V16Z" fill="#F4EEE1" ${o("#A69A7E", 1.2)}/><path d="M-3,16 v-7 q3,-4 6,0 v7Z" fill="${PC.red.dark}"/>`;
ICONS.roadBuilding = `${sh(0, 40, 40, 5, 0.14)}<path d="M-40,38 Q-16,20 0,4 Q14,-10 6,-30" stroke="#B9A57E" stroke-width="22" fill="none" stroke-linecap="round"/><path d="M-40,38 Q-16,20 0,4 Q14,-10 6,-30" stroke="#E7D7B2" stroke-width="18" fill="none" stroke-linecap="round"/><path d="M-36,34 Q-16,20 0,4 Q12,-8 6,-26" stroke="#FBF6EA" stroke-width="2" stroke-dasharray="5 5" fill="none"/>
  <path d="M24,40 V-36" stroke="#6B5A43" stroke-width="4"/><g ${o("#7A4A2C", 1.6)}><path d="M24,-34 H44 L50,-28 L44,-22 H24Z" fill="${P.roof}"/><path d="M24,-18 H6 L0,-12 L6,-6 H24Z" fill="${P.terra[2]}"/></g>`;
ICONS.yearOfPlenty = `${sh(4, 40, 38, 5, 0.14)}<path d="M-40,-30 Q-44,-14 -30,-8 Q-14,-2 0,-14 L8,22 Q-20,30 -34,12 Q-48,-6 -40,-30Z" fill="#C9A06A" ${o("#7A5A3C")}/><path d="M-40,-30 Q-36,-20 -26,-18" stroke="#7A5A3C" stroke-width="2" fill="none"/>
  <path d="M-16,-4 Q-20,10 -26,14 M-6,-10 Q-6,6 -12,18" stroke="#A9834F" stroke-width="2" fill="none"/>
  <ellipse cx="4" cy="4" rx="9" ry="19" transform="rotate(-18 4 4)" fill="#E2C89A" ${o("#7A5A3C")}/>
  <circle cx="20" cy="-6" r="10" fill="${P.roof}" ${o("#8E4429", 1.6)}/><circle cx="17" cy="-9" r="3" fill="#E9A07E"/>
  <circle cx="28" cy="14" r="9" fill="${P.wheat[0]}" ${o("#8A6A2C", 1.6)}/><circle cx="12" cy="26" r="8" fill="${P.olive[0]}" ${o(P.olive[1], 1.6)}/><circle cx="34" cy="32" r="6" fill="#7E5A8A" ${o("#5A3E66", 1.4)}/>
  <path d="M20,-16 q2,-8 8,-10" stroke="${P.olive[1]}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
ICONS.monopoly = `${sh(0, 40, 36, 5, 0.14)}<path d="M-30,30 V22 H30 V30Z" fill="#B78D3E" ${o("#7A5A22")}/><path d="M-32,22 L-38,-16 L-18,0 L0,-30 L18,0 L38,-16 L32,22Z" fill="#E2C27A" ${o("#8A6A2C")}/><path d="M0,-30 L18,0 L38,-16 L32,22 H6Z" fill="#C9A04A" opacity=".7"/>
  <circle cx="0" cy="8" r="5" fill="${PC.red.base}" ${o(PC.red.dark, 1.2)}/><circle cx="-18" cy="10" r="3.6" fill="${P.roof}"/><circle cx="18" cy="10" r="3.6" fill="${P.olive[0]}"/>`;
ICONS.victoryPoint = `${sh(0, 42, 26, 4.5, 0.14)}<path d="M-20,-34 Q-40,-34 -34,-16 Q-30,-4 -14,-2 M20,-34 Q40,-34 34,-16 Q30,-4 14,-2" stroke="#B78D3E" stroke-width="4" fill="none"/><path d="M-24,-40 H24 Q24,4 0,10 Q-24,4 -24,-40Z" fill="#E2C27A" ${o("#8A6A2C")}/><path d="M2,-40 H24 Q24,4 2,10Z" fill="#C9A04A" opacity=".7"/>
  <path d="M-5,10 h10 l3,16 h-16Z" fill="#C9A04A" ${o("#8A6A2C", 1.6)}/><rect x="-20" y="26" width="40" height="10" rx="2" fill="#6B5A43" ${o("#4A3726", 1.6)}/><path d="M0,-30 l4,8 9,1.3 -6.5,6.3 1.5,9 -8,-4.2 -8,4.2 1.5,-9 -6.5,-6.3 9,-1.3Z" fill="#FBF6EA"/>`;
ICONS.road = `${sh(4, 26, 40, 5, 0.14)}<g transform="rotate(-22)"><rect x="-40" y="-8" width="80" height="16" rx="8" fill="${BUILD_INK.base}" ${o(BUILD_INK.dark)}/><path d="M-32,-3 H30" stroke="${BUILD_INK.light}" stroke-width="2.4" stroke-linecap="round"/></g>`;
Object.assign(ICONS, seaIcons(BUILD_INK, P.ink)); // build icons in neutral ink (UI, not a seat) · ⚓ Seafarers: ship, pirate, gold, island, trade route
ICONS.settlement = `<g transform="translate(-6 6) scale(1.9)">${homeSvg(BUILD_INK)}</g>`;
ICONS.city = `<g transform="translate(0 4) scale(1.45)">${citySvg(BUILD_INK)}</g>`;
ICONS.trade = `<path d="M-36,-10 Q-36,-28 -14,-28 H14 V-38 L36,-20 L14,-2 V-12 H-12 Q-20,-12 -20,-4Z" fill="${P.roof}" ${o("#8E4429")}/><path d="M36,10 Q36,28 14,28 H-14 V38 L-36,20 L-14,2 V12 H12 Q20,12 20,4Z" fill="${P.sea1}" ${o(P.sea0)}/>`;
ICONS.bank = `${sh(0, 42, 40, 5, 0.14)}<path d="M-40,-14 L0,-38 L40,-14Z" fill="${P.terra[0]}" ${o(P.terra[1])}/><rect x="-38" y="-14" width="76" height="7" fill="#F4EEE1" ${o("#A69A7E")}/><g fill="#F4EEE1" ${o("#A69A7E", 1.6)}>${[-28, -10, 6, 22].map((x) => `<rect x="${x}" y="-7" width="8" height="34"/>`).join("")}</g><rect x="-42" y="27" width="84" height="9" rx="1.5" fill="${P.wheat[2]}" ${o("#B48F45")}/><circle cx="0" cy="-22" r="5" fill="#E2C27A" ${o("#8A6A2C", 1.4)}/>`;
ICONS.dice = `${sh(2, 40, 40, 5, 0.14)}${dieFace(3, -16, 10, -10, 0.62)}${dieFace(5, 18, -8, 12, 0.58)}`;
ICONS.endTurn = `${sh(0, 42, 24, 4, 0.14)}<path d="M-20,-36 H20 M-20,36 H20" stroke="#B9651F" stroke-width="5" stroke-linecap="round"/><path d="M-16,-34 Q-16,-8 0,0 Q-16,8 -16,34 H16 Q16,8 0,0 Q16,-8 16,-34Z" fill="#F4EEE1" fill-opacity=".8" ${o("#A69A7E")}/><path d="M-9,-20 Q0,-12 9,-20Z M-12,30 Q0,14 12,30Z" fill="${P.wheat[0]}"/>`;
ICONS.hint = `<circle cy="-12" r="34" fill="#F8DA8E" opacity=".35"/><path d="M0,-36 Q24,-36 24,-12 Q24,2 12,12 V22 H-12 V12 Q-24,2 -24,-12 Q-24,-36 0,-36Z" fill="#F6CE6A" ${o("#B48F45")}/><rect x="-11" y="22" width="22" height="12" rx="3" fill="#A9B2B6" ${o("#6C777E", 1.6)}/><path d="M-10,-20 Q-8,-28 0,-28" stroke="#FBF6EA" stroke-width="3" fill="none" stroke-linecap="round"/>`;
ICONS.settings = `<path d="${gear}" fill="#5DB3B5" ${o("#2B8C98")}/><circle r="20" fill="#3CA9B0" opacity=".35"/><circle r="11" fill="#FBF6EA" ${o("#2B8C98")}/>`;
ICONS.log = `<rect x="-30" y="-36" width="8" height="72" rx="3" fill="#3CA9B0" ${o("#2B8C98")}/><rect x="-26" y="-36" width="52" height="72" rx="4" fill="#FBF6EA" ${o("#2B8C98")}/><path d="M-16,-20 H16 M-16,-8 H16 M-16,4 H10 M-16,16 H14" stroke="#9CCFCB" stroke-width="3" stroke-linecap="round"/><path d="M14,-36 V-14 l6,-5 6,5 V-36" fill="${P.roof}"/>`;
ICONS.robber = `<g transform="scale(1.15)">${robberSvg}</g>`;
ICONS.longestRoad = `<path d="M-42,38 Q-36,8 -8,10 Q20,12 16,-10 Q12,-30 36,-36" fill="none" stroke="#B9A57E" stroke-width="16" stroke-linecap="round"/><path d="M-42,38 Q-36,8 -8,10 Q20,12 16,-10 Q12,-30 36,-36" fill="none" stroke="#E7D7B2" stroke-width="12" stroke-linecap="round"/>
  <g transform="translate(-18 -18)"><path d="M-7,6 L-12,26 -5,22 -2,28 2,10Z M7,6 L12,26 5,22 2,28 -2,10Z" fill="${P.roof}" ${o("#8E4429", 1.4)}/><circle r="14" fill="#E2C27A" ${o("#8A6A2C")}/><circle r="9" fill="none" stroke="#C9A04A" stroke-width="1.6"/></g>`;
ICONS.largestArmy = `${sh(0, 40, 30, 5, 0.14)}<path d="M-24,32 V-6 Q-24,-34 0,-34 Q24,-34 24,-6 V32Z" fill="#C2C9CE" ${o("#6C777E")}/><path d="M0,-34 Q24,-34 24,-6 V32 H6 V-34Z" fill="#8C969C" opacity=".6"/><path d="M-16,-6 H16 M0,-6 V20" stroke="#3B444B" stroke-width="6" stroke-linecap="round"/><path d="M0,-34 Q10,-46 26,-42" stroke="${P.roof}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
ICONS.vp = `<path d="M0,-38 l11,22.6 25,3.6 -18,17.6 4.3,24.8 -22.3,-11.7 -22.3,11.7 4.3,-24.8 -18,-17.6 25,-3.6Z" fill="#E2C27A" ${o("#8A6A2C")}/><path d="M0,-38 l11,22.6 25,3.6 -18,17.6 4.3,24.8 -22.3,-11.7Z" fill="#C9A04A" opacity=".6"/>`;
ICONS.cards = `<g ${o("#B48F45")}><rect x="-30" y="-32" width="38" height="54" rx="5" fill="${P.wheat[0]}" transform="rotate(-14 -11 -5)"/><rect x="-14" y="-30" width="38" height="54" rx="5" fill="${P.olive[0]}" transform="rotate(3 5 -3)"/><rect x="-2" y="-24" width="38" height="54" rx="5" fill="#FBF6EA" transform="rotate(17 17 3)"/></g><circle cx="17" cy="4" r="7" fill="${P.terra[0]}" transform="rotate(17 17 3)"/>`;
ICONS.devcard = `<rect x="-24" y="-34" width="48" height="68" rx="6" fill="${P.sea0}" ${o("#1E4E55")}/><rect x="-17" y="-27" width="34" height="54" rx="3" fill="none" stroke="#E2C27A" stroke-width="1.6"/><path d="M0,-12 l4.6,9.4 10.4,1.5 -7.5,7.3 1.8,10.3 -9.3,-4.9 -9.3,4.9 1.8,-10.3 -7.5,-7.3 10.4,-1.5Z" fill="#E2C27A"/>`;
ICONS.build = `<g transform="rotate(-38)"><rect x="-4" y="-12" width="8" height="54" rx="3" fill="${P.terra[0]}" ${o(P.terra[1], 1.8)}/><path d="M-24,-28 H16 Q26,-28 26,-20 V-12 H-24Z" fill="#93A2B4" ${o("#62738A")}/></g><path d="M-34,40 H20" stroke="#EDC25E" stroke-width="3" stroke-linecap="round"/>`;
ICONS.fit = `<g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M-32,-12 V-32 H-12 M12,-32 H32 V-12 M32,12 V32 H12 M-12,32 H-32 V12"/></g><path d="${hexPath(0, 0, 14)}" fill="currentColor" opacity=".6"/>`;
ICONS.zoomIn = zoom(1);
ICONS.zoomOut = zoom(0);
// App logo: the app icon art (three hexes with trees / wheat / bricks, house, sailboat; assets/icons/ui-logo.svg), fitted to the -50..50 icon box
ICONS.logo = `<g transform="scale(0.2717) translate(-256 -256)"><g fill="none" stroke="#fff" stroke-width="30" stroke-linejoin="round" opacity=".22" transform="matrix(1.04 0 0 1.024 -10.1 -8.3)"><path d="M230.95,102 Q250,91 269.05,102 L316.68,129.5 Q335.74,140.5 335.74,162.5 L335.74,217.5 Q335.74,239.5 316.68,250.5 L269.05,278 Q250,289 230.95,278 L183.32,250.5 Q164.26,239.5 164.26,217.5 L164.26,162.5 Q164.26,140.5 183.32,129.5 Z" fill="#fff"/><path d="M301.96,225 Q321.01,214 340.07,225 L387.7,252.5 Q406.75,263.5 406.75,285.5 L406.75,340.5 Q406.75,362.5 387.7,373.5 L340.07,401 Q321.01,412 301.96,401 L254.33,373.5 Q235.28,362.5 235.28,340.5 L235.28,285.5 Q235.28,263.5 254.33,252.5 Z" fill="#fff"/><path d="M159.93,225 Q178.99,214 198.04,225 L245.67,252.5 Q264.72,263.5 264.72,285.5 L264.72,340.5 Q264.72,362.5 245.67,373.5 L198.04,401 Q178.99,412 159.93,401 L112.3,373.5 Q93.25,362.5 93.25,340.5 L93.25,285.5 Q93.25,263.5 112.3,252.5 Z" fill="#fff"/></g><g transform="matrix(1.04 0 0 1.024 -10.1 -8.3)"><path d="M230.95,102 Q250,91 269.05,102 L316.68,129.5 Q335.74,140.5 335.74,162.5 L335.74,217.5 Q335.74,239.5 316.68,250.5 L269.05,278 Q250,289 230.95,278 L183.32,250.5 Q164.26,239.5 164.26,217.5 L164.26,162.5 Q164.26,140.5 183.32,129.5 Z" fill="#F7E1AC"/><path d="M301.96,225 Q321.01,214 340.07,225 L387.7,252.5 Q406.75,263.5 406.75,285.5 L406.75,340.5 Q406.75,362.5 387.7,373.5 L340.07,401 Q321.01,412 301.96,401 L254.33,373.5 Q235.28,362.5 235.28,340.5 L235.28,285.5 Q235.28,263.5 254.33,252.5 Z" fill="#F7E1AC"/><path d="M159.93,225 Q178.99,214 198.04,225 L245.67,252.5 Q264.72,263.5 264.72,285.5 L264.72,340.5 Q264.72,362.5 245.67,373.5 L198.04,401 Q178.99,412 159.93,401 L112.3,373.5 Q93.25,362.5 93.25,340.5 L93.25,285.5 Q93.25,263.5 112.3,252.5 Z" fill="#F7E1AC"/></g><g transform="matrix(1.04 0 0 1.04 -10.1 -12.6)"><path d="M239.61,119 Q250,113 260.39,119 L306.29,145.5 Q316.68,151.5 316.68,163.5 L316.68,216.5 Q316.68,228.5 306.29,234.5 L260.39,261 Q250,267 239.61,261 L193.71,234.5 Q183.32,228.5 183.32,216.5 L183.32,163.5 Q183.32,151.5 193.71,145.5 Z" fill="#3FA05A"/><path d="M310.62,242 Q321.01,236 331.41,242 L377.31,268.5 Q387.7,274.5 387.7,286.5 L387.7,339.5 Q387.7,351.5 377.31,357.5 L331.41,384 Q321.01,390 310.62,384 L264.72,357.5 Q254.33,351.5 254.33,339.5 L254.33,286.5 Q254.33,274.5 264.72,268.5 Z" fill="#E36C43"/><path d="M168.59,242 Q178.99,236 189.38,242 L235.28,268.5 Q245.67,274.5 245.67,286.5 L245.67,339.5 Q245.67,351.5 235.28,357.5 L189.38,384 Q178.99,390 168.59,384 L122.69,357.5 Q112.3,351.5 112.3,339.5 L112.3,286.5 Q112.3,274.5 122.69,268.5 Z" fill="#F5BC3C"/></g><g fill="#2A7B42" stroke="#2A7B42" stroke-width="3" stroke-linejoin="round"><path d="M227.8,125 L208,163.2 H246 Z"/><path d="M267.8,109 L247.5,155.5 H288.5 Z"/></g><path d="M123.5,316.5 L133.5,326.5 L143.5,316.5 M123.5,328.5 L133.5,338.5 L143.5,328.5 M133.5,326.5 V349 M143.5,316.5 L153.5,326.5 L163.5,316.5 M143.5,328.5 L153.5,338.5 L163.5,328.5 M153.5,326.5 V349 M163.5,316.5 L173.5,326.5 L183.5,316.5 M163.5,328.5 L173.5,338.5 L183.5,328.5 M173.5,326.5 V349" fill="none" stroke="#D7951B" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"/><g fill="#B94E2C"><rect x="317" y="312" width="28" height="13" rx="4"/><rect x="349" y="312" width="27.5" height="13" rx="4"/><rect x="333" y="330" width="27.5" height="13" rx="4"/><rect x="365" y="330" width="27.5" height="13" rx="4"/></g><path d="M200,308 V246 L250,200 L300,246 V308Z" fill="#fff"/><rect x="240" y="274" width="20" height="34" rx="6" fill="#E8643C"/><path d="M189,249 L250,195 L311,249" fill="none" stroke="#2F62D6" stroke-width="24" stroke-linejoin="round" stroke-linecap="round"/><path d="M347,169.5 H420 L412,180 Q408,186.5 398,186.5 H369 Q359,186.5 355,180Z" fill="#173B57"/><path d="M356,165.5 Q360,142 376.5,130.5 V165.5Z" fill="#FFF4E2"/><path d="M382,165.5 V123.5 Q411,136 415,165.5Z" fill="#fff"/><path d="M382,119 L394,122.5 L382,127Z" fill="#E8643C"/></g>`;
ICONS.undo = `<path d="M-14,-22 L-28,-8 L-14,6" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M-26,-8 H8 Q28,-8 28,12 Q28,30 8,30 H-6" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>`;
ICONS.close = `<path d="M-18,-18 L18,18 M18,-18 L-18,18" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>`;
ICONS.check = `<path d="M-24,0 L-8,16 L24,-18" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`;
ICONS.chevron = `<path d="M-16,-6 L0,10 L16,-6" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;
ICONS.plus = `<path d="M0,-20 V20 M-20,0 H20" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>`;
ICONS.minus = `<path d="M-20,0 H20" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>`;

}
buildIcons();

/* ------------------------------------------------------------------ avatars: flat illustrated portraits */
const face = (skin, sk2, ink, mood = 0) => `<ellipse cx="0" cy="-6" rx="17" ry="20" fill="${skin}" stroke="${sk2}" stroke-width="1.2"/>
  <path d="M6,-24 Q17,-18 17,-4 Q16,10 4,14 Q12,0 6,-24Z" fill="${sk2}" opacity=".35"/>
  <path d="M-10,-12 q4,-2.4 7,0 M3,-12 q4,-2.4 7,0" stroke="${ink}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <ellipse cx="-6.5" cy="-6.5" rx="1.7" ry="2.1" fill="${ink}"/><ellipse cx="6.5" cy="-6.5" rx="1.7" ry="2.1" fill="${ink}"/>
  <path d="M0.5,-4 Q-1.5,2 1.5,3" stroke="${sk2}" stroke-width="1.4" fill="none" stroke-linecap="round"/>
  <path d="M-5,${7 + mood} Q0,${10 - mood} 5,${7 + mood}" stroke="${ink}" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <circle cx="-10" cy="2" r="3.2" fill="#E8907A" opacity=".22"/><circle cx="10" cy="2" r="3.2" fill="#E8907A" opacity=".22"/>`;
const bust = (bg, cloth, cl2, skin, sk2) => `<circle r="50" fill="${bg}"/><path d="M-38,52 Q-38,20 0,18 Q38,20 38,52Z" fill="${cloth}" stroke="${cl2}" stroke-width="1.2"/><path d="M-7,8 h14 v12 q-7,5 -14,0Z" fill="${sk2}"/>`;
const AVP = {
  beginner: () => bust("#E9F2DA", "#8AAE58", "#6A8E42", "#F1D2B6", "#CFA588") + `<path d="M-19,-6 Q-24,-34 0,-32 Q24,-34 19,-6 Q18,-22 4,-24 Q-14,-26 -19,-6Z" fill="#C8873E" stroke="#9A6328" stroke-width="1.2"/>` + face("#F1D2B6", "#CFA588", "#3A2A20", 1) + `<path d="M0,-32 Q-3,-42 -11,-44 Q-5,-37 0,-32 Q4,-41 12,-41 Q6,-35 0,-32" fill="#5A7B34"/>`,
  intermediate: () => bust("#D8F0EE", "#3CA9B0", "#2B8C98", "#DDB08E", "#B88566") + `<path d="M-19,-8 Q-21,-34 0,-32 Q21,-34 19,-8 Q16,-20 6,-22 Q-4,-16 -19,-8Z" fill="#2C2622" stroke="#1A1614" stroke-width="1.2"/>` + face("#DDB08E", "#B88566", "#2A2420") + `<g fill="none" stroke="#5C4A3A" stroke-width="1.6"><circle cx="-6.5" cy="-6.5" r="5.4"/><circle cx="6.5" cy="-6.5" r="5.4"/><path d="M-1.2,-7 h2.4"/></g>`,
  expert: () => bust("#F5E7CC", "#8B5FA8", "#62407A", "#EED0B8", "#C8A48C") + `<path d="M-18,-8 Q-22,-32 0,-31 Q22,-32 18,-8 Q16,-18 0,-20 Q-16,-18 -18,-8Z" fill="#E6E2DA" stroke="#B8B2A6" stroke-width="1.2"/>` + face("#EED0B8", "#C8A48C", "#3A2E28") + `<path d="M-20,-22 Q-10,-30 0,-28 Q10,-30 20,-22" stroke="#C9A04A" stroke-width="3" fill="none"/>${[-16, -8, 8, 16].map((x) => `<ellipse cx="${x}" cy="${-26 - (Math.abs(x) < 10 ? 2 : 0)}" rx="3" ry="1.6" fill="#7A9B47" transform="rotate(${x * 2} ${x} -26)"/>`).join("")}`,
};

/* ------------------------------------------------------------------ cards */
const CARD = {
  wood: { acc: "#57744A" }, brick: { acc: "#A35837" }, sheep: { acc: "#7E8C4E" }, wheat: { acc: "#B08A3A" }, ore: { acc: "#5F6B72" },
  knight: { acc: "#2F5FA6", sky: ["#E9EEF2", "#C9D6DE"] }, roadBuilding: { acc: "#A35837", sky: ["#F4EBDA", "#E2D3B3"] }, yearOfPlenty: { acc: "#7E8C4E", sky: ["#F4EDD6", "#E6D9A8"] },
  monopoly: { acc: "#8A6A2C", sky: ["#F3E9D8", "#E3D0AE"] }, victoryPoint: { acc: "#B08A3A", sky: ["#F6EEDC", "#EAD9B2"] },
};
function card(k, mini) {
  const c = CARD[k], res = RESOURCE_KEYS.includes(k), id = "ca" + k + (mini ? "m" : ""), name = RES_NAME[k] || DEV_NAME[k];
  const W = mini ? { x: 14, y: 14, w: 222, h: 254 } : { x: 18, y: 18, w: 214, h: 196 };
  const cx = W.x + W.w / 2, cy = W.y + W.h / 2;
  const scene = res
    ? `<g transform="translate(${cx} ${cy + 6}) scale(${mini ? 1.55 : 1.35})"><use href="#ta-${k}" x="-87" y="-100" width="174" height="200"/></g>`
    : `<rect x="0" y="0" width="250" height="350" fill="url(#${id}-sky)"/><path d="M0,${cy + 40} Q60,${cy + 10} 120,${cy + 30} Q190,${cy + 6} 250,${cy + 28} V350 H0Z" fill="${P.olive[2]}" opacity=".55"/><path d="M0,${cy + 62} Q80,${cy + 44} 150,${cy + 58} Q210,${cy + 50} 250,${cy + 60} V350 H0Z" fill="${P.olive[0]}" opacity=".5"/>${cypress(cx - 78, cy + 52, 34)}${cypress(cx - 64, cy + 56, 26)}${cypress(cx + 80, cy + 50, 30)}`;
  const hero = res
    ? `<ellipse cx="${cx}" cy="${cy + (mini ? 70 : 56)}" rx="${mini ? 70 : 56}" ry="${mini ? 16 : 13}" fill="#FBF6EA" opacity=".35"/><g transform="translate(${cx} ${cy + (mini ? 34 : 26)}) scale(${mini ? 1.15 : 0.95})">${ICONS[k]}</g>`
    : `<g transform="translate(${cx} ${cy + (mini ? 0 : 2)}) scale(${mini ? 1.75 : 1.45})">${ICONS[k]}</g>`;
  const ty = mini ? 312 : 262, nt = night();
  // night: a dark paper frame, the illustration under a soft dusk veil (dimmed, never inverted; v0.85 13% — the mockup's
  // 24% read too dark in the hand), light card names
  const paper = dusk() ? 'fill="#2E2438" stroke="#4A3B57"' : nt ? 'fill="#1E2C33" stroke="#34474F"' : 'fill="#FBF6EA" stroke="#D8CCB0"', nameInk = nt ? "#F3E8DE" : P.ink;
  return `<defs><clipPath id="${id}-w"><rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" rx="10"/></clipPath><linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.sky ? c.sky[0] : "#fff"}"/><stop offset="1" stop-color="${c.sky ? c.sky[1] : "#fff"}"/></linearGradient>
    <linearGradient id="${id}-veil" x1="0" y1="0" x2="0" y2="1"><stop offset=".6" stop-color="#FBF6EA" stop-opacity="0"/><stop offset="1" stop-color="#1E2A2E" stop-opacity=".18"/></linearGradient></defs>
    <rect x="1" y="1" width="248" height="348" rx="16" ${paper} stroke-width="1.4"/>
    <rect x="7" y="7" width="236" height="336" rx="12" fill="none" stroke="${c.acc}" stroke-opacity=".55" stroke-width="1"/>
    <g clip-path="url(#${id}-w)">${scene}${hero}<rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" fill="url(#${id}-veil)"/>${nt ? `<rect x="0" y="0" width="250" height="350" fill="${dusk() ? "#3A1A3A" : "#0B1D27"}" opacity="${dusk() ? ".10" : ".13"}"/>` : ""}</g>
    <rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" rx="10" fill="none" stroke="#5C5440" stroke-opacity=".25" stroke-width="1"/>
    ${mini ? `<text x="125" y="${ty}" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="650" font-size="${name.length > 11 ? 27 : 34}" fill="${nameInk}">${name}</text>`
      : `<text x="125" y="240" text-anchor="middle" font-family="Figtree, system-ui, sans-serif" font-weight="700" font-size="10" letter-spacing="2.6" fill="${c.acc}">${res ? "RESOURCE" : "DEVELOPMENT"}</text>
    <text x="125" y="${ty + 6}" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="650" font-size="${name.length > 11 ? 25 : 30}" fill="${nameInk}">${name}</text>
    <path d="M78,${ty + 20} H116 M134,${ty + 20} H172" stroke="${c.acc}" stroke-opacity=".6" stroke-width="1"/><path d="M125,${ty + 16} l4,4 -4,4 -4,-4Z" fill="${c.acc}" opacity=".8"/>
    <text x="125" y="${ty + 44}" text-anchor="middle" font-family="Figtree, system-ui, sans-serif" font-weight="500" font-size="13" fill="${nt ? "#AEBABD" : "#5E676A"}">${wrap(CARD_TEXT[k], 30).map((l, i, a) => `<tspan x="125" dy="${i ? 16 : 0}">${l}${i < a.length - 1 ? " " : ""}</tspan>`).join("")}</text>`}`;
}
const cardBack = () => `<rect x="1" y="1" width="248" height="348" rx="16" fill="${P.sea0}" stroke="#1E4E55" stroke-width="1.4"/><rect x="9" y="9" width="232" height="332" rx="11" fill="none" stroke="#E2C27A" stroke-opacity=".7" stroke-width="1.2"/>
  <g opacity=".14" stroke="#fff" stroke-width="1.4" fill="none">${Array.from({ length: 12 }, (_, i) => `<path d="M20,${36 + i * 26} q13,-6 26,0 t26,0 t26,0 t26,0 t26,0 t26,0 t26,0 t26,0"/>`).join("")}</g>
  <g transform="translate(125 175) scale(1.5)">${ICONS.logo}</g>`;

/* ------------------------------------------------------------------ board layers (baked once per size) */
const boardDefs = () => `${Object.entries(SCN).map(([k, fn]) => `<symbol id="ta-${k}" viewBox="-87 -100 174 200" overflow="visible">${fn()}</symbol>`).join("")}
  ${dusk() // low sun: a warm peach highlight from the upper left, a violet shade lower right
    ? `<linearGradient id="a-light" x1="0" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#FFB27A" stop-opacity=".26"/><stop offset=".5" stop-color="#FF9A6A" stop-opacity=".04"/><stop offset="1" stop-color="#2A1640" stop-opacity=".30"/></linearGradient>`
    : night() // moonlight: a cool highlight from the upper left, deeper shade lower right
    ? `<linearGradient id="a-light" x1="0" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#CFE4FF" stop-opacity=".16"/><stop offset=".5" stop-color="#0A1A26" stop-opacity=".06"/><stop offset="1" stop-color="#05121A" stop-opacity=".30"/></linearGradient>`
    : `<linearGradient id="a-light" x1="0" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#FFF6DE" stop-opacity=".22"/><stop offset=".5" stop-color="#FFF6DE" stop-opacity="0"/><stop offset="1" stop-color="#14262A" stop-opacity=".16"/></linearGradient>`}
  <filter id="a-coast" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".011" numOctaves="3" seed="7"/><feDisplacementMap in="SourceGraphic" scale="30"/></filter>
  <filter id="a-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
  <filter id="a-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="2" dy="3" stdDeviation="2.4" flood-color="#1B2A2A" flood-opacity=".28"/></filter>
  <clipPath id="a-hexclip"><path d="${HEX}"/></clipPath>`;

/** w92 the seasonal look: soft drifts of snow on the outer side of the beach, a few longer and shorter ones along each coast edge
 *  (placed by a hash of the edge, so the same board always gets the same drifts; no random stream). */
function coastDrifts(centers) {
  const key = (x, y) => `${Math.round(x / 5)},${Math.round(y / 5)}`, land = new Set(centers.map((c) => key(c.x, c.y))), hash = (x, y, k) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
  let d = "";
  centers.forEach((c) => {
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i, nx = Math.cos(a), ny = Math.sin(a); // (pointy-top hexes: neighbours across the edges at 0, 60, ... degrees)
      if (land.has(key(c.x + nx * 173.2, c.y + ny * 173.2))) continue; // an inner edge
      const tx = -ny, ty = nx, n = hash(c.x, c.y, i) < 0.45 ? 1 : 2;
      for (let k = 0; k < n; k += 1) {
        if (hash(c.x, c.y, i * 7 + k) < 0.18) continue; // (now and then a gap)
        const len = 16 + hash(c.x, c.y, i * 3 + k + 11) * 38, off = (n === 1 ? 0 : k ? 26 : -26) + (hash(c.x, c.y, i + k * 5 + 3) - 0.5) * 26, out = 97 + hash(c.x, c.y, i * 11 + k) * 6, w = 3.2 + hash(c.x, c.y, i * 13 + k) * 3.4;
        const mx = c.x + nx * out + tx * off, my = c.y + ny * out + ty * off, ex = tx * len / 2, ey = ty * len / 2;
        d += `M${f(mx - ex)},${f(my - ey)} Q${f(mx + nx * w * 1.6)},${f(my + ny * w * 1.6)} ${f(mx + ex)},${f(my + ey)} Q${f(mx - nx * w * 0.5)},${f(my - ny * w * 0.5)} ${f(mx - ex)},${f(my - ey)}Z `;
      }
    }
  });
  return `<path d="${d}" fill="${SNOW}" stroke="${SNOW2}" stroke-width="1" stroke-linejoin="round" opacity="${night() ? ".7" : ".95"}"/>`;
}

/** Shallows + beach under the tiles. `centers` = hex centres in art units. */
function island(centers) {
  const p = (grow) => centers.map((h) => hexPath(h.x, h.y, 100 + grow)).join(" ");
  return `<g filter="url(#a-coast)">
    <path d="${p(80)}" fill="${P.shallow}" stroke="${P.shallow}" stroke-width="40" stroke-linejoin="round" opacity=".35"/>
    <path d="${p(48)}" fill="${P.shallow}" stroke="${P.shallow}" stroke-width="26" stroke-linejoin="round" opacity=".6"/>
    <path d="${p(30)}" fill="none" stroke="${P.foam}" stroke-width="4" stroke-linejoin="round" opacity=".45"/>
    <path d="${p(22)}" fill="${P.sand2}" stroke="${P.sand2}" stroke-width="14" stroke-linejoin="round"/>
    <path d="${p(12)}" fill="${P.sand}" stroke="${P.sand}" stroke-width="10" stroke-linejoin="round"/>
    ${snowy() ? coastDrifts(centers) : ""}</g>
    <path d="${p(3)}" fill="${night() ? "#8A7B5C" : "#CDB98C"}"/>`;
}
const EDGE = { wood: "forest", sheep: "pasture", wheat: "wheat", brick: "terra", ore: "slate", desert: "desert", gold: "wheat" };
const tile = (t) => `<g clip-path="url(#a-hexclip)" transform="scale(.968)"><use href="#ta-${t}" x="-87" y="-100" width="174" height="200"/><path d="${hexPath(0, 0, 94)}" fill="none" stroke="${(P[EDGE[t]] || P.desert)[0]}" stroke-width="22" stroke-linejoin="round" opacity=".5"/><path d="${HEX}" fill="url(#a-light)"/></g>
  <path d="${hexPath(0, 0, 96.8)}" fill="none" stroke="${night() ? "#0A161C" : "#5C5440"}" stroke-opacity="${night() ? ".55" : ".35"}" stroke-width="1.4" stroke-linejoin="round"/>
  <path d="M-83,44 L-83,-47 L0,-95 L83,-47" fill="none" stroke="${night() ? "#D8E8F0" : "#FFF8E8"}" stroke-opacity="${night() ? ".18" : ".35"}" stroke-width="1.4" stroke-linejoin="round"/>`;
const glow = () => `<path d="${hexPath(0, 0, 97)}" fill="none" stroke="#FFE9A8" stroke-width="16" filter="url(#a-glow)"/><path d="${hexPath(0, 0, 93)}" fill="#FFF4CF" opacity=".14" stroke="#FFF1C2" stroke-width="3.4"/>`;

/**
 * Harbour (v0.78): a cream pill in the sea off the coast — for 2:1 the painted resource icon beside the ratio
 * with an outline in the resource's colour (accent only, never a solid fill that could read as a player), for
 * 3:1 just the ratio — two plank piers to the coast corners (v0.81: each ends in a small accent tick, drawn live by the
 * board under the pieces, instead of a dot on the corner), and a small
 * sailing boat beside the pill wherever one fits (layout: harbourBadges, p.badge).
 * Text is returned as labels so the canvas draws it with the page font (fonts don't load in rasterised SVG).
 * p = { a, b, mx, my, nx, ny, res, ratio, s, badge, piers } in art units.
 */
const PORT_TONE = { wood: "#3E9A4E", brick: "#D8613C", sheep: "#86BF3C", wheat: "#E3A21F", ore: "#7D8DA5" };
const PORT_ANY = { fill: "#F7F1E3", ring: "#CDBB94", dot: "#7E949B" };
// night: cream pills a touch dimmer than Light's paper (no glare), darker piers, moonlit sails
const PORT_NIGHT = { pill: "#EFE6CF", any: "#E6DECB", ring: "#B7A47C", pier: ["#4A3D2C", "#8E7C60", "#6B5A43"], sail: ["#C9C2B0", "#B5AE9C"] };
const harbourBoat = (sh, flip) => `<g transform="translate(${f(sh.x)} ${f(sh.y + 13 * sh.scale)}) scale(${+(flip * sh.scale).toFixed(3)} ${+sh.scale.toFixed(3)})" filter="url(#a-shadow)"><path d="M-28,2 L28,2 Q24,14 16,14 L-20,14 Q-26,11 -28,2Z" fill="#9A6B45"/><path d="M-24,6 H24" stroke="#C49770" stroke-width="1.4"/>
  <path d="M-2,2 V-40" stroke="#5C4630" stroke-width="2"/><path d="M0,-38 Q22,-22 20,-2 L0,-2Z" fill="${night() ? PORT_NIGHT.sail[0] : "#F7F1E2"}"/><path d="M-4,-30 Q-18,-18 -16,-2 L-4,-2Z" fill="${night() ? PORT_NIGHT.sail[1] : "#EDE4CF"}"/></g>
  <path d="M${f(sh.x - 20 * sh.scale)},${f(sh.y + 30 * sh.scale)} q${f(20 * sh.scale)},${f(5 * sh.scale)} ${f(40 * sh.scale)},0" stroke="#fff" stroke-opacity="${night() ? ".2" : ".4"}" stroke-width="${f(2 * sh.scale)}" fill="none"/>${night() ? boatLantern(sh, flip) : ""}`;
// night: a tiny lantern on the stern of each harbour boat (static)
const boatLantern = (sh, fl) => {
  const s = sh.scale, x = sh.x + fl * s * 20, y = sh.y + 10 * s;
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(7 * s)}" fill="${LAMP}" opacity=".22"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(3.4 * s)}" fill="${LAMP}" opacity=".45"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(1.8 * s)}" fill="${LAMP_CORE}"/>`;
};
function port(p) {
  const q = p.badge, s = p.s || 1, tone = p.res ? PORT_TONE[p.res] : PORT_ANY.dot;
  const pier = (pr) => {
    const d = pierD(pr);
    const [c0, c1, c2] = night() ? PORT_NIGHT.pier : ["#7E6A50", "#C7AE88", "#9C8564"];
    return `<g fill="none" stroke-linejoin="round"><path d="${d}" stroke="${c0}" stroke-width="${f(6.4 * s)}" stroke-linecap="round"/><path d="${d}" stroke="${c1}" stroke-width="${f(3.8 * s)}" stroke-linecap="round"/><path d="${d}" stroke="${c2}" stroke-width="${f(3.8 * s)}" stroke-dasharray="1 ${f(4 * s)}"/></g>`;
  };
  const R = (fill, extra = "") => `<rect x="${f(q.x - q.w / 2)}" y="${f(q.y - q.h / 2)}" width="${f(q.w)}" height="${f(q.h)}" rx="${f(q.r)}" fill="${fill}" ${extra}/>`;
  const ic = q.icon;
  const svg = `<g>${p.piers.map(pier).join("")}${q.ship && !p.noBoat ? harbourBoat(q.ship, q.ship.flip) : ""}
    ${R(dusk() ? (p.res ? "#FBF5E6" : "#FAF3E2") : night() ? (p.res ? PORT_NIGHT.pill : PORT_NIGHT.any) : p.res ? "#FBF6EA" : PORT_ANY.fill, 'filter="url(#a-shadow)"')}${R("none", `stroke="${p.res ? tone : night() ? PORT_NIGHT.ring : PORT_ANY.ring}" stroke-width="${f((p.res ? 2.2 : 1.6) * s)}"`)}
    ${ic ? `<circle cx="${f(ic.x)}" cy="${f(ic.y)}" r="${f(ic.size / 2 + 1 * s)}" fill="${tone}" opacity=".2"/><g transform="translate(${f(ic.x)} ${f(ic.y + ic.size * 0.04)}) scale(${+(ic.size / 84).toFixed(4)})">${ICONS[p.res]}</g>` : ""}</g>`;
  return { svg, labels: [{ x: q.text.x, y: q.text.y, text: p.ratio, size: q.text.size, color: P.ink, weight: 800 }], tick: { fill: tone, line: "rgba(43,36,26,.62)" } };
}

/** Number token, drawn on the canvas (so the number uses the loaded display font). Pips: round dots in
 *  the digit's colour, hung a fixed gap under the digits' baseline. */
// night: cream discs a touch dimmer than Light's paper (so they don't glare), dark digits, a deeper red 6/8 (AA on cream)
const TOKEN = {
  day: { fill: "#FBF6EA", ring: "#CDBB94", inner: "#E7DCC2", ink: P.ink, hot: "#B5452A" },
  night: { fill: "#EFE6CF", ring: "#B7A47C", inner: "#DCCFAF", ink: "#26303A", hot: "#B03A22" },
  dusk: { fill: "#F6EAD8", ring: "#C9A27A", inner: "#E6D2B8", ink: "#2A2433", hot: "#AE3420" },
};
const tokenStyle = {
  r: 27, ...TOKEN[paletteId === "night" || paletteId === "dusk" ? paletteId : "day"],
  font: "'Outfit', system-ui, sans-serif", weight: "650", size: 24, hotSize: 28, dy: 7.5, hotDy: 8.5, pipY: 16, pipR: 2, pipGap: 5.2,
  labelFont: "'Figtree', system-ui, sans-serif",
};
tokenRef = tokenStyle;

/* ------------------------------------------------------------------ the theme object */
const ROAD_DAY = { shadow: "rgba(20,32,31,.3)", outer: 14, inner: 10, hi: 2.2, trim: 21, rim: "rgba(255,252,242,.5)", rimW: 2.5 };
const ROAD_NIGHT = { ...ROAD_DAY, shadow: "rgba(0,8,12,.5)", rim: "rgba(255,226,168,.72)", rimW: 3.6 };
const sunny = {
  id: "A",
  name: "Sunny Island",
  mood: "Soft-vivid Mediterranean light, calm illustrated terrain.",
  sample: "Aa",
  fonts: {
    families: ["Outfit", "Figtree"],
  },
  paletteDots: ["#3CA9B0", "#8AAE58", "#EDC25E", "#E07E5A", "#93A2B4"],
  confettiColors: ["#D9714E", "#E2C27A", "#3CA9B0", "#F4EEE1", "#7D8F55"],
  motion: { name: "Crisp & airy", k: 1, pop: "cubic-bezier(.3,1.3,.6,1)", out: "cubic-bezier(.22,1,.36,1)", inOut: "cubic-bezier(.65,0,.35,1)", fall: "cubic-bezier(.55,0,1,.45)", squash: [1.14, 0.88], bounces: 2, sway: 0 },
  // Seat → colour key (v0.75, colonist.io order). Seat 0 is the human (always red); seats 5–6
  // (ivory, purple) are appended by src/themes/seats.js. Portraits: src/themes/portraits.js.
  seatKeys: ["red", "blue", "orange", "green"],
  textColors: TEXT,
  pc: PC,
  /** Colour palette ("light" | "vivid"); returns true when it changed (caller re-bakes + reinstalls the sprite). */
  setPalette(id) {
    const changed = applyPalette(id);
    if (changed) buildIcons();
    return changed;
  },
  get paletteId() { return paletteId; },
  palette: P,
  canvasArt: true, // uses the SVG board renderer
  boardDefs, island, tile, glow, port, tokenStyle,
  get dimFill() { return night() ? "rgba(4,12,18,.5)" : "rgba(30,42,46,.38)"; },
  /** v0.85: seat text is checked against this surface (the night sheet is dark: text = the piece's light tone). */
  get seatPaper() { return dusk() ? DUSK_SHEET : night() ? NIGHT_SHEET : null; },
  get seaColors() { return [P.sea2, P.sea1, P.sea0]; },
  // night: lit houses (the robber stays dark); plainSettlement / plainCity = the unlit shapes (Classic borrows them)
  pieces: { settlement: (c) => { const sp = night() ? litHome(c) : home(c); return snowy() ? sp.concat(roofSnow("settlement")) : sp; }, city: (c) => { const sp = night() ? litCity(c) : cityArt(c); return snowy() ? sp.concat(roofSnow("city")) : sp; }, plainSettlement: home, plainCity: cityArt, robber: robberSpec, settlementDy: -2, cityDy: -4,
    chimneys: { settlement: [[10.5, -29]], city: [[17.5, -36], [-22.7, -15]] } },
  // ⚓ Seafarers (only drawn in a Seafarers game)
  sea: {
    ship: (c) => shipSpec(c, { sail: "#FBF6EA", sail2: "#EFE6D2" }),
    pirate: pirateSpec(),
    goldTile: () => tile("gold"),
    seaMark: { line: "rgba(255,255,255,.13)", wave: "rgba(230,250,244,.42)" },
    lane: "rgba(255,255,255,.9)",
    chip: { fill: "#F3D27A", ring: "#8A6A2C", ink: "#4A3A12" },
  },
  // thin, soft light rim around piece silhouettes. Night (v0.85): a stronger warm lamp rim, so a piece on terrain of its
  // own hue (green on forest, red on brick) still separates clearly from the dark tile.
  get road() { return night() ? ROAD_NIGHT : ROAD_DAY; },
  get rim() { return night() ? "rgba(255,226,168,.82)" : "rgba(255,252,242,.55)"; },
  get rimW() { return night() ? 3.6 : 2.5; },
  get hint() { return night() ? { halo: "rgba(255,214,140,.35)", fill: "#EFE6CF", ring: "#F0B45C", dot: "#F0B45C" } : { halo: "rgba(255,246,218,.35)", fill: "#FBF6EA", ring: "#D9714E", dot: "#D9714E" }; },
  get confirm() { return night() ? { fill: "#F0B45C", ring: "#1A2A30" } : { fill: "#D9714E", ring: "#FFF9F2" }; },
  robberDx: 46, robberDy: -12, tokenDy: 6,
  // DOM sprite: crisp UI glyphs over the palette icons; a getter so a palette re-bake (buildIcons) is picked up.
  // Card art keeps using ICONS directly.
  get icons() { return { ...ICONS, ...UI_ICONS }; },
  card, cardBack,
  // seat portraits: the shared persona drawings (src/themes/portraits.js), also used by B and Classic
  avatar: (preset, rig = false) => (AVP[preset] ? AVP[preset]() : portrait(preset, { tone: "A", rig })),
  avatarTone: (preset, tone, rig = false) => (AVP[preset] ? AVP[preset]() : portrait(preset, { tone, rig })),
  die: (n) => dieFace(n, 2, 2, 0, 1.08),
  swatch: () => `<svg viewBox="0 0 36 36"><rect width="36" height="36" fill="${P.sea1}"/><path d="M0,24 Q10,16 18,20 Q26,12 36,18 V36 H0Z" fill="${P.olive[0]}"/><path d="M0,30 Q18,26 36,30 V36 H0Z" fill="${P.sand}"/><circle cx="25" cy="10" r="5" fill="#E9C46A"/></svg>`,
  uiDefs: () => boardDefs(),
  pipCount,
};

export default sunny;
