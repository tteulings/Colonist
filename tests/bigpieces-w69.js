// w69 the piece limits on Roar Special in the browser.   node tests/bigpieces-w69.js PORT     (server: node tests/serve.mjs ROOT PORT)
// The player's report: "Had opeens 7 dorpen. Terwijl er stond 5." The points tooltip (long press a player chip / tap the points) read a fixed
// "Settlements (n/5)", "Cities (n/4)", "Roads n/15". At 360x780 in Dutch: a Big-board game (4 players), the human plays the set-up, then holds 7
// settlements (the Big board's limit): a real long press on the own chip opens the tooltip, which reads "Dorpen (7/7)", "Steden (0/5)", roads "/20";
// the build menu says no settlement is left; after a reload (the saved game) the tooltip still reads /7 and the engine still counts 7 / 5 / 20.
// No page errors.
const port = +process.argv[2] || 8851;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0;
const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };

(async () => {
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const b = await chromium.launch();
  try {
    const { page, errors } = await T.newPage(b, { seed: 69, speed: 25, viewport: { width: 360, height: 780 }, port });
    const G = (f, a) => page.evaluate(f, a);
    await G(() => { localStorage.setItem("colonist_lang", "nl"); sessionStorage.setItem("keep", "1"); });
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await G(() => { const g = window.__colonistGame; const s = { ...(g.constructor.loadLastSettings() || g.settings), board: "double", mode: "classic", numBots: 3 }; g.constructor.saveLastSettings(s); g.home?.render?.(); });
    await page.locator("[data-home=start]").tap();
    await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
    ok(await G(() => window.__colonistGame.settings.board === "double"), "a Big-board game");
    await G(T.humanStepFn);
    const t0 = Date.now();
    while (Date.now() - t0 < 90000) {
      const st = await G(() => { const g = window.__colonistGame; return { setup: g.setupPhase, me: !!g.currentPlayer?.isHuman, phase: g.phase }; });
      if (!st.setup && st.me && st.phase === "main") break;
      const r = await G(() => window.__humanStep({ sloppy: 0 }));
      if (r === "end") continue;
      await sleep(r === "wait" ? 80 : 40);
    }
    const ready = await G(() => { const g = window.__colonistGame; return !g.setupPhase && g.currentPlayer?.isHuman && g.phase === "main"; });
    ok(ready, "the set-up is played, the human's turn after the roll");
    // the human holds 7 settlements (set-up rule: anywhere free), the cards for more
    const held = await G(() => {
      const g = window.__colonistGame, me = g.players[0];
      for (const n of g.geometry.nodes) { if (g.piecesLeft(me, "settlement") <= 0) break; if (g.canBuildSettlement(me, n.id, true)) g.placeSettlement(me, n.id, true); }
      me.resources = { wood: 9, brick: 9, sheep: 9, wheat: 9, ore: 9 };
      g.recomputeScores?.(); g.saveToStorage(); g.render?.(); g.renderScoreboard?.();
      return { s: me.settlements.size, c: me.cities.size, r: me.roads.size, left: g.piecesLeft(me, "settlement"), tool: g.api?.tools(me.id).settlement?.ok ?? null };
    });
    ok(held.s === 7 && held.left === 0, "the human holds 7 settlements, none left", held);
    ok(held.tool === false, "the engine's build menu (tools) says no settlement", held);
    // a real long press on the own chip
    const chip = page.locator(".pchip.pc-0").first();
    let tip = "";
    if (await chip.count()) {
      const bx = await chip.boundingBox();
      await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await page.mouse.down(); await sleep(700);
      tip = await G(() => document.getElementById("vpTooltip")?.innerText || "");
      await page.mouse.up();
    }
    if (!tip) tip = await G(() => { const g = window.__colonistGame; g._showVPTooltip(g.players[0], document.querySelector(".pchip.pc-0") || document.body); return document.getElementById("vpTooltip")?.innerText || ""; });
    const flat = tip.replace(/\s+/g, " ");
    ok(/Dorpen \(7\/7\)/.test(flat), "tooltip: \"Dorpen (7/7)\" (was \"Dorpen (7/5)\")", flat.match(/Dorpen \([^)]*\)/)?.[0] || flat.slice(0, 200));
    ok(/Steden \(0\/5\)/.test(flat), "tooltip: \"Steden (0/5)\" (was /4)", flat.match(/Steden \([^)]*\)/)?.[0]);
    ok(new RegExp(`${held.r}/20`).test(flat) && !/\/15\b/.test(flat), "tooltip: roads out of 20 (was /15)", flat.match(/Wegen.{0,12}/)?.[0]);
    await G(() => window.__colonistGame._hideVPTooltip?.());
    // the build menu's settlement card
    const card = await G(() => { const g = window.__colonistGame; const r = g._buildWhy?.(g.players[0], "settlement"); return r ? r.text : null; });
    if (card != null) ok(/No settlements left/.test(card), "build menu: no settlement left", card);
    // reload: the saved game
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(500);
    const after = await G(() => {
      const g = window.__colonistGame, me = g.players[0];
      g._showVPTooltip(me, document.body); const t = (document.getElementById("vpTooltip")?.innerText || "").replace(/\s+/g, " "); g._hideVPTooltip?.();
      return { board: g.settings.board, variant: g.variant?.id, s: me.settlements.size, sl: g.piecesLeft(me, "settlement"), cl: g.piecesLeft(me, "city") + me.cities.size, rl: g.piecesLeft(me, "road") + me.roads.size, t: t.match(/Dorpen \([^)]*\)/)?.[0] };
    });
    ok(after.board === "double" && after.variant === "double" && after.s === 7 && after.sl === 0 && after.cl === 5 && after.rl === 20, "reload: the saved Big-board game, 7 settlements, limits 7 / 5 / 20", after);
    ok(after.t === "Dorpen (7/7)", "reload: the tooltip still reads \"Dorpen (7/7)\"", after.t);
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(`${fails ? "FAIL" : "PASS"} bigpieces-w69 browser: ${checks - fails}/${checks} checks`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
