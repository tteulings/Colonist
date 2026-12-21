// w78 Roar Special harbours on a phone: "the harbours don't work, the labels are not always clear" / "the bottom label still does not run
// nicely, there seems to be more sea room". On a 360 px phone Roar Special's 12 px harbour pills are wider than its small hexes (pill scale
// ~2.5): two harbours facing each other along the bottom row collided, the one that gave way slid far out along its normal (a long dock to a
// pill well below the island), and that pill lay past the edge of the renderer's baked layer (a fixed 175 art units round the hexes): it was
// baked off it, so a 2:1 harbour showed only its two docks running out to sea (and the side pills lost a sliver of their edge).
//   node tests/harbours-w78.js PORT      (server: node tests/serve.mjs ROOT PORT)     ONLY=headless | ONLY=browser
// 1. headless, 300 seeds x the phone pill sizes (scale 1.71-2.64 with the fit's coast gap): Roar Special's pills keep the board's one coast
//    gap (default, a little smaller, or turned off the normal: "tilt"), at most 1 in 100 still slides out, never two pills touch, every pill
//    lies out at sea and its docks end on its rules edge's two corners; Classic (19 hexes) and the 5-6 player island lay out exactly as before
//    (no "tilt" there);
// 2. the browser, Roar Special at 360 x 700 (Rush and Classic) and 360 x 780, the Classic island at 360 x 700: the renderer's baked layer
//    reaches every harbour pill (and its ship), and the island with its pills lies inside the visible board area;
// 3. w80 (the user chose option B: no offer room): Roar Special Rush at 360 x 700 in play keeps no room for a bot's offer above the hand: the
//    fitted board is taller than with the old reserved band (OFFER_ROOM 86 px) and its bottom reaches into that former band; a bot's offer
//    card then lies over the board, on top of it (the topmost element at its Accept button) and a tap on Accept takes the offer, not the board.
const port = +process.argv[2] || 9181, ONLY = process.env.ONLY || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };

async function headless() {
  const { makeBoard } = await import("../src/sim/rules/boards.js");
  const { harbourBadges } = await import("../src/themes/art-util.js");
  const fit = {}, bad = {}; const note = (k, s) => { (bad[k] ||= []).length < 4 && bad[k].push(s); };
  let n = 0;
  for (const [s, clear] of [[1.71, 55], [1.86, 70], [2.45, 92], [2.64, 93]]) for (let seed = 1; seed <= 300; seed += 1) {
    const B = makeBoard({ kind: "classic-double", seed, players: 4 }), G = B.geometry, u = G.hexSize / 100;
    const q = harbourBadges({ geometry: G, ports: B.ports, isMobileLayout: true, settings: { board: "double" }, _hClear: clear }, s);
    q.forEach((b, i) => {
      n += 1; fit[b.fit] = (fit[b.fit] || 0) + 1;
      const e = G.edges[B.ports[i].edgeId];
      if ([b.a.id, b.b.id].sort().join() !== [...e.nodes].sort().join()) note("draw", `seed ${seed} s ${s}: pill ${i} on corners ${b.a.id},${b.b.id}, rules edge ${e.nodes}`);
      b.piers.forEach(([c]) => { if (!e.nodes.includes(c.id)) note("draw", `seed ${seed} s ${s}: a dock of pill ${i} starts on corner ${c.id}`); });
      const hc = G.hexes[e.hexIds[0]].center, m = { x: (G.nodes[e.nodes[0]].x + G.nodes[e.nodes[1]].x) / 2, y: (G.nodes[e.nodes[0]].y + G.nodes[e.nodes[1]].y) / 2 };
      const px = G.centerX + b.x * u, py = G.centerY + b.y * u;
      if (!((px - m.x) * (m.x - hc.x) + (py - m.y) * (m.y - hc.y) > 0)) note("sea", `seed ${seed} s ${s}: pill ${i} not out at sea`);
      if (G.hexes.some((h) => h.resource !== "sea" && Math.hypot(h.center.x - px, h.center.y - py) < G.hexSize * 0.86)) note("sea", `seed ${seed} s ${s}: pill ${i} over land`);
    });
    for (let i = 0; i < q.length; i += 1) for (let j = i + 1; j < q.length; j += 1) {
      const a = q[i], c = q[j];
      if (Math.max(Math.abs(a.x - c.x) - (a.w + c.w) / 2, Math.abs(a.y - c.y) - (a.h + c.h) / 2) < 5 * Math.min(s, 1.6) - 0.01) note("overlap", `seed ${seed} s ${s}: pills ${i} and ${j} touch`);
    }
  }
  const out = n - (fit.default || 0) - (fit.shrink || 0) - (fit.tilt || 0);
  ok(out <= n / 100, `Roar Special, phone pill sizes: the pills keep the board's coast gap (default / shrink / tilt), at most 1 in 100 slides out`, fit);
  ok(!bad.overlap, "Roar Special: no two pills touch", bad.overlap || "");
  ok(!bad.draw && !bad.sea, "Roar Special: every pill out at sea, its docks on its rules edge's two corners", [bad.draw, bad.sea].filter(Boolean));
  // the other boards: no tilt (their layout is unchanged)
  let tiltElsewhere = 0;
  for (const [kind, players] of [["classic", 4], ["classic", 6]]) for (let seed = 1; seed <= 60; seed += 1) {
    const B = makeBoard({ kind, seed, players });
    [1.38, 1.9, 2.4].forEach((s) => harbourBadges({ geometry: B.geometry, ports: B.ports, isMobileLayout: true, settings: { board: "island" }, _hClear: 60 }, s).forEach((b) => { if (b.fit === "tilt") tiltElsewhere += 1; }));
  }
  ok(!tiltElsewhere, "Classic island and the 5-6 player island: no pill tilts (laid out as before)", tiltElsewhere);
}

// w80: user chose no offer room (option B)
const R80 = 86; // the old OFFER_ROOM (w66), only to measure against
async function noOfferRoom(page, G, tag) {
  await G(async () => { const g = window.__colonistGame, t0 = Date.now(); // finish the set-up (the human's picks made for it)
    while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue?.[g.setupStep]] || g.currentPlayer;
      if (p && p.isHuman) { try { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") { for (const e of g.geometry.edges.filter((x) => x.owner == null && x.nodes.includes(g.lastSetupNodeId))) { g._commitSetup(p, { type: "road", id: e.id }); if (g.setupAction !== "road") break; } } } catch (_) {} }
      await new Promise((r) => setTimeout(r, 120)); } });
  await page.waitForFunction(() => document.body.classList.contains("rush-live"), null, { timeout: 15000 }).catch(() => {});
  await G(() => { const g = window.__colonistGame; g.rush.offers = []; g._lastOffersKey = null; g.render(); document.querySelectorAll("#dockTip").forEach((e) => (e.hidden = true)); g.fitView(); });
  await sleep(1200);
  const f = await G(() => { const g = window.__colonistGame, { box, vp } = g._viewFrame(), v = g.view, cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth;
    const bw = box.maxX - box.minX, bh = box.maxY - box.minY, fit = Math.min(vp.W / bw, vp.H / bh);
    const slack = vp.H - bh * fit, R = 86, d = slack >= 2 * R ? 0 : slack >= R ? 2 * R - slack : R; // the w66 reservation (R: OFFER_ROOM), for comparison
    const oldFit = Math.min(vp.W / bw, (vp.H - d) / bh);
    const fan = parseFloat(getComputedStyle(g.app).getPropertyValue("--fan-h")) || 112;
    const formerBand = cv.top + (g.boardHeight - (fan - g._handLip() + 12) - R) * k; // the old band's top edge (BOARD_MARGIN 12)
    return { live: !g.setupPhase && document.body.classList.contains("rush-live"), scale: +v.scale.toFixed(4), fit: +fit.toFixed(4), oldFit: +oldFit.toFixed(4), hNow: +(bh * fit * k).toFixed(1), hOld: +(bh * oldFit * k).toFixed(1),
      landBot: +(cv.top + (v.offsetY + box.maxY * v.scale) * k).toFixed(1), frameBot: +(cv.top + (vp.t + vp.H) * k).toFixed(1), formerBand: +formerBand.toFixed(1) }; });
  console.log(`w80 ${tag}: ${JSON.stringify(f)}`);
  ok(f.live && f.frameBot > f.formerBand + R80 / 2 && Math.abs(f.scale - f.fit) <= f.fit * 0.02 && f.fit > f.oldFit * 1.15, `${tag} w80: in play the Rush board's fit frame runs past the former offer band (no room kept), the board taller than with it`, f);
  ok(f.landBot > f.formerBand + 4, `${tag} w80: the board's bottom reaches into the former offer band`, f);
  await G(() => { const g = window.__colonistGame; g.players[1].resources.wood += 2; g._me().resources.brick += 2; const z = () => Object.fromEntries(Object.keys(g._me().resources).map((r) => [r, 0]));
    g.rush.offers.push({ id: 980, fromId: 1, give: { ...z(), wood: 1 }, want: { ...z(), brick: 1 }, armed: true, expiresAt: g.rush.clockMs + 60000 }); g._lastOffersKey = null; g.render(); });
  await sleep(700);
  const o = await G(() => { const g = window.__colonistGame, a = document.querySelector('#rushOffers [data-accept="980"]'), r = a?.getBoundingClientRect(), c = document.querySelector("#rushOffers .rush-offer:last-child")?.getBoundingClientRect();
    if (!r) return { none: true };
    const x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y), cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth, { box } = g._viewFrame();
    const landBot = cv.top + (g.view.offsetY + box.maxY * g.view.scale) * k;
    return { x, y, onTop: top === a || a.contains(top), over: !!c && c.top < landBot, cardTop: c && +c.top.toFixed(1), landBot: +landBot.toFixed(1), disabled: a.disabled, brick: g._me().resources.brick, wood: g._me().resources.wood }; });
  ok(!o.none && o.onTop && !o.disabled && o.over, `${tag} w80: a bot's offer lies over the board's bottom, its Accept button the topmost element there`, o);
  if (!o.none) await page.touchscreen.tap(o.x, o.y);
  await sleep(600);
  const t = await G(() => { const g = window.__colonistGame; return { left: g.rush.offers.some((x) => x.id === 980), brick: g._me().resources.brick, wood: g._me().resources.wood, confirm: !!g.confirmBuild, pending: g.pendingAction || null }; });
  ok(!t.left && t.brick === o.brick - 1 && t.wood === o.wood + 1 && !t.confirm, `${tag} w80: a tap on Accept takes the offer (the board under the card gets no tap)`, { o, t });
}

async function browser() {
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const b = await chromium.launch();
  const runs = [["double", "rush", 360, 700, "en", 4], ["double", "rush", 360, 700, "en", 51], ["double", "classic", 360, 700, "nl", 1], ["double", "rush", 360, 780, "nl", 51], ["island", "classic", 360, 700, "en", 1]];
  for (const [board, mode, w, h, lang, seed] of runs) {
    const tag = `${board} ${mode} ${w}x${h} ${lang} seed ${seed}`;
    const { page, errors, ctx } = await T.newPage(b, { seed, speed: 25, palette: "light", viewport: { width: w, height: h }, port });
    const G = (f, a) => page.evaluate(f, a);
    await G((lang) => { localStorage.setItem("colonist_lang", lang); sessionStorage.setItem("keep", "1"); }, lang);
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(300);
    await page.locator(`.hm-quick [data-q="board:${board}"]`).tap(); await sleep(200);
    await page.locator(`.hm-quick [data-q="mode:${mode}"]`).tap(); await sleep(200);
    await page.locator("[data-home=start]").tap();
    await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
    await page.waitForFunction(() => { const g = window.__colonistGame; return g.setupPhase && g.currentPlayer?.isHuman && g.setupAction === "settlement"; }, null, { timeout: 30000 }).catch(() => {});
    await G(() => window.__colonistGame.fitView()); await sleep(1500);
    const r = await G(() => {
      const g = window.__colonistGame, R = g.boardRenderer, L = R.layer, B = R.artBounds();
      const pd = R.portData(), off = [];
      pd.forEach(({ badge: q }, i) => {
        const boxes = [[q.x, q.y, q.w / 2, q.h / 2], ...(q.ship ? [[q.ship.x, q.ship.y, q.ship.w / 2, q.ship.h / 2]] : [])];
        boxes.forEach(([x, y, hw, hh]) => { if (x - hw < B.minX || x + hw > B.minX + B.W || y - hh < B.minY || y + hh > B.minY + B.H) off.push([i, g.ports[i].type, Math.round(x), Math.round(y)]); });
        if (L && (q.y + q.h / 2 > L.minY + L.H || q.y - q.h / 2 < L.minY || q.x + q.w / 2 > L.minX + L.W || q.x - q.w / 2 < L.minX)) off.push(["layer", i]);
      });
      const v = g.view, cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth;
      const cards = [...document.querySelectorAll("#resourceCardStrip .card")].map((e) => e.getBoundingClientRect()).filter((x) => x.height > 8);
      const bot = Math.min(cv.bottom, ...cards.map((x) => x.top));
      const pills = g._labelRects(v).map((x) => ({ t: cv.top + x.t * k, b: cv.top + x.b * k, l: cv.left + x.l * k, r: cv.left + x.r * k }));
      const cut = pills.filter((p) => p.b > bot - 8 || p.t < cv.top || p.l < -0.5 || p.r > innerWidth + 0.5).length;
      return { off, cut, mode: g.settings.mode, fits: pd.map((p) => p.badge.fit).join(",") };
    });
    ok(!r.off.length, `${tag}: the baked layer reaches every harbour pill and ship (none baked off its edge)`, r);
    ok(!r.cut, `${tag}: every harbour pill inside the visible board area at Fit`, r);
    if (mode === "rush" && h === 700 && seed === 4) await noOfferRoom(page, G, tag);
    ok(!errors.length, `${tag}: no page errors`, errors.slice(0, 3));
    await ctx.close();
  }
  await b.close();
}

(async () => {
  if (ONLY !== "browser") await headless();
  if (ONLY !== "headless") await browser();
  console.log(`${checks} checks, ` + (fails ? `${fails} FAILED` : "ALL OK"));
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
