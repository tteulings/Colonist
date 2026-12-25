// w99 Christmas on the 3D boards (src/board3d/season3d.js): the realistic world and the living island get their winter in the season, with no
// draw call more and no texture from outside; outside the season, or with the setting "Seasonal look" off, nothing of it; on 31 December and
// 1 January (New Year's Eve over Christmas) the 3D board stays Christmas.
//   node tests/season3d-w99.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT; draws in software, give it some minutes)
const { chromium } = require("playwright"); const path = require("path");
const port = +process.argv[2] || 9620, OUT = process.argv[3] || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); };

(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const errors = [];
  const open = async ({ force = "xmas", season = "on", island = "world", pal = "light" } = {}) => {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); },
      { colonist_board3d: "3d", colonist_board3d_island: island, colonist_lang: "nl", "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.botSpeed": "0", colonist_board3d_swing: "always", colonist_sound: "off", colonist_review_auto: "off", "colonist.seasonForce": force, "colonist.season": season });
    // every draw call of the page, counted at the graphics context and summed per frame (three's own counter is reset by each render pass)
    await ctx.addInitScript(() => { const P = window.WebGL2RenderingContext?.prototype; if (!P) return; let n = 0; window.__dc = { frames: [] };
      for (const k of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) { const f = P[k]; if (f) P[k] = function (...a) { n += 1; return f.apply(this, a); }; }
      const tick = () => { if (n) { window.__dc.frames.push(n); if (window.__dc.frames.length > 400) window.__dc.frames.shift(); } n = 0; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`);
    await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 60000 });
    return { ctx, page, G: (f, a) => page.evaluate(f, a), shot: async (n) => { if (OUT) await page.screenshot({ path: path.join(OUT, n + ".png") }); } };
  };
  // a game on a map, set up at once, the 3D board up: what it draws
  const game = async (p, board, bots, { road = false, look = null } = {}) => {
    await p.G((o) => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: o.board, ...(o.board === "seafarers" ? { map: "beginner", winPoints: 14 } : {}), numBots: o.bots, ...(o.look ? { look: o.look } : {}), seed: 4242, botStyleMode: "all", allPreset: "intermediate" }); g.home?.hide?.(); g.resolveRobber = async () => {}; }, { board, bots, look });
    for (let i = 0; i < 300; i += 1) { if (await p.G(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; const q = g.players[g.setupQueue[g.setupStep]]; if (q?.isHuman && g.setupAction) { const l = [...g.api.spots(q.id)[g.setupAction]]; if (l.length) g._applyPiece(q, { type: g.setupAction, id: l[l.length >> 1] }, true); } return false; })) break; await sleep(200); }
    const up = await p.page.waitForFunction(() => { const v = window.__colonistGame._b3d; return v.shown && v.board?.ready !== false && !v.board.swinging; }, null, { timeout: 120000 }).then(() => true, () => false); await sleep(2500);
    const m = await measure(p); await calm(p);
    return p.G((o) => { const g = window.__colonistGame, v = g._b3d; return { ...o, style: v.style, players: g.players.length, cls: document.documentElement.className }; }, { up, ...m });
  };
  const COUNT = `(async () => { const bd = window.__colonistGame._b3d.board; window.__dc.frames = []; for (let k = 0; k < 16; k += 1) { bd?.touch?.(); await new Promise((r) => setTimeout(r, 200)); } const f = [...window.__dc.frames].sort((a, b) => a - b); return { calls: f.length ? f[f.length >> 1] : 0, frames: f.length, low: f[0], high: f[f.length - 1], three: bd?.info?.()?.calls }; })()`;
  const measure = (p) => p.G(async (C) => { const bd = window.__colonistGame._b3d.board, c = await (0, eval)(C); return { ...c, tex: bd?.info?.()?.tex, land: /w99 snow by night/.test(bd?._?.world?.landMat?.fragmentShader || "") }; }, COUNT);
  const calm = async (p) => { await p.G(() => document.querySelectorAll("[data-decline]").forEach((b) => b.click())); await sleep(600); }; // no trade offer over the picture
  const seasonOn = async (p) => { await p.G(() => { localStorage.setItem("colonist.season", "on"); window.dispatchEvent(new Event("colonist-season")); window.__colonistGame._b3d.seasonChanged(); }); await sleep(1500);
    await p.page.waitForFunction(() => { const v = window.__colonistGame._b3d; return v.shown && v.board?.ready !== false && !v.board.swinging; }, null, { timeout: 120000 }).catch(() => {}); await sleep(4000); return measure(p); };
  const seasonOff = async (p) => { await p.G(() => { localStorage.setItem("colonist.season", "off"); window.dispatchEvent(new Event("colonist-season")); window.__colonistGame._b3d.seasonChanged(); }); await sleep(1500);
    await p.page.waitForFunction(() => { const v = window.__colonistGame._b3d; return v.shown && v.board?.ready !== false && !v.board.swinging; }, null, { timeout: 120000 }).catch(() => {}); await sleep(4000); return measure(p); };
  // the white player's road on the coast: set on the board state as a real road is, drawn, zoomed so that it is in the middle; ok only if it is there
  const whiteRoad = async (p, name) => {
    const rd = await p.G(() => { const g = window.__colonistGame, G = g.geometry, bd = g._b3d.board, land = (id) => G.hexes[id] && G.hexes[id].resource !== "sea", white = g.players.find((q) => /wit|white/i.test(q.name || "")), port = new Set((g.ports || []).map((q) => q.edgeId)), cv = g._b3d.canvas.getBoundingClientRect();
      const mid = (i) => { const e = bd.state.edges[i], [a, c] = e.nodes.map((k) => bd.state.nodes[k]); return bd.project((a.x + c.x) / 2, 0.16, (a.z + c.z) / 2); }, aim = [cv.width / 2, cv.height * 0.42];
      const c = G.edges.map((e, i) => ({ e, i })).filter(({ e, i }) => e.owner == null && !port.has(i) && (e.hexIds || []).filter(land).length === 1 && e.nodes.every((n) => !G.nodes[n].structure)).map((o) => ({ ...o, q: mid(o.i) })).sort((x, y) => Math.hypot(x.q[0] - aim[0], x.q[1] - aim[1]) - Math.hypot(y.q[0] - aim[0], y.q[1] - aim[1]))[0];
      if (!c || !white) return { ok: false, why: !white ? "no white player" : "no free coast edge" };
      const inst = () => { let n = 0; bd._.scene.traverse((o) => { if (o.isInstancedMesh) n += o.count; }); return n; }, before = inst();
      G.edges[c.i].owner = white.id; white.roads.add(c.i); g.render?.(); g._b3d.sync(); window.__road = { i: c.i, before, inst, mid };
      return { ok: true, edge: c.i, white: white.name, before }; });
    if (!rd.ok) return rd;
    await sleep(3000); const q0 = await p.G(() => window.__road.mid(window.__road.i)); await p.G((q) => window.__colonistGame._b3d.board.closer?.(q[0], q[1]), q0); await sleep(3500);
    await p.G(() => { const bd = window.__colonistGame._b3d.board, e = bd.state.edges[window.__road.i], [a, c] = e.nodes.map((k) => bd.state.nodes[k]); bd.view.x = (a.x + c.x) / 2; bd.view.z = (a.z + c.z) / 2; bd.touch?.(); }); await sleep(1500); await calm(p); // the road in the middle
    const r = await p.G((w) => { const g = window.__colonistGame, bd = g._b3d.board, R = window.__road, q = R.mid(R.i), cv = g._b3d.canvas.getBoundingClientRect();
      return { ...w, owner: g.geometry.edges[R.i].owner, ownerIs: g.geometry.edges[R.i].owner === g.players.find((x) => /wit|white/i.test(x.name || "")).id, drawn: bd.state.edges[R.i].owner != null, inst: R.inst() - R.before, at: q.map(Math.round), middle: q[0] > cv.width * 0.25 && q[0] < cv.width * 0.75 && q[1] > cv.height * 0.2 && q[1] < cv.height * 0.7 }; }, rd);
    await p.shot(name); return { ...r, ok: r.ownerIs && r.drawn && r.inst > 0 && r.middle };
  };
  // a real tap on the setup corner and then the road spot nearest the tree: each must pick that spot (the tree is not in the picking)
  const tapGame = async (p, board, bots) => {
    await p.G((o) => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: o.board, numBots: o.bots, seed: 4242, botStyleMode: "all", allPreset: "intermediate" }); g.home?.hide?.(); g.resolveRobber = async () => {}; }, { board, bots });
    const taps = [];
    for (let i = 0; i < 400; i += 1) {
      const st = await p.G(async (done) => { const g = window.__colonistGame; if (!g.setupPhase) return { end: true }; const q = g.players[g.setupQueue[g.setupStep]], v = g._b3d; if (!q?.isHuman || !g.setupAction) return {};
        const act = g.setupAction, l = [...g.api.spots(q.id)[act]];
        if (done.includes(act) || !v.shown || !v.board?.state || v.board.swinging) { if (done.includes(act) && l.length) g._applyPiece(q, { type: act, id: l[l.length >> 1] }, true); return {}; }
        const T = await import("./src/board3d/tree-spot.js"), tree = [...T.placed.values()].sort((a, b) => b.s - a.s)[0], B = v.board.state; if (!tree) return { end: true, why: "no tree" };
        const at = (id) => { if (act === "road") { const [a, c] = B.edges[id].nodes.map((k) => B.nodes[k]); return [(a.x + c.x) / 2, (a.z + c.z) / 2]; } return [B.nodes[id].x, B.nodes[id].z]; };
        const want = l.map((id) => ({ id, d: Math.hypot(at(id)[0] - tree.x, at(id)[1] - tree.z) })).sort((a, b) => a.d - b.d)[0]; if (!want) return {};
        const [x, z] = at(want.id), s = v.board.project(x, 0.16, z), r = v.canvas.getBoundingClientRect(); return { act, want: want.id, d: +want.d.toFixed(2), px: r.left + s[0], py: r.top + s[1], tree };
      }, taps.map((t) => t.act));
      if (st.end) { if (st.why) taps.push(st); break; }
      if (st.act) { await p.page.touchscreen.tap(st.px, st.py); await sleep(900);
        let got = await p.G((o) => { const g = window.__colonistGame, G = g.geometry, me = g.players.find((x) => x.isHuman); return o.act === "road" ? G.edges[o.want].owner === me.id : G.nodes[o.want].owner === me.id; }, st);
        if (!got) { await p.page.touchscreen.tap(st.px, st.py); await sleep(900); got = await p.G((o) => { const g = window.__colonistGame, G = g.geometry, me = g.players.find((x) => x.isHuman); return o.act === "road" ? G.edges[o.want].owner === me.id : G.nodes[o.want].owner === me.id; }, st); }
        taps.push({ act: st.act, want: st.want, fromTree: st.d, px: Math.round(st.px), py: Math.round(st.py), got }); continue; }
      await sleep(200);
    }
    for (let i = 0; i < 300; i += 1) { if (await p.G(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; const q = g.players[g.setupQueue[g.setupStep]]; if (q?.isHuman && g.setupAction) { const l = [...g.api.spots(q.id)[g.setupAction]]; if (l.length) g._applyPiece(q, { type: g.setupAction, id: l[l.length >> 1] }, true); } return false; })) break; await sleep(200); }
    await p.page.waitForFunction(() => { const v = window.__colonistGame._b3d; return v.shown && v.board?.ready !== false && !v.board.swinging; }, null, { timeout: 120000 }).catch(() => {}); await sleep(2500); await calm(p);
    return taps;
  };
  try {
    // 1. the season's parts as such, without a board: what a material of the world gets in and out of the season
    let p = await open({ force: "xmas" });
    const unit = await p.G(async () => {
      const S = await import("./src/board3d/season3d.js"), L = await import("./src/themes/season.js"), fake = () => ({ isShaderMaterial: true, fragmentShader: "x /* pasture by moonlight */ y" });
      const at = (force, season = "on") => { localStorage.setItem("colonist.seasonForce", force); localStorage.setItem("colonist.season", season); const m = S.seasonWorld(fake()); return /w99 snow by night/.test(m.fragmentShader); };
      const r = { xmas: at("xmas"), newyear: at("newyear"), none: at("none"), off: at("xmas", "off"), ny: ["2026-12-31", "2027-01-01"].map((d) => !!L.seasonFor(new Date(d + "T12:00"))?.snow) };
      localStorage.setItem("colonist.seasonForce", "xmas"); localStorage.setItem("colonist.season", "on"); return r;
    });
    ok(unit.xmas && unit.newyear && !unit.none && !unit.off, "the world's materials: winter in the season (Christmas, and New Year's Eve), none outside it or with the setting off", unit);
    ok(unit.ny.every(Boolean), "31 December and 1 January: the 3D board stays Christmas (New Year's Eve keeps the snow)", unit.ny);
    await p.ctx.close();

    const part = process.env.PART || "";
    if (!part || part === "world") {
    // 2. the world with 6 players (the white player among them), in the season and without it: the same number of draw calls
    p = await open({ force: "xmas" }); const w1 = await game(p, "island", 5); await p.shot("w99-world6-360-light-xmas");
    const rd = await whiteRoad(p, "w99-world6-360-light-xmas-whiteroad");
    ok(rd.ok, "the world (6 players): a white player's road on the coast, in the middle of the picture, drawn", rd);
    const w0 = await seasonOff(p); await p.ctx.close();
    ok(w1.up && w1.style === "world" && w1.land && w1.players === 6, "the world (6 players): in the season its ground and things have their winter", w1);
    ok(!w0.land, "the same world, the setting off: nothing of it", w0);
    ok(w1.calls > 10 && w0.calls > 10 && w1.calls <= w0.calls + 2 && w1.tex === w0.tex, `the same world: draw calls ${w0.calls} with the setting off, ${w1.calls} in the season (at most 2 more), no texture more (${w0.tex} / ${w1.tex})`, { w0, w1 });

    }
    if (!part || part === "island") {
    // 3. the living island (another map): the same, and the setting off gives the plain island
    p = await open({ force: "xmas", island: "island" }); const i1 = await game(p, "lake", 3); await p.shot("w99-island-lake-360-light-xmas-coasttree");
    const i0 = await seasonOff(p), i2 = await seasonOn(p); await p.ctx.close();
    ok(i1.up && i1.style !== "world" && i2.calls > 10 && i0.calls > 10 && i2.calls <= i0.calls + 2, `the same living island (Lake): draw calls ${i0.calls} with the setting off, ${i2.calls} with it on again (${i1.calls} when it was new)`, { i0, i1, i2 });
    }
    if (process.env.MIST) { p = await open({ force: "xmas", island: "island" }); const f1 = await game(p, "fog", 3); await p.shot("w99-island-fog-360-light-xmas"); await p.ctx.close(); ok(f1.up, "the living island (Mist) in the season: up", f1); }

    if (!part || part === "world") {
    p = await open({ force: "xmas" }); const d4 = await game(p, "island", 3); await p.shot("w99-world4-360-light-xmas"); await p.ctx.close();
    ok(d4.up && d4.style === "world" && d4.land, "the world (4 players) by day in the season: up", d4);
    // 4. the world at night: the desert tree's star, balls and lights, close by (a picture); the snow does not glow
    p = await open({ force: "xmas", pal: "night" }); const n1 = await game(p, "island", 3);
    const at = await p.G(() => { const bd = window.__colonistGame._b3d.board, h = bd.state?.hexes?.find((x) => x.resource === "desert"); if (!h) return null; const q = bd.project(h.x, 0.3, h.z); bd.closer?.(q[0], q[1]); return q.map(Math.round); });
    await sleep(3500); await calm(p); await p.shot("w99-world-360-night-desert-tree"); await p.ctx.close();
    ok(n1.up && n1.style === "world" && n1.land && at, "the world at night in the season: up, with its winter; the desert tree seen close by", { n1, at });
    }
    if (part === "final") {
    // the release pictures: the white road on the rim; the world by day with its tree (and a real tap beside it); the living island with 6; night close by
    p = await open({ force: "xmas" }); const f6 = await game(p, "island", 5); const wr = await whiteRoad(p, "final-whiteroad"); await p.ctx.close();
    ok(f6.up && f6.style === "world" && wr.ok, "the world (6 players): the white road on the coast, owned, drawn, in the middle (a picture)", wr);
    p = await open({ force: "xmas" }); const taps = await tapGame(p, "island", 3); await p.shot("final-world4-day-tree");
    const dt = await p.G(async () => { const T = await import("./src/board3d/tree-spot.js"), d = window.__colonistGame._b3d.board.state.hexes.find((h) => h.resource === "desert"); return d ? T.placed.get(d.id) || null : null; });
    ok(!!dt, "the world (4 players): the desert has its tree", dt);
    const tz = await p.G(() => { const bd = window.__colonistGame._b3d.board, h = bd.state?.hexes?.find((x) => x.resource === "desert"); if (!h) return null; const q = bd.project(h.x, 0.3, h.z); bd.closer?.(q[0], q[1]); return q.map(Math.round); }); await sleep(3500); await calm(p); await p.shot("final-world4-day-tree-close"); await p.ctx.close();
    ok(taps.length >= 2 && taps.every((t) => t.got), "a real tap on the corner and on the road spot nearest the tree picks that spot", taps);
    p = await open({ force: "xmas", pal: "night" }); const n2 = await game(p, "island", 3);
    const nz = await p.G(() => { const bd = window.__colonistGame._b3d.board, h = bd.state?.hexes?.find((x) => x.resource === "desert"); if (!h) return null; const q = bd.project(h.x, 0.3, h.z); bd.closer?.(q[0], q[1]); return q.map(Math.round); });
    await sleep(3500); await calm(p); await p.shot("final-world-night-close"); await p.ctx.close();
    ok(n2.up && n2.land && nz, "the world at night, close by: up", { n2, nz, tz });
    p = await open({ force: "xmas", island: "island" }); const l6 = await game(p, "island", 5); await p.shot("final-island6-day"); await p.ctx.close();
    ok(l6.up && l6.style !== "world" && l6.players === 6, "the living island (6 players) by day in the season: up", l6);
    }
    if (part === "w104") { // w104 the living island: a dark line round the white player's pieces (all year); in the season a little snow on the inner beach
    const zoomOn = async (p, at) => { await p.G((q) => { const bd = window.__colonistGame._b3d.board; const s = bd.project(q[0], 0.2, q[1]); bd.closer?.(s[0], s[1]); }, at); await sleep(3500); await p.G((q) => { const bd = window.__colonistGame._b3d.board; bd.view.x = q[0]; bd.view.z = q[1]; bd.touch?.(); }, at); await sleep(1500); await calm(p); };
    const ivory = (p) => p.G(() => { const g = window.__colonistGame, th = g.theme, B = g._b3d.board.state, me = g.players.find((x) => th.seatKeys?.[x.id] === "ivory"); if (!me) return null; const n = B.nodes.find((q) => q.owner === me.id && q.structure); return n ? { who: me.name, at: [n.x, n.z] } : null; });
    if (!process.env.SHIPS) {
    p = await open({ force: "xmas", island: "island" }); const i6 = await game(p, "island", 5); await p.shot("w104-island6-xmas");
    const iv = await ivory(p); if (iv) { await zoomOn(p, iv.at); await p.shot("w104-island6-xmas-white"); }
    const off = await seasonOff(p); if (iv) { await zoomOn(p, iv.at); await p.shot("w104-island6-off-white"); } const on = await seasonOn(p); await p.ctx.close();
    ok(i6.up && i6.style !== "world" && !!iv && on.calls <= off.calls + 2, `the living island (6): De Wit's town close by; draw calls ${off.calls} with the season off, ${on.calls} on`, { i6, iv, off, on });
    }
    p = await open({ force: "xmas", island: "island" }); const s4 = await game(p, "seafarers", 3, { look: [4, 1, 2, 3, 0, 5] });
    const ws = await p.G(() => { const g = window.__colonistGame, G = g.geometry, me = g.players.find((x) => x.isHuman), sea = (id) => G.hexes[id] && G.hexes[id].resource === "sea", land = (id) => G.hexes[id] && G.hexes[id].resource !== "sea", at = new Set(G.nodes.filter((n) => n.owner === me.id).map((n) => n.id)); G.edges.filter((e) => e.owner === me.id).forEach((e) => e.nodes.forEach((n) => at.add(n)));
      const put = []; for (let k = 0; k < 3; k += 1) { const e = G.edges.find((x) => x.owner == null && x.nodes.some((n) => at.has(n)) && (x.hexIds || []).some(sea) && (x.hexIds || []).some(land)); if (!e) break; e.owner = me.id; e.ship = true; (me.ships ||= new Set()).add(e.id); e.nodes.forEach((n) => at.add(n)); put.push(e.id); }
      g.render?.(); g._b3d.sync(); const bd = g._b3d.board, e = put[put.length - 1]; if (e == null) return { put }; const [a, c] = bd.state.edges[e].nodes.map((k) => bd.state.nodes[k]); return { put, ivory: g.theme.seatKeys?.[me.id] === "ivory", at: [(a.x + c.x) / 2, (a.z + c.z) / 2] }; });
    await sleep(3000); if (ws.at) { await zoomOn(p, ws.at); await p.shot("w104-sea4-island-white-ships"); } await p.ctx.close();
    ok(s4.up && s4.style !== "world" && ws.ivory && ws.put?.length > 0, "Seafarers on the living island, you as De Wit: your ships close by", { s4, ws });
    }
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
