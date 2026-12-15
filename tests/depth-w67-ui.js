// w67 THE REVIEW DEPTH in the real app (src/review-depth.js): the Standard / Deep / Super deep control under the win chance line, the +-
// next to the win chance and next to a move's gap, a Deep run of the whole game (progress, Stop, Continue from what is stored), Super deep
// on one move (progress, Stop, again), who plays the futures (a new store, remembered), and Standard again (the numbers of before).
//   node tests/depth-w67-ui.js PORT        (server: node tests/serve.mjs . PORT)   env SHOTS=<dir> saves the screenshots
// Pass 1: 360x780, Dutch, light. Pass 2: 412x923, English, dark (the control, the +- and a Super deep result only).
// The game: tests/fixtures/ui191-game.json (its review is stored; the line's W is computed when it opens, ~1 min).
// To keep the run short Deep plays 72 futures here and Super deep 512 in pass 1 (src/review/depth.js DEPTHS, set from the page); pass 2 runs
// a real Super deep (1024 futures) for its screenshot.
const { chromium } = require("playwright"); const path = require("path"); const fs = require("fs");
const port = +process.argv[2] || 8831, FX = path.join(__dirname, "fixtures", "ui191-game.json"), SHOTS = process.env.SHOTS;
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const ex = JSON.parse(fs.readFileSync(FX, "utf8")), gid = ex.meta.id;
  const b = await chromium.launch(), errs = [];
  const open = async (lang, w, h, dark) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" }), page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(({ lang, dark }) => { if (sessionStorage.getItem("w67init")) return; sessionStorage.setItem("w67init", "1"); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", lang); localStorage.setItem("colonist_recap_lang", lang); localStorage.setItem("colonist.palette", dark ? "night" : "light"); localStorage.setItem("katan_ai_compose", "0"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); }, { lang, dark });
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await page.evaluate(async (ex) => { const g = window.__colonistGame; const { meta, format, v, ...rec } = ex; await g.hist.put({ ...meta, id: meta.id }, rec, { quiet: true }); }, ex);
    await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(800);
    await page.evaluate((i) => window.__colonistGame.histView(i, "review"), gid); await page.waitForSelector(".rv .rv-tabs", { timeout: 20000 });
    for (let k = 0; k < 120 && !(await page.evaluate(() => !!window.__colonistGame._ldReady?.())); k++) await sleep(1500); // the line's W (the luck run)
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(600);
    return { page, ctx };
  };
  const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); };
  const toCtl = (page) => page.evaluate(() => document.querySelector("[data-dpctl]")?.scrollIntoView({ block: "center" }));
  const st = (page, w = "line") => page.evaluate((w) => document.querySelector(`[data-dpst=${w}]`)?.textContent.replace(/\s+/g, " ").trim() || "", w);
  const job = (page) => page.evaluate(() => { const j = window.__colonistGame._dpJob; return j ? { kind: j.kind, done: j.done, n: j.n, got: j.got, need: j.need } : null; });
  const waitJob = async (page, s = 400) => { for (let k = 0; k < s && (await job(page)); k++) await sleep(1000); };
  // a decision of the reviewed seat that the depth judges (a better move than the played one), with the largest search gap
  const target = (page) => page.evaluate(() => { const g = window.__colonistGame, R = g._rv, res = R.revs[g._rvPid].results; return g._dpTargets().map((i) => res.find((x) => x.i === i)).sort((a, b) => b.loss - a.loss)[0]?.i ?? null; });
  const stepOpen = async (page, i) => { await page.evaluate((i) => { const g = window.__colonistGame; g._rvQ = "all"; g._rvEnterStep(i); }, i); await page.waitForSelector(".rv.step .rs-card", { timeout: 10000 }); await sleep(600); };

  // ── pass 1: NL, light, 360x780 ──
  {
    const { page, ctx } = await open("nl", 360, 780, false);
    ok(await page.evaluate(() => !!window.__colonistGame._ldReady?.()), "nl 360: the line's W is complete");
    await page.evaluate(async () => { const D = await import("/src/review/depth.js"); D.DEPTHS.deep.F = 72; D.DEPTHS.super.F = 512; D.DP.chunk = 8; });
    // the control: three options, Standard chosen, the win chance's +- from W's own se
    const c0 = await page.evaluate(() => { const c = document.querySelector("[data-dpctl]"); return c && { opts: [...c.querySelectorAll("[data-dpd]")].map((b) => [b.dataset.dpd, b.textContent.trim(), b.getAttribute("aria-checked")]), st: c.querySelector("[data-dpst]")?.textContent.replace(/\s+/g, " ").trim(), inLine: !!c.closest(".px-time") }; });
    ok(c0 && c0.opts.length === 3 && c0.opts[0][2] === "true" && c0.inLine, "nl 360: the control sits in the win chance card, Standard chosen", c0?.opts);
    ok(c0 && c0.opts.map((o) => o[1]).join("|") === "Standaard|Diep|Super diep", "nl 360: Standaard / Diep / Super diep", c0?.opts.map((o) => o[1]).join("|"));
    const pm = await page.evaluate(() => { const g = window.__colonistGame, p = g._dpLinePm(); return p && { se: p.se, F: p.F }; });
    ok(pm && /^Winkans ± \d+ · \d+ toekomsten$/.test(c0.st) && c0.st.includes(`± ${Math.max(1, Math.round(pm.se * 100))}`), "nl 360: Standard shows the line's ± (W's own se, rounded) and its futures", c0?.st);
    await toCtl(page); await sleep(300); await shot(page, "w67-std-nl-360-light");
    // the step view: the gap's ± in the header, W after the move with its ±
    const i = await target(page); ok(i != null, "nl 360: a decision with a better move", i);
    await stepOpen(page, i);
    const s0 = await page.evaluate(() => ({ head: document.querySelector(".rs-h em")?.textContent.replace(/\s+/g, " ").trim(), gpm: document.querySelector(".rs-h .dp-gpm")?.textContent.trim(), wc: document.querySelector(".dp-step .dp-wc")?.textContent.replace(/\s+/g, " ").trim() }));
    const seI = await page.evaluate((i) => { const x = window.__colonistGame._rv.revs[window.__colonistGame._rvPid].results.find((y) => y.i === i); return x.best?.se ?? null; }, i);
    ok(seI == null || (s0.gpm && s0.gpm.includes(`± ${Math.max(1, Math.round(seI * 100))}`)), "nl 360: the move's gap shows its own ± (the search's se in Standard)", s0);
    ok(/^Winkans na deze zet \d+% ± \d+ ?Standaard · \d+ toekomsten$/.test(s0.wc || ""), "nl 360: the step view shows W after the move with its ±", s0.wc);
    await page.evaluate(() => document.querySelector(".dp-step")?.scrollIntoView({ block: "center" })); await sleep(300); await shot(page, "w67-step-std-nl-360-light");
    const before = await page.evaluate(() => { const g = window.__colonistGame; return { acc: g._rvSeat(g._rvPid).sum?.acc, cls: g._rvDecisions(g._rv.revs[g._rvPid].results.filter((x) => !x.skip || x.skip === "trivial")).map((d) => d.cls).join(",") }; });

    // Deep: the whole game, progress, Stop, Continue
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(500); await toCtl(page);
    const reqs = await page.evaluate(() => { const g = window.__colonistGame; g.__w67n = 0; return true; });
    await page.tap("[data-dpd=deep]"); await sleep(300);
    ok(await page.evaluate(() => document.querySelector("[data-dpd=deep]")?.getAttribute("aria-checked") === "true" && localStorage.getItem("colonist_review_depth") === "deep"), "nl 360: Diep chosen and remembered");
    let j = await job(page); ok(!!j && j.kind === "game", "nl 360: Diep starts the whole-game run", j);
    let prog = ""; for (let k = 0; k < 40; k++) { await sleep(700); prog = await st(page); const jj = await job(page); if (jj && jj.done > 0) break; }
    ok(/^Diep: \d+% · zetten \d+ van \d+ ?Stop$/.test(prog) && !!(await page.$("[data-dpst=line] .dp-bar")), "nl 360: the run shows its progress (a bar, the %, the moves) and Stop", prog);
    await shot(page, "w67-deep-run-nl-360-light");
    const jank = await page.evaluate(async () => { const d = []; let t = performance.now(); for (let k = 0; k < 60; k++) { await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); d.push(n - t); t = n; } d.sort((a, b) => a - b); return { med: Math.round(d[30]), p90: Math.round(d[54]) }; });
    ok(jank.med < 50 && jank.p90 < 150, "nl 360: the page keeps drawing during the run (the work is in the worker)", jank);
    await page.tap("[data-dpstop]"); await sleep(400);
    const stored1 = await page.evaluate(async () => { const g = window.__colonistGame, D = await import("/src/review/depth.js"), B = g._dpBucket(D.POL_DEFAULT); return B ? Object.keys(B.l).length + Object.keys(B.b).length : 0; });
    j = await job(page); prog = await st(page);
    ok(!j && /Diep: zetten \d+ van \d+ ?(Ga door|Start)$/.test(prog) && stored1 > 0, "nl 360: Stop ends the run, what is computed stays, Continue offered", { prog, stored1 });
    await shot(page, "w67-deep-stopped-nl-360-light");
    await page.tap("[data-dpgo]"); await sleep(300);
    const j2 = await job(page); ok(!!j2 && j2.done >= 1, "nl 360: Continue resumes from what is stored (not from 0)", j2);
    await waitJob(page, 600);
    await sleep(800); await toCtl(page); prog = await st(page);
    ok(/^Winkans ± \d+ · 72 toekomsten$/.test(prog), "nl 360: Diep done: the line at Diep's futures with its ±", prog);
    await shot(page, "w67-deep-done-nl-360-light");
    // the moves read their W gap; the >= 2x rule
    const dv = await page.evaluate(() => { const g = window.__colonistGame, rv = g._dpRv(g._rvPid); return { n: g._dpTargets().length, rows: (rv?.results || []).filter((x) => x.dp).map((x) => ({ i: x.i, mark: x.mark, vc: x.vc, gap: x.dp.gap, se: x.dp.se, F: x.dp.F, loss: x.loss })), acc: g._rvSeat(g._rvPid).sum?.acc }; });
    ok(dv.n > 0 && dv.rows.length === dv.n && dv.rows.every((r) => r.F === 72), "nl 360: Diep: the judged decisions read their W gap at Diep's futures", `${dv.rows.length} of ${dv.n}`);
    ok(dv.rows.every((r) => (r.mark === "miss") === (r.vc === "clear" && Math.max(0, r.gap) >= 0.06 - 1e-9 && r.gap >= 2 * r.se - 1e-9) || r.mark !== "miss"), "nl 360: a mistake / blunder only when the gap is >= 2x its ±", dv.rows.filter((r) => r.mark === "miss"));
    ok(dv.rows.every((r) => r.vc !== "clear" || r.gap >= 2 * r.se - 1e-9) && dv.rows.every((r) => r.vc === "clear" || r.mark !== "miss"), "nl 360: below 2x: lean / close words, never a mistake");
    // the step view in Diep: the header's ± is the W gap's
    await stepOpen(page, i);
    const s1 = await page.evaluate(() => ({ gpm: document.querySelector(".rs-h .dp-gpm")?.textContent.trim() || "", wc: document.querySelector(".dp-step .dp-wc")?.textContent.replace(/\s+/g, " ").trim() || "" }));
    const r1 = dv.rows.find((r) => r.i === i);
    ok(!!r1 && (r1.gap < 0.01 || s1.gpm.includes(`± ${Math.max(1, Math.round(r1.se * 100))}`)), "nl 360: Diep: the move's ± is the W gap's", { s1, r1 });
    ok(/Diep · 72 toekomsten$/.test(s1.wc), "nl 360: Diep: W after the move at Diep's futures", s1.wc);
    // resume from cache: a new run finds everything stored and asks the worker nothing
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvDrawReview(); }); await sleep(300);
    const again = await page.evaluate(async () => { const g = window.__colonistGame; const p = g._dpRunGame(); const j = g._dpJob; const r = j ? { n: j.n, done: j.done } : null; await p; return r; });
    ok(again && again.done === again.n, "nl 360: a second Diep run is answered from the stored review", again);
    const saved = await page.evaluate(async () => { const g = window.__colonistGame, D = await import("/src/review/depth.js"); g._rvSave(); await g.histUpdateView(); const e = await g.hist.get(g._histView.id), s = JSON.stringify(e || {}), m = s.match(/"dp":\{"([^"]+)":/); return { n: s.length, key: m ? m[1] : null, want: D.dpKey(D.POL_DEFAULT) }; });
    ok(saved.n > 0 && saved.key === saved.want, "nl 360: the deep values are saved with the review (R.luck.dp, keyed by the W id)", saved);

    // Super deep on one move: progress, Stop, again, the result
    await page.evaluate(() => { localStorage.setItem("colonist_review_depth", "super"); }); await stepOpen(page, i);
    ok(!!(await page.$(`[data-dpone="${i}"]`)), "nl 360: Super diep: a button on the current move");
    await page.evaluate(() => document.querySelector(".dp-step")?.scrollIntoView({ block: "center" }));
    await page.tap(`[data-dpone="${i}"]`); await sleep(1200);
    const sp = await st(page, "step"); ok(/^Super diep… \d+% ?Stop$/.test(sp) && !!(await page.$("[data-dpst=step] .dp-bar")), "nl 360: Super diep shows its progress and Stop", sp);
    await page.tap("[data-dpstop]"); await sleep(400); ok(!(await job(page)) && !!(await page.$(`[data-dpone="${i}"]`)), "nl 360: Stop cancels Super diep (the button is back)");
    await page.tap(`[data-dpone="${i}"]`); await sleep(300); await waitJob(page, 300); await sleep(600);
    const s2 = await page.evaluate(() => ({ wc: document.querySelector(".dp-step .dp-wc")?.textContent.replace(/\s+/g, " ").trim() || "", btn: !!document.querySelector("[data-dpone]") }));
    const sg = await page.evaluate((i) => { const g = window.__colonistGame, x = g._dpRv(g._rvPid)?.results.find((y) => y.i === i); return x?.dp || null; }, i);
    ok(/Super diep · 512 toekomsten$/.test(s2.wc) && !s2.btn && sg?.depth === "super" && sg.F === 512, "nl 360: Super diep done: the move reads its Super value (here 512 futures), cached", { s2, sg });
    await page.evaluate(() => document.querySelector(".rs-h")?.scrollIntoView({ block: "start" })); await sleep(300); await shot(page, "w67-super-nl-360-light");

    // who plays the futures: another store, remembered; the explainer
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvDrawReview(); }); await sleep(400); await toCtl(page);
    await page.tap("[data-dpmore]"); await sleep(300);
    const pol = await page.evaluate(() => ({ me: [...document.querySelectorAll("[data-dppol=me] option")].map((o) => o.textContent), opp: [...document.querySelectorAll("[data-dppol=opp] option")].map((o) => o.textContent), ex: document.querySelector(".dp-pol small")?.textContent || "" }));
    ok(pol.me.join("|") === "Expert|Bouwer|Handelaar|Haai" && pol.opp.join("|") === "als zichzelf|allemaal Expert" && /^De bots die elke toekomst/.test(pol.ex), "nl 360: Wie speelt de toekomsten: Expert / Bouwer / Handelaar / Haai, als zichzelf / allemaal Expert, one line why", pol);
    await shot(page, "w67-policy-nl-360-light");
    await page.selectOption("[data-dppol=me]", "builder"); await sleep(500);
    const p2 = await page.evaluate(async () => { const g = window.__colonistGame, D = await import("/src/review/depth.js"), j = g._dpJob; g._dpStop(); return { pref: localStorage.getItem("colonist_review_rollout"), key: D.dpKey(D.readPref().pol), gaps: g._dpGaps(g._rvPid).size, j: !!j }; });
    ok(p2.pref === '{"me":"builder","opp":"self"}' && /-rbuilder$/.test(p2.key) && p2.gaps === 0, "nl 360: another policy: remembered, its own id, nothing of the Expert store read", p2);
    await page.evaluate(() => { localStorage.removeItem("colonist_review_rollout"); localStorage.removeItem("colonist_review_depth"); const g = window.__colonistGame; g._dpRefresh(); }); await sleep(400);
    const after = await page.evaluate(() => { const g = window.__colonistGame; return { acc: g._rvSeat(g._rvPid).sum?.acc, cls: g._rvDecisions(g._rv.revs[g._rvPid].results.filter((x) => !x.skip || x.skip === "trivial")).map((d) => d.cls).join(","), view: g._dpRv(g._rvPid) }; });
    ok(after.acc === before.acc && after.cls === before.cls && after.view === null, "nl 360: Standard again: the search's grades and accuracy as before", { before, after: { acc: after.acc } });
    await ctx.close();
  }
  // ── pass 2: EN, dark, 412x923: the control with the ±, and a real Super deep (1024 futures) ──
  {
    const { page, ctx } = await open("en", 412, 923, true);
    await toCtl(page); await sleep(300);
    const c = await st(page); ok(/^Win chance ± \d+ · \d+ futures$/.test(c), "en 412: Standard: Win chance ± n · futures", c);
    await shot(page, "w67-std-en-412-dark");
    await page.evaluate(() => localStorage.setItem("colonist_review_depth", "super"));
    const i = await target(page); await stepOpen(page, i);
    const t0 = Date.now(); await page.tap(`[data-dpone="${i}"]`); await sleep(1500); await waitJob(page, 400); await sleep(600);
    const s = await page.evaluate(() => ({ wc: document.querySelector(".dp-step .dp-wc")?.textContent.replace(/\s+/g, " ").trim() || "", gpm: document.querySelector(".rs-h .dp-gpm")?.textContent.trim() || "" }));
    ok(/Super deep · 1024 futures$/.test(s.wc), "en 412: Super deep (1024 futures) on the current move", { ...s, s: Math.round((Date.now() - t0) / 1000) });
    await page.evaluate(() => document.querySelector(".rs-h")?.scrollIntoView({ block: "start" })); await sleep(300); await shot(page, "w67-super-en-412-dark");
    await ctx.close();
  }
  ok(errs.length === 0, "no page errors", errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
