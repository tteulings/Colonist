// v2.0.34 Shake to roll: a real shake of the phone does what a tap on Roll dice does, and only when that tap would roll.
// Detection: linear acceleration (the browser's `acceleration`, or `accelerationIncludingGravity` minus a low-pass gravity
// estimate) must peak above PEAK m/s² at least PEAKS times within WINDOW ms; a peak re-arms only after the signal falls below
// REARM. After a roll (or a shake that could not roll) COOLDOWN ms pass before the next one counts. Walking (~2-6 m/s²) and
// putting the phone down (one spike, maybe a bounce) stay under that.
// Setting: localStorage colonist_shake "on" / "off". Default on where motion needs no permission (Android Chrome), off on iOS 13+
// (DeviceMotionEvent.requestPermission), which is asked only from the Settings switch tap, never on load.
// The gate reuses the dock's own rule: the Roll dice button must be shown and enabled (game.js render) - plus nothing over the game.
export const SHAKE = { PEAK: 13, REARM: 6, PEAKS: 3, WINDOW: 650, COOLDOWN: 1500 };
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
const st = { gx: null, gy: null, gz: null, peaks: [], armed: true, until: 0 };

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
export function canShakeRoll(g = game) {
  if (!g || typeof document === "undefined" || document.visibilityState !== "visible") return false;
  const b = g.rollDiceBtn;
  if (!b || b.disabled || b.style.display === "none" || !b.getClientRects().length) return false;
  if (g.winner || g.uiPaused || g.onboardingHold || g._replay || g.isRush?.()) return false;
  const d = document.documentElement.dataset;
  if (d.lab || d.labwatch || document.body.classList.contains("home-open")) return false;
  for (const el of document.querySelectorAll('[aria-modal="true"], dialog[open], .game-over-overlay')) {
    if (!el.hidden && !el.closest("[hidden]") && el.getClientRects().length) return false; // a dialog, sheet or end screen is open
  }
  return true;
}

/** One motion sample -> true when it completes a shake. Exported for tests. */
export function feedMotion(e, now = performance.now()) {
  let x, y, z;
  const a = e.acceleration;
  if (a && a.x != null && a.y != null && a.z != null) { x = a.x; y = a.y; z = a.z; } else {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null || g.y == null || g.z == null) return false;
    if (st.gx == null) { st.gx = g.x; st.gy = g.y; st.gz = g.z; }
    st.gx = 0.85 * st.gx + 0.15 * g.x; st.gy = 0.85 * st.gy + 0.15 * g.y; st.gz = 0.85 * st.gz + 0.15 * g.z;
    x = g.x - st.gx; y = g.y - st.gy; z = g.z - st.gz;
  }
  sensorSeen = true;
  const m = Math.hypot(x, y, z);
  if (now < st.until) { st.peaks.length = 0; st.armed = m < SHAKE.REARM; return false; }
  if (st.armed && m >= SHAKE.PEAK) { st.armed = false; st.peaks.push(now); }
  else if (!st.armed && m < SHAKE.REARM) st.armed = true;
  while (st.peaks.length && now - st.peaks[0] > SHAKE.WINDOW) st.peaks.shift();
  if (st.peaks.length < SHAKE.PEAKS) return false;
  st.peaks.length = 0; st.until = now + SHAKE.COOLDOWN;
  return true;
}

function onMotion(e) {
  if (document.visibilityState !== "visible") { st.peaks.length = 0; return; }
  if (!feedMotion(e, e.timeStamp || performance.now())) return;
  if (!canShakeRoll()) return;
  const g = game;
  g.rollDiceBtn.click(); // the very same path as a tap on Roll dice
  if (g._humanRolling === g.gameGen) { try { navigator.vibrate?.(30); } catch (_) { /* no haptics */ } }
  hideHint();
}

function sync() {
  const want = !!game && shakeOn() && granted;
  if (want && !listening) { window.addEventListener("devicemotion", onMotion); listening = true; }
  else if (!want && listening) { window.removeEventListener("devicemotion", onMotion); listening = false; st.peaks.length = 0; }
  if (!want) hideHint();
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
  if (game || typeof window === "undefined" || !shakeSupported()) return;
  const d = document.documentElement.dataset;
  if (d.lab || d.labwatch) return;
  game = g;
  sync();
  document.addEventListener("visibilitychange", () => { st.peaks.length = 0; if (document.hidden) hideHint(); });
  // iOS: a permission granted earlier may need confirming each launch; the first tap (a gesture) asks quietly, never on load
  if (needsPermission() && shakeOn()) {
    window.addEventListener("pointerup", () => { DME().requestPermission().then((r) => { granted = r === "granted"; sync(); }).catch(() => {}); }, { once: true });
  }
  if (g.rollDiceBtn && typeof MutationObserver !== "undefined") {
    new MutationObserver(() => maybeHint()).observe(g.rollDiceBtn, { attributes: true, attributeFilter: ["style", "disabled"] });
  }
}
