// w42 the Start tab ALWAYS shows the board (src/post-board.js startBoard / startBoardPlain, src/post-tabs.js startTab), and never the end screen's
// "Where the points came from" chart (stats-ui _stCardSources: .gs-rows, "Points by source").   node tests/startboard-w42.js PORT   (server: node tests/serve.mjs ROOT PORT)
//   QUICK=1: 360x780 and English only.   Games: tests/fixtures/post199/r1 (classic), tests/fixtures/board2010/sea (Seafarers) and six (6 players).
//   States, each opened on the Start tab: the finished review; the review still running (results cut to a few, no set-up pick checked yet: the "best spots follow" line, then the redraw when it
//   finishes drops it and keeps an open View board); another seat; a review without set-up records (an old / thin review: no picks to mark); the picks failing (caught);
//   the whole card failing (the plain set-up board instead). Each: the board svg with land hexes in the Start tab, no points-by-source chart anywhere on screen.
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8793, FX = path.join(__dirname, "fixtures");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const GAMES = [["post199/r1", "classic"], ["board2010/sea", "sea"], ["board2010/six", "six"]].filter(([f]) => fs.existsSync(path.join(FX, f + ".json")));
const LOOK = () => {
  const vis = (el) => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.hidden) return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const g = window.__colonistGame, sc = document.querySelector(".rv .rv-scroll"), card = sc?.querySelector("[data-sbcard], [data-sbplain]");
  const svg = card?.querySelector(".px-map svg"), hexes = svg ? svg.querySelectorAll("[data-hex]").length : 0;
  const pts = [...document.querySelectorAll(".gs-rows")].some(vis) || (() => { const tw = document.createTreeWalker(document.body, 4); for (let n = tw.nextNode(); n; n = tw.nextNode()) if (/points came from|punten vandaan|Points by source|Punten per bron/i.test(n.nodeValue) && vis(n.parentElement)) return true; return false; })();
  return { tab: g._rvTab, tabs: !!document.querySelector(".rv .rv-tabs"), first: (sc?.firstElementChild?.hasAttribute("data-svd") ? sc.firstElementChild.nextElementSibling : sc?.firstElementChild) === card, /* w45: after the start verdict strip */ board: !!svg && vis(svg), hexes, live: !!card?.querySelector(".sb-live"), none: !!card?.querySelector(".sb-none"), plain: !!card?.hasAttribute("data-sbplain"), picks: card ? card.querySelectorAll(".sb-pk [data-sbk^=p]").length : 0 /* (w49 the picks: their rows, "on your turn"; the board shows their settlements, its letters are the empty board's top 15) */, fail: !!sc?.querySelector("[data-cardfail=startboard]"), pts, text: (card?.innerText || "").replace(/\s+/g, " ").slice(0, 160) };
};
(async () => {
  const b = await chromium.launch();
  const SIZES = process.env.QUICK ? [[360, 780]] : [[360, 780], [412, 923]], LANGS = process.env.QUICK ? ["en"] : ["en", "nl"];
  for (const [w, h] of SIZES) for (const lang of LANGS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    for (const [fx, short] of GAMES) {
      const tag = `${w}x${h} ${lang} ${short}`;
      const page = await ctx.newPage(); const errors = [], injected = []; let expectErr = false;
      page.on("pageerror", (e) => { if (/^w42 test:/.test(e.message)) { injected.push((e.stack || e.message).split("\n").slice(0, 4).join(" < ")); return; } errors.push(e.message); }); // (w42 the injected failure can also reach a reader outside the card that runs while it is in place: a timer of the review; that is the injection, not the page) page.on("console", (m) => { if (m.type() === "error" && !expectErr) errors.push(m.text()); });
      await page.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); }, lang);
      await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      const j = JSON.parse(fs.readFileSync(path.join(FX, fx + ".json"), "utf8")); const { meta, format, v, ...rec } = j;
      await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); await window.__colonistGame.histView(meta.id, "review"); }, { meta, rec });
      const opened = await page.waitForSelector(".rv .rv-tabs", { timeout: 90000 }).then(() => true, () => false); ok(opened, `${tag}: the review opens`); if (!opened) { await page.close(); continue; } await sleep(900);
      const G = (fn, a) => page.evaluate(fn, a); await G((s) => { window.__sbLook = s; }, LOOK.toString());
      const start = async () => { await page.evaluate(() => document.querySelector('[data-rvt="start"]').click()); await sleep(600); return G(LOOK); };
      const must = (r, what, o = {}) => {
        ok(r.tab === "start" && r.board && r.hexes > 0 && r.first, `${tag} ${what}: the board is the first card of the Start tab (after the w45 verdict strip)`, r);
        ok(!r.pts, `${tag} ${what}: no "points came from" chart on screen`, r);
        ok(!r.fail, `${tag} ${what}: no "could not be shown" card for the board`, r);
        if (o.live != null) ok(r.live === o.live, `${tag} ${what}: the "best spots follow" line ${o.live ? "shows" : "is gone"}`, r);
      };
      const me = await G(() => window.__colonistGame._rvPid);
      // 1. the finished review, straight to Start and after the other tabs
      let r = await start(); must(r, "finished", { live: false }); ok(r.picks > 0 && !r.none, `${tag} finished: the picks are on the board`, r);
      for (const t of ["game", "moves", "strategy", "luck"]) { await page.evaluate((t) => document.querySelector(`[data-rvt="${t}"]`)?.click(), t); await sleep(300); r = await start(); must(r, `after ${t}`); }
      // 2. still running: the line, then the redraw at the end drops it; an open View board stays open over that redraw
      r = await G(async () => {
        const g = window.__colonistGame, rv = g._rv.revs[g._rvPid], all = rv.results, done = g._rvReviewComplete, wait = (ms) => new Promise((q) => setTimeout(q, ms)), look = new Function(`return (${window.__sbLook})()`);
        rv.results = all.filter((x) => g._rv.recs[x.i]?.k !== "setup").slice(0, 3); g._rvReviewComplete = () => false; const out = {};
        try { g._rvLive(true); await wait(300); out.run = look(); } finally { rv.results = all; g._rvReviewComplete = done; }
        g._pxBoard?.(0); await wait(150); out.bd1 = !!document.querySelector(".px-board");
        g._rvLive(true); await wait(300); out.bd2 = !!document.querySelector(".px-board");
        document.querySelector("[data-pxbx]")?.click(); await wait(400); out.end = look(); return out;
      });
      must(r.run, "running", { live: true }); must(r.end, "after the check finished", { live: false });
      if (r.bd1) ok(r.bd2, `${tag}: View board stays open over the redraw at the end of the check`, r);
      // 3. the other seats
      const n = await G(() => window.__colonistGame.players.length);
      for (let q = 0; q < n; q++) { if (q === me) continue; await G((q) => window.__colonistGame._rvOpenReview(q, { tab: "start" }), q); await sleep(700); r = await G(LOOK); if (r.tabs) must(r, `seat ${q}`); else ok(!r.pts, `${tag} seat ${q} (not checked yet): no "points came from" chart`, r); }
      await G((me) => window.__colonistGame._rvOpenReview(me, { tab: "start" }), me); await sleep(600);
      // 4. an old / thin review: no set-up records for the seat
      r = await G(async () => { const g = window.__colonistGame, R = g._rv, recs = R.recs; R.recs = recs.map((x) => (x?.k === "setup" ? { ...x, a: { ...x.a, n: null } } : x)); try { g._rvDrawReview(); await new Promise((q) => setTimeout(q, 300)); return new Function(`return (${window.__sbLook})()`)(); } finally { R.recs = recs; g._rvDrawReview(); } });
      must(r, "no set-up records"); ok(r.none && r.picks === 0, `${tag} no set-up records: says so, no pick marks`, r);
      // 5. the picks fail (caught inside the card) and 6. the whole card fails (the plain board instead)
      expectErr = true;
      r = await G(async () => { const g = window.__colonistGame, R = g._rv, recs = R.recs; R.recs = new Proxy(recs, { get(t, k) { if (k === "forEach") throw new Error("w42 test: recs fail"); return Reflect.get(t, k); } }); try { g._rvDrawReview(); await new Promise((q) => setTimeout(q, 300)); return new Function(`return (${window.__sbLook})()`)(); } finally { R.recs = recs; } });
      must(r, "picks fail");
      r = await G(async () => { const g = window.__colonistGame, f0 = g._fitW; g._fitW = { get vw() { throw new Error("w42 test: card fails"); } }; try { g._rvDrawReview(); await new Promise((q) => setTimeout(q, 300)); return new Function(`return (${window.__sbLook})()`)(); } finally { g._fitW = f0; } });
      must(r, "card fails"); ok(r.plain, `${tag} card fails: the plain set-up board`, r);
      expectErr = false; await G(() => window.__colonistGame._rvDrawReview()); await sleep(300);
      ok(!errors.length, `${tag}: no console errors`, errors.slice(0, 3));
      if (injected.length && process.env.VERBOSE) console.log(`${tag}: the injected failure reached ${injected.length} other reader(s): ${injected[0]}`);
      await page.close();
    }
    await ctx.close();
  }
  console.log(`${fails ? "FAIL" : "PASS"} startboard-w42: ${total - fails}/${total}`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
