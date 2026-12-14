// w59 swipe between the review tabs (src/post-install.js bindTabSwipe): a quick horizontal swipe goes to the next / previous tab, no wrap;
// a vertical drag, a slow drag, a swipe inside a sideways scroller and the step view's own swipe are left alone.
//   node tests/swipe-w59.js [PORT]   (serve the repo first: node tests/serve.mjs . PORT)
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const port = +(process.argv[2] || process.env.PORT || 8796), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FILE = path.join(__dirname, "fixtures/post199/r1.json");
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(); const j = JSON.parse(fs.readFileSync(FILE, "utf8")), { meta, format, v, calib, ...rec } = j;
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", "en"); localStorage.setItem("colonist.intro", "done"); });
  await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
  await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
  await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 90000 });
  for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!window.__colonistGame._ldReady?.())) break; await sleep(300); }
  const cdp = await ctx.newCDPSession(page);
  // each event carries its planned time (the page reads event.timeStamp): a page busy with its background review runs delays the CDP round trips, not the finger
  const touch = async (type, x, y, ts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }], ...(ts != null ? { timestamp: ts } : {}) });
  const swipe = async (x0, y0, x1, y1, ms = 150, steps = 6, wait = 450) => { const T0 = Date.now() / 1000; await touch("touchStart", x0, y0, T0); for (let i = 1; i <= steps; i++) { await sleep(ms / steps); await touch("touchMove", x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, T0 + (ms * i) / steps / 1000); } await touch("touchEnd", 0, 0, T0 + ms / 1000 + 0.005); await sleep(wait); };
  const tab = () => page.evaluate(() => window.__colonistGame._rvTab);
  const setTab = async (t) => { await page.evaluate((t) => { const g = window.__colonistGame; g._rvTab = t; g._rvDrawReview(); }, t); await sleep(400); };
  // a point in the middle of the content that is not on a sideways scroller / drag chart / map
  const spot = () => page.evaluate(() => { const s = document.querySelector(".rv .rv-scroll").getBoundingClientRect(); return { x: Math.round(s.left + s.width / 2), y: Math.round(s.top + Math.min(140, s.height / 3)) }; });
  const order = await page.evaluate(() => [...document.querySelectorAll(".rv > .rv-tabs [data-rvt]")].map((b) => b.dataset.rvt));
  console.log("tabs", order.join(" "));

  await setTab("game"); let p = await spot();
  // the start point must not be a blocked spot (else the test proves nothing)
  const hit = await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? e.className?.baseVal ?? e.className : null; }, p);
  console.log("start point", p, hit);
  await swipe(p.x + 100, p.y, p.x - 100, p.y + 10); ok((await tab()) === order[1], "swipe left on Game goes to the next tab", await tab());
  const anim = await page.evaluate(() => document.querySelector(".rv .rv-scroll").className); console.log("  scroller class right after:", anim);
  const sel = await page.evaluate(() => { const on = document.querySelector(".rv > .rv-tabs button.on"), tb = on.parentElement, a = on.getBoundingClientRect(), r = tb.getBoundingClientRect(); return { on: on.dataset.rvt, aria: on.getAttribute("aria-selected"), vis: a.left >= r.left - 1 && a.right <= r.right + 1 }; });
  ok(sel.on === order[1] && sel.aria === "true" && sel.vis, "the tab bar marks the new tab and it is in sight", sel);
  p = await spot(); await swipe(p.x - 100, p.y, p.x + 100, p.y - 10); ok((await tab()) === "game", "swipe right goes back", await tab());
  p = await spot(); await swipe(p.x - 100, p.y, p.x + 100, p.y); ok((await tab()) === "game", "swipe right on the first tab does not wrap", await tab());
  await setTab(order[order.length - 1]); p = await spot(); await swipe(p.x + 100, p.y, p.x - 100, p.y); ok((await tab()) === order[order.length - 1], "swipe left on the last tab does not wrap", await tab());
  await setTab("game"); p = await spot();
  await swipe(p.x, p.y + 150, p.x + 40, p.y - 150); ok((await tab()) === "game", "a vertical drag does not switch", await tab());
  await swipe(p.x + 25, p.y, p.x - 25, p.y); ok((await tab()) === "game", "a 50px swipe (under 60px) does not switch", await tab());
  await swipe(p.x + 100, p.y, p.x - 100, p.y, 900, 12); ok((await tab()) === "game", "a slow drag (900ms) does not switch", await tab());
  await swipe(p.x + 80, p.y - 70, p.x - 80, p.y + 70); ok((await tab()) === "game", "a diagonal drag (|dx| < 1.5 |dy|) does not switch", await tab());
  // a sideways scroller: a real one if this tab has one, else one put into the content
  const sc = await page.evaluate(() => {
    const root = document.querySelector(".rv .rv-scroll");
    let s = [...root.querySelectorAll("*")].find((n) => { const cs = getComputedStyle(n), r = n.getBoundingClientRect(); return n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(cs.overflowX) && r.top > 60 && r.bottom < innerHeight - 20 && r.width > 200; });
    let real = !!s;
    if (!s) { s = document.createElement("div"); s.style.cssText = "overflow-x:auto;width:100%;height:80px"; s.innerHTML = '<div style="width:1200px;height:80px;background:linear-gradient(90deg,#ccc,#888)"></div>'; root.prepend(s); }
    const r = s.getBoundingClientRect(); return { real, cls: s.className, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(r.height / 2, 30)) };
  });
  await swipe(sc.x + 100, sc.y, sc.x - 100, sc.y); ok((await tab()) === "game", `a swipe inside a sideways scroller does not switch (${sc.real ? "real: " + sc.cls : "injected"})`, await tab());
  // inputs: a range slider
  const rg = await page.evaluate(() => { const i = document.createElement("input"); i.type = "range"; i.style.cssText = "width:90%;height:40px;display:block"; document.querySelector(".rv .rv-scroll").prepend(i); const r = i.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
  await swipe(rg.x + 100, rg.y, rg.x - 100, rg.y); ok((await tab()) === "game", "a swipe on a range slider does not switch", await tab());
  // after a redraw the injected bits are gone; one more real swipe still works (the listener is bound once and survives redraws)
  await setTab("start"); await setTab("game"); p = await spot();
  const nb = await page.evaluate(() => { const el = window.__colonistGame._rvEl; return el._pxSwipe === true; }); ok(nb, "the listener is on the review frame");
  await swipe(p.x + 100, p.y, p.x - 100, p.y); ok((await tab()) === order[1], "swipe still works after redraws", await tab());
  // walk every tab to the end and back
  await setTab("game"); const seen = ["game"];
  for (let i = 1; i < order.length; i++) { p = await spot(); await swipe(p.x + 110, p.y, p.x - 110, p.y); seen.push(await tab()); }
  ok(JSON.stringify(seen) === JSON.stringify(order), "swiping left walks every tab in order", seen);
  const back = [await tab()];
  for (let i = order.length - 2; i >= 0; i--) { p = await spot(); await swipe(p.x - 110, p.y, p.x + 110, p.y); back.push(await tab()); }
  ok(JSON.stringify(back) === JSON.stringify(order.slice().reverse()), "and swiping right walks back to Game", back);

  // the step view: its own swipe still steps, and the tab swipe stays out
  await setTab("moves");
  const ent = await page.evaluate(() => { const b = document.querySelector(".rv [data-rvj]"); if (b) { b.click(); return "button"; } const g = window.__colonistGame, rv = g._rvOf(g._rvPid), x = rv.results.find((r) => !r.skip); g._rvEnterStep(x.i); return "direct"; });
  await sleep(800);
  const st0 = await page.evaluate(() => { const g = window.__colonistGame, s = document.querySelector(".rv .rs-stage") || document.querySelector(".rv .rs-card"); s?.scrollIntoView({ block: "start" }); const r = s?.getBoundingClientRect(); return { step: g._rvStep, tab: g._rvTab, has: !!s, tabs: !!document.querySelector(".rv > .rv-tabs"), x: r && Math.round(r.left + r.width / 2), y: r && Math.round(Math.max(r.top, 0) + 60) }; });
  console.log("step view", ent, st0);
  ok(st0.step != null && st0.has, "the step view is open");
  await swipe(st0.x + 100, st0.y, st0.x - 100, st0.y);
  const st1 = await page.evaluate(() => { const g = window.__colonistGame; return { step: g._rvStep, tab: g._rvTab }; });
  ok(st1.step != null && st1.step !== st0.step && st1.tab === st0.tab, "the step view swipe still steps (and the tab stays)", { from: st0.step, to: st1.step, tab: st1.tab });

  // reduced motion: the switch happens without the slide class
  await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(500);
  await page.emulateMedia({ reducedMotion: "reduce" });
  p = await spot(); await swipe(p.x + 100, p.y, p.x - 100, p.y, 60, 2, 30);
  const rm = await page.evaluate(() => ({ tab: window.__colonistGame._rvTab, cls: document.querySelector(".rv .rv-scroll").className }));
  ok(rm.tab === order[1] && !/px-swin/.test(rm.cls), "reduced motion: switches without the slide", rm);
  await page.emulateMedia({ reducedMotion: "no-preference" }); await setTab("game");
  p = await spot(); await swipe(p.x + 100, p.y, p.x - 100, p.y, 60, 2, 30);
  const am = await page.evaluate(() => ({ tab: window.__colonistGame._rvTab, cls: document.querySelector(".rv .rv-scroll").className, an: getComputedStyle(document.querySelector(".rv .rv-scroll")).animationName }));
  ok(am.tab === order[1] && /px-swin-l/.test(am.cls) && am.an === "px-swin-l", "normal motion: the new tab slides in from the right", am);
  await sleep(400);
  ok(!/px-swin/.test(await page.evaluate(() => document.querySelector(".rv .rv-scroll").className)), "the slide class is removed when it ends");

  ok(!errs.length, "no page errors", errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
