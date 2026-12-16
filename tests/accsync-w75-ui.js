// w75 ONE Accuracy per game in the real app (user, live 2.0.80: the review said 67, Past games 53): the games list and the review's Move quality table
// show the same number at Standaard, after a real Diep run of the whole game (the list then says "Diep"), and after Review again. The list entry is
// what Past games and its highlights read.
//   node tests/accsync-w75-ui.js PORT   (server: node tests/serve.mjs . PORT)   env SHOTS=dir   REAL_DEEP=1: Diep at its real 256 futures (else 24, quick); ~5-15 min (the line's W, Diep, Review again)
// Game: tests/fixtures/ui191-game.json (its review is stored; the line's W is computed when it opens, ~1 min).
const { chromium } = require("playwright"); const path = require("path"); const fs = require("fs");
const port = +process.argv[2] || 8790, SHOTS = process.env.SHOTS, REAL = process.env.REAL_DEEP === "1", DF = REAL ? 256 : 24;
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const ex = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "ui191-game.json"), "utf8")), gid = ex.meta.id;
  const b = await chromium.launch({ args: ["--no-sandbox"] }), errs = [];
  for (const [lang, w, h, dark] of [["nl", 360, 780, false], ["en", 412, 923, true]]) {
    const tag = `${lang} ${w}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" }), page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(({ lang, dark }) => { if (sessionStorage.getItem("w75init")) return; sessionStorage.setItem("w75init", "1"); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", lang); if (dark) localStorage.setItem("colonist.palette", "night"); }, { lang, dark });
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await page.evaluate(async (ex) => { const g = window.__colonistGame; const { meta, format, v, ...rec } = ex; await g.hist.put({ ...meta, id: meta.id }, rec, { quiet: true }); }, ex);
    const listAcc = async () => { await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(900); return page.evaluate((id) => document.querySelector(`[data-pxhg="${id}"] .px-chip b`)?.textContent.replace(/\D+/g, "") || "", gid); };
    const openRev = async () => { await page.evaluate((i) => window.__colonistGame.histView(i, "review"), gid); await page.waitForSelector(".rv .rv-tabs", { timeout: 20000 }); };
    const tableAcc = async () => { await page.evaluate(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await page.waitForSelector(".px-qt", { timeout: 20000 }); await sleep(500);
      return page.evaluate(() => ({ acc: document.querySelector(".px-qt tfoot tr.ac td.you b")?.textContent.replace(/\D+/g, "") || "", seat: String(window.__colonistGame._rvSeat(window.__colonistGame._rvPid)?.sum?.acc ?? "") })); };
    const L0 = await listAcc(); ok(L0 === String(ex.meta.acc), `${tag}: the list shows the game's Accuracy`, { list: L0, meta: ex.meta.acc });
    await openRev(); for (let k = 0; k < 120 && !(await page.evaluate(() => !!window.__colonistGame._ldReady?.())); k++) await sleep(1500);
    const T0 = await tableAcc(); ok(T0.acc === L0 && T0.seat === L0, `${tag} Standaard: the Move quality table = the list`, { list: L0, table: T0 });
    const back = async () => { await page.evaluate(() => window.__colonistGame._rvCloseReview?.(true)); await sleep(600); };
    // Diep, the whole game: the review's number changes, the list follows (with "Diep")
    await page.evaluate(async ({ REAL, DF }) => { const D = await import("/src/review/depth.js"); if (!REAL) { D.DEPTHS.deep.F = DF; D.DP.chunk = 8; } }, { REAL, DF });
    await page.evaluate(() => window.__colonistGame._dpSetDepth("deep")); await sleep(500);
    for (let k = 0; k < 900 && (await page.evaluate(() => !!window.__colonistGame._dpJob)); k++) await sleep(1000);
    const dv = await page.evaluate(() => { const g = window.__colonistGame, v = g._dpRv(g._rvPid); return v ? v.results.filter((x) => x.dp).length : 0; });
    ok(dv > 0, `${tag} Diep: the run re-judged moves of the game`, dv);
    const T1 = await tableAcc(); await sleep(1500); await back();
    const L1 = await listAcc(), M1 = await page.evaluate((id) => (window.__colonistGame.hist.metas.find((x) => x.id === id) || {}), gid);
    ok(T1.acc === L1 && String(M1.acc) === L1 && M1.ad === "deep" && T1.acc !== L0, `${tag} Diep: the list = the review's new number (was ${L0}), the entry says Diep`, { table: T1.acc, list: L1, entry: [M1.acc, M1.ad] });
    const mk = await page.evaluate((id) => document.querySelector(`[data-pxhg="${id}"] .px-had`)?.textContent || "", gid); ok(mk === (lang === "nl" ? "Diep" : "Deep"), `${tag} Diep: the list names the depth`, mk);
    // a list of mixed depths (critic): copies of this game's entry with Super diep, Standaard and a very long winner's name; the depth is a pill on the
    // second line, the Accuracy chip is in one slot at the right (the numbers line up), titles truncate, nothing wraps or overflows
    await page.evaluate(async ({ ex, gid }) => { const g = window.__colonistGame, H = g.hist, m0 = H.metas.find((x) => x.id === gid), { meta, format, v, ...rec } = ex;
      const long = (m) => ({ ...m, seats: m.seats.map((q, i) => (i === m.winner ? { ...q, name: "Bartholomeus van der Heijden-Oosterhout" } : q)) });
      for (const [k, o] of [["s", { ad: "super", acc: 100, end: m0.end - 1 }], ["n", { ad: undefined, acc: 8, end: m0.end - 2 }], ["l", { ad: "deep", acc: 61, end: m0.end - 3 }]]) await H.put(long({ ...m0, ...o, id: `${gid}${k}` }), rec, { quiet: true }); }, { ex, gid });
    await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(900);
    const rows = await page.evaluate(() => [...document.querySelectorAll("[data-pxhg]")].map((b) => { const c = b.querySelector(".px-chip"), n = c?.querySelector("b"), t = b.querySelector(".mn > b"), sm = b.querySelector(".mn2"), r = (e) => e?.getBoundingClientRect();
      return { id: b.dataset.pxhg, chipR: Math.round(r(c)?.right ?? -1), chipL: Math.round(r(c)?.left ?? -1), numR: Math.round(r(n)?.right ?? -1), chipH: Math.round(r(c)?.height ?? 0), pill: b.querySelector(".px-had")?.textContent || "", pillIn2: !!sm?.querySelector(".px-had"), titleCut: t ? t.scrollWidth > t.clientWidth : false, titleOneLine: t ? r(t).height < 24 : true, rowOver: r(b).right > innerWidth + 1, fs: n ? parseFloat(getComputedStyle(b.querySelector(".px-had") || n).fontSize) : 99 }; }));
    const withAcc = rows.filter((r) => r.chipR > 0);
    ok(withAcc.length >= 4 && new Set(withAcc.map((r) => r.numR)).size === 1 && new Set(withAcc.map((r) => r.chipL)).size === 1, `${tag} list: the Accuracy chips sit in one slot, the numbers line up`, withAcc.map((r) => [r.chipL, r.numR]));
    ok(withAcc.every((r) => r.chipH <= (w <= 380 ? 46 : 32)), `${tag} list: a chip never wraps (at 360 the label stacks above the number, two lines)`, withAcc.map((r) => r.chipH));
    const lab = await page.evaluate(() => [...document.querySelectorAll("[data-pxhg] .px-chip")].map((c) => { const l = c.querySelector("small").getBoundingClientRect(), n = c.querySelector("b").getBoundingClientRect(), cs = getComputedStyle(c.querySelector("small")); return { lL: Math.round(l.left), lR: Math.round(l.right), above: l.bottom <= n.top + 2, caps: cs.fontVariantCaps, nw: Math.round(n.width) }; }));
    ok(new Set(lab.map((x) => x.nw)).size === 1 && (w <= 380 ? lab.every((x) => x.above && x.caps === "all-small-caps") && new Set(lab.map((x) => x.lR)).size === 1 : new Set(lab.map((x) => x.lL)).size === 1 && lab.every((x) => !x.above)), `${tag} list: the number in one box sized for 100; ${w <= 380 ? "the label in small caps above it, right-aligned" : "the labels line up"}`, lab);
    const want = { [`${gid}`]: lang === "nl" ? "Diep" : "Deep", [`${gid}s`]: lang === "nl" ? "Super diep" : "Super deep", [`${gid}n`]: "", [`${gid}l`]: lang === "nl" ? "Diep" : "Deep" };
    ok(Object.entries(want).every(([id, p]) => { const r = rows.find((x) => x.id === id); return r && r.pill === p && (!p || r.pillIn2); }), `${tag} list: the depth is a pill on the second line (Diep, Super diep, none)`, rows.map((r) => [r.id.slice(-2), r.pill]));
    ok(rows.every((r) => r.titleOneLine && !r.rowOver) && rows.some((r) => r.titleCut), `${tag} list: a long title is cut with an ellipsis on one line, no row overflows`, rows.map((r) => [r.titleCut, r.rowOver]));
    ok(rows.every((r) => r.fs >= 11.5), `${tag} list: text >= 11.5px`, rows.map((r) => r.fs));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); const lst = page.locator(".hs-list, ul:has([data-pxhg])").first(); await lst.screenshot({ path: path.join(SHOTS, `accsync-list-${lang}-${w}.png`) }).catch(async () => page.screenshot({ path: path.join(SHOTS, `accsync-list-${lang}-${w}.png`) })); }
    await page.evaluate(async (gid) => { const H = window.__colonistGame.hist; for (const k of ["s", "n", "l"]) await H.remove(`${gid}${k}`, true); }, gid).catch(() => {});
    // Review again (Snel: the quick model, so the run is short): the numbers change again; the list follows once it is done
    await openRev(); await sleep(800);
    await page.evaluate(() => { const g = window.__colonistGame; g._dpStop?.(); g._raStart("quick"); }); await sleep(1000);
    ok(await page.evaluate(() => !!window.__colonistGame._rv.again), `${tag}: Review again runs`);
    for (let k = 0; k < 1200 && (await page.evaluate(() => !!window.__colonistGame._rv.again)); k++) await sleep(1000);
    for (let k = 0; k < 900 && (await page.evaluate(() => !!window.__colonistGame._dpJob)); k++) await sleep(1000);
    const T2 = await tableAcc(); await sleep(1500); await back();
    const L2 = await listAcc(); ok(T2.acc === L2 && T2.acc !== "", `${tag} after Review again: the list = the review`, { table: T2.acc, list: L2, before: T1.acc });
    await page.evaluate(() => window.__colonistGame._dpSetDepth?.("std")); await ctx.close();
  }
  ok(!errs.length, "no page errors", errs.slice(0, 3));
  await b.close(); console.log(fails ? `FAILED: ${fails}` : "PASS"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
