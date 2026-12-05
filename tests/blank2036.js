// v2.0.36 BLANK SCREEN regression (live v2.0.35, S24 PWA, Dutch: "Deep review" left only the sea background, no UI at all).
//   node tests/blank2036.js PORT        (server: node tests/serve.mjs . PORT)
// A saved game (tests/fixtures/post199) is opened in Past games, 360x780 touch, nl + en. Checked:
//   1. the review of every seat, every tab and a few moves draw without a page error, with the review model Deep, with an OLD saved review
//      (no rv.pol, no q.all) and with a review marked as made by the Deep model (engId "-deep-"); the review overlay is never empty;
//   2. ONE card that throws is replaced by a small note, the other cards of the tab still show;
//   3. a whole tab that throws shows a recoverable card (role=alert) with Back and the tabs; Back closes the review and the results are visible again;
//   4. the Result card (end screen of the past game) is drawn and tapping a player row opens a non-empty review.
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8881, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 400) : ""}`); } };
(async () => {
  const b = await chromium.launch();
  for (const lang of ["nl", "en"]) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    const page = await ctx.newPage(); const errors = [];
    page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist_review_model", "deep"); }, lang);
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    for (const fx of ["r1", "r2"]) {
      const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "post199", `${fx}.json`), "utf8")); const { meta, format, v, calib, ...rec } = j;
      const tag = `${lang} ${fx}`;
      await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(400);
      await page.evaluate((id) => { const g = window.__colonistGame; g._pxHopen = id; g._pxHmenu = null; return g._histDraw(); }, meta.id); await sleep(250);
      await page.evaluate((id) => document.querySelector(`[data-pxhopen="${id}"]`).click(), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 45000 }); await sleep(900);
      errors.length = 0;
      // 1. every seat, tab and some moves, under three states of the saved review
      const r1 = await page.evaluate(async () => {
        const g = window.__colonistGame, out = [], orig = JSON.stringify(g._rv.revs), sl = (ms) => new Promise((r) => setTimeout(r, ms));
        const V = { old: (rv) => { delete rv.pol; }, deep: (rv) => { if (rv.engId) rv.engId = rv.engId.replace(/-n\d+d\d+$/, "-deep-n100d20"); }, all: (rv) => { rv.pol = "all"; } };
        for (const [vn, fn] of Object.entries(V)) {
          g._rv.revs = JSON.parse(orig); Object.values(g._rv.revs).forEach((rv) => rv && fn(rv));
          for (const p of g.players) {
            g._rvOpenReview(p.id); await sl(30);
            for (const t of ["overview", "start", "moves", "strategy", "luck", "player"]) {
              g._rvTab = t; g._rvDrawReview(); const el = document.querySelector(".rv");
              if (!el || !el.innerText.trim()) out.push(`${vn} seat ${p.id} ${t}: empty`); if (el?.querySelector(".rv-err,.px-cardfail")) out.push(`${vn} seat ${p.id} ${t}: fallback shown`);
            }
            for (const x of (g._rv.revs[p.id]?.results || []).slice(0, 6)) { g._rvDrawReview(x.i); if (!document.querySelector(".rv")?.innerText.trim()) out.push(`${vn} seat ${p.id} step ${x.i}: empty`); }
            g._rvStep = null;
          }
          g._rvCloseReview(true);
        }
        g._rv.revs = JSON.parse(orig);
        return out;
      });
      ok(!r1.length, `${tag}: every seat, tab and move draws (old review, Deep model, policy all)`, r1);
      ok(!errors.length, `${tag}: no page or console errors while drawing`, errors.slice(0, 4)); errors.length = 0;
      // 2. one card throws: a note in its place, the others stay
      const r2 = await page.evaluate(async () => {
        const g = window.__colonistGame, M = await import("/src/post-ui.js"), keep = M.hooks.moves, ce = console.error; console.error = () => {};
        M.hooks.moves = () => { throw new Error("test card"); };
        try { g._rvOpenReview(g._rvSoloPid?.() ?? 0); g._rvTab = "overview"; g._rvDrawReview(); } finally { M.hooks.moves = keep; console.error = ce; }
        const el = document.querySelector(".rv");
        return { fail: el.querySelectorAll(".px-cardfail").length, verdict: !!el.querySelector(".px-verdict"), tabs: !!el.querySelector(".rv-tabs") };
      });
      ok(r2.fail === 1 && r2.verdict && r2.tabs, `${tag}: a card that throws is replaced by a note, the other cards stay`, r2);
      // 3. a whole tab throws: a recoverable card with Back, never an empty screen
      const r3 = await page.evaluate(async () => {
        const g = window.__colonistGame, ce = console.error; console.error = () => {};
        g._rvTabStrategy = () => { throw new Error("test tab"); };
        try { g._rvTab = "strategy"; g._rvDrawReview(); } finally { delete g._rvTabStrategy; console.error = ce; }
        const el = document.querySelector(".rv"), r = el.getBoundingClientRect();
        return { alert: !!el.querySelector('[role="alert"]'), back: !!el.querySelector("[data-rvfailback]"), close: !!el.querySelector("[data-rvclose]"), tabs: !!el.querySelector(".rv-tabs"), txt: el.innerText.length, vis: r.height > 100 };
      });
      ok(r3.alert && r3.back && r3.close && r3.tabs && r3.vis && r3.txt > 20, `${tag}: a tab that throws shows a recoverable card with Back and the tabs`, r3);
      await page.evaluate(() => document.querySelector(".rv [data-rvt='overview']").click()); await sleep(200);
      ok(await page.evaluate(() => !!document.querySelector(".rv .px-verdict")), `${tag}: Overview from the error card draws again`);
      await page.evaluate(() => { const g = window.__colonistGame; g._rvTabStrategy = () => { throw new Error("test tab"); }; const ce = console.error; console.error = () => {}; g._rvTab = "strategy"; g._rvDrawReview(); delete g._rvTabStrategy; console.error = ce; });
      await page.evaluate(() => document.querySelector(".rv [data-rvfailback]").click()); await sleep(300);
      const r4 = await page.evaluate(() => { const g = window.__colonistGame, ov = g._stOverlay; return { rv: !!document.querySelector(".rv"), ov: !!ov && !ov.hidden && ov.isConnected, txt: ov?.innerText.length || 0 }; });
      ok(!r4.rv && r4.ov && r4.txt > 50, `${tag}: Back from the error card shows the results again`, r4);
      // 4. the Result card: rows open a non-empty review
      const r5 = await page.evaluate(async () => {
        const g = window.__colonistGame, out = [], sl = (ms) => new Promise((r) => setTimeout(r, ms));
        const rows = [...(g._stOverlay?.querySelectorAll("[data-rvtab]") || [])];
        for (const b of rows.slice(0, 4)) { b.click(); await sl(150); const el = document.querySelector(".rv"); if (!el || !el.innerText.trim()) out.push(`row ${b.dataset.rvtab}: empty`); g._rvCloseReview(true); await sl(50); }
        return { n: rows.length, out };
      });
      ok(r5.n > 0 && !r5.out.length, `${tag}: every Result row opens a non-empty review`, r5);
      ok(!errors.filter((e) => !/test (card|tab)/.test(e)).length, `${tag}: no unexpected errors`, errors.slice(0, 4)); errors.length = 0;
      await page.evaluate(() => { try { window.__colonistGame._rvCloseReview(true); } catch (_) {} });
    }
    await ctx.close();
  }
  await b.close();
  console.log(`${fails ? "FAILED" : "PASS"} blank2036: ${checks - fails}/${checks}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
