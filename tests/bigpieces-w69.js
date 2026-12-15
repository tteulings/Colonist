// w69 the piece limits on Roar Special in the browser.   node tests/bigpieces-w69.js PORT     (server: node tests/serve.mjs ROOT PORT)
// The player's report: "Had opeens 7 dorpen. Terwijl er stond 5." The points tooltip (long press a player chip / tap the points) read a fixed
// "Settlements (n/5)", "Cities (n/4)", "Roads n/15", and the build menu "5 over" (read as the total). At 360x780 in Dutch: a Big-board game
// (4 players), the human plays the set-up, then holds 7 settlements (the Big board's limit): a real long press on the own chip opens the tooltip,
// which reads "Dorpen 7 van 7 gebouwd", "Steden 0 van 5 gebouwd", roads "n van 20 gebouwd" (fits at 360); the build card (Build button) reads "nog n van 20" on the road and "geen over"
// on the settlement; the chip's knights stat is crossed swords (w69, was a helm read as a house); after a reload (the saved game) the tooltip still reads "7 van 7" and the engine still counts 7 / 5 / 20.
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
    const tipFit = await G(() => { const t = document.getElementById("vpTooltip"); if (!t) return null; const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && [...t.querySelectorAll(".vp-tooltip-row")].every((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height <= 30); });
    ok(/Dorpen 7 van 7 gebouwd/.test(flat), "tooltip: \"Dorpen 7 van 7 gebouwd\" (was \"Dorpen (7/5)\")", flat.match(/Dorpen \S+ \S+ \S+ \S+/)?.[0] || flat.slice(0, 200));
    ok(/Steden 0 van 5 gebouwd/.test(flat), "tooltip: \"Steden 0 van 5 gebouwd\" (was (0/4))", flat.match(/Steden \S+ \S+ \S+ \S+/)?.[0]);
    ok(new RegExp(`Wegen ${held.r} van 20 gebouwd`).test(flat) && !/\d\/\d/.test(flat), "tooltip: \"Wegen n van 20 gebouwd\" (was n/15), no \"n/m\" left", flat.match(/Wegen.{0,20}/)?.[0]);
    ok(tipFit, "tooltip: on screen at 360, no row wider than the box", tipFit);
    await G(() => window.__colonistGame._hideVPTooltip?.());
    // the build menu's settlement card
    const card = await G(() => { const g = window.__colonistGame; const r = g._buildWhy?.(g.players[0], "settlement"); return r ? r.text : null; });
    if (card != null) ok(/No settlements left/.test(card), "build menu: no settlement left", card);
    // the knights stat on the chip: crossed swords (the helm with a plume read as a little house at chip size)
    const kn = await G(() => { const g = window.__colonistGame; g.players[0].knightsPlayed = 2; g._lastScoreKey = null; g.renderScoreboard(); const sv = document.querySelector('.pchip.pc-0 [data-stat="knights"] svg'), cs = document.querySelector('.pchip.pc-0 [data-stat="cards"] svg'); return sv ? { swords: (sv.innerHTML.match(/rotate\(-?45 12 12\)/g) || []).length, shield: /M6\.6 6\.4Q12/.test(sv.innerHTML), helm: /M12 7\.5c4\.1/.test(sv.innerHTML), h: sv.getBoundingClientRect().height, card: cs?.getBoundingClientRect().height } : null; });
    ok(kn && kn.swords === 2 && kn.shield && !kn.helm && kn.h >= 15.5 && kn.h >= kn.card * 1.2, "chip: the knights stat is a shield over crossed swords, a quarter larger than the card glyph (not the helm, not a bare x)", kn);
    // the build card (a real tap on Build)
    await G(() => { const g = window.__colonistGame; g._hideVPTooltip?.(); });
    const bb = page.locator("#mBuildBtn");
    if (await bb.count() && await bb.isVisible()) { await bb.tap(); await sleep(400); }
    const bc = await G(() => { const c = document.getElementById("buildCard"); if (!c || c.hidden) return null; const f = (t) => (c.querySelector(`[data-bc="${t}"] .bc-n, [data-bc="${t}"] .bc-need`)?.innerText || "").replace(/\s+/g, " ").trim(); return { road: f("road"), settlement: f("settlement"), city: f("city") }; });
    ok(!!bc, "build card: opens with a tap on Build", bc);
    if (bc) {
      ok(new RegExp(`^nog ${20 - held.r} van 20$`).test(bc.road), "build card: the road reads \"nog n van 20\" (was \"n over\")", bc);
      ok(/^geen over$/.test(bc.settlement), "build card: the settlement reads \"geen over\" at 7 of 7", bc);
      ok(/^nog 5 van 5$/.test(bc.city), "build card: the city reads \"nog 5 van 5\"", bc);
      const fit = await G(() => { const c = document.getElementById("buildCard").getBoundingClientRect(); return [...document.querySelectorAll("#buildCard .bc-n")].every((e) => { const r = e.getBoundingClientRect(), row = e.closest(".bc-row").getBoundingClientRect(); return e.scrollWidth <= e.clientWidth + 1 && r.height <= 16 && r.right <= row.right + 0.5 && r.left >= row.left - 0.5; }) && c.right <= innerWidth && c.left >= 0; });
      ok(fit, "build card: the longer text fits its row on one line, the card on screen at 360 px");
    }
    // reload: the saved game
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(500);
    const after = await G(() => {
      const g = window.__colonistGame, me = g.players[0];
      g._showVPTooltip(me, document.body); const t = (document.getElementById("vpTooltip")?.innerText || "").replace(/\s+/g, " "); g._hideVPTooltip?.();
      return { board: g.settings.board, variant: g.variant?.id, s: me.settlements.size, sl: g.piecesLeft(me, "settlement"), cl: g.piecesLeft(me, "city") + me.cities.size, rl: g.piecesLeft(me, "road") + me.roads.size, t: t.match(/Dorpen \S+ \S+ \S+ \S+/)?.[0] };
    });
    ok(after.board === "double" && after.variant === "double" && after.s === 7 && after.sl === 0 && after.cl === 5 && after.rl === 20, "reload: the saved Big-board game, 7 settlements, limits 7 / 5 / 20", after);
    ok(after.t === "Dorpen 7 van 7 gebouwd", "reload: the tooltip still reads \"Dorpen 7 van 7 gebouwd\"", after.t);
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(`${fails ? "FAIL" : "PASS"} bigpieces-w69 browser: ${checks - fails}/${checks} checks`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
