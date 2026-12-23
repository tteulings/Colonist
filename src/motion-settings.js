// w71 Settings: the "Gestures" group of the layer Motion and gestures (w85; Vibration has its own row under Game) (Shake to roll Off / Light / Normal / Firm with a live test meter, End turn with a gesture
// with its own try-it line, Vibration). settings-ui.js calls bindMotionSettings(body)
// after each render.
// One devicemotion listener runs only while the Settings sheet shows a test (its elements in the page) and feeds its OWN detectors: it
// never rolls or ends a turn (the game's own are shut out while a dialog covers the board anyway).
//  - the meter (Shake to roll not Off): the live strength in a neutral colour, a marker at the level's threshold with the level's name,
//    green with a check and "That shake would roll" (and a buzz) once a shake would roll
//  - the try-it line (the gesture on): "Try it: flip now" -> "That flip would end your turn" (and the gesture's buzz)
import { shakeSupported, shakeLevel, setShakeLevel, flipEndOn, setFlipEnd, motionGranted, askMotion } from "./shake-roll.js";
import { SHAKE_LEVELS, createShakeDetector, createFlipDetector } from "./motion-gestures.js";
import { hapticsSupported, hapticsOn, setHapticsOn, buzz } from "./haptics.js";
import { lang } from "./i18n.js";

const METER_MAX = 20; // m/s² at the right end of the bar
const CHECK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// "Light" is "Licht" (the colour) in the app's dictionary: this one says Zacht, so it is written per language and skipped by the translator
const lightWord = () => (lang() === "nl" ? "Zacht" : "Light");
const LEVEL_NAME = { light: () => lightWord(), normal: () => "Normal", firm: () => "Firm" };
const thrLeft = (lv) => `${(SHAKE_LEVELS[lv] || 10) / METER_MAX * 100}%`;
const IDLE_SHAKE = "Shake now to test", IDLE_FLIP = "Try it: flip now";

/** The group's HTML ("" when the device has neither a motion sensor nor vibration); row / seg / swBtn are settings-ui.js's builders. */
export function motionSettingsHtml({ row, seg, swBtn }) {
  let h = "";
  if (shakeSupported()) {
    const lv = shakeLevel(), nm = LEVEL_NAME[lv];
    h += row("Shake to roll", "Shake your phone on your turn to roll the dice. Light also reacts to a brisk walk.",
      seg("data-shake-lv", "Shake to roll", [["off", "Off"], ["light", lightWord(), " data-i18n-skip"], ["normal", "Normal"], ["firm", "Firm"]], lv), "shShT");
    h += `<div class="sh-motion-test"${lv === "off" ? " hidden" : ""} data-motion-test>
      <div class="sh-meter" role="meter" aria-label="Shake strength" aria-valuemin="0" aria-valuemax="${METER_MAX}" aria-valuenow="0"><i data-meter-fill></i><b data-meter-thr style="left:${thrLeft(lv)}"><span data-meter-lv${lv === "light" ? " data-i18n-skip" : ""}>${nm ? nm() : ""}</span></b></div>
      <small data-meter-msg><span class="sh-mt-ic" aria-hidden="true">${CHECK}</span><span data-meter-tx>${IDLE_SHAKE}</span></small></div>`;
    h += row("End turn with a gesture", "Turn your phone face down and back to end your turn.<br>You have 1.5 s to undo it. Only works when nothing is left to do.",
      swBtn("data-flip-end", flipEndOn(), "shFlT"), "shFlT");
    h += `<div class="sh-motion-test sh-flip-test"${flipEndOn() ? "" : " hidden"} data-flip-test><small data-meter-msg><span class="sh-mt-ic" aria-hidden="true">${CHECK}</span><span data-flip-tx>${IDLE_FLIP}</span></small></div>`;
  }
  if (!h) return "";
  return `<section class="sh-group sh-group-move" aria-labelledby="shMoveH"><h2 class="sh-group-h" id="shMoveH">Gestures</h2><div class="sh-group-card">${h}</div></section>`;
}

/** The Vibration row (Settings > Game); "" where the phone cannot vibrate. */
export const vibrationRowHtml = ({ row, swBtn }) => (hapticsSupported() ? row("Vibration", "On your turn, roll, robber and offers.", swBtn("data-haptics", hapticsOn(), "shHpT"), "shHpT") : "");

let meter = null;
/** Wire the rows in a freshly rendered Settings body. */
export function bindMotionSettings(body) {
  stopMeter(); // drawn again, or another layer: the old elements are gone
  const box = body.querySelector("[data-motion-test]"), fbox = body.querySelector("[data-flip-test]");
  const showTests = () => { if (box) box.hidden = shakeLevel() === "off"; if (fbox) fbox.hidden = !flipEndOn(); startMeter(body); };
  body.querySelectorAll("[data-shake-lv]").forEach((b) => b.addEventListener("click", (e) => {
    const btn = e.currentTarget, v = btn.dataset.shakeLv;
    const mark = (lv) => btn.parentElement.querySelectorAll("button").forEach((x) => { const o = x.dataset.shakeLv === lv; x.classList.toggle("on", o); x.setAttribute("aria-checked", String(o)); });
    mark(v);
    setShakeLevel(v).then((held) => { // iOS: the tap asks for motion access
      if (held !== v) mark(held);
      const thr = box?.querySelector("[data-meter-thr]"), nm = box?.querySelector("[data-meter-lv]");
      if (thr) thr.style.left = thrLeft(held);
      if (nm) { nm.textContent = LEVEL_NAME[held] ? LEVEL_NAME[held]() : ""; nm.toggleAttribute("data-i18n-skip", held === "light"); }
      showTests();
    });
  }));
  const sw = (sel, fn) => body.querySelectorAll(sel).forEach((b) => b.addEventListener("click", (e) => { const x = e.currentTarget, v = x.getAttribute("aria-checked") !== "true"; x.classList.toggle("on", v); x.setAttribute("aria-checked", String(v)); fn(v, x); }));
  sw("[data-flip-end]", (v, x) => setFlipEnd(v).then((held) => { if (held !== v) { x.classList.toggle("on", held); x.setAttribute("aria-checked", String(held)); } showTests(); }));
  sw("[data-haptics]", (v) => setHapticsOn(v));
  if ((box && !box.hidden) || (fbox && !fbox.hidden)) startMeter(body);
}

/** The live tests: their own detectors on the page's motion events, while the Settings body is in the page and a test shows. */
function startMeter(body) {
  const box = body.querySelector("[data-motion-test]"), fbox = body.querySelector("[data-flip-test]");
  if ((!box || box.hidden) && (!fbox || fbox.hidden)) { stopMeter(); return; }
  if (meter && meter.body === body) return;
  stopMeter();
  if (!motionGranted()) { askMotion().then((yes) => { if (yes) startMeter(body); }); return; } // iOS: asked from the tap that showed it
  const fill = box?.querySelector("[data-meter-fill]"), tx = box?.querySelector("[data-meter-tx]"), bar = box?.querySelector(".sh-meter"), ftx = fbox?.querySelector("[data-flip-tx]");
  const shake = createShakeDetector({ peak: () => SHAKE_LEVELS[shakeLevel()] || 99 }), flip = createFlipDetector();
  let peak = 0, peakT = 0, hitT = 0, fhitT = 0, last = 0;
  const on = (e) => {
    if (!body.isConnected) { stopMeter(); return; }
    const now = e.timeStamp || performance.now();
    const lvOn = shakeLevel() !== "off";
    const rolled = lvOn && shake.feed(e, now);
    const flipped = flipEndOn() && flip.feed(e, now);
    if (box && lvOn) {
      const m = shake.st.m;
      if (m > peak || now - peakT > 600) { peak = m; peakT = now; }
      if (now - last > 50) { // ~20 redraws a second
        last = now;
        fill.style.width = `${Math.min(100, peak / METER_MAX * 100)}%`;
        fill.classList.toggle("over", peak >= (SHAKE_LEVELS[shakeLevel()] || 99)); // neutral until it passes the marker
        bar.setAttribute("aria-valuenow", String(Math.round(peak)));
      }
      if (rolled) { tx.textContent = "That shake would roll"; hitT = now; buzz("roll"); box.classList.add("hit"); }
      else if (hitT && now - hitT > 2500) { hitT = 0; tx.textContent = IDLE_SHAKE; box.classList.remove("hit"); }
    }
    if (fbox && ftx) {
      if (flipped) { ftx.textContent = "That flip would end your turn"; fhitT = now; buzz("gesture"); fbox.classList.add("hit"); }
      else if (fhitT && now - fhitT > 2500) { fhitT = 0; ftx.textContent = IDLE_FLIP; fbox.classList.remove("hit"); }
    }
  };
  window.addEventListener("devicemotion", on);
  meter = { body, on };
}
function stopMeter() { if (meter) { window.removeEventListener("devicemotion", meter.on); meter = null; } }
