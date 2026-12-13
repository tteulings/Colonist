// w48 THE CHART <-> BOARD LINK of the Start tab (src/board-link.js, used by src/post-board.js bindStartBoard).
//   node tests/boardlink-w48.js PORT        (server: node tests/serve.mjs ROOT PORT)     VERBOSE=1
// Checks (fixture r1, EN 360x780 and NL 412x923; the opening race is stood in for by the first pick's own check, so the Start view exists):
//   1. SCRUB: a finger slid along the columns lights each column in turn, live: the ghost on the board sits on that column's spot with its label and win chance; with the
//      board out of view a small copy floats beside the chart (and goes when the finger lifts); the last column is selected
//   2. BOARD TAP: a tap on a free spot of the board (no token there) selects its column in the view on show (Show all when it was left out) and brings it into view
//   3. CHIP TAP: a chip of the turn order shows its pick's view; on the board the spot chosen there ("pick n") and the best other spot (dashed, "best ..."), each with its
//      win chance; the Start chip shows the opening
//   4. the ghosts move with a 150 ms transition, none under prefers-reduced-motion; their text is at least 11.5 px on screen; taps of the strip are 40 px; no sideways scroll
const path = require("path"), fs = require("fs");
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
const port = +process.argv[2] || 8795, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) fails += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const FILE = path.join(__dirname, "fixtures/post199/r1.json");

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
    const me = await page.evaluate(() => {
      const g = window.__colonistGame, R = g._rv, i0 = R.recs.findIndex((r) => r?.k === "setup"), first = R.recs[i0].pid;
      const me = g.players.findIndex((p, q) => q !== first && R.revs[q]?.results?.some((x) => x.k === "setup"));
      const x = R.revs[first]?.results?.find((y) => y.i === i0);
      if (x?.cands) R.revs[me].open = { i: i0, pid: first, eng: "full", node: x.focus?.node ?? null, spots: x.cands.map((c, k) => [c.focus?.node ?? (k === 0 ? x.focus?.node : null), c.win]).filter(([n, w]) => n != null && Number.isFinite(w)) };
      g._sbSel = {}; g._scAll = {}; g._scPick = {}; g._rvOpenReview(me, { tab: "start" }); return me;
    }); await sleep(700);
    await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "start"; g._rvDrawReview(); }); await sleep(1000);
    const S0 = await page.evaluate(() => { const sc = document.querySelector("[data-sc]"); return { views: [...sc.querySelectorAll("[data-scg]")].map((x) => x.dataset.sckind + ":" + x.dataset.scg), start: !!sc.querySelector(".sc-st"), taps: [...sc.querySelectorAll(".sc-oc, .sc-st, [data-scall]")].filter((x) => x.offsetWidth).map((x) => Math.round(Math.min(x.getBoundingClientRect().height, x.classList.contains("sc-all") ? 99 : x.getBoundingClientRect().width))), sw: document.documentElement.scrollWidth, iw: innerWidth, pos: !!document.querySelector("[data-sbcard] [data-blpos]") }; });
    ok(S0.views.includes("start:s") && S0.views.some((x) => x.startsWith("own:")) && S0.views.some((x) => x.startsWith("bot:")) && S0.start, `${tag}: views Start, own picks and the others' picks; a Start chip`, S0.views);
    ok(S0.taps.every((h) => h >= 40), `${tag}: every tap of the strip (and Show all) is 40 px`, S0.taps);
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

    // 2. BOARD TAP on a free spot without a token: a column left out of the default view (Show all opens) or else any column without a token
    const fewer = await page.evaluate(() => { const g = window.__colonistGame; g._sbSel = {}; const tok = new Set([...document.querySelectorAll("[data-sbcard] svg g[data-sbk][data-node]")].map((t) => t.dataset.node));
      const v = [...document.querySelectorAll("[data-sc] [data-scg]")].find((q) => [...q.querySelectorAll(".sc-c")].some((c) => c.dataset.scnode !== "" && !tok.has(c.dataset.scnode))); // (a view with a spot that has no token: Start or another seat's pick)
      const ch = v && document.querySelector(`[data-sc] [data-scp="${v.dataset.scg}"]`); ch?.click(); return v?.dataset.scg; }); await sleep(400);
    await page.evaluate(() => { const g = window.__colonistGame; g._sbSel = {}; const sc = document.querySelector("[data-sc]"); if (sc.classList.contains("all")) sc.querySelector("[data-scg]:not([hidden]) [data-scall]")?.click(); }); await sleep(200);
    const tgt = await page.evaluate(() => {
      const card = document.querySelector("[data-sbcard]"), q = card.querySelector("[data-scg]:not([hidden])"), tok = new Set([...card.querySelectorAll("svg g[data-sbk][data-node]")].map((t) => t.dataset.node));
      const cs = [...q.querySelectorAll(".sc-c")].filter((c) => c.dataset.scnode !== "" && !tok.has(c.dataset.scnode)); const c = cs.find((x) => x.classList.contains("sc-hid")) || cs[cs.length - 1];
      return c ? { node: c.dataset.scnode, key: c.dataset.sbk, hid: c.classList.contains("sc-hid") } : null; });
    if (!tgt) ok(false, `${tag}: a column without a token for the board tap`, await page.evaluate(() => [...document.querySelectorAll("[data-sc] [data-scg]:not([hidden]) .sc-c")].map((c) => c.dataset.scnode + (c.classList.contains("sc-hid") ? "h" : "")).join(",")));
    else {
      await page.evaluate(() => document.querySelector("[data-sbcard] svg.px-mapsvg").scrollIntoView({ block: "center" })); await sleep(400);
      const pt = await page.evaluate((node) => { const sv = document.querySelector("[data-sbcard] svg.px-mapsvg"), m = new Map((sv.querySelector("[data-blpos]").getAttribute("data-blpos")).split(";").map((t) => { const [id, xy] = t.split(":"); return [id, xy.split(",").map(Number)]; })), [x, y] = m.get(node), p = sv.createSVGPoint(); p.x = x; p.y = y; const s = p.matrixTransform(sv.getScreenCTM()); return { x: s.x, y: s.y }; }, tgt.node);
      await page.touchscreen.tap(pt.x, pt.y); await sleep(1300);
      const r = await page.evaluate((key) => { const c = document.querySelector(`[data-sc] [data-scg]:not([hidden]) .sc-c[data-sbk="${key}"]`), rr = c?.getBoundingClientRect(), vr = document.querySelector(".rv-scroll").getBoundingClientRect(); return { top: rr && Math.round(rr.top), bot: rr && Math.round(rr.bottom), vt: Math.round(vr.top), vb: Math.round(vr.bottom), on: !!c?.classList.contains("on"), shown: !!c && c.offsetWidth > 0, inView: !!rr && rr.top >= vr.top - 1 && rr.bottom <= vr.bottom + 1, all: document.querySelector("[data-sc]").classList.contains("all"), sel: window.__colonistGame._sbSel?.key }; }, tgt.key);
      const gh = await page.evaluate(ghosts);
      ok(r.on && r.shown && r.inView && r.sel === tgt.key && (!tgt.hid || r.all), `${tgt.hid ? "(left out) " : ""}${tag}: view ${fewer}: a board tap selects that spot's column and brings it into view`, { ...r, tgt });
      ok(gh.some((x) => !x.alt && x.id === tgt.node), `${tag}: the tapped spot is lit on the board`, gh);
      await page.evaluate(() => { const sc = document.querySelector("[data-sc]"); if (sc.classList.contains("all")) sc.querySelector("[data-scg]:not([hidden]) [data-scall]")?.click(); }); await sleep(200);
    }

    // 3. CHIP TAP: another seat's chip, an own chip, the Start chip
    const chips = await page.evaluate(() => [...document.querySelectorAll("[data-sc] .sc-oc")].map((c) => ({ g: c.dataset.scord, me: c.classList.contains("me"), node: c.dataset.scnode, scp: c.dataset.scp || null })));
    for (const c of [chips.find((x) => !x.me && /^d/.test(x.scp || "")), chips.find((x) => x.me && x.scp)].filter(Boolean)) {
      await page.evaluate((gno) => { window.__colonistGame._sbSel = {}; document.querySelector(`[data-sc] .sc-oc[data-scord="${gno}"]`).click(); }, c.g); await sleep(400);
      const r = await page.evaluate(({ node }) => { const q = document.querySelector("[data-sc] [data-scg]:not([hidden])"), cs = [...q.querySelectorAll(".sc-c")], best = cs.find((x) => x.dataset.scnode !== node); return { view: q.dataset.scg, best: best?.dataset.scnode, bestLab: best?.querySelector(".sc-l").textContent, val: q.querySelector(`.sc-c[data-scnode="${node}"] .sc-v`)?.textContent, sel: document.querySelector(`.sc-oc[aria-selected="true"]`)?.dataset.scp }; }, c);
      const gh = await page.evaluate(ghosts), main = gh.find((x) => !x.alt), alt = gh.find((x) => x.alt);
      ok(r.view === c.scp && r.sel === c.scp, `${tag}: chip ${c.g} (${c.me ? "own" : "other seat"}) shows its pick's view`, r);
      ok(main && main.id === c.node && main.text.includes(c.g) && main.text.includes(r.val), `${tag}: chip ${c.g}: the spot chosen there on the board, with its win chance`, { main, r });
      ok(alt && alt.id === r.best && alt.text.includes(r.bestLab), `${tag}: chip ${c.g}: the best other spot on the board (dashed)`, { alt, r });
      ok(gh.every((x) => x.fs >= 11.5), `${tag}: ghost labels at least 11.5 px on screen`, gh.map((x) => x.fs));
    }
    await page.evaluate(() => { window.__colonistGame._sbSel = {}; document.querySelector("[data-sc] .sc-st").click(); }); await sleep(400);
    const st = await page.evaluate(() => ({ view: document.querySelector("[data-sc] [data-scg]:not([hidden])")?.dataset.scg, node: String(window.__colonistGame._rv.revs[+document.querySelector("[data-sbcard]").dataset.sbcard].open?.node) }));
    const gs = await page.evaluate(ghosts);
    ok(st.view === "s" && gs.some((x) => !x.alt && x.id === st.node && /Start/.test(x.text)), `${tag}: the Start chip shows the opening and the first spot chosen`, { st, gs });

    // 4. motion
    const tr = await page.evaluate(() => getComputedStyle(document.querySelector(".bl-g")).transitionDuration);
    ok(motion === "reduce" ? /^0s/.test(tr) : /0\.15s/.test(tr), `${tag}: ghost transition ${motion === "reduce" ? "none (reduced motion)" : "150 ms"}`, tr);
    ok(!errs.length, `${tag}: no page errors`, errs);
    await ctx.close();
  }
  await b.close();
  console.log(`boardlink-w48: ${checks - fails}/${checks}${fails ? ` — ${fails} FAILED` : " OK"}`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
