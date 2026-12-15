// w66 Rush on Roar Special (board "double"), the browser:   node tests/bigrush-w66.js PORT [SHOTS=dir]   (server: node tests/serve.mjs . PORT)
// 360x780 nl light and 412x923 en dark, touch:
//  Home: with Roar Special picked the Rush quick pick is on (no "Classic only" note) and a tap on it saves Rush on the Big board;
//  the New game sheet: Rush is on and pressed ("Everyone at once"), no build-window chip in Rush (it comes back in Classic), the map stays Roar Special;
//  a game: starts in Rush on the Big board (38 hexes, 13 points, 38 cards a resource, 50 development cards, no build window), the Rush clock rolls,
//  the pause sheet says "Rush · Roar Special · 13 pt", the Past games entry would be { mode: "rush", board: "double" } and its leaderboard mode stays
//  "big"; no sideways scroll, no page errors. Screenshots: sheet-W-LANG.png (the sheet with Roar Special + Rush) and play-W-LANG.png (the Rush Big board).
const fs = require("fs"), path = require("path");
const T = require("./tlib-human.js");
const port = +process.argv[2] || 8766, SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0;
const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)).slice(0, 500) : ""}`); if (!c) fails += 1; };

(async () => {
  const b = await T.chromium.launch();
  try {
    for (const [w, h, lang, pal] of [[360, 780, "nl", "light"], [412, 923, "en", "night"]]) {
      const tag = `${w} ${lang}`;
      const { ctx, page, errors } = await T.newPage(b, { seed: 66, speed: 1, palette: pal, viewport: { width: w, height: h }, port });
      const G = (f, a) => page.evaluate(f, a);
      const shot = async (f) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); } };
      if (lang === "nl") { await G(() => { localStorage.setItem("colonist_lang", "nl"); sessionStorage.setItem("keep", "1"); }); await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); }
      await sleep(500);
      // ── Home: the quick picks ──
      await page.locator('.hm-quick [data-q="board:double"]').tap(); await sleep(250);
      const q0 = await G(() => ({ off: document.querySelector('[data-q="mode:rush"]')?.disabled, why: document.querySelector('[data-q="mode:rush"] .hm-rwhy:not([hidden])')?.textContent || "" }));
      ok(q0.off === false && q0.why === "", `${tag} Home: with Roar Special picked the Rush pick is on, no "Classic only" note`, q0);
      await page.locator('.hm-quick [data-q="mode:rush"]').tap(); await sleep(250);
      const st = await G(() => JSON.parse(localStorage.getItem("colonist_last_settings") || "null"));
      const q1 = await G(() => ({ rush: document.querySelector('[data-q="mode:rush"]')?.getAttribute("aria-checked"), big: document.querySelector('[data-q="board:double"]')?.getAttribute("aria-checked") }));
      ok(st?.board === "double" && st.mode === "rush" && q1.rush === "true" && q1.big === "true", `${tag} Home: Rush on the Big board saved and shown`, { st: st && { board: st.board, mode: st.mode }, q1 });
      // ── the sheet ──
      await page.locator("[data-home=adjust]").tap(); await sleep(600);
      const SH = () => { const t = document.querySelector('.sh-sheet [data-set="mode:rush"]'); return { off: t?.disabled, on: t?.getAttribute("aria-pressed"), why: t?.querySelector("small")?.textContent || "", chip: document.querySelector(".sh-sheet .sh-chips")?.textContent || "", map: document.querySelector('.sh-sheet [data-set="board:double"], .sh-sheet [data-k="board:double"]')?.getAttribute("aria-checked") ?? null, sx: document.documentElement.scrollWidth - innerWidth }; };
      const sh = await G(SH);
      ok(sh.off === false && sh.on === "true" && /^(Everyone at once|Iedereen tegelijk)$/.test(sh.why) && !/Build window|Bouwvenster/.test(sh.chip) && sh.sx <= 1, `${tag} Sheet: Rush on and pressed, no build-window chip in Rush`, sh);
      await shot(`sheet-${w}-${lang}.png`);
      await page.locator('.sh-sheet [data-set="mode:classic"]').tap(); await sleep(300);
      const shC = await G(SH);
      ok(/Build window|Bouwvenster/.test(shC.chip) && shC.on === "false", `${tag} Sheet: Classic on the Big board shows the build-window chip again`, shC);
      await page.locator('.sh-sheet [data-set="mode:rush"]').tap(); await sleep(300);
      const shR = await G(() => JSON.parse(localStorage.getItem("colonist_last_settings") || "null"));
      ok(shR?.mode === "rush" && shR.board === "double", `${tag} Sheet: back to Rush, the map stays Roar Special`, shR && { mode: shR.mode, board: shR.board });
      await page.keyboard.press("Escape"); await sleep(250); await page.keyboard.press("Escape"); await sleep(400);
      await G(() => { const g = window.__colonistGame; const s = g.constructor.loadLastSettings(); s.numBots = 3; s.mode = "rush"; s.board = "double"; g.constructor.saveLastSettings(s); g.home?.render?.(); });
      await sleep(300);
      // ── a game ──
      await page.locator("[data-home=start]").tap();
      await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 20000 });
      const info = await G(() => { const g = window.__colonistGame; return { mode: g.settings.mode, rush: g.isRush(), board: g.settings.board, n: g.geometry.hexes.length, wp: g.winPoints, bank: g.bankSize, deck: g.devDeck.length, players: g.players.length, cards: ["wood", "brick", "sheep", "wheat", "ore"].map((k) => g.bank[k]) }; });
      ok(info.mode === "rush" && info.rush && info.board === "double" && info.n === 38 && info.wp === 13 && info.bank === 38 && info.deck === 50 && info.players === 4 && info.cards.every((c) => c === 38), `${tag} game: starts in Rush on the Big board`, info);
      await G(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue[g.setupStep]];
        if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") g._commitSetup(p, { type: "road", id: g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id }); }
        await new Promise((r) => setTimeout(r, 120)); } });
      ok(await G(() => !window.__colonistGame.setupPhase), `${tag} game: the set-up ends`);
      await G(() => { const g = window.__colonistGame; g.onboarding?.closeTips?.(); document.querySelectorAll("#dockTip").forEach((e) => (e.hidden = true)); g._hideTip?.(); });
      // two Rush rolls (8 s each by default; settle a 7 for the person if one comes)
      const t0 = Date.now();
      while (Date.now() - t0 < 40000) {
        const s = await G(() => { const g = window.__colonistGame; try { if (g.pendingDiscard?.player?.isHuman) g._discardAuto(); else if (g.rush?.seven && g.pendingAction === "robber") g._rushAutoFinishHumanRobber(g._me()); } catch (_) {} return g.rush?.rollNo || 0; });
        if (s >= 2) break; await sleep(500);
      }
      const run = await G(() => { const g = window.__colonistGame; return { roll: g.rush?.rollNo || 0, phase: g.phase, sbp: !!g.sbp, winner: !!g.winner, sx: document.documentElement.scrollWidth - innerWidth, goal: document.querySelector("#goal, .goal")?.textContent || "" }; });
      ok(run.roll >= 2 && run.phase !== "sbp" && !run.sbp && run.sx <= 1, `${tag} game: the Rush clock rolls, no build window, no sideways scroll`, run);
      await sleep(600);
      await shot(`play-${w}-${lang}.png`);
      // the pause sheet names the mode
      const pz = await G(async () => { const g = window.__colonistGame; g.menu.show(); await new Promise((r) => setTimeout(r, 400)); const t = document.querySelector(".sh-sheet-pause .sh-mode")?.textContent || ""; g.menu.close?.(); return t; });
      ok(/^Rush · Roar Special · 13 pt$/.test(pz.trim()), `${tag} pause: "Rush · Roar Special · 13 pt"`, pz);
      await page.keyboard.press("Escape").catch(() => {}); await sleep(300);
      // Past games and the leaderboard: the entry is Rush on the Big board, its leaderboard mode stays "big"
      const meta = await G(async () => { const g = window.__colonistGame; let m = null; try { m = g._histMeta(); } catch (e) { return { err: e.message }; }
        const GB = await import("/src/games-board.js"), V = await import("/src/sim/rules/variants.js");
        const fake = { ...m, id: m.id || "x1", me: 0, result: "won", winner: 0, seats: m.seats.map((s, i) => ({ ...s, you: i === 0, prof: "expert" })) };
        return { mode: m.mode, board: m.board, pts: m.pts, label: V.variantLabel(m), labelNl: V.variantLabel(m, "nl"), lb: GB.summaryOf(fake)?.mode ?? null }; });
      ok(meta.mode === "rush" && meta.board === "double" && meta.pts === 13 && meta.label === "Rush · Roar Special" && meta.labelNl === "Rush · Roar Special" && meta.lb === "big", `${tag} Past games: Rush on the Big board, "Rush · Roar Special", leaderboard mode "big"`, meta);
      ok(!errors.length, `${tag} no page errors`, errors.slice(0, 5));
      await ctx.close();
    }
  } finally { await b.close(); }
  console.log(`${checks - fails}/${checks} checks passed${fails ? `, ${fails} FAILED` : ""}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
