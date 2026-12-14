// w63 THE GEAR in the header row of every screen: node tests/gear-w63.js PORT   (server: node tests/serve.mjs . PORT)
// 360x780 nl light and 412x923 en dark, touch. On each tab root (Play, Daily puzzle, Review, Bots, Leaderboard) the gear sits inside the screen's own
// header row (not floating), at the top right, level with the title and at one height on every root, 44 x 44, labelled (NL "Instellingen"); a tap opens Settings and Back returns to that tab.
// In a running game the gear is at the top right of the board, level with the zoom buttons and in their shape (the ticker keeps its width); it opens Settings; Back returns to the game.
// In a past game's review the gear is in the review's bar (Ask is a disc; on a narrow phone the small line is short, "24 nov · 33/48 beoordeeld": the bar does not grow), opens Settings over the review and
// Back returns to the review; the results screen of that game has it in its top bar. Lessons (a sheet with an .hs-bar) has it too.
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8803, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 400) : ""}`); } };
// in-page: where the gear is and what is around it
const GEAR = () => {
  const gs = [...document.querySelectorAll(".sh-gear")]; const g = gs[0];
  if (!g) return { n: 0 };
  const r = g.getBoundingClientRect(), row = g.parentElement, rr = row.getBoundingClientRect();
  const h = row.querySelector(".glb-parts") || row.querySelector("h1, h3, .ticker"); const t = h?.matches("h3") && h.parentElement !== row ? h.parentElement : h; const tr = t?.getBoundingClientRect(); // the title block (title + its small line)
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { n: gs.length, shown: !g.hidden && r.width > 0, w: Math.round(r.width), h: Math.round(r.height), right: Math.round(innerWidth - r.right), top: Math.round(r.top),
    row: row.className, fixed: getComputedStyle(g).position === "fixed", label: g.getAttribute("aria-label"), onTop: !!hit && g.contains(hit),
    dy: tr ? Math.abs((r.top + r.bottom) / 2 - (tr.top + tr.bottom) / 2) : null, rowRight: Math.round(rr.right - parseFloat(getComputedStyle(row).paddingRight) - r.right) };
};
(async () => {
  const b = await chromium.launch();
  try {
    for (const [vw, vh, lang, scheme] of [[360, 780, "nl", "light"], [412, 923, "en", "dark"]]) {
      const tag = `${vw} ${lang} ${scheme}`;
      const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: scheme, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
      await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.autoDarkToast", "1"); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); } } catch (e) {} }, [lang, scheme === "dark" ? "night" : "light"]);
      const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
      const G = (f, a) => page.evaluate(f, a);
      const label = lang === "nl" ? "Instellingen" : "Settings";
      const settingsRoundTrip = async (name, sel, back, arg) => {
        await page.locator(sel).tap(); await sleep(500);
        ok(await G(() => !!document.querySelector(".sh-settings")), `[${tag}] ${name}: the gear opens Settings`);
        await page.locator(".sh-settings .st-close").tap(); await sleep(500);
        ok(await G(back, arg), `[${tag}] ${name}: Back from Settings returns there`);
      };
      // a dead leaderboard address: the Leaderboard tab shows (its board says "not reachable")
      await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`);
      await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(600);
      ok(await G(() => document.querySelectorAll(".sh-gear").length === 1), `[${tag}] one gear in the page`);
      // the tab roots
      const tops = [];
      for (const [t, row] of [["play", "sh-brand"], ["daily", "sh-title"], ["review", "hs-bar"], ["bots", "hs-bar"], ["board", "hs-bar"]]) {
        if (t !== "play") { await page.locator(`.sh-tab[data-tab=${t}]`).tap(); await sleep(900); }
        const g = await G(GEAR); tops.push(g.top);
        ok(g.shown && g.onTop, `[${tag}] ${t}: gear shown, nothing over it`, g);
        ok(g.row.includes(row) && !g.fixed, `[${tag}] ${t}: gear inside the header row (${row}), not floating`, g);
        ok(g.w >= 44 && g.h >= 44, `[${tag}] ${t}: 44 px tap target`, g);
        ok(g.right >= 8 && g.right <= 16 && g.top <= 24 && g.rowRight <= 1, `[${tag}] ${t}: top right, at the end of its row`, g);
        ok(g.dy != null && g.dy <= 10, `[${tag}] ${t}: level with the title`, g);
        ok(g.label === label, `[${tag}] ${t}: labelled ${label}`, g.label);
        await settingsRoundTrip(t, ".sh-gear", (want) => document.body.dataset.shTab === want && !document.querySelector(".sh-settings"), t);
        ok(await G((t) => document.body.dataset.shTab === t, t), `[${tag}] ${t}: still on the ${t} tab after Settings`);
      }
      ok(new Set(tops).size === 1, `[${tag}] the gear has one height on every tab root`, tops);
      // the header title does not move for the gear (Play and Review): hide it and compare
      for (const t of ["play", "review"]) {
        await page.locator(`.sh-tab[data-tab=${t}]`).tap(); await sleep(700);
        const d = await G(() => { const g = document.querySelector(".sh-gear"), row = g.parentElement, h = row.querySelector("h1, h3"); const a = [h.getBoundingClientRect(), row.getBoundingClientRect().height]; g.hidden = true; const z = [h.getBoundingClientRect(), row.getBoundingClientRect().height]; g.hidden = false; return { x: a[0].left - z[0].left, y: a[0].top - z[0].top, hh: a[1] - z[1] }; });
        ok(Math.abs(d.x) < 0.5 && Math.abs(d.y) < 0.5 && Math.abs(d.hh) < 0.5, `[${tag}] ${t}: the title and its row do not move for the gear`, d);
      }
      // a running game
      await page.locator(".sh-tab[data-tab=play]").tap(); await sleep(400);
      await page.locator(".hm-start").first().tap(); await sleep(2500);
      let g = await G(GEAR);
      ok(g.shown && g.onTop && g.row.includes("lefttop") && g.w >= 44 && g.h >= 44 && g.label === label, `[${tag}] game: gear at the top right of the board, 44 px, labelled`, g);
      const gm = await G(() => { const r = document.querySelector(".sh-gear").getBoundingClientRect(), z = document.querySelector(".board-tools").getBoundingClientRect(), st = document.querySelector("#playerStrip").getBoundingClientRect(), tk = document.querySelector("#mtop .tkrow");
        return { right: Math.round(innerWidth - r.right), dTop: Math.round(r.top - z.top), belowStrip: r.top >= st.bottom, clearOfTools: r.left > z.right + 8, inTicker: !!tk.querySelector(".sh-gear"), rad: getComputedStyle(document.querySelector(".sh-gear")).borderRadius, zrad: getComputedStyle(document.querySelector("#zoomInBtn")).borderRadius }; });
      ok(gm.right <= 16 && Math.abs(gm.dTop) <= 4 && gm.belowStrip && gm.clearOfTools && !gm.inTicker && gm.rad === gm.zrad, `[${tag}] game: level with the zoom buttons, right edge, their shape, the ticker keeps its full width`, gm);
      await settingsRoundTrip("game", ".lefttop .sh-gear", () => !document.querySelector(".sh-settings") && !window.__colonistGame.home.open && !!document.querySelector(".lefttop .sh-gear:not([hidden])"));
      await G(() => window.__colonistGame.menu.show()); await sleep(450);
      await page.locator(".sh-pause [data-menu=settings]").tap(); await sleep(500);
      ok(await G(() => !!document.querySelector(".sh-settings")), `[${tag}] game: the Pause sheet keeps its Settings row`);
      await page.locator(".sh-settings .st-close").tap(); await sleep(400);
      ok(await G(() => !!document.querySelector(".sh-pause")), `[${tag}] game: Back from Settings returns to Pause`);
      await G(() => window.__colonistGame.menu.close()); await sleep(200);
      // a past game: its review, then its results
      const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "post199", "r1.json"), "utf8")); const { meta, format, v, calib, ...rec } = j;
      await G(() => window.__colonistGame.goHome?.()); await sleep(500);
      await G(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await G(() => window.__colonistGame.histOpen()); await sleep(500);
      await G((id) => { const g = window.__colonistGame; g._pxHopen = id; g._pxHmenu = null; return g._histDraw(); }, meta.id); await sleep(300);
      await G((id) => document.querySelector(`[data-pxhopen="${id}"]`).click(), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 45000 }); await sleep(900);
      // the bar with the gear (and on a narrow phone the short small line) against the bar as it was: no gear, the full small line
      const rb = await G(() => { const g = document.querySelector(".sh-gear"), bar = g.closest(".rv-bar"); if (!bar) return null; const sh = !g.hidden, sl = bar.querySelector(".rv-sl"), ss = bar.querySelector(".rv-ss");
        const a = bar.getBoundingClientRect().height; g.hidden = true; if (sl) sl.style.display = "inline"; if (ss) ss.style.display = "none"; const z = bar.getBoundingClientRect().height; g.hidden = !sh; if (sl) sl.style.display = ""; if (ss) ss.style.display = ""; return { sh, a, z }; });
      ok(!!rb, `[${tag}] review: the gear belongs to the review's bar`, rb);
      ok(rb && rb.a <= rb.z + 0.5, `[${tag}] review: the bar is no taller than before the gear`, rb);
      ok(await G(() => { const a = document.querySelector(".rv-bar .gm-ask"); if (!a) return "no ask"; const r = a.getBoundingClientRect(); return r.width >= 44 && r.width <= 46 && !!a.getAttribute("title") && !!a.getAttribute("aria-label"); }) !== false, `[${tag}] review: Ask is a 44 px disc with its label in title and aria-label`);
      const sub = await G(() => { const s = [...document.querySelectorAll(".rv > .rv-bar small > span")].find((e) => getComputedStyle(e).display !== "none"); const lh = parseFloat(getComputedStyle(s.parentElement).lineHeight) || 16; return { cls: s.className, txt: s.textContent, lines: Math.round(s.parentElement.getBoundingClientRect().height / lh) }; });
      ok(sub.lines <= 2, `[${tag}] review: the small line takes 2 lines at most beside the gear`, sub);
      ok(vw <= 400 ? sub.cls === "rv-ss" && /^\S+ \S+ · \d+\/\d+\u00a0(beoordeeld|scored)/.test(sub.txt) : sub.cls === "rv-sl" && /\d+\u00a0(van\u00a0de|of)\u00a0\d+/.test(sub.txt), `[${tag}] review: ${vw <= 400 ? "the short form (24 nov · 33/48 scored)" : "the full form, the numbers kept together"}`, sub);
      {
        ok(rb?.sh, `[${tag}] review: room in the bar, the gear shows`, rb);
        g = await G(GEAR); ok(g.onTop && g.w >= 44 && g.h >= 44 && g.right <= 16, `[${tag}] review: gear at the top right, 44 px`, g);
        await settingsRoundTrip("review", ".rv .sh-gear", () => !document.querySelector(".sh-settings") && !!document.querySelector(".rv .rv-tabs"));
      }
      await G(() => { try { window.__colonistGame._rvCloseReview(true); } catch (_) {} }); await sleep(600);
      g = await G(GEAR);
      ok(g.shown && g.onTop && g.row.includes("gs-top") && g.w >= 44 && g.right <= 16, `[${tag}] results of the past game: gear in its top bar`, g);
      ok(await G(() => ![...document.querySelectorAll(".gs-top *")].some((e) => !e.closest("svg") && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)), `[${tag}] results: no label in the top bar cut short`);
      await settingsRoundTrip("results", ".gs-top .sh-gear", () => !document.querySelector(".sh-settings") && !!document.querySelector(".gs-top .sh-gear:not([hidden])"));
      // Lessons: a sheet with an .hs-bar, opened over Home
      await G(() => window.__colonistGame.goHome?.()); await sleep(500); await G(() => window.__colonistGame.lessonsOpen?.()); await sleep(800);
      const lb = await G(() => { const g = document.querySelector(".sh-gear"), bar = g.closest(".hs-bar"); if (!bar) return null; const sh = !g.hidden; g.hidden = true; const z = bar.getBoundingClientRect().height; g.hidden = !sh; return { sh, a: bar.getBoundingClientRect().height, z }; });
      ok(!!lb && lb.a - lb.z <= 20, `[${tag}] Lessons: the gear belongs to its bar, the bar grows by one subtitle line at most`, lb);
      g = await G(GEAR); ok(g.shown && g.onTop && g.right <= 16, `[${tag}] Lessons: gear shown at the top right`, g);
      ok(errs.length === 0, `[${tag}] no page errors`, errs.slice(0, 3));
      await ctx.close();
    }
  } finally { await b.close(); }
  console.log(`${checks - fails}/${checks} ok`); process.exit(fails ? 1 : 0);
})();
