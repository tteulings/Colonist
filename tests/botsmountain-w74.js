// w74 THE MOUNTAIN on the Bots page (Classic, Strength): node tests/botsmountain-w74.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// A seeded local history (games where every bot was one level: Grandmaster 2 of 7 won, Super Expert+ 1 of 3, Hard 3 of 6, Builder 0 of 2).
// Checks: the climb in order (shared summit Super Expert+ / Grandmaster with the "statistically level" note and their duel, then Super Expert,
// Master, the Hard bot as base camp at 25), each with its honest win rate against 3 Hard bots and "likely a to b"; your score per bot next
// to it ("no games yet" where there are none); the foothills by rating; the hard numbers folded (per bot: %, range, games, rating ±; the
// duels: wins, games, gap ±) and they open; a row opens the profile, whose line is the honest figure against 3 Hard bots; text >= 11.5 px,
// taps >= 44 px, no sideways overflow, the pill readable (contrast >= 4.5) in light and dark; Dutch without English of ours; no em dash;
// no page errors. SHOTS: 360x780 nl light and 412x923 en dark (top, and with the hard numbers open).
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8674, SHOTS = process.env.SHOTS || process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const DAY = "2026-12-16T10:00:00+01:00", NOW = Date.parse(DAY), D = 864e5;

function metasOf() {
  const plan = [["grandmaster", 7, 2], ["superplus", 3, 1], ["expert", 6, 3], ["builder", 2, 0]];
  const ms = []; let i = 0;
  for (const [lv, n, w] of plan) for (let j = 0; j < n; j++, i++) {
    const won = j < w, win = won ? 0 : 1 + (j % 3);
    const seats = [{ name: "Tijs", vp: won ? 10 : 7, you: true }, ...[0, 1, 2].map((q) => ({ name: "B" + q, vp: !won && q + 1 === win ? 10 : 5, prof: lv, custom: false }))];
    ms.push({ id: "mt" + String(i).padStart(6, "0"), v: 1, start: NOW - (30 - i) * D, end: NOW - (30 - i) * D + 40 * 60e3, mode: "classic", board: "island", n: 4, pts: 10, hot: false, seats, me: 0, winner: won ? 0 : win, result: won ? "won" : "lost", turns: 50 + i, ms: 30 * 60e3, star: false });
  }
  return ms;
}

const BASE = `http://localhost:${port}/index.html`;
async function open(browser, { lang, pal, vw, vh }) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light" });
  await ctx.clock.install({ time: new Date(DAY) });
  await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); localStorage.setItem("colonist.lbname.v1", "skip"); } } catch (_) {} }, [lang, pal]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(300);
  return { ctx, page, errs, G: (f, a) => page.evaluate(f, a) };
}

const look = (G) => G(() => {
  const mt = document.querySelector(".px-mt"); if (!mt) return null;
  const T = (e) => (e?.innerText || "").replace(/\s+/g, " ").trim();
  const rows = [...mt.querySelectorAll(".px-mt-row")].map((r) => ({ k: r.dataset.open, rk: T(r.querySelector(".rk")), v: T(r.querySelector(".v")), ci: T(r.querySelector(".px-mt-ci")), you: T(r.querySelector(".px-mt-you")), camp: r.closest(".px-mt-camp")?.className }));
  const low = [...mt.querySelectorAll(".px-mt-low")].map((r) => ({ k: r.dataset.open, you: T(r.querySelector(".px-mt-you")), rt: T(r.querySelector(".px-mt-rt")) }));
  const pill = mt.querySelector(".px-mt-pill");
  const px = (s) => { const v = (s.match(/[\d.]+/g) || []).map(Number); const srgb = /^color\(srgb/.test(s); const c = v.slice(0, 3).map((x) => (srgb ? x * 255 : x)); return [...c, v.length > 3 ? v[3] : 1]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const bgEff = (e) => { const L = []; for (; e; e = e.parentElement) { const c = px(getComputedStyle(e).backgroundColor); if (c[3] > 0) { L.push(c); if (c[3] >= 1) break; } } let acc = [255, 255, 255, 1]; for (const c of L.reverse()) acc = over(c, acc); return acc; };
  const eff = (col, e) => { const c = px(col); return c[3] >= 1 ? c : over(c, bgEff(e)); };
  const css = (c) => `rgb(${c.slice(0, 3).map(Math.round).join(", ")})`;
  const bgOf = (e) => css(bgEff(e));
  const ciEl = mt.querySelector(".wh .ci"), whEl = mt.querySelector(".px-mt-row .wh");
  const seg = document.querySelector(".px-seg.wide button.on");
  return { sub: T(mt.querySelector(".rv-gt small")), tick: T(mt.querySelector(".px-mt-tk")), legCi: T(mt.querySelector(".px-mt-leg .px-mt-ci")), legs: mt.querySelectorAll(".px-mt-leg").length,
    chev: !!mt.querySelector(".px-mt-nums summary .px-mt-chev"), sumH: Math.round(mt.querySelector(".px-mt-nums summary").getBoundingClientRect().height),
    ciC: css(eff(getComputedStyle(ciEl).backgroundColor, whEl)), trackC: bgOf(whEl),
    rkC: [...mt.querySelectorAll(".px-mt-row .rk")].map((e) => [css(eff(getComputedStyle(e).borderTopColor, e.parentElement)), bgOf(e.parentElement)]),
    seg: seg && { text: T(seg), shadow: getComputedStyle(seg).boxShadow },
    title: T(mt.querySelector(".rv-gt b")), hon: T(mt.querySelector(".px-mt-hon")), rows, low, pill: T(pill), lv: T(mt.querySelector(".px-mt-lv")), summit: [...mt.querySelectorAll(".px-mt-camp.top .px-mt-row")].map((r) => r.dataset.open),
    det: mt.querySelector(".px-mt-nums")?.open, sum: T(mt.querySelector(".px-mt-nums summary")), fh: T(mt.querySelector(".px-mt-fh")), txt: mt.innerText,
    pillC: pill && [getComputedStyle(pill).color, getComputedStyle(pill).backgroundColor] };
});
const nums = (G) => G(() => {
  const T = (e) => (e?.innerText || "").replace(/\s+/g, " ").trim();
  const [t1, t2] = [...document.querySelectorAll(".px-mt-nums table")];
  return { fits: [...document.querySelectorAll(".px-mt-nums .bpg-tw")].every((w) => w.scrollWidth <= w.clientWidth + 1), nowrap: [...document.querySelectorAll(".px-mt-nums td:not(.px-mt-anc)")].every((d) => getComputedStyle(d).whiteSpace === "nowrap"), head: [...t1.querySelectorAll("thead th")].map(T), bots: [...t1.querySelectorAll("tbody tr")].map((r) => [...r.children].map(T)), duels: [...t2.querySelectorAll("tbody tr")].map((r) => [...r.children].map(T)), foot: [...document.querySelectorAll(".px-mt-nums .bpg-foot")].map(T) };
});
const checks = (G) => G(() => {
  const small = [], tiny = [], wide = [];
  for (const e of document.querySelectorAll(".px-mt, .px-mt *")) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(cs.fontSize) < 11.5) small.push((e.className?.baseVal ?? e.className) + ":" + cs.fontSize);
    if (e.matches("button, summary") && r.height < 44) tiny.push((e.className || e.tagName) + ":" + Math.round(r.width) + "x" + Math.round(r.height));
    if (!e.closest(".bpg-tw") && (r.right > innerWidth + 1 || r.left < -1)) wide.push(e.className?.baseVal ?? e.className);
  }
  return { small: small.slice(0, 5), tiny: tiny.slice(0, 5), wide: wide.slice(0, 5), page: document.documentElement.scrollWidth - innerWidth };
});
const rgb = (s) => { const v = (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number); return /^color\(srgb/.test(s) ? v.map((x) => x * 255) : v; };
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

async function run(browser, { lang, pal, vw, vh, tag }) {
  const nl = lang === "nl";
  const { page, G, errs, ctx } = await open(browser, { lang, pal, vw, vh });
  await G(async (ms) => { const H = window.__colonistGame.hist; await H.open(); for (const m of ms) await H.put({ ...m }, { state: {} }, { quiet: true }); }, metasOf());
  await page.locator("[data-tab=bots]").first().tap(); await page.waitForSelector(".px-mt", { timeout: 15000 }).catch(() => {}); await sleep(700);
  const c = await look(G);
  ok(c && c.title === (nl ? "De berg" : "The mountain"), `${tag}: the Classic strength view is the mountain`, c?.title);
  ok(c && (nl ? c.hon === "Eerlijk gemeten: de bots zien alleen wat jij ziet." : c.hon === "Honestly measured: the bots see only what you see.") && c.sub === (nl ? "winsten per 100 potjes tegen drie Moeilijke bots" : "wins per 100 games against three Hard bots"), `${tag}: says it is honestly measured; the subtitle: per 100 games against three Hard bots`, c && [c.hon, c.sub]);
  ok(c && c.rows.map((r) => r.k).join() === "grandmaster,superplus,super,master,expert", `${tag}: the climb: Grandmaster, Super Expert+, Super Expert, Master, base camp Hard`, c?.rows.map((r) => r.k));
  ok(c && c.summit.join() === "grandmaster,superplus" && c.rows[0].rk === "1=" && c.rows[1].rk === "1=" && c.rows[2].rk === "3" && c.pill === (nl ? "Gedeelde top: statistisch gelijk" : "Shared summit: statistically level"), `${tag}: Grandmaster and Super Expert+ share the summit (both 1=), the pill says statistically level`, c && { summit: c.summit, pill: c.pill, rk: c.rows.map((r) => r.rk) });
  ok(c && c.lv === (nl ? "Grootmeester en Superexpert+ zijn statistisch gelijk. Grootmeester staat eerst: die was de sterkste in hun duel, 75 tegen 73. De twee Moeilijke bots wonnen de andere 52 van 200 potjes." : "Grandmaster and Super Expert+ are statistically level. Grandmaster stands first: it won their duel 75 to 73. The two Hard bots won the other 52 of 200 games."), `${tag}: the note under the summit: level, and why the Grandmaster stands first`, c?.lv);
  const V = nl ? ["60,5%", "61,0%", "49,0%", "35,5%", "25%"] : ["60.5%", "61.0%", "49.0%", "35.5%", "25%"];
  ok(c && c.rows.map((r) => r.v).join() === V.join(), `${tag}: honest win rates against 3 Hard bots`, c?.rows.map((r) => r.v));
  const CI = (a, b) => (nl ? `waarschijnlijk ${a}–${b}%` : `likely ${a}–${b}%`);
  ok(c && c.rows[0].ci === CI(54, 67) && c.rows[1].ci === CI(54, 68) && c.rows[2].ci === CI(42, 56) && c.rows[3].ci === CI(29, 42) && c.rows[4].ci === (nl ? "Basiskamp: een eerlijk deel" : "Base camp: an even share"), `${tag}: each with its 95% range, simply ("likely a–b%"); the Hard bot is the base camp`, c?.rows.map((r) => r.ci));
  ok(c && c.tick === (nl ? "25% = toeval" : "25% = chance") && c.legCi === CI(54, 67) && c.legs === 1, `${tag}: the first bar carries the legend: "25% = chance" under the tick, the range by the line`, c && [c.tick, c.legCi, c.legs]);
  const Y = (w, n, few) => (nl ? `Jij tegen deze bot: ${w} van ${n} gewonnen (eerlijk deel 25%)${few ? " te weinig potjes om iets te zeggen" : ""}` : `You vs this bot: won ${w} of ${n} (even share 25%)${few ? " too few games to tell" : ""}`), NONE = nl ? "Jij tegen deze bot: nog geen potjes" : "You vs this bot: no games yet";
  ok(c && c.rows.map((r) => r.you).join("|") === [Y(2, 7), Y(1, 3, 1), NONE, NONE, Y(3, 6)].join("|"), `${tag}: your own score per bot next to it, with the even share; under 5 games "too few games to tell"`, c?.rows.map((r) => r.you));
  ok(c && c.low.map((r) => r.k).join() === "builder,trader,shark,intermediate,beginner,simple" && c.low[0].you === Y(0, 2, 1) && c.low.every((r) => !r.rt) && c.low[1].you === NONE && c.fh === (nl ? "Onder het basiskamp: op waardering" : "Below the base camp: by rating"), `${tag}: below the base camp: one line "by rating", no numbers, your score`, c && { low: c.low.slice(0, 2), fh: c.fh });
  ok(c && c.det === false && c.sum === (nl ? "De harde cijfers" : "The hard numbers") && c.chev && c.sumH >= 44, `${tag}: the hard numbers are folded behind a 44 px row with a chevron`, c && { det: c.det, sum: c.sum, chev: c.chev, h: c.sumH });
  ok(c && !/—/.test(c.txt) && (!nl || !/\b(likely|won|games|You|rating|summit|level|Base camp|even share|hard numbers|Honestly|measured|chance|too few)\b/.test(c.txt)), `${tag}: no em dash${nl ? "; no English of ours" : ""}`, nl ? c?.txt.split("\n").filter((l) => /\b(likely|won|games|You|rating|summit|level|Base camp|even share|hard numbers|Honestly|measured|chance|too few)\b/.test(l)) : "");
  const cr = c?.pillC ? contrast(c.pillC[0], c.pillC[1]) : 0;
  ok(cr >= 4.5, `${tag}: the summit pill is readable (contrast ${cr.toFixed(2)})`, c?.pillC);
  const lc = contrast(c.ciC, c.trackC), rc = Math.min(...c.rkC.map(([a, b]) => contrast(a, b)));
  ok(lc >= 3 && rc >= 3, `${tag}: the range line against its track ${lc.toFixed(2)}, the rank rings against the card ${rc.toFixed(2)} (>= 3)`, { ci: c.ciC, track: c.trackC });
  ok(c.seg && /inset/.test(c.seg.shadow) && c.seg.text === (nl ? "Sterkte" : "Strength"), `${tag}: the chosen view (Strength) is marked with an accent outline`, c.seg);
  let k = await checks(G);
  ok(!k.small.length && !k.tiny.length && !k.wide.length && k.page <= 0, `${tag}: text >= 11.5 px, taps >= 44 px, no sideways overflow`, k);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `mountain-${tag}.png`) }); }
  // the hard numbers
  await page.locator(".px-mt-nums summary").tap(); await sleep(300);
  const n = await nums(G);
  ok(n.bots.slice(0, 2).map((r) => r[0]).join() === (nl ? "Grootmeester,Superexpert+" : "Grandmaster,Super Expert+"), `${tag}: the table in the cards' order (Grandmaster first)`, n.bots.slice(0, 2).map((r) => r[0]));
  const sp = n.bots.find((r) => /Super ?[Ee]xpert\+/.test(r[0]));
  ok(n.bots.length === 11 && sp && sp.slice(1).join("|") === (nl ? "61,0%|54,1–67,5|1354 ±33" : "61.0%|54.1–67.5|1354 ±33"), `${tag}: per bot: win rate, range, games, rating ±`, sp);
  const hard = n.bots.find((r) => /^(Hard|Moeilijk)$/.test(r[0]));
  ok(hard && hard[1] === "25%" && hard[2] === "–" && hard[3] === "1124 ±15", `${tag}: the Hard bot: 25 by construction, rating 1124 ±15`, hard);
  ok(n.duels.length === 2 && n.duels[0].slice(1).join("|") === (nl ? "75 / 73|200|+1,0 ±11,0" : "75 / 73|200|+1.0 ±11.0") && n.duels[1].slice(1).join("|") === (nl ? "73 / 84|200|−5,5 ±12,5" : "73 / 84|200|−5.5 ±12.5"), `${tag}: the duels: wins, games, gap ±`, n.duels);
  ok(n.foot.length === 6 && n.foot[0] === (nl ? "Gemeten op v2.0.74, december 2026; 200 potjes per bot tegen drie Moeilijke bots, 200 per duel." : "Measured on v2.0.74, December 2026; 200 games per bot against three Hard bots, 200 per duel.") && n.foot.some((t) => /2\.0\.73/.test(t)) && n.foot.some((t) => /^±:/.test(t)), `${tag}: the version stamp, the set-ups, what ± means, why the older figures are left out`, n.foot);
  ok(JSON.stringify(n.head) === JSON.stringify(nl ? ["Bot", "tegen Moeilijk", "Bereik", "Waardering"] : ["Bot", "vs Hard", "Range", "Rating"]) && n.nowrap && n.fits, `${tag}: short headers, number cells do not wrap, both tables fit without scrolling`, n.head);
  const med = n.bots.find((r) => /^(Medium|Gemiddeld)$/.test(r[0]));
  ok(med && med[3] === (nl ? "1000 (ijkpunt)" : "1000 (anchor)"), `${tag}: Medium is the anchor: 1000 (anchor)`, med);
  const fc = await G(() => { let e = document.querySelector(".px-mt"), bg = "rgba(0, 0, 0, 0)"; for (; e && /rgba\(0, 0, 0, 0\)|transparent/.test(bg); e = e.parentElement) bg = getComputedStyle(e).backgroundColor; return [getComputedStyle(document.querySelector(".px-mt-nums .bpg-foot")).color, getComputedStyle(document.querySelector(".px-mt-nums td")).color, bg]; });
  ok(contrast(fc[0], fc[2]) >= 4.5 && contrast(fc[1], fc[2]) >= 4.5, `${tag}: the notes and the table are readable on the card (contrast ${contrast(fc[0], fc[2]).toFixed(2)}, ${contrast(fc[1], fc[2]).toFixed(2)})`, fc);
  k = await checks(G);
  ok(!k.small.length && !k.tiny.length && !k.wide.length && k.page <= 0, `${tag}: open: text >= 11.5 px, taps >= 44 px, the tables scroll inside their box`, k);
  if (SHOTS) { await G(() => { const s = document.querySelector(".hs-scroll"); const d = document.querySelector(".px-mt-nums"); s.scrollTop += d.getBoundingClientRect().top - s.getBoundingClientRect().top - 8; }); await sleep(250); await page.screenshot({ path: path.join(SHOTS, `mountain-${tag}-numbers.png`) }); }
  // a row opens the profile, with the honest figure
  await G(() => document.querySelector(".hs-scroll").scrollTo(0, 0)); await sleep(150);
  await page.locator('.px-mt-row[data-open="grandmaster"]').tap(); await page.waitForSelector(".bp-sheet", { timeout: 5000 }).catch(() => {}); await sleep(400);
  const prof = await G(() => (document.querySelector(".bp-sheet .bp-win")?.innerText || "").replace(/\s+/g, " ").trim());
  ok(prof === (nl ? "Wint 61 van 100 spellen tegen 3 Moeilijke bots (25 = gelijk)" : "Wins 61 of 100 games vs 3 Hard bots (25 = even)"), `${tag}: a row opens its profile; the profile line is the honest figure`, prof);
  ok(errs.length === 0, `${tag}: no page errors`, errs);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    if (process.env.ONLY !== "en") await run(browser, { lang: "nl", pal: "light", vw: 360, vh: 780, tag: "nl-light-360" });
    if (process.env.ONLY !== "nl") await run(browser, { lang: "en", pal: "night", vw: 412, vh: 923, tag: "en-dark-412" });
  } finally { await browser.close(); }
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
