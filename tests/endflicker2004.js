// End screen while the review runs: no flicker.  node tests/endflicker2004.js PORT   (server: node tests/serve.mjs ROOT PORT; env SHOTS=dir, BASE=1 only prints the numbers)
//   a past game cut back to 10% of its review is opened as its end screen and the review is started; while it is still running we count what the progress ticks do:
//   node replacements inside the cards (.px-end, the player rows, the result text), layout shifts (CLS), the scrollbar width, and the pill alignment.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 9411, FIX = path.join(__dirname, "fixtures", "post199"), SHOTS = process.env.SHOTS, BASE = !!process.env.BASE, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); if (!c && !BASE) fails += 1; };
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[412, 923], [360, 780]]) {
    const tag = `${w}x${h}`;
    const j = JSON.parse(fs.readFileSync(path.join(FIX, "r1.json"), "utf8")), { meta, format, v, calib, ...rec } = j, me = meta.me ?? 0;
    const rv = rec.rv.reviews[me], cut = Math.floor(rv.results.length * 0.1); // 10%: ~40 decisions remain, so the review keeps running well past the window (it takes ~4 s; the end-of-review transition is not measured)
    rv.results = rv.results.slice(0, cut).map((x) => (x.skip ? x : { ...x, eng: "m100", leaf: "fit" })); rv.done = false; delete rv.engId; meta.prov = true; meta.acc = null; delete meta.lr;
    Object.keys(rec.rv.reviews).forEach((k) => { if (+k !== me) delete rec.rv.reviews[k]; });
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "en-US" });
    const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(() => { try { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", "en"); localStorage.setItem("colonist.palette", "night"); localStorage.setItem("colonist.intro", "done"); } catch (_) {} });
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(600);
    await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
    await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(600); await page.evaluate((id) => window.__colonistGame._histSheet(id), meta.id); await sleep(400);
    await page.locator("[data-sact=stats]").tap(); await page.waitForSelector("[data-rvtable]", { timeout: 20000 }); await sleep(1200);
    // instruments
    await page.evaluate(() => {
      const g = window.__colonistGame, ov = g._stOverlay, S = (window.__fl = { rep: 0, repCards: 0, ticks: 0, cls: 0, shifts: [], log: [] });
      const inCard = (n) => { for (let e = n; e; e = e.parentNode) if (e.nodeType === 1 && (e.matches?.(".px-end, .rsc, .rv-card") )) return true; return false; };
      new MutationObserver((ml) => { for (const m of ml) { const rm = [...m.removedNodes].filter((n) => n.nodeType === 1), ad = [...m.addedNodes].filter((n) => n.nodeType === 1); if (rm.length || ad.length) { S.rep += rm.length; if (!m.target.closest?.("svg") && !(m.target.ownerSVGElement) && (inCard(m.target) || rm.some((n) => n.matches?.(".px-end, .rsc")))) { S.repCards += rm.length; S.log.push(`${(m.target.className || m.target.tagName).toString().slice(0, 30)} -${rm.length}+${ad.length} ${rm.map((n) => n.className).join("|").slice(0, 40)}`); } } } }).observe(ov, { childList: true, subtree: true });
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { S.cls += e.value; S.shifts.push(+e.value.toFixed(4)); S.src = (e.sources || []).map((q) => (q.node?.className?.baseVal ?? q.node?.className ?? q.node?.nodeName) + " " + Math.round(q.previousRect.y) + "->" + Math.round(q.currentRect.y) + " h" + Math.round(q.currentRect.height) + " x" + Math.round(q.previousRect.x) + "->" + Math.round(q.currentRect.x)).slice(0, 3); } }).observe({ type: "layout-shift", buffered: false }); } catch (_) {}
      const t = g._rvTick.bind(g); g._rvTick = function () { S.ticks++; return t(); };
      const sh = g._rvScoreHtml.bind(g); let last = ""; g._rvScoreHtml = function () { const h = sh(); if (h !== last) { S.changes = (S.changes || 0) + 1; last = h; } return h; };
      const pt = g._rvPatchRows.bind(g); g._rvPatchRows = function () { S.patches = (S.patches || 0) + 1; return pt(); };
    });
    await page.evaluate(() => window.__colonistGame._rvFlowGo());
    await page.waitForFunction(() => document.querySelector(".px-row.me .px-chip .rv-ring"), null, { timeout: 15000 }).catch(() => {}); await sleep(300);
    await page.evaluate(() => { const S = window.__fl; S.rep = 0; S.repCards = 0; S.ticks = 0; S.patches = 0; S.changes = 0; S.cls = 0; S.shifts = []; S.log = []; });
    // Only the running phase is measured: every frame snapshots the counters and the pill while the running pill is still there, and the window ends at the
    // first frame without it (the review finished: running pill -> final value, "quick estimate" note dropped, once - that is not a tick).
    await page.evaluate(() => { window.__pillNow = () => { const chip = document.querySelector(".px-row.me .px-chip.wait"); if (!chip) return null; const cy = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
      const sm = chip.querySelector("small"), bb = chip.querySelector("b"), ring = bb.querySelector(".rv-ring"), tn = [...bb.childNodes].filter((n) => n.nodeType === 3).pop(); let tcy = null; if (tn) { const rg = document.createRange(); rg.selectNodeContents(tn); const r = rg.getBoundingClientRect(); tcy = r.top + r.height / 2; }
      return { label: +cy(sm).toFixed(1), num: tcy && +tcy.toFixed(1), ring: ring && +cy(ring).toFixed(1), b: +cy(bb).toFixed(1), txt: chip.textContent }; }; });
    const frames = []; const t0 = Date.now(); let k = 0, good = null, finished = false;
    while (Date.now() - t0 < 1500 || ((good?.changes ?? 0) < 8 && Date.now() - t0 < 45000)) { // at least 1.5 s, until the progress has changed the card 8 times (a slow machine takes longer)
      const g = await page.evaluate(() => { const S = window.__fl, p = window.__pillNow(); return p ? { ...S, log: S.log.slice(), shifts: S.shifts.slice(), pill: p } : null; });
      if (!g) { finished = true; break; } good = g;
      if (SHOTS && k % 25 === 0) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${tag}-${String(k).padStart(3, "0")}.png`) }); }
      frames.push(await page.evaluate(() => { const c = document.querySelector("[data-rvchip]"), p = document.querySelector(".px-me .px-chip.wait, .px-row.me .px-chip"); return { chip: c?.textContent || "", pill: [...document.querySelectorAll(".px-row.me .px-chip")].map((e) => e.textContent).join("|"), card: !!document.querySelector(".px-end") }; })); k++; await sleep(50);
    }
    const S = good || (await page.evaluate(() => window.__fl));
    const distinct = new Set(frames.map((f) => f.pill + "#" + f.chip)).size;
    console.log(tag, JSON.stringify({ ticks: S.ticks, changes: S.changes, ms: Date.now() - t0, patches: S.patches, rep: S.rep, repCards: S.repCards, cls: +S.cls.toFixed(4), shifts: S.shifts.slice(0, 6), src: S.src, distinctStates: distinct, sample: S.log.slice(0, 4) }));
    // layout facts
    const L = await page.evaluate(() => {
      const ov = document.querySelector(".game-over-overlay"), rows = [...document.querySelectorAll(".px-row.me .px-chip")], out = { sb: [] };
      const scs = [ov, ...ov.querySelectorAll("*")].filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1);
      out.sb = scs.map((e) => ({ c: String(e.className).slice(0, 24), w: e.offsetWidth - e.clientWidth - (e.offsetWidth - e.clientWidth <= 4 ? e.offsetWidth - e.clientWidth : 0), css: getComputedStyle(e).scrollbarWidth, ps: getComputedStyle(e, "::-webkit-scrollbar").display, bottom: Math.round(e.getBoundingClientRect().bottom) }));
      const foot = document.querySelector(".gs-foot")?.getBoundingClientRect(); out.footTop = foot && Math.round(foot.top);
      return out;
    });
    L.pill = good?.pill || null; console.log(tag, JSON.stringify(L), finished ? "(review finished inside the window)" : "");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${tag}-final.png`) });
    if (!BASE) {
      ok(!!good && good.ticks >= 8, `[${tag}] the review was still running (running Accuracy pill present) for the whole measured window`, [good?.ticks, finished]);
      ok(S.changes >= 8, `[${tag}] the progress changed the card 8+ times during the window`, S.changes);
      ok(S.repCards === 0, `[${tag}] 0 node replacements in the cards while the review progresses`, [S.repCards, S.log.slice(0, 3)]);
      ok(S.cls < 0.00005, `[${tag}] CLS 0`, S.shifts);
      ok(distinct >= 2, `[${tag}] the progress still moves (pill and chip text change)`, distinct);
      ok(L.sb.length > 0 && L.sb.every((s) => s.w === 0 && s.css === "none" && s.ps === "none"), `[${tag}] no visible scrollbar on the end screen scrollers (width 0, scrollbar-width none, ::-webkit-scrollbar hidden)`, L.sb);
      const sc = L.sb.find((s) => /gs-scroll/.test(s.c)); ok(!sc || L.footTop == null || sc.bottom <= L.footTop + 1, `[${tag}] the end screen scroller ends above the Replay / Rematch bar`, [L.sb.map((s) => s.bottom), L.footTop]);
      if (L.pill) { const p = L.pill, ys = [p.label, p.num, p.ring].filter((y) => y != null); ok(Math.max(...ys) - Math.min(...ys) <= 2, `[${tag}] Accuracy pill: label, spinner and number on one line (centres within 2 px)`, p); } else ok(false, `[${tag}] the running Accuracy pill was found`);
    }
    ok(errs.length === 0, `[${tag}] no page errors`, errs.slice(0, 2));
    await ctx.close();
  }
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
