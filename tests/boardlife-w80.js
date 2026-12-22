// w80 Living board ("Levend bord"): the cosmetic board life (src/themes/board-life-sim.js + board-life.js), in the browser.
//   node tests/boardlife-w80.js PORT [SHOTS=dir]       (server: node tests/serve.mjs . PORT)        PERF=1 also measures CPU (4x throttle) and memory (2 min)
// 360x780 nl light (Sunny Island) and 412x923 en dark, a mid-game board (bots play, then the game is frozen):
//  * the overlay canvas sits right above #board, takes no pointer events, its loop runs (<= 30 fps) and a frame stays cheap
//  * wagons only on their own player's roads (ships: ship routes; a trade wagon: the two traders' roads), boats only on the sea ring
//  * nothing on the overlay over a number token, a harbour label or the robber (its pixels there stay transparent, sampled over many frames); the
//    worked land by the towns keeps clear of every token (geometry)
//  * the real game's events reached the life (road / town / roll reactions counted during bot play); a robber move: no wagon drives on into its
//    roads, the blocked towns' smoke stops; a roll makes the producing patches work
//  * Settings > Appearance "Levend bord" / "Living board" switch: Off stops the loop and clears the overlay and the land, On brings them back
//  * reduced motion: no loop (the land stays); a hidden page: the loop stops and starts again when shown; placing a piece: the overlay idles
//  * the other boards and styles: Classic style (legacy canvas), Papier on Seafarers, Roar Special, six players, Rush: life runs, rules above hold
//  * no page errors
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8880, SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 400) : ""}`); if (!c) fails += 1; };

// in-page: overlay pixels over tokens / pills / robber (alpha), sampled
const OVER = () => {
  const g = window.__colonistGame, L = g.boardLife, cv = document.getElementById("boardLife");
  if (!cv || !L.sim.model) return { n: 0, hit: [] };
  const ex = L.exclusions(), B = L.box, d = cv.width / B.w, c = cv.getContext("2d"), v = g.view, hit = [];
  const px = (x, y) => { const sx = Math.round((x * v.scale + v.offsetX - B.x) * d), sy = Math.round((y * v.scale + v.offsetY - B.y) * d); if (sx < 0 || sy < 0 || sx >= cv.width || sy >= cv.height) return 0; return c.getImageData(sx, sy, 1, 1).data[3]; };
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

async function sampleRules(page, tag, frames = 24) {
  let over = { n: 0, hit: [] }, own = { n: 0, bad: [] };
  for (let k = 0; k < frames; k += 1) {
    const o = await page.evaluate(OVER); over.n += o.n; over.hit.push(...o.hit);
    const w = await page.evaluate(OWN); own.n += w.n; own.bad.push(...w.bad);
    await sleep(140);
  }
  ok(over.n > 50 && !over.hit.length, `${tag}: nothing on the overlay over a number token, harbour label or robber (${over.n} samples)`, over.hit.slice(0, 4));
  ok(own.n > 0 && !own.bad.length, `${tag}: wagons only on their own roads, boats at sea (${own.n} sightings)`, own.bad.slice(0, 3));
  const land = await page.evaluate(LAND);
  ok(land.n > 0 && !land.bad.length, `${tag}: the worked land (${land.n} patches) and the chimneys keep clear of the tokens`, land);
  // smoke: every town not under the robber puffs within a few seconds (cities more often), never all at once
  const sm = await page.evaluate(async () => {
    const g = window.__colonistGame, S = g.boardLife.sim, seen = new Map(), starts = []; let last = new Set(S.puffs);
    const t0 = performance.now();
    const why = new Set(); let idle = 0, ticks = 0;
    while (performance.now() - t0 < 9000) { await new Promise((r) => setTimeout(r, 100)); ticks += 1; if (g.boardLife.stats.paused) idle += 1; why.add(g.boardLife.stats.paused || "running"); const now = new Set(S.puffs); let k = 0; now.forEach((p) => { if (!last.has(p)) { k += 1; seen.set(p.node, (seen.get(p.node) || 0) + 1); } }); starts.push(k); last = now; }
    const towns = g.geometry.nodes.filter((n) => n.structure && !n.adjacentHexes.includes(g.robberHexId));
    const city = towns.filter((n) => n.structure === "city"), set = towns.filter((n) => n.structure === "settlement"), avg = (a) => a.reduce((t, n) => t + (seen.get(n.id) || 0), 0) / Math.max(1, a.length);
    return { towns: towns.length, quiet: towns.filter((n) => !seen.get(n.id)).length, cityAvg: avg(city), setAvg: avg(set), cities: city.length, maxAtOnce: Math.max(...starts), why: [...why], idle: idle / ticks };
  });
  const paused = sm.why.some((w) => w !== "running" && w !== "fx") || sm.idle > 0.25; // placing a piece, or Rush's dice effects, idle the life on purpose
  ok(sm.towns > 0 && (paused || sm.quiet === 0) && sm.maxAtOnce <= Math.max(3, Math.ceil(sm.towns / 3)) && (!sm.cities || sm.cityAvg > sm.setAvg), `${tag}: every town puffs smoke within seconds (cities more often), not all at once`, sm);
}

(async () => {
  const b = await chromium.launch();
  try {
    for (const [vw, vh, lang, scheme] of process.env.ONLY ? [] : [[360, 780, "nl", "light"], [412, 923, "en", "dark"]]) {
      const tag = `${vw} ${lang} ${scheme}`;
      const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
      await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.autoDarkToast", "1"); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); } } catch (e) {} }, [lang, scheme === "dark" ? "night" : "light"]);
      const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
      const G = (f, a) => page.evaluate(f, a);
      await page.goto(`http://localhost:${port}/index.html`);
      await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(500);
      await midGame(page, { mode: "classic", board: "classic", numBots: 3, botStyleMode: "all", allPreset: "intermediate" });
      const base = await G(() => { const L = window.__colonistGame.boardLife, cv = document.getElementById("boardLife"), b = document.getElementById("board"); return { prev: cv?.previousElementSibling === b, pe: cv && getComputedStyle(cv).pointerEvents, running: L.stats.running, frames: L.stats.frames, react: L.snapshot().reactions }; });
      ok(base.prev && base.pe === "none", `[${tag}] the overlay sits right above the board and takes no taps`, base);
      ok(base.running && base.frames > 20, `[${tag}] the life loop runs`, base);
      ok(base.react.road > 0 && base.react.town > 0 && base.react.roll > 0, `[${tag}] the game's own events reached the life (roads, towns, rolls)`, base.react);
      // frame rate and cost
      const f0 = await G(() => ({ ...window.__colonistGame.boardLife.stats, t: performance.now() })); await sleep(2000);
      const f1 = await G(() => ({ ...window.__colonistGame.boardLife.stats, t: performance.now() }));
      const fps = ((f1.frames - f0.frames) * 1000) / (f1.t - f0.t), avg = (f1.drawMs - f0.drawMs) / Math.max(1, f1.frames - f0.frames);
      ok(fps > 10 && fps <= 21.5, `[${tag}] <= 20 fps (${fps.toFixed(1)})`, fps);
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
        const g = window.__colonistGame, L = g.boardLife, cv = document.getElementById("boardLife"), size = cv && `${cv.width}x${cv.height}`, wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const d = document.createElement("div"); d.className = "rv tm"; document.body.appendChild(d);
        await wait(700); let f = L.stats.frames; await wait(1200); const rv = { frames: L.stats.frames - f, why: L.stats.paused };
        d.remove(); await wait(900); f = L.stats.frames; await wait(600); const back1 = L.stats.frames - f;
        const rc = document.createElement("canvas"); let rp = null;
        try { g._rpOpen(rc, 300, 400); await wait(700); f = L.stats.frames; await wait(1200); rp = { frames: L.stats.frames - f, why: L.stats.paused, size: `${cv.width}x${cv.height}` }; } finally { g._rpClose?.(); }
        await wait(900); f = L.stats.frames; await wait(600);
        return { rv, back1, rp, back2: L.stats.frames - f, size };
      });
      ok(cov.rv.frames === 0 && cov.rv.why === "review" && cov.back1 > 3, `[${tag}] under the full-screen review no frames are drawn; closed, the life runs again`, cov);
      ok(cov.rp && cov.rp.frames === 0 && cov.rp.why === "replay" && cov.rp.size === cov.size && cov.back2 > 3, `[${tag}] during a replay no frames, the overlay keeps its size; after it the life runs again`, cov);
      await sampleRules(page, `[${tag}] Classic board`);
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
        const t0 = performance.now(); let onward = 0, smoke = 0;
        while (performance.now() - t0 < 3000) {
          await new Promise((r) => setTimeout(r, 100));
          S.wagons.forEach((w) => { if (!w.back && w.kind === "road" && w.edges.slice(S.seg(w)).some((e) => blocked.has(e))) onward += 1; });
          S.puffs.forEach((p) => { if (towns.includes(p.node) && p.t0 > t0 + 50) smoke += 1; });
        }
        g.robberHexId = keep; L.onEvent({ type: "robberMoved", seat, hex: keep });
        return { turned, onward, smoke, towns: towns.length };
      });
      ok(rob && rob.turned > 0 && rob.onward === 0, `[${tag}] the robber: wagons on its roads turn back, none drives on into them`, rob);
      ok(rob && rob.smoke === 0, `[${tag}] the robber: no smoke from the towns it blocks`, rob);
      // a roll: the producing patches work, a wagon leaves a producing town; a new road gets its wagon
      const re = await G(async () => {
        const g = window.__colonistGame, L = g.boardLife, S = L.sim, Geo = g.geometry;
        S.wagons = [];
        const h = Geo.hexes.find((x) => x.number && x.number !== 7 && x.id !== g.robberHexId && Geo.nodes.some((n) => n.structure && n.adjacentHexes.includes(x.id) && S.patchAt(n, x)));
        const p0 = S.reactions.produce || 0, s0 = S.sparks.length;
        S.lastProduce = 0; L.onEvent({ type: "rolled", seat: 0, total: h.number, d1: 1, d2: h.number - 1 });
        await new Promise((r) => setTimeout(r, 900));
        const work = S.sparks.filter((s) => s.kind === "work").length, wag = S.wagons.length;
        const e = Geo.edges.find((x) => x.owner === 0 && !x.ship) || Geo.edges.find((x) => x.owner != null && !x.ship);
        const r0 = S.reactions.road || 0; L.onEvent({ type: "built", seat: e.owner, piece: "road", at: e.id, how: "paid" });
        return { produced: (S.reactions.produce || 0) - p0, work, wag, s0, fresh: S.wagons.some((w) => w.fresh && w.edges.includes(e.id)), road: (S.reactions.road || 0) - r0 };
      });
      ok(re.produced === 1 && re.work > 0 && re.wag > 0, `[${tag}] a roll: the producing patches work and a wagon leaves a producing town`, re);
      ok(re.road === 1 && re.fresh, `[${tag}] a new road: a wagon drives onto it`, re);
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `boardlife-${vw}-${lang}.png`) }); }
      // the page hidden: the loop stops, and starts again when shown
      const hid = await G(async () => {
        const L = window.__colonistGame.boardLife;
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange"));
        const a = L.stats.frames; await new Promise((r) => setTimeout(r, 800)); const b2 = L.stats.frames, run = L.stats.running;
        delete document.hidden; document.dispatchEvent(new Event("visibilitychange"));
        await new Promise((r) => setTimeout(r, 800));
        return { stopped: !run && b2 - a <= 1, again: L.stats.running && L.stats.frames > b2 };
      });
      ok(hid.stopped && hid.again, `[${tag}] a hidden page stops the loop; shown again, it runs`, hid);
      // Settings > the switch
      const openSettings = async () => { if (!(await G(() => !!document.querySelector(".sh-pause")))) { await page.locator("#mMenuBtn").tap(); await sleep(500); } await page.locator(".sh-pause [data-menu=settings]").tap(); await sleep(600); };
      const closeSettings = async () => { await page.locator(".sh-settings .st-close").tap(); await sleep(400); await G(() => window.__colonistGame.menu?.close?.()); await sleep(700); };
      await openSettings();
      const row = await G(() => { const s = document.querySelector("[data-life]"); const t = document.getElementById("shLbT"); const grp = s?.closest(".sh-group")?.querySelector(".sh-group-h")?.textContent; return s ? { on: s.getAttribute("aria-checked"), label: t?.querySelector("b")?.textContent, grp } : null; });
      ok(row && row.on === "true" && row.label === (lang === "nl" ? "Levend bord" : "Living board"), `[${tag}] Settings: "${lang === "nl" ? "Levend bord" : "Living board"}" switch, on by default`, row);
      ok(row && row.grp === (lang === "nl" ? "Uiterlijk" : "Appearance"), `[${tag}] Settings: the switch is in the Appearance group`, row);
      await page.locator("[data-life]").tap(); await sleep(400);
      await closeSettings();
      const off = await G(() => { const g = window.__colonistGame, L = g.boardLife, cv = document.getElementById("boardLife"); const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; let lit = 0; for (let i = 3; i < d.length; i += 64) if (d[i]) lit += 1; return { running: L.stats.running, lit, stored: localStorage.getItem("colonist.boardLife") }; });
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
      if (process.env.ONLY && !name.includes(process.env.ONLY)) continue;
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
  const off = await cpu(false), on = await cpu(true);
  const st = await page.evaluate(() => window.__colonistGame.boardLife.stats);
  console.log(`PERF cpu@4x  life off: ${off.task.toFixed(1)}% main thread (script ${off.script.toFixed(1)}%)   life on: ${on.task.toFixed(1)}% (script ${on.script.toFixed(1)}%)   frame avg ${(st.drawMs / st.frames).toFixed(2)} ms max ${st.maxMs.toFixed(1)} ms (throttled)`);
  ok(on.task - off.task < 20, `perf: the life costs < 20% of one main thread at 4x CPU throttle (software raster) (${(on.task - off.task).toFixed(1)}%)`, { off, on });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await cdp.send("HeapProfiler.enable");
  const heap = async () => { await cdp.send("HeapProfiler.collectGarbage"); await sleep(300); return (await metric()).JSHeapUsedSize / 1048576; };
  const h0 = await heap(); await sleep(120000); const h1 = await heap();
  console.log(`PERF heap: ${h0.toFixed(1)} MB -> ${h1.toFixed(1)} MB after 2 min of life`);
  ok(h1 - h0 < 3, `perf: no memory growth over 2 minutes (${(h1 - h0).toFixed(2)} MB)`, { h0, h1 });
  await ctx.close();
}
