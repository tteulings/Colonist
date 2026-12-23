// w71 full haptic controls, the browser:   node tests/haptics-w71.js PORT   (server: node tests/serve.mjs . PORT)
// Phone 412x923, touch, Pixel UA; 60 Hz synthetic devicemotion; navigator.vibrate stubbed (every pattern is recorded).
//  Classic: your turn starts -> a buzz; a shake rolls (and buzzes); in the main phase the flip-and-back gesture shows "Ending your turn…" with
//  Cancel and buzzes; Cancel keeps the turn; a second flip ends it after 1.5 s; the flip does nothing while something is pending (a piece
//  picked to place, an offer to answer), on a bot's turn, or with the setting off; a walk / a tilt to show the screen does not end the turn.
//  Shake levels: Firm ignores an 11 m/s² shake that Normal rolls. Vibration off: no vibrate call at all.
//  Settings: the level (Off / Light / Normal / Firm), the test meter (a shake reads "That shake would roll", buzzes, and does not roll),
//  End turn with a gesture, Vibration; Dutch labels.
//  Events: a card stolen from you, the robber on your tile, an offer to you, the end of the game buzz with their patterns.
//  Rush: the flip says "Marking you as done…" and, after 1.5 s, you are Done (Ready); Cancel keeps you not ready.
const { chromium } = require("playwright");
const port = +process.argv[2] || 8971, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks++; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 412, height: 923 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "en-US",
    userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_lang: "en", colonist_review_auto: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.palette": "light", "colonist.paletteAuto": "off", "colonist.chipHint": "1", colonist_shake_hint: "9", colonist_shake_debug: "1" })) localStorage.setItem(k, v);
    let a = 2071; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    window.__vib = []; Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, value: function (p) { window.__vib.push(JSON.stringify(Array.isArray(p) ? p : [p])); return true; } });
  });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 }); await sleep(400);
  await page.evaluate(() => {
    const g = window.__colonistGame; window.__rolls = 0;
    const orig = g._humanRollNow.bind(g); g._humanRollNow = function (p) { window.__rolls++; return orig(p); };
    const G = 9.81, W = (f) => 2 * Math.PI * f, ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))), sm = (x) => x * x * (3 - 2 * x);
    window.__play = async (fn, dur) => { const t0 = performance.now(); let t;
      while ((t = (performance.now() - t0) / 1000) < dur) { const { lin, ax = 0.5 } = fn(t), gv = [0, G * Math.sin(ax), G * Math.cos(ax)];
        const inc = { x: lin[0] + gv[0], y: lin[1] + gv[1], z: lin[2] + gv[2] };
        window.dispatchEvent(new DeviceMotionEvent("devicemotion", { acceleration: { x: lin[0], y: lin[1], z: lin[2] }, accelerationIncludingGravity: inc, interval: 16 }));
        await new Promise((r) => setTimeout(r, 16)); } };
    window.__M = {
      still: () => ({ lin: [0, 0, 0] }),
      wrist: (t) => ({ lin: [14 * Math.sin(W(3) * t), 6 * Math.sin(W(6) * t), 7 * Math.cos(W(3) * t)], ax: 0.5 + 0.5 * Math.sin(W(3) * t) }),
      soft11: (t) => ({ lin: [11 * Math.sin(W(3) * t), 0, 5.5 * Math.cos(W(3) * t)], ax: 0.5 + 0.3 * Math.sin(W(3) * t) }),
      walk: (t) => ({ lin: [0.8 * Math.sin(W(1) * t), 1.5 * Math.sin(W(1) * t + 1), 6 * Math.sin(W(2) * t)], ax: 0.5 + 0.15 * Math.sin(W(1) * t) }),
      show: (t) => ({ lin: [0, 0, 0], ax: 0.5 + 1.1 * (sm(ramp(t, 0.5, 0.9)) - sm(ramp(t, 1.8, 2.2))) }),
      flip: (t) => ({ lin: [0, 0, 0], ax: 0.5 + Math.PI * (sm(ramp(t, 0.5, 0.8)) - sm(ramp(t, 1.05, 1.35))) }),
    };
  });
  const play = (name, dur) => page.evaluate(([n, d]) => window.__play(window.__M[n], d), [name, dur]);
  const rolls = () => page.evaluate(() => window.__rolls);
  const vib = () => page.evaluate(() => window.__vib.slice());
  const clearVib = () => page.evaluate(() => { window.__vib.length = 0; });
  const SR = (fn, ...a) => page.evaluate(async ([f, a]) => (await import("/src/shake-roll.js"))[f](...a), [fn, a]);
  const toastTx = () => page.evaluate(() => document.querySelector(".sh-toast.gesture-end .sh-toast-tx")?.textContent || "");
  const st = () => page.evaluate(() => { const g = window.__colonistGame; return { human: !!g.currentPlayer?.isHuman, phase: g.phase, serial: g.turnSerial, setup: !!g.setupPhase }; });
  const flipNoEnd = async (why) => { const s0 = await st(); await play("still", 0.4); await play("flip", 1.6); await sleep(1800); const s1 = await st(); ok(!(await toastTx()) && s1.serial === s0.serial && s1.human, why, { toast: await toastTx(), s0, s1 }); };
  // resolve whatever the human must answer (discard, robber, steal) with the first legal action
  const settle = () => page.evaluate(async () => { const g = window.__colonistGame, me = g._me();
    for (let i = 0; i < 8; i++) { const pr = g.api.promptFor(me.id); if (!pr || !["discard", "moveRobber", "steal"].includes(pr.kind)) break;
      const a = g.api.enumerate(me.id, { max: 3 })[0]; if (!a) break; g.api.act(a); await new Promise((r) => setTimeout(r, 250)); } g.render(); });

  ok(!(await SR("flipEndOn")) && await SR("shakeLevel") === "normal", "defaults: the gesture off, shake Normal (Android)");
  // settings stored: shake Normal, the gesture on
  await page.evaluate(() => { localStorage.setItem("colonist_shake", "normal"); localStorage.setItem("colonist_flip_end", "on"); });
  ok(await SR("shakeLevel") === "normal" && await SR("flipEndOn"), "levels read: Normal, gesture on");
  if (!process.env.RUSH_ONLY) { // RUSH_ONLY=1: only the Rush part (debugging)
  await page.evaluate(() => window.__colonistGame.startNewGame({ mode: "classic", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" })); await sleep(800);
  await page.evaluate(async () => { const g = window.__colonistGame; g.speedRange.value = "100"; g.speedRange.dispatchEvent(new Event("change")); const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 120000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { const e = g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id; g._commitSetup(p, { type: "road", id: e }); } }
    await new Promise((r) => setTimeout(r, 100)); } g.onboarding?.closeTips?.(); g._hideTip?.(); });
  const myRollTurn = () => page.waitForFunction(() => { const g = window.__colonistGame, b = g.rollDiceBtn; return g.currentPlayer?.isHuman && g.phase === "pre_roll" && !g.setupPhase && b.style.display !== "none" && !b.disabled; }, null, { timeout: 180000 });
  const mainReady = async () => { for (let i = 0; i < 60; i++) { await settle(); if (await SR("endBlock") === "") return true; await sleep(250); } return false; };

  // ── bot turn: a flip does nothing ──
  for (let i = 0; i < 200; i++) { const s = await st(); if (!s.setup && !s.human) break; if (s.human && s.phase === "pre_roll") break; await sleep(50); }
  if (!(await st()).human) { await play("still", 0.4); await play("flip", 1.6); await sleep(300); ok(!(await toastTx()), "bot turn: the flip shows nothing"); }

  // ── your turn: the buzz, then a shake rolls ──
  await clearVib();
  await myRollTurn(); await sleep(600);
  ok((await vib()).includes("[40]"), "your turn starts: a buzz [40]", await vib());
  ok(/End turn not shown|pending/.test(await SR("endBlock")), "before the roll the gesture cannot end the turn", await SR("endBlock"));
  await flipNoEnd("before the roll: the flip does nothing");
  // Firm: an 11 m/s² shake does not roll; Normal: it does
  await SR("setShakeLevel", "firm"); await sleep(1700);
  await play("soft11", 1.2); await sleep(400);
  ok((await rolls()) === 0, "Firm: an 11 m/s² shake does not roll");
  await SR("setShakeLevel", "normal"); await sleep(1700); await clearVib();
  await play("soft11", 1.2); await sleep(2200);
  ok((await rolls()) === 1, "Normal: the same shake rolls", await rolls());
  ok((await vib()).includes("[30]"), "the shake's roll buzzes [30]", await vib());

  // ── main phase: pending blocks, Cancel keeps the turn, the second flip ends it ──
  ok(await mainReady(), "after the roll End turn is open to the gesture", await SR("endBlock"));
  await page.evaluate(() => { const g = window.__colonistGame; g.pendingAction = "road"; });
  ok(/pending: road/.test(await SR("endBlock")), "a piece picked to place blocks the gesture", await SR("endBlock"));
  await flipNoEnd("a road picked: the flip does not end the turn");
  await page.evaluate(() => { const g = window.__colonistGame; g.pendingAction = null; g.render(); });
  await page.evaluate(() => { const g = window.__colonistGame; g.__pit = g.pendingIncomingTrade; g.pendingIncomingTrade = { id: "w71-fake" }; });
  ok(/offer to answer/.test(await SR("endBlock")), "an offer to answer blocks the gesture", await SR("endBlock"));
  await page.evaluate(() => { const g = window.__colonistGame; g.pendingIncomingTrade = g.__pit || null; });
  await play("walk", 2); await play("show", 2.6); await sleep(300);
  ok(!(await toastTx()), "walking, then tilting the screen to a friend and back: no end turn");
  await clearVib();
  const s0 = await st();
  await play("still", 0.4); await play("flip", 1.4); await sleep(100);
  ok(await toastTx() === "Ending your turn…", "the flip: a toast 'Ending your turn…'", await toastTx());
  ok(await page.evaluate(() => document.querySelector(".sh-toast.gesture-end .sh-toast-act")?.textContent) === "Cancel", "with Cancel");
  ok((await vib()).includes("[30,60,30]"), "the gesture buzzes [30,60,30]", await vib());
  await page.click(".sh-toast.gesture-end .sh-toast-act"); await sleep(2000);
  let s1 = await st();
  ok(s1.human && s1.serial === s0.serial && s1.phase === "main", "Cancel: still your turn", s1);
  ok((await vib()).includes("[12]"), "Cancel buzzes [12]");
  await play("still", 0.4); await play("flip", 1.4); await sleep(600);
  ok((await st()).human, "0.6 s into the countdown: still your turn");
  await sleep(1400);
  s1 = await st();
  ok(s1.serial !== s0.serial || !s1.human, "1.5 s later the turn has ended", s1);

  // ── Settings: the rows, the meter, Dutch ──
  await myRollTurn(); await sleep(400);
  const r0 = await rolls();
  await page.evaluate(() => window.__colonistGame.settingsUI.open("motion")); await sleep(600);
  const rowsS = await page.evaluate(() => ({ lv: [...document.querySelectorAll("[data-shake-lv]")].map((b) => `${b.dataset.shakeLv}:${b.textContent}:${b.getAttribute("aria-checked")}`),
    flip: document.querySelector("[data-flip-end]")?.getAttribute("aria-checked"), 
    meter: !!document.querySelector("[data-motion-test]:not([hidden]) .sh-meter"), msg: document.querySelector("[data-meter-tx]")?.textContent,
    lvName: document.querySelector("[data-meter-lv]")?.textContent, ftry: document.querySelector("[data-flip-test]:not([hidden]) [data-flip-tx]")?.textContent,
    head: document.getElementById("shMoveH")?.textContent, inGroup: !!document.querySelector(".sh-group-move #shShT") && !!document.querySelector(".sh-group-move #shFlT"),
    sub: document.querySelector("#shFlT small")?.innerHTML, fill: getComputedStyle(document.querySelector("[data-meter-fill]")).backgroundColor }));
  ok(rowsS.lv.join("|") === "off:Off:false|light:Light:false|normal:Normal:true|firm:Firm:false", "Settings: Off / Light / Normal / Firm, Normal on", rowsS.lv);
  ok(rowsS.flip === "true" && rowsS.meter && rowsS.msg === "Shake now to test", "the gesture switch, the meter", rowsS);
  ok(rowsS.head === "Gestures" && rowsS.inGroup, "the rows sit under 'Gestures'", rowsS.head);
  ok(rowsS.lvName === "Normal" && rowsS.ftry === "Try it: flip now", "the marker names the level; the gesture has its try-it line", rowsS);
  ok(/^Turn your phone face down and back to end your turn\.<br>You have 1\.5 s to undo it\. Only works when nothing is left to do\.$/.test(rowsS.sub || ""), "the gesture's two lines, no Rush detail", rowsS.sub);
  await clearVib();
  await play("wrist", 1.2); await sleep(300);
  const meterNow = await page.evaluate(() => { const f = document.querySelector("[data-meter-fill]"), ic = document.querySelector("[data-motion-test] .sh-mt-ic");
    return { msg: document.querySelector("[data-meter-tx]")?.textContent, w: parseFloat(f?.style.width) || 0, over: f.classList.contains("over"), check: getComputedStyle(ic).display !== "none", fill: getComputedStyle(f).backgroundColor }; });
  ok(meterNow.msg === "That shake would roll" && meterNow.w > 30, "the meter: 'That shake would roll', the bar moves", meterNow);
  ok(meterNow.over && meterNow.check && meterNow.fill !== rowsS.fill, "past the marker: the fill turns green, a check shows", { before: rowsS.fill, after: meterNow.fill });
  ok((await vib()).includes("[30]"), "the meter's hit buzzes");
  ok((await rolls()) === r0, "the meter's shake does not roll (Settings covers the game)");
  await play("still", 0.4); await play("flip", 1.4); await sleep(200);
  ok(await page.evaluate(() => document.querySelector("[data-flip-tx]")?.textContent) === "That flip would end your turn", "the try-it line: 'That flip would end your turn'");
  ok(!(await toastTx()), "and the flip in Settings ends nothing");
  // level Off hides the meter, the gesture off its try-it line
  await page.click('[data-shake-lv="off"]'); await sleep(200);
  await page.click("[data-flip-end]"); await sleep(200);
  ok(await page.evaluate(() => localStorage.getItem("colonist_shake") === "off" && localStorage.getItem("colonist_flip_end") === "off" && document.querySelector("[data-motion-test]").hidden && document.querySelector("[data-flip-test]").hidden), "Off + gesture off: stored, the meter and the try-it line hidden");
  await page.click('[data-shake-lv="normal"]'); await sleep(200); await page.click("[data-flip-end]"); await sleep(200);
  // Vibration off: no buzz at all
  await page.click(".sh-settings .st-close"); await sleep(300); // w85 Vibration has its own row on the main page
  ok(await page.evaluate(() => document.querySelector("[data-haptics]")?.getAttribute("aria-checked")) === "true", "Vibration is on");
  await page.click("[data-haptics]"); await sleep(200);
  ok(await page.evaluate(() => localStorage.getItem("colonist_haptics")) === "off", "Vibration off stored");
  await page.evaluate(() => window.__colonistGame.settingsUI.close()); await sleep(500);
  await clearVib();
  await play("wrist", 1.2); await sleep(2200);
  ok((await rolls()) === r0 + 1, "the shake rolls with Vibration off");
  ok((await vib()).length === 0, "... and nothing vibrated", await vib());
  await page.evaluate(async () => (await import("/src/haptics.js")).setHapticsOn(true));

  // ── the events: stolen from you, the robber on your tile, an offer to you ──
  await clearVib();
  await page.evaluate(() => { const g = window.__colonistGame, me = g._me(), bot = g.players.find((p) => !p.isHuman);
    g.events.emit({ type: "stole", seat: bot.id, victim: me.id, res: "wood" }); });
  await sleep(500);
  await page.evaluate(() => { const g = window.__colonistGame, me = g._me(), bot = g.players.find((p) => !p.isHuman);
    const hex = g.geometry.hexes.find((h) => h.nodes.some((n) => g.geometry.nodes[n].owner === me.id));
    g.events.emit({ type: "robberMoved", seat: bot.id, hex: hex.id, pirate: false }); });
  const v1 = await vib();
  ok(v1.filter((x) => x === "[70,80,70]").length === 2, "stolen from you / the robber on your tile: [70,80,70] (a double)", v1);
  await page.evaluate(() => { const g = window.__colonistGame; g.__pit = g.pendingIncomingTrade; g.pendingIncomingTrade = { id: "w71-offer" }; }); await sleep(600);
  await page.evaluate(() => { const g = window.__colonistGame; g.pendingIncomingTrade = g.__pit || null; });
  ok((await vib()).includes("[25,60,25,60,25]"), "an offer to you buzzes [25,60,25,60,25]", await vib());

  // ── Dutch ──
  await page.evaluate(() => localStorage.setItem("colonist_lang", "nl"));
  const nl = await page.evaluate(async () => { const i = await import("/src/i18n.js"); i.setLang("nl"); for (let k = 0; k < 40 && i.tr("Vibration") === "Vibration"; k++) await new Promise((r) => setTimeout(r, 100));
    return ["Shake to roll", "End turn with a gesture", "Vibration", "Ending your turn…", "Shake now to test", "Firm", "Motion & vibration", "That shake would roll", "Try it: flip now", "That flip would end your turn"].map((s) => i.tr(s)); });
  ok(nl.join("|") === "Schudden om te gooien|Beurt beëindigen met gebaar|Trillen|Je beurt wordt beëindigd…|Schud nu om te testen|Stevig|Beweging & trillen|Die schudbeweging zou gooien|Probeer het: draai nu|Die draai zou je beurt beëindigen", "Dutch strings", nl);
  await page.evaluate(() => window.__colonistGame.settingsUI.open("motion")); await sleep(600);
  ok(await page.evaluate(() => [...document.querySelectorAll("[data-shake-lv]")].map((b) => b.textContent).join("|")) === "Uit|Zacht|Normaal|Stevig", "NL: Uit / Zacht / Normaal / Stevig");
  const nlRows = await page.evaluate(() => ({ lv: document.querySelector("[data-meter-lv]")?.textContent, sub: document.querySelector("#shFlT small")?.innerText, head: document.getElementById("shMoveH")?.textContent }));
  ok(nlRows.lv === "Normaal" && nlRows.head === "Gebaren" && /^Draai je telefoon met het scherm naar beneden en weer terug om je beurt te beëindigen\.\s*Je hebt 1,5 s om het ongedaan te maken\. Werkt alleen als je niets meer hoeft te doen\.$/.test(nlRows.sub || ""), "NL: the marker says Normaal, the header and the gesture's two lines", nlRows);
  await page.evaluate(() => window.__colonistGame.settingsUI.close()); await sleep(300);
  await page.evaluate(async () => { localStorage.setItem("colonist_lang", "en"); (await import("/src/i18n.js")).setLang("en"); }); await sleep(300);

  } // RUSH_ONLY
  // ── Rush: Done ──
  await page.evaluate(() => window.__colonistGame.startNewGame({ mode: "rush", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" })); await sleep(800);
  await page.evaluate(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 120000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { const e = g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id; g._commitSetup(p, { type: "road", id: e }); } }
    await new Promise((r) => setTimeout(r, 100)); } g.onboarding?.closeTips?.(); g._hideTip?.(); });
  // the bots' offers to you come at random moments: none during this part (an offer showing blocks the gesture: tested in Classic)
  await page.evaluate(() => { const g = window.__colonistGame; g.__offer = g._rushOfferToHuman; g._rushOfferToHuman = () => false; g.rush.offers = []; g._renderRushOffers?.(); });
  const rushReady = () => page.evaluate(() => { const g = window.__colonistGame; return g.rush.ready.includes(g._me().id); });
  let open = false;
  for (let i = 0; i < 120 && !open; i++) { await settle(); await page.evaluate(() => { const g = window.__colonistGame; if (g.rush.offers.length) g.rush.offers = []; g._renderRushOffers?.(); }); open = (await SR("endBlock")) === "" && !(await rushReady()); if (!open) await sleep(250); }
  ok(open, "Rush: Done is open to the gesture", await SR("endBlock"));
  await play("still", 0.4); await play("flip", 1.4); await sleep(100);
  ok(await toastTx() === "Marking you as done…", "Rush: the flip says 'Marking you as done…'", { toast: await toastTx(), dbg: await page.evaluate(() => document.querySelector(".shake-debug")?.textContent), why: await SR("endBlock") });
  await page.click(".sh-toast.gesture-end .sh-toast-act"); await sleep(1900);
  ok(!(await rushReady()), "Rush: Cancel keeps you not ready");
  open = false;
  for (let i = 0; i < 60 && !open; i++) { await settle(); await page.evaluate(() => { const g = window.__colonistGame; if (g.rush.offers.length) g.rush.offers = []; }); open = (await SR("endBlock")) === "" && !(await rushReady()); if (!open) await sleep(250); }
  const roll0 = await page.evaluate(() => window.__colonistGame.rush.rollNo);
  await play("still", 0.4); await play("flip", 1.4); await sleep(1700);
  const rr = await page.evaluate(() => { const g = window.__colonistGame; return { ready: g.rush.ready.includes(g._me().id), rollNo: g.rush.rollNo }; });
  ok(rr.ready || rr.rollNo > roll0, "Rush: 1.5 s later you are Done (or the dice already rolled)", { ...rr, roll0 });

  // ── the end of the game ──
  await clearVib();
  await page.evaluate(() => { const g = window.__colonistGame; g.events.emit({ type: "won", seat: g.players.find((p) => !p.isHuman).id, points: 10 }); }); await sleep(200);
  ok((await vib()).includes("[250]"), "someone else wins: [250]", await vib());

  ok(!errs.length, "no page errors", errs.slice(0, 3));
  console.log(`\n${checks - fails}/${checks} checks passed`);
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error(e); process.exit(2); });
