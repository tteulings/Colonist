// How calm the page stays while the new engine thinks (perf2028 plays Rush, where this bot never sits): Classic with 4 players on a phone (4x CPU throttling of
// the page itself; the worker is not throttled), three bots of one kind and the scripted person. node tests/engine-perf.js [BOT=engine|superplus] [PORT] [ROOT]
//   env SECS=120. Prints one JSON line; exit 1 on a page error or a bank that does not add up.
const { chromium } = require("playwright"), path = require("path"), { spawn } = require("child_process"), { person } = require("./engine-seat-person.js");
const [BOT = "engine", PORT = "8795", ROOT = path.join(__dirname, "..")] = process.argv.slice(2), SECS = +(process.env.SECS || 120), q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : null; };
(async () => {
  const srv = spawn(process.execPath, [path.join(ROOT, "tests/serve.mjs"), ROOT, PORT], { stdio: "ignore" }); await new Promise((r) => setTimeout(r, 500)); const b = await chromium.launch(), errors = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: "block" }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
    await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
    await page.evaluate((k) => window.__colonistGame.startNewGame({ mode: "classic", board: "island", map: "balanced", numBots: 3, botStyleMode: "each", perBot: [k, k, k, "expert", "expert"] }), BOT);
    for (let t = Date.now(); await page.evaluate(() => window.__colonistGame.setupPhase) && Date.now() - t < 120000;) { await page.evaluate(person); await page.waitForTimeout(60); }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.evaluate(() => { const P = (window.__pf = { f: 0, d: [], long: [], idle: [] }); let l = performance.now(); const fr = (t) => { P.f++; (window.__colonistGame._masterBusy ? P.d : P.idle).push(t - l); l = t; requestAnimationFrame(fr); }; requestAnimationFrame(fr); new PerformanceObserver((o) => o.getEntries().forEach((e) => P.long.push(e.duration))).observe({ entryTypes: ["longtask"] }); });
    const t0 = Date.now(), turn0 = await page.evaluate(() => window.__colonistGame.turn); let l = ""; while (l !== "over" && Date.now() - t0 < SECS * 1000) { l = await page.evaluate(person); await page.waitForTimeout(150); }
    const s = (Date.now() - t0) / 1000, r = await page.evaluate(() => { const g = window.__colonistGame; return { ...window.__pf, turn: g.turn, bad: window.__M.bad, e: window.__engineBot?.stats() }; }), all = r.e ? Object.values(r.e.kinds) : [];
    console.log(JSON.stringify({ bot: BOT, secs: Math.round(s), turns: r.turn - turn0, over: l === "over", fps: +(r.f / s).toFixed(1), frame_ms_thinking_p50: q(r.d, 0.5), p95: q(r.d, 0.95), frame_ms_else_p50: q(r.idle, 0.5), else_p95: q(r.idle, 0.95), longtask_ms_per_min: Math.round(r.long.reduce((x, y) => x + y, 0) * 60 / s), longtask_max: q(r.long, 1), choices: r.e?.choices, fell: r.e?.fell, choice_ms_mean: all.length ? Math.round(all.reduce((x, k) => x + k.ms, 0) / all.reduce((x, k) => x + k.n, 0)) : null, choice_ms_max: Math.max(0, ...all.map((k) => k.max)), bad: r.bad, errors }));
    if (errors.length || r.bad.length) process.exitCode = 1;
  } finally { await b.close(); srv.kill(); }
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
