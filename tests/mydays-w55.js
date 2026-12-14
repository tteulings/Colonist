// w55 MY DAYS, visual (the Daily puzzle tab, src/puzzle-ui.js histHtml): node tests/mydays-w55.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// A summary row (streak with the sun, best streak, % best moves, average win-chance cost) and a class mix bar; a 5-week grid (Monday first) with each day in its
// class colour and icon (the review's badges, src/quality-icons.js), missed days dashed, today ringed, the current streak as a connected gold run with the sun on its
// head. A tap on a day opens a sheet: the class, the cost, your letter and the best letter, "See the puzzle"; a missed day offers the puzzle as practice.
// r1 (critic): the streak a blue line (no result colour) with the sun at its end, off today's ink ring; a date and a level mark in every day; counts on the mix bar;
// a caption over the level tiles; NL month lowercase; before the first play the grid keeps 4 weeks at least, those days missed (practisable).
// Checks: the grid has 4-5 weeks, the colours follow the saved results, a tap opens that day, no sideways overflow at 360, taps >= 40 px, text >= 11.5 px, night palette.
// SHOTS (SHOTS env or argv[3]): NL light 360x780 and EN night 412x923, the card and the day sheet. BEFORE=1 only takes the shots (for the old card).
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8955, SHOTS = process.env.SHOTS || process.argv[3], BEFORE = !!process.env.BEFORE;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { if (BEFORE) return; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const URL = `http://localhost:${port}/index.html`;
const NOW = "2026-12-13T10:00:00+01:00"; // a Sunday: the grid ends on today
// the seeded history, days before today (1 = yesterday): the class wanted; missing = not played
const PLAN = { 1: "best", 2: "good", 3: "best", 4: "could", 6: "mistake", 7: "best", 8: "blunder", 9: "good", 11: "best", 12: "best", 13: "could", 16: "good", 17: "best", 20: "mistake", 22: "best", 23: "good" };

async function open(browser, { vw = 412, vh = 923, lang = "en", pal = "night", today = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light" });
  await ctx.clock.install({ time: new Date(NOW) });
  await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); } } catch (_) {} }, [lang, pal === "night" ? "night" : "light"]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(URL); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(300);
  const G = (f, a) => page.evaluate(f, a);
  // seed the days with real answers: for each day its own puzzle and an option that grades to the planned class (else the nearest the puzzle has)
  const seeded = await G(async ([plan, withToday]) => {
    const P = await import("/src/puzzle.js"), L = (await P.loadBank()).list, t = P.today(), days = {};
    const want = Object.entries(plan).map(([k, c]) => [t - +k, c]); if (withToday) want.push([t, "good"]);
    for (const [d, cls] of want) { const i = P.dayIndex(d, L), p = L[i]; let c = p.c.findIndex((_, k) => P.grade(p, k)?.cls === cls); if (c < 0) c = cls === "best" ? 0 : p.c.length - 1; const g = P.grade(p, c); days[d] = { i, c, cls: g.cls, loss: g.loss, src: p.src, ts: 1 }; }
    localStorage.setItem(P.KEY, JSON.stringify({ days, practice: 0 })); return { t, days };
  }, [PLAN, today]);
  await page.click('[data-tab="daily"]'); await sleep(400);
  return { ctx, page, errs, G, seeded };
}
const shot = async (page, f, sel) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); if (sel) await page.locator(sel).scrollIntoViewIfNeeded(); await sleep(150); await page.screenshot({ path: path.join(SHOTS, f) }); };
const QOF = { best: "best", good: "good", could: "weak", mistake: "mistake", blunder: "blunder" };

(async () => {
  const browser = await chromium.launch();
  for (const v of [{ vw: 360, vh: 780, lang: "nl", pal: "light", tag: "nl-light-360" }, { vw: 412, vh: 923, lang: "en", pal: "night", tag: "en-night-412", today: true }]) {
    const { page, G, errs, ctx, seeded } = await open(browser, v);
    if (!BEFORE) await page.waitForSelector(".pz-hist .pz-dlv", { timeout: 8000 }).catch(() => {});
    await shot(page, `${v.tag}-card.png`, ".pz-hist");
    if (BEFORE) { await ctx.close(); continue; }
    const g = await G(() => { const h = document.querySelector(".pz-hist"), cells = [...h.querySelectorAll(".pz-dc")];
      const dn = (c) => c.querySelector(".pz-dnil"), cr = h.getBoundingClientRect();
      return { n: cells.length, wd: h.querySelectorAll(".pz-wd small").length, mon: h.querySelector(".pz-mon")?.textContent, left: cells[0].getBoundingClientRect().left - cr.left, ink: getComputedStyle(h.querySelector("h2")).color,
        runc: getComputedStyle(document.documentElement).getPropertyValue("--pz-run").trim(), mixt: [...h.querySelectorAll(".pz-mixn span")].map((i) => i.textContent),
        mixc: (() => { const lum = (c) => { const m = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x = +x / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
          const sp = h.querySelector(".pz-mixn span"); if (!sp) return 0; const a = lum(getComputedStyle(sp).color), b = lum(getComputedStyle(h).backgroundColor); return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10; })(),
        cw: Math.round(cells[0].getBoundingClientRect().width * 10) / 10, cardB: h.getBoundingClientRect().bottom, lvTiles: [...h.querySelectorAll(".pz-lv .pz-lvm")].map((m) => getComputedStyle(m).color), inkc: getComputedStyle(h).color,
        lvm: (() => { const m = h.querySelector(".pz-lvm"); if (!m) return null; const r = m.querySelector("svg").getBoundingClientRect(); return { w: r.width, h: r.height, c: getComputedStyle(m).color, bar: m.querySelector("rect").getAttribute("width") }; })(),
        today: (() => { const c = h.querySelector(".pz-dc.now").getBoundingClientRect(); return { l: c.left, r: c.right, t: c.top, b: c.bottom }; })(), cap: h.querySelector(".pz-lvcap")?.textContent,
        cells: cells.map((c) => ({ dn: c.querySelector(".pz-dn")?.textContent, nil: dn(c) ? getComputedStyle(dn(c)).borderTopStyle : "", sunR: (() => { const s = c.querySelector(".dl-sun"); return s ? (({ left, right, top, bottom }) => ({ left, right, top, bottom }))(s.getBoundingClientRect()) : null; })(), cb: c.getBoundingClientRect().bottom, sunIn: (() => { const s = c.querySelector(".dl-sun"); if (!s) return null; const a = s.getBoundingClientRect(), b = c.getBoundingClientRect(); return a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5; })(), d: +c.dataset.day, cls: [...c.classList].join(" "), btn: c.tagName === "BUTTON", al: c.getAttribute("aria-label") || "", bg: getComputedStyle(c).backgroundColor, bs: getComputedStyle(c).borderTopStyle, sh: getComputedStyle(c).boxShadow, sun: !!c.querySelector(".dl-sun") })),
        stats: [...h.querySelectorAll(".pz-st")].map((s) => s.innerText.replace(/\s+/g, " ")), mix: [...h.querySelectorAll(".pz-mix i")].map((i) => [i.className, +i.style.flexGrow]),
        qcol: Object.fromEntries(["best", "good", "weak", "mistake", "blunder"].map((q) => [q, getComputedStyle(document.documentElement).getPropertyValue(`--q-${q}`).trim()])) }; });
    const t = seeded.t, byDay = Object.fromEntries(g.cells.map((c) => [c.d, c]));
    const first = Math.min(...Object.keys(seeded.days).map(Number)), wk0 = (d) => d - (((d - (t - 6)) % 7) + 7) % 7, start = Math.max(t - 34, Math.min(wk0(first), t - 27)); // (t is a Sunday)
    ok(g.n === t - start + 1 && g.n >= 28 && g.wd === 7, `${v.tag}: the grid: whole weeks from the first play's week (4 at least, 5 at most) under 7 weekday letters`, [g.n, g.wd]);
    ok(g.cells[g.n - 1].d === t && g.cells[0].d === start, `${v.tag}: Monday first, ending on this week (today a Sunday: the last cell)`, [g.cells[0].d, g.cells[g.n - 1].d, t]);
    ok(g.cells.every((c) => +c.dn > 0), `${v.tag}: every day shows its date`);
    ok(g.left >= 6, `${v.tag}: the leftmost day is not clipped`, g.left);
    ok(v.lang === "nl" ? /^[a-z]{3}( – [a-z]{3})?$/.test(g.mon) : /^[A-Z][a-z]{2}( – [A-Z][a-z]{2})?$/.test(g.mon), `${v.tag}: the month header (NL lowercase)`, g.mon);
    const wrong = Object.entries(seeded.days).filter(([d, a]) => +d >= start && !(byDay[d] && byDay[d].cls.includes(`q-${QOF[a.cls]}`) && byDay[d].btn));
    ok(!wrong.length, `${v.tag}: every played day has its class colour and is a button`, wrong.slice(0, 3));
    const tint = Object.entries(seeded.days).filter(([d]) => +d >= start).every(([d, a]) => { const bg = byDay[d].bg; return bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent"; });
    ok(tint, `${v.tag}: played days are filled (the class colour, tinted)`);
    const icons = await G(() => [...document.querySelectorAll(".pz-hist .pz-dc.played")].every((c) => c.querySelector(".qi")));
    ok(icons, `${v.tag}: each played day carries the class icon (colour is not the only signal)`);
    const missed = g.cells.filter((c) => c.d < t && c.d >= first && !seeded.days[c.d]), old = g.cells.filter((c) => c.d < first);
    ok(old.length >= 1 && old.every((c) => c.cls.includes("old") && !c.nil && c.btn && !c.cls.includes("miss") && /before your first day|voor je eerste dag/.test(c.al)), `${v.tag}: days before the first play: plain faint cells, no dashes, still a tap`, old.length);
    ok(g.cw >= 42, `${v.tag}: the cells are 42 px+ wide`, g.cw);
    ok(g.lvm && Math.round(g.lvm.w) === 14 && Math.round(g.lvm.h) === 12 && g.lvm.bar === "3.5" && g.lvm.c === g.inkc, `${v.tag}: the level mark: 14x12, bars 3.5, in ink (no result hue)`, [g.lvm, g.inkc]);
    ok(g.mixc >= 4.5, `${v.tag}: the mix bar counts read at 4.5:1 or more`, g.mixc);
    ok(missed.length >= 5 && missed.every((c) => c.cls.includes("miss") && c.nil === "dashed" && /not solved|niet opgelost/.test(c.al)), `${v.tag}: missed days a dashed empty circle (and say so)`, missed.length);
    ok(byDay[t].cls.includes("now") && byDay[t].sh.includes(g.ink), `${v.tag}: today ringed in ink (no result or streak colour)`, [byDay[t].sh, g.ink]);
    ok(g.runc && !Object.values(g.qcol).map((x) => x.toLowerCase()).includes(g.runc.toLowerCase()), `${v.tag}: the streak line has its own colour`, [g.runc, g.qcol]);
    const sc = g.cells.find((c) => c.sun), T = g.today, ov = sc && sc.d !== t && !(sc.sunR.right < T.l - 4 || sc.sunR.left > T.r + 4 || sc.sunR.bottom < T.t - 4 || sc.sunR.top > T.b + 4);
    ok(sc && sc.sunR.bottom <= g.cardB - 3, `${v.tag}: the sun stays inside the card`, sc && [sc.sunR.bottom, g.cardB]);
    ok(g.lvTiles.length && g.lvTiles.every((c) => c === g.inkc), `${v.tag}: the level tiles use the same ink bars (no level colours)`, g.lvTiles);
    ok(sc && sc.sunR.top >= sc.cb - 3 && !ov, `${v.tag}: the sun at the end of the streak line, in the gap under its day (off today's ring)`, sc && [sc.sunR, sc.cb]);
    ok(g.mixt.length === g.mix.length && g.mixt.every((x, k) => +x === g.mix[k][1]), `${v.tag}: the counts on the mix bar`, g.mixt);
    ok(/Best move by level|Beste zet per niveau/.test(g.cap || ""), `${v.tag}: one caption over the level tiles`, g.cap);
    const run = g.cells.filter((c) => c.cls.includes(" run")).map((c) => c.d), head = g.cells.filter((c) => c.sun).map((c) => c.d);
    const expRun = v.today ? [t - 4, t - 3, t - 2, t - 1, t] : [t - 4, t - 3, t - 2, t - 1];
    ok(JSON.stringify(run) === JSON.stringify(expRun) && head.length === 1 && head[0] === expRun[expRun.length - 1], `${v.tag}: the current streak is one connected run, the sun on its head`, { run, head });
    const bests = Object.values(seeded.days).filter((a) => a.cls === "best").length, n = Object.keys(seeded.days).length;
    ok(g.stats.length === 4 && g.stats[0].startsWith(String(expRun.length)) && g.stats[2].startsWith(`${Math.round((100 * bests) / n)}%`), `${v.tag}: the summary: streak, best streak, % best, average Δ`, g.stats);
    ok(g.mix.length >= 4 && g.mix.reduce((s, [, f]) => s + f, 0) === n, `${v.tag}: the class mix bar adds up to the days played`, g.mix);
    // w55 the level: every past day (and today once solved) carries the puzzle badge's bars, the level from the puzzle module; no level on today unsolved or later
    const lv = await G(async () => { const P = await import("/src/puzzle.js"), L = (await P.loadBank()).list, A = P.loadAll().days, t = P.today(), ui = window.__colonistGame.dailyUi.pz;
      return [...document.querySelectorAll(".pz-hist .pz-dc")].map((c) => { const d = +c.dataset.day, p = ui.dayPuzzle(d, A[d], L), first = Math.min(...Object.keys(A).map(Number)), want = A[d] || (d < t && d >= first) ? P.difficultyOf(p) : 0, ic = c.querySelector(".pz-lvm");
        return { d, want, got: ic ? +[...ic.classList].find((x) => /^d\d$/.test(x)).slice(1) : 0, attr: +(c.dataset.diff || 0) }; }); });
    const bad = lv.filter((x) => x.got !== x.want || x.attr !== x.want);
    ok(!bad.length && lv.filter((x) => x.got).length >= 20, `${v.tag}: each day's level icon matches difficultyOf (none on upcoming days)`, bad.slice(0, 3));
    ok(lv.filter((x) => x.d > t).every((x) => !x.got) && (v.today || !lv.find((x) => x.d === t).got), `${v.tag}: no level shown for today unsolved or later (no spoilers)`);
    const split = await G(async () => { const P = await import("/src/puzzle.js"), L = (await P.loadBank()).list, A = P.loadAll().days, ui = window.__colonistGame.dailyUi.pz, by = {};
      Object.keys(A).forEach((d) => { const v = P.difficultyOf(ui.dayPuzzle(+d, A[d], L)); by[v] = by[v] || [0, 0]; by[v][1]++; if (A[d].cls === "best") by[v][0]++; });
      return { want: Object.keys(by).sort().map((v) => `${v}:${by[v][0]}/${by[v][1]}`).join(" "), got: [...document.querySelectorAll(".pz-lv")].map((e) => `${e.dataset.lv}:${e.querySelector("b").textContent}`).join(" ") }; });
    ok(split.got && split.got === split.want, `${v.tag}: the best-move split per level`, split);
    const words = await G(() => document.querySelector(".pz-hist").innerText.replace(/\s+/g, " "));
    ok(words.length < 260, `${v.tag}: little text in the card`, words);
    if (v.lang === "nl") ok(!/\b(Streak|Best|Avg|days|Today)\b/.test(words) && /Reeks/.test(words), "NL: no English left", words);
    // sizes and overflow
    const sz = await G(() => { const h = document.querySelector(".pz-hist"), r = h.getBoundingClientRect();
      const taps = [...h.querySelectorAll("button")].map((b) => b.getBoundingClientRect()).filter((b) => b.width && (b.width < 40 || b.height < 40)).length;
      const small = [...h.querySelectorAll("*")].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 11.5).map((e) => e.className + ":" + getComputedStyle(e).fontSize);
      const wide = [...h.querySelectorAll("*")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); }).map((e) => e.className);
      return { taps, small, wide, page: document.documentElement.scrollWidth - innerWidth, n: h.querySelectorAll("button").length }; });
    ok(sz.taps === 0 && sz.n >= 28, `${v.tag}: every day is a tap of 40 px or more`, sz);
    ok(!sz.small.length, `${v.tag}: no text under 11.5 px`, sz.small);
    ok(sz.page <= 0 && !sz.wide.length, `${v.tag}: no sideways overflow`, sz.wide.slice(0, 4));
    // tap a played day: the sheet
    const pick = Object.keys(seeded.days).map(Number).filter((d) => d < t && seeded.days[d].cls !== "best" && seeded.days[d].loss > 0).sort((x, y) => y - x)[v.today ? 1 : 0]; // a day that was not the best move
    await page.locator(`.pz-dc[data-day="${pick}"]`).tap(); await page.waitForSelector('[data-dl-sheet="pzday"] .pz-let', { timeout: 8000 }); await sleep(400);
    const sh = await G((d) => { const s = document.querySelector('[data-dl-sheet="pzday"]'); return { lv: s.querySelector(".pz-dsh-lv .pz-lvchip")?.className, lvc: (() => { const m = s.querySelector(".pz-dsh-lv .pz-lvm"); return m ? [getComputedStyle(m).color, getComputedStyle(s.querySelector(".sh-sheet")).color] : null; })(), lvt: s.querySelector(".pz-dsh-lv")?.innerText, t: s.innerText.replace(/\s+/g, " "), let: [...s.querySelectorAll(".pz-let")].map((e) => e.textContent), q: s.querySelector(".pz-dsh-v")?.className, see: !!s.querySelector("[data-s=see]"), r: s.querySelector(".sh-sheet").getBoundingClientRect().right - innerWidth }; }, pick);
    const a = seeded.days[pick];
    ok(sh.q.includes(`q-${QOF[a.cls]}`) && new RegExp(`−${a.loss}%`).test(sh.t) && sh.let.length === 2 && sh.let.every((x) => /^[A-J]$/.test(x)) && sh.let[0] !== sh.let[1], `${v.tag}: a day opens its sheet: the class, −Δ, your letter and the best letter`, sh);
    ok(sh.lvc && sh.lvc[0] === sh.lvc[1], `${v.tag}: the sheet's level mark is the grid's ink bars`, sh.lvc);
    ok(sh.lv && sh.lv.includes(`d${lv.find((x) => x.d === pick).want}`) && /Easy|Medium|Hard|Makkelijk|Gemiddeld|Moeilijk/.test(sh.lvt), `${v.tag}: the sheet shows the level badge`, [sh.lv, sh.lvt]);
    await shot(page, `${v.tag}-sheet.png`);
    await page.click("[data-s=see]"); await page.waitForSelector(".pz-verdict", { timeout: 15000 }); await sleep(200);
    const rv = await G(() => ({ i: window.__colonistGame.dailyUi.pz.screen?.index, day: window.__colonistGame.dailyUi.pz.screen?.day, pr: window.__colonistGame.dailyUi.pz.screen?.practice }));
    ok(rv.i === a.i && rv.day === pick && !rv.pr, `${v.tag}: "See the puzzle" opens that day's reveal`, rv);
    await page.click("[data-pz-a=back]").catch(() => G(() => window.__colonistGame.dailyUi.back())); await sleep(400);
    // a missed day: practice that day's puzzle
    const m = missed[0].d; await page.locator(`.pz-dc[data-day="${m}"]`).tap(); await page.waitForSelector('[data-dl-sheet="pzday"]'); await sleep(200);
    await page.waitForSelector('[data-dl-sheet="pzday"] .pz-dsh-lv', { timeout: 8000 }).catch(() => {});
    const ms = await G(() => document.querySelector('[data-dl-sheet="pzday"]').innerText.replace(/\s+/g, " "));
    ok(/Easy|Medium|Hard|Makkelijk|Gemiddeld|Moeilijk/.test(ms), `${v.tag}: a missed day's sheet shows its level too`, ms);
    ok(/Not solved|Niet opgelost/.test(ms) && /Practi|Oefen/.test(ms) && /Doesn't count for your streak|Telt niet mee voor je reeks/.test(ms), `${v.tag}: a missed day offers its puzzle as practice, it doesn't count`, ms);
    ok(await G(() => !!document.querySelector('[data-dl-sheet="pzday"] .pz-dsh-v.miss .pz-dnil')), `${v.tag}: the missed box has the dashed circle`);
    await shot(page, `${v.tag}-missed-sheet.png`);
    await page.click("[data-s=see]"); await page.waitForSelector(".pz-task", { timeout: 15000 }); await sleep(200);
    const pr = await G(async (d) => { const P = await import("/src/puzzle.js"), L = (await P.loadBank()).list, s = window.__colonistGame.dailyUi.pz.screen; return { ok: s.practice && s.index === P.dayIndex(d, L), days: Object.keys(P.loadAll().days).length }; }, m);
    ok(pr.ok && pr.days === Object.keys(seeded.days).length, `${v.tag}: the missed day's own puzzle, as practice (counts nothing)`, pr);
    await G(() => window.__colonistGame.dailyUi.back()); await sleep(300);
    // today, not solved: the cell opens today's puzzle straight away
    if (!v.today) { await page.locator(`.pz-dc[data-day="${t}"]`).tap(); await page.waitForSelector(".pz-task", { timeout: 15000 });
      ok(await G(async () => { const P = await import("/src/puzzle.js"), s = window.__colonistGame.dailyUi.pz.screen; return !s.practice && s.day === P.today(); }), `${v.tag}: today's cell opens today's puzzle`);
      await G(() => window.__colonistGame.dailyUi.back()); await sleep(300); }
    if (v.pal === "night") { const nc = await G(() => ({ pal: document.documentElement.dataset.palette, bg: getComputedStyle(document.querySelector(".pz-hist")).backgroundColor, ink: getComputedStyle(document.querySelector(".pz-st b")).color }));
      ok(nc.pal === "night" && nc.bg !== nc.ink, "night: the card is in the night palette", nc); }
    ok(errs.length === 0, `${v.tag}: no page errors`, errs);
    await ctx.close();
  }
  // an empty history: the grid still shows, no stats, one short line
  { const { page, G, errs, ctx } = await open(browser, { vw: 360, vh: 780, lang: "en", pal: "light" });
    await G(async () => { const P = await import("/src/puzzle.js"); localStorage.setItem(P.KEY, JSON.stringify({ days: {}, practice: 0 })); window.__colonistGame.home.render(); }); await sleep(300);
    if (!BEFORE) { const e = await G(() => { const h = document.querySelector(".pz-hist"), past = [...h.querySelectorAll(".pz-dc.old")]; const lum = (c) => { const m = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x = +x / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      const dn = past[0].querySelector(".pz-dn"), a = lum(getComputedStyle(dn).color), b = lum(getComputedStyle(h).backgroundColor), op = +getComputedStyle(past[0]).opacity, hn = h.querySelector(".pz-hnone");
      return { dc: op === 1 ? Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10 : 0, one: hn.getBoundingClientRect().height < 1.6 * parseFloat(getComputedStyle(hn).lineHeight || 18) || hn.getClientRects().length === 1 && hn.getBoundingClientRect().height < 26, n: h.querySelectorAll(".pz-dc").length, st: h.querySelectorAll(".pz-st").length, t: h.innerText.replace(/\s+/g, " "), old: past.length, ok: !h.querySelector(".pz-dc.miss, .pz-dc .pz-lvm") && past.every((c) => c.tagName === "BUTTON" && !c.querySelector(".pz-dnil") && /before your first day/.test(c.getAttribute("aria-label"))) }; });
      ok(e.one, "no days yet: the line fits on one line at 360", e.one);
      ok(e.dc >= 4.5, "no days yet: the dates before the first play read at 4.5:1 or more", e.dc);
      ok(e.n === 28 && e.st === 0 && /to start/i.test(e.t) && /practise/i.test(e.t) && !/free/i.test(e.t), "no days yet: 4 weeks and one line (earlier days can be practised)", e);
      ok(e.old === 27 && e.ok, "no days yet: the past days are plain faint cells (no dashes) and say so", e); }
    await shot(page, "en-light-360-empty.png", ".pz-hist");
    ok(errs.length === 0, "no page errors (empty)", errs); await ctx.close(); }
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
