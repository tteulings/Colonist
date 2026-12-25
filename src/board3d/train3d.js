// w94 the train on the 3D boards (instead of the covered wagon): a small steam locomotive and two short cars, each its own instanced
// geometry (the player's colour comes in as the instance tint, kind SEAT), wheels built in. Small parts for any 3D board:
//   trainGeos()                       { loco, car: { wood, brick, sheep, wheat, ore, "" } }  (front at +x, wheels on y = 0)
//   trainPlaces(along, d, face, L, k) where the three pieces stand: [{ x, z, yaw, kind }]; along(d) -> [x, z] on the way, face: +1 or -1
//                                     (the way the locomotive looks; the cars are behind it, also when the train reverses)
import { Batch, M, col, box, cyl, ico, SEAT, LAMP } from "./geo.js";

export const TRAIN_GAP = [0.15, 0.128]; // centre distances: locomotive to the first car, car to car
const IRON = "#3A3A44", FRAME = "#2E241C", WHEEL = "#34343C";

function wheels(b, xs, r) { xs.forEach((x) => [-1, 1].forEach((s) => { b.add(cyl(r, r, 0.008, 10), M(x, r, s * 0.036, [Math.PI / 2, 0, 0]), WHEEL); b.add(cyl(r * 0.4, r * 0.4, 0.009, 8), M(x, r, s * 0.037, [Math.PI / 2, 0, 0]), "#B8B0A0"); })); }

function locoGeo() {
  const b = new Batch();
  b.add(box(0.17, 0.016, 0.07), M(0.005, 0.034, 0), FRAME); // the frame
  b.add(cyl(0.032, 0.032, 0.1, 12), M(0.035, 0.074, 0, [0, 0, Math.PI / 2]), IRON); // the boiler
  [0.012, 0.055].forEach((x) => b.add(cyl(0.0335, 0.0335, 0.008, 12), M(x, 0.074, 0, [0, 0, Math.PI / 2]), "#FFFFFF", SEAT)); // two bands in the player's colour
  b.add(cyl(0.026, 0.026, 0.006, 12), M(0.088, 0.074, 0, [0, 0, Math.PI / 2]), "#4A4A52"); // smokebox door
  b.add(cyl(0.011, 0.009, 0.034, 8), M(0.07, 0.118, 0), IRON); b.add(cyl(0.017, 0.012, 0.01, 8), M(0.07, 0.137, 0), IRON); // chimney with a wide top
  b.add(ico(0.012, 1), M(0.03, 0.106, 0, 0, [1, 0.7, 1]), "#E7C15A"); // brass dome
  b.add(box(0.05, 0.07, 0.068), M(-0.045, 0.077, 0), "#FFFFFF", SEAT); // the cab in the player's colour
  b.add(box(0.062, 0.008, 0.078), M(-0.045, 0.116, 0), IRON); // its roof
  [-1, 1].forEach((s) => b.add(box(0.026, 0.02, 0.002), M(-0.045, 0.09, s * 0.0345), "#F6E8C4", LAMP)); // the cab windows (warm at night)
  b.add(box(0.006, 0.018, 0.074), M(0.093, 0.04, 0), "#C8402E"); // buffer beam
  b.add(ico(0.006), M(0.096, 0.058, 0), "#FFE7A0", LAMP); // the head lamp
  wheels(b, [-0.05, 0.0, 0.05], 0.02);
  return b.build();
}

const LOAD = {
  wood: (b) => { [[-0.03, 0.074, -0.014], [-0.03, 0.074, 0.014], [-0.03, 0.098, 0]].forEach(([x, y, z]) => b.add(cyl(0.0125, 0.0125, 0.1, 7), M(0.03 + x, y, z, [0, 0, Math.PI / 2]), "#C99A68")); },
  brick: (b) => { [[-0.022, 0.072], [0.022, 0.072], [0, 0.09]].forEach(([x, y]) => b.add(box(0.04, 0.017, 0.05), M(x, y, 0), "#C0623F")); },
  sheep: (b) => { [[-0.022, 0.08, -0.006], [0.024, 0.08, 0.008]].forEach(([x, y, z]) => { b.add(ico(0.02, 1), M(x, y, z, 0, [1.25, 0.85, 0.9]), "#FFFFFF"); b.add(ico(0.008), M(x + 0.024, y + 0.006, z), "#3A2A20"); }); },
  wheat: (b) => { [-0.03, 0, 0.03].forEach((x) => b.add(cyl(0.008, 0.014, 0.05, 6), M(x, 0.088, 0), "#E8B84A")); },
  ore: (b) => { [[-0.022, 0.074, 0.012, 0.02], [0.018, 0.076, -0.01, 0.022], [0, 0.09, 0.004, 0.016]].forEach(([x, y, z, r]) => b.add(ico(r), M(x, y, z, 0.7), "#A9B5C2")); },
};
function carGeo(load) {
  const b = new Batch();
  b.add(box(0.11, 0.012, 0.064), M(0, 0.032, 0), FRAME);
  // a low open box in light wood with a band in the player's colour, light top edge
  b.add(box(0.104, 0.03, 0.06), M(0, 0.053, 0), "#EBD7AE"); b.add(box(0.106, 0.009, 0.062), M(0, 0.047, 0), "#FFFFFF", SEAT); b.add(box(0.108, 0.004, 0.064), M(0, 0.069, 0), "#F2EAD6"); // light wood, a band in the player's colour
  LOAD[load]?.(b);
  wheels(b, [-0.032, 0.032], 0.018);
  return b.build();
}

export function trainGeos() { const car = { "": carGeo("") }; Object.keys(LOAD).forEach((k) => { car[k] = carGeo(k); }); return { loco: locoGeo(), car }; }

export function trainPlaces(along, d, face, L, k = 1) {
  const dir = (q) => { const a = along(Math.max(0, Math.min(L, q - 0.03))), c = along(Math.max(0, Math.min(L, q + 0.03))); return Math.atan2((c[1] - a[1]) * face, (c[0] - a[0]) * face); };
  const ext = (q) => { if (q >= 0 && q <= L) return along(q); const e = q < 0 ? 0 : L, p = along(e), n = along(q < 0 ? Math.min(L, 0.03) : Math.max(0, L - 0.03)), l = Math.hypot(p[0] - n[0], p[1] - n[1]) || 1, k = Math.abs(q - e) / l; return [p[0] + (p[0] - n[0]) * k, p[1] + (p[1] - n[1]) * k]; };
  const d1 = d - face * TRAIN_GAP[0] * k, d2 = d1 - face * TRAIN_GAP[1] * k;
  return [[d, "loco"], [d1, "car"], [d2, "car"]].map(([q, kind]) => { const p = ext(q); return { x: p[0], z: p[1], yaw: -dir(Math.max(0, Math.min(L, q))), kind }; });
}
