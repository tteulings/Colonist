// w72 ONE DEPTH CHOICE: the Review again sheet (src/review-again.js) offers the win chance card's scale (src/review-depth.js), not the old
// review models. Checked in the real app:
//   1. the sheet: Standaard / Diep / Super diep, the same names as the card's control, each with a time band from the one estimate
//      (review-depth _dpBandSec / _dpEta: "meet tijd…" before the device has measured its futures) and a line of what it gets you (±6%,
//      ±3%, ±1,5% per zet); no Quick; no em-dash; fits 360 px; every tap target >= 44 px; the Wie speelt de toekomsten row opens the card's panel;
//   2. the "beoordeeld met v… · Standaard" line uses the card's names (and follows the card: Diep, with how far the run is);
//   3. Diep in the sheet: Review again with the Deep model, the card set to Diep, no Deep run while the review is redone, then the same
//      background Deep run as the card's Diep starts by itself, and the pill shows it outside the review.
//   node tests/onedepth-w72.js PORT        (server: node tests/serve.mjs . PORT)   env SHOTS=<dir> saves the screenshots
// Pass 1: 360x780, Dutch, light. Pass 2: 412x923, English, dark (the sheet and the line only).
// The game: tests/fixtures/ui191-game.json (its review is stored with v1.46; the line's W is computed when it opens, ~1 min). Deep plays 72
// futures here (src/review/depth.js DEPTHS, set from the page) to keep the run short; the Deep model run is real (a few minutes).
const { chromium } = require("playwright"); const path = require("path"); const fs = require("fs");
const port = +process.argv[2] || 8872, FX = path.join(__dirname, "fixtures", "ui191-game.json"), SHOTS = process.env.SHOTS;
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTRAST = () => { const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number).map((v) => (/^color\(/.test(c) ? v * 255 : v)); /* (color-mix gives color(srgb 0-1 ...)) */ const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\(.*, 0\)$/.test(c) && c !== "transparent") return c; } return "rgb(0,0,0)"; };
  return [...document.querySelectorAll(".rv .ra-ask .ra-g, .rv .ra-ask .ra-pm, .rv .ra-ask .ra-t, .rv .ra-ask .ra-pol span, .rv .ra-row small")].map((e) => { const a = lum(getComputedStyle(e).color), b2 = lum(bgOf(e)); return Math.round(((Math.max(a, b2) + 0.05) / (Math.min(a, b2) + 0.05)) * 10) / 10; }); };
const BAND = "(< 1 min|~\\d+ min|~1 (uur|h)|> 1 (uur|h))";

(async () => {
  const ex = JSON.parse(fs.readFileSync(FX, "utf8")), gid = ex.meta.id;
  const b = await chromium.launch(), errs = [];
  const open = async (lang, w, h, dark, depth = null) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" }), page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(({ lang, dark, depth }) => { if (sessionStorage.getItem("w72init")) return; sessionStorage.setItem("w72init", "1"); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", lang); localStorage.setItem("colonist_recap_lang", lang); localStorage.setItem("colonist.palette", dark ? "night" : "light"); localStorage.setItem("colonist.intro", "done"); if (depth) localStorage.setItem("colonist_review_depth", depth); }, { lang, dark, depth });
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await page.evaluate(async (ex) => { const g = window.__colonistGame; const { meta, format, v, ...rec } = ex; await g.hist.put({ ...meta, id: meta.id }, rec, { quiet: true }); }, ex);
    await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(800);
    await page.evaluate((i) => window.__colonistGame.histView(i, "review"), gid); await page.waitForSelector(".rv .rv-tabs", { timeout: 20000 });
    for (let k = 0; k < 160 && !(await page.evaluate(() => !!window.__colonistGame._ldReady?.() && !window.__colonistGame._rv?.lrun)); k++) await sleep(1500); // the line's W (the luck run)
    await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(600);
    return { page, ctx };
  };
  const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); };
  const sheetOpen = async (page) => {
    const l = page.locator(".rv [data-raagain]").first(); await l.scrollIntoViewIfNeeded(); await l.tap(); await sleep(400);
    await page.evaluate(() => document.querySelector(".rv .ra-ask")?.scrollIntoView({ block: "center" })); await sleep(300);
  };
  const SHEET = () => { const s = document.querySelector(".rv .ra-ask"); if (!s) return null; const r = (e) => e.getBoundingClientRect();
    const opts = [...s.querySelectorAll("label.ra-m")].map((l) => { const t = l.querySelector(".ra-t"), d = l.querySelector(".ra-dot"); return { v: l.querySelector("input").value, name: l.querySelector("b").textContent.trim(), t: t.textContent, t2: l.querySelector(".ra-t2")?.textContent || "", get: l.querySelector(".ra-g").textContent.trim(), pm: l.querySelector(".ra-pm").textContent.trim(), h: Math.round(r(l).height), w: Math.round(r(l).width), on: l.classList.contains("on"),
      tCut: t.scrollWidth > t.clientWidth + 1 || r(t).right > r(l).right, own: r(t).top >= r(l.querySelector(".ra-g")).bottom - 1, dot: !!d && r(d).width >= 16, fill: getComputedStyle(l).backgroundColor, dotIn: d ? getComputedStyle(d, "::before").content !== "none" : false }; });
    const ctl = [...document.querySelectorAll("[data-dpctl] [data-dpd]")].map((x) => x.querySelector("b").textContent.trim());
    const taps = [...s.querySelectorAll("button, label.ra-m")].map((e) => ({ k: e.dataset.raa || (e.hasAttribute("data-rapol") ? "pol" : e.hasAttribute("data-rainfo") ? "info" : e.tagName === "LABEL" ? "opt" : "?"), h: Math.round(r(e).height), w: Math.round(r(e).width) }));
    const pb = s.querySelector("[data-rapol]"), pol = pb ? [...pb.children].map((e) => e.textContent.trim()).join(" ") : "";
    return { opts, ctl, taps, pol, text: s.textContent, over: s.scrollWidth > s.clientWidth + 1 || r(s).right > innerWidth + 1, row: document.querySelector(".rv .ra-row small")?.textContent.trim() || "", again: document.querySelectorAll(".rv [data-raagain]").length }; };
  // the sheet's look: one row picked (dot filled, a tint unlike the others), times on their own line and never cut, the Opnieuw button gone while it is open
  const LOOK = (s, tag) => {
    const on = s.opts.filter((o) => o.on), off = s.opts.filter((o) => !o.on);
    ok(on.length === 1 && on[0].dotIn && s.opts.every((o) => o.dot) && off.every((o) => !o.dotIn && o.fill !== on[0].fill), `${tag}: a radio dot per row, the picked one filled and tinted`, s.opts.map((o) => [o.v, o.dotIn, o.fill]));
    ok(s.opts.every((o) => !o.tCut && o.own), `${tag}: each time on its own line under the text, never cut`, s.opts.map((o) => [o.t, o.tCut, o.own]));
    ok(s.again === 0, `${tag}: the Opnieuw button is hidden while the sheet is open`, s.again);
  };
  // the pill covers no button that stays put (a control in a scrolling page moves away; the page gets room)
  const PILL = () => { const p = document.querySelector(".dp-badge"); if (!p) return null; const r = p.getBoundingClientRect(), hits = new Set();
    const scrolls = (e) => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) return true; } return false; };
    for (const x of [r.left + 2, (r.left + r.right) / 2, r.right - 2]) for (const y of [r.top + 2, (r.top + r.bottom) / 2, r.bottom - 2]) { const e = document.elementsFromPoint(x, y).find((n) => !p.contains(n)), c = e?.closest("button, a[href], [role=button]"); if (c && !scrolls(c)) hits.add(c.className || c.tagName); } // (the topmost: under an overlay nothing can be tapped)
    const chip = document.querySelector(".gs-top .rv-chip"), cc = chip ? [getComputedStyle(chip).color, getComputedStyle(chip).backgroundColor] : null;
    return { t: p.textContent.trim(), h: Math.round(r.height), cover: [...hits], chip: cc }; };
  const openSettings = async (page, sel) => { await page.locator(sel).first().tap(); await page.locator(".sh-settings [data-go=review]").tap(); await page.waitForSelector(".sh-settings [data-rvlevel]", { timeout: 10000 }); await sleep(400);
    await page.evaluate(() => document.querySelector(".sh-settings [data-rvlevel]")?.closest(".sh-set-row")?.scrollIntoView({ block: "center" })); await sleep(300); };
  const SET = () => { const b = [...document.querySelectorAll(".sh-settings [data-rvlevel]")], row = b[0]?.closest(".sh-set-row"); return { opts: b.map((x) => [x.dataset.rvlevel, x.textContent.trim(), x.getAttribute("aria-checked")]), h: Math.min(...b.map((x) => x.getBoundingClientRect().height)), sub: row?.querySelector("small")?.textContent.trim() || "", title: row?.querySelector("b")?.textContent.trim() || "" }; };

  // ── pass 1: NL, light, 360x780 ──
  {
    const { page, ctx } = await open("nl", 360, 780, false);
    await page.evaluate(async () => { const D = await import("/src/review/depth.js"); D.DEPTHS.deep.F = 72; D.DP.chunk = 8; localStorage.removeItem(D.SPEED_KEY); });
    ok(await page.evaluate(() => window.__colonistGame._raCan()), "nl 360: the game can be reviewed again");
    const row0 = await page.evaluate(() => document.querySelector(".rv .ra-row small")?.textContent.trim() || "");
    ok(row0 === "beoordeeld met v1.46 · oude analyse", "nl 360: an old review's line never wears a new level name: beoordeeld met v1.46 · oude analyse", row0);
    await sheetOpen(page);
    const s = await page.evaluate(SHEET);
    ok(s && s.opts.map((o) => o.v).join(",") === "std,deep,super" && !s.text.includes("Snel") && !s.text.includes("Quick"), "nl 360: the sheet offers the card's three levels, no Quick", s?.opts.map((o) => o.v));
    ok(s && s.opts.map((o) => o.name).join("|") === s.ctl.join("|") && s.ctl.join("|") === "Standaard|Diep|Super diep", "nl 360: the sheet's names are the card's names", { sheet: s?.opts.map((o) => o.name), card: s?.ctl });
    ok(s && s.opts[0].on, "nl 360: the card's choice (Standaard) is picked in the sheet");
    ok(s && new RegExp(`^${BAND}$`).test(s.opts[0].t) && new RegExp(`^${BAND} \\(schatting\\)$`).test(s.opts[1].t) && new RegExp(`^${BAND} om te starten$`).test(s.opts[2].t) && new RegExp(`^daarna ${BAND} per aangetikte zet \\(schatting\\)$`).test(s.opts[2].t2), "nl 360: the times are the card's bands; before a measurement a rough phone estimate marked (schatting); Super diep as two facts", s?.opts.map((o) => [o.t, o.t2]));
    const eq = await page.evaluate(() => { const g = window.__colonistGame; return [g._dpBandSec(g._raEstimate("standard").sec), g._dpBandSec(g._raEstimate("deep").sec)]; });
    ok(s && s.opts[0].t === eq[0] && s.opts[2].t.startsWith(eq[1]), "nl 360: one source: the review-depth band of the review's estimate (Standard model / Deep model)", { eq, t: s?.opts.map((o) => o.t) });
    ok(s && s.opts.map((o) => o.get).join("|") === "snel overzicht|hele spel nauwkeurig, je kunt verder spelen|alleen de zetten die je aantikt, zeer precies", "nl 360: one plain line per level of what you get", s?.opts.map((o) => o.get));
    ok(s && s.opts.map((o) => o.pm).join("|") === "±6% per zet|±3% per zet|±1,5% per zet", "nl 360: the margin as a smaller second line", s?.opts.map((o) => o.pm));
    ok(s && s.pol === "Tegenstanders in de simulatie: als zichzelf ›", "nl 360: a compact Tegenstanders in de simulatie row", s?.pol);
    if (s) LOOK(s, "nl 360");
    ok(s && !/[—]/.test(s.text) && !/[—]/.test(s.row), "nl 360: no em-dash in the sheet");
    ok(s && !s.over && s.opts.every((o) => o.w <= 360), "nl 360: the sheet fits 360 px", s?.opts.map((o) => o.w));
    ok(s && s.taps.length >= 7 && s.taps.every((t) => t.h >= 44 && t.w >= 44), "nl 360: every tap target in the sheet >= 44 px", s?.taps);
    await page.tap(".rv [data-rainfo]"); await sleep(300);
    const inf = await page.evaluate(() => document.querySelector(".rv .ra-ask .lk-it")?.textContent || "");
    ok(/^Dezelfde keuze als op de winkanskaart\. .*Super diep: 1024 toekomsten/.test(inf) && !/—/.test(inf), "nl 360: (i) says it is the card's choice and what each level does", inf.slice(0, 80));
    await page.tap(".rv [data-rainfo]"); await sleep(300);
    await page.evaluate(() => document.querySelector(".rv .ra-ask")?.scrollIntoView({ block: "center" })); await sleep(300);
    const ctr1 = await page.evaluate(CONTRAST);
    ok(ctr1.every((c) => c >= 3), "nl 360 light: the small lines read (contrast >= 3, against the nearest painted background)", ctr1);
    await shot(page, "sheet-nl-360-light");
    // Wie speelt de toekomsten: the card's own panel, open
    await page.tap(".rv [data-rapol]"); await sleep(800);
    const pp = await page.evaluate(() => { const p = document.querySelector("[data-dpctl] .dp-pol"), r = p?.getBoundingClientRect(); return { sheet: !!document.querySelector(".rv .ra-ask"), pol: !!p, vis: !!r && r.top < innerHeight && r.bottom > 0 }; });
    const pt = await page.evaluate(() => [document.querySelector("[data-dpctl] .dp-pol > b")?.textContent.trim(), [...document.querySelectorAll("[data-dpctl] .dp-pol label > span")].map((e) => e.textContent.trim())]);
    ok(pp.pol && pp.vis && !pp.sheet && pt[0] === "Spelers in de simulatie" && pt[1][1] === "Tegenstanders in de simulatie", "nl 360: the row opens the card's panel (the same words: Spelers / Tegenstanders in de simulatie), in view; the sheet closes", { pp, pt });
    await page.evaluate(() => { const g = window.__colonistGame; g._dpOpen = false; g._dpRefresh(); }); await sleep(300);

    // Diep from the sheet
    await sheetOpen(page);
    await page.locator(".rv label.ra-m:has([data-ram=deep])").tap(); await sleep(300);
    ok(await page.evaluate(() => window.__colonistGame._raPick === "deep" && document.querySelector(".rv label.ra-m.on input")?.value === "deep"), "nl 360: Diep picked in the sheet");
    await page.evaluate(() => { const g = window.__colonistGame, f = g._raGo; g._raGo = function (...a) { return (window.__w72 = f.apply(this, a)); }; });
    await page.locator(".rv [data-raa=go]").tap(); await sleep(1500);
    const r1 = await page.evaluate(() => { const g = window.__colonistGame, A = g._rv.again; return { model: A?.model, depth: localStorage.getItem("colonist_review_depth"), card: document.querySelector("[data-dpd=deep]")?.getAttribute("aria-checked") ?? null, job: !!g._dpJob }; });
    ok(r1.model === "deep" && r1.depth === "deep" && !r1.job, "nl 360: Diep: Review again runs the Deep model, the card is set to Diep, no Deep run meanwhile", r1);
    const t0 = Date.now(); let jb = null;
    while (Date.now() - t0 < 1200000) { await sleep(2000); jb = await page.evaluate(() => { const g = window.__colonistGame, j = g._dpJob; return g._rv.again ? "again" : j ? { kind: j.kind, n: j.n, dec: j.dec } : null; }); if (jb !== "again") break; }
    console.log(`     (Review again with the Deep model took ${Math.round((Date.now() - t0) / 1000)} s)`);
    ok(jb && jb.kind === "game" && jb.dec > 0, "nl 360: when the review is redone the card's background Deep run starts by itself", jb);
    await sleep(1500);
    const st = await page.evaluate(() => ({ row: document.querySelector(".rv .ra-row small")?.textContent.trim() || "", st: document.querySelector("[data-dpst=line]")?.textContent.replace(/\s+/g, " ").trim() || "", stamp: (() => { const g = window.__colonistGame; return g._raMadeWith(); })() }));
    ok(/^beoordeeld met v\d+\.\d+\.\d+ · Diep(, \d+ van \d+ zetten)?$/.test(st.row) && st.stamp?.model === "deep", "nl 360: the line follows: beoordeeld met v… · Diep (with how far the run is)", st);
    ok(/^Diep: zet \d+ van \d+ · /.test(st.st), "nl 360: the card shows the run's progress (the same run)", st.st);
    await page.evaluate(() => window.__colonistGame._rvCloseReview(true)); await sleep(1500);
    const pill = await page.evaluate(PILL);
    ok(pill && /^Analyse( \d+ \S+)? · \d+%/.test(pill.t), "nl 360: outside the review the pill shows the Deep run", pill);
    ok(pill && !pill.cover.length, "nl 360: the pill covers no button (it sits above the Terugkijken / Revanche bar)", pill);
    ok(pill && (!pill.chip || pill.chip[0] !== pill.chip[1]), "nl 360: the header's review chip is not white on white", pill?.chip);
    const clr = await page.evaluate(async () => { const sc = document.querySelector(".gs-scroll"), p = document.querySelector(".dp-badge"); if (!sc || !p) return null; sc.scrollTop = 1e6; await new Promise((r) => setTimeout(r, 300));
      const kids = [...sc.querySelectorAll("button, [role=button], .px-row, .rv-card")].filter((e) => e.getBoundingClientRect().height > 0), last = Math.max(...kids.map((e) => e.getBoundingClientRect().bottom)), pr = p.getBoundingClientRect();
      return { last: Math.round(last), pillTop: Math.round(pr.top), pad: parseFloat(getComputedStyle(sc).paddingBottom), pillH: Math.round(pr.height) }; });
    ok(clr && clr.last <= clr.pillTop && clr.pad >= clr.pillH, "nl 360: the page under the pill gets room (padding >= the pill): scrolled to the end nothing lies under it", clr);
    await shot(page, "pill-nl-360-light");
    await page.evaluate(() => window.__colonistGame._dpStop()); await sleep(300);
    // Settings: the same scale, the same stored choice; it sets the model of new reviews
    await openSettings(page, ".gs-top .sh-gear");
    const se = await page.evaluate(SET);
    ok(se.title === "Diepte van de analyse" && se.opts.map((o) => o[1]).join("|") === "Standaard|Diep|Super diep" && se.opts[1][2] === "true" && se.h >= 44, "nl 360: Settings offers the same scale, on the stored choice (Diep), >= 44 px", se);
    ok(/Standaard: snel overzicht\. Diep: hele spel nauwkeurig, je kunt verder spelen\. Super diep: alleen de zetten die je aantikt, zeer precies\./.test(se.sub) && !/~|\d+ min|\u2014/.test(se.sub), "nl 360: Settings describes the levels in the sheet's words, no times (it does not know the game)", se.sub);
    await page.locator(".sh-settings [data-rvlevel=std]").tap(); await sleep(300);
    const m1 = await page.evaluate(async () => { const E = await import("/src/review/evaluate.js"); return [localStorage.getItem("colonist_review_depth"), E.reviewModel()]; });
    ok(m1[0] == null && m1[1] === "standard", "nl 360: Standaard in Settings: the stored choice (the card's) and the model of new reviews follow", m1);
    await page.locator(".sh-settings [data-rvlevel=super]").tap(); await sleep(300);
    const m2 = await page.evaluate(async () => { const E = await import("/src/review/evaluate.js"); return [localStorage.getItem("colonist_review_depth"), E.reviewModel()]; });
    ok(m2[0] === "super" && m2[1] === "deep", "nl 360: Super diep in Settings: depth super, the Deep model", m2);
    await page.locator(".sh-settings [data-rvlevel=std]").tap(); await sleep(300);
    await shot(page, "settings-nl-360-light");
    await ctx.close();
  }

  // ── pass 2: EN, dark, 412x923 (the card at Deep) ──
  {
    const { page, ctx } = await open("en", 412, 923, true, "deep");
    const leg = await page.evaluate(async () => { localStorage.setItem("colonist_review_model", "deep"); localStorage.removeItem("colonist_review_depth"); const E = await import("/src/review/evaluate.js"); const m = E.reviewModel(); return [m, localStorage.getItem("colonist_review_depth"), localStorage.getItem("colonist_review_model")]; });
    ok(leg.join(",") === "deep,deep,", "en 412: an old model choice Deep is carried over once as the depth Deep", leg);
    await page.evaluate(() => { const g = window.__colonistGame; g._dpStop?.(); g._dpStopped = new Set([g._rv.id]); g._dpRefresh(); }); await sleep(500); // (the card at Deep: no run here, only the words)
    const row = await page.evaluate(() => document.querySelector(".rv .ra-row small")?.textContent.trim() || "");
    ok(row === "reviewed with v1.46 · older analysis", "en 412: an old review: reviewed with v1.46 · older analysis", row);
    await sheetOpen(page);
    const s = await page.evaluate(SHEET);
    ok(s && s.opts.map((o) => o.name).join("|") === "Standard|Deep|Super deep" && s.ctl.join("|") === "Standard|Deep|Super deep", "en 412: the same names in the sheet and on the card", { sheet: s?.opts.map((o) => o.name), card: s?.ctl });
    ok(s && s.opts[1].on, "en 412: the card's Deep is picked in the sheet");
    ok(s && s.opts.map((o) => o.get).join("|") === "a quick overview|the whole game accurately, you can keep playing|only the moves you tap, very precise" && s.opts.map((o) => o.pm).join("|") === "±6% per move|±3% per move|±1.5% per move", "en 412: what you get, per level, and the margin", s?.opts.map((o) => [o.get, o.pm]));
    ok(s && s.pol === "Opponents in the simulation: as themselves ›", "en 412: the opponents row", s?.pol);
    if (s) LOOK(s, "en 412 dark");
    ok(s && !s.over && s.taps.every((t) => t.h >= 44 && t.w >= 44) && !/—/.test(s.text), "en 412: fits, tap targets >= 44 px, no em-dash", s?.taps);
    const ctr = await page.evaluate(CONTRAST);
    ok(ctr.every((c) => c >= 3), "en 412 dark: the small lines read (contrast >= 3, against the nearest painted background)", ctr);
    await shot(page, "sheet-en-412-dark");
    await page.locator(".rv [data-raa=no]").tap(); await sleep(300);
    await openSettings(page, ".rv .sh-gear");
    const se = await page.evaluate(SET);
    ok(se.title === "Review depth" && se.opts.map((o) => o[1]).join("|") === "Standard|Deep|Super deep" && se.opts[1][2] === "true" && se.h >= 44, "en 412: Settings: the same scale on the stored Deep", se);
    await shot(page, "settings-en-412-dark");
    await ctx.close();
  }
  await b.close();
  ok(!errs.length, "no page errors", errs.slice(0, 4));
  console.log(fails ? `${fails} FAILED` : "ALL OK");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
