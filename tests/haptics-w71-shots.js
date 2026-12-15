// w71 screenshots of Settings > Game, the motion and vibration rows:   node tests/haptics-w71-shots.js PORT OUTDIR
// 360x780 nl light (the meter at rest) and 412x923 en dark (the meter right after a test shake), touch, Pixel UA.
const { chromium } = require("playwright");
const port = +process.argv[2] || 8971, out = process.argv[3] || ".", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  for (const [w, h, lang, pal, shake] of [[360, 780, "nl", "light", false], [412, 923, "en", "night", true]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US",
      userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
    const page = await ctx.newPage();
    await page.addInitScript(([lang, pal]) => {
      if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
      for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_lang: lang, colonist_review_auto: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.chipHint": "1", colonist_flip_end: "on" })) localStorage.setItem(k, v);
      Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, value: () => true });
    }, [lang, pal]);
    await page.goto(`http://localhost:${port}/`);
    await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 }); await sleep(600);
    await page.evaluate(() => window.__colonistGame.settingsUI.open("game")); await sleep(900);
    await page.evaluate(() => document.querySelector("#shShT")?.closest(".sh-set-row")?.scrollIntoView({ block: "start" })); await sleep(300);
    await page.evaluate(() => { const b = document.querySelector(".st-body"); if (b) b.scrollTop -= 40; });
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
})().catch((e) => { console.error(e); process.exit(1); });
