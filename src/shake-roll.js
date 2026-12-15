// v2.0.34 Shake to roll: a real shake of the phone does what a tap on Roll dice does, and only when that tap would roll.
// Detection (w53): linear acceleration (the browser's `acceleration`, or `accelerationIncludingGravity` minus a low-pass gravity
// estimate) at or above PEAK m/s² starts a "lobe"; the next lobe starts when a strong sample points the other way (its direction
// turned more than ~120° from the strongest sample of the current lobe: dot of the unit vectors < TURN). LOBES lobes within WINDOW
// ms are a shake. After a roll (or a shake that could not roll) COOLDOWN ms pass before the next one counts.
// v2.0.34 counted magnitude peaks that re-armed only when |a| fell below 6 m/s²: a real hand shake is never on one axis (the wrist
// turns, the motion is an ellipse), so |a| stays high between the swings and at most one peak ever counted - shake never rolled on
// a phone. Walking (~2-7 m/s²), running with the phone in a pocket (one-sided spikes), putting the phone down (one spike and a weak
// bounce) and two bumps the same way do not make three opposite lobes.
// w71 Levels and End turn with a gesture: the detectors moved to src/motion-gestures.js (pure, tested on synthetic traces by
// tests/haptics-w71.mjs). colonist_shake "off" | "light" | "normal" | "firm" ("on", the old switch, = normal). colonist_flip_end "on" turns the
// flip-and-back gesture into End turn (Rush: Done), off by default; it waits 1.5 s with a Cancel toast first (End turn cannot be taken back:
// the bots start at once). Vibration goes through src/haptics.js (Settings > Vibration).
// Debug: localStorage colonist_shake_debug = "1" shows a small overlay (live |a|, lobes, the gate's reason) to check on a phone.
// Setting: localStorage colonist_shake (above). Default Normal where motion needs no permission (Android Chrome), Off on iOS 13+
// (DeviceMotionEvent.requestPermission), which is asked only from a Settings tap, never on load.
// The gate reuses the dock's own rule: the Roll dice button must be shown and enabled (game.js render) - plus nothing over the game.
import { SHAKE, SHAKE_LEVELS, createShakeDetector, createFlipDetector } from "./motion-gestures.js";
import { buzz } from "./haptics.js";
import { toast } from "./toast.js";
export { SHAKE, SHAKE_LEVELS };
const KEY = "colonist_shake", FLIP_KEY = "colonist_flip_end", HINT_KEY = "colonist_shake_hint", HINT_MAX = 3;
export const END_WAIT_MS = 1500; // the Cancel window before a gesture really ends the turn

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
export function shakeOn() { return shakeLevel() !== "off"; }
/** "off" | "light" | "normal" | "firm" (the stored "on" of the old switch is Normal; nothing stored: Normal, but Off where iOS must ask). */
export function shakeLevel() {
  if (!shakeSupported()) return "off";
  const v = read(KEY);
  if (v === "on") return "normal";
  if (v === "off" || SHAKE_LEVELS[v]) return v;
  return needsPermission() ? "off" : "normal";
}
/** The threshold of the current level (m/s²). */
export const shakePeak = () => SHAKE_LEVELS[shakeLevel()] || SHAKE.PEAK;
/** End turn with a gesture (flip the phone over and back): off unless switched on. */
export function flipEndOn() { return shakeSupported() && read(FLIP_KEY) === "on"; }

let game = null, listening = false, granted = !needsPermission(), sensorSeen = false;
const det = createShakeDetector({ peak: shakePeak }), flip = createFlipDetector();
const st = det.st;
const resetLobes = () => { det.reset(); flip.reset(); };

/** iOS: motion access, asked from a tap (the Settings control). Resolves true when the events may flow. */
export async function askMotion() {
  if (!needsPermission() || granted) return true;
  let r = "denied";
  try { r = await DME().requestPermission(); } catch (_) { /* not from a gesture, or refused */ }
  granted = r === "granted";
  return granted;
}
/** Settings: Off / Light / Normal / Firm. On iOS the tap is the user gesture that may ask for permission; resolves to the level that holds. */
export async function setShakeLevel(v) {
  if (!SHAKE_LEVELS[v]) v = "off";
  if (v !== "off" && !(await askMotion())) { write(KEY, "off"); sync(); return "off"; }
  write(KEY, v);
  sync();
  return v;
}
/** The old switch (kept for callers and tests): on = Normal (or the level already picked), off = Off. */
export async function setShakeOn(v) {
  if (!v) { await setShakeLevel("off"); return false; }
  const cur = read(KEY);
  return (await setShakeLevel(SHAKE_LEVELS[cur] ? cur : "normal")) !== "off";
}
/** Settings switch "End turn with a gesture"; resolves to the state that holds. */
export async function setFlipEnd(v) {
  if (v && !(await askMotion())) { write(FLIP_KEY, "off"); sync(); return false; }
  write(FLIP_KEY, v ? "on" : "off");
  sync();
  return v;
}
/** Is the motion permission settled (Android always; iOS after a granted ask)? The Settings test meter needs it. */
export const motionGranted = () => granted;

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
  if (g.isRush?.()) return "rush";
  return frontBlock(g);
}

/** w71 Why the end-turn gesture would not end the turn now ("" = it would): End turn (Rush: Done) is shown and enabled, nothing is half
 *  done (a piece picked to place, a build waiting for its tick, the robber, a steal, a discard, a card's picks, free roads, an offer to
 *  answer, the trade sheet) and nothing covers the game. */
export function endBlock(g = game, { committing = false } = {}) {
  if (!g || typeof document === "undefined") return "no game";
  if (document.visibilityState !== "visible") return "page hidden";
  const rush = !!g.isRush?.();
  const b = rush ? g.rushReadyBtn : g.endTurnBtn;
  if (!b) return "no button";
  if (b.disabled || b.hidden || b.style.display === "none" || !b.getClientRects().length) return rush ? "Done not shown" : "End turn not shown";
  if (g.pendingAction && g.pendingAction !== "build") return `pending: ${g.pendingAction}`; // "build" alone is the phone's glow of what you could build
  if (g.confirmBuild) return "a build waits for its tick";
  if (g.robberVictimOptions?.length) return "pick whom to rob";
  if (g.pendingDiscard) return "discard";
  if (g.devPick) return "a card's picks";
  if (g.freeRoadsRemaining > 0) return "free roads";
  if (g.pendingIncomingTrade) return "an offer to answer";
  if (rush && !committing && g.rush?.offers?.length) return "an offer to answer"; // one that came during the countdown: Done drops it, like the button
  if (rush && g._rushChoiceOpen?.()) return "a choice is open";
  if (g.tradeModal && g.tradeModal.style.display !== "none" && g.tradeModal.getClientRects().length) return "trade open";
  if (g._humanRolling === g.gameGen) return "dice rolling";
  if (g.hotseat && g.hsCoverOn != null) return "pass and play cover";
  return frontBlock(g);
}

/** The game is in front: not over, paused, in a tour, a replay, the lab or Home, and no dialog or sheet covers it. */
function frontBlock(g) {
  if (g.winner) return "game over";
  if (g.uiPaused) return "paused";
  if (g.onboardingHold) return "onboarding";
  if (g._replay) return "replay";
  const d = document.documentElement.dataset;
  if (d.lab || d.labwatch) return "lab";
  if (document.body.classList.contains("home-open")) return "home open";
  for (const el of document.querySelectorAll('[aria-modal="true"], dialog[open], .game-over-overlay')) {
    if (covers(el)) return `covered: ${(el.className && typeof el.className === "string" ? el.className.split(" ")[0] : el.tagName.toLowerCase())}`; // a dialog, sheet or end screen is open
  }
  return "";
}

/** One motion sample -> true when it completes a shake (at the current level). Exported for tests. */
export function feedMotion(e, now = performance.now()) {
  const hit = det.feed(e, now);
  if (st.n) sensorSeen = true;
  return hit;
}

// w71 the end-turn gesture: a Cancel toast for END_WAIT_MS, then the very same path as a tap on End turn / Done (if that tap still would)
let ending = null;
/** A flip was seen: start the countdown when ending the turn is allowed now. Returns the reason it did not ("" = started). Exported for tests. */
export function gestureEnd(g = game) {
  if (ending) return "already ending";
  const why = endBlock(g);
  if (why) return why;
  const rush = !!g.isRush?.();
  const key = `${g.gameGen}:${g.turnSerial}:${rush ? g.rush?.rollNo : ""}`;
  const done = (fire) => {
    if (!ending || ending.key !== key) return;
    clearTimeout(ending.timer); const t = ending.toast; ending = null; t?.close();
    if (!fire) { buzz("cancel"); return; }
    if (`${g.gameGen}:${g.turnSerial}:${g.isRush?.() ? g.rush?.rollNo : ""}` !== key || endBlock(g, { committing: true })) return; // something changed meanwhile: nothing happens
    (rush ? g.rushReadyBtn : g.endTurnBtn).click();
  };
  ending = { key, timer: setTimeout(() => done(true), END_WAIT_MS), toast: null };
  buzz("gesture");
  ending.toast = toast({ text: rush ? "Marking you as done…" : "Ending your turn…", action: { label: "Cancel", onClick: () => done(false) }, ms: END_WAIT_MS + 400 });
  ending.toast.el?.classList.add("gesture-end");
  return "";
}
/** Cancel a running countdown (tests, a new game). */
export function cancelGestureEnd() { if (ending) { clearTimeout(ending.timer); ending.toast?.close(); ending = null; } }

function onMotion(e) {
  if (document.visibilityState !== "visible") { resetLobes(); return; }
  const now = e.timeStamp || performance.now();
  const hit = shakeOn() && feedMotion(e, now);
  const flipped = flipEndOn() && flip.feed(e, now);
  if (dbgEl) { if (hit) dbg.last = `shake -> ${shakeBlock() || "roll"}`; if (flipped) dbg.last = `flip -> ${endBlock() || "end turn"}`; drawDebug(); }
  if (flipped) gestureEnd();
  if (!hit) return;
  if (!canShakeRoll()) return;
  const g = game;
  g.rollDiceBtn.click(); // the very same path as a tap on Roll dice
  if (g._humanRolling === g.gameGen) buzz("roll");
  hideHint();
}

function sync() {
  const want = !!game && (shakeOn() || flipEndOn()) && granted;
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
    + `|a| ${st.m.toFixed(1)} max ${st.mMax.toFixed(1)} (>= ${shakePeak()}) | lobes ${st.lobes.length}/${SHAKE.LOBES} | flip ${flipEndOn() ? flip.st.state : "off"}\n`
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
  if (needsPermission() && (shakeOn() || flipEndOn())) {
    window.addEventListener("pointerup", () => { DME().requestPermission().then((r) => { granted = r === "granted"; sync(); }).catch(() => {}); }, { once: true });
  }
  if (g.rollDiceBtn && typeof MutationObserver !== "undefined") {
    new MutationObserver(() => maybeHint()).observe(g.rollDiceBtn, { attributes: true, attributeFilter: ["style", "disabled"] });
  }
}
