// w64 YOUR HIGHLIGHTS on Past games (the leaderboard's old You page): node tests/paststats-w64.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// A seeded local history (14 games against bots, a pass & play game that must not count), opened from the Review tab while OFFLINE (the numbers
// come from this device, never the server). Checks: the card sits right under "Your progress" (whose chart and "Most missed" stay); streak (3 in
// a row, best 3), last 7 days with the change, time played, toughest bot beaten, fastest win, best accuracy, your rival, wins per strongest bot;
// a tile with a game opens it; no card without finished games; text >= 11.5 px, taps >= 40 px, no sideways overflow; Dutch without English of
// ours; no page errors. youStats() on its own: the same numbers. SHOTS: 360x780 nl light and 412x923 en dark.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8661, SHOTS = process.env.SHOTS || process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const DAY = "2026-12-02T10:00:00+01:00", NOW = Date.parse(DAY), D = 864e5;

/** 14 games of "Tijs" against bots: wins at 0, 3, 4, 7, 11, 12, 13 (a 3-win streak at the end, best 3), a Grandmaster beaten, Master the rival;
 *  every third game unreviewed; the reviewed ones carry marked moves (so "Most missed" shows). Plus a pass & play game (hot): never counted. */
function metasOf() {
  const bots = [["expert", "expert", "master"], ["master", "master", "master"], ["simple", "beginner", "intermediate"], ["expert", "super", "expert"], ["grandmaster", "expert", "expert"]];
  const ms = Array.from({ length: 14 }, (_, i) => { const b = bots[i % bots.length], won = [0, 3, 4, 7, 11, 12, 13].includes(i), win = won ? 0 : 1 + (i % 3);
    const seats = [{ name: "Tijs", vp: won ? 10 : 7, you: true }, ...b.map((p, j) => ({ name: "B" + j, vp: !won && j + 1 === win ? 10 : 5 + j, prof: p, custom: false }))];
    if (!won) seats[win].prof = i % 2 ? "master" : seats[win].prof;
    const acc = i % 3 ? 70 + i * 1.7 : null;
    return { id: "ps" + String(i).padStart(6, "0"), v: 1, start: NOW - (14 - i) * D * 0.9 - 40 * 60e3, end: NOW - (14 - i) * D * 0.9, mode: "classic", board: "island", n: 4, pts: 10, hot: false, seats, me: 0, winner: won ? 0 : win, result: won ? "won" : "lost", turns: 50 + i, ms: (22 + (i * 7) % 30) * 60e3, star: false, rec: false, acc, ...(acc != null ? { mist: { build: 1 + (i % 2), bank: i % 3 === 1 ? 1 : 0 }, fmt: 0 } : {}) }; });
  // pass & play, the newest: a loss for "you" would break the streak if it counted
  ms.push({ id: "pshot01", v: 1, start: NOW - 3 * 3600e3, end: NOW - 2 * 3600e3, mode: "classic", board: "island", n: 2, pts: 10, hot: true, seats: [{ name: "Ann", vp: 10, you: true }, { name: "Piet", vp: 6, you: true }], me: 1, winner: 0, result: "lost", turns: 40, ms: 30 * 60e3, star: false, rec: false, acc: null });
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
const sizes = (G) => G(() => {
  const small = [], tiny = [];
  for (const e of document.querySelectorAll(".pxf, .pxf *")) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(cs.fontSize) < 11.5) small.push(e.className + ":" + cs.fontSize);
    if (e.matches("button") && (r.height < 40 || r.width < 40)) tiny.push(e.className + ":" + Math.round(r.width) + "x" + Math.round(r.height));
  }
  return { small: small.slice(0, 5), tiny: tiny.slice(0, 5) };
});
const overflow = (G) => G(() => ({ page: document.documentElement.scrollWidth - innerWidth, wide: [...document.querySelectorAll(".pxf *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 4).map((e) => e.className?.baseVal ?? e.className), clip: [...document.querySelectorAll(".pxf-t > *")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== "visible").length }));

async function run(browser, { lang, pal, vw, vh, tag }) {
  const nl = lang === "nl";
  const { page, G, errs, ctx } = await open(browser, { lang, pal, vw, vh });
  // youStats on its own (the module the card uses)
  const S = await G((m) => import("./src/past-stats.js").then((P) => P.youStats(m, Date.parse("2026-12-02T10:00:00+01:00"))), metasOf());
  ok(S && S.n === 14 && S.wins === 7 && S.cur === 3 && S.best === 3 && S.tough?.k === "grandmaster" && S.rival?.k === "master" && S.levels.length >= 3 && S.acc && S.fast, `${tag}: youStats: 14 games (pass & play left out), 7 won, streak 3 (best 3), Grandmaster beaten, Master the rival`, S && { n: S.n, w: S.wins, cur: S.cur, best: S.best, tough: S.tough?.k, rival: S.rival, lv: S.levels.length });
  ok(await G(() => import("./src/games-board.js").then((m) => typeof m.youStats === "function" && !m.PAGES.some((p) => p.k === "you"))), `${tag}: the leaderboard has no You page any more (youStats still exported for old imports)`);
  // no finished games: no highlights card
  await page.click(".sh-tabs [data-tab=review]"); await page.waitForSelector(".hs .hs-scroll", { timeout: 10000 }); await sleep(400);
  ok(!(await G(() => !!document.querySelector(".pxf"))), `${tag}: no games yet: no highlights card`);
  await G(() => window.__colonistGame.histClose()); await page.click(".sh-tabs [data-tab=play]").catch(() => {}); await sleep(200);
  // seed this device's history, then go offline: the numbers come from here
  await G(async (ms) => { const H = window.__colonistGame.hist; await H.open(); for (const m of ms) await H.put({ ...m }, { state: {} }, { quiet: true }); }, metasOf());
  await ctx.setOffline(true);
  await page.click(".sh-tabs [data-tab=review]"); await page.waitForSelector(".hs .pxf", { timeout: 10000 }).catch(() => {}); await sleep(500);
  const c = await G(() => {
    const card = document.querySelector(".pxf"); if (!card) return null;
    const prev = card.previousElementSibling, tiles = [...card.querySelectorAll(".pxf-t")];
    return { after: prev?.classList.contains("px-prog") ? "progress" : prev?.className, title: card.querySelector(".rv-gt b")?.textContent, skip: card.hasAttribute("data-i18n-skip"),
      heads: tiles.map((t) => t.querySelector(".pxf-h")?.textContent.trim()), vals: Object.fromEntries(tiles.map((t) => [t.querySelector(".pxf-h")?.textContent.trim(), t.querySelector(".pxf-v")?.textContent.trim() + " | " + (t.querySelector(".pxf-s")?.textContent.trim() || "")])),
      taps: tiles.filter((t) => t.matches("button.tap")).map((t) => t.dataset.pxfgame), hot: !!card.querySelector(".pxf-t.hot .pxf-flame"), bars: card.querySelectorAll(".pxf-sb").length,
      lv: [...card.querySelectorAll(".pxf-sb")].map((e) => e.getAttribute("aria-label")), lh: card.querySelector(".pxf-lh")?.innerText.replace(/\s+/g, " "),
      chart: !!document.querySelector(".px-prog .px-sc"), most: document.querySelector(".px-prog .px-mm")?.innerText.replace(/\s+/g, " ").trim() || "", ptiles: document.querySelectorAll(".px-prog .px-tiles > div").length,
      bg: getComputedStyle(tiles[1]).backgroundColor, odd: tiles.length % 2 ? Math.round(tiles[tiles.length - 1].getBoundingClientRect().width - card.querySelector(".pxf-tiles").getBoundingClientRect().width) : 0, broke: tiles.filter((t) => { const v = t.querySelector(".pxf-v"); return v && v.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(v).lineHeight); }).map((t) => t.querySelector(".pxf-v").textContent), cardBg: getComputedStyle(card).backgroundColor, txt: card.innerText };
  });
  ok(c && c.after === "progress" && c.title === (nl ? "Jouw hoogtepunten" : "Your highlights") && c.skip, `${tag}: the highlights card sits right under Your progress`, c && { after: c.after, title: c.title });
  ok(c && c.chart && c.ptiles === 3 && (nl ? /^Meest gemist:/ : /^Most missed:/).test(c.most), `${tag}: Your progress keeps its tiles, chart and "Most missed"`, c && { chart: c.chart, ptiles: c.ptiles, most: c.most });
  const H = nl ? ["Winstreeks", "Laatste 7 dagen", "Speeltijd", "Sterkste bot verslagen", "Snelste winst", "Beste precisie", "Je rivaal"] : ["Win streak", "Last 7 days", "Time played", "Toughest bot beaten", "Fastest win", "Best accuracy", "Your rival"];
  ok(c && H.every((h) => c.heads.includes(h)), `${tag}: tiles: streak, last 7 days, time played, toughest bot, fastest win, best accuracy, rival`, c?.heads);
  ok(c && (nl ? /^3 op rij \| Beste: 3$/ : /^3 in a row \| Best: 3$/).test(c.vals[H[0]]) && c.hot, `${tag}: the streak: 3 in a row (the pass & play loss does not break it), best 3, a flame`, c && c.vals[H[0]]);
  ok(c && (nl ? /^Grootmeester \|/ : /^Grandmaster \|/).test(c.vals[H[3]]) && (nl ? /^Meester \| versloeg je \d+ keer$/ : /^Master \| beat you \d+ times$/).test(c.vals[H[6]]), `${tag}: toughest bot beaten: Grandmaster; rival: Master`, [c?.vals[H[3]], c?.vals[H[6]]]);
  ok(c && (nl ? /^\d+ spel(len)? \| /.test(c.vals[H[1]]) : /^\d+ games? \| /.test(c.vals[H[1]])) && /\d+ (u|h) \d\d m \| 14 (spellen|games)$/.test(c.vals[H[2]]), `${tag}: last 7 days and time played (14 games)`, [c?.vals[H[1]], c?.vals[H[2]]]);
  ok(c && c.bars >= 3 && c.lv.every((l) => /: \d+\/\d+$/.test(l)) && (nl ? /Winst per sterkste bot De sterkste bot aan tafel/ : /Won by strongest bot The strongest bot at the table/).test(c.lh || ""), `${tag}: wins per strongest bot (a bar per level)`, c && { bars: c.bars, lh: c.lh });
  ok(c && c.taps.length === 3 && c.bg !== c.cardBg && !/^rgba\(0, 0, 0, 0\)$/.test(c.bg) && c.odd === 0 && !c.broke.length, `${tag}: three tiles open a game (toughest, fastest, best accuracy); tiles on a soft background; an odd last tile takes the full width; no value broken over two lines`, c && { taps: c.taps, bg: c.bg, odd: c.odd, broke: c.broke });
  ok(c && !/—/.test(c.txt) && (!nl || !/\b(games|won|best|streak|rival|played|fastest|toughest|accuracy|days)\b/i.test(c.txt)), `${tag}: no em dash in the text${nl ? "; no English of ours" : ""}`, c?.txt);
  let s = await sizes(G), o = await overflow(G); ok(!s.small.length && !s.tiny.length && o.page <= 0 && !o.wide.length, `${tag}: text >= 11.5 px, taps >= 40 px, no overflow`, { s, o });
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `pastgames-${tag}.png`) }); await page.locator(".pxf").scrollIntoViewIfNeeded(); await sleep(200); await page.screenshot({ path: path.join(SHOTS, `pastgames-${tag}-highlights.png`) }); }
  // a tile with a game opens it
  await G(() => { window.__opened = null; window.__colonistGame._histOpenGame = (id) => { window.__opened = id; }; });
  const id = await G(() => document.querySelector(".pxf-t.tap")?.dataset.pxfgame);
  await page.click(".pxf-t.tap"); await sleep(150);
  ok(id && (await G(() => window.__opened)) === id, `${tag}: a tile opens its game`, id);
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
