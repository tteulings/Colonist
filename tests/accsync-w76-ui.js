// w76 the games list follows the review in real use (user, live 2.0.81: "Lijst update nog steeds niet in reviews": 30 Nov, the list 53, the
// review's Move quality table 67). tests/accsync-w75-ui.js drives the screens by calls and stays on the review until every write is done; a
// person taps Back, and at Diep the whole-game Deep run (it resumes by itself when a past game opens) goes on after Back, for minutes on a phone.
//   A  Standaard, an entry written by an older version (Accuracy 53, today's review says otherwise): open from the list (row, Open), Back at once
//      (within the half second the entry's write used to wait: it was lost)
//   B  the same, Back after a few seconds (and a reload)
//   C  Diep: Back early in the Deep run; the run ends in the background; the row must show what the review then shows, without opening it
//   node tests/accsync-w76-ui.js PORT   (server: node tests/serve.mjs . PORT)   ~2-4 min (Diep at 24 futures)
const { chromium } = require("playwright"); const path = require("path"); const fs = require("fs");
const port = +process.argv[2] || 8790;
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const ex = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "ui191-game.json"), "utf8")), gid = ex.meta.id;
  const b = await chromium.launch({ args: ["--no-sandbox"] }), errs = [];
  const start = async () => {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" }), page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(() => { if (sessionStorage.getItem("w76init")) return; sessionStorage.setItem("w76init", "1"); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", "nl"); });
    const boot = async () => { await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await page.evaluate(async () => { const D = await import("/src/review/depth.js"); D.DEPTHS.deep.F = 24; D.DP.chunk = 8; }); };
    await page.goto(`http://localhost:${port}/`); await boot();
    // the entry as an older version wrote it: Accuracy 53 (today's review of these stored moves says 79), today's format (the list does not rescore it)
    await page.evaluate(async (ex) => { const g = window.__colonistGame; const { meta, format, v, ...rec } = ex; await g.hist.put({ ...meta, acc: 53, fmt: 6 }, rec, { quiet: true }); }, ex);
    const P = {
      page, ctx, boot,
      row: () => page.evaluate((id) => document.querySelector(`[data-pxhg="${id}"] .px-chip b`)?.textContent.replace(/\D+/g, "") || "", gid),
      entry: () => page.evaluate((id) => { const m = window.__colonistGame.hist.metas.find((x) => x.id === id); return [m?.acc, m?.ad || ""]; }, gid),
      table: () => page.evaluate(() => document.querySelector(".px-qt tfoot tr.ac td.you b")?.textContent.replace(/\D+/g, "") || ""),
      job: () => page.evaluate(() => { const j = window.__colonistGame._dpJob; return j ? [j.decDone, j.dec] : null; }),
      list: async () => { await page.evaluate(() => window.__colonistGame.histOpen()); await page.waitForSelector(`[data-pxhg="${gid}"]`, { timeout: 10000 }); await sleep(800); },
      open: async () => { if (!(await page.$(`[data-pxhopen="${gid}"]`))) await page.click(`[data-pxhg="${gid}"]`); await page.waitForSelector(`[data-pxhopen="${gid}"]`); await page.click(`[data-pxhopen="${gid}"]`); await page.waitForSelector(".rv [data-rvclose]", { timeout: 20000 }); },
      back: async () => { await page.click(".rv [data-rvclose]"); await page.waitForSelector(`[data-pxhg="${gid}"]`, { timeout: 10000 }); },
    };
    return P;
  };
  // A + B: Standaard
  {
    const P = await start();
    await P.list(); const L0 = await P.row();
    // Back within half a second of the review's first draw (its entry check runs there; the write waited 500 ms and was lost after Back)
    await P.page.click(`[data-pxhg="${gid}"]`); await P.page.waitForSelector(`[data-pxhopen="${gid}"]`); await P.page.click(`[data-pxhopen="${gid}"]`);
    await P.page.waitForFunction(() => { const b = document.querySelector(".rv [data-rvclose]"); if (b) b.click(); return !!b; }, null, { polling: 10, timeout: 20000 });
    await P.page.waitForSelector(`[data-pxhg="${gid}"]`, { timeout: 10000 }); await sleep(2500);
    const LA = await P.row(), EA = await P.entry();
    await P.open(); await P.page.waitForSelector(".px-qt", { timeout: 20000 }); await sleep(3000); const T = await P.table();
    ok(L0 === "53" && T !== "" && T !== "53", "Standaard: the old entry says 53, the review today's number", { list: L0, table: T });
    ok(LA === T && String(EA[0]) === T, "A Standaard, Back at once: the row shows the review's Accuracy", { table: T, row: LA, entry: EA });
    await P.back(); await sleep(2000); const LB = await P.row();
    ok(LB === T, "B Standaard, Back after a look: the row = the review", { table: T, row: LB });
    await P.page.reload(); await P.boot(); await P.list(); const LR = await P.row();
    ok(LR === T, "B after a reload: the row = the review (stored)", { table: T, row: LR });
    await P.ctx.close();
  }
  // C: Diep, Back during the run, the run ends in the background
  {
    const P = await start();
    await P.list(); await P.open(); await P.page.waitForSelector(".px-qt", { timeout: 20000 });
    await P.page.evaluate(() => window.__colonistGame._dpSetDepth("deep"));
    await P.page.evaluate(() => { window.__w76hide = false; Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__w76hide === true }); });
    let j = null; for (let k = 0; k < 600; k++) { await sleep(50); j = await P.job(); if (j && j[0] >= 1) break; }
    // the run holds while the page is hidden (src/review-depth.js _dpAwake): hidden for the moment of Back, so the rest of the run surely
    // happens after Back, in the background (on a phone a Deep run takes minutes; a person does not wait for it)
    await P.page.evaluate(() => { window.__w76hide = true; });
    await sleep(1500); j = await P.job(); const T0 = await P.table();
    ok(!!j && j[0] < j[1], "C Diep: Back while the Deep run is under way", { job: j, table: T0 });
    await P.back(); await sleep(500);
    await P.page.evaluate(() => { window.__w76hide = false; });
    for (let k = 0; k < 900 && (await P.job()); k++) await sleep(1000);
    await sleep(2500);
    const LC = await P.row(), EC = await P.entry();
    await P.page.reload(); await P.boot(); await P.list(); const LR = await P.row();
    await P.open(); await P.page.waitForSelector(".px-qt", { timeout: 20000 }); await sleep(3000); const T = await P.table(); const busy = await P.job();
    ok(!busy && T !== "", "C the review after the run: Diep, done", { table: T, job: busy });
    ok(LC === T && String(EC[0]) === T && EC[1] === "deep", "C the run ended in the background: the row shows the review's Accuracy (Diep) without opening it", { table: T, row: LC, entry: EC });
    ok(LR === T, "C after a reload: the row = the review", { table: T, row: LR });
    await P.page.evaluate(() => window.__colonistGame._dpSetDepth?.("std"));
    await P.ctx.close();
  }
  ok(!errs.length, "no page errors", errs.slice(0, 3));
  await b.close(); console.log(fails ? `FAILED: ${fails}` : "PASS"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
