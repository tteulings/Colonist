// w83 the map pictures on the start screen's map cards, the New game sheet and the lab: a real position per map (src/map-spots.js: fixed numbers, no board is
// made here), drawn as inline SVG in the chosen board style (Settings > Appearance): its colours, its way of drawing a tile, its coast and its houses. Larger
// and fewer things per tile than the board has, so the land still reads at 130 px wide. Still pictures. R = 100 per hex, like the board's art.
// (v1.99.3 to v2.0.91: small plain hexes in --mt-* colours, the same in every style.)
import { SPOTS } from "./map-spots.js";
import { THEMES, effectivePalette } from "./themes/manager.js";
import { SEAT_PC_DAY } from "./themes/seats.js";
import { specSvg } from "./seafarers/art.js";
import { hexPath, rng, f } from "./themes/art-util.js";

const hex = (r) => hexPath(0, 0, r), at = (x, y, k, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${+k.toFixed(3)})">${s}</g>`;
const KIND = { w: "wood", s: "sheep", h: "wheat", b: "brick", o: "ore", g: "gold", d: "desert", l: "lake", f: "fog" };
// what the picture shows, in hexes from the middle of the land: middle x, middle y, height (the width follows the picture's shape)
// (Island, Lake and Random shape fit whole, also in the lower card of a low phone; the long maps show their middle, or their tiles would be too small to read)
const FRAME = { close: [1.2, 3.42, 2.6], island: [0, 0, 10.6], fog: [0, 0, 8.6], double: [0, 0, 12.1], seafarers: [0.1, 0.25, 12.4], lake: [0, 0, 10.6], isthmus: [0, 0, 9.6], shape: [0, 0, 12.4], randsea: [0, -0.2, 12] };
// boats: x, y, which way they sail. ask: a "?" hex where the land differs per game
const BOATS = { island: [[-3.9, 2.6, 1]], double: [[-5.9, 3.4, -1]], seafarers: [[1.6, 1.9, 1], [-6, -2.5, -1]], lake: [[3.9, 2.8, -1]], isthmus: [[-3.6, 0.3, 1], [3.7, -0.4, -1]], shape: [[2.6, 3.4, 1]], randsea: [[-2.4, -3.6, 1]], fog: [] };
const ASK = { shape: [[-4.6, -2.6], [4.9, 2.4]], randsea: [[-6.7, -4.1], [7, 3.7]] };
const CLOSE = { land: "w0,300 h173,300 o87,150 b260,150 b-87,150 s-173,300", towns: [[0, 0, 87, 350]], roads: [[0, 87, 350, 87, 250]], nums: [[8, 0, 300], [5, 173, 300], [9, 87, 150]] }; // w114 the same small piece of board for every style: two tiles with a number, a village, a road, a bit of coast (the style pictures; assets/styles/ has it from the real boards)
const W = 128, H = 94, WIDE = { island: 190, lake: 190, shape: 190, close: 141 }; // the picture's shape; a map that shows whole has more sea at its sides, so a low, wide card still shows all of its land

// ── one way of drawing per board style: tile(kind) is one hex (inside a clip where it asks for one), sea and coast lie under it ──
const clipTile = (c, bg, art, rim, w = 7, r = 98) => `<g clip-path="url(#${c})"><path d="${hex(100)}" fill="${bg}"/>${art}</g><path d="${hex(r)}" fill="none" stroke="${rim}" stroke-width="${w}" stroke-linejoin="round"/>`;
const ripples = (c, w = 8) => `<g fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" opacity=".85"><path d="M-52,-24 q14,-14 28,0 t28,0"/><path d="M-6,38 q14,-14 28,0 t28,0"/></g>`;
const NUGGETS = `<g fill="#FFF0B0" stroke="#A87A20" stroke-width="5" stroke-linejoin="round"><path d="M-50,26 l8,-34 26,-12 26,16 4,26 -30,12Z"/><path d="M10,46 l6,-24 20,-8 18,12 2,20 -24,8Z"/></g>`;
/** Rings round the land, from the outside in: [colour, how far out in px, opacity]. `u`-L is the whole land as one shape without a colour of its own. */
const rings = (u, px, list, x = 0, y = 0) => list.map(([c, w, o = 1]) => `<use href="#${u}-L"${x || y ? ` x="${f(x)}" y="${f(y)}"` : ""} fill="${c}" stroke="${c}" stroke-width="${f(w * px)}" stroke-linejoin="round"${o < 1 ? ` opacity="${o}"` : ""}/>`).join("");
const waveAt = (b, px, c, w, o) => [[0.05, 0.16], [0.86, 0.12], [0.03, 0.62], [0.88, 0.7], [0.12, 0.92], [0.72, 0.94]].map(([x, y]) => `<path d="M${f(b.x + (b.w - b.mw) / 2 + x * b.mw)},${f(b.y + y * b.h)} q${f(3 * px)},${f(-3 * px)} ${f(6 * px)},0 t${f(6 * px)},0" fill="none" stroke="${c}" stroke-width="${f(w * px)}" stroke-linecap="round" opacity="${o}"/>`).join("");
const full = (b, fill) => `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" fill="${fill}"/>`;

// Sunny Island: soft light tiles, a sandy beach, foam
const sunny = {
  art: (T, night) => ({ P: T.palette, night, halo: night ? "#E8D6A6" : "#FFFDF2", ask: [T.palette.shallow, night ? "#FFF6DF" : "#17474F"], fog: night ? ["#66757F", "#8B98A4", "#A9B4BE"] : ["#C4D2DC", "#DFE8EE", "#F6FAFC"] }),
  sea: (S, b, px, u) => [`<radialGradient id="${u}-s" cx=".5" cy=".5" r=".72"><stop offset="0" stop-color="${S.P.sea2}"/><stop offset=".62" stop-color="${S.P.sea1}"/><stop offset="1" stop-color="${S.P.sea0}"/></radialGradient>`,
    full(b, `url(#${u}-s)`) + waveAt(b, px, S.P.foam, 1.3, 0.6)],
  coast: (S, u, px) => rings(u, px, [[S.P.shallow, 11, 0.55], [S.P.foam, 6.4, 0.85], [S.P.sand, 4.6]]),
  tile(k, { P, night }, c) {
    const fir = (x, y, h) => `<path d="M${x},${y - h} C${f(x + h * 0.34)},${f(y - h * 0.4)} ${f(x + h * 0.26)},${y} ${x},${y} C${f(x - h * 0.26)},${y} ${f(x - h * 0.34)},${f(y - h * 0.4)} ${x},${y - h}Z" fill="${P.cypress[1]}"/><path d="M${f(x - h * 0.04)},${f(y - h * 0.86)} C${f(x - h * 0.24)},${f(y - h * 0.4)} ${f(x - h * 0.18)},${f(y - h * 0.08)} ${f(x - h * 0.04)},${f(y - h * 0.08)}Z" fill="${P.cypress[2]}" opacity=".7"/>`;
    const tree = (x, y, r) => `<path d="M${x},${y} v${-r}" stroke="#6B5A43" stroke-width="${f(r * 0.28)}"/><circle cx="${x}" cy="${f(y - r * 1.35)}" r="${r}" fill="${P.forest[1]}"/><circle cx="${f(x - r * 0.16)}" cy="${f(y - r * 1.5)}" r="${f(r * 0.78)}" fill="${P.forest[2]}" opacity=".62"/>`;
    const sheep = (x, y, s) => at(x, y, s, `<path d="M-5,4 v6 M5,4 v6" stroke="#4A4740" stroke-width="2.4"/><ellipse rx="11" ry="7.6" fill="${night ? "#CFD2CC" : "#FFFDF6"}" stroke="#A9A18C"/><circle cx="10" cy="-3" r="4" fill="#4A4740"/>`);
    const peak = (x, y, w, h) => `<path d="M${x - w},${y} L${x},${y - h} L${x + w},${y}Z" fill="${P.slate[0]}"/><path d="M${x},${y - h} L${x + w},${y} H${f(x + w * 0.1)}Z" fill="${P.slate[1]}"/><path d="M${x},${y - h} l${f(w * 0.32)},${f(h * 0.32)} l${f(-w * 0.2)},${f(-h * 0.03)} l${f(-w * 0.13)},${f(h * 0.1)} l${f(-w * 0.14)},${f(-h * 0.1)} l${f(-w * 0.17)},${f(h * 0.03)}Z" fill="${night ? "#D5DEE6" : "#FFFFFF"}"/>`;
    const rows = (ys) => ys.map((y) => `<path d="M-100,${y + 10} Q0,${y - 26} 100,${y + 10}"/>`).join("");
    const [bg, rim, art] = {
      wood: () => [P.forest[0], P.forest[1], fir(-34, 4, 74) + tree(26, -4, 25) + tree(-6, 66, 27) + fir(46, 62, 66)],
      sheep: () => [P.pasture[0], P.pasture[1], `<path d="M-110,10 Q-30,-40 30,-6 T110,-16 V110 H-110Z" fill="${P.pasture[2]}" opacity=".75"/>${sheep(-24, -22, 2.5)}${sheep(26, 36, 2.8)}`],
      wheat: () => [P.wheat[0], P.wheat[1], `<g fill="none"><g stroke="${P.wheat[1]}" stroke-width="7" opacity=".75">${rows([-70, -44, -18, 8, 34, 60, 86])}</g><g stroke="${P.wheat[2]}" stroke-width="5">${rows([-57, -31, -5, 21, 47, 73])}</g></g>`],
      brick: () => [P.terra[0], P.terra[1], `<path d="M-110,-6 Q-20,-46 110,-14 V110 H-110Z" fill="${P.terra[2]}" opacity=".45"/><g stroke="${P.terra[1]}" stroke-width="4" fill="${P.terra[2]}">${[[-48, 30], [-8, 30], [-28, 8], [12, 8], [-8, -14]].map(([x, y]) => `<rect x="${x}" y="${y}" width="40" height="22" rx="2"/>`).join("")}</g>`],
      ore: () => [P.slate[2], P.slate[1], peak(28, 34, 50, 84) + peak(-26, 56, 54, 104)],
      gold: () => ["#E9C35A", "#B98A2A", NUGGETS],
      desert: () => [P.desert[0], P.desert[1], `<path d="M-110,0 Q-40,-46 20,-8 T110,-20 V110 H-110Z" fill="${P.desert[2]}"/><path d="M-110,48 Q-20,10 40,44 T110,36 V110 H-110Z" fill="${P.desert[1]}" opacity=".7"/><path d="M4,28 v-62 M4,2 h-22 v-20 M4,10 h22 v-26" stroke="${P.olive[1]}" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`],
      lake: () => [night ? "#2A7B86" : "#4DB4C6", night ? "#17505E" : "#2F93A8", ripples(night ? "#9CCAD2" : "#FFFFFF")],
    }[k]();
    return clipTile(c, bg, art, rim);
  },
};

// Wooden board game: printed tiles with a lit and a shaded edge, in a blue frame with a cream rim on an oak table
const TER = { wood: ["#5E9F58", "#3E8048", "#78B965", "#A6D486"], brick: ["#E27F57", "#C9643F", "#EE9A72", "#F7C2A0"], sheep: ["#B3D671", "#97C25C", "#C8E38E", "#DDEFB0"], wheat: ["#F2C552", "#E4AE3C", "#F7D676", "#FBE6A4"], ore: ["#94A5C0", "#7086A6", "#B8C6DB", "#F7F9FA"], desert: ["#F1DCA6", "#E3C68A", "#F8E9C4", "#C9AB76"], gold: ["#EBC04A", "#C99A2C", "#F7DE8C", "#FFF3C4"], lake: ["#62BCCB", "#4AA6BA", "#9CDCE0", "#FFFFFF"] };
const TABLE = ["island", "double", "lake"]; // one island: the table shows round the frame, and no boat sails there
const wood = {
  art: () => ({ halo: "#FFF8E6", ask: ["#BCE8E6", "#1E4E5C"], fog: ["#BFD0D6", "#DCE6E6", "#F6F2E6"] }),
  sea(S, b, px, u, id) {
    const open = !TABLE.includes(id), g = `<radialGradient id="${u}-s" cx=".45" cy=".42" r=".75"><stop offset="0" stop-color="#86D3DA"/><stop offset=".7" stop-color="#62BCCB"/><stop offset="1" stop-color="#4AA6BA"/></radialGradient>`;
    if (open) return [g, full(b, `url(#${u}-s)`) + waveAt(b, px, "#E8F2F2", 1.2, 0.5)];
    const grain = [0.06, 0.17, 0.31, 0.44, 0.6, 0.73, 0.88].map((y, i) => `<path d="M${f(b.x)},${f(b.y + y * b.h)} q${f(b.w * 0.25)},${f((i % 2 ? 2 : -2.4) * px)} ${f(b.w * 0.5)},0 t${f(b.w * 0.5)},0" fill="none" stroke="#6E4527" stroke-width="${f((i % 3 ? 0.7 : 1.3) * px)}" opacity=".42"/>`).join("");
    return [g, full(b, "#A97749") + grain + rings(u, px, [["#4A2E18", 27.5, 0.45], ["#E9DDC0", 25]]) + rings(u, px, [["#62BCCB", 22]])];
  },
  coast: (S, u, px) => rings(u, px, [["#9CDCE0", 9, 0.7], ["#D7EFEA", 5, 0.8]]) + rings(u, px, [["#0B1A22", 0.6, 0.28]], 5, 10),
  tile(k, S, c) {
    const [base, d, m, l] = TER[k], tri = (x, y, s) => at(x, y, s, `<path d="M0,-28 L9,-4 L-9,-4Z" fill="${d}"/><path d="M0,-28 V-4 H-9Z" fill="${m}"/><path d="M0,-36 L7,-16 L-7,-16Z" fill="${d}"/><path d="M0,-36 V-16 H-7Z" fill="${l}"/><path d="M0,-4 v5" stroke="#4A3A2A" stroke-width="2.4"/>`);
    const sheep = (x, y, s) => at(x, y, s, `<ellipse cx="3" cy="5" rx="9" ry="3" fill="#3C4520" opacity=".25"/><ellipse rx="8" ry="5.6" fill="#F4EEDD"/><ellipse cx="-1.5" cy="-1.6" rx="5" ry="2.6" fill="#FFFDF5"/><ellipse cx="8" cy="-1" rx="3" ry="2.4" fill="#3B342C"/>`);
    const hay = (x, y, s) => at(x, y, s, `<ellipse cx="3" cy="4" rx="9" ry="3" fill="#5A4318" opacity=".3"/><path d="M-7,3 Q-7,-10 0,-12 Q7,-10 7,3Z" fill="#D9A93E"/><path d="M-7,3 Q-7,-10 0,-12 V3Z" fill="#FBE6A4"/>`);
    const peak = (x, y, w, h) => `<path d="M${x - w},${y} L${x},${y - h} L${f(x + w * 0.9)},${y}Z" fill="${d}"/><path d="M${x - w},${y} L${x},${y - h} L${f(x - w * 0.1)},${y}Z" fill="${m}"/><path d="M${x},${y - h} l${f(w * 0.28)},${f(h * 0.3)} l${f(-w * 0.22)},${f(-h * 0.04)} l${f(-w * 0.12)},${f(h * 0.1)} l${f(-w * 0.2)},${f(-h * 0.08)}Z" fill="${l}"/>`;
    const art = {
      wood: () => tri(-36, 6, 2.1) + tri(18, -2, 2.3) + tri(-6, 74, 2.3) + tri(48, 60, 2),
      sheep: () => `<path d="M-110,-24 Q-40,-52 20,-30 T110,-42 V-110 H-110Z" fill="${l}" opacity=".8"/><path d="M-110,40 Q-30,14 40,32 T110,22 V110 H-110Z" fill="${d}" opacity=".5"/>${sheep(-26, -14, 3.6)}${sheep(26, 42, 3.8)}`,
      wheat: () => [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((i) => `<path d="M-110,${i * 26 + 40} L110,${i * 26 - 20} v14 L-110,${i * 26 + 54}Z" fill="${i % 2 ? d : l}" opacity=".6"/>`).join("") + hay(-26, -8, 3) + hay(26, 52, 3),
      brick: () => `<path d="M-110,-20 Q-50,-44 10,-28 T110,-36 V-6 Q60,-14 0,0 T-110,2Z" fill="${d}" opacity=".45"/><path d="M-44,56 L52,56 L60,48 L60,-24 L-36,-24 L-44,-16Z" fill="#3E1E10" opacity=".22" transform="translate(6 8)"/>${[[-48, 32], [-14, 32], [20, 32], [-31, 10], [3, 10], [-14, -12], [20, -12]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="32" height="20" fill="${i % 2 ? "#B9583E" : "#CC6D4E"}"/><rect x="${x}" y="${y}" width="32" height="5.5" fill="#F0AA88"/>`).join("")}`,
      ore: () => `<rect x="-110" y="40" width="220" height="80" fill="#8B98AB" opacity=".8"/>${peak(30, 30, 52, 82)}${peak(-26, 56, 56, 102)}`,
      gold: () => NUGGETS,
      desert: () => `${[-70, -36, -2, 32, 66].map((y, i) => `<path d="M-120,${y} Q-40,${y - 22} 20,${y} T120,${y - 6}" fill="none" stroke="${i % 2 ? d : m}" stroke-width="12" opacity=".8"/>`).join("")}<path d="M-30,20 Q-30,-24 4,-28 Q38,-20 38,20Z" fill="#BBA27A"/><path d="M-30,20 Q-30,-24 4,-28 V20Z" fill="#D3BD94"/>`,
      lake: () => ripples("#FFFFFF"),
    }[k]();
    return `<path d="${hexPath(0, 8, 96)}" fill="#5E5040"/><g clip-path="url(#${c})"><path d="${hex(100)}" fill="${base}"/>${art}</g><path d="M-81,47 V-47 L0,-94 L81,-47" fill="none" stroke="#FFF9EA" stroke-opacity=".8" stroke-width="6" stroke-linejoin="round"/><path d="M81,-47 V47 L0,94 L-81,47" fill="none" stroke="#1B140C" stroke-opacity=".34" stroke-width="6" stroke-linejoin="round"/>`;
  },
};

// Silhouet: flat fields of colour, a flat turquoise sea, a cream paper beach and black ink figures
const INK = "#1C1A19", PAPER = "#FFF9EE";
const TC = { wood: ["#77B347", "#4E9A3E"], brick: ["#C8502A", "#A8401E"], sheep: ["#B7D257", "#C9DD72"], wheat: ["#F5C02E", "#E39B33"], ore: ["#8FA3B4", "#5D7E99"], desert: ["#F1D6A4", "#E0BC7C"], gold: ["#F5C02E", "#E39B33"], lake: ["#8FD0DC", "#6DB9C9"] };
const silhouette = {
  art: () => ({ halo: "#FBF1DC", ask: ["#8FD0DC", INK], fog: ["#B9D6DA", "#DDEBEA", PAPER] }),
  sea: (S, b, px) => ["", full(b, "#2E9FAC") + waveAt(b, px, PAPER, 1.7, 0.95)],
  coast: (S, u, px) => rings(u, px, [["#FBF1DC", 6]]),
  tile(k, S, c) {
    const [bg, two] = TC[k], pine = (x, y, h) => at(x, y, h / 100, `<path d="M-4,0 V-18 H-30 L-14,-42 H-24 L-9,-70 H-15 L0,-100 L15,-70 H9 L24,-42 H14 L30,-18 H4 V0Z" fill="${INK}"/>`);
    const round = (x, y, h) => at(x, y, h / 100, `<path d="M-6,0 L-2,-55 H2 L6,0Z" fill="${INK}"/><ellipse cy="-68" rx="29" ry="31" fill="${INK}"/>`);
    const sheep = (x, y, s, q = 1) => `<g transform="translate(${x} ${y}) scale(${s * q} ${s})"><path d="M-5,-3 L-5.4,3 M-2,-3 V3 M3.4,-3 L3.2,3 M6,-3 L6.4,3" stroke="${INK}" stroke-width="1.7"/><ellipse cy="-7" rx="9.4" ry="6.2" fill="${PAPER}"/><path d="M7,-10 Q11,-13 13.6,-9.6 Q14.4,-7 11.6,-5.6 Q8.4,-5 7.4,-7.6Z" fill="${INK}"/></g>`;
    const stook = (x, y, s) => at(x, y, s, `<path d="M-7,0 L-1.4,-15 H1.4 L7,0Z" fill="${INK}"/><path d="M-1,-14 l-3.6,-5 M1,-14 l3.6,-5 M0,-14 v-6" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`);
    const art = {
      wood: () => `<path d="M-110,16 Q-40,-14 10,4 Q50,16 110,-4 V110 H-110Z" fill="${two}"/>${pine(-38, 22, 78)}${round(4, 14, 84)}${pine(46, 26, 74)}`,
      sheep: () => `<path d="M-110,-22 Q-20,-46 30,-28 Q60,-20 110,-30 V-110 H-110Z" fill="${two}"/>${sheep(-22, -2, 3.5)}${sheep(18, 56, 3.5, -1)}`,
      wheat: () => [-34, 2, 38, 74].map((y) => `<path d="M-110,${y} Q0,${y - 20} 110,${y - 6} v13 Q0,${y - 6} -110,${y + 14}Z" fill="${two}" opacity=".85"/>`).join("") + stook(-28, 22, 3.4) + stook(28, 10, 3.6),
      brick: () => `<path d="M-110,14 Q-30,28 30,16 Q60,10 110,20 V110 H-110Z" fill="${two}"/><g fill="${PAPER}">${[[-46, 24], [-10, 24], [26, 24], [-28, 2], [8, 2], [-10, -20]].map(([x, y]) => `<rect x="${x}" y="${y}" width="32" height="18"/>`).join("")}</g>`,
      ore: () => `<path d="M-94,52 L-54,-10 L-42,0 L-14,-60 L10,-22 L20,-30 L52,52Z" fill="${two}"/><path d="M-10,60 L34,-26 L50,-46 L68,-24 L96,60Z" fill="${INK}"/><path d="M-14,-60 L10,-22 L0,-12 L-12,-28 L-28,-22Z M50,-46 L68,-24 L58,-16 L48,-26 L38,-20Z" fill="${PAPER}"/>`,
      gold: () => `<path d="M-44,34 L-30,-8 L-2,-26 L30,-14 L48,26 L20,44 L-24,46Z" fill="${INK}"/><path d="M-20,14 L-10,-4 L10,-8 L2,12Z" fill="${PAPER}"/>`,
      desert: () => `<path d="M-110,-20 Q0,-62 110,-26 v22 Q0,-38 -110,4Z" fill="${two}"/><path d="M-110,44 Q-20,12 110,36 v22 Q-20,34 -110,64Z" fill="${two}"/><path d="M2,42 v-74 M2,8 h-26 v-24 M2,18 h26 v-32" stroke="${INK}" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
      lake: () => ripples(PAPER, 10),
    }[k]();
    return `<g clip-path="url(#${c})"><path d="${hex(100)}" fill="${bg}"/>${art}</g><path d="${hex(98)}" fill="none" stroke="#FBF1DC" stroke-width="4.5" stroke-linejoin="round"/>`;
  },
};

// Papier: torn sheets on top of each other, with a white torn edge and a soft shadow; one scrap of paper per tile
const tear = (pts, amp, seed, step) => { const r = rng(seed); let d = ""; pts.forEach(([ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / step)); for (let k = 0; k < n; k += 1) { const t = k / n, o = (r() - 0.5) * 2 * amp; d += `${d ? "L" : "M"}${f(ax + (bx - ax) * t + ((by - ay) / L) * o)},${f(ay + (by - ay) * t - ((bx - ax) / L) * o)}`; } }); return d + "Z"; };
const six = (r, y = 0) => Array.from({ length: 6 }, (_, i) => { const a = ((60 * i - 30) * Math.PI) / 180; return [r * Math.cos(a), y + r * Math.sin(a)]; });
const oval = (rx, ry) => Array.from({ length: 10 }, (_, i) => [rx * Math.cos((i * Math.PI) / 5), ry * Math.sin((i * Math.PI) / 5)]), box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const SCRAP = { wood: [[[0, -58], [54, 44], [-54, 44]]], sheep: [oval(58, 40)], brick: [box(-58, 6, 54, 38), box(4, 6, 54, 38), box(-27, -40, 54, 38)], wheat: [[[-16, 50], [-58, -34], [-34, -48], [0, 46]], [[-13, 50], [-12, -56], [12, -56], [13, 50]], [[0, 46], [34, -48], [58, -34], [16, 50]]], ore: [[[-58, 42], [-42, -14], [-10, -48], [26, -30], [58, 42]]], desert: [oval(36, 36)], gold: [[[-52, 14], [-36, -18], [-8, -32], [22, -24], [52, 4], [36, 28], [-26, 32]]] };
const TORN = {}, torn = (k, make) => (TORN[k] ||= make()); // the ragged outlines do not depend on the colours: made once
const paper = {
  art: (T, night) => ({ P: T.palette, night, halo: T.palette.core, ask: [T.palette.coast[2], night ? "#FFF6DF" : "#17474F"], fog: night ? ["#5C6B76", "#83919B", "#A9B4BA"] : ["#B9CBD2", "#DDE7EA", "#FFFDF4"] }),
  sea: (S, b, px) => ["", full(b, S.P.coast[1]) + `<path d="${torn("s0", () => tear(box(0, 0, 100, 34), 2.4, 5, 4))}" transform="translate(${f(b.x - b.w * 0.05)} ${f(b.y + b.h * 0.8)}) scale(${f(b.w * 0.011)} ${f(b.h * 0.011)})" fill="${S.P.coast[0]}" opacity=".55"/><path d="${torn("s1", () => tear(box(0, 0, 100, 34), 2.4, 9, 4))}" transform="translate(${f(b.x - b.w * 0.05)} ${f(b.y - b.h * 0.22)}) scale(${f(b.w * 0.011)} ${f(b.h * 0.011)})" fill="${S.P.coast[0]}" opacity=".35"/>`],
  edge: () => torn("c", () => tear(six(100), 7, 3, 14)),
  coast(S, u, px) {
    const lay = (c, w, o = 1, dx = 0, dy = 0) => rings(u, px, [[c, w, o]], dx * px, dy * px);
    return lay("#08202C", 10, 0.22, 1.4, 1.8) + lay(S.P.core, 11.4) + lay(S.P.coast[2], 9.6) + lay("#08202C", 4.4, 0.24, 1, 1.4) + lay(S.P.core, 5.6) + lay(S.P.coast[4], 4.2);
  },
  tile(k, { P, night }, c) {
    const lake = [P.coast[1], P.core, P.coast[0]], [bg, col, wall] = k === "lake" ? lake : P[k], sh = f(+P.shadow * 0.85);
    const scraps = (SCRAP[k] || []).map((pts, i) => { const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cy = pts.reduce((a, q) => a + q[1], 0) / pts.length, core = torn(`${k}${i}c`, () => tear(pts.map(([x, y]) => { const L = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / L) * 9, y + ((y - cy) / L) * 9]; }), 3.4, i * 7 + 11, 12)), top = torn(`${k}${i}t`, () => tear(pts, 2.6, i * 5 + 3, 12)); return `<path d="${core}" transform="translate(5 8)" fill="#101A20" opacity="${sh}"/><path d="${core}" fill="${P.core}"/><path d="${top}" fill="${col}"/>`; }).join("");
    const top = torn("t", () => tear(six(88), 3.6, 5, 13)), core = torn("k", () => tear(six(96), 4, 13, 12));
    return `<path d="${top}" transform="translate(4 12)" fill="#101A20" opacity="${sh}"/><path d="${top}" transform="translate(0 7)" fill="${wall}"/><path d="${core}" fill="${P.core}"/><path d="${top}" fill="${bg}"/>${k === "lake" ? ripples(P.core) : scraps}`;
  },
};

// Klassiek: the first board's hand-drawn tiles: a deep sea, a dark waterline, flat colour with a light from the upper left
const CC = { wood: "#4A7C3F", brick: "#C66536", sheep: "#7EC850", wheat: "#D9BC52", ore: "#8B96A8", desert: "#D6C28E", gold: "#DDB13C", lake: "#4B9DBB" };
const classic = {
  art: () => ({ halo: "#FFFCF2", ask: ["#A9D6E6", "#1A3A52"], fog: ["#B4C6D0", "#D8E2E6", "#F5EFE4"] }),
  sea: (S, b, px, u) => [`<radialGradient id="${u}-s" cx=".47" cy=".48" r=".75"><stop offset="0" stop-color="#5AADCC"/><stop offset=".45" stop-color="#4090B0"/><stop offset="1" stop-color="#2A6A88"/></radialGradient><linearGradient id="${u}-l" x1="0" y1="0" x2="1" y2="1"><stop offset=".12" stop-color="#FFFAE6" stop-opacity=".3"/><stop offset=".5" stop-color="#FFF" stop-opacity="0"/><stop offset=".92" stop-color="#2C1810" stop-opacity=".2"/></linearGradient>`,
    full(b, `url(#${u}-s)`) + waveAt(b, px, "#DEF4FA", 1.1, 0.5)],
  coast: (S, u, px) => rings(u, px, [["#DEF4FA", 7, 0.7], ["#6F5A33", 5], ["#EFDCA6", 3.8]]),
  tile(k, S, c, u) {
    const tree = (x, y, s) => at(x, y, s, `<path d="M0,-14 L-11,4 H11Z" fill="#236C31"/><path d="M0,-8 L-9,8 H9Z" fill="#4A954E"/><path d="M0,8 v7" stroke="#553A1C" stroke-width="2.4"/>`);
    const art = {
      wood: () => `<path d="M-110,14 H110 V110 H-110Z" fill="#297036" opacity=".35"/>${tree(-36, 18, 2.7)}${tree(36, 20, 2.6)}${tree(0, 6, 3.2)}`,
      brick: () => `<path d="M-110,4 H110 V110 H-110Z" fill="#A65333" opacity=".34"/><g fill="#D98A62" stroke="#883F25" stroke-width="4">${[[-50, 32], [-8, 32], [-30, 8], [12, 8], [-50, -16], [-8, -16]].map(([x, y]) => `<rect x="${x}" y="${y}" width="42" height="24"/>`).join("")}</g>`,
      sheep: () => `<ellipse cy="38" rx="78" ry="34" fill="#5C9A44" opacity=".4"/>${at(-6, -8, 3.1, '<path d="M-5,8 v9 M5,8 v9" stroke="#3A4758" stroke-width="2.4"/><g fill="#F6FCF4"><ellipse rx="14" ry="9"/><ellipse cx="-11" cy="-2" rx="6.4" ry="5.4"/><ellipse cx="11" cy="-2" rx="6.4" ry="5.4"/></g><ellipse cx="15" cy="-3" rx="5.2" ry="4.6" fill="#3A4758"/>')}`,
      wheat: () => `<path d="M-110,6 H110 V110 H-110Z" fill="#AA842C" opacity=".28"/><g stroke="#B7912D" stroke-width="3" opacity=".7">${[-70, -48, -26, -4, 18, 40].map((x) => `<path d="M${x},14 l22,70"/>`).join("")}</g><g fill="none" stroke="#7D5B16" stroke-linecap="round">${[-34, 0, 34].map((x) => `<path d="M${x},-34 l6,78" stroke-width="7"/><path d="M${x},-20 l-15,13 M${x + 1},-14 l17,13 M${x + 2},4 l-15,13 M${x + 3},10 l17,13" stroke-width="6"/>`).join("")}</g>`,
      ore: () => `<path d="M-84,58 L-40,-8 L-8,30 L32,-34 L86,58Z" fill="#56657E"/><path d="M-66,58 L-30,2 L-4,40 L28,-14 L66,58Z" fill="#A9B7CC"/><path d="M16,-8 L32,-34 L46,-10 L32,-2Z M-50,8 L-40,-8 L-26,8 L-36,14Z" fill="#F4F8FC"/>`,
      gold: () => NUGGETS,
      desert: () => `<path d="M-110,34 C-50,-14 8,70 110,12 V110 H-110Z" fill="#B08A42" opacity=".6"/><g stroke="#B88C48" stroke-width="4" fill="none" opacity=".6"><path d="M-80,-30 Q-40,-44 0,-30 T80,-36 M-80,-8 Q-40,-22 0,-8 T80,-14"/></g><path d="M30,30 v-64 M30,2 h-20 v-18 M30,-8 h18 v-16" stroke="#81602A" stroke-width="10" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`,
      lake: () => ripples("#FFFFFF"),
    }[k]();
    return clipTile(c, CC[k], `${art}<path d="${hex(100)}" fill="url(#${u}-l)"/>`, "#A08246", 6, 98);
  },
};
const STYLES = { A: sunny, B: wood, C: silhouette, classic, paper };

// ── the picture ──
const puff = (x, y, k, c, o) => `<g transform="translate(${f(x)} ${f(y)}) scale(${k})" fill="${c}" opacity="${o}"><circle cx="-52" cy="8" r="36"/><circle cx="-8" cy="-16" r="48"/><circle cx="42" cy="4" r="40"/><ellipse cy="24" rx="84" ry="24"/></g>`;
let serial = 0;
function build(id, style, night) {
  const T = THEMES[style], D = STYLES[style], S = D.art(T, night), pcs = T.pc || SEAT_PC_DAY, keys = T.seatKeys || THEMES.A.seatKeys, pieces = T.pieces?.settlement ? T.pieces : THEMES.A.pieces, ship = T.sea?.ship || THEMES.A.sea.ship;
  const spot = id === "close" ? CLOSE : SPOTS[id], land = spot.land.split(" ").map((s) => [KIND[s[0]], ...s.slice(1).split(",").map(Number)]), [cx, cy, high] = FRAME[id], h = high * 100, w = (h * (WIDE[id] || W)) / H, px = h / H; // px: one css pixel on the card in art units, so outlines and houses keep their size whatever the map
  const b = { x: cx * 100 - w / 2, y: cy * 100 - h / 2, w, h, mw: (h * W) / H }, u = `mt${(serial += 1)}`; // (a number of its own: Home and the sheet can show the same map at once)
  const [seaDefs, sea] = D.sea(S, b, px, u, id);
  let defs = `<clipPath id="${u}-c"><path d="${hex(style === "B" ? 96 : 100)}"/></clipPath><path id="${u}-h" d="${D.edge?.() || hex(100)}"/><g id="${u}-L">${land.map(([, x, y]) => `<use href="#${u}-h" x="${x}" y="${y}"/>`).join("")}</g>${seaDefs}`, g = sea;
  if (id !== "fog") g += D.coast(S, u, px);
  if (spot.port) { // the harbour: a jetty from both corners to a landing with a boat
    const [ax, ay, bx, by, nx, ny] = spot.port, mx = (ax + bx) / 2, my = (ay + by) / 2, ex = mx + nx * 0.62, ey = my + ny * 0.62, line = [[ax, ay], [bx, by]].map(([x, y]) => `M${x},${y} L${f(ex + (x - mx) * 0.34)},${f(ey + (y - my) * 0.34)}`).join(" ");
    g += `<path d="${line}" stroke="#6E5638" stroke-width="${f(3.4 * px)}" stroke-linecap="round"/><path d="${line}" stroke="#D2B78C" stroke-width="${f(1.9 * px)}" stroke-linecap="round"/>${at(ex + nx * 0.5, ey + ny * 0.5, 0.3 * px, specSvg(ship(pcs.blue)))}`;
  }
  for (const k of new Set(land.map((q) => q[0]))) if (k !== "fog") defs += `<g id="${u}-${k}">${D.tile(k, S, `${u}-c`, u)}</g>`;
  for (const [k, x, y] of land) if (k !== "fog") g += `<use href="#${u}-${k}" x="${x}" y="${y}"/>`;
  for (const [seat, ax, ay, bx, by] of spot.roads) {
    const m = (k) => `${f(ax + (bx - ax) * k)},${f(ay + (by - ay) * k)}`, d = `M${m(0.08)} L${m(0.92)}`;
    g += `<path d="${d}" stroke="${S.halo}" stroke-width="${f(3.9 * px)}" stroke-linecap="round"/><path d="${d}" stroke="${pcs[keys[seat]].base}" stroke-width="${f(2.3 * px)}" stroke-linecap="round"/>`;
  }
  const seen = new Set();
  for (const [seat, city, x, y] of spot.towns) {
    const n = `${u}-${seat}${city}`;
    if (!seen.has(n)) { seen.add(n); const sp = pieces[city ? "city" : "settlement"](pcs[keys[seat]]).filter((s) => !s.glow); defs += `<g id="${n}">${sp.filter((s) => s.body && s.d).map((s) => `<path d="${s.d}" fill="${S.halo}" stroke="${S.halo}" stroke-width="8" stroke-linejoin="round"/>`).join("")}${specSvg(sp)}</g>`; }
    g += at(x, y - 3 * px, (city ? 0.27 : 0.29) * px, `<use href="#${n}"/>`);
  }
  if (style !== "B" || !TABLE.includes(id)) for (const [x, y, s] of BOATS[id] || []) g += `<g transform="translate(${f(x * 100)} ${f(y * 100)}) scale(${f(s * 0.34 * px)} ${f(0.34 * px)})">${specSvg(ship(pcs[s > 0 ? "orange" : "red"]))}</g>`;
  for (const [n, x, y] of spot.nums || []) { const K = T.tokenStyle || {}, hot = n === 6 || n === 8; g += `<circle cx="${x}" cy="${y}" r="37" fill="${K.fill || "#FBF6EA"}" stroke="${K.ring || "#B9A786"}" stroke-width="3"/><text x="${x}" y="${y + 13}" text-anchor="middle" font-family="Outfit, sans-serif" font-weight="800" font-size="38" fill="${hot ? K.hot || "#C0392B" : K.ink || "#1C1A19"}">${n}</text>`; }
  if (id === "fog") { // a bank of clouds round the strip of land that is known, thinner at its edge
    const F = land.filter((q) => q[0] === "fog"), [c0, c1, c2] = S.fog;
    F.forEach(([, x, y]) => { g += `<circle cx="${x}" cy="${y}" r="104" fill="${c0}"/>`; });
    F.forEach(([, x, y], i) => { g += puff(x + ((i * 37) % 40) - 20, y + 16, 1.12, c1, 1); });
    F.forEach(([, x, y], i) => { if (i % 3 === 0) g += puff(x - 10, y - 10, 0.85, c2, 0.9); });
  }
  for (const [x, y] of ASK[id] || []) g += `<path transform="translate(${f(x * 100)} ${f(y * 100)})" d="${hex(108)}" fill="${S.ask[0]}" fill-opacity=".62" stroke="#FFFDF2" stroke-width="${f(1.6 * px)}" stroke-dasharray="${f(3.6 * px)} ${f(2.8 * px)}" stroke-linejoin="round"/><text x="${f(x * 100)}" y="${f(y * 100 + 5.6 * px)}" text-anchor="middle" font-family="Outfit, sans-serif" font-weight="800" font-size="${f(16 * px)}" fill="${S.ask[1]}">?</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${(WIDE[id] || W) * 2}" height="${H * 2}"${style === "A" || style === "paper" ? "" : ' class="mt-day"'} viewBox="${f(b.x)} ${f(b.y)} ${f(w)} ${f(h)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><defs>${defs}</defs>${g}</svg>`;
}

/** The style and the light the pictures are drawn in now: a card drawn under another key is out of date. */
export const thumbKey = () => { const d = typeof document !== "undefined" ? document.documentElement.dataset : {}, st = STYLES[d.board] ? d.board : THEMES[d.theme] ? d.theme : "A"; return `${st}:${st === "A" || st === "paper" ? effectivePalette() : "day"}`; };
const THUMBS = new Map(); let forKey = ""; // each picture is built once per style and light (the cards are written again on every pick in the sheet)
/** The picture of a map ("island", "fog", "double", "seafarers", "lake", "isthmus", "shape", "randsea") as an SVG string (decorative: the card carries the name). */
export function mapThumb(kind) {
  const key = thumbKey(), id = SPOTS[kind] ? kind : "island";
  if (key !== forKey) { THUMBS.clear(); forKey = key; }
  if (!THUMBS.has(id)) { const [st, pal] = key.split(":"); THUMBS.set(id, build(id, st, pal === "night" || pal === "dusk")); }
  return THUMBS.get(id);
}
const SRC = new Map();
/** The same picture as the address of an image: on the start screen eight drawings as page elements cost a slow phone a quarter of a second, as images next to nothing. */
export function mapThumbSrc(kind) { const s = mapThumb(kind); if (SRC.get(kind)?.[0] !== s) SRC.set(kind, [s, `data:image/svg+xml,${encodeURIComponent(s)}`]); return SRC.get(kind)[1]; }
/** Is this map's picture made already (for the style and light of now)? */
export const mapThumbReady = (kind) => forKey === thumbKey() && THUMBS.has(kind);
const STYLED = new Map();
/** w85, w114 The same small piece of board in board style `style` ("A", "B", "C", "classic", "paper") whatever the chosen style is, as an image address: the style pictures (src/map-pics.js).
 *  A style's colours are one shared set, so they are put to the light of now for the drawing and then back as they were. */
export function styleThumbSrc(style) {
  const T = THEMES[style], A = THEMES.A, pal = T.setPalette ? effectivePalette() : "day", key = `${style}:${pal}`;
  if (!STYLED.has(key)) {
    const was = [T.paletteId, A.paletteId]; T.setPalette?.(pal);
    try { STYLED.set(key, `data:image/svg+xml,${encodeURIComponent(build("close", style, pal === "night" || pal === "dusk"))}`); } finally { if (T.setPalette) { T.setPalette(was[0]); A.setPalette(was[1]); } }
  }
  return STYLED.get(key);
}
