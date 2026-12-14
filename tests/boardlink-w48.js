// w48 THE CHART <-> BOARD LINK of the Start tab (src/board-link.js, used by src/post-board.js bindStartBoard).
//   node tests/boardlink-w48.js PORT        (server: node tests/serve.mjs ROOT PORT)     VERBOSE=1
// Checks (fixture r1, EN 360x780 and NL 412x923; w49 the opening race from tests/fixtures/open-w49.json):
//   1. SCRUB: a finger slid along the columns lights each column in turn, live: the ghost on the board sits on that column's spot with its label and win chance; with the
//      board out of view a small copy floats beside the chart (and goes when the finger lifts); the last column is selected
//   2. BOARD TAP (w49): a spot outside the top 15 lights with "outside top 15"; a tap on a letter lights its column
//   3. SUMMARY TAP (w49): a chip with a code lights its column and its spot; an "outside top 15" chip its spot, so named
//   4. the ghosts move with a 150 ms transition, none under prefers-reduced-motion; their text is at least 11.5 px on screen; taps of the summary are 40 px; no sideways scroll
const path = require("path"), fs = require("fs");
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
const port = +process.argv[2] || 8795, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) fails += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const FILE = path.join(__dirname, "fixtures/post199/r1.json"), OPEN = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/open-w49.json"), "utf8")).r1;

const ghosts = () => [...document.querySelectorAll("[data-sbcard] svg.px-mapsvg .bl-g.on")].map((g) => ({ alt: g.classList.contains("alt"), id: g.getAttribute("data-blid"), text: g.querySelector(".bl-t").textContent, fs: g.querySelector(".bl-t").getBoundingClientRect().height }));
const view = () => { const v = document.querySelector("[data-sc] [data-scg]:not([hidden])"); return v ? { id: v.dataset.scg, kind: v.dataset.sckind } : null; };

(async () => {
  const b = await chromium.launch(); const j = JSON.parse(fs.readFileSync(FILE, "utf8")), { meta, format, v, calib, ...rec } = j;
  for (const [lang, W, H, motion] of [["en", 360, 780, "no-preference"], ["nl", 412, 923, "reduce"]]) {
    const tag = `${lang} ${W}x${H}`;
    const ctx = await b.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: motion });
    const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); }, lang);
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
    await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
    await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 90000 });
    for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!window.__colonistGame._ldReady?.())) break; await sleep(300); }
    // the reviewed person: a seat that does not pick first (so the Start view is the opening); the opening stood in for by the first pick's own check
    const me = await page.evaluate((OPEN) => {
      const g = window.__colonistGame, R = g._rv, i0 = R.recs.findIndex((r) => r?.k === "setup"), first = R.recs[i0].pid;
      const me = g.players.findIndex((p, q) => q !== first && R.revs[q]?.results?.some((x) => x.k === "setup"));
      R.revs[me].open = OPEN; // (w49 the opening race of this game, every spot of the empty board: tests/fixtures/open-w49.json)
      g._sbSel = {}; g._rvOpenReview(me, { tab: "start" }); return me;
    }, OPEN); await sleep(700);
    await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "start"; g._rvDrawReview(); }); await sleep(1000);
    const S0 = await page.evaluate(() => { const sc = document.querySelector("[data-sc]"); return { views: [...sc.querySelectorAll("[data-scg]")].map((x) => x.dataset.scg), cols: sc.querySelectorAll(".sc-c").length, sum: !!sc.querySelector("[data-scsum]"), taps: [...sc.querySelectorAll(".sc-sp")].filter((x) => x.offsetWidth).map((x) => Math.round(x.getBoundingClientRect().height)), sw: document.documentElement.scrollWidth, iw: innerWidth, pos: !!document.querySelector("[data-sbcard] svg [data-blpos]") }; });
    ok(S0.views.join() === "s" && S0.cols === 15 && S0.sum, `${tag}: w49 one view (the empty board's top 15) with its summary`, S0);
    ok(S0.taps.every((h) => h >= 44), `${tag}: every tap of the summary is 44 px`, S0.taps);
    ok(S0.sw <= S0.iw && S0.pos, `${tag}: no sideways scroll; the board carries every spot's position`, S0);

    // 1. SCRUB, with the board scrolled out of view (the chart's columns at the bottom of the screen)
    await page.evaluate(() => { const l = document.querySelector("[data-sc] [data-scg]:not([hidden]) [data-sclist]"), s = document.querySelector(".rv-scroll"), r = l.getBoundingClientRect(); s.scrollTop += r.bottom - (innerHeight - 30); }); await sleep(500);
    const box = await page.evaluate(() => { const l = document.querySelector("[data-sc] [data-scg]:not([hidden]) [data-sclist]"), r = l.getBoundingClientRect(), sv = document.querySelector("[data-sbcard] svg.px-mapsvg").getBoundingClientRect(); const vr = document.querySelector(".rv-scroll").getBoundingClientRect(); return { x0: r.left + 4, x1: r.right - 4, y: r.top + r.height * 0.6, svt: Math.round(sv.top), svb: Math.round(sv.bottom), vt: Math.round(vr.top), boardOut: sv.top < vr.top || sv.bottom > vr.bottom }; });
    if (process.env.DEBUG) await page.evaluate(() => { document.querySelector("[data-sc]").__t = 1; window.__draws = 0; const g = window.__colonistGame, o = g._rvDrawReview.bind(g); g._rvDrawReview = (...a) => { window.__draws += 1; return o(...a); }; });
    await page.mouse.move(box.x0, box.y); await page.mouse.down();
    const seen = []; let mini = false, liveOk = true;
    for (let k = 1; k <= 12; k++) {
      await page.mouse.move(box.x0 + ((box.x1 - box.x0) * k) / 12, box.y, { steps: 2 }); await sleep(60);
      const s = await page.evaluate(({ x, y }) => { const c = document.querySelector(".sc-c.scrub"), g = [...document.querySelectorAll("[data-sbcard] svg.px-mapsvg .bl-g.on:not(.alt)")][0], r = c?.getBoundingClientRect(); return { node: c?.dataset.scnode, under: r ? x >= r.left - 2 && x <= r.right + 2 : false, ghost: g?.getAttribute("data-blid"), text: g?.querySelector(".bl-t").textContent || "", lab: c?.querySelector(".sc-l")?.textContent, val: c?.querySelector(".sc-v")?.textContent, tip: c?.closest("[data-scg]").querySelector("[data-sctip]").textContent || "", mini: !!document.querySelector(".bl-mini .bl-g.on"), same: document.querySelector("[data-sc]").__t, draws: window.__draws }; }, { x: box.x0 + ((box.x1 - box.x0) * k) / 12, y: box.y });
      if (process.env.DEBUG) console.log(JSON.stringify(s)); if (s.mini) mini = true;
      if (!(s.node && s.under && s.ghost === s.node && s.text.includes(s.lab) && s.text.includes(s.val) && s.tip.includes(s.val))) liveOk = false;
      if (s.node && seen[seen.length - 1] !== s.node) seen.push(s.node);
    }
    await page.mouse.up(); await sleep(300);
    const after = await page.evaluate(() => ({ sel: window.__colonistGame._sbSel?.key, on: document.querySelector(".sc-c.on")?.dataset.sbk, scrub: !!document.querySelector(".sc-c.scrub"), mini: !!document.querySelector(".bl-mini") }));
    ok(liveOk && seen.length >= 6, `${tag}: scrub lights the column under the finger and its spot on the board, live (label + win chance)`, { seen: seen.length, liveOk });
    ok(box.boardOut ? mini : !mini, box.boardOut ? `${tag}: the board (partly) out of view while scrubbing: a floating copy shows the spot` : `${tag}: board and chart both in view: no floating copy`, { ...box, mini });
    ok(after.sel && after.sel === after.on && !after.scrub && !after.mini, `${tag}: lifting the finger selects the last column; the floating copy goes`, after);

    // 2. BOARD TAP (w49): a spot with no letter, outside the top 15: "outside top 15" on the board; a spot of the top 15 is its letter (a tap on it lights its column)
    await page.evaluate(() => { window.__colonistGame._sbSel = {}; document.querySelector("[data-sbcard] svg.px-mapsvg").scrollIntoView({ block: "center" }); }); await sleep(400);
    const tgt = await page.evaluate(() => { const card = document.querySelector("[data-sbcard]"), sv = card.querySelector("svg.px-mapsvg"), top = new Set([...card.querySelectorAll(".sc-c")].map((c) => c.dataset.scnode));
      const m = (sv.querySelector("[data-blpos]").getAttribute("data-blpos")).split(";").map((t) => { const [id, xy] = t.split(":"); return [id, xy.split(",").map(Number)]; });
      const lets = [...card.querySelectorAll("svg g.sbk.code")].map((t) => t.getBoundingClientRect()), nts = [...sv.querySelectorAll("circle.px-nt")].map((c) => c.getBoundingClientRect());
      const scr = ([x, y]) => { const p = sv.createSVGPoint(); p.x = x; p.y = y; const s = p.matrixTransform(sv.getScreenCTM()); return { x: s.x, y: s.y }; };
      const free = (q) => [...lets, ...nts].every((r) => q.x < r.left - 6 || q.x > r.right + 6 || q.y < r.top - 6 || q.y > r.bottom + 6);
      const all = m.map(([id, xy]) => [id, scr(xy)]); // (a spot clear of the letters and the numbers, with no other spot within 24 px: the tap cannot pick a neighbour)
      for (const [id, q] of all) { if (top.has(id)) continue; if (free(q) && all.every(([j, o]) => j === id || Math.hypot(o.x - q.x, o.y - q.y) >= 24)) return { node: id, ...q }; } return null; });
    if (!tgt) ok(false, `${tag}: a spot outside the top 15, clear of letters, for the board tap`);
    else { await page.touchscreen.tap(tgt.x, tgt.y); await sleep(600); const gh = await page.evaluate(ghosts);
      const cp = await page.evaluate(() => document.querySelector("[data-sbcap]")?.textContent || "");
      ok(gh.some((x) => !x.alt && x.id === tgt.node && !x.text) && /outside top 15|buiten top 15/.test(cp), `${tag}: a board tap outside the top 15 lights that spot; "outside top 15" under the board (w49 R3: no pill over the letters)`, { tgt, gh, cp }); }
    const lt = await page.evaluate(() => { window.__colonistGame._sbSel = {}; const t = document.querySelectorAll("[data-sbcard] svg g.sbk.code")[3]; t.dispatchEvent(new MouseEvent("click", { bubbles: true })); const c = document.querySelector(`[data-sc] .sc-c[data-sbk="${t.dataset.sbk}"]`); return { on: !!c?.classList.contains("on"), code: t.dataset.code, col: c?.dataset.sccode }; });
    ok(lt.on && lt.code === lt.col, `${tag}: a tap on a letter lights its column`, lt);

    // 3. SUMMARY TAP (w49): a chip with a code lights its column and its spot; an "outside top 15" chip its spot with that label
    const sp = await page.evaluate(() => [...document.querySelectorAll("[data-sc] [data-scsum] .sc-sp")].map((c) => ({ to: c.dataset.scto || null, out: !!c.dataset.scout, node: c.dataset.scnode || document.querySelector(`[data-sc] .sc-c[data-sbk="${c.dataset.scto}"]`)?.dataset.scnode || null })));
    const inTop = sp.find((x) => x.to), outC = sp.find((x) => x.out);
    if (inTop) { await page.evaluate((k) => { window.__colonistGame._sbSel = {}; document.querySelector(`[data-sc] [data-scsum] .sc-sp[data-scto="${k}"]`).click(); }, inTop.to); await sleep(400);
      const gs = await page.evaluate(ghosts), on = await page.evaluate((k) => !!document.querySelector(`[data-sc] .sc-c.on[data-sbk="${k}"]`), inTop.to);
      ok(on && gs.some((x) => !x.alt && x.id === inTop.node), `${tag}: a chip of the summary lights its column and its place on the board`, { inTop, gs });
      ok(gs.every((x) => x.fs >= 11.5), `${tag}: ghost labels at least 11.5 px on screen`, gs.map((x) => x.fs)); }
    if (outC) { await page.evaluate((n) => { window.__colonistGame._sbSel = {}; document.querySelector(`[data-sc] [data-scsum] [data-scout][data-scnode="${n}"]`).click(); }, outC.node); await sleep(400);
      const gs = await page.evaluate(ghosts), cp = await page.evaluate(() => document.querySelector("[data-sbcap]")?.textContent || ""), hb = await page.evaluate(() => document.querySelector("[data-sbcard] svg g.sbo.on")?.dataset.sbout ?? null);
      ok((hb === outC.node || gs.some((x) => !x.alt && x.id === outC.node)) && /outside top 15|buiten top 15/.test(cp), `${tag}: an "outside top 15" chip: its place on the board (w49 R4 its house's own 15+ badge pulses), so named under the board`, { outC, gs, hb, cp }); }
    // w48 R1 5. the label pills keep off the board's numbers: no pill covers more than a sliver of a number token
    if (inTop) { await page.evaluate((k) => { window.__colonistGame._sbSel = {}; document.querySelector(`[data-sc] [data-scsum] .sc-sp[data-scto="${k}"]`).click(); }, inTop.to); await sleep(300); } // (a lit spot with its pill)
    const cover = await page.evaluate(() => { const sv = document.querySelector("[data-sbcard] svg.px-mapsvg"), nts = [...sv.querySelectorAll("circle.px-nt, g.hb > rect")].map((c) => c.getBoundingClientRect());
      return [...sv.querySelectorAll(".bl-g.on .bl-p")].filter((p) => p.style.display !== "none").map((p) => { const r = p.getBoundingClientRect(); let worst = 0; nts.forEach((n) => { const ix = Math.min(r.right, n.right) - Math.max(r.left, n.left), iy = Math.min(r.bottom, n.bottom) - Math.max(r.top, n.top); if (ix > 0 && iy > 0) worst = Math.max(worst, (ix * iy) / (n.width * n.height)); }); return Math.round(worst * 100); }); });
    ok(cover.length > 0 && cover.every((x) => x <= 15), `${tag}: the ghost labels do not cover the board's number tokens or port labels (at most 15 % of one)`, cover);
    // w48 R1 6. an open (i) stays open while the review redraws the tab (about once a second during a check)
    await page.evaluate(() => { document.querySelector("[data-sbcard] details[data-inf=sc] summary").click(); document.querySelector("[data-sbcard] details[data-inf=sb] summary").click(); }); await sleep(200);
    await page.evaluate(() => { const g = window.__colonistGame; g._rvDrawReview(); }); await sleep(400);
    const inf = await page.evaluate(() => ({ sc: !!document.querySelector("[data-sbcard] details[data-inf=sc]")?.open, sb: !!document.querySelector("[data-sbcard] details[data-inf=sb]")?.open, items: document.querySelectorAll("[data-sbcard] details[data-inf=sc] li").length }));
    ok(inf.sc && inf.sb && inf.items === 4, `${tag}: the chart's (i) and the board key's (i) stay open over a redraw; the chart's (i) in four points (w49 R4: who it was played out for moved in)`, inf);
    await page.evaluate(() => { document.querySelectorAll("[data-sbcard] details[data-inf]").forEach((d) => { d.open = false; }); }); await sleep(200);
    // w48 R1 7. a column tapped with the board out of view: its small copy floats ~2 s (the page stays put); the tip is a sentence
    await page.evaluate(() => { window.__colonistGame._sbSel = {}; const l = document.querySelector("[data-sc] [data-scg]:not([hidden]) [data-sclist]"), s = document.querySelector(".rv-scroll"), r = l.getBoundingClientRect(); s.scrollTop += r.bottom - (innerHeight - 30); }); await sleep(500);
    const ct = await page.evaluate(() => { const sv = document.querySelector("[data-sbcard] svg.px-mapsvg").getBoundingClientRect(), vr = document.querySelector(".rv-scroll").getBoundingClientRect(), c = [...document.querySelectorAll("[data-sc] [data-scg]:not([hidden]) .sc-c")].find((x) => x.offsetWidth > 0), r = c.getBoundingClientRect(); return { out: sv.top < vr.top || sv.bottom > vr.bottom, x: r.left + r.width / 2, y: r.top + r.height * 0.6, top: document.querySelector(".rv-scroll").scrollTop }; });
    await page.touchscreen.tap(ct.x, ct.y); await sleep(500);
    const c1 = await page.evaluate(() => ({ mini: !!document.querySelector(".bl-mini"), clear: (() => { const m = document.querySelector(".bl-mini")?.getBoundingClientRect(); if (!m) return true; return [...document.querySelectorAll("[data-sc] .sc-h")].every((e) => { const r = e.getBoundingClientRect(); return r.bottom <= m.top || r.top >= m.bottom || r.right <= m.left || r.left >= m.right || r.bottom < 0; }); })(), top: document.querySelector(".rv-scroll").scrollTop, tip: document.querySelector("[data-sc] [data-scg]:not([hidden]) [data-sctip]")?.textContent.replace(/\s+/g, " ").trim() }));
    await sleep(2300); const c2 = await page.evaluate(() => !!document.querySelector(".bl-mini"));
    ok(!ct.out || (c1.mini && !c2), `${tag}: a column tapped with the board out of view: the board's small copy floats ~2 s`, { ct, c1, c2 });
    ok(c1.clear, `${tag}: the floating board keeps off the chart's title (w48 R2)`, c1);
    ok(Math.abs(c1.top - ct.top) <= 2, `${tag}: a column tap leaves the page where it is`, { before: ct.top, after: c1.top });
    ok(/^(Spot|Plek) \S+ · \d+%/.test(c1.tip || ""), `${tag}: the tip is a sentence ("Spot 4 · 26% · rank 4")`, c1.tip);

    // 4. motion
    const tr = await page.evaluate(() => getComputedStyle(document.querySelector(".bl-g")).transitionDuration);
    ok(motion === "reduce" ? /^0s/.test(tr) : /0\.15s/.test(tr), `${tag}: ghost transition ${motion === "reduce" ? "none (reduced motion)" : "150 ms"}`, tr);
    ok(!errs.length, `${tag}: no page errors`, errs);
    await ctx.close();
  }
  await b.close();
  console.log(`boardlink-w48: ${checks - fails}/${checks}${fails ? ` — ${fails} FAILED` : " OK"}`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
