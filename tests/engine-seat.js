// The new engine as a bot in the real page (src/engine-seat.js): whole games with two engine seats, a Hard bot and a scripted person who offers, counters,
// accepts and refuses. Checks at every beat: no page error, no illegal choice, cards add up. A piece stops after SECS and the next piece goes on from the save.
//   node tests/engine-seat.js off                          nobody chose it: listed, no file of it loaded, defaults as before; ?engine=0: gone; the page starts offline
//   node tests/engine-seat.js asks                         four offers to the person in one turn: how long the turn waits (a stand-in for the engine's worker)
//   node tests/engine-seat.js game SEED DIR [SECS=150]     one piece of game SEED (DIR: its browser profile); exit 3: not finished yet
//   env MIX=1: every fifth choice after the set-up gets 60 ms (Hard makes that one, the engine the next)
//   env SLOW=ms: another limit for every choice (1: all of them run out of time, Hard must take over and the game go on)
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node-tools/node_modules/playwright"); } })();
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."), [what, seed = "1", dir, secs = "150"] = process.argv.slice(2);
const mime = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".mjs": "application/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".webmanifest": "application/manifest+json" };
const urls = [];
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; urls.push(u); fs.readFile(path.join(ROOT, u), (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": mime[path.extname(u)] || "application/octet-stream" }); r.end(d); }); });
const opt = { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: "block", args: ["--js-flags=--max-old-space-size=350"] };

const { person } = require("./engine-seat-person.js");

(async () => {
  await new Promise((r) => srv.listen(+(process.env.PORT || 8934), r)); const base = `http://localhost:${srv.address().port}/`, errors = [];
  const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" || /engine/.test(m.text())) errors.push("console: " + m.text().slice(0, 300)); }); };
  const seen = () => page.evaluate(() => ({ home: Object.keys(window.__colonistGame.constructor.labHelpers.AI_PRESETS), stats: window.__engineBot ? 1 : 0 }));
  let ctx, page, code = 0;
  const calm = () => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); };
  if (what === "off") { // nobody chose it: it is in the list, no file of it is loaded; ?engine=0: it is not there; the AI Lab never has it; and the page starts without a network after the first visit
    const b = await chromium.launch(opt), out = [], ready = (p) => p.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
    const files = () => urls.filter((u) => /engine-(?!seat)|src\/engine\/(?!versions)/.test(u));
    ctx = await b.newContext(opt); page = await ctx.newPage(); watch(page); await page.addInitScript(calm);
    await page.goto(base); await ready(page); await page.waitForTimeout(1500); let s = await seen();
    out.push(["in the list, nothing of it loaded", s.home.includes("engine") && !files().length, files()]);
    const def = await page.evaluate(() => { const C = window.__colonistGame.constructor, d = C.loadLastSettings() || C.labHelpers.DEFAULT_SETTINGS; return [d.allPreset, ...d.perBot]; }); out.push(["the defaults are the old ones", !def.includes("engine"), def]);
    await page.evaluate(() => window.__colonistGame.startNewGame({ mode: "classic", board: "island", map: "balanced", numBots: 3, botStyleMode: "all", allPreset: "expert" })); await page.waitForTimeout(2500); out.push(["a game with other bots loads nothing of it", !files().length, files()]);
    await page.goto(base + "?engine=0"); await ready(page); s = await seen(); out.push(["?engine=0: not in the list, nothing wrapped", !s.home.includes("engine") && !s.stats, s]); await ctx.close();
    ctx = await b.newContext({ ...opt, serviceWorkers: "allow" }); page = await ctx.newPage(); await page.addInitScript(calm); await page.goto(base); await ready(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await page.waitForTimeout(3000); await ctx.setOffline(true); let off = ""; try { await page.reload(); await ready(page); } catch (e) { off = String(e).slice(0, 200); }
    s = off ? {} : await seen(); out.push(["starts offline after the first visit", !off && s.home.includes("engine"), off || s]);
    out.push(["no page errors", !errors.length, errors]); out.forEach(([n, ok, x]) => { console.log(ok ? "PASS" : "FAIL", n, ok ? "" : JSON.stringify(x)); if (!ok) code = 1; }); await b.close();
  } else if (what === "asks") { // the worker is a stand-in that offers the person four deals, then ends the turn
    const b = await chromium.launch(opt); ctx = await b.newContext(opt); page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message)); await page.addInitScript(calm);
    await page.addInitScript(() => { const W = window.Worker, R = ["wood", "brick", "sheep", "wheat"]; window.__main = 0;
      window.Worker = function (u, o) { if (!/src\/engine\/worker/.test(String(u))) return new W(u, o); const w = { terminate() {}, postMessage(m) { const a = m.kind !== "main" ? null : window.__main < 4 ? { type: "offerTrade", to: [0], give: { [R[window.__main]]: 1 }, want: { ore: 1 } } : { type: "endTurn" };
        if (a) window.__main++; setTimeout(() => w.onmessage?.({ data: a ? { type: "choice", id: m.id, acts: [a], ms: 1 } : { type: "error", id: m.id, message: "stand-in" } }), 5); } }; setTimeout(() => w.onmessage?.({ data: { type: "ready" } }), 5); return w; }; });
    await page.goto(base); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
    await page.evaluate(() => window.__colonistGame.startNewGame({ mode: "classic", board: "island", map: "balanced", numBots: 3, botStyleMode: "each", perBot: ["engine", "expert", "expert", "expert", "expert"] }));
    for (let i = 0; i < 600 && await page.evaluate(() => window.__colonistGame.setupPhase); i++) { await page.evaluate(person); await page.waitForTimeout(80); }
    for (const [name, answer, asks, most] of [["nobody answers", 0, 1, 8.7], ["a quick no each time", 1, 4, 4]]) {
      const r = await page.evaluate(async (answer) => { const g = window.__colonistGame, H = (n) => ({ wood: n, brick: n, sheep: n, wheat: n, ore: n }); g._timers?.forEach?.((t) => clearTimeout(t)); g.pendingIncomingTrade = null; g._engAskT = null; Object.assign(g._eng, { off: false, inRow: 0, offers: [], log: [{ a: { type: "endTurn" } }] });
        g.currentPlayerIndex = 1; g.phase = "main"; g._masterBusy = null; g.turnSerial++; g.players.forEach((p) => { p.resources = H(2); }); window.__main = 0; g.render(); const done = g._aiMainPhaseDone; let over = false; g._aiMainPhaseDone = () => { over = true; };
        const ids = new Set(), t0 = performance.now(); let open = 0, last = t0, seen = 0; g._masterMainPhase(g.players[1]);
        while (!over && performance.now() - t0 < 45000) { await new Promise((f) => setTimeout(f, 50)); const t = performance.now(), p = g.pendingIncomingTrade; if (p) { open += t - last; if (!ids.has(p.id)) { ids.add(p.id); seen = t; } if (answer && t - seen > 300) g.resolveIncomingTrade(false); } last = t; }
        g._aiMainPhaseDone = done; return { over, asks: ids.size, waited: +(open / 1000).toFixed(1), whole: +((performance.now() - t0) / 1000).toFixed(1), choices: window.__main, log: g._eng.log.filter((x) => x.a.type === "offerTrade").length }; }, answer);
      const ok = r.over && r.asks === asks && r.waited <= most && r.log === 4 && r.choices === 5; console.log(ok ? "PASS" : "FAIL", name, JSON.stringify(r)); if (!ok) code = 1;
    }
    if (errors.length) { code = 1; console.log("FAIL page errors", errors); } await b.close();
  } else {
    fs.mkdirSync(dir, { recursive: true }); const mark = path.join(dir, "started"), first = !fs.existsSync(mark);
    ctx = await chromium.launchPersistentContext(path.join(dir, "profile"), opt); page = ctx.pages()[0] || (await ctx.newPage()); watch(page); await page.addInitScript(calm); await page.addInitScript((slow) => { if (slow) window.__engineLimit = slow; }, +(process.env.SLOW || 0)); if (process.env.MIX) await page.addInitScript(() => { let n = 0; Object.defineProperty(window, "__engineLimit", { get: () => (!window.__colonistGame?.setupPhase && ++n % 5 === 0 ? 60 : undefined) }); }); // every fifth choice after the set-up too late
    await page.goto(base + "?engine=1"); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
    if (first) { await page.evaluate((seed) => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: "island", map: seed % 2 ? "balanced" : "random", numBots: 3, botStyleMode: "each", perBot: ["engine", "expert", "engine", "expert", "expert"] }); }, +seed); fs.writeFileSync(mark, "1"); }
    else { if (await page.evaluate(() => window.__colonistGame.onboardingHold)) await page.click("[data-home='continue']", { timeout: 15000 }); if (await page.evaluate(() => !window.__colonistGame.players.some((p) => p.strategy?.policy === "engine"))) throw new Error("the saved game did not come back"); }
    await page.evaluate(() => { const g = window.__colonistGame, s = g._speedSlider?.(); if (s) { s.value = s.min; if (g.botStepMs() > 450) s.value = s.max; } });
    const t0 = Date.now(); let last = "", over = false, shot = 0;
    while (Date.now() - t0 < +secs * 1000) { last = await page.evaluate(person); if (last === "over") { over = true; break; } if (!shot && Date.now() - t0 > 60000) { shot = 1; await page.screenshot({ path: path.join(dir, `shot-${Date.now()}.png`) }); } await page.waitForTimeout(last === "wait" ? 120 : 60); }
    const r = await page.evaluate(() => { const g = window.__colonistGame, per = {}, sum = {}; g.saveToStorage(); window.__engineBot.stats().done.forEach((d) => { if (d.kind === "main") sum[`${d.ts}|${d.seat}`] = (sum[`${d.ts}|${d.seat}`] || 0) + d.ms; }); window.__engineBot.stats().done.forEach((d) => { if (d.acts?.[0].type === "offerTrade") per[`${d.ts}|${d.seat}`] = (per[`${d.ts}|${d.seat}`] || 0) + 1; }); const most = Math.max(0, ...Object.values(per)); if (most > 4) window.__M.bad.push(`${most} own offers in one turn`); return { turn: g.turn, vp: g.players.map((p) => `${p.strategy?.policy || (p.isHuman ? "person" : "Hard")}:${p.victoryPoints}`), M: window.__M, S: window.__engineBot.stats(), offers: { turns: Object.keys(per).length, most, made: Object.values(per) , longestThinkingInATurn: Math.max(0, ...Object.values(sum)) }, mem: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null }; });
    console.log(JSON.stringify({ seed, first, over, last, errors, ...r })); code = errors.length || r.M.bad.length || Object.values(r.S.kinds).some((k) => k.why.illegal || k.why.error) ? 1 : over ? 0 : 3; await ctx.close();
  }
  srv.close(); process.exit(code);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
