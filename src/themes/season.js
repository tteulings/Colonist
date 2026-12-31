// w92 Seasonal look ("Seizoenssfeer"): a calm, still touch of the time of year on the board. Purely cosmetic: no game state,
// no random stream, no sound, nothing that moves or blinks. This small file holds everything that belongs to a season:
// which dates it has, and its art (drawn in code). The board and the 3D island only ask `look()` what to add.
// Later seasons (spring, summer, autumn) are added to SEASONS here; the board code does not change.
//
// By the phone's own clock (local date). One setting, on by default: localStorage "colonist.season" = "off" switches it off.
// Tests: localStorage "colonist.seasonForce" = "<id>" | "none" (or window.__colonistSeasonForce) fixes the season, whatever the date;
// without it a test-driven browser (navigator.webdriver) and node show none.

const SEASONS = [
  // w98 New Year's Eve and New Year's Day (inside Christmas: the shorter one wins, so it comes first). Christmas stays (snow, lights, the
  // tree: base "xmas"; not its hat, see hatFor); the board adds a few still fireworks over the sea, the start screen a bowl of oliebollen and
  // still bursts instead of the flakes.
  { id: "newyear", base: "xmas", from: [12, 31], to: [1, 1], snow: true, lights: true, tree: true, fireworks: true },
  // Christmas: 1 December to 6 January (inclusive)
  { id: "xmas", from: [12, 1], to: [1, 6], snow: true, lights: true, tree: true, flakes: true },
  // w104 Carnival: from the Friday to the Tuesday before Ash Wednesday (Easter - 51 .. Easter - 47 days; 5 to 9 February 2027). Outside the
  // board only for now (start screen, logo, menu): bunting, still confetti and streamers, a colourful cap. Nothing on the board moves.
  { id: "carnival", easter: [-51, -47], bunting: true },
];

/** Easter Sunday of a year (Gregorian, the anonymous algorithm), as a local Date. */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da);
}

const md = (d) => (d.getMonth() + 1) * 100 + d.getDate();
const inRange = (d, s) => {
  if (s.easter) { const e = easter(d.getFullYear()), day = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - e) / 864e5); return day >= s.easter[0] && day <= s.easter[1]; }
  const v = md(d), a = s.from[0] * 100 + s.from[1], b = s.to[0] * 100 + s.to[1];
  return a <= b ? v >= a && v <= b : v >= a || v <= b; // (a range over the new year)
};

/** The season for a date, ignoring the setting (null outside every season). */
export function seasonFor(date = new Date()) { return SEASONS.find((s) => inRange(date, s)) || null; }

export function seasonOn() { try { return localStorage.getItem("colonist.season") !== "off"; } catch (_) { return true; } }
export function setSeasonOn(on) {
  try { localStorage.setItem("colonist.season", on ? "on" : "off"); } catch (_) { /* private mode */ }
  try { window.dispatchEvent(new Event("colonist-season")); } catch (_) { /* no window (node) */ }
}

/** The active look, or null: the setting, the test switch, then the date. */
export function look(date) {
  let force = null;
  try { force = (typeof window !== "undefined" && window.__colonistSeasonForce) || localStorage.getItem("colonist.seasonForce"); } catch (_) { force = null; }
  if (force === "none") return null;
  if (!seasonOn()) return null;
  if (force) return SEASONS.find((s) => s.id === force) || null;
  // tests: a browser driven by a test (Playwright, navigator.webdriver) or no page at all (node) shows no season unless forced, so no
  // existing test depends on today's date
  if (typeof document === "undefined" || (typeof navigator !== "undefined" && navigator.webdriver)) return null;
  return seasonFor(date || new Date());
}
export const seasonId = () => look()?.id || "";
/** The Christmas hat on the logo, the tab icon and the app icon: 1 to 26 December only; the snow, the lights and the tree stay to 6 January. */
export const hatFor = (d = new Date()) => d.getMonth() === 11 && d.getDate() <= 26;
function hatOn(L) {
  if (L?.id !== "xmas") return false;
  let force = null; try { force = window.__colonistSeasonForce || localStorage.getItem("colonist.seasonForce"); } catch (_) { force = null; }
  return force ? true : hatFor();
}
/** The season whose style a look borrows (New Year's Eve: Christmas). */
export const seasonBase = (s = look()) => s?.base || s?.id || "";

/* ------------------------------------------------------------------ New Year's Eve art */
// a burst of fireworks, still: thin rays with a bead at each end and a ring of small sparks, in two or three soft colours (no flash)
const BURST = [["#FFD86E", "#FFF0B5"], ["#F49AB0", "#FFE3EA"], ["#9FD8F0", "#E6F7FF"]], BURST_DAY = [["#D98A0B", "#F2B630"], ["#D9467A", "#F08AAE"], ["#2F86C8", "#6FB6E6"]]; // (by day deeper tones: they must read on the light sea)
export function drawFirework(ctx, x, y, r, night, kind = 0) {
  const [c1, c2] = (night ? BURST : BURST_DAY)[kind % BURST.length], n = 14 - (kind % 2) * 2, a0 = kind * 0.37, lw = r * (night ? 0.045 : 0.06);
  const rays = () => { ctx.beginPath(); for (let i = 0; i < n; i += 1) { const a = a0 + (i / n) * TAU, q = 0.3 + (i % 2) * 0.12; ctx.moveTo(Math.cos(a) * r * q, Math.sin(a) * r * q); ctx.lineTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); } ctx.stroke(); };
  const beads = (k, q, rr, off) => { for (let i = 0; i < n; i += 1) { const a = a0 + ((i + off) / n) * TAU; ctx.beginPath(); ctx.arc(Math.cos(a) * r * q, Math.sin(a) * r * q, rr * k, 0, TAU); ctx.fill(); } };
  ctx.save(); ctx.translate(x, y); ctx.lineCap = "round";
  if (!night) { // w98 by day a light edge under every ray and bead, and a pale heart: the burst reads on the light sea (the gold one too)
    ctx.globalAlpha = 0.8; ctx.strokeStyle = ctx.fillStyle = "#FFFDF4"; ctx.lineWidth = lw * 2.3; rays(); beads(1.45, 1, r * 0.065, 0); beads(1.6, 0.62, r * 0.035, 0.5);
    ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = night ? 0.9 : 1; ctx.strokeStyle = c1; ctx.lineWidth = lw; rays();
  ctx.fillStyle = c2; beads(1, 1, r * 0.065, 0); ctx.fillStyle = c1; beads(1, 0.62, r * 0.035, 0.5);
  ctx.restore();
}

/* ------------------------------------------------------------------ Christmas art (canvas, art units: hex radius 100) */
const TAU = Math.PI * 2;
// warm lamp tones only (no party colours): gold, amber, a soft red
const BULBS = ["#FFD86E", "#FF9F5A", "#FFF0B5", "#F2614A"];

function glowDot(ctx, x, y, r, rgb, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}

/** A string of tiny warm lights between points (piece-local art units). Night: each one glows softly (still). */
export function drawLights(ctx, pts, night, r = 1.7) {
  ctx.save();
  // the wire: a thin dark sag between the bulbs
  ctx.strokeStyle = night ? "rgba(20,16,10,.55)" : "rgba(40,30,20,.5)"; ctx.lineWidth = 0.8; ctx.beginPath();
  pts.forEach((p, i) => { if (!i) ctx.moveTo(p[0], p[1]); else { const q = pts[i - 1]; ctx.quadraticCurveTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 1.6, p[0], p[1]); } });
  ctx.stroke();
  if (night) pts.forEach((p) => glowDot(ctx, p[0], p[1] + 0.6, r * 3.4, "255,200,110", 0.45));
  pts.forEach((p, i) => {
    ctx.fillStyle = BULBS[i % BULBS.length]; ctx.beginPath(); ctx.arc(p[0], p[1] + 0.6, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = "rgba(60,36,12,.55)"; ctx.lineWidth = 0.5; ctx.stroke();
  });
  ctx.restore();
}

/** Where the lights hang on a settlement / city (piece-local art units, the Sunny shapes; other themes' houses are
 *  about the same size). Along the front gable, under the eaves. */
export const LIGHTS = {
  settlement: [[-15.5, -2.5], [-12.2, -7.2], [-9, -11.8], [-6, -15.6], [-3, -11.8], [0.2, -7.2], [3.6, -2.6]],
  city: [[-10.5, -10.5], [-7.4, -15.4], [-4.2, -20.2], [-1, -24.6], [2.2, -20.2], [5.4, -15.4], [8.6, -10.6], [-26, 0.6], [-20, 0.6], [-14, 0.6], [-8, 0.6]],
};

/** Snow on a Sunny roof: extra shapes appended to the piece spec (drawn after the body, no outline). */
export function roofSnow(kind) {
  const W = "#FBFDFF", S = "#DCE7EF";
  if (kind === "city") return [
    { d: "M1,-30 L10,-34 L13.6,-29 Q11,-27.6 9.6,-28.8 Q7.4,-26.6 5.6,-27.2 Q3.6,-25 2.8,-27Z", fill: W, stroke: S, sw: 0.7 },
    { d: "M1,-30 L-2.6,-24.6 Q0.2,-23.4 1,-25.2 Q2.2,-23.4 4.4,-24.6Z", fill: W, stroke: S, sw: 0.7 },
    { d: "M-28,2 L-22,-5 H0 L-2.4,-2 Q-5,-0.8 -7,-2 Q-10,-0.4 -13,-1.8 Q-16,-0.4 -19,-1.6 Q-22,-0.2 -24,-1Z", fill: W, stroke: S, sw: 0.7 },
  ];
  return [
    { d: "M-6,-18 L5,-24 L8.6,-19.2 Q6.4,-17.6 5.2,-18.8 Q3,-16.4 1.2,-17.2 Q-1,-14.8 -2,-16.6Z", fill: W, stroke: S, sw: 0.7 },
    { d: "M-6,-18 L-9.6,-13 Q-7.2,-11.8 -6,-13.6 Q-4.6,-11.6 -2.4,-13Z", fill: W, stroke: S, sw: 0.7 },
  ];
}

/** One decorated fir tree, standing at (x, y) (its foot), h art units tall. Static: no twinkle. */
export function drawTree(ctx, x, y, h, night) {
  ctx.save(); ctx.translate(x, y);
  const k = h / 60;
  ctx.scale(k, k);
  // shadow
  ctx.fillStyle = night ? "rgba(0,8,14,.35)" : "rgba(36,48,31,.22)"; ctx.beginPath(); ctx.ellipse(6, 1, 20, 5, 0, 0, TAU); ctx.fill();
  if (night) glowDot(ctx, 0, -26, 44, "255,196,110", 0.22);
  // trunk
  ctx.fillStyle = "#6B4A2E"; ctx.fillRect(-3, -8, 6, 9);
  // three tiers, dark green, light from the upper-left; a cap of snow on each
  const tiers = [[-6, 21, -26], [-22, 16, -40], [-36, 11, -54]];
  tiers.forEach(([base, half, top]) => {
    ctx.beginPath(); ctx.moveTo(-half, base); ctx.lineTo(0, top); ctx.lineTo(half, base); ctx.quadraticCurveTo(0, base + 4, -half, base); ctx.closePath();
    ctx.fillStyle = night ? "#2C5E42" : "#2E7A44"; ctx.fill();
    ctx.strokeStyle = night ? "#173626" : "#1C5530"; ctx.lineWidth = 1.4; ctx.lineJoin = "round"; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(half, base); ctx.quadraticCurveTo(half * 0.5, base + 2.4, 0, base + 3); ctx.closePath();
    ctx.fillStyle = night ? "rgba(10,30,20,.35)" : "rgba(16,60,32,.3)"; ctx.fill();
    // snow along the tier's top
    const sy = top + (base - top) * 0.36, sx = half * 0.36;
    ctx.beginPath(); ctx.moveTo(0, top - 0.6); ctx.lineTo(sx + 1, sy); ctx.quadraticCurveTo(sx * 0.5, sy + 2.6, 0, sy + 0.6); ctx.quadraticCurveTo(-sx * 0.5, sy + 2.8, -sx - 1, sy); ctx.closePath();
    ctx.fillStyle = "#FBFDFF"; ctx.fill(); ctx.strokeStyle = "#D2DEE8"; ctx.lineWidth = 0.7; ctx.stroke();
  });
  // a garland of warm lights and a few baubles
  drawLights(ctx, [[-14, -12], [-8, -9.6], [-2, -8.6], [4, -9], [10, -10.6], [15, -12.6]], night, 1.6);
  drawLights(ctx, [[-11, -29], [-5, -27.4], [1, -27], [7, -28], [11, -29.6]], night, 1.5);
  [[-6, -18, "#C8402E"], [7, -20, "#E0B43A"], [-2, -34, "#E0B43A"], [5, -43, "#C8402E"], [-12, -3, "#E0B43A"], [12, -4, "#C8402E"]].forEach(([bx, by, c]) => {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(bx, by, 2.4, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.arc(bx - 0.8, by - 0.8, 0.8, 0, TAU); ctx.fill();
  });
  // the star
  if (night) glowDot(ctx, 0, -57, 12, "255,220,130", 0.6);
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 2.6 : 6; ctx.lineTo(Math.cos(a) * r, -57 + Math.sin(a) * r); }
  ctx.closePath(); ctx.fillStyle = "#FFD45A"; ctx.fill(); ctx.strokeStyle = "#A8761E"; ctx.lineWidth = 0.9; ctx.stroke();
  ctx.restore();
}

/** A six-armed snowflake (for the win effect), centred at 0,0, radius r. */
export function snowflakePath(r) {
  const p = new Path2D();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * TAU) / 6, c = Math.cos(a), s = Math.sin(a);
    p.moveTo(0, 0); p.lineTo(c * r, s * r);
    const m = 0.55 * r, b = 0.3 * r;
    p.moveTo(c * m, s * m); p.lineTo(c * m + Math.cos(a + 0.8) * b, s * m + Math.sin(a + 0.8) * b);
    p.moveTo(c * m, s * m); p.lineTo(c * m + Math.cos(a - 0.8) * b, s * m + Math.sin(a - 0.8) * b);
  }
  return p;
}

/* ------------------------------------------------------------------ outside the board (start screen, menu, sheets)
   One class on <html> (season-<id>) and one small style sheet; everything is a still background layer, so nothing moves,
   shrinks or shifts. */
const svgUri = (s) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
// a soft snow edge, 9 px high, repeating sideways; the picture is 1600 px tall and empty below the edge (so it never repeats down a card)
const SNOW_EDGE = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="1600" viewBox="0 0 96 1600"><path d="M0,0 H96 V4.6 Q90,8.4 84,5.2 Q79,9.6 72,5.6 Q66,7.4 60,4.8 Q54,10 47,5.4 Q40,7.8 34,5 Q28,9 21,5.2 Q14,8 8,4.8 Q4,7 0,4.6Z" fill="#FFFFFF" fill-opacity=".92"/><path d="M0,4.6 Q4,7 8,4.8 Q14,8 21,5.2 Q28,9 34,5 Q40,7.8 47,5.4 Q54,10 60,4.8 Q66,7.4 72,5.6 Q79,9.6 84,5.2 Q90,8.4 96,4.6" fill="none" stroke="#B9CCDA" stroke-opacity=".7" stroke-width=".8"/></svg>`);
// a few still flakes for the start screen's background (faint, in the theme's own colours underneath)
const FLAKES = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="220" viewBox="0 0 180 220" fill="#FFFFFF">${[[18, 30, 1.6, 0.5], [92, 14, 1.1, 0.4], [150, 52, 1.9, 0.45], [60, 88, 1.3, 0.35], [128, 120, 1.0, 0.4], [30, 150, 1.8, 0.4], [104, 182, 1.4, 0.45], [168, 196, 1.1, 0.35], [76, 210, 0.9, 0.3]].map(([x, y, r, o]) => `<circle cx="${x}" cy="${y}" r="${r}" fill-opacity="${o}"/>`).join("")}</svg>`);
// New Year's Eve: still bursts and a few bits of confetti for the start screen's background (instead of the flakes)
const BURSTS = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="72" height="38" viewBox="0 0 72 38" stroke-linecap="round">${[[19, 20, 15, "#FFD86E", "#FFF0B5", 14, 0], [55, 15, 11, "#F49AB0", "#FFE3EA", 12, 0.4]].map(([x, y, r, c, c2, n, a0]) => `<g transform="translate(${x} ${y})"><g stroke="${c}" stroke-width="1.5">${Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2, q = i % 2 ? 0.42 : 0.3; return `<path d="M${(Math.cos(a) * r * q).toFixed(1)} ${(Math.sin(a) * r * q).toFixed(1)}L${(Math.cos(a) * r * 0.86).toFixed(1)} ${(Math.sin(a) * r * 0.86).toFixed(1)}"/>`; }).join("")}</g>${Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2; return `<circle cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="1.2" fill="${c2}"/>`; }).join("")}</g>`).join("")}</svg>`); // w98 two whole bursts for the header band (still)
// a bowl of oliebollen (dusted with sugar) for the start screen's header and the menu, in place of the tree
const OLIEBOL = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="44" height="34" viewBox="-22 -24 44 34"><ellipse cx="0" cy="8" rx="17" ry="2.6" fill="#061A26" fill-opacity=".25"/>${[[-8, -6, 0], [8, -6, 1], [0, -13, 2], [0, -3, 3]].map(([x, y, k]) => `<path d="M${x - 7} ${y}c-.4-4 2.6-7.4 6.4-7.4c1.6-.8 3.6-.2 4.6 1.2c2.2 1.4 3.2 4 2.4 6.6c.4 3.6-2.8 6.6-6.6 6.4c-1.6.8-3.8.4-5-1c-1.6-1.4-2.2-3.4-1.8-5.8z" fill="#B06E30" stroke="#6E4220" stroke-width="1.1"/><path d="M${x - 5.6} ${y - 1.4}c.6-3.6 3.6-5.4 6.4-4.8c2.4-.4 4.6 1.4 4.8 3.8c-1.2.8-2.4.4-3.4 1.2c-1.4-.8-2.6.2-4 .2c-1.2-.6-2.4.2-3.8-.4z" fill="#FFFDF6" fill-opacity=".92"/><circle cx="${x - 2 + (k % 2) * 3}" cy="${y + 2.2}" r="1" fill="#4A2A12"/><circle cx="${x + 2.6 - (k % 2) * 4}" cy="${y + 3.6}" r=".8" fill="#4A2A12"/>`).join("")}<path d="M-18 -1h36l-4 9h-28z" fill="#3E7CB1" stroke="#24507A" stroke-width="1.2"/><path d="M-15 3h30" stroke="#FFFFFF" stroke-width="1.2" stroke-dasharray="2 2.4"/></svg>`);
// the logo's cap of snow (over the logo's top, 40 x 12 at the logo's size)
// the decorated fir of the board, as a picture for the start screen's header and the menu (still)
const TREE = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="44" height="60" viewBox="-22 -62 44 64"><ellipse cx="3" cy="0" rx="17" ry="3" fill="#061A26" fill-opacity=".3"/><rect x="-3" y="-8" width="6" height="9" fill="#6B4A2E"/>${[[-6, 21, -26], [-22, 16, -40], [-36, 11, -54]].map(([b, h, t]) => { const sy = t + (b - t) * 0.36, sx = h * 0.36; return `<path d="M${-h},${b} L0,${t} L${h},${b} Q0,${b + 4} ${-h},${b}Z" fill="#2E7A44" stroke="#1C5530" stroke-width="1.4" stroke-linejoin="round"/><path d="M0,${t} L${h},${b} Q${h * 0.5},${b + 2.4} 0,${b + 3}Z" fill="#103C20" fill-opacity=".3"/><path d="M0,${t - 0.6} L${sx + 1},${sy} Q${sx * 0.5},${sy + 2.6} 0,${sy + 0.6} Q${-sx * 0.5},${sy + 2.8} ${-sx - 1},${sy}Z" fill="#FBFDFF" stroke="#D2DEE8" stroke-width=".7"/>`; }).join("")}${[[-14, -12], [-8, -9.6], [-2, -8.6], [4, -9], [10, -10.6], [15, -12.6], [-11, -29], [-5, -27.4], [1, -27], [7, -28], [11, -29.6]].map(([x, y], i) => `<circle cx="${x}" cy="${y + 0.6}" r="1.7" fill="${BULBS[i % 4]}" stroke="#3C240C" stroke-opacity=".55" stroke-width=".5"/>`).join("")}${[[-6, -18, "#C8402E"], [7, -20, "#E0B43A"], [-2, -34, "#E0B43A"], [5, -43, "#C8402E"]].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="${c}"/>`).join("")}<path d="${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 2.6 : 6; return `${i ? "L" : "M"}${(Math.cos(a) * r).toFixed(2)},${(-56 + Math.sin(a) * r).toFixed(2)}`; }).join(" ")}Z" fill="#FFD45A" stroke="#A8761E" stroke-width=".9"/></svg>`);

// The snow edge is its own layer (a ::before over the card's top), so every card keeps its own background (gold, gradients, paper).
const CSS = (id) => `
html.season-${id} { --season-snow: ${SNOW_EDGE}; }
html.season-${id} .sh-card { position: relative; }
html.season-${id} .sh-card::before, html.season-${id} .sh-sheet::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 26px; border-top-left-radius: inherit; border-top-right-radius: inherit; border-bottom-left-radius: 0; border-bottom-right-radius: 0; pointer-events: none; z-index: 1;
  background: var(--season-snow) left top / 96px auto repeat-x; filter: drop-shadow(0 1.2px .6px rgba(60,110,160,.45)); }
/* (no string of lights under the headers: a header's second line (Fog, Rush) runs to its bottom, and on the start screen the band
   clips to its own box) */
/* the decorated tree in the header, standing on its bottom edge, between the title and the settings button (not at 320 px or large text) */
html.season-${id} .home.sh-home .hm-brand.sh-brand::before { content: ""; position: absolute; right: 47px; bottom: 6px; width: 30px; height: 42px; pointer-events: none; background: ${TREE} center bottom / contain no-repeat; }
@media (max-width: 349px) { html.season-${id} .home.sh-home .hm-brand.sh-brand::before { display: none; } }
html.season-${id}[data-textsize="large"] .home.sh-home .hm-brand.sh-brand::before { display: none; }
/* a small one at the end of the menu's header line */
html.season-${id} .menu-sheet .sh-sheet-head { background: ${TREE} right 56px center / auto 30px no-repeat; }
/* the start screen: a few still flakes over its own background, under its cards */
html.season-${id} .home.sh-home::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; background: ${FLAKES} 0 0 / 180px 220px repeat; } /* (its own layer: the start screen keeps its own sea, overlay and Dusk sunset) */
/* the logo: a cap of snow (over its top, outside the layout) */
/* the map cards: a thin snow edge on the picture (the board stays clear) */
html.season-${id} .hm-map::after { background: var(--season-snow) left top / 64px auto repeat-x; }
`;
// w98 New Year's Eve over Christmas: still bursts instead of the flakes, a bowl of oliebollen instead of the tree
const CSS_NEWYEAR = `
html.season-newyear .home.sh-home::before { background: none; }
html.season-newyear .home.sh-home .hm-brand.sh-brand::before { width: 34px; height: 27px; bottom: 9px; background-image: ${OLIEBOL}; }
html.season-newyear .home.sh-home .hm-brand.sh-brand::after { content: ""; position: absolute; right: 88px; top: 4px; width: 72px; height: 38px; pointer-events: none; background: ${BURSTS} center / contain no-repeat; }
@media (max-width: 349px) { html.season-newyear .home.sh-home .hm-brand.sh-brand::after { display: none; } }
html.season-newyear[data-textsize="large"] .home.sh-home .hm-brand.sh-brand::after { display: none; }
html.season-newyear .menu-sheet .sh-sheet-head { background-image: ${OLIEBOL}; background-size: auto 24px; }
`;

/* ------------------------------------------------------------------ Carnival art (outside the board; own drawings, still)
   Red, yellow and green as accents only (the start screen and menu, never on the board, so no player colour is near them); soft
   tones with a dark edge so they read on the light and on the dark sea. */
const CV = { r: "#D9483B", y: "#F2C230", g: "#3E9B57", ink: "#5A3A1E" };
// a string of bunting, two soft swags per 132 px, repeating sideways: whole flags (12 x 13) hang from the cord, in turn red, yellow, green
const BUNTING = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="132" height="24" viewBox="0 0 132 24">${(() => { const cy = (x) => 2 + 7 * Math.sin(((x % 66) / 66) * Math.PI); let o = `<path d="M0,2 Q33,16 66,2 Q99,16 132,2" fill="none" stroke="${CV.ink}" stroke-opacity=".75" stroke-width="1.1"/>`;
  [9, 25, 41, 57, 75, 91, 107, 123].forEach((x, i) => { const y0 = cy(x - 6), y1 = cy(x + 6), c = [CV.r, CV.y, CV.g][i % 3], tip = (y0 + y1) / 2 + 13; o += `<path d="M${x - 6},${y0.toFixed(1)} L${x + 6},${y1.toFixed(1)} L${x},${tip.toFixed(1)}Z" fill="${c}" stroke="${CV.ink}" stroke-opacity=".6" stroke-width=".8" stroke-linejoin="round"/>`; });
  return o; })()}</svg>`);
// still confetti and a few curled streamers for the start screen's background: only the strips beside and between the cards show it
const CONFETTI = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="132" viewBox="0 0 120 132">${[[10, 12, 0.6, "r"], [62, 8, -0.8, "y"], [104, 30, 0.3, "g"], [36, 46, 1.2, "y"], [86, 64, -0.4, "r"], [14, 82, 0.9, "g"], [60, 100, -1.1, "r"], [108, 106, 0.5, "y"], [32, 124, -0.2, "g"], [90, 124, 0.8, "r"]].map(([x, y, a, k]) => `<rect x="${x - 4}" y="${y - 2.2}" width="8" height="4.4" rx="1" fill="${CV[k]}" fill-opacity=".8" transform="rotate(${(a * 57).toFixed(0)} ${x} ${y})"/>`).join("")}${[[46, 24, "g"], [112, 80, "y"], [70, 40, "r"], [8, 110, "y"], [48, 76, "r"]].map(([x, y, k]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="${CV[k]}" fill-opacity=".75"/>`).join("")}<path d="M96,88 q7,5 2,10 q-5,5 2,10" fill="none" stroke="${CV.g}" stroke-opacity=".6" stroke-width="1.6" stroke-linecap="round"/><path d="M22,54 q-7,4 -2,9 q5,5 -2,9" fill="none" stroke="${CV.r}" stroke-opacity=".6" stroke-width="1.6" stroke-linecap="round"/></svg>`);
// a colourful fool's cap with three points and little bells, set on the logo (40 x 30 at the logo's size)
const CAP = svgUri(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" viewBox="0 0 40 30"><g stroke="${CV.ink}" stroke-width="1" stroke-linejoin="round"><path d="M6,26 Q4,14 1,7 Q9,10 13,19Z" fill="${CV.r}"/><path d="M13,24 Q16,10 20,2 Q24,10 27,24Z" fill="${CV.y}"/><path d="M34,26 Q36,14 39,7 Q31,10 27,19Z" fill="${CV.g}"/><path d="M5,27 Q20,20 35,27 L35,29.5 Q20,23 5,29.5Z" fill="#FFFFFF"/></g><g fill="${CV.y}" stroke="${CV.ink}" stroke-width=".8"><circle cx="1.8" cy="6.6" r="2"/><circle cx="20" cy="2.2" r="2"/><circle cx="38.2" cy="6.6" r="2"/></g></svg>`);
const CSS_CARNIVAL = `
/* bunting over the gap between the start screen's header and its first card: it takes no height. It hangs from the header's empty bottom edge over
   the gap onto the card's top edge, never over text; the band stays as it was (its colour goes up and sideways only, so the strip below shows the flags alone) */
html.season-carnival .home.sh-home .hm-brand.sh-brand { box-shadow: 0 -100vmax 0 100vmax var(--sh-band); clip-path: inset(0 -100vmax -12px); }
html.season-carnival .home.sh-home .hm-brand.sh-brand::after { content: ""; position: absolute; left: 0; right: 0; bottom: -11px; height: 20px; pointer-events: none; background: ${BUNTING} left top / 110px 20px repeat-x; } /* measured at 360: under the subtitle 8 px, the gap 8 px, the card's text 7–16 px lower */
/* the start screen: still confetti over its own background, under its cards (it shows only beside and between them) */
html.season-carnival .home.sh-home::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; background: ${CONFETTI} 0 0 / 120px 132px repeat; }
/* the menu: the cap at the end of its header line and a short string of bunting along its bottom */
html.season-carnival .menu-sheet .sh-sheet-head { background: ${CAP} right 56px center / auto 24px no-repeat, ${BUNTING} left bottom / 110px 20px repeat-x; padding-bottom: 22px; }
`;

/** The installed app's icon: the manifest keeps one address (manifest.webmanifest); sw.js answers it with the Christmas icons in the
 *  season when the setting is on. A worker cannot read localStorage, so the page leaves the setting in a small cache entry of its own
 *  (SEASON_CACHE in sw.js, kept when old caches are cleaned up), at start and on every change. */
export const SEASON_CACHE = "colonist-season", SEASON_ENTRY = "./__season.json";
function tellWorker() {
  try {
    if (typeof caches === "undefined") return;
    let force = null; try { force = window.__colonistSeasonForce || localStorage.getItem("colonist.seasonForce"); } catch (_) { force = null; }
    const body = JSON.stringify({ on: seasonOn(), force: force || null, wd: !!navigator.webdriver });
    caches.open(SEASON_CACHE).then((c) => c.put(SEASON_ENTRY, new Response(body, { headers: { "content-type": "application/json" } }))).catch(() => {});
  } catch (_) { /* no cache storage (private mode, an old browser): the normal manifest */ }
}

/** Puts the season's class and style on the page (or takes them off); call again when the setting changes. */
export function applySeasonUi() {
  if (typeof document === "undefined" || !document.documentElement) return; // (no page: a node test)
  const L = look(), id = L?.id || "", base = seasonBase(L), H = document.documentElement;
  [...H.classList].filter((c) => c.startsWith("season-")).forEach((c) => H.classList.remove(c));
  let st = document.getElementById("season-style");
  const hat = hatOn(L); H.classList.toggle("kt-hat", hat);
  const ic = hat || base === "carnival" ? `-${base}` : "", icon = document.querySelector('link[rel="icon"]'), want = `./assets/favicon${ic}.svg`; // the tab icon follows (the home-screen icon stays: phones keep it)
  if (icon && icon.getAttribute("href") !== want) icon.setAttribute("href", want);
  const touch = document.querySelector('link[rel="apple-touch-icon"]'), th = `./assets/pwa/apple-touch-icon${ic}.png`;
  if (touch && touch.getAttribute("href") !== th) touch.setAttribute("href", th);
  tellWorker();
  if (!id) { st?.remove(); return; }
  if (!st) { st = document.createElement("style"); st.id = "season-style"; document.head.appendChild(st); }
  st.textContent = base === "carnival" ? CSS_CARNIVAL : CSS(base) + (id !== base ? CSS_NEWYEAR : "");
  H.classList.add(`season-${base}`); if (id !== base) H.classList.add(`season-${id}`);
}
if (typeof document !== "undefined") { applySeasonUi(); try { window.addEventListener("colonist-season", applySeasonUi); } catch (_) { /* */ } }
