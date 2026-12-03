// v2.0.28 Rush on the big maps, on a phone (Galaxy S24 approximation: 360x780 css px, DPR 3, touch, CDP CPU throttling 4x = an ESTIMATE of an S24
// in a browser; 1x is a desktop core). One scripted person (taps "Roll now" for real after a few seconds of each roll, now and then builds through the
// human build path, declines bot offers, discards / moves the robber with the app's own auto choices); the bots play the Rush game as in the app.
//   node tests/perf2028.js [ROOT=repo] [PORT=8791]   env  MAPS=six,randsea,sea  THROTTLE=4  SECS=120 (per map; stops earlier at a winner)  SEED=7
//                                                      PROFILE=1 (CPU profile: top self time; PROFILE_OUT=prefix writes it)  CHECK=1 (exit 1 when a metric is over its limit)
//                                                      experiments: LS='{"key":"value"}' (localStorage before load)  EXP_CSS='...'  EXP_JS='...' (after load)
// Server: tests/serve.mjs on PORT (started and stopped here).
// Prints one JSON line per map. Thresholds are deliberately loose (a slow shared CI box must not fail them); they catch a regression of several x.
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
const path = require("path"), { spawn } = require("child_process");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..")), PORT = +process.argv[3] || 8791;
const THROTTLE = +(process.env.THROTTLE || 4), SECS = +(process.env.SECS || 120), SEED = +(process.env.SEED || 7), PROFILE = process.env.PROFILE === "1", CHECK = process.env.CHECK === "1";
const MAPS = (process.env.MAPS || "six,randsea").split(",");
const SETUPS = {
  six: { mode: "rush", board: "island", map: "random", numBots: 5, rushInterval: 15 },             // the 30-hex 5-6 player island, 6 seats
  randsea: { mode: "rush", board: "randsea", numBots: 3, rushInterval: 8, seaSeed: 2 },            // Random Seafarers, seed 2: 70 hexes ("many isles", the largest frame)
  sea: { mode: "rush", board: "seafarers", map: "random", numBots: 3, rushInterval: 8 },           // Heading for New Shores (54 hexes)
};
// generous limits at 4x, scaled by THROTTLE/4 for the time ones: about 2-3x what this build measures, and below what v2.0.27 measured (style 24-35 s per
// minute, render p95 140 ms at 4x), so a return of the whole-page restyle fails. Long tasks are printed but not checked: in headless Chromium without a
// GPU most of them are the main thread waiting on the software compositor (Commit), which a phone with a GPU does not have.
const LIMITS = { render_ms_p95: 120, style_ms_per_min: 20000, tap_ms_p95: 2500, dom_nodes: 8000, heap_growth_mb: 60 };
const UNSCALED = new Set(["dom_nodes", "heap_growth_mb"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => (a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(1) : null);
const mean = (a) => (a.length ? +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(1) : null);

async function runMap(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(({ seed, ls }) => {
    localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1");
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); // env LS='{"colonist.avatarAnim":"off"}': a setting for an experiment
    let a = seed >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    // long tasks, frames and taps from the first moment
    const P = (window.__pf = { long: [], frames: 0, slow: 0, worst: 0, taps: [] });
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => P.long.push(e.duration))).observe({ type: "longtask", buffered: true }); } catch (_) {}
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.interactionId) P.taps.push({ n: e.name, d: e.duration, p: e.processingEnd - e.processingStart }); })).observe({ type: "event", durationThreshold: 16, buffered: true }); } catch (_) {}
  }, { seed: SEED, ls: JSON.parse(process.env.LS || "{}") });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => !!window.__colonistGame && !!document.body.dataset.gameReady, null, { timeout: 60000 });
  const cdp = await ctx.newCDPSession(page);
  if (process.env.EXP_CSS) await page.addStyleTag({ content: process.env.EXP_CSS }); // experiments: e.g. EXP_CSS='.avatar svg{display:none}'
  if (process.env.EXP_JS) await page.evaluate(process.env.EXP_JS);
  await page.evaluate((setup) => {
    const g = window.__colonistGame, P = window.__pf;
    Object.assign(P, { render: [], draw: [], save: [], think: 0, thinkN: 0, build: [], acts: 0, rolls0: 0 });
    const wrap = (obj, k, arr) => { const f = obj[k]; obj[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { arr.push(performance.now() - t); } }; };
    wrap(g, "render", P.render); wrap(g, "drawCanvasScene", P.draw); wrap(g, "saveToStorage", P.save);
    const act = g._rushBotAct; g._rushBotAct = function (...a) { const t = performance.now(); try { return act.apply(this, a); } finally { P.think += performance.now() - t; P.thinkN++; } };
    // frames: a rAF chain (intervals over 2 frames at 60 Hz count as dropped)
    let last = performance.now(); const fr = (t) => { const d = t - last; last = t; P.frames++; if (d > 34) P.slow++; if (d > P.worst) P.worst = d; requestAnimationFrame(fr); }; requestAnimationFrame(fr);
    const { seaSeed, ...s } = setup; if (seaSeed != null) g._seaSeedOverride = seaSeed;
    g.startNewGame({ botStyleMode: "all", allPreset: "intermediate", winPoints: setup.board === "island" ? 10 : 14, ...s });
    const R = ["wood", "brick", "sheep", "wheat", "ore"];
    window.__step = () => {
      const me = g.players.find((p) => p.isHuman), r = g.rush;
      if (g.winner) return "over";
      if (g.setupPhase) {
        const cur = g.currentPlayer; if (cur !== me) return "wait";
        if (g.setupAction === "settlement") { g._commitSetup(cur, { type: "settlement", id: g.getBestInitialSettlementNode(cur) }); return "setup-s"; }
        if (g.setupAction === "road") { for (const e of g.geometry.edges.filter((x) => x.owner == null && x.nodes.includes(g.lastSetupNodeId))) { g._commitSetup(cur, { type: e.ship ? "ship" : "road", id: e.id }); if (g.setupAction !== "road") break; } return "setup-r"; }
        return "wait";
      }
      if (!r) return "wait";
      if (r.seven) {
        if (r.seven.stage === "discard" && g.pendingDiscard?.player === me) { g._discardAuto(); return "discard"; }
        if (r.seven.stage === "robber" && r.seven.moverId === me.id && (g.pendingAction === "robber" || g.robberVictimOptions?.length)) { g._rushAutoFinishHumanRobber(me); return "robber"; }
        return "wait";
      }
      if (g.sea?.goldFor?.(me.id)) { g._goldAuto(me); return "gold"; }
      if (r.offers[0] && r.offers[0].armed && r.clockMs - (r.offers[0].expiresAt - 6000) > 800) { g._answerRushOffer(r.offers[0].id, false); return "decline"; }
      if (g.phase !== "main" || r.paused || g._robberInProgress() || g.devPick || r.ready.includes(me.id)) return "wait";
      // now and then a build through the human path (the one a confirmed tap takes), timed to the next frame
      if (P.acts++ % 4 === 0) {
        let plan; const keep = me.strategy; me.strategy = { placement: "complex", expansion: "complex", trading: "balanced", devCards: "strategic", awareness: "advanced" };
        try { plan = g._aiPlan(me); } finally { me.strategy = keep; }
        const goal = plan.goals[0], has = (c) => Object.entries(c).every(([k, n]) => me.resources[k] >= n);
        let b = null;
        if (goal?.type === "city" && has(goal.cost)) b = { type: "city", id: goal.nodeId };
        else if (goal?.type === "settlement" && !goal.dist && has(goal.cost)) b = { type: "settlement", id: goal.nodeId };
        else if (goal?.type === "settlement" && goal.dist && goal.edge != null && has({ wood: 1, brick: 1 })) b = { type: g.geometry.edges[goal.edge]?.ship ? "ship" : "road", id: goal.edge };
        if (b) { const t = performance.now(); g._commitBuild(me, b); const sync = performance.now() - t; requestAnimationFrame(() => setTimeout(() => P.build.push({ sync, frame: performance.now() - t }), 0)); return "build"; }
      }
      return "idle";
    };
    setInterval(() => { try { window.__step(); } catch (e) { window.__err = String(e && e.stack || e); } }, 120);
  }, SETUPS[name]);
  await page.waitForFunction(() => window.__colonistGame.rush && !window.__colonistGame.setupPhase, null, { timeout: 120000 });
  if (THROTTLE > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  await cdp.send("Performance.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const heap0 = (await cdp.send("Runtime.getHeapUsage")).usedSize;
  // counters start after the forced GC (a full GC is itself a long task)
  await page.evaluate(() => { const P = window.__pf; P.long.length = 0; P.taps.length = 0; P.render.length = 0; P.draw.length = 0; P.save.length = 0; P.build.length = 0; P.think = 0; P.thinkN = 0; P.frames = 0; P.slow = 0; P.worst = 0; P.rolls0 = window.__colonistGame.rush.rollNo; });
  const met = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const m0 = await met();
  const PAFTER = +(process.env.PROFILE_AFTER || 0) * 1000; let profOn = false; // PROFILE_AFTER=secs: profile only the later game
  const profStart = async () => { profOn = true; await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); };
  if (PROFILE && !PAFTER) await profStart();
  const t0 = Date.now(); let lastRoll = -1, rollAt = Date.now(), over = false;
  const tapLat = [], timeline = []; let lastWin = Date.now(), prevW = null;
  const win = async () => { const w = await page.evaluate(() => { const P = window.__pf; return { f: P.frames, l: P.long.reduce((a, x) => a + x, 0), r: window.__colonistGame.rush?.rollNo, vp: Math.max(...window.__colonistGame.players.map((p) => p.victoryPoints)) }; });
    if (prevW) timeline.push(`${Math.round((Date.now() - t0) / 1000)}s fps ${((w.f - prevW.f) / ((Date.now() - lastWin) / 1000)).toFixed(0)} long ${Math.round(w.l - prevW.l)}ms roll ${w.r} vp ${w.vp}`);
    prevW = w; lastWin = Date.now(); };
  while (Date.now() - t0 < SECS * 1000) {
    if (PROFILE && !profOn && Date.now() - t0 > PAFTER) await profStart();
    if (!prevW || Date.now() - lastWin > 30000) await win(); // the 30 s timeline (where in the game the time goes)
    const s = await page.evaluate(() => { const g = window.__colonistGame, me = g.players.find((p) => p.isHuman); return { over: !!g.winner, roll: g.rush?.rollNo, can: !!(g.rush && !g.rush.paused && g.phase === "main" && !g.rush.ready.includes(me.id) && !g.rushReadyBtn.disabled && g.rushReadyBtn.offsetParent) }; });
    if (s.over) { over = true; break; }
    if (s.roll !== lastRoll) { lastRoll = s.roll; rollAt = Date.now(); }
    if (s.can && Date.now() - rollAt > 3500) { // a real tap on "Roll now": time to the next painted frame (Event Timing gives the handler part)
      const t = Date.now();
      try { await page.tap("#rushReadyBtn", { timeout: 3000 }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))); tapLat.push(Date.now() - t); } catch (_) {}
    }
    await sleep(400);
  }
  await win();
  const wall = Date.now() - t0;
  let prof = null;
  if (profOn) { prof = (await cdp.send("Profiler.stop")).profile; if (process.env.PROFILE_OUT) require("fs").writeFileSync(`${process.env.PROFILE_OUT}-${name}.cpuprofile`, JSON.stringify(prof)); }
  const m1 = await met(), dm = (k) => m1[k] - m0[k];
  if (THROTTLE > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  const P = await page.evaluate(() => { const g = window.__colonistGame, P = window.__pf; return { ...P, rolls: g.rush.rollNo - P.rolls0, winner: g.winner ? g.winner.name : null, hexes: g.geometry.hexes.length, seats: g.players.length,
    dom: document.getElementsByTagName("*").length, svg: document.querySelectorAll("svg *").length, logLines: document.querySelectorAll("#gameLog > *, #log > *").length, err: window.__err || null }; });
  await cdp.send("HeapProfiler.collectGarbage");
  const heap1 = (await cdp.send("Runtime.getHeapUsage")).usedSize;
  const mins = wall / 60000, longSum = P.long.reduce((a, x) => a + x, 0);
  const out = { map: name, hexes: P.hexes, seats: P.seats, throttle: THROTTLE, secs: +(wall / 1000).toFixed(0), rolls: P.rolls, winner: over ? P.winner : null,
    render_n: P.render.length, render_ms_p50: q(P.render, 0.5), render_ms_p95: q(P.render, 0.95), render_ms_per_min: +(P.render.reduce((a, x) => a + x, 0) / mins).toFixed(0),
    canvas_ms_p50: q(P.draw, 0.5), canvas_n: P.draw.length, save_ms_p50: q(P.save, 0.5), save_n: P.save.length, save_ms_per_min: +(P.save.reduce((a, x) => a + x, 0) / mins).toFixed(0),
    think_ms_per_act: +(P.think / Math.max(1, P.thinkN)).toFixed(1), think_ms_per_min: +(P.think / mins).toFixed(0),
    longtasks_per_min: +(P.long.length / mins).toFixed(1), longtask_ms_per_min: +(longSum / mins).toFixed(0), longtask_max: q(P.long, 1),
    fps: +(P.frames / (wall / 1000)).toFixed(1), frames_dropped_pct: +(100 * P.slow / Math.max(1, P.frames)).toFixed(1), worst_frame_ms: +P.worst.toFixed(0),
    tap_ready_ms_p50: q(tapLat, 0.5), tap_ms_p95: q(tapLat, 0.95), tap_event_ms_max: P.taps.length ? Math.max(...P.taps.map((x) => x.d)) : null, build_frame_ms_p50: q(P.build.map((b) => b.frame), 0.5), build_n: P.build.length,
    dom_nodes: P.dom, svg_nodes: P.svg, heap_mb_start: +(heap0 / 1048576).toFixed(1), heap_growth_mb: +((heap1 - heap0) / 1048576).toFixed(1),
    script_ms_per_min: +(1000 * dm("ScriptDuration") / mins).toFixed(0), style_ms_per_min: +(1000 * dm("RecalcStyleDuration") / mins).toFixed(0), layout_ms_per_min: +(1000 * dm("LayoutDuration") / mins).toFixed(0), task_ms_per_min: +(1000 * dm("TaskDuration") / mins).toFixed(0),
    timeline, err: P.err || errors[0] || null };
  if (prof) {
    const byId = new Map(prof.nodes.map((n) => [n.id, n])), self = new Map(), dt = prof.timeDeltas;
    prof.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + (dt[i] || 0)));
    let tot = 0; const fn = {};
    for (const [id, t] of self) { const c = byId.get(id).callFrame, nm = c.functionName || "(anon)"; if (nm === "(idle)" || nm === "(program)") continue; tot += t; const k = `${nm}@${c.url.split("/").slice(-1)[0]}:${c.lineNumber + 1}`; fn[k] = (fn[k] || 0) + t; }
    out.top_self = Object.entries(fn).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${(100 * v / tot).toFixed(1)}% ${k}`);
  }
  await ctx.close();
  return out;
}

(async () => {
  const srv = spawn(process.execPath, [path.join(ROOT, "tests/serve.mjs"), ROOT, String(PORT)], { stdio: "ignore" });
  await sleep(500);
  const browser = await chromium.launch();
  let bad = 0;
  try {
    for (const m of MAPS) {
      const o = await runMap(browser, m);
      console.log(JSON.stringify(o));
      if (o.err) { console.error(`${m}: error ${o.err}`); bad++; }
      for (const [k, lim] of Object.entries(LIMITS)) { const L = UNSCALED.has(k) ? lim : lim * THROTTLE / 4; if (o[k] != null && o[k] > L) { console.error(`${m}: ${k} ${o[k]} > ${L}`); bad++; } }
    }
  } finally { await browser.close(); srv.kill(); }
  if (CHECK && bad) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
