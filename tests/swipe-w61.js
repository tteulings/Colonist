// w61 swipe between the review tabs (src/post-install.js bindTabSwipe), the native pager version of w59: axis lock after 10px, the content follows
// the finger (rubber band at the ends), on release it goes on past a quarter of the width or on a flick (> 0.4 px/ms), else springs back; no time limit.
// Vertical drags stay the browser's scroll; sideways scrollers, the step view and form controls keep their own gestures.
//   node tests/swipe-w61.js [PORT]   (serve the repo first: node tests/serve.mjs . PORT)
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const port = +(process.argv[2] || process.env.PORT || 8799), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  // each event carries its planned time (the page reads event.timeStamp): a busy page delays the CDP round trips, not the finger
  let T0 = 0;
  const touch = (type, x, y, ms) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : [{ x, y, id: 1 }], timestamp: T0 + ms / 1000 });
  const down = async (x, y) => { T0 = Date.now() / 1000; await touch("touchStart", x, y, 0); };
  const drag = async (x0, y0, x1, y1, ms, steps, t0 = 0) => { for (let i = 1; i <= steps; i++) { await sleep(ms / steps); await touch("touchMove", x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, t0 + (ms * i) / steps); } };
  const swipe = async (x0, y0, x1, y1, ms = 150, steps = 6, wait = 450) => { await down(x0, y0); await drag(x0, y0, x1, y1, ms, steps); await touch("touchEnd", 0, 0, ms + 5); await sleep(wait); };
  const tab = () => page.evaluate(() => window.__colonistGame._rvTab);
  const setTab = async (t) => { await page.evaluate((t) => { const g = window.__colonistGame; g._rvTab = t; g._rvDrawReview(); }, t); await sleep(400); };
  const tx = () => page.evaluate(() => { const sc = document.querySelector(".rv > .rv-scroll"), m = getComputedStyle(sc).transform; return { inl: sc.style.transform, x: m === "none" ? 0 : new DOMMatrix(m).m41, anims: sc.getAnimations().length }; });
  // a point in the middle of the content that is not on a sideways scroller / drag chart / map
  const spot = () => page.evaluate(() => { const s = document.querySelector(".rv .rv-scroll").getBoundingClientRect(); return { x: Math.round(s.left + s.width / 2), y: Math.round(s.top + Math.min(140, s.height / 3)) }; });
  const order = await page.evaluate(() => [...document.querySelectorAll(".rv > .rv-tabs [data-rvt]")].map((b) => b.dataset.rvt));
  console.log("tabs", order.join(" "));
  const ta = await page.evaluate(() => getComputedStyle(document.querySelector(".rv > .rv-scroll")).touchAction);
  ok(ta === "pan-y", "the tabbed scroll area is touch-action: pan-y", ta);

  await setTab("game"); let p = await spot();
  console.log("start point", p, await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? e.className?.baseVal ?? e.className : null; }, p));
  // the content follows the finger
  await down(p.x + 100, p.y); await drag(p.x + 100, p.y, p.x - 20, p.y + 4, 300, 8); await sleep(80);
  let m = await tx(); ok(m.x < -80 && m.x > -125, "mid-drag: the content follows the finger (left)", m);
  await touch("touchEnd", 0, 0, 305); await sleep(450);
  ok((await tab()) === order[1], "and on release past a quarter of the width it goes to the next tab", await tab());
  const sel = await page.evaluate(() => { const on = document.querySelector(".rv > .rv-tabs button.on"); return { on: on.dataset.rvt, aria: on.getAttribute("aria-selected") }; });
  ok(sel.on === order[1] && sel.aria === "true", "the tab bar marks the new tab", sel);
  m = await tx(); ok(!m.inl && m.x === 0 && m.anims === 0, "no transform left after the slide-in", m);

  // a slow swipe: 150px over 1200 ms
  await setTab("game"); p = await spot();
  await swipe(p.x + 75, p.y, p.x - 75, p.y + 6, 1200, 24); ok((await tab()) === order[1], "a slow swipe (150px, 1200 ms) switches", await tab());
  // a short fast flick: 50px in 100 ms
  await setTab("game"); p = await spot();
  await swipe(p.x + 25, p.y, p.x - 25, p.y, 100, 6); ok((await tab()) === order[1], "a short flick (50px, 100 ms) switches", await tab());
  // a 70px slow drag springs back
  await setTab("game"); p = await spot();
  await down(p.x + 35, p.y); await drag(p.x + 35, p.y, p.x - 35, p.y, 900, 15); await sleep(60);
  const mid70 = await tx(); await touch("touchEnd", 0, 0, 905); await sleep(40);
  const spring = await tx(); await sleep(400);
  ok((await tab()) === "game" && mid70.x < -40, "a 70px slow drag does not switch", { tab: await tab(), mid: mid70 });
  m = await tx(); ok(spring.anims > 0 && !m.inl && m.x === 0 && m.anims === 0, "it springs back and leaves no transform", { spring, after: m });
  // a flick back toward the start cancels a long drag
  await down(p.x + 100, p.y); await drag(p.x + 100, p.y, p.x - 60, p.y, 500, 10); await drag(p.x - 60, p.y, p.x - 20, p.y, 50, 3, 500); await touch("touchEnd", 0, 0, 555); await sleep(400);
  ok((await tab()) === "game", "a long drag flicked back toward the start does not switch", await tab());

  // rubber band at the first and last tab
  await down(p.x - 100, p.y); await drag(p.x - 100, p.y, p.x + 100, p.y, 300, 8); await sleep(80);
  m = await tx(); ok(m.x > 20 && m.x < 80, "rubber band on the first tab (moves ~0.3 of the finger)", m);
  await touch("touchEnd", 0, 0, 305); await sleep(400); ok((await tab()) === "game" && (await tx()).x === 0, "and no wrap, back in place", await tab());
  await setTab(order[order.length - 1]); p = await spot();
  await down(p.x + 100, p.y); await drag(p.x + 100, p.y, p.x - 100, p.y, 300, 8); await sleep(80);
  m = await tx(); ok(m.x < -20 && m.x > -80, "rubber band on the last tab", m);
  await touch("touchEnd", 0, 0, 305); await sleep(400); ok((await tab()) === order[order.length - 1] && (await tx()).x === 0, "and no wrap, back in place", await tab());

  // touchcancel mid-drag: no stuck transform
  await setTab("game"); p = await spot();
  await down(p.x + 100, p.y); await drag(p.x + 100, p.y, p.x - 30, p.y, 200, 6); await sleep(60);
  const c0 = await tx(); await touch("touchCancel", 0, 0, 210); await sleep(100);
  m = await tx(); ok(c0.x < -50 && !m.inl && m.x === 0 && (await tab()) === "game", "touchcancel mid-drag clears the transform, no switch", { mid: c0, after: m });
  // a live redraw mid-drag: the new content takes the offset, and a cancel leaves nothing behind
  await down(p.x + 100, p.y); await drag(p.x + 100, p.y, p.x - 30, p.y, 200, 6); await sleep(60);
  await page.evaluate(() => window.__colonistGame._rvDrawReview()); await sleep(30);
  const r0 = await tx(); await drag(p.x - 30, p.y, p.x - 40, p.y, 50, 2, 200); await sleep(60); const r1 = await tx();
  await touch("touchCancel", 0, 0, 260); await sleep(100); m = await tx();
  ok(r0.x < -50 && r1.x < -60 && !m.inl && m.x === 0, "a redraw mid-drag: the new content follows, cancel clears it", { r0, r1, after: m });
  await down(p.x + 100, p.y); await drag(p.x + 100, p.y, p.x - 30, p.y, 200, 6); await sleep(60);
  await page.evaluate(() => window.__colonistGame._rvDrawReview()); await sleep(30);
  await touch("touchEnd", 0, 0, 205); await sleep(450);
  ok((await tab()) === order[1] && (await tx()).x === 0, "a redraw mid-drag: the swipe still completes", await tab());

  // vertical: the browser scrolls, no switch, no transform
  await setTab("game"); p = await spot();
  await page.evaluate(() => { const sc = document.querySelector(".rv > .rv-scroll"); if (sc.scrollHeight < sc.clientHeight + 400) { const d = document.createElement("div"); d.style.height = "1200px"; sc.append(d); } sc.scrollTop = 0; });
  await down(p.x, p.y + 250); await drag(p.x, p.y + 250, p.x + 30, p.y - 50, 300, 10); await sleep(80);
  const vm = await tx(); await touch("touchEnd", 0, 0, 305); await sleep(500);
  const st = await page.evaluate(() => document.querySelector(".rv > .rv-scroll").scrollTop);
  ok((await tab()) === "game" && vm.x === 0 && st > 100, "a vertical drag scrolls, does not switch, does not move sideways", { tab: await tab(), scrollTop: st, mid: vm });
  await page.evaluate(() => { document.querySelector(".rv > .rv-scroll").scrollTop = 0; });
  await swipe(p.x + 80, p.y - 70, p.x - 80, p.y + 70); ok((await tab()) === "game", "a diagonal drag (|dx| < 1.2 |dy|) does not switch", await tab());
  await setTab("game"); p = await spot();
  // a sideways scroller: a real one if this tab has one, else one put into the content
  const sc = await page.evaluate(() => {
    const root = document.querySelector(".rv .rv-scroll");
    let s = [...root.querySelectorAll("*")].find((n) => { const cs = getComputedStyle(n), r = n.getBoundingClientRect(); return n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(cs.overflowX) && r.top > 60 && r.bottom < innerHeight - 20 && r.width > 200; });
    let real = !!s;
    if (!s) { s = document.createElement("div"); s.style.cssText = "overflow-x:auto;width:100%;height:80px"; s.innerHTML = '<div style="width:1200px;height:80px;background:linear-gradient(90deg,#ccc,#888)"></div>'; root.prepend(s); }
    const r = s.getBoundingClientRect(); return { real, cls: s.className, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(r.height / 2, 30)) };
  });
  await down(sc.x + 100, sc.y); await drag(sc.x + 100, sc.y, sc.x - 100, sc.y, 150, 6); await sleep(60); const sm = await tx(); await touch("touchEnd", 0, 0, 155); await sleep(400);
  ok((await tab()) === "game" && sm.x === 0, `a swipe inside a sideways scroller does not switch or move the tab (${sc.real ? "real: " + sc.cls : "injected"})`, { tab: await tab(), mid: sm });
  const rg = await page.evaluate(() => { const i = document.createElement("input"); i.type = "range"; i.style.cssText = "width:90%;height:40px;display:block"; document.querySelector(".rv .rv-scroll").prepend(i); const r = i.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
  await swipe(rg.x + 100, rg.y, rg.x - 100, rg.y); ok((await tab()) === "game", "a swipe on a range slider does not switch", await tab());
  await setTab("game"); p = await spot();
  await swipe(8, p.y, 200, p.y); ok((await tab()) === "game", "a swipe from the screen edge is left to the system", await tab());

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
  const st0 = await page.evaluate(() => { const g = window.__colonistGame, s = document.querySelector(".rv .rs-stage") || document.querySelector(".rv .rs-card"); s?.scrollIntoView({ block: "start" }); const r = s?.getBoundingClientRect(); return { step: g._rvStep, tab: g._rvTab, has: !!s, x: r && Math.round(r.left + r.width / 2), y: r && Math.round(Math.max(r.top, 0) + 60) }; });
  console.log("step view", ent, st0);
  ok(st0.step != null && st0.has, "the step view is open");
  await swipe(st0.x + 100, st0.y, st0.x - 100, st0.y);
  const st1 = await page.evaluate(() => { const g = window.__colonistGame; return { step: g._rvStep, tab: g._rvTab }; });
  ok(st1.step != null && st1.step !== st0.step && st1.tab === st0.tab, "the step view swipe still steps (and the tab stays)", { from: st0.step, to: st1.step, tab: st1.tab });

  // reduced motion: nothing follows the finger, the switch happens on release without a slide
  await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(500);
  await page.emulateMedia({ reducedMotion: "reduce" });
  p = await spot(); await down(p.x + 100, p.y); await drag(p.x + 100, p.y, p.x - 60, p.y, 300, 8); await sleep(80);
  const rm0 = await tx(); await touch("touchEnd", 0, 0, 305); await sleep(30); const rm1 = await tx();
  ok(rm0.x === 0 && (await tab()) === order[1] && rm1.anims === 0 && rm1.x === 0, "reduced motion: no follow, switches on release without a slide", { mid: rm0, after: rm1, tab: await tab() });
  await page.emulateMedia({ reducedMotion: "no-preference" }); await setTab("game");
  p = await spot(); await swipe(p.x + 100, p.y, p.x - 100, p.y, 150, 6, 40);
  m = await tx(); ok((await tab()) === order[1] && m.anims > 0 && m.x > 0, "normal motion: the new tab slides in from the right", m);
  await sleep(400); m = await tx(); ok(m.anims === 0 && m.x === 0 && !m.inl, "the slide leaves nothing behind", m);

  ok(!errs.length, "no page errors", errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
