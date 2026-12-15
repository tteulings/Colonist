// w71 Settings > Game: the motion and vibration rows (Shake to roll Off / Light / Normal / Firm with a live test meter, End turn with a
// gesture, Vibration). settings-ui.js puts motionSettingsHtml() in its Game group and calls bindMotionSettings(body) after each render.
// The meter listens to devicemotion only while the Settings sheet is open (its element in the page): a bar with the live strength, a tick
// at the level's threshold, and a line that says (and buzzes) when a shake would roll or the flip would end the turn. It never rolls:
// it runs its own detectors, and the game's are shut out while a dialog covers the board anyway.
import { shakeSupported, shakeLevel, setShakeLevel, flipEndOn, setFlipEnd, motionGranted, askMotion } from "./shake-roll.js";
import { SHAKE_LEVELS, createShakeDetector, createFlipDetector } from "./motion-gestures.js";
import { hapticsSupported, hapticsOn, setHapticsOn, buzz } from "./haptics.js";
import { lang } from "./i18n.js";

const METER_MAX = 20; // m/s² at the right end of the bar

/** The rows' HTML; row / seg / swBtn are settings-ui.js's own builders. */
export function motionSettingsHtml({ row, seg, swBtn }) {
  let h = "";
  if (shakeSupported()) {
    const lv = shakeLevel();
    // "Light" is "Licht" (the colour) in the app's dictionary: this one says Zacht, so it is written per language and skipped by the translator
    const light = lang() === "nl" ? "Zacht" : "Light";
    h += row("Shake to roll", "Shake your phone on your turn to roll the dice. Light also reacts to a brisk walk.",
      seg("data-shake-lv", "Shake to roll", [["off", "Off"], ["light", light, " data-i18n-skip"], ["normal", "Normal"], ["firm", "Firm"]], lv), "shShT");
    h += `<div class="sh-motion-test"${lv === "off" && !flipEndOn() ? " hidden" : ""} data-motion-test>
      <div class="sh-meter" role="meter" aria-label="Shake strength" aria-valuemin="0" aria-valuemax="${METER_MAX}" aria-valuenow="0"><i data-meter-fill></i><b data-meter-thr style="left:${(SHAKE_LEVELS[lv] || 10) / METER_MAX * 100}%"></b></div>
      <small data-meter-msg>Shake now to test</small></div>`;
    h += row("End turn with a gesture", "Turn your phone face down and back. You get 1.5 seconds to cancel. Only when nothing is left to do; in Rush it says you are done.",
      swBtn("data-flip-end", flipEndOn(), "shFlT"), "shFlT");
  }
  if (hapticsSupported()) {
    h += row("Vibration", "A buzz for your turn, your dice, the robber, offers to you and the end of the game.", swBtn("data-haptics", hapticsOn(), "shHpT"), "shHpT");
  }
  return h;
}

let meter = null;
/** Wire the rows in a freshly rendered Settings body. */
export function bindMotionSettings(body) {
  const box = body.querySelector("[data-motion-test]");
  const showTest = () => { if (box) box.hidden = shakeLevel() === "off" && !flipEndOn(); startMeter(box); };
  body.querySelectorAll("[data-shake-lv]").forEach((b) => b.addEventListener("click", (e) => {
    const btn = e.currentTarget, v = btn.dataset.shakeLv;
    const mark = (lv) => btn.parentElement.querySelectorAll("button").forEach((x) => { const o = x.dataset.shakeLv === lv; x.classList.toggle("on", o); x.setAttribute("aria-checked", String(o)); });
    mark(v);
    setShakeLevel(v).then((held) => { if (held !== v) mark(held); const thr = box?.querySelector("[data-meter-thr]"); if (thr) thr.style.left = `${(SHAKE_LEVELS[held] || 10) / METER_MAX * 100}%`; showTest(); }); // iOS: the tap asks for motion access
  }));
  const sw = (sel, fn) => body.querySelectorAll(sel).forEach((b) => b.addEventListener("click", (e) => { const x = e.currentTarget, v = x.getAttribute("aria-checked") !== "true"; x.classList.toggle("on", v); x.setAttribute("aria-checked", String(v)); fn(v, x); }));
  sw("[data-flip-end]", (v, x) => setFlipEnd(v).then((held) => { if (held !== v) { x.classList.toggle("on", held); x.setAttribute("aria-checked", String(held)); } showTest(); }));
  sw("[data-haptics]", (v) => setHapticsOn(v));
  if (box && !box.hidden) startMeter(box);
}

/** The live meter: its own detectors on the page's motion events, while `box` is in the page. */
function startMeter(box) {
  if (!box || box.hidden) return;
  if (meter && meter.box === box) return;
  stopMeter();
  if (!motionGranted()) { askMotion().then((yes) => { if (yes) startMeter(box); }); return; } // iOS: asked from the tap that showed it
  const fill = box.querySelector("[data-meter-fill]"), msg = box.querySelector("[data-meter-msg]"), bar = box.querySelector(".sh-meter");
  const shake = createShakeDetector({ peak: () => SHAKE_LEVELS[shakeLevel()] || 99 }), flip = createFlipDetector();
  let peak = 0, peakT = 0, msgT = 0, last = 0;
  const on = (e) => {
    if (!box.isConnected) { stopMeter(); return; }
    const now = e.timeStamp || performance.now();
    const rolled = shakeLevel() !== "off" && shake.feed(e, now);
    const flipped = flipEndOn() && flip.feed(e, now);
    const m = shake.st.m;
    if (m > peak || now - peakT > 600) { peak = m; peakT = now; }
    if (now - last > 50) { // ~20 redraws a second
      last = now;
      fill.style.width = `${Math.min(100, peak / METER_MAX * 100)}%`;
      fill.classList.toggle("hot", peak >= (SHAKE_LEVELS[shakeLevel()] || 99));
      bar.setAttribute("aria-valuenow", String(Math.round(peak)));
    }
    if (rolled) { msg.textContent = "That shake would roll"; msgT = now; buzz("roll"); box.classList.add("hit"); }
    else if (flipped) { msg.textContent = "That flip would end your turn"; msgT = now; buzz("gesture"); box.classList.add("hit"); }
    else if (msgT && now - msgT > 2000) { msgT = 0; msg.textContent = "Shake now to test"; box.classList.remove("hit"); }
  };
  window.addEventListener("devicemotion", on);
  meter = { box, on };
}
function stopMeter() { if (meter) { window.removeEventListener("devicemotion", meter.on); meter = null; } }
