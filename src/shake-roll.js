// v2.0.34 Shake to roll: a real shake of the phone does what a tap on Roll dice does, and only when that tap would roll.
// Detection (w53): linear acceleration (the browser's `acceleration`, or `accelerationIncludingGravity` minus a low-pass gravity
// estimate) at or above PEAK m/s² starts a "lobe"; the next lobe starts when a strong sample points the other way (its direction
// turned more than ~120° from the strongest sample of the current lobe: dot of the unit vectors < TURN). LOBES lobes within WINDOW
// ms are a shake. After a roll (or a shake that could not roll) COOLDOWN ms pass before the next one counts.
// v2.0.34 counted magnitude peaks that re-armed only when |a| fell below 6 m/s²: a real hand shake is never on one axis (the wrist
// turns, the motion is an ellipse), so |a| stays high between the swings and at most one peak ever counted - shake never rolled on
// a phone. Walking (~2-7 m/s²), running with the phone in a pocket (one-sided spikes), putting the phone down (one spike and a weak
// bounce) and two bumps the same way do not make three opposite lobes.
// Debug: localStorage colonist_shake_debug = "1" shows a small overlay (live |a|, lobes, the gate's reason) to check on a phone.
// Setting: localStorage colonist_shake "on" / "off". Default on where motion needs no permission (Android Chrome), off on iOS 13+
// (DeviceMotionEvent.requestPermission), which is asked only from the Settings switch tap, never on load.
// The gate reuses the dock's own rule: the Roll dice button must be shown and enabled (game.js render) - plus nothing over the game.
export const SHAKE = { PEAK: 10, TURN: -0.5, LOBES: 3, WINDOW: 750, COOLDOWN: 1500, LP: 0.08 };
const KEY = "colonist_shake", HINT_KEY = "colonist_shake_hint", HINT_MAX = 3;

const DME = () => (typeof window !== "undefined" && typeof window.DeviceMotionEvent !== "undefined" ? window.DeviceMotionEvent : null);
// iOS 13+ only: Chrome (158+) also has DeviceMotionEvent.requestPermission, but Android delivers the events without asking
const isIOS = () => { try { const n = navigator; return /iPad|iPhone|iPod/.test(n.userAgent) || (n.platform === "MacIntel" && (n.maxTouchPoints || 0) > 1); } catch (_) { return false; } };
const needsPermission = () => typeof DME()?.requestPermission === "function" && isIOS();
const read = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* storage blocked */ } };

/** A motion sensor is plausible: the API exists on a touch device (desktop Chrome has the API but no sensor). */
export function shakeSupported() {
  if (!DME()) return false;
  if (needsPermission()) return true; // iOS 13+
  try { return matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints || 0) > 0; } catch (_) { return false; }
}
export function shakeOn() {
  if (!shakeSupported()) return false;
  const v = read(KEY);
  return v === "on" ? true : v === "off" ? false : !needsPermission();
}

let game = null, listening = false, granted = !needsPermission(), sensorSeen = false;
const st = { gx: null, gy: null, gz: null, lobes: [], ref: null, refM: 0, until: 0, m: 0, mMax: 0, src: "", n: 0 };
const resetLobes = () => { st.lobes.length = 0; st.ref = null; st.refM = 0; };

/** Settings switch. On iOS the tap is the user gesture that may ask for permission; resolves to the state that holds. */
export async function setShakeOn(v) {
  if (v && needsPermission() && !granted) {
    let r = "denied";
    try { r = await DME().requestPermission(); } catch (_) { /* not from a gesture, or refused */ }
    granted = r === "granted";
    if (!granted) { write(KEY, "off"); sync(); return false; }
  }
  write(KEY, v ? "on" : "off");
  sync();
  return v;
}

/** The dock's Roll dice is shown and enabled (game.js render: human turn, pre-roll, no robber, not while the dice turn), and the game is in front. */
export function canShakeRoll(g = game) { return !shakeBlock(g); }

/** w53: an overlay really covers the game: shown, not faded out, not inert / aria-hidden, and on screen (a sheet parked off screen
 *  with a transform, or kept at opacity 0 for its exit animation, does not block). */
function covers(el) {
  if (el.hidden || el.closest("[hidden], [inert], [aria-hidden=\"true\"]") || !el.getClientRects().length) return false;
  const r = el.getBoundingClientRect(), W = innerWidth || document.documentElement.clientWidth, H = innerHeight || document.documentElement.clientHeight;
  if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) return false;
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity < 0.05) return false;
  }
  return true;
}
/** Why a shake would not roll now ("" = it would): the same rule as the dock's Roll dice, plus nothing over the game. */
export function shakeBlock(g = game) {
  if (!g || typeof document === "undefined") return "no game";
  if (document.visibilityState !== "visible") return "page hidden";
  const b = g.rollDiceBtn;
  if (!b) return "no Roll button";
  if (b.disabled || b.style.display === "none" || !b.getClientRects().length) return "Roll dice not shown";
  if (g.winner) return "game over";
  if (g.uiPaused) return "paused";
  if (g.onboardingHold) return "onboarding";
  if (g._replay) return "replay";
  if (g.isRush?.()) return "rush";
  const d = document.documentElement.dataset;
  if (d.lab || d.labwatch) return "lab";
  if (document.body.classList.contains("home-open")) return "home open";
  for (const el of document.querySelectorAll('[aria-modal="true"], dialog[open], .game-over-overlay')) {
    if (covers(el)) return `covered: ${(el.className && typeof el.className === "string" ? el.className.split(" ")[0] : el.tagName.toLowerCase())}`; // a dialog, sheet or end screen is open
  }
  return "";
}

/** One motion sample -> true when it completes a shake. Exported for tests. */
export function feedMotion(e, now = performance.now()) {
  let x, y, z;
  const a = e.acceleration;
  if (a && a.x != null && a.y != null && a.z != null) { x = a.x; y = a.y; z = a.z; st.src = "linear"; } else {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null || g.y == null || g.z == null) return false;
    // gravity = a slow low-pass (cut-off ~0.8 Hz at 60 Hz) so a 2-5 Hz shake passes almost whole (v2.0.34's 0.15 ate ~10% at 3 Hz)
    const k = SHAKE.LP;
    if (st.gx == null) { st.gx = g.x; st.gy = g.y; st.gz = g.z; }
    st.gx += k * (g.x - st.gx); st.gy += k * (g.y - st.gy); st.gz += k * (g.z - st.gz);
    x = g.x - st.gx; y = g.y - st.gy; z = g.z - st.gz; st.src = "gravity";
  }
  sensorSeen = true; st.n++;
  const m = Math.hypot(x, y, z);
  st.m = m; if (m > st.mMax) st.mMax = m;
  if (now < st.until) { resetLobes(); return false; }
  while (st.lobes.length && now - st.lobes[0] > SHAKE.WINDOW) st.lobes.shift();
  if (!st.lobes.length) st.ref = null;
  if (m < SHAKE.PEAK) return false;
  const u = [x / m, y / m, z / m];
  if (!st.ref || u[0] * st.ref[0] + u[1] * st.ref[1] + u[2] * st.ref[2] < SHAKE.TURN) { st.lobes.push(now); st.ref = u; st.refM = m; } // a new swing, the other way
  else if (m > st.refM) { st.ref = u; st.refM = m; } // the same swing: keep its strongest direction
  if (st.lobes.length < SHAKE.LOBES) return false;
  resetLobes(); st.until = now + SHAKE.COOLDOWN;
  return true;
}

function onMotion(e) {
  if (document.visibilityState !== "visible") { resetLobes(); return; }
  const hit = feedMotion(e, e.timeStamp || performance.now());
  if (dbgEl) { if (hit) dbg.last = `shake -> ${shakeBlock() || "roll"}`; drawDebug(); }
  if (!hit) return;
  if (!canShakeRoll()) return;
  const g = game;
  g.rollDiceBtn.click(); // the very same path as a tap on Roll dice
  if (g._humanRolling === g.gameGen) { try { navigator.vibrate?.(30); } catch (_) { /* no haptics */ } }
  hideHint();
}

function sync() {
  const want = !!game && shakeOn() && granted;
  if (want && !listening) { window.addEventListener("devicemotion", onMotion); listening = true; }
  else if (!want && listening) { window.removeEventListener("devicemotion", onMotion); listening = false; resetLobes(); }
  if (!want) hideHint();
  if (dbgEl) drawDebug(true);
}

// w53 hidden diagnostic: localStorage colonist_shake_debug = "1" -> a tiny overlay at the top left: events seen, the source
// (linear / gravity), live and max |a|, lobes, the gate's reason, the last detected shake
let dbgEl = null, dbgT = 0;
const dbg = { last: "" };
function drawDebug(force = false) {
  const t = performance.now();
  if (!force && t - dbgT < 120) return;
  dbgT = t;
  const why = game ? shakeBlock() : "no game";
  dbgEl.textContent = `shake ${shakeOn() ? "on" : "off"}${listening ? "" : " (not listening)"} | ${st.n ? `${st.n} ev, ${st.src}` : "no motion events yet"}\n`
    + `|a| ${st.m.toFixed(1)} max ${st.mMax.toFixed(1)} (>= ${SHAKE.PEAK}) | lobes ${st.lobes.length}/${SHAKE.LOBES}\n`
    + `gate: ${why || "open"}${dbg.last ? ` | last: ${dbg.last}` : ""}`;
  if (t - (dbg.decay || 0) > 3000) { st.mMax = st.m; dbg.decay = t; }
}
function installDebug(fixed = "") {
  if (read("colonist_shake_debug") !== "1" || dbgEl) return;
  dbgEl = document.createElement("pre");
  dbgEl.className = "shake-debug"; dbgEl.setAttribute("aria-hidden", "true");
  dbgEl.style.cssText = "position:fixed;left:4px;top:calc(env(safe-area-inset-top, 0px) + 4px);z-index:99999;pointer-events:none;margin:0;padding:3px 6px;border-radius:6px;"
    + "font:10px/1.35 ui-monospace,monospace;white-space:pre;background:rgba(0,0,0,.72);color:#9f9;max-width:calc(100vw - 8px);overflow:hidden";
  document.body.appendChild(dbgEl);
  if (fixed) { dbgEl.textContent = fixed; return; }
  drawDebug(true);
  setInterval(() => drawDebug(true), 500); // the gate changes without motion too
}

// "or shake your phone" above Roll dice, the first HINT_MAX turns a shake could roll (once a sensor has reported)
let hintEl = null, hintTurn = null, hintTimer = 0;
function hideHint() { clearTimeout(hintTimer); hintEl?.remove(); hintEl = null; }
function maybeHint() {
  if (!listening || !sensorSeen) return;
  if (!canShakeRoll()) { if (hintEl) hideHint(); return; }
  const turn = `${game.gameGen}:${game.turnSerial}`;
  if (hintEl || hintTurn === turn) return;
  const n = +(read(HINT_KEY) || 0);
  if (!(n < HINT_MAX)) return;
  hintTurn = turn; write(HINT_KEY, String(n + 1));
  const r = game.rollDiceBtn.getBoundingClientRect();
  hintEl = document.createElement("div");
  hintEl.className = "shake-hint"; hintEl.setAttribute("role", "status");
  hintEl.textContent = "or shake your phone";
  hintEl.style.cssText = `position:fixed;left:${Math.round(r.left + r.width / 2)}px;top:${Math.round(r.top - 8)}px;transform:translate(-50%,-100%);z-index:60;pointer-events:none;`
    + "padding:4px 10px;border-radius:999px;font-size:12px;line-height:1.3;white-space:nowrap;background:rgba(20,24,32,.82);color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.25)";
  document.body.appendChild(hintEl);
  hintTimer = setTimeout(hideHint, 4000);
}

/** Hooked in once from game.js after the game is built. */
export function installShakeRoll(g) {
  if (game || typeof window === "undefined") return;
  const d = document.documentElement.dataset;
  if (d.lab || d.labwatch) return;
  if (!shakeSupported()) { // the diagnostic still says why
    installDebug(`shake: not supported (DeviceMotionEvent ${DME() ? "present, but no touch screen" : "missing"})`);
    return;
  }
  game = g;
  sync();
  installDebug();
  document.addEventListener("visibilitychange", () => { resetLobes(); if (document.hidden) hideHint(); });
  // iOS: a permission granted earlier may need confirming each launch; the first tap (a gesture) asks quietly, never on load
  if (needsPermission() && shakeOn()) {
    window.addEventListener("pointerup", () => { DME().requestPermission().then((r) => { granted = r === "granted"; sync(); }).catch(() => {}); }, { once: true });
  }
  if (g.rollDiceBtn && typeof MutationObserver !== "undefined") {
    new MutationObserver(() => maybeHint()).observe(g.rollDiceBtn, { attributes: true, attributeFilter: ["style", "disabled"] });
  }
}
