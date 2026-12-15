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
  const look = () => G(() => {
    const card = document.querySelector(".pxf"); if (!card) return null;
    const tiles = [...card.querySelectorAll(".pxf-t")];
    return { inProg: !!card.closest(".px-prog"), title: card.querySelector(".pxf-hd")?.textContent, skip: card.hasAttribute("data-i18n-skip"),
      heads: tiles.map((t) => t.querySelector(".pxf-h")?.textContent.trim()), vals: Object.fromEntries(tiles.map((t) => [t.dataset.pxf, t.querySelector(".pxf-v")?.textContent.trim() + " | " + (t.querySelector(".pxf-s")?.textContent.trim() || "")])),
      taps: tiles.filter((t) => t.matches("button.tap")).map((t) => t.dataset.pxfgame), icons: tiles.filter((t) => t.querySelector(".pxf-ic svg")).length, accents: new Set(tiles.map((t) => getComputedStyle(t).backgroundImage + getComputedStyle(t).backgroundColor)).size,
      top: tiles.every((t) => Math.abs(t.querySelector(".pxf-top").getBoundingClientRect().top - t.getBoundingClientRect().top - parseFloat(getComputedStyle(t).paddingTop)) < 2),
      more: card.querySelector("[data-pxfall]")?.textContent.trim(), exp: card.querySelector("[data-pxfall]")?.getAttribute("aria-expanded"),
      bars: card.querySelectorAll(".pxf-sb").length, lv: [...card.querySelectorAll(".pxf-sb")].map((e) => e.getAttribute("aria-label")), lh: card.querySelector(".pxf-lh")?.innerText.replace(/\s+/g, " "),
      rivalL: card.querySelector(".pxf-t.rival")?.getAttribute("aria-label"), h2h: (() => { const w = card.querySelector(".pxf-h2h .w"), l = card.querySelector(".pxf-h2h .l"); if (!w || !l) return false; const rgb = (e) => getComputedStyle(e).color.match(/[\d.]+/g).map(Number); const [wr, wg] = rgb(w), [lr, lg] = rgb(l); return wg > wr && lr > lg; })(),
      rivSz: (() => { const r = card.querySelector(".pxf-t.rival .pxf-v"), st = card.querySelector('.pxf-t[data-pxf="streak"] .pxf-v'); return !!r && !!st && getComputedStyle(r).fontSize === getComputedStyle(st).fontSize && !!card.querySelector(".pxf-t.rival .pxf-s .pxf-lvi"); })(),
      few: card.querySelectorAll(".pxf-sb.few").length, fewL: card.querySelector(".pxf-fewl")?.textContent, lvBg: getComputedStyle(card.querySelector(".pxf-lvls") || card).backgroundColor, badge: card.querySelector(".pxf-t.hot .pxf-badge")?.textContent, chip: card.querySelector(".pxf-d")?.textContent,
      chart: !!document.querySelector(".px-prog .px-sc"), most: document.querySelector(".px-prog .px-mm")?.innerText.replace(/\s+/g, " ").trim() || "", ptiles: [...document.querySelectorAll(".px-prog .px-tiles > div")].map((d) => d.innerText.replace(/\s+/g, " ").trim()), pRow: (() => { const t = [...document.querySelectorAll(".px-prog .px-tiles > div")]; const r = t.map((e) => e.getBoundingClientRect()); return t.length === 3 && r.every((x) => Math.abs(x.top - r[0].top) < 2 && Math.abs(x.height - r[0].height) < 2) && t.every((e) => { const b = e.querySelector("b"); return b.getClientRects().length === 1 && b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= e.getBoundingClientRect().right - 4; }); })(),
      dot: getComputedStyle(document.querySelector(".px-mdots i.on") || document.body).backgroundColor, lost: getComputedStyle(document.querySelector(".px-sc circle.lost") || document.body).fill,
      odd: tiles.length % 2 ? Math.round(tiles[tiles.length - 1].getBoundingClientRect().width - card.querySelector(".pxf-tiles").getBoundingClientRect().width) : 0, broke: tiles.filter((t) => { const v = t.querySelector(".pxf-v"); return v && v.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(v).lineHeight); }).map((t) => t.querySelector(".pxf-v").textContent),
      frac: getComputedStyle(card.querySelector(".pxf-sb-n") || card).color, ink: getComputedStyle(document.querySelector(".px-prog")).color, txt: card.innerText };
  });
  let c = await look();
  ok(c && c.inProg && c.title === (nl ? "Jouw hoogtepunten" : "Your highlights") && c.skip, `${tag}: the highlights are a part of the Your progress card (a small heading inside it)`, c && { inProg: c.inProg, title: c.title });
  ok(c && c.chart && (nl ? /^Meest gemist:/ : /^Most missed:/).test(c.most) && c.dot !== c.lost && !/^rgb\((2[0-5]\d|1\d\d), (\d{1,2}|1[0-4]\d), (\d{1,2}|1[0-4]\d)\)$/.test(c.dot), `${tag}: Your progress keeps its chart and "Most missed" (its dots violet, not the chart's red/orange of a loss)`, c && { most: c.most, dot: c.dot, lost: c.lost });
  ok(c && c.ptiles.length === 3 && c.ptiles[0] === (nl ? "15 spellen 7 gewonnen" : "15 games 7 won") && c.ptiles[1] === (nl ? "8 u 45 m speeltijd" : "8 h 45 m time played") && (nl ? /^\d+ Precisie 9 beoordeeld$/ : /^\d+ Accuracy 9 reviewed$/).test(c.ptiles[2]) && c.pRow && !/gemarkeerde zetten|marked moves/.test(c.ptiles.join()), `${tag}: w68 the headline is what you played: 15 games (7 won), the time played, accuracy (9 reviewed): one row of three, each number on one line inside its tile; no empty "marked moves per game"`, c?.ptiles);
  ok(c && c.heads.length === 4 && c.more === (nl ? "Toon alles" : "Show all") && c.exp === "false" && c.bars === 0, `${tag}: folded: 4 tiles and "Show all"`, c && { heads: c.heads, more: c.more });
  ok(c && (nl ? /^3 op rij \| Record!$/ : /^3 in a row \| Record!$/).test(c.vals.streak) && c.badge === "Record!", `${tag}: the streak: 3 in a row (the pass & play loss does not break it) = the best: a Record! badge`, c?.vals.streak);
  ok(c && (nl ? /^Grootmeester \|/ : /^Grandmaster \|/).test(c.vals.tough) && (nl ? /^\d+ \u2013 4 \| Jij \u00b7 Meester$/ : /^\d+ \u2013 4 \| You \u00b7 Master$/).test(c.vals.rival) && c.rivSz && c.h2h && (nl ? /^Je rivaal: Jij \d+, Meester 4$/ : /^Your rival: You \d+, Master 4$/).test(c.rivalL || ""), `${tag}: toughest beaten: Grandmaster; the rival head to head ("2 – 4" as big as the streak, yours green, theirs red; "You · Master" under it)`, [c?.vals.tough, c?.vals.rival, c?.rivalL]);
  await page.click("[data-pxfall]"); await sleep(300);
  c = await look();
  const H = nl ? ["Winstreeks", "Zwaarste bot", "Je rivaal", "Beste precisie", "Snelste winst", "Laatste 7 dagen", "Langste potje"] : ["Win streak", "Toughest beaten", "Your rival", "Best accuracy", "Fastest win", "Last 7 days", "Longest game"];
  ok(c && c.heads.join() === H.join() && c.more === (nl ? "Toon minder" : "Show less") && c.exp === "true" && (await G(() => document.activeElement?.matches("[data-pxfall]"))), `${tag}: Show all: every tile (streak, toughest, rival, accuracy, fastest, 7 days, time), focus stays on the toggle`, c?.heads);
  ok(c && c.icons === 7 && c.accents >= 6 && c.top, `${tag}: each tile its own icon and accent tint, labels at the top`, c && { icons: c.icons, accents: c.accents, top: c.top });
  ok(c && /^7 (spellen|games)=/.test(c.vals.week) && c.chip === "=" && (nl ? /\| t\.o\.v\. de 7 dagen ervoor$/ : /\| vs the 7 days before$/).test(c.vals.week) && (nl ? /^(\d+u\d\d|\d+m) \| \d+ beurten · (gewonnen|verloren)$/ : /^(\d+h\d\d|\d+m) \| \d+ turns · (won|lost)$/).test(c.vals.long) && !c.vals.time, `${tag}: last 7 days with a change chip ("="); w68 the longest game in place of Time played (one time total on the page: the headline)`, [c?.vals.week, c?.vals.long]);
  ok(c && c.bars >= 3 && c.lv.every((l) => /: \d+\/\d+(, (weinig potjes|few games))?$/.test(l)) && (nl ? /^Winst per botniveau als dit de sterkste bot aan tafel was$/ : /^Wins vs each bot level when it was the strongest bot at the table$/).test(c.lh || "") && c.frac === c.ink, `${tag}: wins vs each bot level (a bar per level, the fractions in full ink)`, c && { bars: c.bars, lh: c.lh, frac: c.frac, ink: c.ink });
  ok(c && c.few >= 1 && c.few < c.bars && c.fewL === (nl ? "weinig potjes (minder dan 3)" : "few games (under 3)") && !/^rgba\(0, 0, 0, 0\)$/.test(c.lvBg), `${tag}: a level with fewer than 3 games: a faded, striped bar and a caption; the card on a light teal tint`, c && { few: c.few, fewL: c.fewL, bg: c.lvBg });
  ok(c && c.taps.length === 4 && c.odd === 0 && !c.broke.length, `${tag}: four tiles open a game (toughest, accuracy, fastest, longest); an odd last tile takes the full width; no value broken over two lines`, c && { taps: c.taps, odd: c.odd, broke: c.broke });
  ok(c && !/—/.test(c.txt) && (!nl || !/\b(games|won|best|streak|rival|played|fastest|toughest|accuracy|days|show)\b/i.test(c.txt)), `${tag}: no em dash in the text${nl ? "; no English of ours" : ""}`, c?.txt);
  let s = await sizes(G), o = await overflow(G); ok(!s.small.length && !s.tiny.length && o.page <= 0 && !o.wide.length, `${tag}: text >= 11.5 px, taps >= 40 px, no overflow`, { s, o });
  const endV = await G(() => { const sc = document.querySelector(".hs-scroll"), card = document.querySelector(".px-prog"), more = card.querySelector(".pxf-more"); sc.scrollTop += card.getBoundingClientRect().bottom + 14 - sc.getBoundingClientRect().bottom; const nav = [...document.querySelectorAll("nav, [role=tablist]")].map((e) => e.getBoundingClientRect()).filter((r) => r.top > innerHeight / 2 && r.height > 30).sort((x, y) => x.top - y.top)[0]; const navTop = nav ? nav.top : innerHeight; return { more: Math.round(more.getBoundingClientRect().bottom), card: Math.round(card.getBoundingClientRect().bottom), navTop: Math.round(navTop) }; });
  ok(endV.card <= endV.navTop - 6 && endV.more <= endV.card - 8, `${tag}: Show all open, scrolled to the end: the card and its Show less clear the bottom nav`, endV);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await sleep(200); await page.screenshot({ path: path.join(SHOTS, `pastgames-${tag}-highlights.png`) });
    await page.click("[data-pxfall]"); await G(() => document.querySelector(".hs-scroll").scrollTo(0, 0)); await sleep(250); await page.screenshot({ path: path.join(SHOTS, `pastgames-${tag}.png`) }); await page.click("[data-pxfall]"); await sleep(250); }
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
