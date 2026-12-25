// w94 The train on the roads (instead of the covered wagon): a small, friendly steam locomotive with two short cars, in the player's
// colour, the cars loaded with what the land at its start gives. Upright side views like the houses and boats. Each piece stands at its
// own place along the road, so the cars follow the locomotive round a corner; turning back, the train reverses (the locomotive keeps
// facing the way it came and pushes). Drawn in canvas units of b (1.25 x the wagon's b; about 3.3 b long, 1.1 b high).
// Small parts, also for other boards: trainPieces(at, w, b) (where each piece stands), drawLoco / drawCar (one piece, at 0,0 on the rail).

const TAU = Math.PI * 2, IRON = "#3A3A44", WOODC = "#EBD7AE";
/** Centre distances along the road: locomotive to the first car, car to car (b units). */
export const GAP = [1.16, 0.98];

/** Where the pieces stand: [{ x, y, ang, kind: "loco" | "car", i }]. at(d) gives { x, y, ang } at distance d along the path (and is
 *  extended past the ends along the first / last stretch). w.back: the train reverses, the cars go first. */
export function trainPieces(at, w, b) {
  const s = w.back ? 1 : -1, d1 = w.d + s * GAP[0] * b, d2 = d1 + s * GAP[1] * b;
  return [{ ...at(w.d), kind: "loco", i: 0 }, { ...at(d1), kind: "car", i: 1 }, { ...at(d2), kind: "car", i: 2 }];
}

// Each piece is a few flat shapes, drawn as the houses and roads are: a thin crisp light edge outside, one crisp dark outline, no glow.
/** Draws shapes [[Path2D, fill], ...]: first all light edges (a wider stroke underneath), then each fill with its dark outline. */
function flat(ctx, shapes, lw, ink, night) {
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.strokeStyle = night ? "rgba(236,228,210,.9)" : "#FFFBF0"; ctx.lineWidth = lw * 2.6; shapes.forEach(([p]) => ctx.stroke(p));
  ctx.strokeStyle = ink; ctx.lineWidth = lw; shapes.forEach(([p, f]) => { ctx.fillStyle = f; ctx.fill(p); ctx.stroke(p); });
}
const R = (b, x0, y0, x1, y1) => { const p = new Path2D(); p.rect(x0 * b, y0 * b, (x1 - x0) * b, (y1 - y0) * b); return p; };
const wheelsP = (b, xs, r, y = 0.04) => { const p = new Path2D(); xs.forEach((x) => { p.moveTo((x + r) * b, y * b); p.arc(x * b, y * b, r * b, 0, TAU); }); return p; };
const WHEEL = (night) => (night ? "#4A4A52" : "#5A5A64"), WOOD = (night) => (night ? "#C9AE84" : WOODC);

/** The locomotive, facing +x (front at +x), wheels on the rail at y = 0.22 b: a cab in the player's colour with its window, a dark
 *  boiler with the chimney, three wheels. c: { base }. */
export function drawLoco(ctx, b, c, night, lw, ink) {
  const boiler = new Path2D(); boiler.moveTo(-0.16 * b, -0.56 * b); boiler.lineTo(0.3 * b, -0.56 * b); boiler.lineTo(0.27 * b, -0.9 * b); boiler.lineTo(0.53 * b, -0.9 * b); boiler.lineTo(0.5 * b, -0.56 * b); boiler.lineTo(0.56 * b, -0.56 * b);
  boiler.arc(0.56 * b, -0.34 * b, 0.22 * b, -Math.PI / 2, Math.PI / 2); boiler.lineTo(-0.16 * b, -0.12 * b); boiler.closePath();
  flat(ctx, [[wheelsP(b, [-0.42, 0.06, 0.5], 0.18), WHEEL(night)], [boiler, night ? "#2E3038" : IRON], [R(b, -0.66, -0.88, -0.14, -0.08), c.base], [R(b, -0.54, -0.72, -0.28, -0.46), night ? "#FFD77A" : "#F6E8C4"]], lw, ink, night);
}

/** A short car (the same both ways): a low box of light wood with its load on top, two wheels. cargo: wood | brick | sheep | wheat | ore | "". */
export function drawCar(ctx, b, c, cargo, night, lw, ink) {
  const L = CARGO[cargo]?.(b, night);
  flat(ctx, [[wheelsP(b, [-0.25, 0.25], 0.17), WHEEL(night)], ...(L ? [L] : []), [R(b, -0.44, -0.5, 0.44, -0.1), WOOD(night)], [R(b, -0.44, -0.24, 0.44, -0.14), c.base]], lw, ink, night);
}

// what the cars carry: one shape on top of the box (y < -0.5 b), in the colour of its land
const CARGO = {
  wood: (b, night) => { const p = new Path2D(); [-0.22, 0, 0.22].forEach((x) => { p.moveTo((x + 0.12) * b, -0.6 * b); p.arc(x * b, -0.6 * b, 0.12 * b, 0, TAU); }); return [p, night ? "#A87A4C" : "#B9844E"]; },
  brick: (b, night) => { const p = new Path2D(); p.rect(-0.36 * b, -0.72 * b, 0.72 * b, 0.24 * b); return [p, night ? "#A8502F" : "#C0623F"]; },
  sheep: (b, night) => { const p = new Path2D(); p.moveTo(-0.34 * b, -0.48 * b); p.arc(-0.14 * b, -0.52 * b, 0.2 * b, Math.PI, -0.3); p.arc(0.16 * b, -0.52 * b, 0.19 * b, Math.PI + 0.4, 0); p.closePath(); return [p, night ? "#E8E2D2" : "#FFFFFF"]; },
  wheat: (b, night) => { const p = new Path2D(); p.moveTo(-0.38 * b, -0.48 * b); p.lineTo(-0.28 * b, -0.78 * b); p.lineTo(0.28 * b, -0.78 * b); p.lineTo(0.38 * b, -0.48 * b); p.closePath(); return [p, night ? "#C89A3A" : "#E8B84A"]; },
  ore: (b, night) => { const p = new Path2D(); p.moveTo(-0.38 * b, -0.48 * b); p.lineTo(-0.24 * b, -0.68 * b); p.lineTo(-0.04 * b, -0.76 * b); p.lineTo(0.16 * b, -0.66 * b); p.lineTo(0.3 * b, -0.7 * b); p.lineTo(0.38 * b, -0.48 * b); p.closePath(); return [p, night ? "#8A97A8" : "#A9B5C2"]; },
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

/** The locomotive seen end-on (on a road up or down the screen). front: the round dark boiler front with its chimney, the cab
 *  (player's colour) behind it; else the back of the cab with its window. Two wheels. */
export function drawLocoEnd(ctx, b, c, night, lw, ink, front) {
  const wh = [wheelsP(b, [-0.24, 0.24], 0.15), WHEEL(night)];
  if (front) {
    const boiler = new Path2D(); boiler.moveTo(-0.08 * b, -0.6 * b); boiler.lineTo(-0.1 * b, -0.92 * b); boiler.lineTo(0.1 * b, -0.92 * b); boiler.lineTo(0.08 * b, -0.6 * b); boiler.arc(0, -0.36 * b, 0.26 * b, -Math.PI / 2 + 0.31, Math.PI * 1.5 - 0.31); boiler.closePath();
    flat(ctx, [wh, [R(b, -0.34, -0.84, 0.34, -0.12), c.base], [boiler, night ? "#2E3038" : IRON]], lw, ink, night);
  } else flat(ctx, [wh, [R(b, -0.08, -0.94, 0.08, -0.8), night ? "#2E3038" : IRON], [R(b, -0.34, -0.86, 0.34, -0.1), c.base], [R(b, -0.16, -0.7, 0.16, -0.46), night ? "#FFD77A" : "#F6E8C4"]], lw, ink, night);
}

/** A car seen end-on: the short box of light wood with its load. */
export function drawCarEnd(ctx, b, c, cargo, night, lw, ink) {
  ctx.save(); ctx.scale(0.72, 1); drawCar(ctx, b, c, cargo, night, lw / 0.72, ink); ctx.restore();
}
