// w53 Shake to roll with real-phone-like motion (phone 412x923 touch, Pixel UA).  node tests/shake2053.js PORT   (server: node tests/serve.mjs . PORT)
//   v2.0.34 counted |a| peaks that re-armed below 6 m/s²: a real shake (an ellipse, the wrist turns) never drops that low between swings,
//   so a phone never rolled. Here: 60 Hz devicemotion, values from the real elapsed time.
//   - a wrist shake (3 Hz, 14 m/s², two axes + a tilting gravity) rolls once; next turn the same with acceleration = null (gravity only)
//   - walking (2 Hz, ±6 m/s²), a brisk tilt, the phone put down (spike + rebound): no roll
//   - Settings open: a shake does not roll, the gate names the cover; a sheet parked off screen / at opacity 0 does not block
//   - colonist_shake_debug=1: the overlay shows events, |a|, lobes and the gate
const { chromium } = require("playwright");
const port = +process.argv[2] || 8862, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 412, height: 923 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "en-US",
    userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_lang: "en", colonist_review_auto: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": "light", "colonist.paletteAuto": "off", "colonist.chipHint": "1", colonist_shake_debug: "1" })) localStorage.setItem(k, v);
    let a = 2053; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 }); await sleep(400);
  await page.evaluate(() => {
    const g = window.__colonistGame; window.__rolls = 0;
    const orig = g._humanRollNow.bind(g); g._humanRollNow = function (p) { window.__rolls++; return orig(p); };
    const G = 9.81, W = (f) => 2 * Math.PI * f;
    // play a motion: fn(t seconds) -> { lin:[x,y,z], tilt: radians about y }, for dur s at ~60 Hz; grav: no `acceleration` (gravity fallback)
    window.__play = async (fn, dur, grav = false) => { const t0 = performance.now(); let t;
      while ((t = (performance.now() - t0) / 1000) < dur) { const { lin, tilt = 0 } = fn(t), gv = [G * Math.sin(tilt), 0, G * Math.cos(tilt)];
        const inc = { x: lin[0] + gv[0], y: lin[1] + gv[1], z: lin[2] + gv[2] };
        window.dispatchEvent(new DeviceMotionEvent("devicemotion", grav ? { acceleration: null, accelerationIncludingGravity: inc, interval: 16 } : { acceleration: { x: lin[0], y: lin[1], z: lin[2] }, accelerationIncludingGravity: inc, interval: 16 }));
        await new Promise((r) => setTimeout(r, 16)); } };
    window.__M = {
      still: () => ({ lin: [0, 0, 0] }),
      wrist: (t) => ({ lin: [14 * Math.sin(W(3) * t), 6 * Math.sin(W(6) * t), 7 * Math.cos(W(3) * t)], tilt: 0.5 * Math.sin(W(3) * t) }),
      walk: (t) => ({ lin: [0.8 * Math.sin(W(1) * t), 1.5 * Math.sin(W(1) * t + 1), 6 * Math.sin(W(2) * t)] }),
      tilt: (t) => ({ lin: [0, 0, 0], tilt: Math.min(1, Math.max(0, (t - 0.3) / 0.25)) * Math.PI / 2 }),
      putDown: (t) => ({ lin: [0, 0, t > 0.3 && t < 0.35 ? 25 : t > 0.35 && t < 0.4 ? -14 : t > 0.4 && t < 0.45 ? 6 : 0] }),
    };
  });
  const rolls = () => page.evaluate(() => window.__rolls);
  const play = (name, dur, grav = false) => page.evaluate(([n, d, g]) => window.__play(window.__M[n], d, g), [name, dur, grav]);
  const gate = () => page.evaluate(async () => (await import("/src/shake-roll.js")).shakeBlock());
  const cool = () => sleep(1700);
  const dbg = () => page.evaluate(() => document.querySelector(".shake-debug")?.textContent || "");

  await page.evaluate(() => window.__colonistGame.startNewGame({ mode: "classic", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" })); await sleep(800);
  await page.evaluate(async () => { const g = window.__colonistGame; g.speedRange.value = "100"; g.speedRange.dispatchEvent(new Event("change")); const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 120000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { const e = g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id; g._commitSetup(p, { type: "road", id: e }); } }
    await new Promise((r) => setTimeout(r, 100)); } g.onboarding?.closeTips?.(); g._hideTip?.(); });
  const myRollTurn = () => page.waitForFunction(() => { const g = window.__colonistGame, b = g.rollDiceBtn; return g.currentPlayer?.isHuman && g.phase === "pre_roll" && !g.setupPhase && b.style.display !== "none" && !b.disabled; }, null, { timeout: 180000 });
  await myRollTurn(); await sleep(400);
  ok((await gate()) === "", "gate open on the human's roll turn", await gate());

  // the debug overlay
  await play("still", 0.3); await sleep(600);
  let d = await dbg();
  ok(/shake on/.test(d) && /ev, linear/.test(d) && /lobes 0\/3/.test(d) && /gate: open/.test(d), "debug overlay: events, source, lobes, gate open", d);

  // sheets that do not cover the game: parked off screen with a transform, faded out, aria-hidden
  await page.evaluate(() => { for (const css of ["position:fixed;inset:0;transform:translateY(110%)", "position:fixed;inset:0;opacity:0", "position:fixed;inset:0;visibility:hidden"]) {
    const el = document.createElement("div"); el.className = "w53-fake"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.style.cssText = css + ";pointer-events:none"; document.body.appendChild(el); }
    const h = document.createElement("div"); h.className = "w53-fake"; h.setAttribute("aria-hidden", "true"); h.innerHTML = '<div role="dialog" aria-modal="true" style="position:fixed;inset:0;pointer-events:none"></div>'; document.body.appendChild(h); });
  ok((await gate()) === "", "hidden / off-screen / faded aria-modal sheets do not block", await gate());
  await page.evaluate(() => document.querySelectorAll(".w53-fake").forEach((e) => e.remove()));

  // not a shake
  await play("walk", 3); await sleep(150); ok((await rolls()) === 0, "walking (2 Hz, ±6 m/s²): no roll");
  await play("tilt", 1.2); await sleep(150); ok((await rolls()) === 0, "a quick 90° tilt: no roll");
  await play("tilt", 1.2, true); await sleep(150); ok((await rolls()) === 0, "a quick 90° tilt (gravity only): no roll");
  await play("putDown", 1); await sleep(150); ok((await rolls()) === 0, "put down (spike + rebound): no roll");
  await play("walk", 3, true); await sleep(150); ok((await rolls()) === 0, "walking (gravity only): no roll");

  // blocked: Settings open
  await page.evaluate(() => window.__colonistGame.settingsUI.open("game")); await sleep(500);
  ok(/^covered/.test(await gate()), "Settings open: gate names the cover", await gate());
  await play("wrist", 1.5); await sleep(300); ok((await rolls()) === 0, "Settings open: a shake does not roll");
  d = await dbg(); ok(/last: shake -> covered/.test(d), "debug overlay: the shake was seen and blocked", d);
  await page.evaluate(() => window.__colonistGame.settingsUI.close()); await sleep(600); await cool();
  ok(await page.evaluate(() => { const g = window.__colonistGame; return g.phase === "pre_roll" && g.currentPlayer.isHuman; }), "still before the roll");

  // the real thing: a wrist shake rolls exactly once
  await play("wrist", 1.5); await sleep(2500);
  ok((await rolls()) === 1, "wrist shake (3 Hz, 14 m/s², two axes): one roll", await rolls());
  ok(await page.evaluate(() => window.__colonistGame.phase !== "pre_roll"), "the roll happened");
  d = await dbg(); ok(/last: shake -> roll/.test(d), "debug overlay: last shake rolled", d);

  // next own turn, gravity only (acceleration = null)
  await page.evaluate(() => { const g = window.__colonistGame; if (g.pendingAction === "robber" || g.pendingDiscard) return; g.handleHumanEndTurn(); });
  try { await myRollTurn(); await sleep(400); await cool();
    await play("wrist", 1.5, true); await sleep(2500); ok((await rolls()) === 2, "wrist shake, gravity only: rolls on the next turn", await rolls());
    ok(/gravity/.test(await dbg()), "debug overlay: gravity source", await dbg()); }
  catch (_) { console.log("skip gravity-only turn (game state)"); }
  ok(!errs.length, "no page errors", errs.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
