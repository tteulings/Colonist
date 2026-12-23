// w66 Rush on Roar Special (board "double"), the browser:   node tests/bigrush-w66.js PORT [SHOTS=dir]   (server: node tests/serve.mjs . PORT)
// 360x780 nl light and 412x923 en dark, touch:
//  Home: with Roar Special picked the Rush quick pick is on (no "Classic only" note) and a tap on it saves Rush on the Big board;
//  the New game sheet: Rush is on and pressed ("Everyone at once"), no build-window chip in Rush (it comes back in Classic), the map stays Roar Special;
//  a game: starts in Rush on the Big board (38 hexes, 13 points, 38 cards a resource, 50 development cards, no build window), the Rush clock rolls,
//  the pause sheet says "Rush · Roar Special · 13 pt", the Past games entry would be { mode: "rush", board: "double" } and its leaderboard mode stays
//  "big"; r2: "Rush · Roar Special" under the clock line, the Ready dots labelled ("2 of 4 ready"), the Rush button's second line short and whole
//  ("Done · 2/4"), r4: a visible "2/4 ready" beside the dots, the land centred in its free band (gaps logged), an offer never moves the board,
//  Classic Roar Special centred with equal gaps (logged), Seafarers opens on the whole map when its tokens read >= 20 px (else the home island), also on resume;
//  no gear on the board, the dice and Fit see-through, every harbour label inside the screen at Fit, a bot's offer clear of the hand's count chip; no sideways scroll, no page errors. Screenshots: sheet-W-LANG.png (the sheet with Roar Special + Rush) and play-W-LANG.png (the Rush Big board).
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
      if (process.env.ONLY && +process.env.ONLY !== w) continue;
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
      // w66 r2 the play view: the mode said under the clock line, the Ready dots labelled, the Rush button's line whole, no gear on the board, see-through dice and Fit, every harbour label on screen
      await G(() => window.__colonistGame.fitView()); await sleep(500);
      const pv = await G(() => { const g = window.__colonistGame, m = document.querySelector("#rushVoters .rush-mode-l"), d = document.querySelector("#rushVoters .rush-dots"), sm = document.querySelector(".rush-ready-btn .rr small");
        const r = (e) => { const x = e?.getBoundingClientRect(); return x && { l: x.left, r: x.right, t: x.top, b: x.bottom, w: x.width }; };
        const dice = r(document.getElementById("lastDiceDisplay")), gear = r(document.querySelector("#boardWrap .sh-gear"));
        const alpha = (e) => { const c = e ? getComputedStyle(e).backgroundColor : ""; const m = /\/\s*([\d.]+)\s*\)$/.exec(c) || /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(c); return m ? +m[1] : 1; }; // rgba() or color(srgb … / a)
        return { mode: m && getComputedStyle(m).display !== "none" && m.getBoundingClientRect().width > 0 ? m.textContent : "", fs: m ? parseFloat(getComputedStyle(m).fontSize) : 0, dots: d?.getAttribute("aria-label") || "", role: d?.getAttribute("role"),
          btn: sm?.textContent || "", cut: sm ? sm.scrollWidth > sm.clientWidth + 1 : true, dice, gear, diceA: alpha(document.getElementById("lastDiceDisplay")), fitA: alpha(document.getElementById("fitBoardBtn")) }; });
      ok(/^Rush · Roar Special$/.test(pv.mode) && pv.fs >= 11.5, `${tag} play: "Rush · Roar Special" shown under the clock line`, pv);
      ok(pv.role === "img" && (lang === "nl" ? /^\d van 4 klaar$/ : /^\d of 4 ready$/).test(pv.dots), `${tag} play: the Ready dots say "n ${lang === "nl" ? "van 4 klaar" : "of 4 ready"}"`, pv.dots);
      ok((lang === "nl" ? /^Klaar · \d\/4$/ : /^Done · \d\/4$/).test(pv.btn.trim()) && !pv.cut, `${tag} play: the Rush button's line is short and whole`, { btn: pv.btn, cut: pv.cut });
      ok(pv.dice && !pv.gear && pv.diceA < 0.8 && pv.fitA < 0.8, `${tag} play: no gear on the board; the dice and the Fit button are see-through over it`, { gear: pv.gear, diceA: pv.diceA, fitA: pv.fitA });
      const pb = await G(async () => { const g = window.__colonistGame, A = await import("/src/themes/art-util.js"), cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth, u = g.geometry.hexSize / 100, G2 = g.geometry, v = g.view;
        const xs = A.harbourBadges(g, A.harbourScale(g)).flatMap((q) => [cv.left + (v.offsetX + (G2.centerX + (q.x - q.w / 2) * u) * v.scale) * k, cv.left + (v.offsetX + (G2.centerX + (q.x + q.w / 2) * u) * v.scale) * k]);
        return { l: Math.min(...xs), r: Math.max(...xs), w: innerWidth }; });
      ok(pb.l >= 0 && pb.r <= pb.w, `${tag} play: every harbour label inside the screen at Fit`, pb);
      const UNDER = () => window.__w66under();
      // the land + labels box (screen) against the tools row's bottom, the free band's bottom and the hand's header
      // (w80: user chose no offer room (option B): in Rush too the free band now ends at the hand's header, not at the offer slot)
      const GAPS = () => { const g = window.__colonistGame, cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth, { box, vp } = g._viewFrame(), v = g.view;
        const top = cv.top + (v.offsetY + box.minY * v.scale) * k, bot = cv.top + (v.offsetY + box.maxY * v.scale) * k;
        const tools = Math.max(...["fitBoardBtn", "lastDiceDisplay"].map((id) => document.getElementById(id)?.getBoundingClientRect()).filter((r) => r && r.height).map((r) => r.bottom));
        const ht = document.getElementById("handTotal").getBoundingClientRect().top, band = g._freeBand();
        const wb = vp.W / (box.maxX - box.minX) <= vp.H / (box.maxY - box.minY) + 1e-9;
        return { top: +(top - tools).toFixed(1), hand: +(ht - bot).toFixed(1), bandBot: band ? +(cv.top + band.bot * k - bot).toFixed(1) : null, wb, scale: +v.scale.toFixed(3), pads: [g._chromeTopPad, g._chromeBotPad, g._labelPad(v), g._labelBotPad(v), g.handTotalEl?.hidden, g._trayUp, g.phase, g.pendingAction] }; };
      const SETUP = async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue?.[g.setupStep]] || g.currentPlayer;
        if (p && p.isHuman) { try { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { for (const e of g.geometry.edges.filter((x) => x.owner == null && x.nodes.includes(g.lastSetupNodeId))) { g._commitSetup(p, { type: "road", id: e.id }); if (g.setupAction !== "road") break; } } } catch (_) {} }
        await new Promise((r) => setTimeout(r, 120)); } };
      await G(() => { window.__w66under = async () => { const g = window.__colonistGame, A = await import("/src/themes/art-util.js"), cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth, u = g.geometry.hexSize / 100, G2 = g.geometry, v = g.view;
        const X = (wx) => cv.left + (v.offsetX + wx * v.scale) * k, Y = (wy) => cv.top + (v.offsetY + wy * v.scale) * k;
        const labels = A.harbourBadges(g, A.harbourScale(g)).map((q) => ({ l: X(G2.centerX + (q.x - q.w / 2) * u), r: X(G2.centerX + (q.x + q.w / 2) * u), t: Y(G2.centerY + (q.y - q.h / 2) * u), b: Y(G2.centerY + (q.y + q.h / 2) * u) }));
        // (w80: user chose no offer room (option B): a bot's offer card may lie over the bottom coast, so it is no longer one of these overlays)
        const over = ["#fitBoardBtn", "#zoomInBtn", "#zoomOutBtn", "#lastDiceDisplay", "#handTotal", "#resourceCardStrip"].map((sel) => [sel, document.querySelector(sel)?.getBoundingClientRect()]).filter(([, r]) => r && r.width && r.height);
        const hits = []; labels.forEach((p, i) => over.forEach(([sel, o]) => { if (p.l < o.right && p.r > o.left && p.t < o.bottom && p.b > o.top) hits.push([i, sel]); }));
        return hits; }; });
      let h0 = await G(UNDER); for (let i = 0; i < 8 && h0.length; i++) { await sleep(250); h0 = await G(UNDER); } // (an offer that just came: the board is still refitting above it)
      ok(!h0.length, `${tag} play: no harbour label under an overlay (Fit, zoom, dice, the hand and its chip)`, h0);
      const dn = await G(() => { const e = document.querySelector("#rushVoters .rush-dots-n"), r = e?.getBoundingClientRect(); return { t: e?.textContent || "", w: r?.width || 0, hid: e?.getAttribute("aria-hidden") }; });
      ok((lang === "nl" ? /^\d\/4 klaar$/ : /^\d\/4 ready$/).test(dn.t) && dn.w > 0 && dn.hid === "true", `${tag} play: a visible "n/4 ${lang === "nl" ? "klaar" : "ready"}" beside the dots`, dn);
      // w66 r4 the gaps: the land with its labels centred in the free band (under the tools row, above the hand's header: w80, no offer slot)
      const gp = await G(GAPS);
      console.log(`gaps ${tag} rush double: ${JSON.stringify(gp)}`);
      ok(gp.wb ? Math.abs(gp.top - gp.bandBot) <= 2 : gp.top >= 0 && gp.bandBot >= -0.5, `${tag} play: the land sits centred between the tools row and the hand's header (width-bound) / inside it`, gp);
      await G(() => { const g = window.__colonistGame; g.rush.offers = []; g._lastOffersKey = null; g.render(); }); await sleep(150); // (the screenshot without an offer)
      await shot(`play-${w}-${lang}.png`);
      const v0 = await G(() => { const v = window.__colonistGame.view; return { s: v.scale, x: v.offsetX, y: v.offsetY }; });
      // a bot's offer docks above the hand, clear of the hand's count chip
      // (the bots play on in real time: a real bot offer made in these 1.2 s would open in front of this one, so for this one check no bot offers;
      // the card and its assertion are the same)
      await G(() => { const g = window.__colonistGame; g.__offerKeep = g._rushOfferToHuman; g._rushOfferToHuman = () => false; g.rush.offers = []; g._lastOffersKey = null; });
      await G(() => { const g = window.__colonistGame; g.players[1].resources.wood += 2; g._me().resources.brick += 2; g.rush.offers.push({ id: 966, fromId: 1, give: { wood: 1 }, want: { brick: 1 }, armed: true, expiresAt: g.rush.clockMs + 60000 }); g._lastOffersKey = null; g.render(); });
      await sleep(500);
      const ov = await G(() => { const o = document.querySelector("#rushOffers .rush-offer:last-child")?.getBoundingClientRect(), h = document.getElementById("handTotal")?.getBoundingClientRect(); return o && h ? { ob: o.bottom, ht: h.top, hb: h.bottom, ow: o.width } : { o: !!o, h: !!h, n: window.__colonistGame.rush.offers.length, html: (document.getElementById("rushOffers")?.outerHTML || "").slice(0, 200) }; });
      await sleep(700);
      const h1 = await G(UNDER);
      ok(!h1.length, `${tag} play: with an offer up no harbour label is under the other overlays`, h1);
      // w80: user chose no offer room (option B): the offer may lie over the bottom coast; it must be on top there (its Accept button the topmost element)
      const top1 = await G(() => { const a = document.querySelector('#rushOffers [data-accept="966"]'), r = a?.getBoundingClientRect(); if (!r) return { none: true };
        const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { onTop: e === a || a.contains(e), hit: e?.className || e?.tagName }; });
      ok(!top1.none && top1.onTop, `${tag} play: the offer card lies on top of the board (its Accept button is the topmost element)`, top1);
      // two offers open at once: a second, real bot offer (the game's own offer path) arrives while the first is up: the first stays the open
      // card, on top, and the second waits behind it ("+1 more")
      const two = await G(async () => {
        const g = window.__colonistGame, r = g.rush, me = g._me(), bot = g.players.find((p) => p.id !== me.id && p.id !== 1);
        bot.resources.ore += 2; me.resources.wheat += 2; r.offeredBy = (r.offeredBy || []).filter((id) => id !== bot.id); r.declined = [];
        const made = g.__offerKeep.call(g, bot, { ore: 1 }, { wheat: 1 });
        await new Promise((res) => setTimeout(res, 400));
        const a = document.querySelector('#rushOffers [data-accept="966"]'), ar = a?.getBoundingClientRect(), e = ar && document.elementFromPoint(ar.left + ar.width / 2, ar.top + ar.height / 2);
        // the waiting count: in Rush on the card's avatar (.om-n), otherwise the "+n more" chip over the card's edge
        const chip = document.querySelector("#rushOffers .offer-more"), onCard = document.querySelector("#rushOffers .rush-offer .om-n");
        const more = [onCard, chip].find((el) => el && el.getBoundingClientRect().width > 0) || onCard || chip, mr = more?.getBoundingClientRect();
        return { made, ids: r.offers.map((o) => o.id), front: r.offers[0]?.id, onTop: !!a && (e === a || a.contains(e)), more: more?.textContent?.trim() || "", moreW: mr?.width || 0, cards: document.querySelectorAll("#rushOffers .rush-offer").length };
      });
      ok(two.made && two.ids.length === 2 && two.front === 966 && two.onTop && /\+1/.test(two.more) && two.moreW > 0 && two.cards === 1, `${tag} play: two offers at once: the first stays the open card on top, a real second offer waits behind it (its count "+1" shown)`, two);
      await G(() => { const g = window.__colonistGame; g.rush.offers = g.rush.offers.filter((o) => o.id === 966); g._lastOffersKey = null; g.render(); });
      await sleep(200);
      await G(() => { const g = window.__colonistGame; if (g.__offerKeep) { g._rushOfferToHuman = g.__offerKeep; delete g.__offerKeep; } });
      const v1 = await G(() => { const v = window.__colonistGame.view; return { s: v.scale, x: v.offsetX, y: v.offsetY }; });
      ok(Math.abs(v1.s - v0.s) < 1e-6 && Math.abs(v1.x - v0.x) < 0.01 && Math.abs(v1.y - v0.y) < 0.01, `${tag} play: an offer coming does not move or resize the board`, { v0, v1 });
      await shot(`play-offer-${w}-${lang}.png`);
      ok(ov && ov.ow > 0 && ov.ob <= ov.ht + 0.5, `${tag} play: the offer card ends above the hand's count chip`, ov);
      await G(() => { const g = window.__colonistGame; g.rush.offers = g.rush.offers.filter((o) => o.id !== 966); g._lastOffersKey = null; g.render(); });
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
      // w66 r4 Classic Roar Special: the land with its labels centred between the tools row and the hand's header (equal gaps when width-bound)
      await G(() => window.__colonistGame.startNewGame({ mode: "classic", board: "double", numBots: 3, botStyleMode: "all", allPreset: "intermediate" })); await sleep(800);
      await G(SETUP); await G(() => document.querySelectorAll("#dockTip").forEach((e) => (e.hidden = true))); await sleep(1000);
      await G(() => window.__colonistGame.fitView()); await sleep(400);
      // (a Classic bot's trade offer to you docks over the bottom of the board until you answer it: answered first, the board is measured bare)
      await G(() => { const g = window.__colonistGame; if (g.pendingIncomingTrade) g.resolveIncomingTrade(false, true); g.uiPaused = true; }); await sleep(300);
      const gc = await G(GAPS);
      console.log(`gaps ${tag} classic double: ${JSON.stringify(gc)}`);
      const hc = await G(UNDER);
      ok(gc.wb ? gc.top >= 0 && gc.hand >= 0 && Math.abs(gc.top - gc.hand) <= 2 : !hc.length, `${tag} Classic Roar Special: ${gc.wb ? "equal sea above the top labels (to the tools row) and under the bottom ones (to the hand's header)" : "height-bound: fills the band, no label under an overlay"}`, { gc, hc });
      await shot(`classic-double-${w}-${lang}.png`);
      await G(() => { window.__colonistGame.uiPaused = false; });
      // w66 r4 Seafarers opens on the whole map when its number tokens read >= 20 px there, else on the home island; the same after a resume, and a
      // Fit-button view from before (a stale whole view) is not carried over
      await G(() => window.__colonistGame.startNewGame({ mode: "classic", board: "seafarers", numBots: 3, botStyleMode: "all", allPreset: "intermediate" })); await sleep(1200);
      const SEA = () => { const g = window.__colonistGame, tok = 2 * 0.36 * 0.9 * g.geometry.hexSize * g._fitScale; return { tok: +tok.toFixed(1), atFit: +(g.view.scale / g._fitScale).toFixed(3), dbg: { tray: g._trayUp, uz: g._userZoomed, wf: g._wholeFit, nudge: g._nudgeView, sea: !!g.sea, setup: g.setupPhase, f: !!g._seaFocusBox(), ft: +(g._fitTarget(false).scale / g._fitScale).toFixed(3), mob: g.isMobileLayout, lab: g.labMode, mx: +(g._maxScale() / g._fitScale).toFixed(3), ls: g.isLandscapePhone, app: !!g.app, cvh: g.boardHeight, body: document.body.className.slice(0, 200) } }; };
      const s0 = await G(SEA);
      console.log(`seafarers ${tag} opening: ${JSON.stringify(s0)}`);
      ok(s0.tok >= 20 ? Math.abs(s0.atFit - 1) < 0.01 : Math.abs(s0.atFit - s0.dbg.ft) < 0.01, `${tag} Seafarers: opens on ${s0.tok >= 20 ? "the whole map (tokens >= 20 px)" : "the home island and its pieces (tokens < 20 px at Fit)"}`, s0);
      const s1 = await G(async () => { const g = window.__colonistGame; g.resetViewTransform(); await new Promise((r) => setTimeout(r, 500)); g.saveToStorage(); g.loadFromStorage(); await new Promise((r) => setTimeout(r, 600)); const tok = 2 * 0.36 * 0.9 * g.geometry.hexSize * g._fitScale; return { tok: +tok.toFixed(1), atFit: +(g.view.scale / g._fitScale).toFixed(3), whole: !!g._wholeFit }; });
      ok(!s1.whole && Math.abs(s1.atFit - s0.atFit) < 0.02, `${tag} Seafarers: a resume opens on the same view (no stale Fit view kept)`, { s0, s1 });
      ok(!errors.length, `${tag} no page errors`, errors.slice(0, 5));
      await ctx.close();
    }
  } finally { await b.close(); }
  console.log(`${checks - fails}/${checks} checks passed${fails ? `, ${fails} FAILED` : ""}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
