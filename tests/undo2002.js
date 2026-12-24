// v2.00.2 Settings > Game > Undo: "8 seconds" (default) or "Always" (every build of this turn, last first, until something new happens).
//  A: texts, EN and NL; the choice is stored; the default is the 8 s and works exactly as before (one Undo, a timer, no stack)
//  B: Undo always: a road, a settlement and a city in one turn, undone in order: the saved game state (serializeState + the public card tracker + the
//     statistics log, without its clock) is exactly the one before each build; the Undo pill counts the builds; resources, pieces, awards, bank come back
//  C: the stack goes at a roll, a development card bought, a steal, a bank trade, a trade with a bot, End turn (and not at a benign tap such as opening Build)
//  D: set-up: the settlement can be taken back until the road is down (exact state), also with Undo always
//  E: the review recording drops the undone builds (they are not decisions), Rush and the 5-6 player build window keep the 8 s
//  F: Seafarers: build + ship move undone in order, exact state
//   node tests/undo2002.js [PORT]    env SHOTS=dir writes the two screenshots (412x923, dsf 2, NL, night)
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path"); const http = require("http");
const { humanStepFn } = require("./tlib-human.js");
const port = +process.argv[2] || 9202, SHOTS = process.env.SHOTS || "", ROOT = path.resolve(__dirname, "..");
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)).slice(0, 400) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; fs.readFile(path.join(ROOT, u), (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": T[path.extname(u)] || "application/octet-stream", "Cache-Control": "no-store" }); r.end(d); }); }).listen(port);

async function openGame(browser, { lang = "en", palette = "light", sea = false, stopAt = "main" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 923 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(({ lang, palette }) => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1");
    localStorage.setItem("colonist.theme", "A"); localStorage.setItem("colonist.palette", palette); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_lang", lang); localStorage.setItem("colonist_review_auto", "off");
    let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, { lang, palette });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
  await page.locator(".hm-start").waitFor({ timeout: 10000 });
  if (sea) await page.evaluate(() => window.__colonistGame.startNewGame({ mode: "classic", board: "seafarers", map: "beginner", numBots: 3, winPoints: 14, botStyleMode: "all", allPreset: "intermediate" }));
  else await page.locator(".hm-start").tap();
  await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
  await page.evaluate(humanStepFn);
  for (let i = 0; i < 600; i++) {
    const stop = await page.evaluate((stopAt) => { const g = window.__colonistGame, h = g.currentPlayer; if (!h?.isHuman) return false;
      if (stopAt === "setup") return g.setupPhase && g.setupAction === "settlement";
      return !g.setupPhase && g.phase === "main" && !g._robberInProgress() && !g.pendingDiscard && !g.devPick && !g.robberVictimOptions?.length; }, stopAt);
    if (stop) break;
    if (stopAt === "setup" && !(await page.evaluate(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && g.setupPhase && g.setupAction === "road"; }))) { await sleep(60); continue; } // set-up: wait for the bots, only finish the road of the person
    await page.evaluate(() => window.__humanStep()); await sleep(40);
  }
  await sleep(300);
  return { ctx, page, errors };
}

/** In-page helpers, installed on window.__u */
const LIB = () => {
  const g = window.__colonistGame, R = ["wood", "brick", "sheep", "wheat", "ore"];
  const me = () => g.players.find((p) => p.isHuman);
  const U = window.__u = {
    me,
    rich() { const m = me(); R.forEach((r) => { g.bank[r] += 20; m.resources[r] += 8; g.bank[r] -= 8; }); g._aiTrkNote?.(m, Object.fromEntries(R.map((r) => [r, 8])), 1); g.render(); },
    ser() {
      g._aiTrk(); // w65 the public card tracker is made when first asked for, and the saved state holds it: make it before, not in between two readings
      const s = JSON.parse(JSON.stringify(g.serializeState()));
      if (s.stats) delete s.stats.ms;
      const t = g._aiTrk();
      return JSON.stringify({ s, est: t.est, lb: t.lb });
    },
    build(type) {
      const m = me(), S = g.api.spots(m.id, { free: false }), id = [...S[type]][0];
      if (id == null) return null;
      return g._commitBuild(m, { type, id }) ? id : null;
    },
    roadUntilSettlement() { let n = 0; while (!g.api.spots(me().id, { free: false }).settlement.size && n++ < 6) if (U.build("road") == null) break; return n; },
    state() { const u = g.undoState; return { kind: u?.kind, type: u?.type, ms: u?.ms ?? null, stack: g.undoStack.length, timer: !!g._undoTimer }; },
    hand() { return { ...me().resources }; },
  };
  return true;
};

(async () => {
  const browser = await chromium.launch();
  // ── A + B + C + E: one Classic game, main phase of the human ──
  {
    const { ctx, page, errors } = await openGame(browser, { lang: "en" });
    await page.evaluate(LIB);
    // A: texts and default
    ok(await page.evaluate(() => window.__colonistGame.undoMode === "timed"), "A default is the 8 seconds");
    await page.evaluate(() => window.__colonistGame.settingsUI.open("play")); await sleep(700);
    const en = await page.evaluate(() => document.querySelector("#undoModeRow")?.textContent.replace(/\s+/g, " ").trim());
    ok(/^Undo 8 seconds\s*Always Take a build back for 8 seconds\.$/i.test(en || ""), "A EN row text", en);
    await page.evaluate(() => window.__colonistGame.settingsUI.close()); await sleep(300);
    // A: default behaviour: one Undo with a timer, no stack
    await page.evaluate(() => { const U = window.__u; U.rich(); window.__s0 = U.ser(); U.build("road"); window.__s1 = U.ser(); window.__h1 = U.hand(); window.__r1 = U.me().roads.size; U.build("road"); });
    let st = await page.evaluate(() => window.__u.state());
    ok(st.kind === "build" && st.ms === 8000 && st.stack === 0 && st.timer, "A default: the last build has the 8 s timer and nothing is stacked", st);
    await page.evaluate(() => window.__colonistGame.undoLast());
    st = await page.evaluate(() => window.__u.state());
    ok(st.kind === undefined, "A default: after Undo nothing older is offered", st);
    ok(await page.evaluate(() => { const U = window.__u, g = window.__colonistGame; return JSON.stringify(U.hand()) === JSON.stringify(window.__h1) && U.me().roads.size === window.__r1; }), "A default: the undo of the 2nd road gives its cards and piece back");
    await page.evaluate(() => { const g = window.__colonistGame; g._dropUndo(); });

    // B: Undo always
    await page.evaluate(() => window.__colonistGame._setUndoMode("always"));
    ok(await page.evaluate(() => localStorage.getItem("colonist.undoMode") === "always" && window.__colonistGame._undoAlways()), "B the choice is stored and on");
    const hand0 = await page.evaluate(() => window.__u.hand());
    const seq = await page.evaluate(() => {
      const U = window.__u, g = window.__colonistGame, out = { snaps: [U.ser()], types: [] }, keepBank = { ...g.bank };
      out.bank0 = keepBank; out.pieces0 = { r: U.me().roads.size, s: U.me().settlements.size, c: U.me().cities.size }; out.vp0 = U.me().victoryPoints;
      const one = (t) => { if (U.build(t) == null) { out.err = t; return; } out.snaps.push(U.ser()); out.types.push(t); };
      one("road");
      for (let i = 0; i < 6 && !g.api.spots(U.me().id, { free: false }).settlement.size; i++) one("road");
      one("settlement"); one("city");
      out.after = { r: U.me().roads.size, s: U.me().settlements.size, c: U.me().cities.size, vp: U.me().victoryPoints }; out.state = U.state();
      return out;
    });
    const N = seq.types.length;
    ok(!seq.err && N >= 3, "B road(s), settlement and city built in one turn", seq.types);
    ok(seq.state.stack === N - 1 && seq.state.ms === 0 && !seq.state.timer, "B all of them stay on the stack, no timer", seq.state);
    const toast = await page.evaluate(() => { const t = document.querySelector("#undoToast"); return { hidden: t?.hidden, text: t?.innerText.replace(/\s+/g, " ").trim(), n: t?.querySelector(".ut-n")?.textContent }; });
    ok(toast.hidden === false && /Undo/.test(toast.text) && +toast.n === N, "B the Undo pill shows the number of builds", toast);
    await sleep(8600); // the old 8 s would have run out
    ok(await page.evaluate(() => !!window.__colonistGame.undoState), "B still there after more than 8 seconds");
    if (SHOTS) {
      await page.evaluate(() => window.__colonistGame.render()); await sleep(300);
      await page.screenshot({ path: path.join(SHOTS, "undo-dock-en.png") });
    }
    // an in-between benign tap (the Build tray, a piece picker) keeps the stack
    await page.evaluate(() => { const g = window.__colonistGame; g.openBuildTray?.(true); g.closeTray?.(); g.setPendingAction?.("road"); g.cancelPlacement?.(); });
    ok(await page.evaluate(() => window.__colonistGame.undoStack.length) === N - 1, "B opening Build / picking a piece keeps the stack");
    // undo all in reverse, exact equality at every step
    const eq = [];
    for (let i = N - 1; i >= 0; i--) {
      await page.evaluate(() => window.__colonistGame.undoLast());
      eq.push(await page.evaluate((want) => window.__u.ser() === want, seq.snaps[i]));
    }
    ok(eq.every(Boolean), `B ${eq.length} undos in order: the state is exactly the one before each build`, eq);
    ok(await page.evaluate(() => !window.__colonistGame.undoState && window.__colonistGame.undoStack.length === 0), "B nothing left to undo");
    const back = await page.evaluate(() => ({ hand: window.__u.hand(), bank: { ...window.__colonistGame.bank }, r: window.__u.me().roads.size, s: window.__u.me().settlements.size, c: window.__u.me().cities.size, vp: window.__u.me().victoryPoints }));
    ok(JSON.stringify(back.hand) === JSON.stringify(hand0) && JSON.stringify(back.bank) === JSON.stringify(seq.bank0) && back.r === seq.pieces0.r && back.s === seq.pieces0.s && back.c === seq.pieces0.c && back.vp === seq.vp0, "B hand, bank, pieces and points are back", back);

    // E: the review recording
    const rv = await page.evaluate(async () => {
      const U = window.__u, g = window.__colonistGame, n = () => g._rv?.recs.filter((r) => r.k === "build").length ?? -1;
      const out = { on: g._rvOn(), n0: n() };
      U.build("road"); out.n1 = n(); U.build("road"); out.n2 = n();
      g.undoLast(); out.n3 = n(); g.undoLast(); out.n4 = n();
      return out;
    });
    ok(rv.on && rv.n1 === rv.n0 + 1 && rv.n2 === rv.n0 + 2 && rv.n3 === rv.n0 + 1 && rv.n4 === rv.n0, "E two builds recorded as decisions, both gone after the two undos (not scored)", rv);
    // E: Rush and 5-6 players keep the 8 s
    const modes = await page.evaluate(() => { const g = window.__colonistGame, a = g._undoAlways(); g.rush = {}; const b = g._undoAlways(); g.rush = null; g.sbp = {}; const c = g._undoAlways(); g.sbp = null; return [a, b, c]; });
    ok(JSON.stringify(modes) === "[true,false,false]", "E Undo always is off in Rush and in the 5-6 player build window", modes);

    // C: barriers
    const barrier = async (name, js) => {
      const r = await page.evaluate((js) => { const U = window.__u, g = window.__colonistGame; U.rich(); U.build("road"); U.build("road"); const before = U.state(); try { (new Function("U", "g", js))(U, g); } catch (e) { return { err: String(e) }; } return { before, after: U.state() }; }, js);
      ok(!r.err && r.before.stack === 1 && r.after.kind === undefined && r.after.stack === 0, `C ${name}: the undo is gone`, r);
    };
    await barrier("dice roll", "g.rollDice()");
    await barrier("development card bought", "g._humanBuyDevNow(U.me())");
    await barrier("steal", "const b = g.players.find((p) => !p.isHuman && Object.values(p.resources).some(Boolean)); g.stealFromVictim(U.me(), b.id)");
    await barrier("bank trade", "U.me().resources.wood += 4; g.performBankTrade(U.me(), 'wood', 'ore')");
    await barrier("trade with a bot", "const b = g.players.find((p) => !p.isHuman); b.resources.ore += 1; g._swapCards(U.me(), { wood: 1 }, b, { ore: 1 })");
    await barrier("End turn", "g._humanEndTurnNow(U.me())");
    ok(errors.length === 0, "no page errors", errors.slice(0, 3));
    await ctx.close();
  }

  // ── A (NL) + screenshots ──
  {
    const { ctx, page, errors } = await openGame(browser, { lang: "nl", palette: "night" });
    await page.evaluate(LIB);
    await page.evaluate(() => window.__colonistGame.settingsUI.open("play")); await sleep(700);
    const nl = await page.evaluate(() => document.querySelector("#undoModeRow")?.textContent.replace(/\s+/g, " ").trim());
    ok(/^Herstel 8 seconden\s*Altijd Maak een bouwactie 8 seconden lang ongedaan\.$/i.test(nl || ""), "A NL row text", nl);
    await page.evaluate(() => window.__colonistGame._setUndoMode("always")); await sleep(300);
    const nl2 = await page.evaluate(() => document.querySelector("#undoModeRow")?.textContent.replace(/\s+/g, " ").trim());
    ok(/Altijd Maak bouwacties een voor een ongedaan, de laatste eerst, tot je gooit, ruilt, een kaart koopt of je beurt eindigt\./.test(nl2 || ""), "A NL 'always' line", nl2);
    ok(await page.evaluate(() => { const b = document.querySelector("#undoModeRow [data-um=always]"); return b.getAttribute("aria-checked") === "true" && !b.disabled; }), "A the Always button is checked");
    // a real tap on the buttons
    await page.locator("#undoModeRow [data-um=timed]").tap(); await sleep(200);
    ok(await page.evaluate(() => window.__colonistGame.undoMode === "timed" && !localStorage.getItem("colonist.undoMode")), "A tapping 8 seconden turns it back to the default and stores nothing");
    await page.locator("#undoModeRow [data-um=always]").tap(); await sleep(300);
    ok(await page.evaluate(() => window.__colonistGame.undoMode === "always" && !!localStorage.getItem("colonist.undoMode")), "A tapping Altijd turns it on and stores it");
    if (SHOTS) {
      await page.evaluate(() => document.querySelector("#undoModeRow").scrollIntoView({ block: "center" })); await sleep(400);
      await page.screenshot({ path: path.join(SHOTS, "undo-settings-nl-night.png") });
    }
    await page.evaluate(() => window.__colonistGame.settingsUI.close()); await sleep(400);
    await page.evaluate(() => { const U = window.__u; U.rich(); U.build("road"); U.roadUntilSettlement(); U.build("settlement"); U.build("city"); window.__colonistGame.render(); });
    await sleep(500);
    const toastNl = await page.evaluate(() => { const t = document.querySelector("#undoToast"); return { hidden: t.hidden, aria: t.querySelector("[data-undo]")?.getAttribute("aria-label"), text: t.innerText.replace(/\s+/g, " ").trim() }; });
    ok(!toastNl.hidden && /Herstel/.test(toastNl.text) && /\d/.test(toastNl.text), "A NL the Undo pill says Herstel with the count", toastNl);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "undo-dock-nl-night.png") });
    ok(errors.length === 0, "NL no page errors", errors.slice(0, 3));
    await ctx.close();
  }

  // ── D: set-up ──
  for (const mode of ["timed", "always"]) {
    const { ctx, page, errors } = await openGame(browser, { stopAt: "setup" });
    await page.evaluate(LIB);
    if (mode === "always") await page.evaluate(() => window.__colonistGame._setUndoMode("always"));
    const r = await page.evaluate(async () => {
      const g = window.__colonistGame, U = window.__u, me = U.me(), s0 = U.ser(), n0 = me.settlements.size;
      g._commitSetup(me, { type: "settlement", id: g.getBestInitialSettlementNode(me) });
      const st = U.state(), placed = me.settlements.size - n0;
      await new Promise((r) => setTimeout(r, 8600));
      const still = !!g.undoState; g.undoLast();
      return { st, placed, still, equal: U.ser() === s0, action: g.setupAction, settlements: me.settlements.size - n0 };
    });
    ok(r.st.kind === "setup" && r.st.ms === 0 && r.placed === 1 && r.still && (mode === "timed" || r.equal) && r.action === "settlement" && r.settlements === 0, `D set-up (${mode}): the settlement waits for the road without a limit and goes back exactly`, r);
    ok(errors.length === 0, `D (${mode}) no page errors`, errors.slice(0, 3));
    await ctx.close();
  }

  // ── F: Seafarers ──
  {
    const { ctx, page, errors } = await openGame(browser, { sea: true });
    await page.evaluate(LIB);
    await page.evaluate(() => { window.__colonistGame._setUndoMode("always"); window.__u.rich(); });
    const r = await page.evaluate(() => {
      const U = window.__u, g = window.__colonistGame, snaps = [U.ser()], what = [];
      what.push(U.build("road")); snaps.push(U.ser());
      const m = U.me(); const S = g.api.spots(m.id, { free: false });
      const ship = g.sea && (S.ship || S.edge) ? null : null;
      // a ship: any edge the engine accepts as a ship for this player
      let shipId = null; for (const e of g.geometry.edges) { if (g.sea.canBuildShip(m, e.id, { free: false })) { shipId = e.id; break; } }
      if (shipId != null) { what.push(g._commitBuild(m, { type: "ship", id: shipId })); snaps.push(U.ser()); }
      U.build("road"); snaps.push(U.ser());
      const depth = g.undoStack.length + 1, eq = [];
      for (let i = snaps.length - 2; i >= 0; i--) { g.undoLast(); eq.push(U.ser() === snaps[i]); }
      return { what, depth, eq, shipId };
    });
    ok(r.eq.length >= 2 && r.eq.every(Boolean) && r.depth === r.eq.length, "F Seafarers: builds (road, ship, road) undone in order, exact state", r);
    ok(errors.length === 0, "F no page errors", errors.slice(0, 3));
    await ctx.close();
  }
  await browser.close(); srv.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
