// w94 The train on the roads (instead of the covered wagon): a small, friendly steam locomotive with two short cars, in the player's
// colour, the cars loaded with what the land at its start gives. Upright side views like the houses and boats. Each piece stands at its
// own place along the road, so the cars follow the locomotive round a corner; turning back, the train reverses (the locomotive keeps
// facing the way it came and pushes). Drawn in canvas units of b (the size the wagon had: about 3.3 b long, 1.35 b high).
// Small parts, also for other boards: trainPieces(at, w, b) (where each piece stands), drawLoco / drawCar (one piece, at 0,0 on the rail).

const TAU = Math.PI * 2, IRON = "#3A3A44";
/** Centre distances along the road: locomotive to the first car, car to car (b units). */
export const GAP = [1.16, 0.98];

/** Where the pieces stand: [{ x, y, ang, kind: "loco" | "car", i }]. at(d) gives { x, y, ang } at distance d along the path (and is
 *  extended past the ends along the first / last stretch). w.back: the train reverses, the cars go first. */
export function trainPieces(at, w, b) {
  const s = w.back ? 1 : -1, d1 = w.d + s * GAP[0] * b, d2 = d1 + s * GAP[1] * b;
  return [{ ...at(w.d), kind: "loco", i: 0 }, { ...at(d1), kind: "car", i: 1 }, { ...at(d2), kind: "car", i: 2 }];
}

/** The locomotive, facing +x (front at +x), wheels on y = 0.12 b. c: { base, dark }. */
export function drawLoco(ctx, b, c, night, lw, ink) {
  ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = ink; ctx.lineWidth = lw;
  // cab at the back with a roof, boiler in front, a chimney with a wide top, a small dome, the buffer beam
  ctx.fillStyle = c.base;
  ctx.beginPath(); ctx.rect(-0.62 * b, -0.82 * b, 0.46 * b, 0.82 * b); ctx.fill(); ctx.stroke();
  ctx.fillStyle = IRON; ctx.beginPath(); ctx.rect(-0.7 * b, -0.92 * b, 0.62 * b, 0.12 * b); ctx.fill(); ctx.stroke();
  ctx.fillStyle = night ? "#FFD77A" : "#F6E8C4"; ctx.beginPath(); ctx.rect(-0.53 * b, -0.68 * b, 0.27 * b, 0.24 * b); ctx.fill(); ctx.stroke(); // the cab window (warm at night)
  ctx.fillStyle = night ? "#2E3038" : IRON; const boiler = new Path2D(); boiler.moveTo(-0.16 * b, -0.58 * b); boiler.lineTo(0.5 * b, -0.58 * b); boiler.arc(0.5 * b, -0.36 * b, 0.22 * b, -Math.PI / 2, Math.PI / 2); boiler.lineTo(-0.16 * b, -0.14 * b); boiler.closePath();
  ctx.fill(boiler); ctx.stroke(boiler);
  ctx.fillStyle = night ? "#3A3A40" : "#4A4A52"; ctx.beginPath(); ctx.arc(0.72 * b, -0.36 * b, 0.07 * b, 0, TAU); ctx.fill(); // the smokebox door
  ctx.fillStyle = IRON; ctx.beginPath(); ctx.moveTo(0.36 * b, -0.58 * b); ctx.lineTo(0.38 * b, -0.86 * b); ctx.lineTo(0.3 * b, -0.94 * b); ctx.lineTo(0.62 * b, -0.94 * b); ctx.lineTo(0.54 * b, -0.86 * b); ctx.lineTo(0.56 * b, -0.58 * b); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#E7C15A"; ctx.beginPath(); ctx.ellipse(0.06 * b, -0.6 * b, 0.1 * b, 0.07 * b, 0, Math.PI, 0); ctx.fill(); ctx.stroke(); // brass dome
  ctx.fillStyle = c.base; ctx.beginPath(); ctx.rect(0.1 * b, -0.58 * b, 0.07 * b, 0.44 * b); ctx.rect(0.4 * b, -0.58 * b, 0.07 * b, 0.44 * b); ctx.fill(); // two bands in the player's colour round the boiler
  ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = lw * 0.9; ctx.beginPath(); ctx.moveTo(-0.1 * b, -0.5 * b); ctx.lineTo(0.48 * b, -0.5 * b); ctx.stroke(); ctx.strokeStyle = ink; ctx.lineWidth = lw; // a shine on the boiler
  ctx.fillStyle = "#3A2A20"; ctx.beginPath(); ctx.rect(-0.66 * b, -0.14 * b, 1.46 * b, 0.12 * b); ctx.fill(); ctx.stroke(); // the frame
  ctx.fillStyle = "#C8402E"; ctx.beginPath(); ctx.rect(0.76 * b, -0.18 * b, 0.07 * b, 0.18 * b); ctx.fill(); ctx.stroke(); // buffer beam
  wheels(ctx, b, [[-0.42, 0.19], [0.06, 0.24], [0.5, 0.19]], night, ink);
}

/** A short car facing either way (it is the same both ways), with a load of `cargo` (wood | brick | sheep | wheat | ore | ""). */
export function drawCar(ctx, b, c, cargo, night, lw, ink) {
  ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = ink; ctx.lineWidth = lw;
  ctx.fillStyle = "#3A2A20"; ctx.beginPath(); ctx.rect(-0.46 * b, -0.14 * b, 0.92 * b, 0.12 * b); ctx.fill(); ctx.stroke();
  ctx.fillStyle = c.base; ctx.beginPath(); ctx.rect(-0.42 * b, -0.44 * b, 0.84 * b, 0.3 * b); ctx.fill(); ctx.stroke(); // the low open box in the player's colour
  ctx.strokeStyle = "rgba(255,255,255,.45)"; ctx.lineWidth = lw * 0.8; ctx.beginPath(); ctx.moveTo(-0.36 * b, -0.37 * b); ctx.lineTo(0.36 * b, -0.37 * b); ctx.stroke(); ctx.strokeStyle = ink; ctx.lineWidth = lw;
  const L = CARGO[cargo]; if (L) L(ctx, b, night, ink, lw);
  wheels(ctx, b, [[-0.25, 0.17], [0.25, 0.17]], night, ink);
}

function wheels(ctx, b, list, night, ink) {
  list.forEach(([x, r]) => { ctx.beginPath(); ctx.arc(x * b, 0.06 * b - (r - 0.17) * b * 0.5, r * b, 0, TAU); ctx.fillStyle = night ? "#2E2E34" : "#3A3A42"; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(x * b, 0.06 * b - (r - 0.17) * b * 0.5, r * b * 0.34, 0, TAU); ctx.fillStyle = "#B8B0A0"; ctx.fill(); });
}

// what the cars carry, on top of the box (y < -0.44 b)
const CARGO = {
  wood: (ctx, b, night) => { [[-0.2, -0.53], [0.02, -0.53], [0.24, -0.53], [-0.09, -0.69], [0.13, -0.69]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x * b, y * b, 0.1 * b, 0, TAU); ctx.fillStyle = night ? "#B8905E" : "#D8B07E"; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(x * b, y * b, 0.035 * b, 0, TAU); ctx.fillStyle = "#8C6038"; ctx.fill(); }); },
  brick: (ctx, b, night) => { ctx.fillStyle = night ? "#A8502F" : "#C0623F"; [[-0.34, -0.58], [0.0, -0.58], [-0.17, -0.72]].forEach(([x, y]) => { ctx.beginPath(); ctx.rect(x * b, y * b, 0.33 * b, 0.14 * b); ctx.fill(); ctx.stroke(); }); },
  sheep: (ctx, b, night) => { ctx.fillStyle = night ? "#E8E2D2" : "#FFFFFF"; [[-0.17, -0.56, 0.17], [0.15, -0.58, 0.16]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x * b, y * b, r * b, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }); ctx.fillStyle = "#3A2A20"; ctx.beginPath(); ctx.arc(0.33 * b, -0.6 * b, 0.06 * b, 0, TAU); ctx.fill(); },
  wheat: (ctx, b, night) => { ctx.fillStyle = night ? "#C89A3A" : "#E8B84A"; [-0.24, 0, 0.24].forEach((x) => { ctx.beginPath(); ctx.moveTo((x - 0.1) * b, -0.44 * b); ctx.lineTo((x - 0.05) * b, -0.78 * b); ctx.lineTo((x + 0.05) * b, -0.78 * b); ctx.lineTo((x + 0.1) * b, -0.44 * b); ctx.closePath(); ctx.fill(); ctx.stroke(); }); },
  ore: (ctx, b, night) => { ctx.fillStyle = night ? "#8A97A8" : "#A9B5C2"; ctx.beginPath(); ctx.moveTo(-0.38 * b, -0.44 * b); ctx.lineTo(-0.26 * b, -0.62 * b); ctx.lineTo(-0.06 * b, -0.7 * b); ctx.lineTo(0.12 * b, -0.64 * b); ctx.lineTo(0.3 * b, -0.68 * b); ctx.lineTo(0.38 * b, -0.44 * b); ctx.closePath(); ctx.fill(); ctx.stroke(); },
};

/** A small puff of steam above the chimney: t 0..1 of its short life (it rises a little and fades). */
export function drawPuff(ctx, b, t, night) {
  const a = Math.sin(Math.PI * Math.min(1, t)) * 0.75, y = -1.02 * b - t * 0.45 * b, r = (0.1 + t * 0.12) * b;
  ctx.fillStyle = night ? `rgba(220,225,235,${a * 0.7})` : `rgba(255,255,255,${a})`;
  ctx.beginPath(); ctx.arc(0.46 * b + t * 0.05 * b, y, r, 0, TAU); ctx.arc(0.36 * b, y + r * 0.5, r * 0.7, 0, TAU); ctx.fill();
}

/** Very thin rails with sleepers along the stretch where the train is (optional): pts are points along the road under it, in board
 *  coordinates; w the gauge. */
export function drawRails(ctx, pts, w, night) {
  if (pts.length < 2) return;
  const ink = night ? "rgba(30,24,18,.5)" : "rgba(70,50,30,.45)";
  ctx.strokeStyle = ink; ctx.lineCap = "butt"; ctx.lineWidth = Math.max(0.6, w * 0.22);
  for (let i = 0; i < pts.length; i += 1) { const p = pts[i], n = Math.cos(p.ang + Math.PI / 2), m = Math.sin(p.ang + Math.PI / 2); ctx.beginPath(); ctx.moveTo(p.x - n * w * 0.9, p.y - m * w * 0.9); ctx.lineTo(p.x + n * w * 0.9, p.y + m * w * 0.9); ctx.stroke(); }
  ctx.lineWidth = Math.max(0.5, w * 0.14); ctx.strokeStyle = night ? "rgba(200,205,215,.55)" : "rgba(90,90,100,.6)";
  [-0.5, 0.5].forEach((o) => { ctx.beginPath(); pts.forEach((p, i) => { const x = p.x + Math.cos(p.ang + Math.PI / 2) * w * o, y = p.y + Math.sin(p.ang + Math.PI / 2) * w * o; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); });
}
