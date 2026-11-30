// v2.0.14 Accuracy and Luck over time on the Past games screen.  node tests/lucktime2014.js PORT   (server: node tests/serve.mjs ROOT PORT).  env SHOTS=dir for screenshots (dsf 2)
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8981, SHOTS = process.env.SHOTS, FIX = path.join(__dirname, "fixtures", "post199");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const LK = [0.07, null, -0.12, 0.03, -0.05, null, 0.18, -0.02];
(async () => {
  const b = await chromium.launch(); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const file = fs.readdirSync(FIX).filter((f) => f.endsWith(".json")).sort()[0], j = JSON.parse(fs.readFileSync(path.join(FIX, file), "utf8")); const { meta, format, v, ...rec } = j;
  for (const [w, h, lang, th] of [[360, 780, "en", "light"], [360, 780, "nl", "light"], [412, 923, "en", "night"]]) {
    const tag = `${w}x${h} ${lang} ${th}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(({ l, th }) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); if (th === "night") localStorage.setItem("colonist_theme", "night"); }, { l: lang, th });
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await page.evaluate(async ({ meta, rec, LK }) => { const H = window.__colonistGame.hist; await H.open(); for (let i = 0; i < LK.length; i++) { const m = { ...meta, id: meta.id + "x" + i, end: Date.now() - (LK.length - i) * 86400000, acc: 60 + ((i * 7) % 35), prov: false, result: i % 3 === 1 ? "lost" : "won" }; delete m.lk; if (LK[i] != null) m.lk = LK[i]; await H.put(m, rec, { quiet: true }); } }, { meta, rec, LK });
    await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(1000);
    const st = await page.evaluate(() => { const sv = document.querySelector(".px-prog svg.px-sc"); if (!sv) return null; const bars = [...sv.querySelectorAll("rect.lb")]; window.__d = bars[0] && [bars[0].getAttribute("class"), getComputedStyle(bars[0]).fill, getComputedStyle(bars[0]).getPropertyValue("--px-up"), [...document.styleSheets].map((s) => { try { return [...s.cssRules].filter((r) => /lb/.test(r.selectorText || "")).length; } catch (e) { return "x"; } }).join()]; const de = document.documentElement; return { svgs: document.querySelectorAll(".px-prog svg.px-sc").length, dots: sv.querySelectorAll("circle").length, bars: bars.length, up: bars.filter((r) => r.classList.contains("up")).length, dn: bars.filter((r) => r.classList.contains("dn")).length, upFill: bars.find((r) => r.classList.contains("up")) && getComputedStyle(bars.find((r) => r.classList.contains("up"))).fill, dnFill: bars.find((r) => r.classList.contains("dn")) && getComputedStyle(bars.find((r) => r.classList.contains("dn"))).fill, scroll: de.scrollWidth, cap: document.querySelector(".px-prog .px-fn")?.innerText, noFact: [...document.querySelectorAll(".px-prog .px-fn .px-n")].filter((e) => !e.dataset.fact).length }; });
    ok(!!st, `${tag}: chart renders`); if (process.env.DBG) console.log(await page.evaluate(() => window.__d));
    if (st) {
      ok(st.dots === 8 && st.bars === 6, `${tag}: 8 accuracy dots, 6 luck bars (2 games without luck show none)`, st);
      ok(st.up === 3 && st.dn === 3 && st.upFill !== st.dnFill, `${tag}: bars above zero green, below red`, [st.up, st.dn, st.upFill, st.dnFill]);
      ok(st.scroll <= w, `${tag}: no horizontal overflow`, st.scroll);
      ok(/−2%|-2%/.test(st.cap) && /(Luck|Geluk)/.test(st.cap) && /(Accuracy|Precisie)/.test(st.cap) && st.noFact === 0, `${tag}: caption of the latest game`, st.cap);
      await page.locator(".px-prog [data-pxmk]").nth(6).dispatchEvent("click").catch(() => {}); await page.locator(".px-prog [data-pxmk]").nth(6).tap({ force: true }).catch(() => {}); await sleep(300);
      const cap = await page.evaluate(() => document.querySelector(".px-prog .px-fn")?.innerText);
      ok(/\+18%/.test(cap) && /(7|Game 7|Potje 7)/.test(cap), `${tag}: tapping game 7 selects it in both charts`, cap);
      await page.locator(".px-prog [data-pxmk]").nth(1).tap({ force: true }).catch(() => {}); await sleep(300);
      const cap2 = await page.evaluate(() => document.querySelector(".px-prog .px-fn")?.innerText);
      ok(!/(Luck|Geluk)/.test(cap2), `${tag}: a game without luck shows no luck`, cap2);
      if (lang === "nl") ok(!/Accuracy|Luck|\bwon\b|\blost\b/.test(cap2 + cap), `${tag}: NL caption has no English`, cap);
      if (SHOTS) await page.locator(".px-prog").screenshot({ path: path.join(SHOTS, `progress-${w}x${h}-${lang}-${th}.png`) });
    }
    ok(!errs.length, `${tag}: no page errors`, errs.slice(0, 2));
    await ctx.close();
  }
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
