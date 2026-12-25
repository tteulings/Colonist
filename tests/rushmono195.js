// v1.95 Rush: the development cards with a choice (Monopoly, Year of Plenty, Road Building, Knight) while the dice and the bots keep running.
// node tests/rushmono195.js [ROOT] [PORT]   (serves ROOT itself; defaults: the repo, 9851)   SHOTS=dir for screenshots, VIDEO=dir for a WebM
//  at 412x923 and 360x780 touch, NL and EN, Rush with a 5 s roll:
//  - each card is played with real taps; for longer than a whole roll interval nothing moves: no roll, no bot move, the picker stays open (the fair rule:
//    the table waits for your choice, at most RUSH_CHOICE_MAX_MS), the clock shows "paused"
//  - Monopoly: tap a resource, Take: you get exactly what every opponent held, a result toast says it (+n <resource> from m players)
//  - Year of Plenty: two picks, toast; Road Building: two free roads; Knight: the robber moves
//  - Keep gives the card back (nothing lost); a choice left open past the limit gives the card back by itself
//  - the dice run again right after; no console errors
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..")), PORT = +process.argv[3] || 9851;
const SH = process.env.SHOTS || "", VIDEO = process.env.VIDEO || "", ONLY = process.env.ONLY || "";
const mime = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".mjs": "application/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const server = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; fs.readFile(path.join(ROOT, u), (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": mime[path.extname(u)] || "application/octet-stream" }); r.end(d); }); });

const SNAP = () => { const g = window.__colonistGame, h = g.players[0]; const t = document.querySelector("#dockPicker");
  return { roll: g.rush.rollNo, paused: g.rush.paused, phase: g.phase, dp: g.devPick ? { type: g.devPick.type, n: g.devPick.picks.length } : null, free: g.freeRoadsRemaining, pa: g.pendingAction,
    tray: t && !t.hidden ? t.dataset.mode : null, played: h.rushDevPlayed, cards: JSON.parse(JSON.stringify(h.devCards)), res: { ...h.resources }, bots: g.players.slice(1).map((p) => ({ ...p.resources })),
    roads: h.roads.size, robber: g.robberHexId, hudTitle: document.querySelector("#rushTitle")?.textContent || "", hudLabel: document.querySelector("#rushSecondsLabel")?.textContent || "", log: g.logEntries.length }; };

async function run(W, H, lang) {
  const tag = `${W}x${H} ${lang}`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US",
    ...(VIDEO ? { recordVideo: { dir: VIDEO, size: { width: W, height: H } } } : {}) });
  const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript((lang) => { if (sessionStorage.getItem("i")) return; sessionStorage.setItem("i", "1"); localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); localStorage.setItem("colonist_lang", lang); }, lang);
  await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady); await sleep(600);
  const G = (f, a) => page.evaluate(f, a);
  const shot = async (n) => { if (SH) await page.screenshot({ path: `${SH}/${n}-${W}-${lang}.png` }); };
  await G(() => window.__colonistGame.startNewGame({ mode: "rush", numBots: 3, botStyleMode: "all", allPreset: "intermediate", rushInterval: 5 }));
  await sleep(800);
  await G(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 60000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") g._commitSetup(p, { type: "road", id: g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id }); }
    await new Promise((r) => setTimeout(r, 120)); } });
  await sleep(600);
  await G(() => { const g = window.__colonistGame; g.onboarding?.closeTips?.(); document.querySelectorAll("#dockTip").forEach((e) => (e.hidden = true)); g._hideTip?.(); });
  // between two steps of this script (a snapshot, a tap) Rush would roll, pay out and trade: there the table is held with the game's own pause.
  // It runs in every check that is about the running game: the 7 s with a choice open, the dice after a pick, a pick past its limit
  const run_ = (on) => G((on) => { window.__colonistGame.uiPaused = !on; }, on);
  const settle = async () => { // out of any 7 / robber business, no dev card pending; the table is held from that very moment
    await run_(true);
    for (let i = 0; i < 80; i++) {
      const s = await G(() => { const g = window.__colonistGame; if (g.rush.paused || g.pendingDiscard || g.pendingAction === "robber") { try { if (g.pendingDiscard) g._discardAuto(); else if (g.rush.seven) g._rushAutoFinishHumanRobber(g._me()); } catch (_) {} return false; }
        if (g.phase !== "main" || g.devPick || g.freeRoadsRemaining || g.robberVictimOptions?.length) return false; g.uiPaused = true; return true; });
      if (s) return; await sleep(400);
    }
    ok(false, `${tag}: the table comes to rest between two cards`);
  };
  const give = (t, extra) => G(([t, extra]) => { const g = window.__colonistGame, h = g.players[0]; h.devCards[t] = 1; h.rushDevPlayed = false; g.players.forEach((p) => g._dropUndo?.());
    if (extra) extra(); g.renderResourceCards(); }, [t, null]);
  const tapEl = async (sel, must = true) => { const bb = await page.locator(sel).first().boundingBox({ timeout: 3000 }).catch(() => null); if (!bb) { if (must) ok(false, `${tag}: ${sel} is on screen`); return false; } await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); await sleep(300); return bb; };
  const play = async (t) => { await tapEl(`.card[data-dev="${t}"]`); await tapEl("[data-dev-go]"); };
  // the table stands still: no roll, no bot move, the choice stays open, for longer than a whole roll interval
  const holdCheck = async (label, expectTray) => {
    const a = await G(SNAP); let bad = []; await run_(true);
    for (let i = 0; i < 24; i++) { await sleep(300); const s = await G(SNAP);
      if (s.roll !== a.roll) bad.push("rolled"); if (JSON.stringify(s.bots) !== JSON.stringify(a.bots)) bad.push("a bot moved"); if (JSON.stringify(s.res) !== JSON.stringify(a.res)) bad.push("your hand changed");
      if (expectTray && s.tray !== expectTray) bad.push("picker closed"); if (s.log !== a.log && !/Roll|Rush/.test("")) { /* the feed may carry offers, not game moves */ } }
    await run_(false); const z = await G(SNAP);
    ok(!bad.length, `${tag} ${label}: 7 s with the choice open: no roll, no bot move, picker stays`, [...new Set(bad)].join(",") || `roll #${z.roll}, ${z.hudLabel}`);
    return z;
  };
  const toastText = () => G(() => [...document.querySelectorAll("#toastStack .toast")].map((t) => t.innerText.replace(/\s+/g, " ").trim()));
  const ENW = lang === "nl" ? { Grain: "graan", Ore: "erts" } : { Grain: "Grain", Ore: "Ore" };

  // ── Monopoly ──
  if (!ONLY || ONLY === "mono") {
    await settle();
    await G(() => { const g = window.__colonistGame; g.players.slice(1).forEach((p, i) => { g.bank.wheat += p.resources.wheat; p.resources.wheat = i === 1 ? 0 : 2 + i; g.bank.wheat -= p.resources.wheat; }); });
    await give("monopoly");
    const before = await G(SNAP); const owed = before.bots.reduce((n, r) => n + r.wheat, 0), donors = before.bots.filter((r) => r.wheat > 0).length;
    await play("monopoly");
    let s = await G(SNAP); ok(s.dp?.type === "monopoly" && s.tray === "pick", `${tag} Monopoly: the picker opens`, s.tray);
    await shot("mono-open");
    const sz = await G(() => [...document.querySelectorAll("#dockPicker .tbtn.res")].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
    ok(sz.length === 5 && sz.every(([w, h]) => w >= 44 && h >= 44), `${tag} Monopoly: five resource targets, each at least 44 px`, sz.map((x) => x.join("x")).join(" "));
    s = await holdCheck("Monopoly", "pick");
    ok(/pause|gepauz/i.test(s.hudTitle + s.hudLabel), `${tag} Monopoly: the clock says paused`, s.hudTitle);
    await tapEl('#dockPicker [data-pick="wheat"]'); await tapEl("#dockPicker [data-pick-ok]");
    await sleep(500);
    const after = await G(SNAP);
    ok(after.res.wheat - before.res.wheat === owed && after.bots.every((r) => r.wheat === 0) && !after.dp, `${tag} Monopoly: you got exactly what the others held (${owed})`, after.res.wheat - before.res.wheat);
    const tx = (await toastText()).join(" | ");
    const want = lang === "nl" ? new RegExp(`Monopolie: \\+${owed} graan van ${donors} spelers`) : new RegExp(`Monopoly: \\+${owed} Grain from ${donors} players`);
    ok(want.test(tx), `${tag} Monopoly: the result toast`, tx);
    await shot("mono-done");
    await run_(true); const r1 = (await G(SNAP)).roll; await sleep(6500); ok((await G(SNAP)).roll > r1, `${tag} Monopoly: the dice run again after the pick`);
    // Keep: the card comes back
    await settle(); await give("monopoly"); await play("monopoly");
    const k0 = await G(SNAP); ok(k0.tray === "pick" && k0.cards.monopoly === 0, `${tag} Keep: card is in play`);
    await tapEl("#dockPicker [data-pick-cancel]"); const k1 = await G(SNAP);
    ok(!k1.dp && k1.cards.monopoly === 1 && !k1.played, `${tag} Keep: the card is back in the hand, nothing spent`, JSON.stringify({ dp: k1.dp, m: k1.cards.monopoly, played: k1.played }));
    const back = await G(() => { const e = document.querySelector('.card[data-dev="monopoly"]'), r = e?.getBoundingClientRect(); return { card: !!r?.width, ready: !!e?.classList.contains("ds-ready"), hit: !!r && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }; });
    ok(back.card && back.ready && back.hit, `${tag} Keep: the card is in the hand at once, and can be played`, back);
    // left open past the limit: the card is given back by itself
    await settle(); await play("monopoly"); { const s = await G(SNAP); ok(s.dp?.type === "monopoly" && s.tray === "pick", `${tag} a kept card opens its pick again`, s.tray); }
    await run_(true); await G(() => { window.__colonistGame.rush.choiceMs = 44200; }); await sleep(1800);
    const k2 = await G(SNAP); ok(!k2.dp && k2.cards.monopoly === 1 && k2.tray !== "pick", `${tag} an open pick past the limit gives the card back`, JSON.stringify({ dp: k2.dp, m: k2.cards.monopoly }));
    await G(() => { window.__colonistGame.players[0].devCards.monopoly = 0; });
  }
  // ── Year of Plenty ──
  if (!ONLY || ONLY === "yop") {
    await settle(); await G(() => { window.__colonistGame.players[0].devCards.monopoly = 0; });
    await give("yearOfPlenty"); const before = await G(SNAP);
    await play("yearOfPlenty"); let s = await G(SNAP); ok(s.dp?.type === "yearOfPlenty" && s.tray === "pick", `${tag} Year of Plenty: the picker opens`);
    s = await holdCheck("Year of Plenty", "pick");
    await tapEl('#dockPicker [data-pick="ore"]'); await tapEl('#dockPicker [data-pick="wheat"]'); await sleep(400);
    const after = await G(SNAP);
    ok(after.res.ore - before.res.ore === 1 && after.res.wheat - before.res.wheat === 1 && !after.dp, `${tag} Year of Plenty: +1 ore +1 grain`);
    const tx = (await toastText()).join(" | ");
    ok((lang === "nl" ? /Uitvinding: \+1 (erts \+1 graan|graan \+1 erts)/ : /Year of Plenty: \+1 (Ore \+1 Grain|Grain \+1 Ore)/).test(tx), `${tag} Year of Plenty: the result toast`, tx);
    await shot("yop-done");
  }
  // ── Road Building ──
  if (!ONLY || ONLY === "road") {
    await settle(); await give("roadBuilding"); const before = await G(SNAP);
    await play("roadBuilding"); let s = await G(SNAP); ok(s.free === 2, `${tag} Road Building: two free roads`, s.free);
    s = await holdCheck("Road Building", null);
    const seen = []; // on a miss: where each tap went, what lay there and what the table was doing
    for (let n = 0; n < 2; n++) {
      const pt = await G(() => { const g = window.__colonistGame, h = g.players[0]; const e = g.geometry.edges.find((e) => g.canBuildRoad(h, e.id, { free: true })); if (!e) return null;
        const a = g.geometry.nodes[e.nodes[0]], c = g.geometry.nodes[e.nodes[1]]; const sc = g.worldToScreen((a.x + c.x) / 2, (a.y + c.y) / 2); const r = g.canvas.getBoundingClientRect();
        return { x: r.left + (sc.x * r.width) / g.boardWidth, y: r.top + (sc.y * r.height) / g.boardHeight }; });
      const look = () => G((p) => { const g = window.__colonistGame, e = p && document.elementFromPoint(p.x, p.y); return { p, at: e && (e.id || e.className), free: g.freeRoadsRemaining, action: g.pendingAction, phase: g.phase, seven: g.rush.paused, held: g.uiPaused, tray: g.trayMode, confirm: g.confirmBuild }; }, pt);
      seen.push(await look()); if (!pt) break; await page.touchscreen.tap(pt.x, pt.y); await sleep(500); seen.push(await look());
      if (await G(() => !!window.__colonistGame.confirmBuild)) { await G(() => window.__colonistGame._confirmViaIcon()); await sleep(400); }
    }
    const after = await G(SNAP); ok(after.roads - before.roads === 2 && after.free === 0, `${tag} Road Building: both roads placed`, after.roads - before.roads === 2 ? 2 : { roads: after.roads - before.roads, free: after.free, seen });
    await shot("road-done");
  }
  // ── Road Building with the game running and a trade offer open ── (the offer lay over the board: a tap on a road spot below it did nothing, or accepted the trade)
  if (!ONLY || ONLY === "offer") {
    const PT = () => G(() => { const g = window.__colonistGame, h = g.players[0], e = g.geometry.edges.find((e) => g.canBuildRoad(h, e.id, { free: true })); if (!e) return null;
      const [a, c] = e.nodes.map((n) => g.geometry.nodes[n]), at = () => { const sc = g.worldToScreen((a.x + c.x) / 2, (a.y + c.y) / 2), r = g.canvas.getBoundingClientRect(); return { x: r.left + (sc.x * r.width) / g.boardWidth, y: r.top + (sc.y * r.height) / g.boardHeight, kx: r.width / g.boardWidth, ky: r.height / g.boardHeight }; };
      // the board is moved until that road spot lies under the green accept button
      const el0 = document.querySelector(".rush-offer-accept"), b = el0 ? (window.__ab = el0.getBoundingClientRect()) : window.__ab, p = at(); g.view.offsetX += (b.left + b.width / 2 - p.x) / p.kx; g.view.offsetY += (b.top + b.height / 2 - p.y) / p.ky; g.render();
      const q = at(), el = document.elementFromPoint(q.x, q.y); return { x: q.x, y: q.y, onCanvas: el === g.canvas, at: el?.id || el?.className?.baseVal || el?.className }; });
    const ST = () => G(() => { const g = window.__colonistGame, h = g.players[0], o = g.rush.offers[0], el = g.rushOffersEl, c = el.querySelector(".rush-offer"); return { roads: h.roads.size, free: g.freeRoadsRemaining, res: Object.values(h.resources).join(), offer: o?.id ?? null, n: g.rush.offers.length, left: o ? Math.round(o.expiresAt - g.rush.clockMs) : null, seen: !!c && getComputedStyle(c).visibility !== "hidden", card: c?.innerText || "", counter: !!el.querySelector(".rush-offer-counter"), pa: g.pendingAction }; });
    const OFFER = (said) => G((said) => { const g = window.__colonistGame, h = g.players[0], b = g.players[1], z = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }; Object.assign(h.resources, { wood: 2, brick: 2, sheep: 2, wheat: 0, ore: 0 }); Object.assign(b.resources, { wood: 1, brick: 1, sheep: 0, wheat: 2, ore: 2 });
      g.rush.offers = []; g.rush.offeredBy = []; g.rush.declined = []; g._rushOfferToHuman(b, { ...z, ore: 1 }, { ...z, sheep: 1 }); if (said) g.rush.offers[0].countered = true; g._renderRushOffers(); }, said);
    // once the choice is made the bots play on at once (one may spend the very card it offered): the table is held from that moment, not before
    const REST = (done) => G((done) => { const g = window.__colonistGame, f = new Function(`return (${done})()`), t = setInterval(() => { if (f()) { g.uiPaused = true; clearInterval(t); } }, 10); }, String(done));
    for (const said of [false, true]) { const T = `${tag} Road Building over an open offer${said ? " (after your counter-offer)" : ""}`;
      await settle(); await give("roadBuilding"); await OFFER(said); await sleep(700); await play("roadBuilding"); await run_(true); const a = await ST(); const taps = [];
      for (let n = 0; n < 2; n++) { const q = await PT(); taps.push(q); if (!q) break; if (n) await REST(() => !window.__colonistGame.freeRoadsRemaining); await page.touchscreen.tap(q.x, q.y); await sleep(700); if (await G(() => !!window.__colonistGame.confirmBuild)) { await G(() => window.__colonistGame._confirmViaIcon()); await sleep(300); } if (n === 0) taps.push(await ST()); }
      const z = await ST(); await run_(false);
      ok(a.free === 2 && !a.seen && taps[0]?.onCanvas, `${T}: the offer steps aside while you place, the game running`, { free: a.free, seen: a.seen, at: taps[0]?.at });
      ok(z.roads - a.roads === 2 && z.free === 0 && z.res === a.res, `${T}: both taps place a road, none answers the trade`, { roads: z.roads - a.roads, before: a.res, after: z.res, taps });
      ok(z.offer != null && z.offer === a.offer && z.seen && z.counter === !said && (!said || /nee|no/i.test(z.card)) && a.left - z.left < 1500, `${T}: the same offer is back afterwards, its time kept`, { offer: [a.offer, z.offer], seen: z.seen, left: [a.left, z.left], counter: z.counter });
    }
    // a road you pay for, picked in the build tray: the table does not wait, but the offer's clock does
    await settle(); await OFFER(false); await sleep(700); await G(() => { const g = window.__colonistGame; g.rush.remainingMs = 5000; g.setPendingAction("road"); }); await sleep(200); const c0 = await ST(); await run_(true); await sleep(1500); const c1 = await ST(); await run_(false); await G(() => { const g = window.__colonistGame; g.setPendingAction("road"); }); await sleep(600); const c2 = await ST();
    ok(c0.pa === "road" && !c0.seen && Math.abs(c0.left - c1.left) < 260 && c2.seen && c2.offer === c0.offer, `${tag} Building a road you picked: the offer steps aside with its clock stopped, and comes back`, [c0, c1, c2].map((x) => ({ pa: x.pa, seen: x.seen, left: x.left })));
    // Monopoly and the Knight, picked with the game running and an offer open
    await settle(); await G(() => { const g = window.__colonistGame; g.players.slice(1).forEach((p) => { p.resources.sheep = 1; }); }); await give("monopoly"); await play("monopoly"); await run_(true); await sleep(900); const m0 = await G(SNAP); await tapEl('#dockPicker [data-pick="sheep"]'); await REST(() => !window.__colonistGame.devPick); await tapEl("#dockPicker [data-pick-ok]"); await sleep(400); const m1 = await G(SNAP); await run_(false);
    ok(m0.dp?.type === "monopoly" && !m1.dp && m1.res.sheep - m0.res.sheep === 3, `${tag} Monopoly picked with the game running`, m1.res.sheep - m0.res.sheep);
    await settle(); await give("knight"); await OFFER(false); await sleep(700); await play("knight"); await run_(true); await sleep(600); const k0 = await ST(), hex = await G(() => { const g = window.__colonistGame, h = g.geometry.hexes.find((h) => h.id !== g.robberHexId && h.resource && h.resource !== "desert" && g._robberHexAllowed(h.id, g.players[0])), b = document.querySelector(".rush-offer-accept").getBoundingClientRect();
      const at = () => { const sc = g.worldToScreen(h.center.x, h.center.y), r = g.canvas.getBoundingClientRect(); return { x: r.left + (sc.x * r.width) / g.boardWidth, y: r.top + (sc.y * r.height) / g.boardHeight, k: r.width / g.boardWidth }; }, p = at(); g.view.offsetX += (b.left + b.width / 2 - p.x) / p.k; g.view.offsetY += (b.top + b.height / 2 - p.y) / p.k; g.render(); return { ...at(), id: h.id, was: g.robberHexId }; });
    const over = await G((h) => document.elementFromPoint(h.x, h.y)?.id, hex); await page.touchscreen.tap(hex.x, hex.y); await sleep(500); const k1 = await ST(), aim = await G(() => { const g = window.__colonistGame; return g.confirmBuild?.id ?? g.robberHexId; });
    ok(k0.pa === "robber" && !k0.seen && over === "board" && aim === hex.id && k1.offer === k0.offer, `${tag} Knight over an open offer, the game running: the tap picks the tile, the trade stays unanswered`, { seen: k0.seen, over, aim, hex: hex.id, offer: [k0.offer, k1.offer] });
    await shot("offer-back"); await G(() => { const g = window.__colonistGame; if (g._rushChoiceOpen()) g._rushChoiceExpire(); g.rush.offers = []; g._renderRushOffers(); g.fitView?.(); }); await settle();
  }
  // ── Knight ──
  if (!ONLY || ONLY === "knight") {
    await settle(); await give("knight"); const before = await G(SNAP);
    await play("knight"); let s = await G(SNAP); ok(s.pa === "robber", `${tag} Knight: robber move starts`, s.pa);
    s = await holdCheck("Knight", null);
    const pt = await G(() => { const g = window.__colonistGame; const h = g.geometry.hexes.find((h) => h.id !== g.robberHexId && h.resource && h.resource !== "desert" && g._robberHexAllowed(h.id, g.players[0])); if (!h) return null;
      const sc = g.worldToScreen(h.center.x, h.center.y); const r = g.canvas.getBoundingClientRect(); return { x: r.left + (sc.x * r.width) / g.boardWidth, y: r.top + (sc.y * r.height) / g.boardHeight, id: h.id }; });
    await page.touchscreen.tap(pt.x, pt.y); await sleep(700);
    if (await G(() => window.__colonistGame.confirmBuild?.type === "robber" && !window.__colonistGame._robberTimer)) { await sleep(700); await tapEl("#dockPicker [data-victim]", false); } // several to rob: the robber waits until you choose
    for (let i = 0; i < 12 && (await G(() => window.__colonistGame.pendingAction === "robber" || window.__colonistGame.robberVictimOptions?.length > 0)); i++) {
      if (await G(() => window.__colonistGame.robberVictimOptions?.length > 0)) await tapEl("#dockPicker [data-steal]", false);
      await sleep(500);
    }
    const after = await G(SNAP); ok(after.robber !== before.robber && after.pa !== "robber", `${tag} Knight: the robber moved`, `${before.robber} -> ${after.robber}`);
    await shot("knight-done");
  }
  ok(errors.length === 0, `${tag}: no console errors`, errors.slice(0, 2).join(" | "));
  await ctx.close(); await b.close();
}
(async () => {
  await new Promise((r) => server.listen(PORT, r));
  for (const [W, H] of [[412, 923], [360, 780]]) if (!process.env.W || +process.env.W === W) for (const lang of ["nl", "en"]) if (!process.env.LANG1 || process.env.LANG1 === lang) await run(W, H, lang);
  server.close(); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
