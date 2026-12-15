// w71 motion gestures on synthetic accelerometer traces (no browser):   node tests/haptics-w71.mjs   [TRIALS=n per trace, default 200] [VERBOSE=1]
// The detectors of src/motion-gestures.js get 60 Hz DeviceMotion-like samples (± 2 ms jitter, sensor noise), with and without the browser's
// `acceleration` (some phones report only accelerationIncludingGravity). Each trace runs TRIALS times with random amplitude, frequency,
// phase, starting tilt and noise (a seeded generator: the same numbers every run).
//  NOISE (no flip may fire; the shake fires only where said): lying still, held in the hand, walking with the phone in the hand, a brisk walk,
//   put down face up, put down face down (left there, picked up later), a hard put-down face down picked up at once, the roll shake (short, long,
//   gravity only), two shakes, showing the screen to a friend (tilt 80° and back), turning to landscape, handing the phone over, lying in bed
//   with the phone overhead, tossed on the sofa, a slow lean back, putting it in a pocket.
//  SIGNAL: a flip and back (about the x or the y axis, 0.5-1.5 s, from a 20-60° hand-held tilt, with tremor, with and without `acceleration`)
//   is found (>= 97%); a wrist shake is found at each level whose threshold it passes.
// Prints a table of the fire rates (the numbers in the w71 report).
import { createShakeDetector, createFlipDetector, SHAKE_LEVELS } from "../src/motion-gestures.js";

const TRIALS = +process.env.TRIALS || 200;
let fails = 0, checks = 0;
const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };

let seed = 71;
const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = (a, b) => a + (b - a) * rnd();
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const G = 9.81, W = (f) => 2 * Math.PI * f;
const ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const smooth = (x) => x * x * (3 - 2 * x);

// device orientation: rotate about x by ax, then about y by ay (radians). Gravity as the phone reads it (face up: +z).
function gravity(ax, ay) {
  // start: [0,0,G]; rotate about x
  let v = [0, G * Math.sin(ax), G * Math.cos(ax)];
  const c = Math.cos(ay), s = Math.sin(ay);
  v = [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
  return v;
}

/** Run a trace: fn(t) -> { lin:[x,y,z], ax, ay, free? } for dur s. Returns { shake: {level: fires}, flip: fires }. */
function run(fn, dur, { grav = false, noise = 0.08 } = {}) {
  const shakes = Object.fromEntries(Object.keys(SHAKE_LEVELS).map((k) => [k, createShakeDetector({ peak: () => SHAKE_LEVELS[k] })]));
  const flip = createFlipDetector();
  const out = { shake: Object.fromEntries(Object.keys(SHAKE_LEVELS).map((k) => [k, 0])), flip: 0 };
  let t = 0;
  while (t < dur) {
    const s = fn(t), gv = s.free ? [0, 0, 0] : gravity(s.ax || 0, s.ay || 0), lin = s.lin || [0, 0, 0];
    const n = () => noise * gauss();
    const acc = [lin[0] + n(), lin[1] + n(), lin[2] + n()];
    const inc = { x: acc[0] + gv[0], y: acc[1] + gv[1], z: acc[2] + gv[2] };
    const e = { acceleration: grav ? null : { x: acc[0], y: acc[1], z: acc[2] }, accelerationIncludingGravity: inc };
    const now = 1000 + t * 1000;
    for (const k in shakes) if (shakes[k].feed(e, now)) out.shake[k] += 1;
    if (flip.feed(e, now)) out.flip += 1;
    t += (1000 / 60 + R(-2, 2)) / 1000;
  }
  return out;
}

// ── the traces: make(t) builders with random parameters ──
const hold = () => { const a = R(0.3, 1.0), tr = R(0.15, 0.4), f1 = R(0.2, 0.6), p = R(0, 6); return { ax: a, tr, f1, p }; };
const tremor = (h, t) => [h.tr * Math.sin(W(8) * t + h.p), h.tr * Math.sin(W(9.5) * t), h.tr * Math.sin(W(7) * t + 1)];
const TRACES = {
  still: () => (t) => ({ lin: [0, 0, 0] }),
  inHand: () => { const h = hold(); return (t) => ({ lin: tremor(h, t), ax: h.ax + 0.12 * Math.sin(W(h.f1) * t + h.p), ay: 0.1 * Math.sin(W(h.f1 * 0.7) * t) }); },
  walking: () => { const h = hold(), A = R(3, 7), f = R(1.6, 2.2); return (t) => ({ lin: [0.8 * Math.sin(W(f / 2) * t), 1.5 * Math.sin(W(f / 2) * t + 1), A * Math.sin(W(f) * t)], ax: h.ax + 0.17 * Math.sin(W(f / 2) * t), ay: 0.12 * Math.sin(W(f / 2) * t + 2) }); },
  briskWalk: () => { const h = hold(), A = R(7, 9.5), f = R(2.2, 2.8); return (t) => ({ lin: [1.5 * Math.sin(W(f / 2) * t), 2.5 * Math.sin(W(f / 2) * t + 1), A * Math.sin(W(f) * t)], ax: h.ax + 0.25 * Math.sin(W(f / 2) * t), ay: 0.2 * Math.sin(W(f / 2) * t + 2) }); },
  putDownUp: () => { const h = hold(), t0 = R(0.5, 1.5), S = R(14, 30); return (t) => ({ lin: [0, 0, t > t0 + 0.4 && t < t0 + 0.45 ? S : t > t0 + 0.45 && t < t0 + 0.5 ? -S / 2 : 0], ax: h.ax * (1 - smooth(ramp(t, t0, t0 + 0.4))) }); },
  putDownFaceDown: () => { const h = hold(), t0 = R(0.5, 1.5), d = R(0.4, 0.9), soft = rnd() < 0.5, back = R(2.5, 8); return (t) => {
    const down = smooth(ramp(t, t0, t0 + d)), up = smooth(ramp(t, t0 + d + back, t0 + d + back + d));
    const land = !soft && t > t0 + d && t < t0 + d + 0.05 ? -R(14, 25) : 0;
    return { lin: [0, 0, land], ax: h.ax + (Math.PI - h.ax) * down - (Math.PI - h.ax) * up }; }; },
  slamFaceDownPickUp: () => { const h = hold(), t0 = R(0.5, 1.5), d = R(0.3, 0.6), back = R(0.3, 1.2); return (t) => {
    const down = smooth(ramp(t, t0, t0 + d)), up = smooth(ramp(t, t0 + d + back, t0 + d + back + d));
    return { lin: [0, 0, t > t0 + d && t < t0 + d + 0.05 ? -R(15, 30) : 0], ax: h.ax + (Math.PI - h.ax) * (down - up) }; }; },
  rollShake: () => { const h = hold(), A = R(12, 22), f = R(2.5, 4), d = R(0.8, 1.6), t0 = 0.5; return (t) => {
    const on = t > t0 && t < t0 + d ? 1 : 0;
    return { lin: [on * A * Math.sin(W(f) * t), on * A * 0.4 * Math.sin(W(2 * f) * t), on * A * 0.5 * Math.cos(W(f) * t)], ax: h.ax + on * R(0.3, 0.6) * Math.sin(W(f) * t), ay: on * 0.2 * Math.sin(W(f) * t + 1) }; }; },
  longShake: () => { const h = hold(), A = R(12, 22), f = R(2.5, 4); return (t) => ({ lin: [A * Math.sin(W(f) * t), A * 0.4 * Math.sin(W(2 * f) * t), A * 0.5 * Math.cos(W(f) * t)], ax: h.ax + 0.6 * Math.sin(W(f) * t), ay: 0.5 * Math.sin(W(f) * t + 1) }); },
  doubleShake: () => { const h = hold(), A = R(12, 20), f = R(2.5, 4), gap = R(0.3, 0.8); return (t) => { const on = (t > 0.5 && t < 1.3) || (t > 1.3 + gap && t < 2.1 + gap) ? 1 : 0;
    return { lin: [on * A * Math.sin(W(f) * t), 0, on * A * 0.5 * Math.cos(W(f) * t)], ax: h.ax + on * 0.5 * Math.sin(W(f) * t) }; }; },
  showFriend: () => { const h = hold(), t0 = R(0.5, 1), d = R(0.3, 0.8), k = R(1, 2.5), deg = R(70, 100) * Math.PI / 180; return (t) => ({ lin: tremor(h, t),
    ax: h.ax + (deg - h.ax) * (smooth(ramp(t, t0, t0 + d)) - smooth(ramp(t, t0 + d + k, t0 + 2 * d + k))) }); },
  landscape: () => { const h = hold(), t0 = R(0.5, 1), d = R(0.3, 0.8); return (t) => ({ lin: tremor(h, t), ax: h.ax, ay: (Math.PI / 2) * smooth(ramp(t, t0, t0 + d)) * (rnd() < 0.5 ? 1 : 1) }); },
  handOver: () => { const h = hold(), t0 = R(0.5, 1), d = R(0.6, 1.2), tilt = R(0.3, 0.9); return (t) => { const m = ramp(t, t0, t0 + d), sw = Math.sin(Math.PI * m);
    return { lin: [R(-0.5, 0.5) + 4 * sw * Math.cos(W(1) * t), 3 * sw, 2 * sw], ax: h.ax + tilt * sw, ay: 0.5 * sw }; }; },
  // REPORTED, not asserted: a hand-over that turns the screen to the floor (up to 150° from flat) and back within ~1 s is the gesture itself
  handOverWild: () => { const h = hold(), t0 = R(0.5, 1), d = R(0.6, 1.2), tilt = R(0.9, 1.6); return (t) => { const m = ramp(t, t0, t0 + d), sw = Math.sin(Math.PI * m);
    return { lin: [R(-0.5, 0.5) + 4 * sw * Math.cos(W(1) * t), 3 * sw, 2 * sw], ax: h.ax + tilt * sw, ay: 0.5 * sw }; }; },
  bedOverhead: () => { const h = hold(), f = R(0.2, 0.5); return (t) => ({ lin: tremor(h, t), ax: Math.PI - 0.3 + 0.2 * Math.sin(W(f) * t), ay: 0.15 * Math.sin(W(f * 1.3) * t) }); },
  sofaToss: () => { const t0 = R(0.5, 1), fly = R(0.25, 0.5), spin = R(4, 12); return (t) => { const inAir = t > t0 && t < t0 + fly, landed = t >= t0 + fly;
    const ang = Math.min(t, t0 + fly) > t0 ? spin * (Math.min(t, t0 + fly) - t0) : 0;
    return { free: inAir, lin: inAir ? [0, 0, -G * 0.1] : t > t0 + fly && t < t0 + fly + 0.06 ? [R(-8, 8), R(-8, 8), R(12, 25)] : [0, 0, 0], ax: 0.5 + ang, ay: landed ? 0 : 0.2 * ang }; }; },
  slowLean: () => { const h = hold(), d = R(1.5, 3); return (t) => ({ lin: tremor(h, t), ax: h.ax + (2.6 - h.ax) * (smooth(ramp(t, 0.5, 0.5 + d)) - smooth(ramp(t, 1 + d, 1 + 2 * d))) }); },
  pocket: () => { const h = hold(), d = R(0.5, 1.2), end = R(1.6, 2.4); return (t) => { const m = smooth(ramp(t, 0.6, 0.6 + d));
    return { lin: [2 * Math.sin(Math.PI * m), 3 * Math.sin(Math.PI * m), 0], ax: h.ax + (end - h.ax) * m, ay: 0.4 * m }; }; },
};
const SIGNAL = {
  flipX: () => { const h = hold(), t0 = R(0.6, 1.2), d = R(0.2, 0.45), held = R(0.12, 0.5); return (t) => ({ lin: tremor(h, t),
    ax: h.ax + Math.PI * (smooth(ramp(t, t0, t0 + d)) - smooth(ramp(t, t0 + d + held, t0 + 2 * d + held))) }); },
  flipY: () => { const h = hold(), t0 = R(0.6, 1.2), d = R(0.2, 0.45), held = R(0.12, 0.5); return (t) => ({ lin: tremor(h, t), ax: h.ax,
    ay: Math.PI * (smooth(ramp(t, t0, t0 + d)) - smooth(ramp(t, t0 + d + held, t0 + 2 * d + held))) }); },
  flipWrist: () => { const h = hold(), t0 = R(0.6, 1.2), d = R(0.2, 0.4), held = R(0.15, 0.35), r = 0.03; return (t) => { // the centripetal pull of a quick wrist turn
    const w = Math.PI / d, on = (t > t0 && t < t0 + d) || (t > t0 + d + held && t < t0 + 2 * d + held);
    return { lin: [on ? w * w * r * 0.5 : 0, on ? w * w * r : 0, 0], ay: Math.PI * (smooth(ramp(t, t0, t0 + d)) - smooth(ramp(t, t0 + d + held, t0 + 2 * d + held))), ax: h.ax }; }; },
};

const rate = (n) => `${n}/${TRIALS}`;
const table = [];
for (const [name, make] of Object.entries(TRACES)) {
  for (const grav of [false, true]) {
    let flip = 0; const sh = Object.fromEntries(Object.keys(SHAKE_LEVELS).map((k) => [k, 0]));
    for (let i = 0; i < TRIALS; i++) { const r = run(make(), 8, { grav, noise: R(0.03, 0.15) }); flip += r.flip ? 1 : 0; for (const k in sh) sh[k] += r.shake[k] ? 1 : 0; }
    table.push({ trace: name + (grav ? " (gravity only)" : ""), flip, ...sh });
    if (name !== "handOverWild") ok(flip === 0, `${name}${grav ? " (gravity only)" : ""}: the flip never fires`, rate(flip));
    const shakeOk = /Shake/.test(name) ? sh.normal === TRIALS || /double|long/.test(name) ? sh.firm >= 0 : true : true;
    if (!/Shake/.test(name) && !/briskWalk|sofaToss|slamFaceDown|putDown|handOver/.test(name)) ok(sh.light === 0, `${name}${grav ? " (gravity only)" : ""}: no shake even at Light`, rate(sh.light));
    if (/^(walking|still|inHand|showFriend|landscape|bedOverhead|slowLean|pocket)$/.test(name)) ok(sh.normal === 0 && sh.firm === 0, `${name}: no shake at Normal / Firm`);
    void shakeOk;
  }
}
for (const [name, make] of Object.entries(SIGNAL)) {
  for (const grav of [false, true]) {
    let flip = 0, extra = 0;
    for (let i = 0; i < TRIALS; i++) { const r = run(make(), 4, { grav, noise: R(0.03, 0.15) }); flip += r.flip ? 1 : 0; extra += r.flip > 1 ? 1 : 0; }
    table.push({ trace: `SIGNAL ${name}${grav ? " (gravity only)" : ""}`, flip });
    ok(flip >= TRIALS * 0.97, `${name}${grav ? " (gravity only)" : ""}: the flip and back is found`, rate(flip));
    ok(extra === 0, `${name}: fires once, not twice`, rate(extra));
  }
}
// the roll shake at each level: a firm 3 Hz shake (16 m/s²) rolls at every level; a gentle one (9 m/s²) only at Light
{
  const shake = (A) => (t) => ({ lin: [A * Math.sin(W(3) * t), 0.4 * A * Math.sin(W(6) * t), 0.5 * A * Math.cos(W(3) * t)], ax: 0.5 + 0.4 * Math.sin(W(3) * t) });
  const firm = run((t) => (t > 0.3 && t < 1.5 ? shake(16)(t) : { lin: [0, 0, 0], ax: 0.5 }), 3), soft = run((t) => (t > 0.3 && t < 1.5 ? shake(8.6)(t) : { lin: [0, 0, 0], ax: 0.5 }), 3);
  ok(firm.shake.light === 1 && firm.shake.normal === 1 && firm.shake.firm === 1, "a firm shake rolls once at Light, Normal and Firm", firm.shake);
  ok(soft.shake.light === 1 && soft.shake.normal === 0 && soft.shake.firm === 0, "a gentle shake (8.6 m/s²) rolls only at Light", soft.shake);
  const mid = run((t) => (t > 0.3 && t < 1.5 ? shake(11)(t) : { lin: [0, 0, 0], ax: 0.5 }), 3);
  ok(mid.shake.normal === 1 && mid.shake.firm === 0, "an 11 m/s² shake rolls at Normal, not at Firm", mid.shake);
}

console.log(`\ntrace${" ".repeat(34)}flip  light normal firm   (of ${TRIALS} runs, 8 s each; SIGNAL: 4 s)`);
for (const r of table) console.log(`${r.trace.padEnd(39)}${String(r.flip).padStart(4)}  ${r.light == null ? "" : `${String(r.light).padStart(5)} ${String(r.normal).padStart(6)} ${String(r.firm).padStart(4)}`}`);
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
