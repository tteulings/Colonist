// w71 Motion gestures, pure (no DOM): the detectors behind "Shake to roll" and "End turn with a gesture". Node tests feed them synthetic
// accelerometer traces (tests/haptics-w71.mjs); src/shake-roll.js feeds them the page's devicemotion events.
// A sample is a DeviceMotionEvent-like object: { acceleration: {x,y,z} | null, accelerationIncludingGravity: {x,y,z} } in m/s², device axes
// (z out of the screen: a phone lying face up reads incl. gravity z = +9.81).
//
// SHAKE (w53 rule, now with a level): linear acceleration (the browser's `acceleration`, or incl. gravity minus a slow low-pass gravity
// estimate) at or above PEAK starts a "lobe"; the next lobe starts when a strong sample points the other way (turned more than ~120° from
// the strongest sample of the current lobe). LOBES lobes within WINDOW ms are a shake, then COOLDOWN ms nothing counts.
// Levels: Light 8 / Normal 10 (v2.0.53's only value) / Firm 13 m/s². Walking with the phone in the hand peaks at 2-7 m/s².
//
// FLIP (End turn with a gesture): turn the phone over (screen to the floor, or gravity more than ~120° from where it was held still) and
// back again, within FLIP_MAX ms. What it asks for, and what each part rules out:
//  - a still start: the gravity direction held within 20° for STILL_MS (a shake, a bump, a tumble in the hand never start one)
//  - the turn over is quick: from the last still moment to "flipped" within TURN_MS (a slow lean back on the sofa is not a flip)
//  - flipped is held for HOLD_MS with |incl. gravity| near 1 g, so a shake's wild swings, a throw or a drop never count as "flipped"
//  - and the phone comes back to within ~37° of the start within FLIP_MAX ms. Putting the phone face down on the table stays flipped:
//    after FLIP_MAX it is simply the new rest position (and picking it up later is not a flip "back").
//  - any jolt (linear |a| >= JOLT, or without the browser's `acceleration` |incl. gravity| more than JOLT_G from 1 g) cancels and mutes the detector for QUIET_MS: the roll shake, a knock, a step while running.
//    A deliberate wrist flip turns at most ~10 rad/s at ~5 cm from the wrist: well under 4 m/s² of linear acceleration.
export const SHAKE_LEVELS = { light: 8, normal: 10, firm: 13 };
export const SHAKE = { PEAK: 10, TURN: -0.5, LOBES: 3, WINDOW: 750, COOLDOWN: 1500, LP: 0.08 };
export const FLIP = { LP: 0.25, STILL_MS: 250, STILL_DOT: 0.985, TURN_MS: 600, FLIP_DOT: -0.5, UP_Z: 0.3, DOWN_Z: -0.45, BACK_DOT: 0.8, HOLD_MS: 100, FLIP_MAX: 1800, G_MIN: 6.5, G_MAX: 13.5, JOLT: 12, JOLT_G: 8.5, QUIET_MS: 900, COOLDOWN: 2000 };

const vec = (o) => (o && o.x != null && o.y != null && o.z != null ? [+o.x, +o.y, +o.z] : null);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/** Linear acceleration of a sample: the browser's own, or incl. gravity minus a slow low-pass (kept in `st.g`). */
function linear(e, st, k) {
  const a = vec(e.acceleration);
  const inc = vec(e.accelerationIncludingGravity);
  if (inc) {
    if (!st.g) st.g = inc.slice();
    for (let i = 0; i < 3; i++) st.g[i] += k * (inc[i] - st.g[i]);
  }
  if (a) { st.src = "linear"; return a; }
  if (!inc) return null;
  st.src = "gravity";
  return [inc[0] - st.g[0], inc[1] - st.g[1], inc[2] - st.g[2]];
}

/** The shake detector: feed(sample, now) -> true when the sample completes a shake. `peak()` reads the current threshold (the level). */
export function createShakeDetector({ peak = () => SHAKE.PEAK } = {}) {
  const st = { g: null, lobes: [], ref: null, refM: 0, until: 0, m: 0, mMax: 0, src: "", n: 0 };
  const reset = () => { st.lobes.length = 0; st.ref = null; st.refM = 0; };
  return {
    st,
    reset,
    feed(e, now) {
      const v = linear(e, st, SHAKE.LP);
      if (!v) return false;
      st.n++;
      const m = len(v);
      st.m = m; if (m > st.mMax) st.mMax = m;
      if (now < st.until) { reset(); return false; }
      while (st.lobes.length && now - st.lobes[0] > SHAKE.WINDOW) st.lobes.shift();
      if (!st.lobes.length) st.ref = null;
      if (m < peak()) return false;
      const u = [v[0] / m, v[1] / m, v[2] / m];
      if (!st.ref || dot(u, st.ref) < SHAKE.TURN) { st.lobes.push(now); st.ref = u; st.refM = m; } // a new swing, the other way
      else if (m > st.refM) { st.ref = u; st.refM = m; } // the same swing: keep its strongest direction
      if (st.lobes.length < SHAKE.LOBES) return false;
      reset(); st.until = now + SHAKE.COOLDOWN;
      return true;
    },
  };
}

/** "Flipped" against the still start: gravity turned more than ~120°, or a phone held screen up (z > 0.3) now has its screen facing down
 *  (z < -0.45: turning it over about its long axis from a 50° hand-held tilt turns gravity by only ~100°, yet the screen faces the floor). */
const overturned = (u, home) => dot(u, home) < FLIP.FLIP_DOT || (home[2] > FLIP.UP_Z && u[2] < FLIP.DOWN_Z);

/** The flip-and-back detector: feed(sample, now) -> true when the phone was turned over and back (see FLIP above). */
export function createFlipDetector() {
  const F = FLIP;
  const st = { g: null, lp: null, hist: [], home: null, homeT: 0, state: "idle", flipAt: 0, holdT: null, held: false, quiet: 0, until: 0, phase: "" };
  const reset = () => { st.state = "idle"; st.home = null; st.hist.length = 0; st.holdT = null; st.held = false; };
  return {
    st,
    reset,
    feed(e, now) {
      const inc = vec(e.accelerationIncludingGravity);
      if (!inc) return false;
      const a = vec(e.acceleration);
      // a jolt: the browser's linear |a|; without it, how far |incl. gravity| strays from 1 g (turning the phone does not change that,
      // while a low-pass gravity estimate lags a quick turn by up to 2 g and would call the flip itself a jolt)
      const jolt = a ? len(a) >= F.JOLT : Math.abs(len(inc) - 9.81) >= F.JOLT_G;
      if (jolt) { st.quiet = now + F.QUIET_MS; reset(); return false; }
      if (!st.lp) st.lp = inc.slice();
      for (let i = 0; i < 3; i++) st.lp[i] += F.LP * (inc[i] - st.lp[i]);
      const gm = len(st.lp), rawM = len(inc);
      if (gm < 1) return false;
      const u = [st.lp[0] / gm, st.lp[1] / gm, st.lp[2] / gm];
      const nearG = rawM >= F.G_MIN && rawM <= F.G_MAX && gm >= F.G_MIN;
      if (now < st.quiet || now < st.until) { reset(); return false; }
      if (st.state === "idle") {
        st.hist.push({ t: now, u });
        while (st.hist.length && now - st.hist[0].t > F.STILL_MS) st.hist.shift();
        const span = st.hist.length > 1 ? now - st.hist[0].t : 0;
        if (nearG && span >= F.STILL_MS * 0.8 && st.hist.every((h) => dot(h.u, u) > F.STILL_DOT)) { st.home = u; st.homeT = now; }
        if (st.home && now - st.homeT <= F.TURN_MS && overturned(u, st.home)) { st.state = "flipped"; st.flipAt = now; st.holdT = null; st.held = false; }
        return false;
      }
      // flipped
      if (now - st.flipAt > F.FLIP_MAX) { reset(); return false; } // it stayed over: a phone put face down, the new rest position
      const d = dot(u, st.home);
      if (overturned(u, st.home)) {
        if (gm >= F.G_MIN && gm <= F.G_MAX) { if (st.holdT == null) st.holdT = now; if (now - st.holdT >= F.HOLD_MS) st.held = true; } else st.holdT = null;
        return false;
      }
      if (d > F.BACK_DOT) {
        const hit = st.held;
        reset();
        if (hit) { st.until = now + F.COOLDOWN; return true; }
      }
      return false;
    },
  };
}
