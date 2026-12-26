// w80 Living board ("Levend bord"): the cosmetic board life (src/themes/board-life-sim.js + board-life.js), in the browser.
//   node tests/boardlife-w80.js PORT [SHOTS=dir]   PART=main (360 + 412 checks) or PART=boards (the other boards and styles): in two halves       (server: node tests/serve.mjs . PORT)        PERF=1 also measures CPU (4x throttle) and memory (2 min)
// 360x780 nl light (Sunny Island) and 412x923 en dark, a mid-game board (bots play, then the game is frozen):
//  * the overlay canvas sits right above #board, takes no pointer events, its loop runs (<= 30 fps) and a frame stays cheap
//  * wagons only on their own player's roads (ships: ship routes; a trade wagon: the two traders' roads), boats only on the sea ring
//  * nothing on the overlay over a number token, a harbour label or the robber (its pixels there stay transparent, sampled over many frames); the
//    worked land by the towns keeps clear of every token (geometry)
//  * the real game's events reached the life (road / town / roll reactions counted during bot play); a robber move: no wagon drives on into its
//    roads, the blocked towns' smoke stops; a roll makes the producing patches work
//  * Settings > Board "Levend bord" / "Living board" switch: Off stops the loop and clears the overlay and the land, On brings them back
//  * reduced motion: no loop (the land stays); a hidden page: the loop stops and starts again when shown; placing a piece: the overlay idles
//  * the other boards and styles: Classic style (legacy canvas), Papier on Seafarers, Roar Special, six players, Rush: life runs, rules above hold
//  * no page errors
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8880, SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 400) : ""}`); if (!c) fails += 1; };

// in-page: the sprites' pixels over tokens / pills / robber (alpha, every sprite bitmap), sampled
const OVER = () => {
  const g = window.__colonistGame, L = g.boardLife, root = document.getElementById("boardLife");
  if (!root || !L.sim.model) return { n: 0, hit: [] };
  const ex = L.exclusions(), hit = [];
  const px = (x, y) => L.alphaAt(x, y);
  let n = 0;
  L.sim.model.tokens.forEach((t) => { for (let k = 0; k < 9; k += 1) { const a = (k / 9) * Math.PI * 2, r = k === 0 ? 0 : t.r * 0.8; n += 1; const al = px(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r); if (al) hit.push({ what: "token", al }); } });
  ex.pills.forEach((q) => { [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.2], [0.5, 0.8]].forEach(([fx, fy]) => { n += 1; const al = px(q.x + q.w * fx, q.y + q.h * fy); if (al) hit.push({ what: "pill", al }); }); });
  const R = L.sim.model.robberAt; if (R) { n += 1; const al = px(R.x, R.y); if (al) hit.push({ what: "robber", al }); }
  return { n, hit };
};
const OWN = () => { // every road wagon on its own player's road, boats off the land
  const g = window.__colonistGame, G = g.geometry, s = g.boardLife.snapshot(), bad = [];
  s.wagons.forEach((w) => { const e = G.edges[w.edge]; if (!e) return; if (w.kind === "road" && (e.owner !== w.seat || e.ship)) bad.push(w); if (w.kind === "ship" && (e.owner !== w.seat || !e.ship)) bad.push(w); if (w.kind === "trade" && e.owner !== w.seat && e.owner !== w.partner) bad.push(w); });
  s.boats.forEach((b) => { const inLand = G.hexes.some((h) => h.resource !== "sea" && Math.hypot(h.center.x - b.x, h.center.y - b.y) < G.hexSize * 0.6); if (inLand) bad.push({ boat: b }); });
  return { n: s.wagons.length + s.boats.length, bad };
};
const LAND = () => { // the worked land keeps clear of the tokens
  const L = window.__colonistGame.boardLife, P = L.sim.patches(), T = L.sim.model?.tokens || [], bad = [];
  P.forEach((p) => { for (const q of p.inner) { T.forEach((t) => { if (Math.hypot(q.x - t.x, q.y - t.y) < t.r - 6) bad.push({ res: p.res, node: p.node, d: Math.hypot(q.x - t.x, q.y - t.y), r: t.r }); }); } });
  // several towns on one tile share at most about a quarter of it
  const per = {}; P.forEach((p) => { per[p.hex] = (per[p.hex] || 0) + 1.05 * p.rho * p.rho; }); const hs = window.__colonistGame.geometry.hexSize;
  Object.entries(per).forEach(([h, a]) => { if (a > 0.92 * hs * hs) bad.push({ hex: h, share: a / (2.6 * hs * hs) }); });
  // the chimneys (where the smoke starts) stand clear of the number tokens
  const C = L.chimneys(); window.__colonistGame.geometry.nodes.filter((n) => n.structure).forEach((n) => C[n.structure].forEach((c) => T.forEach((t) => { const d = Math.hypot(n.x + c.x - t.x, n.y + c.y - t.y); if (d < t.r) bad.push({ chimney: n.id, d, r: t.r }); })));
  return { n: P.length, cities: P.filter((p) => p.city).length, bad: bad.slice(0, 4) };
};

// in-page, over at least 7 s of drawn frames (w82: and until 25 frames and, with minN, minN wagon sightings are in, at most 30 s; a paused
// or resuming life is not sampled): every road wagon away from its route's ends is drawn SOLID (its alpha, and its pixels really on the
// overlay: an invisible wagon cannot pass), and nothing touches the overlay's edge (boats and smoke never cut in a straight line; the board
// canvas's own edge excepted)
const WAGONS = async (minN = 0) => {
  const g = window.__colonistGame, L = g.boardLife, S = L.sim, al = [], solid = [], edge = { frames: 0, hit: 0, max: 0 }, busy = { frames: 0, none: 0, max: 0, overlap: 0 };
  const t0 = performance.now(); let lastF = -1;
  while (performance.now() - t0 < 30000 && (performance.now() - t0 < 7000 || edge.frames < 25 || al.length < minN)) {
    await new Promise((r) => setTimeout(r, 45));
    if (L.stats.paused || !L.ex || L.stats.frames === lastF) continue;
    lastF = L.stats.frames;
    const v = g.view, A = (x, y) => L.alphaAt(x, y);
    edge.frames += 1; const eh = L.edgeHits(); // no sprite cut by its own bitmap's edge
    if (eh.n) { edge.hit += 1; edge.kinds = eh.kinds; } edge.max = Math.max(edge.max, eh.n); edge.sprites = Math.max(edge.sprites || 0, eh.sprites);
    // how many are on the move (seen), and never two on top of each other
    const on = S.wagons.filter((w) => w.kind !== "ship" && (w._a ?? 0) > 0.3).map((w) => S.at(w));
    busy.frames += 1; if (!on.length) busy.none += 1; busy.max = Math.max(busy.max, on.length);
    on.forEach((a, i) => on.forEach((b, j) => { if (j > i && Math.hypot(a.x - b.x, a.y - b.y) < L.hs * 0.4) busy.overlap += 1; }));
    S.wagons.forEach((w) => {
      if (w.kind === "ship" || S.fade(w) < 0.95 || w._a == null) return;
      al.push(w._a);
      const p = S.at(w), b = Math.max(L.hs * 0.18, 7.7 / v.scale); let n = 0;
      for (let i = -3; i <= 3; i += 1) for (let j = -3; j <= 1; j += 1) if (A(p.x + i * b * 0.3, p.y + j * b * 0.25) > 200) n += 1;
      solid.push(n);
    });
  }
  al.sort((x, y) => x - y); solid.sort((x, y) => x - y);
  const q = (a, f) => +(a[Math.floor(a.length * f)] ?? 0).toFixed(2);
  return { big: S.big, ms: Math.round(performance.now() - t0), n: al.length, p10: q(al, 0.1), p50: q(al, 0.5), under90: +(al.filter((x) => x < 0.9).length / Math.max(1, al.length)).toFixed(3), solidP50: q(solid, 0.5), edge, busy, hsCss: +(L.hs * g.view.scale).toFixed(1) };
};

async function midGame(page, settings, minRoads = 16) {
  await page.evaluate((s) => { const g = window.__colonistGame; g.home?.close?.(); g.startNewGame(s); const sl = g._speedSlider?.(); if (sl) sl.value = sl.max; setTimeout(() => g.startAutoplay(), 300); }, settings);
  for (let i = 0; i < 400; i += 1) {
    await sleep(400);
    const st = await page.evaluate(() => { const g = window.__colonistGame; return { roads: g.geometry.edges.filter((e) => e.owner != null).length, w: !!g.winner, set: g.setupPhase }; });
    if (st.w || (!st.set && st.roads >= minRoads)) break;
  }
  await page.evaluate(() => { const g = window.__colonistGame; g.stopAutoplay(); g.stopAiTurnLoop?.(); });
  await sleep(2500);
}

async function sampleRules(page, tag, frames = 24, wagons = false) {
  let over = { n: 0, hit: [] }, own = { n: 0, bad: [] };
  for (let k = 0; k < frames; k += 1) {
    const o = await page.evaluate(OVER); over.n += o.n; over.hit.push(...o.hit);
    const w = await page.evaluate(OWN); own.n += w.n; own.bad.push(...w.bad);
    await sleep(140);
  }
  ok(over.n > 50 && !over.hit.length, `${tag}: nothing on the overlay over a number token, harbour label or robber (${over.n} samples)`, over.hit.slice(0, 4));
  ok(own.n > 0 && !own.bad.length, `${tag}: wagons only on their own roads, boats at sea (${own.n} sightings)`, own.bad.slice(0, 3));
  const wg = await page.evaluate(WAGONS, wagons ? 30 : 0);
  ok(wg.edge.frames > 20 && wg.edge.hit === 0, `${tag}: nothing touches the overlay's edge (boats, smoke whole; ${wg.edge.frames} frames)`, wg.edge);
  // w82 calm: one wagon at a time (two only on a big board), with real quiet gaps between (was: 1-3, quiet in at most 20% of the frames)
  if (wagons) ok(wg.busy.frames > 20 && wg.busy.none < wg.busy.frames && wg.busy.max <= (wg.big ? 2 : 1) && wg.busy.overlap === 0, `${tag}: at most ${wg.big ? 2 : 1} wagon(s) on the move (none in ${Math.round((100 * wg.busy.none) / Math.max(1, wg.busy.frames))}% of frames, at most ${wg.busy.max}), never two on top of each other`, wg.busy);
  else ok(wg.busy.max <= (wg.big ? 2 : 1) && wg.busy.overlap === 0, `${tag}: at most ${wg.big ? 2 : 1} wagon(s) on the move, never two on top of each other`, wg.busy);
  if (wagons) ok(wg.n >= 20 && wg.p50 >= 0.9 && wg.solidP50 >= 12, `${tag}: wagons solid along their roads (median opacity ${wg.p50}, ${wg.n} sightings, median ${wg.solidP50}/35 solid pixels)`, wg);
  const land = await page.evaluate(LAND);
  ok(land.n > 0 && !land.bad.length, `${tag}: the worked land (${land.n} patches) and the chimneys keep clear of the tokens`, land);
  // smoke, w82 calm: only a few towns smoke at a time (at most 3 in any moment), a new puff at most every half second, cities puff more often
  // (shorter gaps between two puffs of one town); the life must really run: sampled only while it runs (12 s of it, at most 40 s)
  const sm = await page.evaluate(async () => {
    const g = window.__colonistGame, L = g.boardLife, S = L.sim, seen = new Map(), gaps = { city: [], settlement: [] }, lastAt = new Map(); let last = new Set(S.puffs);
    const why = new Set(); let run = 0, ticks = 0, maxAtOnce = 0, maxTowns = 0, minGap = Infinity, prevStart = -1e9;
    const t0 = performance.now();
    while (run < 12000 && performance.now() - t0 < 40000) {
      await new Promise((r) => setTimeout(r, 100)); ticks += 1; const p = L.stats.paused; why.add(p || "running");
      const cur = new Set(S.puffs);
      if (p) { last = cur; continue; }
      run += 100; let k = 0;
      cur.forEach((q) => { if (last.has(q)) return; k += 1; seen.set(q.node, (seen.get(q.node) || 0) + 1); const n = g.geometry.nodes[q.node];
        const spell = S.smokers.get(q.node); // (a gap counts within one smoking spell of a town, not across a rest)
        if (lastAt.has(q.node) && lastAt.get(q.node).spell === spell && n?.structure && q.s === 1) gaps[n.structure].push(q.t0 - lastAt.get(q.node).t); lastAt.set(q.node, { t: q.t0, spell }); minGap = Math.min(minGap, q.t0 - prevStart); prevStart = q.t0; });
      maxAtOnce = Math.max(maxAtOnce, k); maxTowns = Math.max(maxTowns, new Set(S.puffs.map((q) => q.node)).size); last = cur;
    }
    const towns = g.geometry.nodes.filter((n) => n.structure && !n.adjacentHexes.includes(g.robberHexId)), avg = (a) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : null);
    return { towns: towns.length, smoked: seen.size, run, maxAtOnce, maxTowns, minGap: Math.round(minGap), cityGap: avg(gaps.city), setGap: avg(gaps.settlement), nGaps: [gaps.city.length, gaps.settlement.length], why: [...why], ticks };
  });
  ok(sm.towns > 0 && sm.run >= 12000 && sm.smoked >= 1 && sm.maxTowns <= 3 && sm.maxAtOnce <= 1 && sm.minGap >= 450 && (sm.cityGap == null || sm.setGap == null || sm.cityGap < sm.setGap), `${tag}: smoke from a few towns at a time (at most 3), one new puff at a time, cities more often`, sm);
}

(async () => {
  const b = await chromium.launch();
  try {
    for (const [vw, vh, lang, scheme] of process.env.ONLY || process.env.PART === "boards" ? [] : [[360, 780, "nl", "light"], [412, 923, "en", "dark"]]) {
      const tag = `${vw} ${lang} ${scheme}`;
      const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
      await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.autoDarkToast", "1"); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); } } catch (e) {} }, [lang, scheme === "dark" ? "night" : "light"]);
      const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
      const G = (f, a) => page.evaluate(f, a);
      await page.goto(`http://localhost:${port}/index.html`);
      await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(500);
      await midGame(page, { mode: "classic", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" });
      const base = await G(() => { const L = window.__colonistGame.boardLife, cv = document.getElementById("boardLife"), b = document.getElementById("board"); return { prev: cv?.previousElementSibling === b, pe: cv && getComputedStyle(cv).pointerEvents, running: L.stats.running, frames: L.stats.frames, react: L.snapshot().reactions, heard: L.snapshot().heard }; });
      ok(base.prev && base.pe === "none", `[${tag}] the overlay sits right above the board and takes no taps`, base);
      ok(base.running && base.frames > 20, `[${tag}] the life loop runs`, base);
      ok(base.heard.road > 0 && base.react.town > 0 && base.react.roll > 0, `[${tag}] the game's own events reached the life (roads heard, towns, rolls)`, { react: base.react, heard: base.heard });
      // frame rate and cost
      // (w82: over 2 s of a running life: first wait, at most 10 s, until it is not paused or fading back in)
      await G(async () => { const L = window.__colonistGame.boardLife, t0 = performance.now(); while (L.stats.paused && performance.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 50)); });
      const f0 = await G(() => ({ ...window.__colonistGame.boardLife.stats, t: performance.now() })); await sleep(2000);
      const f1 = await G(() => ({ ...window.__colonistGame.boardLife.stats, t: performance.now() }));
      const fps = ((f1.frames - f0.frames) * 1000) / (f1.t - f0.t), avg = (f1.drawMs - f0.drawMs) / Math.max(1, f1.frames - f0.frames);
      ok(fps > 10 && fps <= 16.5, `[${tag}] <= 15 fps (${fps.toFixed(1)})`, fps);
      ok(avg < 3, `[${tag}] a frame costs little (${avg.toFixed(2)} ms average, max ${f1.maxMs.toFixed(1)} ms)`, { avg, max: f1.maxMs });
      // the main board: the worked land costs (almost) nothing per redraw (one cached bitmap), also while panning
      const pan = async (on) => page.evaluate(async (on) => {
        const g = window.__colonistGame, R = g.boardRenderer; localStorage.setItem("colonist.boardLife", on); g.boardLife.changed();
        R.requestDraw(); await new Promise((r) => setTimeout(r, 700));
        const s0 = { ...R.stats }, ox = g.view.offsetX; g.viewMoving = true; let n = 0; const t0 = performance.now();
        while (performance.now() - t0 < 2500) { await new Promise((r) => requestAnimationFrame(r)); n += 1; g.view.offsetX = ox + 20 * Math.sin(n / 10); R.requestDraw(); }
        g.view.offsetX = ox; g.viewMoving = false; R.requestDraw();
        return { draw: (R.stats.drawMs - s0.drawMs) / Math.max(1, R.stats.frames - s0.frames), bakes: g.boardLife.stats.landBakes || 0 };
      }, on);
      const pOff = await pan("off"), pOn = await pan("on"), pOff2 = await pan("off"), pOn2 = await pan("on");
      const dOff = (pOff.draw + pOff2.draw) / 2, dOn = (pOn.draw + pOn2.draw) / 2;
      ok(dOn <= dOff * 1.1 + 0.1, `[${tag}] main board redraw while panning: land on ${dOn.toFixed(2)} ms vs off ${dOff.toFixed(2)} ms (within 10%)`, { pOff, pOn, pOff2, pOn2 });
      await G(() => window.__colonistGame.boardLife.changed()); await sleep(800);
      // the review / stats (full screen) and a replay cover the board: no frames meanwhile, and the overlay keeps its size; running again after
      const cov = await G(async () => {
        const g = window.__colonistGame, L = g.boardLife, cv = document.getElementById("boardLife"), size = cv && `${cv.style.width}x${cv.style.height}`, wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const d = document.createElement("div"); d.className = "rv tm"; document.body.appendChild(d);
        await wait(700); let f = L.stats.frames; await wait(1200); const rv = { frames: L.stats.frames - f, why: L.stats.paused };
        d.remove(); await wait(1700); f = L.stats.frames; await wait(600); const back1 = L.stats.frames - f;
        const rc = document.createElement("canvas"); let rp = null;
        try { g._rpOpen(rc, 300, 400); await wait(700); f = L.stats.frames; await wait(1200); rp = { frames: L.stats.frames - f, why: L.stats.paused, size: `${cv.style.width}x${cv.style.height}` }; } finally { g._rpClose?.(); }
        await wait(1700); f = L.stats.frames; await wait(600);
        return { rv, back1, rp, back2: L.stats.frames - f, size };
      });
      ok(cov.rv.frames === 0 && cov.rv.why === "review" && cov.back1 > 3, `[${tag}] under the full-screen review no frames are drawn; closed, the life runs again`, cov);
      ok(cov.rp && cov.rp.frames === 0 && cov.rp.why === "replay" && cov.rp.size === cov.size && cov.back2 > 3, `[${tag}] during a replay no frames, the overlay keeps its size; after it the life runs again`, cov);
      await sampleRules(page, `[${tag}] Classic board`, 24, true);
      // the robber: no wagon drives on into its roads; the blocked towns' smoke stops
      const rob = await G(async () => {
        const g = window.__colonistGame, L = g.boardLife, S = L.sim, Geo = g.geometry;
        const seat = [0, 1, 2, 3].sort((a, b) => Geo.edges.filter((e) => e.owner === b).length - Geo.edges.filter((e) => e.owner === a).length)[0];
        S.wagons = []; for (let i = 0; i < 6; i += 1) S.spawnWagon(seat);
        await new Promise((r) => setTimeout(r, 700));
        let hex = null; for (const w of S.wagons) { const e = Geo.edges[w.edges[S.seg(w)]]; hex = e.hexIds.find((h) => Geo.hexes[h].number && h !== g.robberHexId); if (hex != null) break; }
        if (hex == null) return null;
        const keep = g.robberHexId; g.robberHexId = hex; L.onEvent({ type: "robberMoved", seat, hex });
        const turned = S.wagons.filter((w) => w.back).length;
        const blocked = new Set(S.model.blocked), towns = Geo.nodes.filter((n) => n.structure && n.adjacentHexes.includes(hex)).map((n) => n.id);
        const t0 = performance.now(); let onward = 0, smoke = 0; const seen = new Map(), hold = [];
        while (performance.now() - t0 < 3000) {
          await new Promise((r) => setTimeout(r, 100));
          const v = g.view, A = (x, y) => L.alphaAt(x, y);
          S.wagons.forEach((w) => {
            if (!w.back || w._a == null) return;
            const p = S.at(w), b = Math.max(L.hs * 0.18, 7.7 / v.scale); let n = 0; // its pixels really on the overlay (not only its alpha)
            for (let i = -3; i <= 3; i += 1) for (let j = -3; j <= 1; j += 1) if (A(p.x + i * b * 0.3, p.y + j * b * 0.25) > 200) n += 1;
            const vis = w._a * Math.min(1, n / 12);
            seen.set(w, Math.max(seen.get(w) || 0, vis)); if (performance.now() < w.holdUntil) hold.push(vis);
          });
          S.wagons.forEach((w) => { if (!w.back && w.kind === "road" && w.edges.slice(S.seg(w)).some((e) => blocked.has(e))) onward += 1; });
          S.puffs.forEach((p) => { if (towns.includes(p.node) && p.t0 > t0 + 50) smoke += 1; });
        }
        g.robberHexId = keep; L.onEvent({ type: "robberMoved", seat, hex: keep });
        hold.sort((a, b) => a - b);
        return { turned, onward, smoke, towns: towns.length, seenMax: [...seen.values()].map((a) => +a.toFixed(2)), holdN: hold.length, holdP50: +(hold[Math.floor(hold.length / 2)] ?? 0).toFixed(2), paused: L.stats.paused };
      });
      ok(rob && rob.turned > 0 && rob.onward === 0, `[${tag}] the robber: wagons on its roads turn back, none drives on into them`, rob);
      ok(rob && rob.seenMax.some((a) => a >= 0.9) && rob.holdN > 0 && rob.holdP50 >= 0.9, `[${tag}] the robber: the wagons that turn back are seen while they stop and startle (median ${rob?.holdP50}: alpha x share of 12 solid pixels; one arriving home may fade)`, rob);
      // the robber's flight: the wagons are kept behind it where it is drawn NOW (not round its new tile while it is still in the air), and
      // nothing on the overlay covers the flying robber (sampled every frame of the flight)
      const fly = await G(async () => {
        const g = window.__colonistGame, L = g.boardLife, S = L.sim, Geo = g.geometry, R = g.boardRenderer, u = Geo.hexSize / 100;
        const seat = [0, 1, 2, 3].sort((a, b) => Geo.edges.filter((e) => e.owner === b).length - Geo.edges.filter((e) => e.owner === a).length)[0];
        S.wagons = []; for (let i = 0; i < 6; i += 1) S.spawnWagon(seat);
        await new Promise((r) => setTimeout(r, 500));
        const from = g.robberHexId, to = Geo.hexes.filter((h) => h.number && h.id !== from).sort((a, b) => Math.hypot(b.center.x - Geo.hexes[from].center.x, b.center.y - Geo.hexes[from].center.y) - Math.hypot(a.center.x - Geo.hexes[from].center.x, a.center.y - Geo.hexes[from].center.y))[0].id;
        g.robberHexId = to; L.onEvent({ type: "robberMoved", seat, hex: to }); g.render();
        const out = { frames: 0, follow: 0, mid: 0, over: 0, samples: 0 }; let lastF = -1; const t0 = performance.now();
        while (performance.now() - t0 < 1600) {
          await new Promise((r) => requestAnimationFrame(r));
          const fl = R.anims.find((a) => a.kind === "robber"); if (!fl || L.stats.frames === lastF || L.stats.paused) continue; lastF = L.stats.frames;
          // the robber where the board draws it now (body and head), sampled: each point inside the life's robber shapes (wagons kept behind
          // them) and nothing of the life drawn there
          const d0 = R.robberDrawn, hs = Geo.hexSize, at = { x: Geo.centerX + d0.x * u, y: Geo.centerY + d0.y * u }, fig = L.robNow || [];
          const drawn = [{ x: at.x, y: at.y + hs * 0.08, r: hs * 0.32 }, { x: at.x, y: at.y - hs * 0.3, r: hs * 0.24 }], pts = [];
          drawn.forEach((q) => { for (let k = 0; k < 7; k += 1) { const a = (k / 7) * Math.PI * 2, r = k ? q.r * 0.7 : 0; pts.push({ x: q.x + Math.cos(a) * r, y: q.y + Math.sin(a) * r }); } });
          out.frames += 1; if (pts.every((p) => fig.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= q.r))) out.follow += 1;
          const dest = S.model.robberAt; if (Math.hypot(at.x - dest.x, at.y - dest.y) > hs * 0.5) out.mid += 1;
          pts.forEach((p) => { out.samples += 1; if (L.alphaAt(p.x, p.y) > 12) out.over += 1; });
        }
        g.robberHexId = from; L.onEvent({ type: "robberMoved", seat, hex: from }); g.render();
        return out;
      });
      ok(fly.frames >= 5 && fly.follow === fly.frames && fly.mid >= 3 && fly.samples > 30 && fly.over === 0, `[${tag}] the robber's flight: wagons kept behind it where it flies, nothing drawn over it (${fly.frames} frames)`, fly);
      ok(rob && rob.smoke === 0, `[${tag}] the robber: no smoke from the towns it blocks`, rob);
      // a roll: the producing patches work, a wagon leaves a producing town; a new road gets its wagon
      const re = await G(async () => {
        const g = window.__colonistGame, L = g.boardLife, S = L.sim, Geo = g.geometry;
        S.wagons = [];
        const h = Geo.hexes.find((x) => x.number && x.number !== 7 && x.id !== g.robberHexId && Geo.nodes.some((n) => n.structure && n.adjacentHexes.includes(x.id) && S.patchAt(n, x)));
        const p0 = S.reactions.produce || 0, s0 = S.sparks.length;
        // (w82: the ambient starts are held off meanwhile, so the calm gate leaves this roll's show alone)
        const hold = ["nextAny", "nextBoat", "nextFlock", "nextHop"], kept = hold.map((k) => S[k]); hold.forEach((k) => { S[k] = performance.now() + 1e6; });
        S.lastProduce = 0; S.lastStart = -1e9; L.onEvent({ type: "rolled", seat: 0, total: h.number, d1: 1, d2: h.number - 1 });
        await new Promise((r) => setTimeout(r, 900));
        const work = S.sparks.filter((s) => s.kind === "work"), wag = S.wagons.length, at = new Set(work.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`)).size;
        S.lastStart = -1e9; S.wagons = []; // (the roll's show has just started: the calm gate would hold the road's wagon back)
        const e = Geo.edges.find((x) => x.owner === 0 && !x.ship) || Geo.edges.find((x) => x.owner != null && !x.ship);
        const r0 = S.reactions.road || 0; L.onEvent({ type: "built", seat: e.owner, piece: "road", at: e.id, how: "paid" }); hold.forEach((k, i) => { S[k] = kept[i]; });
        return { produced: (S.reactions.produce || 0) - p0, work: work.length, at, wag, s0, fresh: S.wagons.some((w) => w.fresh && w.edges.includes(e.id)), road: (S.reactions.road || 0) - r0 };
      });
      // w82 calm: a roll shows on ONE producing patch, small (at most 2 sparks), and sends no wagons off (was: every producing patch, a wagon each)
      ok(re.produced === 1 && re.work > 0 && re.work <= 2 && re.at === 1 && re.wag === 0, `[${tag}] a roll: one producing patch works (small), no wagons sent off`, re);
      ok(re.road === 1 && re.fresh, `[${tag}] a new road: a wagon drives onto it`, re);
      // a town on a corner with no worked land (desert / sea only): its growth ends by time, so the land goes back into the cached bitmap
      const pl0 = await G(async () => {
        const g = window.__colonistGame, L = g.boardLife, S = L.sim, Geo = g.geometry, wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const free = (x) => !x.structure && !x.adjacentHexes.some((h) => Geo.nodes.some((m) => m.structure && m.adjacentHexes.includes(h) && Math.hypot(m.x - x.x, m.y - x.y) < Geo.hexSize * 1.1));
        const nat = Geo.nodes.find((x) => free(x) && x.adjacentHexes.every((id) => ["desert", "sea"].includes(Geo.hexes[id].resource))), pl0nat = !!nat;
        const n = nat || Geo.nodes.find(free);
        if (!n) return { none: true };
        n.structure = "settlement"; n.owner = 0; L.onEvent({ type: "built", piece: "settlement", seat: 0, at: n.id, how: "paid" }); g.render();
        const keepAt = S.patchAt; if (!pl0nat) S.patchAt = function (m, h) { return m.id === n.id ? null : keepAt.call(this, m, h); }; // (no such corner on this board: the same town without land)
        const during = S.grow.size; await wait(1600); g.requestBoardDraw(); await wait(120);
        const r = { node: n.id, during, left: S.grow.size, cached: !!L.landLayer(g.boardRenderer), patches: S.patches().filter((p) => p.node === n.id).length };
        S.patchAt = keepAt; n.structure = null; n.owner = null; L.onEvent({ type: "turnEnded" }); g.render(); return { ...r, natural: pl0nat };
      });
      ok(!pl0.none && pl0.during > 0 && pl0.left === 0 && pl0.cached && pl0.patches === 0, `[${tag}] a town with no worked land: its growth ends by time, the land is cached again`, pl0);
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `boardlife-${vw}-${lang}.png`) }); }
      // the page hidden: the loop stops, and starts again when shown
      const hid = await G(async () => {
        const L = window.__colonistGame.boardLife;
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange"));
        const a = L.stats.frames; await new Promise((r) => setTimeout(r, 800)); const b2 = L.stats.frames, run = L.stats.running;
        delete document.hidden; document.dispatchEvent(new Event("visibilitychange"));
        await new Promise((r) => setTimeout(r, 1600)); // (w82: it comes back after 0.8 s without a pause, fading in)
        return { stopped: !run && b2 - a <= 1, again: L.stats.running && L.stats.frames > b2 };
      });
      ok(hid.stopped && hid.again, `[${tag}] a hidden page stops the loop; shown again, it runs`, hid);
      // Settings > the switch
      const openSettings = async () => { if (!(await G(() => !!document.querySelector(".sh-pause")))) { await page.locator("#mMenuBtn").tap(); await sleep(500); } await page.locator(".sh-pause [data-menu=settings]").tap(); await sleep(600); };
      const closeSettings = async () => { await page.locator(".sh-settings .st-close").tap(); await sleep(400); await G(() => window.__colonistGame.menu?.close?.()); await sleep(700); };
      await openSettings();
      const row = await G(() => { const s = document.querySelector("[data-life]"); const t = document.getElementById("shLbT"); const grp = s?.closest(".sh-group")?.querySelector(".sh-group-h")?.textContent; return s ? { on: s.getAttribute("aria-checked"), label: t?.querySelector("b")?.textContent, grp } : null; });
      ok(row && row.on === "true" && row.label === (lang === "nl" ? "Levend bord" : "Living board"), `[${tag}] Settings: "${lang === "nl" ? "Levend bord" : "Living board"}" switch, on by default`, row);
      ok(row && row.grp === (lang === "nl" ? "Stijl" : "Style"), `[${tag}] Settings: the switch is in the Style group`, row);
      await page.locator("[data-life]").tap(); await sleep(400);
      await closeSettings();
      const off = await G(() => { const g = window.__colonistGame, L = g.boardLife, root = document.getElementById("boardLife"); const lit = root && getComputedStyle(root).display !== "none" ? [...root.querySelectorAll("canvas")].filter((c) => c.style.display !== "none").length : 0; return { running: L.stats.running, lit, stored: localStorage.getItem("colonist.boardLife") }; });
      ok(!off.running && off.lit === 0 && off.stored === "off", `[${tag}] Off: the loop stops and the overlay is empty`, off);
      await openSettings();
      await page.locator("[data-life]").tap(); await sleep(300);
      await closeSettings(); await sleep(500);
      ok(await G(() => window.__colonistGame.boardLife.stats.running && localStorage.getItem("colonist.boardLife") === "on"), `[${tag}] On again: the loop runs`);
      // reduced motion: no loop, the land stays
      await page.emulateMedia({ reducedMotion: "reduce" }); await sleep(800);
      const rm = await G(() => { const L = window.__colonistGame.boardLife; return { running: L.stats.running, land: L.sim.patches().length }; });
      ok(!rm.running && rm.land > 0, `[${tag}] reduced motion: the life stands still (the worked land stays)`, rm);
      await page.emulateMedia({ reducedMotion: "no-preference" }); await sleep(800);
      ok(await G(() => window.__colonistGame.boardLife.stats.running), `[${tag}] motion back: the loop runs again`);
      // placing a piece: the overlay idles, the legal spots win
      const pl = await G(async () => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", numBots: 3 }); for (let i = 0; i < 60 && !(g.setupPhase && g.currentPlayer?.isHuman && g.setupAction); i += 1) await new Promise((r) => setTimeout(r, 250)); await new Promise((r) => setTimeout(r, 700)); return { setup: !!g.setupAction, paused: g.boardLife.stats.paused }; });
      ok(pl.setup && pl.paused === "placing", `[${tag}] placing a piece: the overlay idles (the legal spots win)`, pl);
      ok(!errs.length, `[${tag}] no page errors`, errs.slice(0, 3));
      await ctx.close();
    }
    // the other boards and styles (360 nl light)
    for (const [name, theme, settings, scheme] of [
      ["Classic style", "classic", { mode: "classic", board: "classic", numBots: 3 }, "light"],
      ["Papier on Seafarers", "paper", { mode: "classic", board: "seafarers", numBots: 3, winPoints: 14 }, "light"],
      ["Papier dark", "paper", { mode: "classic", board: "classic", numBots: 3 }, "dark"],
      ["Roar Special", "A", { mode: "classic", board: "double", numBots: 3 }, "light"],
      ["six players", "A", { mode: "classic", numBots: 5 }, "light"],
      ["Rush", "A", { mode: "rush", board: "classic", numBots: 3, rushInterval: 15 }, "light"],
    ]) {
      if (process.env.ONLY && !name.includes(process.env.ONLY) || process.env.PART === "main") continue;
      const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, serviceWorkers: "block", locale: "nl-NL" });
      await ctx.addInitScript(([t, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.setItem("colonist_lang", "nl"); localStorage.setItem("colonist.theme", t); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); localStorage.setItem("colonist.autoDarkToast", "1"); } } catch (e) {} }, [theme, scheme === "dark" ? "night" : "light"]);
      const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
      await page.goto(`http://localhost:${port}/index.html`);
      await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(500);
      await midGame(page, settings, settings.numBots === 5 ? 22 : 14);
      if (settings.mode === "rush") await page.evaluate(() => { const g = window.__colonistGame; g.rush && g.pauseRush?.(); });
      const st = await page.evaluate(() => { const L = window.__colonistGame.boardLife; return { running: L.stats.running, frames: L.stats.frames, paused: L.stats.paused, theme: window.__colonistGame.theme.id }; });
      ok(st.theme === theme && st.frames > 10, `[${name}] the life runs`, st);
      await sampleRules(page, `[${name}]`, 14);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `boardlife-${name.replace(/\W+/g, "-")}.png`) });
      ok(!errs.length, `[${name}] no page errors`, errs.slice(0, 3));
      await ctx.close();
    }
    if (process.env.PERF) await perf(b);
  } finally { await b.close(); }
  console.log(`${fails ? "FAILED" : "ALL OK"}: ${checks - fails}/${checks}`);
  process.exit(fails ? 1 : 0);
})();

/** CPU (4x throttle) with and without the life on a frozen mid-game board, and the JS heap over 2 minutes. */
async function perf(b) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); } } catch (e) {} });
  const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
  await page.goto(`http://localhost:${port}/index.html`);
  await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(500);
  await midGame(page, { mode: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" });
  await cdp.send("Performance.enable");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const metric = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const cpu = async (on) => {
    await page.evaluate((on) => { localStorage.setItem("colonist.boardLife", on ? "on" : "off"); window.__colonistGame.boardLife.changed(); }, on);
    await sleep(2000);
    const a = await metric(); await sleep(15000); const z = await metric();
    return { task: ((z.TaskDuration - a.TaskDuration) / (z.Timestamp - a.Timestamp)) * 100, script: ((z.ScriptDuration - a.ScriptDuration) / (z.Timestamp - a.Timestamp)) * 100 };
  };
  // panning the main board at 4x throttle: frames per second with the land on vs off (the land is one cached bitmap)
  const pan = async (on) => page.evaluate(async (on) => {
    const g = window.__colonistGame, R = g.boardRenderer; localStorage.setItem("colonist.boardLife", on); g.boardLife.changed(); R.requestDraw();
    await new Promise((r) => setTimeout(r, 800));
    const s0 = { ...R.stats }, ox = g.view.offsetX; g.viewMoving = true; let n = 0; const t0 = performance.now();
    while (performance.now() - t0 < 4000) { await new Promise((r) => requestAnimationFrame(r)); n += 1; g.view.offsetX = ox + 20 * Math.sin(n / 10); R.requestDraw(); }
    const dt = performance.now() - t0; g.view.offsetX = ox; g.viewMoving = false; R.requestDraw();
    return { fps: (n * 1000) / dt, draw: (R.stats.drawMs - s0.drawMs) / Math.max(1, R.stats.frames - s0.frames) };
  }, on ? "on" : "off");
  const pa = [await pan(false), await pan(true), await pan(false), await pan(true)];
  const fOff = (pa[0].fps + pa[2].fps) / 2, fOn = (pa[1].fps + pa[3].fps) / 2;
  console.log(`PERF pan@4x  land off: ${fOff.toFixed(1)} fps (draw ${((pa[0].draw + pa[2].draw) / 2).toFixed(1)} ms)   land on: ${fOn.toFixed(1)} fps (draw ${((pa[1].draw + pa[3].draw) / 2).toFixed(1)} ms)`);
  ok(fOn >= fOff * 0.9, `perf: panning at 4x throttle with the land on keeps >= 90% of the frame rate with it off (${fOn.toFixed(1)} vs ${fOff.toFixed(1)} fps)`, pa);
  const c4 = [await cpu(false), await cpu(true), await cpu(false), await cpu(true)], av = (a, b, k) => (a[k] + b[k]) / 2;
  const off = { task: av(c4[0], c4[2], "task"), script: av(c4[0], c4[2], "script") }, on = { task: av(c4[1], c4[3], "task"), script: av(c4[1], c4[3], "script") };
  const st = await page.evaluate(() => window.__colonistGame.boardLife.stats);
  console.log(`PERF cpu@4x  life off: ${off.task.toFixed(1)}% main thread (script ${off.script.toFixed(1)}%)   life on: ${on.task.toFixed(1)}% (script ${on.script.toFixed(1)}%)   frame avg ${(st.drawMs / st.frames).toFixed(2)} ms max ${st.maxMs.toFixed(1)} ms (throttled)`);
  ok(on.task - off.task < 12, `perf: the life costs < 12% of one main thread at 4x CPU throttle (software raster) (${(on.task - off.task).toFixed(1)}%)`, { off, on, runs: c4 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await cdp.send("HeapProfiler.enable");
  const heap = async () => { await cdp.send("HeapProfiler.collectGarbage"); await sleep(300); return (await metric()).JSHeapUsedSize / 1048576; };
  const h0 = await heap(); await sleep(120000); const h1 = await heap();
  console.log(`PERF heap: ${h0.toFixed(1)} MB -> ${h1.toFixed(1)} MB after 2 min of life`);
  ok(h1 - h0 < 3, `perf: no memory growth over 2 minutes (${(h1 - h0).toFixed(2)} MB)`, { h0, h1 });
  await ctx.close();
}
