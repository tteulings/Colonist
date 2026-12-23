// w71 screenshots of Settings > Game, the motion and vibration rows:   node tests/haptics-w71-shots.js PORT OUTDIR
// 360x780 nl light (the gesture in its default state: off; the meter at rest) and 412x923 en dark (the gesture on; right after a test shake,
// the meter green). Also prints the dark toggles' colours and the off track's outline contrast against the panel (>= 3:1).
const { chromium } = require("playwright");
const port = +process.argv[2] || 8971, out = process.argv[3] || ".", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  for (const [w, h, lang, pal, shake] of [[360, 780, "nl", "light", false], [412, 923, "en", "night", true]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US",
      userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
    const page = await ctx.newPage();
    await page.addInitScript(([lang, pal]) => {
      if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
      for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_lang: lang, colonist_review_auto: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.chipHint": "1" })) localStorage.setItem(k, v);
      if (pal === "night") { localStorage.setItem("colonist_flip_end", "on"); localStorage.setItem("colonist.avatarAnim", "off"); } /* one switch on, one off */ // light: the default (off)
      Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, value: () => true });
    }, [lang, pal]);
    await page.goto(`http://localhost:${port}/`);
    await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 }); await sleep(600);
    await page.evaluate(() => window.__colonistGame.settingsUI.open("motion")); await sleep(900);
    await page.evaluate(() => document.querySelector(".sh-group-move")?.scrollIntoView({ block: "start" })); await sleep(300);
    await page.evaluate(() => { const b = document.querySelector(".st-body"); if (b) b.scrollTop -= 16; });
    if (pal === "night") {
      const c = await page.evaluate(() => {
        const lum = (s) => { const m = s.match(/[\d.]+/g).slice(0, 3).map((x) => +x / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
        const on = document.querySelector(".sh-switch.on i"), off = document.querySelector(".sh-switch:not(.on) i"), card = document.querySelector(".sh-group-move .sh-group-card");
        const onBg = getComputedStyle(on).backgroundColor, knob = getComputedStyle(on, "::after").backgroundColor, offSh = getComputedStyle(off).boxShadow, panel = getComputedStyle(card).backgroundColor;
        const outline = offSh.match(/rgba?\([^)]*\)/)?.[0] || "";
        return { onBg, knob, offSh, panel, outlineRatio: outline ? +ratio(outline, panel).toFixed(2) : 0, accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() };
      });
      const okOn = c.onBg === "rgb(240, 180, 92)" && c.knob === "rgb(255, 255, 255)", okOff = c.outlineRatio >= 3;
      console.log(`${okOn ? "ok  " : "FAIL"} dark: the on track is the amber accent, the knob white  ${JSON.stringify({ onBg: c.onBg, knob: c.knob, accent: c.accent })}`);
      console.log(`${okOff ? "ok  " : "FAIL"} dark: the off track's outline is >= 3:1 on the panel  ${JSON.stringify({ outline: c.offSh, panel: c.panel, ratio: c.outlineRatio })}`);
      if (!okOn) bad++; if (!okOff) bad++;
    }
    if (shake) await page.evaluate(async () => { const G = 9.81, t0 = performance.now(); let t;
      while ((t = (performance.now() - t0) / 1000) < 0.9) { const lin = [14 * Math.sin(6 * Math.PI * t), 0, 7 * Math.cos(6 * Math.PI * t)];
        window.dispatchEvent(new DeviceMotionEvent("devicemotion", { acceleration: { x: lin[0], y: lin[1], z: lin[2] }, accelerationIncludingGravity: { x: lin[0], y: lin[1] + 4, z: lin[2] + 8.9 }, interval: 16 }));
        await new Promise((r) => setTimeout(r, 16)); } });
    await sleep(shake ? 150 : 400);
    const f = `${out}/settings-${w}x${h}-${lang}-${pal === "night" ? "dark" : "light"}.png`;
    await page.screenshot({ path: f });
    console.log(f);
    await ctx.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
