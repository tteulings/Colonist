// w45 BLANK SCREEN on "Deep" (live v2.0.35-2.0.44, Android Chrome PWA ~412x915, EN UI with a Dutch date locale: "Deep review still gives blank screen").
//   node tests/deep45.js PORT        (server: node tests/serve.mjs . PORT)
// Cause: the Review again sheet's model radios (src/review-again.js, themes/review.css .ra-m) were hidden inputs with position:absolute and no positioned
// parent: they sat far below the sheet. A TAP on "Deep" focused the input and the browser scrolled the app frame (#app, overflow hidden) by up to 1.5 screens;
// the review (or the end screen) moved out of view and only the sea was left, the sheet's "Review again" button with it. A JS click (the older tests) does not focus.
// Checked, with real taps on a phone (Pixel 7 412x915 and 360x780, touch, locale nl-NL, UI en and nl), on a saved game (tests/fixtures/post199/r1.json):
//   1. inside the review (Spel tab) and on the Result card: tap Review again, tap Deep: the app frame stays at 0, the screen is not blank, the radio lies on
//      its card, Deep is picked, the sheet's Review again button is on screen; tapping it starts the job with the Deep model and the screen stays filled;
//   2. the guard: a scrolled app frame goes back to 0; an error while a review opens shows the error card (role=alert, the error text, Back) and Back shows the
//      results; an uncaught error that leaves nothing on screen shows the screen error card (text, Back, Reload), Back brings a screen back; the errors are
//      logged (localStorage colonist_errlog).
const { chromium, devices } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8881, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 500) : ""}`); } else if (process.env.VERBOSE) console.log(`ok   ${m}`); };
const STATE = () => { const g = window.__colonistGame, app = document.querySelector("#app"), e = document.elementFromPoint(innerWidth / 2, innerHeight * 0.6);
  const pts = [[0.5, 0.2], [0.5, 0.5], [0.5, 0.8], [0.2, 0.5], [0.8, 0.5]].map(([x, y]) => document.elementFromPoint(innerWidth * x, innerHeight * y));
  const bg = pts.every((p) => !p || p === document.body || p === document.documentElement || p === app);
  return { appTop: app.scrollTop, bg, mid: e ? `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 24)}` : null, pick: g._raPick || null }; };
// w53 under load (a CPU load of ~30) the review's last throttled redraw (_rvLive, at most one a second) or a late tick of a stopped job can land
// after the check reads "finished" and redraw the sheet: a button the test just found is detached (seen on v2.0.47 and v2.0.52 alike, no page error).
// So before a tap the review must be idle: no check, no pending redraw, and its frame unchanged for 1.5 s.
const quiet = (page) => page.waitForFunction(() => {
  const g = window.__colonistGame, R = g._rv, el = document.querySelector(".rv");
  if (!R || R.run || R.lrun || R.again || g._rvDrawT) { window.__q = null; return false; }
  if (!el) return true;
  if (!window.__q || window.__q.el !== el) { const q = { el, t: Date.now() }; q.mo = new MutationObserver(() => { q.t = Date.now(); }); q.mo.observe(el, { childList: true }); window.__q = q; return false; }
  if (Date.now() - window.__q.t < 1500) return false;
  window.__q.mo.disconnect(); window.__q = null; return true;
}, null, { timeout: 300000, polling: 250 });
(async () => {
  const b = await chromium.launch();
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "post199", "r1.json"), "utf8")); const { meta, format, v, calib, ...rec } = j;
  const RUNS = [[412, 915, "en"], [360, 780, "en"], [360, 780, "nl"]];
  for (const [w, h, lang] of RUNS) for (const where of ["review", "result"]) {
    const tag = `${w}x${h} ${lang} ${where}`;
    const ctx = await b.newContext({ ...devices["Pixel 7"], viewport: { width: w, height: h }, serviceWorkers: "block", locale: "nl-NL", timezoneId: "Europe/Amsterdam" });
    await ctx.route("**/*azurewebsites.net/**", (r) => r.abort());
    const page = await ctx.newPage(); const errors = [];
    page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::/.test(m.text())) errors.push(m.text()); });
    await page.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); }, lang);
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
    await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id);
    await page.waitForSelector(".rv .rv-tabs", { timeout: 60000 });
    // the rest of the check (the bots, the luck) finishes first: the sheet is redrawn while it runs
    await page.waitForFunction(() => { const g = window.__colonistGame, R = g._rv; return !!R && !R.run && !R.lrun && g._raCan?.(); }, null, { timeout: 300000 });
    await quiet(page);
    if (where === "result") { await page.evaluate(() => window.__colonistGame._rvCloseReview(true)); await sleep(500); }
    else { await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(400); }
    const scope = where === "review" ? ".rv [data-rabox]" : ".game-over-overlay [data-rabox]";
    const tap = async (sel) => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded({ timeout: 5000 }); await l.tap({ timeout: 5000 }); await sleep(450); };
    await tap(`${scope} [data-raagain]`);
    ok(await page.locator(`${scope} [data-ram="deep"]`).count() === 1, `${tag}: the Review again sheet shows the models`);
    const geo = await page.evaluate((scope) => { const i = document.querySelector(`${scope} [data-ram="deep"]`), l = i.closest("label"), a = i.getBoundingClientRect(), c = l.getBoundingClientRect(); return { inside: a.top >= c.top - 1 && a.bottom <= c.bottom + 1 && a.left >= c.left - 1 && a.right <= c.right + 1, a: [a.top, a.bottom], c: [c.top, c.bottom] }; }, scope);
    ok(geo.inside, `${tag}: the hidden Deep radio lies on its own card (a focus never scrolls anything)`, geo);
    await tap(`${scope} label.ra-m:has([data-ram="deep"])`);
    const s1 = await page.evaluate(STATE); await shot(page, `${w}x${h}-${lang}-${where}-deep-tapped`);
    ok(s1.appTop === 0 && !s1.bg && s1.mid && !/^div\.app\b/.test(s1.mid), `${tag}: after the tap on Deep the app frame is at 0 and the screen is not blank`, s1);
    ok(s1.pick === "deep", `${tag}: Deep is picked`, s1);
    const go = await page.evaluate((scope) => { const b = document.querySelector(`${scope} [data-raa="go"]`); if (!b) return null; const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; }, scope);
    ok(go && go.bottom > 0 && go.top < go.h, `${tag}: the sheet's Review again button is on screen`, go);
    await page.evaluate(() => { const g = window.__colonistGame, f = g._raStart; g._raStart = function (...a) { return (window.__raJob = f.apply(this, a)); }; }); // w53 the job's promise
    await tap(`${scope} [data-raa="go"]`); await sleep(1500);
    await shot(page, `${w}x${h}-${lang}-${where}-running`); const s2 = await page.evaluate(STATE), A = await page.evaluate(() => { const A = window.__colonistGame._rv?.again; return A ? { model: A.model, phase: A.phase } : null; });
    ok(A?.model === "deep", `${tag}: Review again runs with the Deep model`, A);
    ok(s2.appTop === 0 && !s2.bg, `${tag}: while it runs the screen is filled`, s2);
    if (where === "result") { await page.locator(".game-over-overlay .px-row").first().tap(); await sleep(1200); const s3 = await page.evaluate(STATE); ok(s3.appTop === 0 && !s3.bg && (await page.evaluate(() => (document.querySelector(".rv")?.innerText || "").trim().length > 50)), `${tag}: a player row opens a filled review during the Deep job`, s3); }
    // w53 Stop: the job's last request still comes back (later on a busy phone); the stopped job then draws nothing (it redrew the open review, over an error card)
    const late = await page.evaluate(async () => { const g = window.__colonistGame, n = { draw: 0, render: 0 }, d = g._rvDrawReview, r = g._rvRender;
      g._raStop?.();
      g._rvDrawReview = function (...a) { n.draw++; return d.apply(this, a); }; g._rvRender = function (...a) { n.render++; return r.apply(this, a); };
      try { await window.__raJob; } finally { delete g._rvDrawReview; delete g._rvRender; delete g._raStart; } return n; });
    ok(late.draw === 0 && late.render === 0, `${tag}: a stopped Review again job draws nothing when its last request comes back`, late);
    await sleep(300); await quiet(page);
    ok(!errors.length, `${tag}: no page or console errors`, errors.slice(0, 4)); errors.length = 0;
    // ── 2. the guard (once per size) ──
    if (where === "review") {
      await page.evaluate(() => { const app = document.querySelector("#app"); app.scrollTop = 600; }); await sleep(200);
      ok(await page.evaluate(() => document.querySelector("#app").scrollTop) === 0, `${tag}: a scrolled app frame goes back to 0`);
      const r2 = await page.evaluate(async () => {
        const g = window.__colonistGame, sl = (ms) => new Promise((r) => setTimeout(r, ms)), keep = g._rvReviewComplete, ce = console.error; console.error = () => {};
        g._rvCloseReview(true); await sl(100);
        g._rvReviewComplete = () => { throw new Error("w45 test open"); };
        try { g._rvOpenReview(g._rvSoloPid?.() ?? 0); } finally { g._rvReviewComplete = keep; console.error = ce; }
        const el = document.querySelector(".rv"), card = el?.querySelector('[role="alert"]');
        return { card: !!card, txt: card?.innerText || "", back: !!el?.querySelector("[data-rvfailback]"), vis: el ? el.getBoundingClientRect().height > 100 : false };
      });
      ok(r2.card && r2.back && r2.vis && /w45 test open/.test(r2.txt) && /v\d+\.\d+/.test(r2.txt), `${tag}: an error while a review opens shows the error card with the error text and Back`, r2);
      await page.locator(".rv [data-rvfailback]").first().tap(); await sleep(400);
      const r3 = await page.evaluate(() => { const g = window.__colonistGame, ov = g._stOverlay; return { rv: !!document.querySelector(".rv"), ov: !!ov && !ov.hidden && ov.isConnected, txt: ov?.innerText.length || 0 }; });
      ok(!r3.rv && r3.ov && r3.txt > 50, `${tag}: Back from the error card shows the results`, r3);
      // an uncaught error that leaves nothing on screen (v2.0.35's blank: an empty review frame over the hidden results)
      await page.evaluate(() => { const g = window.__colonistGame, el = document.createElement("div"); el.className = "rv tm"; g._stHost().appendChild(el); g._rvEl = el; g._stOverlay.hidden = true; setTimeout(() => { throw new Error("w45 test blank"); }, 0); }); await sleep(800);
      const r4 = await page.evaluate(() => { const c = document.querySelector(".scr-err"); return c ? { txt: c.innerText, back: !!c.querySelector("[data-scrback]"), reload: !!c.querySelector("[data-scrreload]"), log: JSON.parse(localStorage.getItem("colonist_errlog") || "[]").map((x) => x.msg) } : null; });
      ok(r4 && /w45 test blank/.test(r4.txt) && r4.back && r4.reload, `${tag}: an uncaught error that leaves a blank screen shows the error card (text, Back, Reload)`, r4);
      ok(r4 && r4.log.some((m) => /w45 test blank/.test(m)) && r4.log.some((m) => /w45 test open/.test(m)), `${tag}: the errors are logged on the device`, r4?.log);
      await shot(page, `${w}x${h}-${lang}-errcard`);
      await page.locator(".scr-err [data-scrback]").tap(); await sleep(500);
      const r5 = await page.evaluate(STATE);
      ok(!r5.bg && !(await page.evaluate(() => !!document.querySelector(".scr-err"))), `${tag}: Back from the screen error card brings a screen back`, r5);
      errors.length = 0;
    }
    await ctx.close();
  }
  await b.close();
  console.log(`${fails ? "FAILED" : "PASS"} deep45: ${checks - fails}/${checks}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
async function shot(page, name) { const d = process.env.SHOTS; if (d) { try { await page.screenshot({ path: path.join(d, `deep45-${name}.png`) }); } catch (_) { /* optional */ } } }
