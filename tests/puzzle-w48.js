// w48 DAILY PUZZLE, the linked board: node tests/puzzle-w48.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// The options are letters (A, B, C…) on the board, in the list, in the strip under the board and in the reveal. A finger DRAG along the strip moves a see-through piece
// with its letter over the board live (each cell: the ghost on that option's spot), lifting the finger chooses; a tap on the board chooses that option (row and strip
// follow); a tap on a row moves the ghost. The ghost glides (150 ms), not at all under prefers-reduced-motion. Before the answer no win chance is shown; the reveal has
// per option the review's class chip (icon + word) and its difference with the best, your own answer marked (row, board, verdict line), a row / spot tap shows that option
// on the board. "Try again" replays without touching the day's answer or the streak; "My answer" goes back. The board stays in view at 360x780 while the list scrolls.
// NL has no English, no sideways overflow at 360 and 412, text >= 11.5 px and tap targets >= 40 px on the puzzle screen, no page errors.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8916, SHOTS = process.env.SHOTS || process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const URL = `http://localhost:${port}/index.html`;
const DAY = "2026-12-13T10:00:00+01:00"; // a start-spot puzzle (every option has a spot); 2026-12-12: a build puzzle with End turn / Dev card (no spot)
const DAY_B = "2026-12-12T10:00:00+01:00";

async function open(browser, { vw = 360, vh = 780, lang = "en", pal = "light", time = DAY, motion = "no-preference" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, serviceWorkers: "block", reducedMotion: motion, locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light" });
  await ctx.clock.install({ time: new Date(time) });
  await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); } } catch (_) {} }, [lang, pal]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(URL); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(300);
  return { ctx, page, errs, G: (f, a) => page.evaluate(f, a) };
}
const baked = (page) => page.waitForSelector('.pz-board[data-baked="1"]', { timeout: 15000 }).then(() => sleep(150));
const openToday = async (page) => { await page.click('[data-tab="daily"]'); await sleep(250); await page.click("[data-pz=open]"); await page.waitForSelector(".pz-task", { timeout: 15000 }); await baked(page); };
/** a real touch drag (CDP touch events: Chromium turns them into pointer events of type touch) through the given points */
async function drag(page, pts, each) {
  const cdp = await page.context().newCDPSession(page);
  const tp = ([x, y]) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp(pts[0]) }); await sleep(40); if (each) await each(0);
  for (let k = 1; k < pts.length; k++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp(pts[k]) }); await sleep(60); if (each) await each(k); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(80);
}
const ghost = (G) => G(() => { const g = document.querySelector(".pz-board svg.pz-gl g.pz-gh"); return g ? { on: g.dataset.on, at: g.dataset.at || null, lab: g.querySelector(".pz-gb text")?.textContent || "", tr: getComputedStyle(g).transitionDuration } : null; });
const atOf = (G, ci) => G((ci) => { const p = window.__colonistGame.dailyUi.pz.puzzle(), f = p.c[ci].f; if (!f) return null; const b = window.__colonistGame.dailyUi.pz.pb.b, s = b.screenOf(f); return `${s.kind[0]}${f.edge ?? f.hex ?? f.city ?? f.node}`; }, ci);
const overflow = (G) => G(() => { const el = document.querySelector(".pz-screen"); return { page: document.documentElement.scrollWidth - innerWidth, el: el.scrollWidth - el.clientWidth, wide: [...el.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 4).map((e) => e.className?.baseVal ?? e.className) }; });
/** visible text smaller than 11.5 px, and tap targets (buttons, strip cells, board markers' hit circles) under 40 px */
const sizes = (G) => G(() => {
  const el = document.querySelector(".pz-screen"), small = [], tiny = [];
  el.querySelectorAll("*").forEach((e) => { if (e.closest("svg")) return; const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!own) return; const r = e.getBoundingClientRect(); if (!r.width) return; const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 11.5) small.push(`${e.className} ${fs}`); });
  el.querySelectorAll("svg text").forEach((t) => { const fs = parseFloat(t.getAttribute("font-size") || getComputedStyle(t).fontSize); if (fs < 11.5) small.push(`svg text ${fs}`); });
  el.querySelectorAll("button, [data-bl-id], .pz-board .mk .hit").forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width) return; if (Math.min(r.width, r.height) < 40 - 0.5) tiny.push(`${e.className?.baseVal ?? e.className} ${Math.round(r.width)}x${Math.round(r.height)}`); });
  return { small: [...new Set(small)].slice(0, 6), tiny: [...new Set(tiny)].slice(0, 6) };
});
const shot = async (page, f) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); };

(async () => {
  const browser = await chromium.launch();
  // ── 1. the question: letters, the drag, the board tap, the row tap, the board in view ──
  { const { page, G, errs, ctx } = await open(browser);
    await openToday(page);
    const q = await G(() => { const ui = window.__colonistGame.dailyUi.pz, p = ui.puzzle(), ord = ui.order(p); return { n: p.c.length, ord, lets: ord.map((ci) => ui.letter(p, ci)), rows: [...document.querySelectorAll("[data-pz-o] .pz-n")].map((e) => e.textContent), cells: [...document.querySelectorAll("[data-pz-strip] [data-bl-id]")].map((e) => e.dataset.blId), marks: [...document.querySelectorAll(".pz-board .mk.cand")].map((m) => [m.dataset.pmk, m.dataset.n]), pct: /\d+\s?%/.test(document.querySelector(".pz-card").innerText), names: [...document.querySelectorAll("[data-pz-o]")].map((e) => e.innerText) }; });
    ok(q.rows.join("") === "ABCDE".slice(0, q.n) && q.cells.join() === q.ord.join(), "the rows are lettered A, B, C… in the shown order, the strip has one cell per option in the same order", q.rows);
    ok(q.marks.length === q.n && q.marks.every(([k, n]) => q.lets[q.ord.indexOf(+k.slice(1))] === n), "every spot on the board carries its option's letter", q.marks);
    ok(!q.pct, "before the answer no win chance is shown");
    const dq = await G(() => { const ui = window.__colonistGame.dailyUi.pz, c = document.querySelector(".pz-meta .pz-diff"), P = window.__colonistGame.dailyUi.pz; return { cls: c?.className, ic: !!c?.querySelector(".qi.pz-dq svg rect"), bars: c ? [...c.querySelectorAll("rect")].filter((r) => !r.getAttribute("opacity")).length : 0, word: c?.textContent, fs: c ? parseFloat(getComputedStyle(c.querySelector("span")).fontSize) : 0, bg: c ? getComputedStyle(c.querySelector(".qi")).backgroundColor : "" }; });
    ok(dq.ic && /pz-diff d[123]/.test(dq.cls) && dq.bars === +dq.cls.match(/d(\d)/)[1] && /^(Easy|Medium|Hard)$/.test(dq.word) && dq.fs >= 11.5 && !/rgba\(0, 0, 0, 0\)/.test(dq.bg), "w50 the difficulty badge: signal bars (as many filled as the level) in the level's colour, and the word", dq);
    ok(q.names.every((t) => !/\b(on|toward) (Lumber|Brick|Wool|Grain|Ore) \d/.test(t)), "rows name the move, the tiles are chips (no 'Settlement on Wool 8, …' text)", q.names[0]);
    let gh = await ghost(G); ok(gh && gh.on === "0", "no ghost before anything is chosen", gh);
    // drag along the strip: each cell puts the ghost on its option's spot, with its letter
    const cells = await G(() => [...document.querySelectorAll("[data-pz-strip] [data-bl-id]")].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, +e.dataset.blId]; }));
    const seen = [];
    await drag(page, cells.map(([x, y]) => [x, y]), async (k) => { const g = await ghost(G), want = await atOf(G, cells[k][2]); seen.push({ k, ok: g.on === "1" && g.at === want && g.lab.startsWith(q.lets[k] + " ·"), g, want }); });
    ok(seen.length === cells.length && seen.every((s) => s.ok), "a drag along the strip moves the ghost live over each option's spot, with its letter", seen.filter((s) => !s.ok).slice(0, 2));
    let st = await G(() => ({ sel: window.__colonistGame.dailyUi.pz.sel, row: document.querySelector(".pz-opt.on")?.dataset.pzO, cell: document.querySelector("[data-pz-strip] .on")?.dataset.blId, ck: document.querySelector("[data-pz-a=check]").disabled, bar: document.querySelector(".pz-bar-t").textContent }));
    const last = cells[cells.length - 1][2];
    ok(st.sel === last && +st.row === last && +st.cell === last && !st.ck && st.bar.startsWith(q.lets[q.lets.length - 1]), "lifting the finger chooses the last option: row, strip cell, the bar, Check on", st);
    gh = await ghost(G); ok(gh.on === "1" && gh.at === (await atOf(G, last)), "the ghost stays on the chosen option", gh);
    ok(/^0\.15s(, 0\.15s)*$/.test(gh.tr), "the ghost glides (150 ms)", gh.tr);
    // a tap on the board (option B's letter) chooses B: row, cell and ghost follow
    const ciB = q.ord[1];
    { const r = await page.locator(`.pz-board .mk[data-pmk="o${ciB}"] .hit`).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await sleep(250); }
    st = await G(() => ({ sel: window.__colonistGame.dailyUi.pz.sel, row: document.querySelector(".pz-opt.on")?.dataset.pzO, cell: document.querySelector("[data-pz-strip] .on")?.dataset.blId }));
    gh = await ghost(G);
    ok(st.sel === ciB && +st.row === ciB && +st.cell === ciB && gh.at === (await atOf(G, ciB)) && gh.lab.startsWith("B ·"), "a tap on the board chooses that option: the row, the strip and the ghost follow", [st, gh.lab]);
    await shot(page, "en-light-360-question-B.png");
    // a tap on a row (C) moves the ghost; the board stays in view when the list is scrolled
    const ciC = q.ord[2];
    await page.locator(`[data-pz-o="${ciC}"]`).scrollIntoViewIfNeeded(); await page.click(`[data-pz-o="${ciC}"]`); await sleep(250);
    gh = await ghost(G); ok(gh.at === (await atOf(G, ciC)) && gh.lab.startsWith("C ·"), "a tap on a row moves the ghost to that option", gh);
    const vis = await G(() => { const s = document.querySelector(".pz-screen"); s.scrollTop = s.scrollHeight; return new Promise((res) => setTimeout(() => { const r = document.querySelector(".pz-board").getBoundingClientRect(), last = [...document.querySelectorAll("[data-pz-o]")].pop().getBoundingClientRect(); res({ top: Math.round(r.top), bottom: Math.round(r.bottom), lastRow: Math.round(last.bottom), vh: innerHeight }); }, 150)); });
    ok(vis.top >= -1 && vis.bottom <= vis.vh && vis.lastRow <= vis.vh, "360x780: scrolled to the last option, the whole board is still in view", vis);
    await shot(page, "en-light-360-question-scrolled.png");
    const sz = await sizes(G); ok(!sz.small.length && !sz.tiny.length, "question: text >= 11.5 px, tap targets >= 40 px", sz);
    // ── 2. the reveal ──
    const pick = ciC, picked = "C";
    await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await baked(page);
    const rv = await G(() => { const ui = window.__colonistGame.dailyUi.pz, p = ui.puzzle(); return { w: p.c.map((c) => c.w), rows: [...document.querySelectorAll(".pz-top")].map((r) => ({ id: +r.dataset.blId, l: r.querySelector(".pz-n").textContent, q: !!r.querySelector(".pz-qc .qi"), qw: r.querySelector(".pz-qc")?.textContent || "", dv: r.querySelector(".pz-dv").textContent, w: r.querySelector(".pz-w").textContent, you: r.classList.contains("you"), tag: !!r.querySelector(".pz-tag.you") })), yours: document.querySelector(".pz-yours")?.textContent || "", vq: !!document.querySelector(".pz-verdict .qi"), you: document.querySelector(".pz-board .mk.you")?.dataset.n, best: document.querySelector(".pz-board .mk.best")?.dataset.n, chart: [...document.querySelectorAll("[data-pz-strip] [data-bl-id] small")].map((e) => e.textContent) }; });
    ok(rv.rows.length === q.n && rv.rows.every((r) => r.q && r.qw.length > 2), "the reveal: every option with the review's class chip (icon + word)", rv.rows.map((r) => r.qw));
    ok(rv.rows.every((r) => (r.id === 0 ? r.dv === "–" : r.dv === `−${Math.round(rv.w[0] - rv.w[r.id])}%`) && r.w === `${Math.round(rv.w[r.id])}%`), "each option: its difference with the best and its win chance", rv.rows.map((r) => `${r.l} ${r.dv} ${r.w}`));
    ok(rv.rows.filter((r) => r.you).length === 1 && rv.rows.find((r) => r.you).l === picked && rv.rows.find((r) => r.you).tag && rv.yours.includes(picked) && rv.vq, "your answer: its row marked (You), its letter in the verdict, the verdict has the class icon", rv.yours);
    ok(rv.you === picked || (rv.rows.find((r) => r.l === picked).id === 0 && rv.best === picked), "your spot on the board carries the same letter as in the question", [rv.you, rv.best]);
    ok(rv.chart.length === q.n && rv.chart[0] === "best" && rv.chart.slice(1).every((t) => /^−\d+%$/.test(t)), "the strip is a small chart: best, then each option's difference", rv.chart);
    await shot(page, "en-light-360-reveal.png");
    // a row tap shows that option on the board; a board tap lights its row
    const other = rv.rows.find((r) => !r.you && r.id !== 0) || rv.rows[1];
    await page.locator(`.pz-top[data-bl-id="${other.id}"]`).scrollIntoViewIfNeeded(); await page.click(`.pz-top[data-bl-id="${other.id}"]`); await sleep(250);
    gh = await ghost(G); ok(gh.on === "1" && gh.at === (await atOf(G, other.id)) && gh.lab.startsWith(other.l + " ·"), "reveal: a row tap shows that option on the board", gh);
    { const r = await page.locator(`.pz-board .mk[data-pmk="o0"] .hit`).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await sleep(250); }
    st = await G(() => document.querySelector(".pz-top.on")?.dataset.blId); ok(st === "0", "reveal: a tap on the best spot on the board lights the best row", st);
    const saved = await G(() => JSON.parse(localStorage.getItem("colonist.puzzle.v1")).days);
    // ── 3. try again: never counts; back to my answer ──
    await page.click("[data-pz-a=again]"); await page.waitForSelector("[data-pz-a=check]"); await baked(page);
    const re = await G(() => ({ sub: document.querySelector(".dl-head small").textContent, idx: window.__colonistGame.dailyUi.pz.screen.index, rows: document.querySelectorAll("[data-pz-o]").length }));
    ok(/doesn't count/.test(re.sub) && re.rows === q.n, "Try again: the same puzzle, marked as not counting", re);
    await page.click(`[data-pz-o="0"]`); await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await sleep(200);
    const after = await G(() => ({ days: JSON.parse(localStorage.getItem("colonist.puzzle.v1")).days, cls: document.querySelector(".pz-verdict").className, mine: !!document.querySelector("[data-pz-a=mine]") }));
    ok(JSON.stringify(after.days) === JSON.stringify(saved) && /q-best/.test(after.cls) && after.mine, "a replay grades, but the day's answer stays as it was", after.cls);
    await page.click("[data-pz-a=mine]"); await page.waitForSelector(".pz-verdict"); await sleep(200);
    const back = await G(() => document.querySelector(".pz-top.you .pz-n")?.textContent); ok(back === picked, "My answer: back to the day's own reveal", back);
    const o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, "360: no sideways overflow", o);
    const sz2 = await sizes(G); ok(!sz2.small.length && !sz2.tiny.length, "reveal: text >= 11.5 px, tap targets >= 40 px", sz2);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 4. an option without a spot (End turn, a dev card): a caption on the board instead of a ghost ──
  { const { page, G, errs, ctx } = await open(browser, { time: DAY_B, vw: 412, vh: 923, pal: "night" }); await openToday(page);
    await G(async () => { const ui = window.__colonistGame.dailyUi.pz, i = ui.bank.list.findIndex((p) => p.c.some((c) => !c.f)); if (!ui.puzzle().c.some((c) => !c.f)) await ui.open({ practice: true, index: i }); }); await page.waitForSelector(".pz-task"); await baked(page); // (the day walk may serve a start spot: then a practice puzzle with such an option)
    const ci = await G(() => window.__colonistGame.dailyUi.pz.puzzle().c.findIndex((c) => !c.f));
    await page.click(`[data-pz-o="${ci}"]`); await sleep(250);
    const c = await G(() => ({ cap: document.querySelector("[data-pz-cap]").classList.contains("on"), t: document.querySelector("[data-pz-cap]").textContent, gh: document.querySelector(".pz-gh")?.dataset.on }));
    ok(c.cap && /not on the board/.test(c.t) && c.gh !== "1", "an option without a spot: a caption on the board, no ghost", c);
    await shot(page, "en-night-412-question-nospot.png");
    const o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, "412: no sideways overflow", o);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 5. reduced motion: no glide ──
  { const { page, G, errs, ctx } = await open(browser, { motion: "reduce" }); await openToday(page);
    await page.click(`[data-pz-o="0"]`); await sleep(100); const g = await ghost(G);
    ok(g.on === "1" && g.tr === "0s", "prefers-reduced-motion: the ghost jumps (no transition)", g.tr);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 6. Dutch: no English in the question and the reveal; 360 light ──
  { const { page, G, errs, ctx } = await open(browser, { lang: "nl" }); await openToday(page);
    const EN = /\b(the|The|Your|You|rolled|move|Best|Check|option|Option|Win chance|Practice|Done|Lumber|Brick|Wool|Grain|Settlement|Road|City|Robber|turn|Turn|points|cards|Today|Daily|Find|Solve|lead|Why|hand|Tap|Pick|Drag|board|Try again|count|answer|spots|players|best)\b/;
    const txt = () => G(() => document.querySelector(".pz-screen").innerText.replace(/Blaauw|Geelen|Groen/g, ""));
    let m = (await txt()).split("\n").filter((l) => EN.test(l)); ok(!m.length, "nl: the question has no English", m.slice(0, 4));
    await shot(page, "nl-light-360-question.png");
    await page.click(`[data-pz-o="1"]`); await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await baked(page);
    m = (await txt()).split("\n").filter((l) => EN.test(l)); ok(!m.length, "nl: the reveal has no English", m.slice(0, 4));
    await shot(page, "nl-light-360-reveal.png");
    await page.click("[data-pz-a=again]"); await page.waitForSelector("[data-pz-a=check]");
    m = (await txt()).split("\n").filter((l) => EN.test(l)); ok(!m.length, "nl: the replay has no English", m.slice(0, 4));
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
