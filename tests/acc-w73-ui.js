// w73 the Move quality table in the browser: every column adds up (Great..Blunder = Moves scored), a seat with few scored moves shows a rough "~NN" with its reason,
// the footnote "Accuracy includes your start picks." / "Precisie telt ook je startkeuzes mee.", no overflow at 360 and 412, text >= 11.5px.
//   node tests/acc-w73-ui.js PORT   (server: node tests/serve.mjs ROOT PORT)   env SHOTS=dir: the table at 360x780 NL light and 412x923 EN dark
// Fixture: tests/fixtures/post199/r1.json with seat 2's scored moves after its first 6 turned into "no real choice" (as tests/acc-w73.js "r1few"), and r2 as it is.
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8781, SHOTS = process.env.SHOTS, FIX = path.join(__dirname, "fixtures", "post199");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const fewOf = (j, q = 2, keep = 6) => { const c = JSON.parse(JSON.stringify(j)); let k = 0; c.rv.reviews[q].results = c.rv.reviews[q].results.map((x) => (x.skip || ++k <= keep ? x : { ...x, skip: "trivial", trivial: true, acc: null })); c.rv.reviews[q].fmt = 6; c.meta = { ...c.meta, id: `${c.meta.id}f` }; return c; };
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  const r1 = fewOf(JSON.parse(fs.readFileSync(path.join(FIX, "r1.json"), "utf8"))), r2 = JSON.parse(fs.readFileSync(path.join(FIX, "r2.json"), "utf8"));
  const RUNS = [[360, 780, "nl", "light"], [412, 923, "en", "dark"], [360, 780, "en", "light"]];
  for (const [w, h, lang, th] of RUNS) {
    const tag = `${w}x${h} ${lang} ${th}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    const page = await ctx.newPage(); page.on("pageerror", (e) => ok(false, `${tag}: page error`, String(e).slice(0, 200)));
    await page.addInitScript(({ l, th }) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); if (th === "dark") localStorage.setItem("colonist.palette", "night"); }, { l: lang, th });
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    for (const j of [r1, r2]) { const { meta, format, v, ...rec } = j; await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec }); }
    for (const j of [r1, r2]) {
      const id = j.meta.id, few = j === r1, k = `${tag} ${id.slice(-5)}`;
      await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(800);
      await page.evaluate((id) => window.__colonistGame.histView(id, "review"), id); await page.waitForSelector(".rv .rv-tabs", { timeout: 30000 }); await sleep(1200);
      await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "game"; g._rvDrawReview(); }); await page.waitForSelector(".px-qt", { timeout: 20000 }); await sleep(600);
      const t = await page.evaluate(() => {
        const tb = document.querySelector(".px-qt table"), rows = [...tb.querySelectorAll("tbody tr")], cols = tb.querySelectorAll("thead th.hd").length;
        const num = (td) => { const t2 = td.querySelector("b")?.innerText.trim() || ""; return t2 === "·" ? 0 : +t2.replace(/[^\d]/g, "") || 0; };
        const col = (c) => ({ sum: rows.reduce((a, r) => a + num(r.querySelectorAll("td")[c]), 0), n: +(tb.querySelectorAll("tfoot tr.mv td")[c]?.firstChild?.textContent || "").replace(/[^\d]/g, ""), acc: tb.querySelectorAll("tfoot tr.ac td")[c]?.innerText.replace(/\s+/g, " ").trim(), why: tb.querySelectorAll("tfoot tr.ac td")[c]?.querySelector(".qt-why")?.innerText || "" });
        const card = document.querySelector(".px-qt"), W = innerWidth, small = [];
        card.querySelectorAll("*").forEach((e) => { if (!e.childNodes.length || ![...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) return; const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 11.5) small.push(`${fs}px "${e.textContent.trim().slice(0, 20)}"`); });
        const over = [...card.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > W + 1 || r.left < -1); }).length;
        return { cols: [...Array(cols).keys()].map(col), note: card.querySelector(".qt-acn")?.innerText || "", fewNote: card.querySelector(".qt-few")?.innerText || "", small, over, sw: document.documentElement.scrollWidth, W };
      });
      t.cols.forEach((c, i) => ok(c.sum === c.n, `${k} column ${i}: Great..Blunder add up to Moves scored`, c));
      ok(t.note === (lang === "nl" ? "Precisie telt ook je startkeuzes mee." : "Accuracy includes your start picks."), `${k}: the Accuracy footnote`, t.note);
      if (few) { const fc = t.cols.find((c) => c.n < 8); ok(!!fc && /^~\d+/.test(fc.acc) && (lang === "nl" ? /^weinig keuze$/ : /^few real choices$/).test(fc.why) && fc.n === 6, `${k}: few moves scored: a rough "~NN" with the reason (the count right under it, in Moves scored)`, fc); ok(/^~ = /.test(t.fewNote), `${k}: the "~" legend`, t.fewNote); }
      else ok(t.cols.every((c) => !/~/.test(c.acc)), `${k}: no rough number when every seat has enough moves`, t.cols.map((c) => c.acc));
      ok(!t.over && t.sw <= t.W + 1, `${k}: no overflow`, { over: t.over, sw: t.sw }); ok(!t.small.length, `${k}: text >= 11.5px`, t.small.slice(0, 3));
      if (SHOTS && few && (tag === "360x780 nl light" || tag === "412x923 en dark")) { fs.mkdirSync(SHOTS, { recursive: true }); for (let a = 0; a < 5; a++) { try { await sleep(400); await page.locator(".px-qt").scrollIntoViewIfNeeded(); await page.locator(".px-qt").screenshot({ path: path.join(SHOTS, `move-quality-${w}x${h}-${lang}-${th}.png`) }); break; } catch (e) { if (a === 4) throw e; } } /* (the page may redraw the card once) */ await page.screenshot({ path: path.join(SHOTS, `game-tab-${w}x${h}-${lang}-${th}.png`) }); }
    }
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `FAILED: ${fails}` : "PASS"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
