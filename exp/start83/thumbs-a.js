// w83 mockup, variant A: the map cards drawn in the flat board's own style (its palette, houses and boat), with larger and fewer things per tile than
// the board has, so the land still reads at 130 px wide. An SVG string per map, no files. R = 100 per hex, like the board's art.
import { position } from "./positions.js";
import { specSvg } from "../../src/seafarers/art.js";
import { hexPath, f } from "../../src/themes/art-util.js";
const hex = (r) => hexPath(0, 0, r), at = (x, y, k, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${k})">${s}</g>`;
// what the picture shows, in hexes from the middle of the land: middle x, middle y, height (the width follows the card)
const FRAME = { island: [0, 0, 9.3], fog: [0, 0, 8.6], double: [0, 0, 12.1], seafarers: [0.1, 0.25, 12.4], lake: [0, 0, 9.3], isthmus: [0, 0, 9.6], shape: [0, 0, 10.6], randsea: [0, -0.2, 12] };
const BOATS = { island: [[-3.9, 2.6, 1]], double: [[-5.9, 3.4, -1]], seafarers: [[1.6, 1.9, 1], [-6, -2.5, -1]], lake: [[3.9, 2.8, -1]], isthmus: [[-3.6, 0.3, 1], [3.7, -0.4, -1]], shape: [[2.6, 3.4, 1]], randsea: [[-2.4, -3.6, 1]], fog: [] };
const ASK = { shape: [[-4.6, -2.6], [4.9, 2.4]], randsea: [[-6.7, -4.1], [7, 3.7]] };

function scene(res, P, night) {
  const tree = (x, y, r, c = P.forest) => `<path d="M${x},${y} v${-r}" stroke="#6B5A43" stroke-width="${r * 0.28}"/><circle cx="${x}" cy="${y - r * 1.35}" r="${r}" fill="${c[1]}"/><circle cx="${x - r * 0.16}" cy="${y - r * 1.5}" r="${r * 0.78}" fill="${c[2]}" opacity=".62"/>`;
  const fir = (x, y, h) => `<path d="M${x},${y - h} C${x + h * 0.34},${y - h * 0.4} ${x + h * 0.26},${y} ${x},${y} C${x - h * 0.26},${y} ${x - h * 0.34},${y - h * 0.4} ${x},${y - h}Z" fill="${P.cypress[1]}"/><path d="M${x - h * 0.04},${y - h * 0.86} C${x - h * 0.24},${y - h * 0.4} ${x - h * 0.18},${y - h * 0.08} ${x - h * 0.04},${y - h * 0.08}Z" fill="${P.cypress[2]}" opacity=".7"/>`;
  const wool = night ? "#CFD2CC" : "#FFFDF6", sheep = (x, y, k) => at(x, y, k, `<path d="M-5,4 v6 M5,4 v6" stroke="#4A4740" stroke-width="2.4"/><ellipse rx="11" ry="7.6" fill="${wool}" stroke="#A9A18C" stroke-width="1"/><circle cx="10" cy="-3" r="4" fill="#4A4740"/>`);
  const peak = (x, y, w, h) => `<path d="M${x - w},${y} L${x},${y - h} L${x + w},${y}Z" fill="${P.slate[0]}"/><path d="M${x},${y - h} L${x + w},${y} H${x + w * 0.1}Z" fill="${P.slate[1]}"/><path d="M${x},${y - h} l${w * 0.32},${h * 0.32} l${-w * 0.2},${-h * 0.03} l${-w * 0.13},${h * 0.1} l${-w * 0.14},${-h * 0.1} l${-w * 0.17},${h * 0.03}Z" fill="${night ? "#D5DEE6" : "#FFFFFF"}"/>`;
  switch (res) {
    case "wood": return [P.forest[0], P.forest[1], fir(-34, 4, 74) + tree(26, -4, 25) + tree(-6, 66, 27) + fir(46, 62, 66)];
    case "sheep": return [P.pasture[0], P.pasture[1], `<path d="M-110,10 Q-30,-40 30,-6 T110,-16 V110 H-110Z" fill="${P.pasture[2]}" opacity=".75"/>${sheep(-24, -22, 2.5)}${sheep(26, 36, 2.8)}`];
    case "wheat": return [P.wheat[0], P.wheat[1], `<g stroke="${P.wheat[1]}" stroke-width="7" fill="none" opacity=".75">${[-70, -44, -18, 8, 34, 60, 86].map((y) => `<path d="M-100,${y + 10} Q0,${y - 26} 100,${y + 10}"/>`).join("")}</g><g stroke="${P.wheat[2]}" stroke-width="5" fill="none">${[-57, -31, -5, 21, 47, 73].map((y) => `<path d="M-100,${y + 10} Q0,${y - 26} 100,${y + 10}"/>`).join("")}</g>`];
    case "brick": return [P.terra[0], P.terra[1], `<path d="M-110,-6 Q-20,-46 110,-14 V110 H-110Z" fill="${P.terra[2]}" opacity=".45"/><g stroke="${P.terra[1]}" stroke-width="4" fill="${P.terra[2]}">${[[-48, 30], [-8, 30], [-28, 8], [12, 8], [-8, -14]].map(([x, y]) => `<rect x="${x}" y="${y}" width="40" height="22" rx="2"/>`).join("")}</g>`];
    case "ore": return [P.slate[2], P.slate[1], peak(28, 34, 50, 84) + peak(-26, 56, 54, 104)];
    case "gold": return ["#E9C35A", "#B98A2A", `<g fill="#FFF0B0" stroke="#A87A20" stroke-width="5" stroke-linejoin="round"><path d="M-50,26 l8,-34 26,-12 26,16 4,26 -30,12Z"/><path d="M10,46 l6,-24 20,-8 18,12 2,20 -24,8Z"/></g>`];
    case "desert": return [P.desert[0], P.desert[1], `<path d="M-110,0 Q-40,-46 20,-8 T110,-20 V110 H-110Z" fill="${P.desert[2]}"/><path d="M-110,48 Q-20,10 40,44 T110,36 V110 H-110Z" fill="${P.desert[1]}" opacity=".7"/><path d="M4,28 v-62 M4,2 h-22 v-20 M4,10 h22 v-26" stroke="${P.olive[1]}" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`];
    case "lake": return [night ? "#2A7B86" : "#4DB4C6", night ? "#17505E" : "#2F93A8", ""];
    default: return null;
  }
}
const puff = (x, y, k, c, o) => `<g transform="translate(${f(x)} ${f(y)}) scale(${k})" fill="${c}" opacity="${o}"><circle cx="-52" cy="8" r="36"/><circle cx="-8" cy="-16" r="48"/><circle cx="42" cy="4" r="40"/><ellipse cy="24" rx="84" ry="24"/></g>`;

/** T: a board theme (its palette, houses, boat); w / h: the shape of the card's picture. */
export function thumbA(id, T, { w = 128, h = 94, night = false, uid = "" } = {}) {
  const P = T.palette, p = position(id), [cx, cy, high] = FRAME[id], H = high * 100, W = H * w / h, x0 = cx * 100 - W / 2, y0 = cy * 100 - H / 2;
  const L = p.hexes.filter((q) => q.resource !== "sea"), solid = L.filter((q) => q.resource !== "fog" && !(q.lake)), use = [], u = `m83-${id}${uid}`;
  const halo0 = night ? "#E8D6A6" : "#FFFDF2", px = H / h; // art units in one css px: outlines and houses keep their size whatever the map
  const each = (list, r, a) => list.map((q) => `<path transform="translate(${f(q.x * 100)} ${f(q.y * 100)})" d="${hex(r)}" ${a}/>`).join("");
  let defs = `<clipPath id="${u}-c"><path d="${hex(100)}"/></clipPath><radialGradient id="${u}-s" cx=".5" cy=".5" r=".72"><stop offset="0" stop-color="${P.sea2}"/><stop offset=".62" stop-color="${P.sea1}"/><stop offset="1" stop-color="${P.sea0}"/></radialGradient>`;
  let g = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(H)}" fill="url(#${u}-s)"/>`;
  const wave = (x, y) => `<path d="M${f(x0 + x * W)},${f(y0 + y * H)} q${3 * px},${-3 * px} ${6 * px},0 t${6 * px},0" fill="none" stroke="${P.foam}" stroke-width="${1.3 * px}" stroke-linecap="round" opacity=".6"/>`;
  g += [[0.05, 0.16], [0.86, 0.12], [0.03, 0.62], [0.88, 0.7], [0.12, 0.92], [0.72, 0.94]].map((a) => wave(...a)).join("");
  // shallows, foam and beach round the land
  if (id !== "fog") g += each(L, 100, `fill="none" stroke="${P.shallow}" stroke-width="${11 * px}" stroke-linejoin="round" opacity=".55"`) + each(L, 100, `fill="none" stroke="${P.foam}" stroke-width="${6.4 * px}" stroke-linejoin="round" opacity=".85"`) + each(L, 100, `fill="${P.sand}" stroke="${P.sand}" stroke-width="${4.6 * px}" stroke-linejoin="round"`);
  // the harbour: a jetty on both corners to a landing with a boat
  const jet = () => { if (!p.port || id === "fog") return ""; const e = p.edges[p.port.edgeId], [a, b] = e.nodes.map((i) => p.nodes[i]), q = p.hexes[e.hexIds.find((i) => solid.includes(p.hexes[i]))], l = Math.hypot(p.port.x - q.x, p.port.y - q.y), nx = (p.port.x - q.x) / l, ny = (p.port.y - q.y) / l, ex = (p.port.x + nx * 0.62) * 100, ey = (p.port.y + ny * 0.62) * 100;
    const line = [a, b].map((n) => `M${f(n.x * 100)},${f(n.y * 100)} L${f(ex + (n.x - p.port.x) * 34)},${f(ey + (n.y - p.port.y) * 34)}`).join(" ");
    return `<path d="${line}" stroke="#6E5638" stroke-width="${3.4 * px}" stroke-linecap="round"/><path d="${line}" stroke="#D2B78C" stroke-width="${1.9 * px}" stroke-linecap="round"/>` + at(ex + nx * 50, ey + ny * 50, 0.3 * px, specSvg(T.sea.ship(T.pc.blue))); };
  g += jet();
  // tiles
  const kinds = [...new Set(L.map((q) => (q.lake ? "lake" : q.resource)))].filter((k) => k !== "fog");
  kinds.forEach((k) => { const [bg, rim, art] = scene(k, P, night); defs += `<g id="${u}-${k}"><g clip-path="url(#${u}-c)"><path d="${hex(100)}" fill="${bg}"/>${art}</g><path d="${hex(98)}" fill="none" stroke="${rim}" stroke-width="7" stroke-linejoin="round"/></g>`; });
  L.forEach((q) => { const k = q.lake ? "lake" : q.resource; if (k !== "fog") use.push(`<use href="#${u}-${k}" x="${f(q.x * 100)}" y="${f(q.y * 100)}"/>`); }); g += use.join("");
  if (id === "lake") { const q = L.find((z) => z.lake), X = q.x * 100, Y = q.y * 100; g += `<g fill="none" stroke="${night ? "#9CCAD2" : "#FFFFFF"}" stroke-width="8" stroke-linecap="round" opacity=".85"><path d="M${X - 52},${Y - 24} q14,-14 28,0 t28,0"/><path d="M${X - 6},${Y + 38} q14,-14 28,0 t28,0"/></g>`; }
  // roads and houses
  p.edges.filter((e) => e.owner != null && !e.ship).forEach((e) => { const [a, b] = e.nodes.map((i) => p.nodes[i]), c = T.pc[T.seatKeys[e.owner]], m = (k) => [f((a.x + (b.x - a.x) * k) * 100), f((a.y + (b.y - a.y) * k) * 100)], d = `M${m(0.08)} L${m(0.92)}`; g += `<path d="${d}" stroke="${halo0}" stroke-width="${3.9 * px}" stroke-linecap="round"/><path d="${d}" stroke="${c.base}" stroke-width="${2.3 * px}" stroke-linecap="round"/>`; });
  p.nodes.filter((n) => n.structure).sort((a, b) => a.y - b.y).forEach((n) => { const c = T.pc[T.seatKeys[n.owner]], sp = T.pieces[n.structure](c).filter((s) => !s.glow), halo = sp.filter((s) => s.body && s.d).map((s) => `<path d="${s.d}" fill="${halo0}" stroke="${halo0}" stroke-width="8" stroke-linejoin="round"/>`).join(""); g += at(n.x * 100, n.y * 100 - 3 * px, (n.structure === "city" ? 0.27 : 0.29) * px, halo + specSvg(sp)); });
  BOATS[id].forEach(([x, y, s]) => { g += `<g transform="translate(${x * 100} ${y * 100}) scale(${s * 0.34 * px} ${0.34 * px})">${specSvg(T.sea.ship(T.pc[s > 0 ? "orange" : "red"]))}</g>`; });
  if (id === "fog") { // a bank of clouds round the strip of land that is known, thinner at its edge
    const c = night ? ["#66757F", "#8B98A4", "#A9B4BE"] : ["#C4D2DC", "#DFE8EE", "#F6FAFC"], F = L.filter((q) => q.resource === "fog");
    F.forEach((q) => { g += `<circle cx="${f(q.x * 100)}" cy="${f(q.y * 100)}" r="104" fill="${c[0]}"/>`; });
    F.forEach((q) => { g += puff(q.x * 100 + ((q.id * 37) % 40) - 20, q.y * 100 + 16, 1.12, c[1], 1); });
    F.forEach((q, i) => { if (i % 3 === 0) g += puff(q.x * 100 - 10, q.y * 100 - 10, 0.85, c[2], 0.9); });
  }
  (ASK[id] || []).forEach(([x, y]) => { const X = x * 100, Y = y * 100; g += `<path transform="translate(${X} ${Y})" d="${hex(108)}" fill="${P.shallow}" fill-opacity=".62" stroke="#FFFDF2" stroke-width="${1.6 * px}" stroke-dasharray="${3.6 * px} ${2.8 * px}" stroke-linejoin="round"/><text x="${X}" y="${Y + 5.6 * px}" text-anchor="middle" font-family="Outfit, sans-serif" font-weight="800" font-size="${16 * px}" fill="${night ? "#FFF6DF" : "#17474F"}">?</text>`; });
  return `<svg viewBox="${f(x0)} ${f(y0)} ${f(W)} ${f(H)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><defs>${defs}</defs>${g}</svg>`;
}
