// v2.0.1 zoom + tap: every legal spot is tappable at every zoom level and after panning (real touch taps on a phone).
//   node tests/zoomtap2001.js PORT      (server: node tests/serve.mjs ROOT PORT)   env REPORT=1 prints the numbers
// For each board (classic 4p, 5-6p, Seafarers, Lake, Isthmus, Random shape), each device (412x923 at 2.6 and 1) and each
// zoom (fit, +1 / +2 zoom-in presses, the zoom-out button back, a pinch, panned) and each action (set-up settlement,
// set-up road, build settlement / city / road, robber hex) a real touch tap is sent at the screen position of every legal
// spot (the renderer's own geometry through worldToScreen) and what the app selected is recorded.
const { chromium } = require("playwright");
const port = +process.argv[2] || 9931;
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BOARDS = [
  { id: "classic4", s: { mode: "classic", board: "classic", numBots: 3 } },
  { id: "classic56", s: { mode: "classic", board: "classic", numBots: 5 } },
  { id: "seafarers", s: { mode: "classic", board: "seafarers", map: "beginner", numBots: 3 } },
  { id: "lake", s: { mode: "classic", board: "lake", numBots: 3 } },
  { id: "isthmus", s: { mode: "classic", board: "isthmus", numBots: 3 } },
  { id: "shape", s: { mode: "classic", board: "shape", numBots: 3 } },
];
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;

// in-page helpers (installed once per page)
const INSTALL = () => {
  const g = () => window.__colonistGame;
  const client = (wx, wy) => { const G = g(), s = G.worldToScreen(wx, wy), r = G.canvas.getBoundingClientRect(); return { x: r.left + (s.x * r.width) / G.boardWidth, y: r.top + (s.y * r.height) / G.boardHeight }; };
  window.__zt = {
    client,
    node: (id) => { const n = g().geometry.nodes[id]; return client(n.x, n.y); },
    edge: (id, f = 0.5) => { const G = g(), e = G.geometry.edges[id], a = G.geometry.nodes[e.nodes[0]], b = G.geometry.nodes[e.nodes[1]]; return client(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f); },
    hex: (id) => { const h = g().geometry.hexes[id]; return client(h.center.x, h.center.y); },
    scale: () => ({ k: g().view.scale, fit: g()._fitScale, hs: g().geometry.hexSize }),
    // what is selected right now (and clear it)
    take: () => { const G = g(); const o = { cb: G.confirmBuild ? { type: G.confirmBuild.type, id: G.confirmBuild.id } : null, applied: window.__zt.applied.slice() }; window.__zt.applied.length = 0; G.confirmBuild = null; G.pendingAction = window.__zt.pa ?? G.pendingAction; return o; },
    applied: [],
  };
};

async function openPage(browser, dsf, seed) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 923 }, deviceScaleFactor: dsf, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript((seed) => {
    localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); localStorage.setItem("colonist.palette", "light"); localStorage.setItem("colonist.paletteAuto", "off");
    let a = seed >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, seed);
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
  await page.evaluate(INSTALL);
  return { ctx, page, errs };
}

// a fresh game, set-up phase, the human to place a settlement; applying is recorded, not done
async function startSetup(page, s) {
  await page.evaluate((s) => {
    const g = window.__colonistGame; g.startNewGame({ ...s, botStyleMode: "all", allPreset: "intermediate" });
  }, s);
  await sleep(600);
  await page.evaluate(() => {
    const g = window.__colonistGame; g._later = () => {}; g.stopAutoplay?.();
    const h = g.players.find((p) => p.isHuman);
    g.setupStep = g.setupQueue.findIndex((id) => id === h.id); g.currentPlayerIndex = h.id; g.setupAction = null; g.processSetupQueue();
    if (!g.setupAction) g.setupAction = "settlement";
    g._applyPiece = (p, cb) => { window.__zt.applied.push({ type: cb.type, id: cb.id }); return true; };
    g.confirmBuild = null; g.render();
  });
  await sleep(400);
}
// main phase: the human may build everything; a few pieces are on the board
async function startMain(page, s) {
  await page.evaluate((s) => { const g = window.__colonistGame; g.startNewGame({ ...s, botStyleMode: "all", allPreset: "intermediate" }); }, s);
  await sleep(600);
  return page.evaluate(() => {
    const g = window.__colonistGame; g._later = () => {}; g.stopAutoplay?.(); g._dropUndo?.();
    const geo = g.geometry; const h = g.players.find((p) => p.isHuman);
    // lay down a set-up for everybody (two settlements + roads each) through the real placement code
    const legalN = (p) => [...g.api.spots(p.id).settlement];
    g.setupPhase = true;
    for (let round = 0; round < 2; round += 1) g.players.forEach((p) => {
      g.currentPlayerIndex = p.id; g.setupAction = "settlement";
      const ns = legalN(p); if (!ns.length) return;
      const id = ns[(round * 7 + p.id * 3) % ns.length]; g.placeSettlement(p, id, true);
      g.setupAction = "road"; g.lastSetupNodeId = id;
      const rs = [...g.api.spots(p.id).road]; if (rs.length) { try { g.placeRoad(p, rs[0], { free: true, setupNode: id }); } catch (e) {} }
    });
    g.setupPhase = false; g.setupAction = null; g.phase = "main"; g.currentPlayerIndex = h.id; g.winner = null; g.freeRoadsRemaining = 0;
    g.pendingAction = null; g.confirmBuild = null; g.trayMode = null; g.confirmMode = "never";
    ["wood", "brick", "sheep", "wheat", "ore"].forEach((r) => { g.bank[r] -= 20 - h.resources[r]; h.resources[r] = 20; });
    g.sea?.onNewTurn?.();
    g._applyPiece = (p, cb) => { window.__zt.applied.push({ type: cb.type, id: cb.id }); return true; };
    g.render();
    return true;
  });
}
const SPOTS = (page, kind) => page.evaluate((kind) => {
  const sample = (a) => { const o = [...a]; return o.length <= 24 ? o : o.filter((_, i) => i % Math.ceil(o.length / 24) === 0); };
  const g = window.__colonistGame, h = g.players.find((p) => p.isHuman), S = g.api.spots(h.id, { free: false });
  if (kind === "hex") return sample(g.api.robberHexes(h.id));
  const set = kind === "road" ? S.road : kind === "city" ? S.city : S.settlement;
  const out = sample(set);
  if (kind === "road" && g.sea) { const sh = g.sea; /* ships share the edge ids; a road spot is enough */ }
  return out;
}, kind);

// the zoom levels: how the board got there is part of the matrix
async function setZoom(page, level) {
  await page.evaluate((level) => {
    const g = window.__colonistGame; g._stopViewMotion?.(); g._viewAnim = null;
    g.fitView?.(); g._userZoomed = false;
    const zoomAt = (f, cx, cy) => { const s = g.worldToScreen(cx, cy); g.zoomAt(s.x, s.y, f); };
    const cx = g.geometry.centerX, cy = g.geometry.centerY;
    if (level === "fit") {}
    else if (level === "in1") g.zoomBy(1.2);
    else if (level === "in3") { g.zoomBy(1.2); g.zoomBy(1.2); g.zoomBy(1.2); }
    else if (level === "max") { g.view.scale = g._maxScale(); g._clampView(); g._userZoomed = true; }
    else if (level === "out-from-max") { g.view.scale = g._maxScale(); g._clampView(); g._userZoomed = true; for (let i = 0; i < 12; i += 1) { g._animateView = (t) => Object.assign(g.view, t); g.zoomBy(1 / 1.2); } }
    else if (level === "pinch-in-out") {
      const W = g.boardWidth / 2, H = g.boardHeight / 2;
      g.zoomAt(W, H, 2.2); g.zoomAt(W + 40, H - 30, 0.6); g.zoomAt(W - 50, H + 60, 0.3);
    }
    else if (level === "pan") { g.zoomAt(g.boardWidth / 2, g.boardHeight / 2, 1.8); g.view.offsetX += 55; g.view.offsetY -= 40; }
    g._clampView?.(); g._viewChanged?.(); g.render();
  }, level);
  await sleep(250);
}
const LEVELS = ["fit", "in1", "in3", "max", "out-from-max", "pinch-in-out", "pan"];

(async () => {
  const b = await chromium.launch(); const errs = []; const R = [];
  for (const dsf of (process.env.EXTRA_ONLY ? [] : [2.6, 1])) {
    const { ctx, page, errs: e } = await openPage(b, dsf, 11); errs.push(...e);
    for (const B of BOARDS) {
      if (only && !only.includes(B.id)) continue;
      for (const phase of ["setup", "main"]) {
        const kinds = phase === "setup" ? ["settlement", "road"] : ["settlement", "city", "road", "hex"];
        for (const kind of kinds) {
          if (phase === "main" && kind === "city") { /* needs a settlement of the human: set-up gave two */ }
          if (phase === "setup") await startSetup(page, B.s); else await startMain(page, B.s);
          if (phase === "setup" && kind === "road") {
            // place the settlement for real first, then the road spots are the legal ones
            await page.evaluate(() => { const g = window.__colonistGame; const h = g.players.find((p) => p.isHuman); const id = [...g.api.spots(h.id).settlement][5]; g.placeSettlement(h, id, true); g.setupAction = "road"; g.lastSetupNodeId = id; g.render(); });
          }
          if (phase === "main") await page.evaluate((kind) => { const g = window.__colonistGame; g.pendingAction = kind === "hex" ? "robber" : kind; window.__zt.pa = g.pendingAction; g.render(); }, kind);
          for (const level of (dsf === 1 ? ["fit", "max", "pan"] : LEVELS)) {
            await setZoom(page, level);
            const spots = await SPOTS(page, kind); const sc = await page.evaluate(() => window.__zt.scale());
            const vis = [];
            for (const id of spots) {
              const p = await page.evaluate(([kind, id]) => { const z = window.__zt, g = window.__colonistGame; const q = kind === "road" ? z.edge(id) : kind === "hex" ? z.hex(id) : z.node(id); const r = g.canvas.getBoundingClientRect(); q.inside = q.x >= r.left + 2 && q.x <= r.right - 2 && q.y >= r.top + 2 && q.y <= r.bottom - 2 && document.elementFromPoint(q.x, q.y) === g.canvas; q.pa = g.pendingAction; return q; }, [kind, id]);
              if (!p.inside) continue;
              await page.touchscreen.tap(p.x, p.y); await sleep(60);
              const got = await page.evaluate(() => window.__zt.take());
              const sel = got.applied[0] || got.cb;
              vis.push({ id, pa: p.pa, hit: !!sel && sel.id === id && (kind === "hex" ? true : sel.type === kind || (kind === "road" && sel.type === "ship")), got: sel });
              if (phase === "main" && kind !== "hex") await page.evaluate(() => { const g = window.__colonistGame; g.confirmBuild = null; g.pendingAction = window.__zt.pa; });
            }
            R.push({ dsf, board: B.id, phase, kind, level, n: vis.length, total: spots.length, hit: vis.filter((v) => v.hit).length, miss: vis.filter((v) => !v.hit).slice(0, 3).map((v) => ({ id: v.id, got: v.got, pa: v.pa })), k: sc.k / sc.fit });
          }
        }
      }
    }
    await ctx.close();
  }

  // ── extra: finger behaviour (412x923 @2.6) ──
  {
    const { ctx, page, errs: e } = await openPage(b, 2.6, 5); errs.push(...e);
    const cdp = await ctx.newCDPSession(page);
    const touch = async (pts, hold = 40) => {
      await page.waitForFunction(() => !window.__colonistGame._coasting, null, { timeout: 5000 }).catch(() => {}); // pts: [[x,y],...] path of one finger, the hold time before lifting
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
      for (const q of pts.slice(1)) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: q[0], y: q[1] }] }); await sleep(16); }
      await sleep(hold);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(120);
    };
    for (const B of BOARDS) {
      if (only && !only.includes(B.id)) continue;
      await startSetup(page, B.s);
      for (const level of ["fit", "max"]) {
        await setZoom(page, level);
        const info = await page.evaluate(() => {
          const g = window.__colonistGame, h = g.players.find((p) => p.isHuman), z = window.__zt, S = g.api.spots(h.id), r = g.canvas.getBoundingClientRect();
          const vis = (q) => q.x > r.left + 30 && q.x < r.right - 30 && q.y > r.top + 30 && q.y < r.bottom - 30 && document.elementFromPoint(q.x, q.y) === g.canvas;
          const ids = [...S.settlement].filter((id) => vis(z.node(id)));
          // nearest-other-spot distance in css px, to know which offsets keep the intended spot the nearest
          const px = (id) => z.node(id);
          const ok = ids.filter((id) => ids.every((o) => o === id || Math.hypot(px(o).x - px(id).x, px(o).y - px(id).y) > 34)).slice(0, 5);
          const far = []; g.geometry.hexes.forEach((hx) => { const q = z.client(hx.center.x, hx.center.y); const dmin = Math.min(...[...S.settlement].map((id) => Math.hypot(px(id).x - q.x, px(id).y - q.y))); if (vis(q) && dmin > 26) far.push({ x: q.x, y: q.y }); });
          return { ok: ok.map((id) => ({ id, ...px(id) })), far: far.slice(0, 8) };
        });
        const tag = `${B.id} ${level}`;
        const sel = async () => page.evaluate(() => window.__zt.take().applied[0]);
        // slow tap (700 ms) on a legal spot places it (it used to open the hex callout)
        let okSlow = 0, okDrift = 0, okOff = 0, offN = 0;
        for (const sp of info.ok) {
          await touch([[sp.x, sp.y]], 700); const a = await sel(); if (a && a.id === sp.id) okSlow++;
          await touch([[sp.x, sp.y], [sp.x + 3, sp.y + 2], [sp.x + 6, sp.y + 5], [sp.x + 6, sp.y + 6]], 60); const b2 = await sel(); if (b2 && b2.id === sp.id) okDrift++;
          for (const [dx, dy] of [[9, 0], [-9, 0], [0, 9], [0, -9]]) { offN++; await touch([[sp.x + dx, sp.y + dy]], 40); const c = await sel(); if (c && c.id === sp.id) okOff++; }
          // a real drag (30 px) pans the board and selects nothing
          await touch([[sp.x, sp.y], [sp.x + 12, sp.y], [sp.x + 30, sp.y]], 40); const d = await sel(); if (d) ok(false, `${tag}: a 30 px drag selected ${JSON.stringify(d)}`);
          await page.evaluate(() => { window.__colonistGame.fitView(); window.__colonistGame._viewChanged?.(); }); await setZoom(page, level);
        }
        ok(okSlow === info.ok.length, `${tag}: a slow (700 ms) tap on a legal spot places it`, `${okSlow}/${info.ok.length}`);
        ok(okDrift === info.ok.length, `${tag}: a tap that drifts 8 px before lifting places the spot it landed on`, `${okDrift}/${info.ok.length}`);
        ok(okOff === offN, `${tag}: a tap 9 px off a legal spot still picks it (nearest legal)`, `${okOff}/${offN}`);
        let farHit = 0; for (const f of info.far) { await touch([[f.x, f.y]], 40); if (await sel()) farHit++; }
        ok(farHit === 0, `${tag}: a tap far from every legal spot selects nothing`, `${farHit}/${info.far.length}`);
      }

      // build mode (corner AND road both legal near each other): a road tapped 4 px off its middle is still that road
      {
        await startMain(page, B.s);
        const r = await page.evaluate(() => {
          const g = window.__colonistGame, h = g.players.find((p) => p.isHuman);
          for (let i = 0; i < 3; i += 1) { const rs = [...g.api.spots(h.id, { free: false }).road]; if (rs.length) g.placeRoad(h, rs[Math.floor(rs.length / 2)], { free: true }); }
          g.fitView(); g._userZoomed = false; g.render();
          const S = g.api.spots(h.id, { free: false }), geo = g.geometry, k = g.view.scale; let tot = 0, ok2 = 0;
          S.road.forEach((id) => { const e = geo.edges[id], a = geo.nodes[e.nodes[0]], c = geo.nodes[e.nodes[1]]; const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2;
            for (let i = 0; i < 8; i += 1) { const d = 4 / k, an = i * Math.PI / 4; tot += 1; const t = g._buildTargetAt(h, mx + Math.cos(an) * d, my + Math.sin(an) * d, "build"); if (t && t.type === "road" && t.id === id) ok2 += 1; } });
          return { tot, ok2, edgePx: geo.hexSize * k };
        });
        ok(r.tot === 0 || r.ok2 / r.tot >= 0.98, `${B.id} fit: build mode, a road tapped 4 px off its middle is that road (edge ${r.edgePx.toFixed(0)} px)`, `${r.ok2}/${r.tot}`);
      }
      // a resize after a zoom: the targets move with the board
      await startSetup(page, B.s); await setZoom(page, "pan");
      await page.setViewportSize({ width: 412, height: 800 }); await sleep(700);
      const rs = await page.evaluate(() => { const g = window.__colonistGame, h = g.players.find((p) => p.isHuman), z = window.__zt, r = g.canvas.getBoundingClientRect(); const S = [...g.api.spots(h.id).settlement].map((id) => ({ id, ...z.node(id) })).filter((q) => q.x > 20 && q.x < r.right - 20 && q.y > r.top + 20 && q.y < r.bottom - 20 && document.elementFromPoint(q.x, q.y) === g.canvas); return S.slice(0, 6); });
      let nr = 0; for (const sp of rs) { await page.touchscreen.tap(sp.x, sp.y); await sleep(80); const a = await page.evaluate(() => window.__zt.take().applied[0]); if (a && a.id === sp.id) nr++; }
      ok(rs.length > 0 && nr === rs.length, `${B.id}: after a resize every visible legal spot is still tappable`, `${nr}/${rs.length}`);
      await page.setViewportSize({ width: 412, height: 923 }); await sleep(500);
    }
    await ctx.close();
  }
  await b.close();
  for (const r of R) {
    if (process.env.REPORT || r.hit !== r.n) console.log(`${r.hit === r.n ? "  " : "!!"} dsf${r.dsf} ${r.board} ${r.phase}/${r.kind} ${r.level} (k/fit ${r.k.toFixed(2)}): ${r.hit}/${r.n} visible spots selected (of ${r.total})${r.hit !== r.n ? " miss " + JSON.stringify(r.miss) : ""}`);
  }
  const tot = R.reduce((a, r) => a + r.n, 0), hit = R.reduce((a, r) => a + r.hit, 0);
  console.log(`TOTAL ${hit}/${tot} = ${(100 * hit / tot).toFixed(1)}%`);
  ok(hit === tot, "every visible legal spot is selected by a tap on it, at every zoom and after panning");
  ok(errs.length === 0, "no page errors", errs.slice(0, 3));
  console.log(fails ? `FAILS ${fails}` : "ALL PASS"); process.exit(fails ? 1 : 0);
})();
