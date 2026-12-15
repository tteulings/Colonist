// w67 THE REVIEW DEPTH in the real app (src/review-depth.js): the Standard / Deep / Super deep control under the win chance line, the +-
// next to the win chance and next to a move's gap, a Deep run of the whole game (progress, Stop, Continue from what is stored), Super deep
// on one move (progress, Stop, again), who plays the futures (a new store, remembered), and Standard again (the numbers of before).
//   node tests/depth-w67-ui.js PORT        (server: node tests/serve.mjs . PORT)   env SHOTS=<dir> saves the screenshots
// Pass 1: 360x780, Dutch, light. Pass 2: 412x923, English, dark (the control, the +- and a Super deep result only).
// The game: tests/fixtures/ui191-game.json (its review is stored; the line's W is computed when it opens, ~1 min).
// To keep the run short Deep plays 72 futures here in pass 1 (src/review/depth.js DEPTHS, set from the page; REAL_DEEP=1: the real 256);
// Super deep is real (1024 futures) in both passes.
// Round 2: one sign ("B kost 5%", "was 5% meer waard"), a gap inside 2x its margin is a close call (never Good next to a cost, never Mistake on
// noise), the margin in words with an (i), the segments with their time, one counter with time left, pins not judged yet dimmed, Ga door >= 44 px.
const { chromium } = require("playwright"); const path = require("path"); const fs = require("fs");
const REAL = process.env.REAL_DEEP === "1", DF = REAL ? 256 : 72; const ONLY = (process.env.ONLY || "1,2,3").split(","); // ONLY=1: pass 1 alone (e.g. REAL_DEEP=1 ONLY=1 for screenshots at the real depths)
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
  const st = (page, w = "line") => page.evaluate((w) => document.querySelector(`[data-dpst=${w}]`)?.textContent.replace(/[ \t\r\n]+/g, " ").trim() || "", w); // (a non-breaking space stays: the time bands are one piece)
  const job = (page) => page.evaluate(() => { const j = window.__colonistGame._dpJob; return j ? { kind: j.kind, done: j.done, n: j.n, got: j.got, need: j.need } : null; });
  const waitJob = async (page, s = 400) => { for (let k = 0; k < s && (await job(page)); k++) await sleep(1000); };
  // a decision of the reviewed seat that the depth judges (a better move than the played one), with the largest search gap
  const target = (page) => page.evaluate(() => { const g = window.__colonistGame, R = g._rv, res = R.revs[g._rvPid].results; return g._dpTargets().map((i) => res.find((x) => x.i === i)).sort((a, b) => b.loss - a.loss)[0]?.i ?? null; });
  const stepOpen = async (page, i) => { await page.evaluate((i) => { const g = window.__colonistGame; g._rvQ = "all"; g._rvEnterStep(i); }, i); await page.waitForSelector(".rv.step .rs-card", { timeout: 10000 }); await sleep(600); };

  // ── pass 1: NL, light, 360x780 ──
  if (ONLY.includes("1")) {
    const { page, ctx } = await open("nl", 360, 780, false);
    ok(await page.evaluate(() => !!window.__colonistGame._ldReady?.()), "nl 360: the line's W is complete");
    await page.evaluate(async ({ REAL, DF }) => { const D = await import("/src/review/depth.js"); if (!REAL) { D.DEPTHS.deep.F = DF; D.DP.chunk = 8; } }, { REAL, DF });
    // the control: three options, Standard chosen, the win chance's +- from W's own se
    const c0 = await page.evaluate(() => { const c = document.querySelector("[data-dpctl]"); return c && { opts: [...c.querySelectorAll("[data-dpd]")].map((b) => [b.dataset.dpd, b.textContent.trim(), b.getAttribute("aria-checked")]), st: c.querySelector("[data-dpst]")?.textContent.replace(/\s+/g, " ").trim(), inLine: !!c.closest(".px-time") }; });
    ok(c0 && c0.opts.length === 3 && c0.opts[0][2] === "true" && c0.inLine, "nl 360: the control sits in the win chance card, Standard chosen", c0?.opts);
    ok(c0 && /^Standaard ?direct$/.test(c0.opts[0][1]) && /^Diep ?alle zetten, (< 1 min|~\d+ min|~1 uur|> 1 uur) \(schatting\)$/.test(c0.opts[1][1]) && /^Super diep ?per zet, (< 1 min|~\d+ min|~1 uur|> 1 uur) \(schatting\)$/.test(c0.opts[2][1]), "nl 360: Standaard (direct) / Diep / Super diep; before any measurement: a rough phone estimate marked (schatting) (w72)", c0?.opts.map((o) => o[1]).join("|"));
    const pm = await page.evaluate(() => { const g = window.__colonistGame, p = g._dpLinePm(); return p && { se: p.se, F: p.F }; });
    ok(pm && /^Marge ±\d+% · gem\. \d+ toekomsten per zet[ \u00a0]?i$/.test(c0.st) && c0.st.includes(`±${Math.max(1, Math.round(pm.se * 100))}%`), "nl 360: Standard: Marge ±n% · gem. n toekomsten per zet (W's own se, rounded) with an (i)", c0?.st);
    await page.tap("[data-dpinfo]"); await sleep(300);
    const inf = await page.evaluate(() => ({ t: document.querySelector(".dp-info")?.textContent.replace(/\s+/g, " ").trim() || "", su: document.querySelectorAll(".rv-card.px-time > .px-sun").length }));
    ok(/^De echte waarde ligt meestal binnen deze marge; meer toekomsten = kleinere marge\./.test(inf.t) && /Vóór jouw eerste keuze/.test(inf.t) && !/Before your|Set-up /.test(inf.t) && inf.su === 0, "nl 360: (i) explains the margin; the chart's two notes live in it (not under the chart)", inf);
    await page.tap("[data-dpinfo]"); await sleep(300);
    await toCtl(page); await sleep(300); await shot(page, "w67-std-nl-360-light");
    // the step view: the gap's ± in the header, W after the move with its ±
    const i = await target(page); ok(i != null, "nl 360: a decision with a better move", i);
    await stepOpen(page, i);
    const s0 = await page.evaluate(() => ({ head: document.querySelector(".rs-h em")?.textContent.replace(/\s+/g, " ").trim(), gpm: document.querySelector(".rs-h .dp-gpm")?.textContent.trim(), wc: document.querySelector(".dp-step .dp-wc")?.textContent.replace(/\s+/g, " ").trim() }));
    const seI = await page.evaluate((i) => { const x = window.__colonistGame._rv.revs[window.__colonistGame._rvPid].results.find((y) => y.i === i); return x.best?.se ?? null; }, i);
    ok(seI == null || (s0.gpm && s0.gpm === `(±${Math.max(1, Math.round(seI * 100))}%)`), "nl 360: the move's gap shows its own ± as (±n%) (the search's se in Standard)", s0);
    ok(/^Winkans na deze zet \d+% \(±\d+%\) ?Standaard · \d+ toekomsten$/.test(s0.wc || ""), "nl 360: the step view shows W after the move with its ±", s0.wc);
    ok(/^(B kost \d+%( \(±\d+%\))?|±0)$/.test(s0.head || ""), "nl 360: the header says the cost with one sign: B kost n% (±m%)", s0.head);
    const sz = await page.evaluate(() => { const e = document.querySelector(".rs-h .dp-gpm"); return e ? parseFloat(getComputedStyle(e).fontSize) : 99; }); ok(sz >= 12, "nl 360: the move's ± at >= 12 px", sz);
    await page.evaluate(() => document.querySelector(".dp-step")?.scrollIntoView({ block: "center" })); await sleep(300); await shot(page, "w67-step-std-nl-360-light");
    const ccI = await page.evaluate(async () => { const g = window.__colonistGame; for (const d of g._dpTargets()) { g._rvQ = "all"; g._rvEnterStep(d); await new Promise((r) => setTimeout(r, 150)); if (document.querySelector(".rs-h .dp-cc")) return d; } return null; });
    if (ccI != null) { await page.evaluate(() => document.querySelector(".rs-h")?.scrollIntoView({ block: "start" })); await sleep(300); await shot(page, "w67-closecall-nl-360-light");
      const cc = await page.evaluate(() => { const em = document.querySelector(".rs-h em"); return { w: document.querySelector(".rs-h .dp-cc")?.textContent.trim(), em: em?.className, cost: em?.textContent.replace(/\s+/g, " ").trim(), emH: Math.round(em?.getBoundingClientRect().height || 0), icon: !!document.querySelector(".rs-h .dp-cci") && !document.querySelector(".rs-h .qi.q-good"), line: document.querySelector(".rs-s")?.textContent.trim(), B: document.querySelector(".rs-ab .b i")?.textContent.trim(), box: document.querySelector(".dp-wc b")?.textContent.trim(), col: getComputedStyle(em).color === getComputedStyle(document.querySelector(".rs-s")).color, mark: [...document.querySelectorAll(".rs-board *, .px-bd *, svg text, .pm-tag, [class*=tag]")].map((e) => e.childElementCount ? "" : e.textContent.trim()).filter((t) => /^(Beter|Andere optie)$/.test(t)) }; }); ok(cc.w === "Twijfelgeval" && cc.em === "neu" && cc.icon && /^≈ \d+% \(±\d+%\)$/.test(cc.cost) && cc.emH < 26 && /^Beide zetten zijn vrijwel even goed \(verschil \d+%, marge ±\d+%\)\.$/.test(cc.line) && cc.B === cc.box && cc.col && !cc.mark.includes("Beter") && cc.mark.includes("Andere optie"), "nl 360: a close call: Twijfelgeval, a neutral ≈, the cost ≈ n% (±m%) on one line, both moves about equally good, the B card = the box", cc); }
    else console.log("skip close call shot (none in Standard)");
    const before = await page.evaluate(() => { const g = window.__colonistGame; return { acc: g._rvSeat(g._rvPid).sum?.acc, cls: g._rvDecisions(g._rv.revs[g._rvPid].results.filter((x) => !x.skip || x.skip === "trivial")).map((d) => d.cls).join(",") }; });

    // Deep: the whole game, progress, Stop, Continue
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(500); await toCtl(page);
    const reqs = await page.evaluate(() => { const g = window.__colonistGame; g.__w67n = 0; return true; });
    await page.tap("[data-dpd=deep]"); await sleep(300);
    ok(await page.evaluate(() => document.querySelector("[data-dpd=deep]")?.getAttribute("aria-checked") === "true" && localStorage.getItem("colonist_review_depth") === "deep"), "nl 360: Diep chosen and remembered");
    let j = await job(page); ok(!!j && j.kind === "game", "nl 360: Diep starts the whole-game run", j);
    let prog = ""; for (let k = 0; k < 40; k++) { await sleep(700); prog = await st(page); const jj = await job(page); if (jj && jj.done > 0) break; }
    const barH = await page.evaluate(() => { const e = document.querySelector("[data-dpst=line] .dp-bar"); return e ? e.getBoundingClientRect().height : 0; });
    ok(/^Diep: zet \d+ van \d+ · ((<\u00a01\u00a0min|~\d+\u00a0min|~1\u00a0uur|>\u00a01\u00a0uur) over( \(schatting\))?) ?Stop$/.test(prog) && barH >= 6, "nl 360: the run: a bar (>= 6 px), ONE counter with the time left, and Stop", { prog, barH });
    await shot(page, "w67-deep-run-nl-360-light");
    const jank = await page.evaluate(async () => { const d = []; let t = performance.now(); for (let k = 0; k < 60; k++) { await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); d.push(n - t); t = n; } d.sort((a, b) => a - b); return { med: Math.round(d[30]), p90: Math.round(d[54]) }; });
    ok(jank.med < 50 && jank.p90 < 150, "nl 360: the page keeps drawing during the run (the work is in the worker)", jank);
    await page.tap("[data-dpstop]"); await sleep(400);
    const stored1 = await page.evaluate(async () => { const g = window.__colonistGame, D = await import("/src/review/depth.js"), B = g._dpBucket(D.POL_DEFAULT); return B ? Object.keys(B.l).length + Object.keys(B.b).length : 0; });
    j = await job(page); prog = await st(page);
    const goH = await page.evaluate(() => document.querySelector("[data-dpst=line] [data-dpgo]")?.getBoundingClientRect().height || 0);
    ok(!j && /Diep: \d+ van \d+ zetten gecontroleerd ?(Ga door|Start)$/.test(prog) && stored1 > 0 && goH >= 44, "nl 360: Stop ends the run, what is computed stays, Ga door (>= 44 px) on the status row", { prog, stored1, goH });
    await page.evaluate(() => { const g = window.__colonistGame; g._dpRefresh(); }); await sleep(400);
    const pend2 = await page.evaluate(() => { const P = window.__colonistGame._dpPendT(), pins = [...document.querySelectorAll(".px-time .pin[data-pxstop]")].filter((e) => !e.classList.contains("s")); return { pins: pins.length, pend: pins.filter((e) => e.classList.contains("dp-pend")).length, want: pins.filter((e) => P?.has(+e.dataset.pxstop)).length, op: (() => { const e = document.querySelector(".px-time .pin.dp-pend"); return e ? getComputedStyle(e).opacity : null; })() }; });
    ok(pend2.pend === pend2.want, "nl 360: after Stop: exactly the pins whose turn is not judged at Diep yet are dimmed", pend2);
    ok(pend2.pend === 0 || pend2.op === "0.5", "nl 360: a pin not judged yet at 50% opacity", pend2);
    await shot(page, "w67-deep-stopped-nl-360-light");
    await page.tap("[data-dpgo]"); await sleep(300);
    const j2 = await job(page); ok(!!j2 && j2.done >= 1, "nl 360: Continue resumes from what is stored (not from 0)", j2);
    await waitJob(page, 600);
    await sleep(800); await toCtl(page); prog = await st(page);
    const subs = await page.evaluate(() => [...document.querySelectorAll("[data-dpd] small")].map((e) => e.textContent));
    ok(/^per zet, (<\u00a01\u00a0min|~\d+\u00a0min|~1\u00a0uur|>\u00a01\u00a0uur)$/.test(subs[2] || ""), "nl 360: measured: the time is a band in one piece (non-breaking spaces), e.g. per zet, < 1 min", subs);
    ok(new RegExp(`^Marge ±\\d+% · gem\\. ${DF} toekomsten per zet[ \\u00a0]?i$`).test(prog), "nl 360: Diep done: the line at Diep's futures with its margin", prog);
    ok(await page.evaluate(() => document.querySelectorAll(".px-time .pin.dp-pend").length === 0), "nl 360: Diep done: no pin dimmed");
    await shot(page, "w67-deep-done-nl-360-light");
    // the moves read their W gap; the >= 2x rule
    const dv = await page.evaluate(() => { const g = window.__colonistGame, rv = g._dpRv(g._rvPid); return { n: g._dpTargets().length, rows: (rv?.results || []).filter((x) => x.dp).map((x) => ({ i: x.i, mark: x.mark, vc: x.vc, gap: x.dp.gap, se: x.dp.se, F: x.dp.F, loss: x.loss })), acc: g._rvSeat(g._rvPid).sum?.acc }; });
    ok(dv.n > 0 && dv.rows.length === dv.n && dv.rows.every((r) => r.F === DF), "nl 360: Diep: the judged decisions read their W gap at Diep's futures", `${dv.rows.length} of ${dv.n}`);
    ok(dv.rows.every((r) => (r.mark === "miss") === (r.vc === "clear" && Math.max(0, r.gap) >= 0.06 - 1e-9 && r.gap >= 2 * r.se - 1e-9) || r.mark !== "miss"), "nl 360: a mistake / blunder only when the gap is >= 2x its ±", dv.rows.filter((r) => r.mark === "miss"));
    ok(dv.rows.every((r) => r.vc !== "clear" || r.gap >= 2 * r.se - 1e-9) && dv.rows.every((r) => r.vc === "clear" || r.mark !== "miss"), "nl 360: below 2x: lean / close words, never a mistake");
    // the step view in Diep: the header's ± is the W gap's
    await stepOpen(page, i);
    const s1 = await page.evaluate(() => ({ gpm: document.querySelector(".rs-h .dp-gpm")?.textContent.trim() || "", wc: document.querySelector(".dp-step .dp-wc")?.textContent.replace(/\s+/g, " ").trim() || "" }));
    const r1 = dv.rows.find((r) => r.i === i);
    ok(!!r1 && (r1.gap < 0.01 || s1.gpm === `(±${Math.max(1, Math.round(r1.se * 100))}%)`), "nl 360: Diep: the move's ± is the W gap's", { s1, r1 });
    ok(new RegExp(`Diep · ${DF} toekomsten$`).test(s1.wc), "nl 360: Diep: W after the move at Diep's futures", s1.wc);
    // one sign and the close call rule over EVERY judged move of the review: head word, cost and line agree
    const heads = await page.evaluate(async (ids) => { const g = window.__colonistGame, out = []; for (const i of ids) { g._rvQ = "all"; g._rvEnterStep(i); await new Promise((r) => setTimeout(r, 120)); const h = document.querySelector(".rs-h"), x = g._dpRv(g._rvPid)?.results.find((y) => y.i === i); out.push({ i, word: h?.querySelector("b")?.textContent.trim(), em: h?.querySelector("em")?.textContent.replace(/\s+/g, " ").trim(), emc: h?.querySelector("em")?.className, line: document.querySelector(".rs-s")?.textContent || "", note: document.querySelector(".dp-note")?.textContent.replace(/\s+/g, " ").trim() || "", gap: x?.dp?.gap, se: x?.dp?.se, gp: Math.round(Math.max(0, x?.loss || 0) * 100) }); } return out; }, dv.rows.map((r) => r.i).slice(0, 25));
    const bad = heads.filter((h) => (h.gp > 0 && h.se > 0 && h.gap < 2 * h.se && h.word !== "Twijfelgeval") || (/^(Goed|Geweldig)/.test(h.word || "") && h.emc === "neg") || /[+−-]\d/.test(h.em || "") || /\+\d/.test(h.line));
    ok(heads.length > 0 && bad.length === 0, "nl 360: every judged move: a gap inside 2x its ± says Twijfelgeval, no Goed next to a red cost, one sign (no + / −) in header and line", { n: heads.length, bad: bad.slice(0, 3) });
    const notes = heads.filter((h) => h.note);
    if (notes[0]) { await stepOpen(page, notes[0].i); await page.evaluate(() => document.querySelector(".rs-h")?.scrollIntoView({ block: "start" })); await sleep(300); await shot(page, "w67-note-nl-360-light"); } ok(notes.every((h) => /^Diep: \S.* → \S.*\(Standaard zei: (B kost \d+%( \(±\d+%\))?|±0)\)$/.test(h.note)), "nl 360: a verdict Diep changed carries its one-line note (Diep: X → Y (Standaard zei: ...))", { n: notes.length, ex: notes[0]?.note });
    // resume from cache: a new run finds everything stored and asks the worker nothing
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvDrawReview(); }); await sleep(300);
    const again = await page.evaluate(async () => { const g = window.__colonistGame; const p = g._dpRunGame(); const j = g._dpJob; const r = j ? { n: j.n, done: j.done } : null; await p; return r; });
    ok(again && again.done === again.n, "nl 360: a second Diep run is answered from the stored review", again);
    const saved = await page.evaluate(async () => { const g = window.__colonistGame, D = await import("/src/review/depth.js"); g._rvSave(); await g.histUpdateView(); const e = await g.hist.get(g._histView.id), s = JSON.stringify(e || {}), m = s.match(/"dp":\{"([^"]+)":/); return { n: s.length, key: m ? m[1] : null, want: D.dpKey(D.POL_DEFAULT) }; });
    ok(saved.n > 0 && saved.key === saved.want, "nl 360: the deep values are saved with the review (R.luck.dp, keyed by the W id)", saved);

    // Super deep on one move: progress, Stop, again, the result
    await page.evaluate(() => { localStorage.setItem("colonist_review_depth", "super"); const g = window.__colonistGame; g._rvStep = null; g._dpRefresh(); }); await sleep(400);
    const hint = await st(page); ok(/Kies een zet en tik ‘Controleer met meer toekomsten’\.$/.test(hint), "nl 360: Super diep on the chart: Kies een zet en tik ‘Controleer met meer toekomsten’", hint);
    await stepOpen(page, i);
    const btn = await page.evaluate((i) => document.querySelector(`[data-dpone="${i}"]`)?.textContent.trim() || "", i); ok(btn === "Controleer met meer toekomsten", "nl 360: the Super diep button in Dutch", btn);
    ok(!!(await page.$(`[data-dpone="${i}"]`)), "nl 360: Super diep: a button on the current move");
    await page.evaluate(() => document.querySelector(".dp-step")?.scrollIntoView({ block: "center" }));
    await page.tap(`[data-dpone="${i}"]`); await sleep(1200);
    const sp = await st(page, "step"); ok(/^Super diep… \d+% · ((<\u00a01\u00a0min|~\d+\u00a0min|~1\u00a0uur|>\u00a01\u00a0uur) over( \(schatting\))?) ?Stop$/.test(sp) && !!(await page.$("[data-dpst=step] .dp-bar")), "nl 360: Super diep shows its progress and Stop", sp);
    await page.tap("[data-dpstop]"); await sleep(400); ok(!(await job(page)) && !!(await page.$(`[data-dpone="${i}"]`)), "nl 360: Stop cancels Super diep (the button is back)");
    await page.tap(`[data-dpone="${i}"]`); await sleep(300); await waitJob(page, 300); await sleep(600);
    const s2 = await page.evaluate(() => ({ wc: document.querySelector(".dp-step .dp-wc")?.textContent.replace(/\s+/g, " ").trim() || "", btn: !!document.querySelector("[data-dpone]") }));
    const sg = await page.evaluate((i) => { const g = window.__colonistGame, x = g._dpRv(g._rvPid)?.results.find((y) => y.i === i); return x?.dp || null; }, i);
    ok(/Super diep · 1024 toekomsten$/.test(s2.wc) && !s2.btn && sg?.depth === "super" && sg.F === 1024, "nl 360: Super diep done: the move reads its Super value (1024 futures), cached", { s2, sg });
    await page.evaluate(() => document.querySelector(".rs-h")?.scrollIntoView({ block: "start" })); await sleep(300); await shot(page, "w67-super-nl-360-light");

    // who plays the futures: another store, remembered; the explainer
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvDrawReview(); }); await sleep(400); await toCtl(page);
    await page.tap("[data-dpmore]"); await sleep(300);
    const pol = await page.evaluate(() => ({ me: [...document.querySelectorAll("[data-dppol=me] option")].map((o) => o.textContent), opp: [...document.querySelectorAll("[data-dppol=opp] option")].map((o) => o.textContent), ex: document.querySelector(".dp-pol small")?.textContent || "" }));
    ok(pol.me.join("|") === "Expert|Bouwer|Handelaar|Haai" && pol.opp.join("|") === "als zichzelf|allemaal Expert" && /^De bots die elke toekomst/.test(pol.ex), "nl 360: Wie speelt de toekomsten: Expert / Bouwer / Handelaar / Haai, als zichzelf / allemaal Expert, one line why", pol);
    await shot(page, "w67-policy-nl-360-light");
    ok(!(await page.$(".dp-more.set")), "nl 360: the default bots: no dot on ⋯");
    await page.selectOption("[data-dppol=me]", "builder"); await sleep(500);
    const pz = await page.evaluate(() => ({ st: document.querySelector("[data-dpst=line]")?.textContent.replace(/\s+/g, " ").trim() || "", dot: !!document.querySelector(".dp-more.set .dp-dot") && getComputedStyle(document.querySelector(".dp-more.set .dp-dot")).opacity === "1" && document.querySelector(".dp-more.set .dp-dot").offsetWidth >= 8 }));
    ok(/· jij als Bouwer ?i?/.test(pz.st) && pz.dot, "nl 360: another policy: the Marge line says · jij als Bouwer, a dot on ⋯", pz);
    const glue = await page.evaluate(() => { const n = document.querySelector("[data-dpst=line] .dp-nw"), i = n?.querySelector(".dp-i"); return n && i && { word: n.firstChild?.textContent || "", ws: getComputedStyle(n).whiteSpace, top: Math.abs(i.getBoundingClientRect().top - n.getBoundingClientRect().top) < 30 }; });
    ok(!!glue && /Bouwer/.test(glue.word) && glue.ws === "nowrap" && glue.top, "nl 360: the (i) stays with the last word (Bouwer)", glue);
    const p2 = await page.evaluate(async () => { const g = window.__colonistGame, D = await import("/src/review/depth.js"), j = g._dpJob; g._dpStop(); return { pref: localStorage.getItem("colonist_review_rollout"), key: D.dpKey(D.readPref().pol), gaps: g._dpGaps(g._rvPid).size, j: !!j }; });
    ok(p2.pref === '{"me":"builder","opp":"self"}' && /-rbuilder$/.test(p2.key) && p2.gaps === 0, "nl 360: another policy: remembered, its own id, nothing of the Expert store read", p2);
    await page.evaluate(() => { localStorage.removeItem("colonist_review_rollout"); localStorage.removeItem("colonist_review_depth"); const g = window.__colonistGame; g._dpRefresh(); }); await sleep(400);
    const after = await page.evaluate(() => { const g = window.__colonistGame; return { acc: g._rvSeat(g._rvPid).sum?.acc, cls: g._rvDecisions(g._rv.revs[g._rvPid].results.filter((x) => !x.skip || x.skip === "trivial")).map((d) => d.cls).join(","), view: g._dpRv(g._rvPid) }; });
    ok(after.acc === before.acc && after.cls === before.cls && after.view === null, "nl 360: Standard again: the search's grades and accuracy as before", { before, after: { acc: after.acc } });
    await ctx.close();
  }
  // ── pass 2: EN, dark, 412x923: the control with the ±, and a real Super deep (1024 futures) ──
  if (ONLY.includes("2")) {
    const { page, ctx } = await open("en", 412, 923, true);
    await toCtl(page); await sleep(300);
    const c = await st(page); ok(/^Margin ±\d+% · avg \d+ futures per move[ \u00a0]?i$/.test(c), "en 412: Standard: Margin ±n% · avg n futures per move", c);
    await shot(page, "w67-std-en-412-dark");
    await page.evaluate(() => localStorage.setItem("colonist_review_depth", "super"));
    const i = await target(page); await stepOpen(page, i);
    const t0 = Date.now(); await page.tap(`[data-dpone="${i}"]`); await sleep(1500); await waitJob(page, 400); await sleep(600);
    const s = await page.evaluate(() => ({ wc: document.querySelector(".dp-step .dp-wc")?.textContent.replace(/\s+/g, " ").trim() || "", gpm: document.querySelector(".rs-h .dp-gpm")?.textContent.trim() || "" }));
    ok(/Super deep · 1024 futures$/.test(s.wc), "en 412: Super deep (1024 futures) on the current move", { ...s, s: Math.round((Date.now() - t0) / 1000) });
    await page.evaluate(() => document.querySelector(".rs-h")?.scrollIntoView({ block: "start" })); await sleep(300); await shot(page, "w67-super-en-412-dark");
    await ctx.close();
  }
  // ── pass 3: NL, light, 360x780: a Deep run in the background (leave the review, Home, a hidden page, back), and Deep after every game ──
  if (ONLY.includes("3")) {
    const { page, ctx } = await open("nl", 360, 780, false);
    await page.evaluate(async ({ REAL, DF }) => { const D = await import("/src/review/depth.js"); if (!REAL) { D.DEPTHS.deep.F = DF; D.DP.chunk = 8; } }, { REAL, DF });
    const fut = () => page.evaluate(() => { const j = window.__colonistGame._dpJob; return j ? { done: j.done, n: j.n, fut: j.futDone || 0, paused: !!j.paused } : null; });
    const badge = () => page.evaluate(() => document.querySelector(".dp-badge")?.textContent.trim() || "");
    await toCtl(page); await page.tap("[data-dpd=deep]");
    let f0 = null; for (let k = 0; k < 60; k++) { await sleep(700); f0 = await fut(); if (f0 && f0.done >= 1) break; }
    ok(!!f0 && f0.done >= 1, "bg: Diep runs", f0);
    // leave the review: Home
    await page.evaluate(() => window.__colonistGame.histExit({ list: false })); await sleep(1500);
    const away = await page.evaluate(() => ({ rv: !!document.querySelector(".rv .rv-tabs"), cur: window.__colonistGame._rv?.id || null }));
    let f1 = null; for (let k = 0; k < 30; k++) { await sleep(700); f1 = await fut(); if (!f1 || f1.done > f0.done) break; }
    const b1 = await badge();
    ok(!away.rv && !!f1 && f1.done > f0.done, "bg: Home, the review closed: the run goes on", { away, f0, f1 });
    const pr = await page.evaluate(() => { const b = document.querySelector(".dp-badge")?.getBoundingClientRect(), n = document.querySelector(".sh-tabs:not([hidden])")?.getBoundingClientRect(); return b && { h: b.height, bottom: b.bottom, nav: n ? n.top : innerHeight }; });
    ok(/^Analyse \d+ \S+ · \d+%$/.test(b1), "bg: a small pill outside the review: Analyse <day> · n% (which game, what)", b1);
    ok(!!pr && pr.h >= 44 && pr.bottom <= pr.nav - 8, "bg: the pill is >= 44 px and sits clear above the bottom nav", pr);
    const pad = await page.evaluate(async () => { const sc = document.querySelector("[data-dppad]"), b = document.querySelector(".dp-badge"); if (!sc || !b) return null;
      sc === document.body || sc === document.documentElement ? window.scrollTo(0, 1e6) : (sc.scrollTop = 1e6); await new Promise((r) => setTimeout(r, 300));
      const kids = [...sc.children].filter((e) => e.offsetHeight > 0 && getComputedStyle(e).position !== "fixed"), last = kids[kids.length - 1];
      return { last: Math.round(last?.getBoundingClientRect().bottom ?? 0), pill: Math.round(b.getBoundingClientRect().top), pad: sc.style.paddingBottom }; });
    ok(!!pad && pad.last <= pad.pill, "bg: the page under the pill gets room: scrolled down, its last row ends above the pill", pad);
    await shot(page, "w67-bg-home-nl-360-light");
    // a hidden page: the run waits (battery), and goes on when it is back
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
    await sleep(4000); const h0 = await fut(); await sleep(6000); const h1 = await fut(); const bh = await badge();
    ok(!!h0 && !!h1 && h1.paused && h1.fut === h0.fut && h1.done === h0.done, "bg: page hidden: the run pauses (no future played)", { h0, h1 });
    ok(/gepauzeerd/.test(bh), "bg: the pill says it is paused", bh);
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); });
    let h2 = null; for (let k = 0; k < 30; k++) { await sleep(700); h2 = await fut(); if (!h2 || h2.fut > h1.fut) break; }
    ok(!h2 || (h2.fut > h1.fut && !h2.paused), "bg: page back: the run goes on", h2);
    // back to the review: the same run, its progress kept
    await page.evaluate((i) => window.__colonistGame.histView(i, "review"), gid); await page.waitForSelector(".rv .rv-tabs", { timeout: 20000 });
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(800);
    const back = await fut(), sb = await st(page);
    ok(!back || (back.done >= (h2 || h1).done && /^Diep: (zet \d+ van \d+|winkanslijn \d+%) · ((<\u00a01\u00a0min|~\d+\u00a0min|~1\u00a0uur|>\u00a01\u00a0uur) over( \(schatting\))?) ?Stop$/.test(sb)) && !(await badge()), "bg: back in the review: the same run with its progress, no pill", { back, sb });
    // away again until it is done: the done pill, a tap opens the review
    if (await fut()) { await page.evaluate(() => window.__colonistGame.histExit({ list: false })); await sleep(800); await waitJob(page, 900); await sleep(1500);
      const bd = await badge(); ok(/^Analyse \d+ \S+ klaar ›$/.test(bd), "bg: done while away: the pill says Analyse <day> klaar ›", bd);
      await shot(page, "w67-bg-done-nl-360-light");
      await page.tap(".dp-badge"); await page.waitForSelector(".rv .rv-tabs", { timeout: 20000 }); await sleep(800);
      ok(!(await badge()), "bg: a tap on the pill opens the review (and the pill goes)"); }
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(800);
    const fin = await page.evaluate(() => { const g = window.__colonistGame, L = g._dpDeepLeft(); return { L, st: document.querySelector("[data-dpst=line]")?.textContent.replace(/\s+/g, " ").trim() }; });
    ok(fin.L.done >= fin.L.dec && fin.L.lineDone >= fin.L.heads, "bg: the run finished the whole game (decisions and line)", fin);
    const sv = await page.evaluate(async () => { const g = window.__colonistGame, e = await g.hist.get(g._rv.id); return !!e?.rv?.luck?.dp && Object.keys(Object.values(e.rv.luck.dp)[0]?.l || {}).length; });
    ok(sv > 0, "bg: what the run computed is in the stored game (the next open resumes from it)", sv);
    // Deep after every game: off by default; on: a Deep run starts by itself after the end of a game (here: the end screen of the game on
    // screen, made the "just played" one), only when the option is on
    await page.evaluate(() => { localStorage.setItem("colonist_review_depth", "std"); localStorage.setItem("colonist_review_rollout", '{"me":"builder","opp":"self"}'); window.__colonistGame._dpRefresh(); }); await sleep(400);
    const endGame = () => page.evaluate(() => { const g = window.__colonistGame; g._histView = null; g._dpAutoT && clearInterval(g._dpAutoT); g._dpAutoT = 0; g.showGameOverOverlay({ quiet: true }); });
    ok(await page.evaluate(() => localStorage.getItem("colonist_review_autodeep") == null), "auto: off by default");
    await endGame(); await sleep(9000); ok(!(await fut()), "auto: off: nothing starts after a game");
    await page.evaluate(() => { const g = window.__colonistGame; g._dpOpen = true; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(500);
    await page.evaluate(() => document.querySelector("[data-dpauto]")?.scrollIntoView({ block: "center" })); await sleep(200);
    const lab = await page.evaluate(() => document.querySelector(".dp-auto")?.textContent.trim() || ""); ok(lab === "Na elk potje automatisch Diep analyseren", "auto: the option in Dutch", lab);
    await page.evaluate(() => { const m = document.querySelector("[data-dpmore]"), sc = m?.closest(".rv-scroll"); if (m && sc) sc.scrollTop += m.getBoundingClientRect().top - sc.getBoundingClientRect().top - 90; }); await sleep(200);
    ok(!!(await page.$(".dp-more.set")), "auto: another policy is set: a dot on ⋯");
    await shot(page, "w67-auto-option-nl-360-light");
    await page.tap("[data-dpauto]"); await sleep(300);
    ok(await page.evaluate(() => localStorage.getItem("colonist_review_autodeep") === "1"), "auto: the option is remembered");
    await page.evaluate(() => window.__colonistGame._dpStop()); await page.evaluate(() => { const g = window.__colonistGame; g._dpStopped?.clear(); });
    await endGame(); let ja = null; for (let k = 0; k < 20 && !ja; k++) { await sleep(1000); ja = await page.evaluate(() => { const j = window.__colonistGame._dpJob; return j ? { kind: j.kind, pol: j.pol } : null; }); }
    ok(!!ja && ja.kind === "game" && ja.pol.me === "builder" && (await page.evaluate(() => localStorage.getItem("colonist_review_depth"))) === "deep", "auto: on: a Deep run starts by itself after the game", ja);
    await page.evaluate(() => { const g = window.__colonistGame; g._dpStop(); localStorage.removeItem("colonist_review_autodeep"); localStorage.removeItem("colonist_review_rollout"); localStorage.removeItem("colonist_review_depth"); });
    await ctx.close();
  }
  ok(errs.length === 0, "no page errors", errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
