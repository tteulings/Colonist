// w48 DAILY PUZZLE, the linked board: node tests/puzzle-w48.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// The options are letters (A, B, C…) on the board, in the list, in the strip under the board and in the reveal. A finger DRAG along the strip moves a see-through piece
// with its letter over the board live (each cell: the ghost on that option's spot), lifting the finger chooses; a tap on the board chooses that option (row and strip
// follow); a tap on a row moves the ghost. The ghost glides (150 ms), not at all under prefers-reduced-motion. Before the answer no win chance is shown; the reveal has
// per option the review's class chip (icon + word) and its difference with the best, your own answer marked (row, board, verdict line), a row / spot tap shows that option
// on the board. "Try again" replays without touching the day's answer or the streak; "My answer" goes back. The board stays in view at 360x780 while the list scrolls.
// NL has no English, no sideways overflow at 360 and 412, text >= 11.5 px and tap targets >= 40 px on the puzzle screen, no page errors.
// w53 (the critic's round): the caption is readable (contrast >= 4.5:1, light mode), no two letters on the board closer than 28 px and none on a number token or a harbour
// (every puzzle of both banks, question and reveal), the bar never covers the board, the strip or row A on first view at 360x780 nor the last content, the numbers never
// contradict the grade (two options that read the same have the same class; one number one class across puzzles of a scale), the hover ghost is gone when the reveal opens,
// the one-time swipe hint, the bar follows a drag (lighter), a tick (vibrate) per new cell, "Pick A–C".
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8916, SHOTS = process.env.SHOTS || process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const URL = `http://localhost:${port}/index.html`;
const DAY = "2026-12-13T10:00:00+01:00"; // a start-spot puzzle (every option has a spot); 2026-12-12: a build puzzle with End turn / Dev card (no spot)
const DAY_B = "2026-12-12T10:00:00+01:00";
const DAY_C = "2026-12-14T10:00:00+01:00"; // w53 a build puzzle with End turn and Dev card (the critic's): City 17.9, Dev card 12.2 (Weaker), End turn 11.8 (Mistake)

async function open(browser, { vw = 360, vh = 780, lang = "en", pal = "light", time = DAY, motion = "no-preference", touch = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch, serviceWorkers: "block", reducedMotion: motion, locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light" });
  await ctx.clock.install({ time: new Date(time) });
  await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); } } catch (_) {} window.__buzz = 0; try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: () => { window.__buzz++; return true; } }); } catch (_) {} }, [lang, pal]);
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
const lab = (g, L) => g.lab === L || g.lab.startsWith(L + " ·"); // the ghost's pill: "B" (a start spot) or "B · City"
/** w53 the board's letters, pills and number tokens: letters closer than 28 px, a letter or a pill on a number token or a harbour pill */
const CROWD = () => {
  const svg = document.querySelector(".pz-board svg.pz-mk"), b = window.__colonistGame.dailyUi.pz.pb?.b; if (!svg || !b) return { err: "no board" };
  const box = svg.getBoundingClientRect(), toks = (svg.dataset.tok || "").split(";").filter(Boolean).map((s) => s.split(",").map(Number)), ports = b.ports();
  const badges = [...svg.querySelectorAll(".mk .nm")].filter((n) => getComputedStyle(n).opacity !== "0").map((n) => { const r = n.getBoundingClientRect(); return { n: n.closest(".mk").dataset.n, x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top, r: +n.querySelector("circle").getAttribute("r") }; });
  const pills = [...svg.querySelectorAll(".lb rect"), ...document.querySelectorAll('.pz-gh[data-on="1"] .pz-gb rect')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.parentNode.textContent, x0: r.left - box.left, x1: r.right - box.left, y0: r.top - box.top, y1: r.bottom - box.top }; });
  const near = [], onTok = [], onPort = [];
  const big = Math.max(...badges.map((a) => a.r), 9), MIN = 2 * big + 6; // (28 px for the usual 11 px letter; a small board, a wide map: smaller letters, 25 px)
  badges.forEach((a, i) => badges.forEach((c, j) => { if (j > i && Math.hypot(a.x - c.x, a.y - c.y) < MIN - 0.6) near.push(`${a.n}/${c.n} ${Math.round(Math.hypot(a.x - c.x, a.y - c.y))}`);  if (j > i && Math.max(Math.abs(a.x - c.x), Math.abs(a.y - c.y)) - a.r - c.r < 3) near.push(`w53 r8 ${a.n}/${c.n} boxes under 3 px apart`); }));
  badges.forEach((a) => toks.forEach(([x, y, r]) => { if (Math.hypot(a.x - x, a.y - y) < r + a.r - 0.6) onTok.push(`${a.n} on token`); }));
  pills.forEach((p) => toks.forEach(([x, y, r]) => { const nx = Math.max(p.x0, Math.min(x, p.x1)), ny = Math.max(p.y0, Math.min(y, p.y1)); if (Math.hypot(x - nx, y - ny) < r - 0.6) onTok.push(`pill ${p.t} on token`); }));
  [...badges.map((a) => ({ t: a.n, x0: a.x - a.r, x1: a.x + a.r, y0: a.y - a.r, y1: a.y + a.r })), ...pills].forEach((p) => ports.forEach((q) => { if (Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 1.5 && Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) > 1.5) onPort.push(`${p.t} on a harbour`); }));
  // w53 the Best / You rings (on a corner or a road): off the number tokens (the robber is one of them), off each other; the You pill next to its ring
  const rings = [...svg.querySelectorAll(".mk.best, .mk.you")].filter((m) => !/^h/.test(m.dataset.at)).map((m) => { const c = [...m.querySelectorAll(":scope > circle")].find((e) => e.getAttribute("stroke") === "#fff" && e.getAttribute("stroke-width") === "7"); if (!c) return null; const r = c.getBoundingClientRect(); return { k: m.dataset.role, x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top, R: r.width / 2 }; }).filter(Boolean);
  const ringBad = [], pcs = (svg.dataset.pcs || "").split(";").filter(Boolean).map((t) => t.split(",").map(Number));
  badges.forEach((a) => pcs.forEach(([x, y, r]) => { if (Math.hypot(a.x - x, a.y - y) < r + a.r - 0.6) ringBad.push(`${a.n} on a piece`); }));
  pills.forEach((p) => pcs.forEach(([x, y, r]) => { const nx = Math.max(p.x0, Math.min(x, p.x1)), ny = Math.max(p.y0, Math.min(y, p.y1)); if (Math.hypot(x - nx, y - ny) < r - 0.6) ringBad.push(`pill ${p.t} on a piece`); }));
  rings.forEach((g) => badges.forEach((a) => { if (Math.hypot(a.x - g.x, a.y - g.y) < g.R + 3.5 + a.r - 0.6) ringBad.push(`${a.n} on the ${g.k} ring`); }));
  rings.forEach((g) => toks.forEach(([x, y, r]) => { if (Math.hypot(g.x - x, g.y - y) < g.R + r - 0.6) ringBad.push(`${g.k} ring on a token`); }));
  rings.forEach((a, i) => rings.forEach((c, j) => { if (j > i && Math.hypot(a.x - c.x, a.y - c.y) < a.R + c.R - 0.6) ringBad.push("rings overlap"); }));
  const yr = rings.find((g) => g.k === "you"), yp = [...svg.querySelectorAll(".lb rect")].map((e) => e.getBoundingClientRect())[0];
  if (yr && yp) { const nx = Math.max(yp.left - box.left, Math.min(yr.x, yp.right - box.left)), ny = Math.max(yp.top - box.top, Math.min(yr.y, yp.bottom - box.top)), gap = Math.hypot(yr.x - nx, yr.y - ny) - yr.R; const ln = !!svg.querySelector(".lb line"); if (gap > 52 || (gap > 11 && !ln)) ringBad.push(`You pill ${Math.round(gap)} px from its ring${ln ? "" : ", no line to it"}`); }
  if (svg.querySelector(".mk.you") && !yp) ringBad.push("w53 r5 a You ring without its You pill");
  if (document.querySelector('.pz-gh[data-on="1"] .pz-gb line')) ringBad.push("w53 r8 the preview's name pill sits right by its spot (no line) or goes to the caption");
  return { n: badges.length, toks: toks.length, rings: rings.length, bad: [...near, ...onTok, ...onPort, ...ringBad] };
};
const crowd = (G) => G(CROWD);
/** w53 WCAG contrast of an element's text on its own background */
const contrast = (G, sel) => G((sel) => {
  const e = document.querySelector(sel); if (!e) return null; const cs = getComputedStyle(e), rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
  const L = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const a = L(rgb(cs.color)), b = L(rgb(cs.backgroundColor)); return { ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100, color: cs.color, bg: cs.backgroundColor, fs: parseFloat(cs.fontSize), on: e.classList.contains("on"), t: e.textContent };
}, sel);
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
    const tip0 = await G(() => { const t = document.querySelector("[data-pz-tip]"); if (!t) return null; const r = t.getBoundingClientRect(), b = document.querySelector(".pz-board").getBoundingClientRect(), s = document.querySelector("[data-pz-strip]").getBoundingClientRect(); return { t: t.textContent, top: Math.round(r.top), h: Math.round(r.height), strip: Math.round(s.bottom), board: Math.round(b.bottom) }; });
    ok(tip0 && /^Swipe across A–[C-E]$/.test(tip0.t) && tip0.top >= tip0.strip && tip0.top >= tip0.board && tip0.h <= 30, "w53 first time: a one-time swipe hint, one slim line under the strip, never on the board", tip0);
    await drag(page, cells.map(([x, y]) => [x, y]), async (k) => { const g = await ghost(G), want = await atOf(G, cells[k][2]), bar = await G(() => { const t = document.querySelector(".pz-bar-t"); return { pv: t.classList.contains("pv"), n: t.querySelector(".pz-n")?.textContent }; }); seen.push({ k, ok: g.on === "1" && g.at === want && lab(g, q.lets[k]) && bar.pv && bar.n === q.lets[k], g, want, bar }); });
    ok(seen.length === cells.length && seen.every((s) => s.ok), "a drag along the strip moves the ghost live over each option's spot, with its letter; the bar follows (lighter)", seen.filter((s) => !s.ok).slice(0, 2));
    const bz = await G(() => ({ buzz: window.__buzz, tip: !!document.querySelector("[data-pz-tip]"), seen: localStorage.getItem("colonist.pz.swipeHint") }));
    ok(bz.buzz >= cells.length - 1 && !bz.tip && bz.seen === "1", "w53 a tick (vibrate 5) on each new cell; the hint is gone after the first drag, for good", bz);
    let st = await G(() => ({ sel: window.__colonistGame.dailyUi.pz.sel, row: document.querySelector(".pz-opt.on")?.dataset.pzO, cell: document.querySelector("[data-pz-strip] .on")?.dataset.blId, ck: document.querySelector("[data-pz-a=check]").disabled, bar: document.querySelector(".pz-bar-t").textContent }));
    const last = cells[cells.length - 1][2];
    ok(st.sel === last && +st.row === last && +st.cell === last && !st.ck && st.bar.startsWith(q.lets[q.lets.length - 1]), "lifting the finger chooses the last option: row, strip cell, the bar, Check on", st);
    gh = await ghost(G); ok(gh.on === "1" && gh.at === (await atOf(G, last)), "the ghost stays on the chosen option", gh);
    ok(/^0\.15s(, 0\.15s)*$/.test(gh.tr), "the ghost glides (150 ms)", gh.tr);
    // a tap on the board (option B's letter) chooses B: row, cell and ghost follow
    const ciB = q.ord[1];
    { const L = page.locator(`.pz-board .mk[data-pmk="o${ciB}"] .hit`); let r = await L.boundingBox(); for (let k = 0; k < 20; k++) { await sleep(60); const r2 = await L.boundingBox(); if (Math.abs(r2.y - r.y) < 0.5 && Math.abs(r2.x - r.x) < 0.5) break; r = r2; } // (the lift scrolls the picked row clear of the bar: tap once the page is still)
      await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await sleep(250); }
    st = await G(() => ({ sel: window.__colonistGame.dailyUi.pz.sel, row: document.querySelector(".pz-opt.on")?.dataset.pzO, cell: document.querySelector("[data-pz-strip] .on")?.dataset.blId }));
    gh = await ghost(G);
    ok(st.sel === ciB && +st.row === ciB && +st.cell === ciB && gh.at === (await atOf(G, ciB)) && lab(gh, "B"), "a tap on the board chooses that option: the row, the strip and the ghost follow", [st, gh.lab]);
    let cr = await crowd(G); ok(cr.n >= 3 && cr.toks >= 18 && !cr.bad.length, "w53 the question: no two letters closer than 28 px, no letter or pill on a number token or a harbour", cr);
    await shot(page, "en-light-360-question-B.png");
    // a tap on a row (C) moves the ghost; the board stays in view when the list is scrolled
    const ciC = q.ord[2];
    await page.locator(`[data-pz-o="${ciC}"]`).scrollIntoViewIfNeeded(); await page.click(`[data-pz-o="${ciC}"]`); await sleep(250);
    gh = await ghost(G); ok(gh.at === (await atOf(G, ciC)) && lab(gh, "C"), "a tap on a row moves the ghost to that option", gh);
    const vis = await G(() => { const s = document.querySelector(".pz-screen"); s.scrollTop = s.scrollHeight; return new Promise((res) => setTimeout(() => { const r = document.querySelector(".pz-board").getBoundingClientRect(), last = [...document.querySelectorAll("[data-pz-o]")].pop().getBoundingClientRect(); res({ top: Math.round(r.top), bottom: Math.round(r.bottom), lastRow: Math.round(last.bottom), vh: innerHeight }); }, 150)); });
    ok(vis.top >= -1 && vis.bottom <= vis.vh && vis.lastRow <= vis.vh, "360x780: scrolled to the last option, the whole board is still in view", vis);
    await shot(page, "en-light-360-question-scrolled.png");
    const sz = await sizes(G); ok(!sz.small.length && !sz.tiny.length, "question: text >= 11.5 px, tap targets >= 40 px", sz);
    // ── 2. the reveal ──
    const pick = ciC, picked = "C";
    await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await baked(page);
    const rv = await G(() => { const ui = window.__colonistGame.dailyUi.pz, p = ui.puzzle(); return { w: p.c.map((c) => c.w), rows: [...document.querySelectorAll(".pz-top")].map((r) => ({ id: +r.dataset.blId, l: r.querySelector(".pz-n").textContent, q: !!r.querySelector(".pz-qc .qi"), qw: r.querySelector(".pz-qc")?.textContent || "", dv: r.querySelector(".pz-dv").textContent, w: r.querySelector(".pz-w").textContent, you: r.classList.contains("you"), tag: !!r.querySelector(".pz-tag.you") })), yours: document.querySelector(".pz-verdict .pz-n")?.textContent || "", bestTag: !!document.querySelector(".pz-tag.best"), vq: !!document.querySelector(".pz-verdict .qi"), you: document.querySelector(".pz-board .mk.you")?.dataset.n, best: document.querySelector(".pz-board .mk.best")?.dataset.n, chart: [...document.querySelectorAll("[data-pz-strip] [data-bl-id] small")].map((e) => e.textContent) }; });
    ok(rv.rows.length === q.n && rv.rows.every((r) => r.q && (r.id === 0 ? r.qw === "Best" : r.qw.length > 2)) && !rv.bestTag, "the reveal: every option with the review's class chip (icon + word; the best row: 'Best'), w53 no separate Best tag", rv.rows.map((r) => r.qw));
    const num = (s) => +String(s).replace("−", "-").replace(",", ".").replace("%", "");
    ok(rv.rows.every((r) => (r.id === 0 ? r.dv === "0" : /^−\d+([.,]\d)?%$/.test(r.dv) && Math.abs(-num(r.dv) - (rv.w[0] - rv.w[r.id])) <= 0.5) && Math.abs(num(r.w) - rv.w[r.id]) <= 0.5), "each option: its difference with the best (one minus sign, U+2212) and its win chance", rv.rows.map((r) => `${r.l} ${r.dv} ${r.w}`));
    ok(rv.rows.filter((r) => r.you).length === 1 && rv.rows.find((r) => r.you).l === picked && rv.rows.find((r) => r.you).tag && rv.yours.includes(picked) && rv.vq, "your answer: its row marked (You), its letter in the verdict, the verdict has the class icon", rv.yours);
    ok(rv.you === picked || (rv.rows.find((r) => r.l === picked).id === 0 && rv.best === picked), "your spot on the board carries the same letter as in the question", [rv.you, rv.best]);
    ok(rv.chart.length === q.n && rv.chart[0] === "best" && rv.chart.slice(1).every((t) => /^−\d+([.,]\d)?%$/.test(t)), "the strip is a small chart: best, then each option's difference", rv.chart);
    cr = await crowd(G); ok(cr.n >= 3 && !cr.bad.length, "w53 the reveal: no two letters closer than 28 px, no letter or pill on a number token or a harbour", cr);
    const bp = await G(() => [...document.querySelectorAll(".pz-board .lb text")].map((t) => t.textContent)); ok(!bp.includes("Best"), "w53 no Best pill on the board (the ring, the strip and the row say it)", bp);
    await shot(page, "en-light-360-reveal.png");
    // a row tap shows that option on the board; a board tap lights its row
    const other = rv.rows.find((r) => !r.you && r.id !== 0) || rv.rows[1];
    await page.locator(`.pz-top[data-bl-id="${other.id}"]`).scrollIntoViewIfNeeded(); await page.click(`.pz-top[data-bl-id="${other.id}"]`); await sleep(250);
    gh = await ghost(G); ok(gh.on === "1" && gh.at === (await atOf(G, other.id)) && lab(gh, other.l), "reveal: a row tap shows that option on the board", gh);
    await page.locator(".pz-board").scrollIntoViewIfNeeded(); await sleep(100); // (w53 the reveal's board scrolls with the page)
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
    const c = await G((ci) => { const ui = window.__colonistGame.dailyUi.pz, cap = document.querySelector("[data-pz-cap]"), b = document.querySelector(".pz-board").getBoundingClientRect(), r = cap.getBoundingClientRect(); return { cap: cap.classList.contains("on"), t: cap.textContent, want: ui.letter(ui.puzzle(), ci), ic: !!cap.querySelector("svg"), left: Math.round(r.left - b.left), top: Math.round(r.top - b.top), bar: document.querySelector(".pz-bar-t").textContent, gh: document.querySelector(".pz-gh")?.dataset.on }; }, ci);
    ok(c.cap && c.ic && c.t.startsWith(c.want) && c.left <= 12 && c.top <= 12 && /not on the board/.test(c.bar) && c.gh !== "1", "w53 an option without a spot: a small icon chip in the board's top-left corner (its piece, letter, short name), the bar says 'not on the board', no ghost", c);
    { const other = await G((ci) => { const ui = window.__colonistGame.dailyUi.pz, p = ui.puzzle(); return p.c.findIndex((c, k) => k !== ci && c.f); }, ci); // a finger on another option: the old pick dims
      await G((o) => window.__colonistGame.dailyUi.pz.link.highlight(o), other); await sleep(200);
      const d = await G(() => ({ pv: !!document.querySelector(".pz-q.pz-pv"), op: getComputedStyle(document.querySelector(".pz-opt.on")).opacity, bs: getComputedStyle(document.querySelector(".pz-opt.on")).borderTopStyle, cap: (() => { const c = document.querySelector("[data-pz-cap]"); return c.classList.contains("on") && !c.classList.contains("at"); })() })); // (w53 r8 "at": the caption of an option on the board whose name had no free place by its spot)
      await G(() => window.__colonistGame.dailyUi.pz.link.highlight(null)); await sleep(200);
      const u = await G(() => ({ pv: !!document.querySelector(".pz-q.pz-pv"), cap: document.querySelector("[data-pz-cap]").classList.contains("on") }));
      ok(d.pv && +d.op === 1 && d.bs === "dashed" && !d.cap && !u.pv && u.cap, "w53 while another option is live the old pick keeps a dashed outline (not greyed); let go: the pick (and its corner chip) back", { d, u }); }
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
  // ── 7. w53 NL light 360, the critic's build puzzle: first view, the bar, the numbers and the grade, the caption's contrast ──
  { const { page, G, errs, ctx } = await open(browser, { lang: "nl", time: DAY_C }); await openToday(page);
    const fv = await G(() => { const R = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
      return { bar: R(".pz-bar"), strip: R("[data-pz-strip]"), board: R(".pz-board"), rowA: R(".pz-opt"), rowB: R(".pz-opt:nth-child(2)"), ph: document.querySelector(".pz-bar-t").textContent, n: window.__colonistGame.dailyUi.pz.puzzle().c.length, hand: document.querySelectorAll(".pz-hand .pz-res-row").length, handRow: (() => { const rs = [...document.querySelectorAll(".pz-res1 .pz-res")].map((e) => Math.round(e.getBoundingClientRect().top)); return new Set(rs).size; })(), aria: [...document.querySelectorAll(".pz-res1 .pz-res")].map((e) => e.getAttribute("aria-label")), sit: document.querySelector(".pz-sit").getBoundingClientRect().height, h3: !!document.querySelector(".pz-opts h3") }; });
    ok(fv.strip.bottom <= fv.bar.top && fv.board.top >= 0 && fv.rowA.bottom <= fv.bar.top && fv.rowB.bottom <= fv.bar.top + 1 && fv.rowA.bottom - fv.rowA.top <= 52, "w53 360x780 first view: the board, the strip and compact rows A and B all above the bar", fv);
    ok(fv.ph === `Kies A–${"ABCDE"[fv.n - 1]}`, "w53 the bar before a pick: 'Kies A–C' (the real count)", fv.ph);
    ok(fv.handRow === 1 && fv.aria.every((a) => /^\d+ (hout|baksteen|wol|graan|erts)$/.test(a)) && fv.sit < 24 && !fv.h3, "w53 the hand: one row of icon + number (the word in aria-label); the situation on one line; no hint heading", fv);
    const end = await G(() => { const s = document.querySelector(".pz-screen"); s.scrollTop = s.scrollHeight; return new Promise((res) => setTimeout(() => { const bar = document.querySelector(".pz-bar").getBoundingClientRect(), last = document.querySelector(".pz-card").getBoundingClientRect(); res({ bar: Math.round(bar.top), card: Math.round(last.bottom) }); }, 150)); });
    ok(end.card <= end.bar, "w53 scrolled to the end: the bar covers nothing of the card", end);
    await G(() => { document.querySelector(".pz-screen").scrollTop = 0; });
    // a row tap does not scroll its title under the sticky board
    const before = await G(() => document.querySelector(".pz-screen").scrollTop);
    await page.locator('[data-pz-o="0"]').click(); await sleep(250);
    const rowTop = await G(() => { const s = document.querySelector(".pz-stick").getBoundingClientRect(), r = document.querySelector('[data-pz-o="0"]').getBoundingClientRect(); return { stick: Math.round(s.bottom), row: Math.round(r.top), st: document.querySelector(".pz-screen").scrollTop, pad: getComputedStyle(document.querySelector(".pz-screen")).scrollPaddingTop }; });
    ok(rowTop.row >= rowTop.stick - 1 && parseFloat(rowTop.pad) > 100, "w53 a tapped row stays below the sticky board (scroll-padding = the board's height)", { before, ...rowTop });
    { await G(() => { document.querySelector(".pz-screen").scrollTop = 0; }); await sleep(100); // a pick on the strip: its row scrolls clear of the bar
      const c = await page.locator("[data-pz-strip] .pz-sc:last-child").boundingBox(); await page.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2); await sleep(350);
      const r = await G(() => { const ui = window.__colonistGame.dailyUi.pz, row = document.querySelector(`[data-pz-o="${ui.sel}"]`).getBoundingClientRect(), bar = document.querySelector(".pz-bar").getBoundingClientRect(), st = document.querySelector(".pz-stick").getBoundingClientRect(); return { sel: ui.sel, last: ui.order(ui.puzzle()).at(-1), row: Math.round(row.bottom), top: Math.round(row.top), bar: Math.round(bar.top), stick: Math.round(st.bottom) }; });
      ok(r.sel === r.last && r.row <= r.bar && r.top >= r.stick - 1, "w53 a pick on the strip scrolls its row clear of the bar (and not under the board)", r); }
    // the reveal (pick the Dev card: Weaker at 12.2, End turn a Mistake at 11.8)
    const dev = await G(() => window.__colonistGame.dailyUi.pz.puzzle().c.findIndex((c) => /Dev card/.test(c.l)));
    await page.click(`[data-pz-o="${dev}"]`); await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await baked(page);
    const rv = await G(() => ({ rows: [...document.querySelectorAll(".pz-top")].map((r) => ({ id: +r.dataset.blId, dv: r.querySelector(".pz-dv").textContent, w: r.querySelector(".pz-w").textContent, q: r.querySelector(".pz-qc")?.className || "" })), v: document.querySelector(".pz-verdict small").textContent, why: [...document.querySelectorAll(".pz-rule, .pz-why")].map((e) => e.textContent).join(" "), thr: [...document.querySelectorAll(".pz-thr span")].map((e) => e.scrollWidth - e.clientWidth), stick: getComputedStyle(document.querySelector(".pz-rev .pz-stick")).position }));
    const dvs = rv.rows.filter((r) => r.id).map((r) => r.dv), ws = rv.rows.map((r) => r.w);
    ok(new Set(dvs).size === dvs.length && new Set(ws).size === ws.length && dvs.every((d) => /^−\d+,\d%$/.test(d)), "w53 two options that round the same are shown with one decimal (−5,7% Zwakker, −6,1% Fout; 12,2% / 11,8%)", rv.rows);
    ok(/^C −5,7% /.test(rv.v) && rv.thr.every((x) => x <= 0) && rv.stick === "static", "w53 the verdict: your letter and the row's number on one line, the header fits its columns, the board scrolls with the page", rv);
    const rx = await G(() => { const th = document.querySelector(".pz-th").getBoundingClientRect(), r0 = document.querySelector(".pz-top").getBoundingClientRect();
      const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*, 0\)$/.test(c) && c !== "transparent") return c; } return "rgb(255, 255, 255)"; };
      const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number), L = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const dv = [...document.querySelectorAll(".pz-top .pz-dv:not(.z)")].map((e) => { const a = L(rgb(getComputedStyle(e).color)), b = L(rgb(bgOf(e))); return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100; });
      const cells = [...document.querySelectorAll("[data-pz-strip] .pz-sc")].map((e) => ({ q: (e.className.match(/q-(\w+)/) || [])[1], you: e.classList.contains("you"), bc: getComputedStyle(e).borderTopColor }));
      const bs = getComputedStyle(document.querySelector(".pz-top.best")).boxShadow, ys = getComputedStyle(document.querySelector(".pz-top.you:not(.best)")).boxShadow, tg = getComputedStyle(document.querySelector(".pz-tag.you")).backgroundColor, qb = getComputedStyle(document.querySelector(".pz-top.best .pz-qc .qi")).backgroundColor;
      return { bs, ys, tg, qb, th: Math.round(th.top), r0: Math.round(r0.top), ih: innerHeight, dv, cells, rows: [...document.querySelectorAll(".pz-top")].map((r) => r.querySelector(".pz-qc")?.className.match(/q-(\w+)/)?.[1]) }; });
    ok(rx.th < rx.ih && rx.r0 <= rx.ih - 40, "w53 360: the table starts above the fold", rx);
    ok(rx.bs.includes(rx.qb) && !/192, 57, 43/.test(rx.ys + rx.tg) && rx.ys !== "none", "w53 one colour rule: the best row's border is its chip's green; your row an outline and a neutral 'Jij' (not red)", { bs: rx.bs, qb: rx.qb, ys: rx.ys, tg: rx.tg });
    ok(rx.dv.length && rx.dv.every((c) => c >= 4.5), "w53 the Δ colour: contrast >= 4.5:1 on its row", rx.dv);
    ok(rx.cells.every((c) => c.q) && rx.cells.find((c) => c.you)?.bc !== rx.cells.find((c) => !c.you)?.bc, "w53 the strip coloured by class, your answer outlined", rx.cells);
    ok(/\+1[\s\u00a0]punt en dubbele opbrengst op 9, 8 en 11/.test(rv.why) && !/Vanaf hier wint/.test(rv.why), "w53 Waarom: one concrete reason (what the best move gains), not the generic sentence", rv.why);
    // the caption of an option without a spot: at the board's top edge, readable in light mode
    await page.locator(`.pz-top[data-bl-id="${dev}"]`).scrollIntoViewIfNeeded(); await page.click(`.pz-top[data-bl-id="${dev}"]`); await sleep(300);
    const cc = await contrast(G, ".pz-board .pz-cap"), cpos = await G(() => { const b = document.querySelector(".pz-board").getBoundingClientRect(), c = document.querySelector(".pz-board .pz-cap").getBoundingClientRect(); return { top: Math.round(c.top - b.top), bottom: Math.round(b.bottom - c.bottom) }; });
    ok(cc && cc.on && cc.ratio >= 4.5 && cc.fs >= 11.5 && /^COntwikkelkaart$/.test(cc.t) && cpos.top <= 12, "w53 the corner chip (no spot): contrast >= 4.5:1 in light mode, at the board's top edge, short (letter + 'Ontwikkelkaart', nothing cut)", { ...cc, ...cpos });
    await shot(page, "nl-light-360-w53-reveal-caption.png");
    const sz = await sizes(G); ok(!sz.small.length && !sz.tiny.length, "w53 reveal: text >= 11.5 px, tap targets >= 40 px", sz);
    const o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, "w53 360: no sideways overflow", o);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 8. w53 a mouse: hovering a row shows its ghost; the reveal opens without it (until the mouse really moves) ──
  { const { page, G, errs, ctx } = await open(browser, { touch: false, vw: 412, vh: 923, time: DAY_C }); await openToday(page);
    const r0 = await page.locator('[data-pz-o="0"]').boundingBox();
    await page.mouse.move(r0.x + 60, r0.y + 20); await page.mouse.move(r0.x + 70, r0.y + 24, { steps: 3 }); await sleep(250);
    let gh = await ghost(G); ok(gh.on === "1", "w53 mouse: hovering a row shows its ghost", gh);
    await page.click('[data-pz-o="0"]'); const ck = await page.locator("[data-pz-a=check]").boundingBox();
    await page.mouse.move(ck.x + ck.width / 2, ck.y + ck.height / 2); await page.mouse.down(); await page.mouse.up(); await page.waitForSelector(".pz-verdict"); await baked(page); await sleep(300);
    gh = await ghost(G); const hl = await G(() => document.querySelectorAll(".pz-top.hl").length);
    ok(gh.on === "0" && hl === 0, "w53 mouse: the reveal opens without a left-over hover ghost", { gh, hl });
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 9. w53 every puzzle of both banks (question and reveal, 360): no letters on top of each other, none on a token or a harbour; the numbers never contradict the grade ──
  { const { page, G, errs, ctx } = await open(browser, { time: DAY_C }); await openToday(page);
    const gr = await G(async () => {
      const P = await import("/src/puzzle.js"), ui = window.__colonistGame.dailyUi.pz, out = { pair: [], cross: [] };
      for (const [bank, tag] of [[await P.loadBank(), "daily"], [await P.loadSetupBank(), "setup"]]) {
        const seen = {};
        bank.list.forEach((p, i) => { const F = ui.fmt.call({ nl: () => false }, p), cls = p.c.map((_, k) => P.grade(p, k).cls);
          p.c.forEach((_, a) => p.c.forEach((__, b) => { if (a && b && a < b && F.d(a) === F.d(b) && cls[a] !== cls[b]) out.pair.push(`${tag} ${i}: ${F.d(a)} ${cls[a]}/${cls[b]}`); }));
          p.c.forEach((_, k) => { if (!k) return; const s = `${p.k === "setup" ? "S" : "M"} ${F.d(k)}`; if (seen[s] && seen[s] !== cls[k]) out.cross.push(`${tag} ${i}: ${s} ${seen[s]}/${cls[k]}`); seen[s] ||= cls[k]; }); });
      }
      return out; });
    ok(!gr.pair.length, "w53 every puzzle: two options that read the same Δ have the same class", gr.pair.slice(0, 4));
    ok(!gr.cross.length, "w53 across the puzzles of one scale: one Δ text, one class (start spots have their own, wider scale, said under the table)", gr.cross.slice(0, 4));
    const bad = await G(async (src) => { const crowd = eval(`(${src})`), P = await import("/src/puzzle.js"), ui = window.__colonistGame.dailyUi.pz, bad = []; // (in the page: 355 puzzles x 3 boards)
      for (const tr of [false, true]) { const N = (tr ? await P.loadSetupBank() : await P.loadBank()).list.length;
        for (let i = 0; i < N; i++) { await ui.open(tr ? { trainer: true, index: i } : { practice: true, index: i }); let c = crowd(); if (c.bad?.length || c.err) bad.push([tr ? "setup" : "daily", i, "q", c.bad || c.err]);
          const p = ui.puzzle(); for (const k of [p.c.length - 1, 1]) { ui.reveal(k, { cls: "x", loss: 0 }); c = crowd(); if (c.bad?.length || c.err) bad.push([tr ? "setup" : "daily", i, `r${k}`, c.bad || c.err]); } } }
      return bad; }, CROWD.toString());
    ok(!bad.length, "w53 all puzzles of both banks, question and reveal: no letter within 28 px of another, none on a number token or a harbour", { n: bad.length, first: bad.slice(0, 6) });
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
