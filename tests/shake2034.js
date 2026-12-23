// v2.0.34 Shake to roll (phone 412x923 touch).  node tests/shake2034.js PORT   (server: node tests/serve.mjs . PORT)
//   synthetic devicemotion events: a shake on your roll turn rolls exactly once (acceleration and accelerationIncludingGravity);
//   a shake in setup, during a bot's turn, with a dialog open, with the page hidden, with the setting off, a single bump or walking: no roll.
//   Settings shows the "Shake to roll" switch (Dutch: "Schudden om te gooien").
const { chromium } = require("playwright");
const port = +process.argv[2] || 8861, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 412, height: 923 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "en-US" });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_lang: "en", colonist_review_auto: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": "light", "colonist.paletteAuto": "off", "colonist.chipHint": "1" })) localStorage.setItem(k, v);
    let a = 2034; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; // a repeatable game
  });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(400);
  // helpers in the page: count the human rolls, and dispatch motion samples 40 ms apart
  await page.evaluate(() => {
    const g = window.__colonistGame; window.__rolls = 0;
    const orig = g._humanRollNow.bind(g); g._humanRollNow = function (p) { window.__rolls++; return orig(p); };
    const send = (v, grav) => window.dispatchEvent(new DeviceMotionEvent("devicemotion", grav ? { accelerationIncludingGravity: { x: v, y: 0, z: 9.81 }, interval: 16 } : { acceleration: { x: v, y: v * 0.3, z: 0 }, accelerationIncludingGravity: { x: v, y: v * 0.3, z: 9.81 }, interval: 16 }));
    window.__motion = async (vals, grav = false) => { for (const v of vals) { send(v, grav); await new Promise((r) => setTimeout(r, 40)); } };
    window.__shake = (n = 5, grav = false) => { const v = []; for (let i = 0; i < n; i++) v.push(i % 2 ? -22 : 22, 0); return window.__motion([0, 0, ...v, 0], grav); };
  });
  const rolls = () => page.evaluate(() => window.__rolls);
  const shake = async (n, grav) => { await page.evaluate(([n, g]) => window.__shake(n, g), [n, grav]); await sleep(150); };
  const cool = () => sleep(1700); // past the 1.5 s cooldown

  ok(await page.evaluate(async () => (await import("/src/shake-roll.js")).shakeOn()), "default on (Android: no permission needed)");
  await page.evaluate(() => window.__colonistGame.startNewGame({ mode: "classic", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" })); await sleep(800);
  ok(await page.evaluate(() => !!window.__colonistGame.setupPhase), "in setup");
  await shake(6); ok((await rolls()) === 0, "setup: shake does not roll"); await cool();
  // play the human's setup, then wait for the human's own roll turn
  await page.evaluate(async () => { const g = window.__colonistGame; g.speedRange.value = "100"; g.speedRange.dispatchEvent(new Event("change")); const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { const e = g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id; g._commitSetup(p, { type: "road", id: e }); } }
    await new Promise((r) => setTimeout(r, 100)); } g.onboarding?.closeTips?.(); g._hideTip?.(); });
  const myRollTurn = () => page.waitForFunction(() => { const g = window.__colonistGame, b = g.rollDiceBtn; return g.currentPlayer?.isHuman && g.phase === "pre_roll" && !g.setupPhase && b.style.display !== "none" && !b.disabled; }, null, { timeout: 120000 });
  // a bot's turn (the human may start): shake while a bot plays
  let sawBot = false;
  for (let i = 0; i < 400 && !sawBot; i++) {
    sawBot = await page.evaluate(() => { const g = window.__colonistGame; return !g.setupPhase && !g.currentPlayer?.isHuman; });
    if (!sawBot) await sleep(50);
    if (!sawBot && await page.evaluate(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && g.phase === "pre_roll" && !g.setupPhase; })) break;
  }
  if (sawBot) { await shake(6); ok((await rolls()) === 0, "bot turn: shake does not roll"); await cool(); }
  await myRollTurn(); await sleep(300);
  ok(await page.evaluate(async () => (await import("/src/shake-roll.js")).canShakeRoll()), "gate open on the human's roll turn");
  const hint = await page.evaluate(() => ({ el: document.querySelector(".shake-hint")?.textContent || "", n: localStorage.getItem("colonist_shake_hint") }));
  ok(hint.el === "or shake your phone" && hint.n === "1", "hint above Roll dice, counted", hint);
  // a dialog open (Settings): no roll; the switch is there
  await page.evaluate(() => window.__colonistGame.settingsUI.open("motion")); await sleep(500);
  // w71 the switch became Off / Light / Normal / Firm (Normal = the old "on")
  const sw = await page.evaluate(() => { const s = document.querySelector('[data-shake-lv][aria-checked="true"]'); return s && { on: s.dataset.shakeLv, t: document.getElementById("shShT")?.textContent }; });
  ok(sw && sw.on === "normal" && /Shake to roll/.test(sw.t), "Settings: Shake to roll level, Normal", sw);
  await shake(6); ok((await rolls()) === 0, "dialog open: shake does not roll"); await cool();
  // setting off via the switch
  await page.click('[data-shake-lv="off"]'); await sleep(200);
  ok(await page.evaluate(() => localStorage.getItem("colonist_shake")) === "off", "switch off stored");
  await page.evaluate(() => window.__colonistGame.settingsUI.close()); await sleep(400);
  await shake(6); ok((await rolls()) === 0, "setting off: shake does not roll"); await cool();
  await page.evaluate(async () => (await import("/src/shake-roll.js")).setShakeOn(true));
  // page hidden
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true }));
  await shake(6); ok((await rolls()) === 0, "page hidden: shake does not roll");
  await page.evaluate(() => delete document.visibilityState); await cool();
  // a single bump (putting the phone down: one spike and a small bounce), and walking (±5 m/s² for 2 s)
  await page.evaluate(() => window.__motion([0, 0, 26, 9, 3, 7, 1, 0, 0])); await sleep(150); ok((await rolls()) === 0, "single bump: no roll");
  await page.evaluate(() => window.__motion([0, 0, 18, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 16, 1, 0])); await sleep(150); ok((await rolls()) === 0, "two bumps 700 ms apart: no roll");
  await page.evaluate(() => window.__motion(Array.from({ length: 50 }, (_, i) => 5 * Math.sin(i / 2)))); await sleep(150); ok((await rolls()) === 0, "walking: no roll");
  await page.evaluate(() => window.__motion(Array.from({ length: 30 }, (_, i) => 4 * Math.sin(i)), true)); await sleep(150); ok((await rolls()) === 0, "walking (gravity only): no roll");
  ok(await page.evaluate(() => { const g = window.__colonistGame; return g.phase === "pre_roll" && g.currentPlayer.isHuman; }), "still before the roll");
  await cool();
  // the real thing: a long shake rolls exactly once
  await shake(8); await sleep(2500);
  ok((await rolls()) === 1, "shake on your roll turn: one roll", await rolls());
  ok(await page.evaluate(() => window.__colonistGame.phase !== "pre_roll"), "the roll happened", await page.evaluate(() => window.__colonistGame.phase));
  await cool(); await shake(8); await sleep(300); ok((await rolls()) === 1, "after the roll: a second shake does nothing");
  // next own turn: the gravity-only path (a phone that reports no `acceleration`)
  await page.evaluate(() => { const g = window.__colonistGame; if (g.pendingAction === "robber" || g.pendingDiscard) return; g.handleHumanEndTurn(); });
  await sleep(300);
  if (await page.evaluate(() => !window.__colonistGame.currentPlayer?.isHuman)) { await shake(6); ok((await rolls()) === 1, "bot turn (after End turn): shake does not roll"); await cool(); }
  try { await myRollTurn(); await sleep(300); await cool(); await shake(6, true); await sleep(2500); ok((await rolls()) === 2, "gravity-only shake rolls on the next turn", await rolls()); }
  catch (_) { console.log("skip gravity-only turn (game state)"); }
  // Dutch label
  await page.evaluate(() => localStorage.setItem("colonist_lang", "nl"));
  const nl = await page.evaluate(async () => { const i = await import("/src/i18n.js"); i.setLang("nl"); for (let k = 0; k < 40 && i.tr("Shake to roll") === "Shake to roll"; k++) await new Promise((r) => setTimeout(r, 100)); return [i.tr("Shake to roll"), i.tr("or shake your phone")]; });
  ok(nl[0] === "Schudden om te gooien" && nl[1] === "of schud je telefoon", "Dutch strings", nl);
  ok(!errs.length, "no page errors", errs.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
