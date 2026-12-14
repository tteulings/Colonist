// w48 GAMES LEADERBOARD (client): node tests/games-board-w48.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// A mock of the API runs in this process on PORT+1 (the real handlers of api/src/lib on an in-memory table); the page uses it via ?lbapi= (localhost only).
// Checks: hidden without an address; opt-in only (nothing sent before Join); join reuses the puzzle nickname; w54 joining sends Past games once
// (no box), an account joined before w54 is backfilled once on the next start, never twice; an empty period says so, with your all-time place; the recovery code is shown once and copyable; a finished game is sent as a summary only (no other fields) and its
// accuracy follows later; the boards (sort × mode × period) with your own row lit, labelled self-reported; another phone claims the identity with
// the code; Settings: remove me (two taps) deletes everything on the server; no sideways overflow at 360 wide; text >= 11.5 px and taps >= 40 px
// on every games-board screen; Dutch shows no English of ours; no page errors. w53: the one-time name prompt is answered ("skip") before each run
// (tests/lbname-w53.js covers it); the copy is shorter: details behind (i) taps, which are checked here too; the Time column and sort. SHOTS: every screen at 360x780 (or VW=412: 412x923), NL light and EN night.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path"), http = require("http");
const core = require("../api/src/lib/core.js"), GS = require("../api/src/lib/games.js"), { handle } = require("../api/src/lib/http.js"), { memStore } = require("../api/src/lib/memstore.js");
const port = +process.argv[2] || 8941, SHOTS = process.env.SHOTS || process.argv[3], APORT = port + 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const DAY = "2026-12-02T10:00:00+01:00", NOW = Date.parse(DAY);

let store = memStore(), log = [];
const env = { PEPPER: "mock-pepper", ALLOWED_ORIGIN: "http://localhost:*", get now() { return NOW + 60e3; } };
const api = http.createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", async () => {
    const u = new URL(req.url, "http://x"); let body = null; if (raw) { try { body = JSON.parse(raw); } catch (_) { body = undefined; } }
    const r = { method: req.method, route: u.pathname.replace(/^\/api\//, ""), origin: req.headers.origin, query: Object.fromEntries(u.searchParams), body, deviceId: req.headers["x-device-id"], ip: "127.0.0.1" };
    if (req.method !== "OPTIONS") log.push({ method: r.method, route: r.route, body });
    core._hits.clear();
    const out = await handle(store, env, r); res.writeHead(out.status, out.headers); res.end(out.body == null ? "" : JSON.stringify(out.body));
  });
});
const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
let gid = 0; const game = (o = {}) => ({ id: "m" + (++gid).toString(36).padStart(7, "0"), end: NOW - 3600e3, mode: "classic", n: 4, bots: ["expert", "expert", "master"], pts: 10, vp: 10, won: true, acc: 80, ms: 35 * 60e3, turns: 60, ...o });
async function seed() {
  store = memStore(); log = [];
  const pl = [["Anna", 9, 6, 86.4], ["Bram", 7, 2, 71.2], ["Cor", 5, 4, 90.1], ["Dewi", 4, 1, null], ["Eva", 12, 5, 78.8], ["Fenna", 2, 2, 95]];
  for (const [i, [nick, n, w, acc]] of pl.entries()) {
    const k = 100 + i; await GS.postJoin(store, env, { deviceId: uuid(k), body: { nick } });
    for (let j = 0; j < n; j++) { core._hits.clear(); await GS.postResult(store, env, { deviceId: uuid(k), body: { game: game({ won: j < w, vp: j < w ? 10 : 7, acc, mode: j % 3 === 2 ? "rush" : "classic", end: NOW - (j % 2 ? 2 : 0.1) * 3600e3 }) } }); }
  }
  core._hits.clear(); GS._fails.clear();
}

const BASE = `http://localhost:${port}/index.html`;
const VW = +process.env.VW || 360, VH = +process.env.VH || (VW >= 400 ? 923 : 780); // w53 VW=412 for the 412 x 923 run (same checks)
async function open(browser, { lang = "en", pal = "night", lb = true, keep = null, vw = VW, vh = VH } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light", ...(keep ? { storageState: keep } : {}) });
  await ctx.clock.install({ time: new Date(DAY) });
  await ctx.addInitScript(([l, p, k]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; if (!k) localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); if (!k) localStorage.setItem("colonist.lbname.v1", "skip"); } } catch (_) {} }, [lang, pal === "night" ? "night" : "light", !!keep]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(lb ? `${BASE}?lbapi=http://localhost:${APORT}` : BASE);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(400);
  return { ctx, page, errs, G: (f, a) => page.evaluate(f, a) };
}
const pick = async (page, name, v) => { if (name === "scope") await page.click(`.glb-filt [data-glb-scope=${v}]`); else await page.selectOption(`[data-glb-sel=${name}]`, v); }; // w54 Period: a segmented row; Mode: a compact picker on it
const shot = async (page, f) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); };
const waitBody = (page) => page.waitForFunction(() => { const b = document.querySelector("[data-glb-body]"); return b && !/Loading|Laden/.test(b.textContent); }, null, { timeout: 10000 }).catch(() => {});
const overflow = (G) => G(() => ({ page: document.documentElement.scrollWidth - innerWidth, wide: [...document.querySelectorAll(".glb *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 4).map((e) => e.className?.baseVal ?? e.className) }));
/** text >= 11.5 px and taps >= 40 px inside the games-board screens (and its Settings group) */
const sizes = (G, sel = ".glb, .glb-set, .glb-link") => G((sel) => {
  const small = [], tiny = [];
  for (const root of document.querySelectorAll(sel)) for (const e of root.querySelectorAll("*")) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(cs.fontSize) < 11.5 && cs.visibility !== "hidden" && !e.closest(".glb-vh")) small.push(e.className + ":" + cs.fontSize);
    if (e.matches("button, input, a[href], label.glb-check") && !e.disabled && !e.matches("label.glb-check input") && (r.height < 40 || r.width < 40)) tiny.push(e.className + ":" + Math.round(r.width) + "x" + Math.round(r.height));
  }
  return { small: small.slice(0, 5), tiny: tiny.slice(0, 5) };
}, sel);
const fakeMetas = (n) => Array.from({ length: n }, (_, i) => ({ id: "old" + String(i).padStart(5, "0"), v: 1, start: NOW - (i + 2) * 864e5 - 40 * 60e3, end: NOW - (i + 2) * 864e5, mode: "classic", board: i % 4 === 3 ? "seafarers" : "island", n: 4, pts: i % 4 === 3 ? 14 : 10, hot: false, seats: [{ name: "You", vp: i % 2 ? 7 : (i % 4 === 3 ? 14 : 10), you: true }, { name: "B1", vp: 5, prof: "expert" }, { name: "B2", vp: i % 2 ? 10 : 6, prof: "master" }, { name: "B3", vp: 4, prof: "simple", custom: false }], me: 0, winner: i % 2 ? 2 : 0, result: i % 2 ? "lost" : "won", turns: 70, ms: 38 * 60e3, star: false, rec: false, acc: i % 3 ? 81.5 : null }));

async function flow(browser, { lang, pal, tag }) {
  await seed();
  const nl = lang === "nl", { page, G, errs, ctx } = await open(browser, { lang, pal });
  // a puzzle nickname from earlier (the Daily puzzle board): reused
  await core.postNick(store, env, { body: { deviceId: await G(() => { const d = JSON.parse(localStorage.getItem("colonist.lb.v1") || "{}"); if (!d.dev) { d.dev = crypto.randomUUID(); d.queue = []; } d.nick = "Tessa"; localStorage.setItem("colonist.lb.v1", JSON.stringify(d)); return d.dev; }), nick: "Tessa" } });
  await G((m) => { const H = window.__colonistGame.hist; return H.open().then(() => { H.metas.push(...m); }); }, fakeMetas(7));
  // the link card on Play
  await G(() => { const sc = document.querySelector(".sh-home"); const c = document.querySelector("[data-glb-open]"); if (sc && c) sc.scrollTop = c.getBoundingClientRect().top - 300; }); await sleep(150);
  ok(!!(await G(() => document.querySelector("[data-glb-open]"))), `${tag}: the link card is on the Play tab`);
  await shot(page, `${tag}-0-play-link.png`);
  // nothing sent before joining: a finished game is ignored
  await G((m) => document.dispatchEvent(new CustomEvent("colonist:gameSaved", { detail: m })), fakeMetas(1).map((m) => ({ ...m, id: "pre00001", end: NOW }))[0]); await sleep(300);
  ok(!log.some((x) => x.route === "games/result"), `${tag}: nothing is sent before Join`);
  await page.click("[data-glb-open]"); await waitBody(page); await sleep(200);
  // w53 the Play card opens the Leaderboard TAB: a tab root (tab bar + gear stay, no back arrow), the 5th tab, labels in full, taps >= 40 px
  const tb = await G(() => ({ tab: document.querySelector(".glb")?.classList.contains("glb-tab"), cur: document.querySelector(".sh-tabs [aria-current]")?.dataset.tab, bar: !document.querySelector(".sh-tabs").hidden, gear: !document.querySelector(".sh-gear").hidden, back: getComputedStyle(document.querySelector(".glb .hs-x")).display, n: document.querySelectorAll(".sh-tab").length, labels: [...document.querySelectorAll(".sh-tab")].map((t) => { const l = t.querySelector(".sh-tab-l"), r = t.getBoundingClientRect(); return { t: l.textContent, cut: l.scrollWidth > l.clientWidth, w: Math.round(r.width), h: Math.round(r.height) }; }), under: (() => { const t = document.querySelector(".sh-tabs").getBoundingClientRect(), x = document.elementFromPoint(innerWidth / 2, t.top + 10); return !!x?.closest(".sh-tabs"); })() }));
  ok(tb.tab && tb.cur === "board" && tb.bar && tb.gear && tb.back === "none" && tb.under, `${tag}: the Play card opens the Leaderboard tab (a tab root: bar and gear stay)`, tb);
  ok(tb.n === 5 && tb.labels[4].t === (nl ? "Ranglijst" : "Leaderboard") && tb.labels.every((l) => !l.cut && l.w >= 40 && l.h >= 40), `${tag}: five tabs, labels in full, taps >= 40 px at ${VW}`, tb.labels);
  // w53 R4 the part switch IS the title row (header-style: the current one underlined, no pill or ring), one "Spellen"/"Games" on screen
  const segOn = await G(() => [...document.querySelectorAll(".glb .hs-bar .glb-parts button")].map((b) => ({ k: b.dataset.glbPart, on: b.classList.contains("on") && b.getAttribute("aria-checked") === "true", line: getComputedStyle(b, "::after").backgroundColor, bg: getComputedStyle(b).backgroundColor, ring: getComputedStyle(b).boxShadow, t: b.textContent, h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width) })));
  ok(segOn.length === 2 && segOn[0].on && !segOn[1].on && segOn[0].line !== segOn[1].line && segOn.every((x) => x.bg === "rgba(0, 0, 0, 0)" && x.ring === "none" && x.h >= 44 && x.w >= 44), `${tag}: Games | Daily puzzle in the title row, Games underlined (no pill), taps >= 44 px`, segOn);
  const twice = await G(() => [...document.querySelectorAll(".glb button")].filter((b) => b.getBoundingClientRect().height && /^(Spellen|Games)$/.test(b.textContent.trim())).length);
  ok(twice === 1, `${tag}: "Spellen"/"Games" is one button on screen (the sort says "Aantal"/"Played")`, twice);
  const cta = await G(() => { const s = document.querySelector(".glb-cta"), r = s.getBoundingClientRect(), b = ["[data-glb=join]", "[data-glb=enter]", ".glb-cta-row [data-glb-i]"].map((q) => s.querySelector(q).getBoundingClientRect()); return { h: Math.round(r.height), row: b.every((x) => Math.abs((x.top + x.bottom) / 2 - (b[0].top + b[0].bottom) / 2) < 3), taps: b.every((x) => x.height >= 40 && x.width >= 40), more: document.querySelector("#glbM-cta").textContent }; });
  ok(cta.row && cta.taps && cta.h <= 90, `${tag}: not joined: the opt-in is one row (Join, "I have a code", (i)), <= 90 px`, cta);
  ok(nl ? /Je naam is openbaar/.test(cta.more) : /Your name is public/.test(cta.more), `${tag}: the (i) of the opt-in says the name is public`);
  const first = await G(() => Math.round(document.querySelector(".glb ol .glb-row").getBoundingClientRect().top));
  ok(first <= 400, `${tag}: not joined: the first player starts within 400 px`, first);
  await shot(page, `${tag}-tab-0-optin.png`);
  const t0 = await G(() => document.querySelector(".glb").innerText);
  ok(!/Zelf gemeld|Self-reported/.test(t0) && (nl ? /Doe mee/.test(t0) && /Ik heb een code/.test(t0) : /Join/.test(t0) && /I have a code/.test(t0)), `${tag}: no "self-reported" label (only in the (i)); the opt-in card shows`);
  ok(await G(() => document.querySelector(".glb-filt [data-glb-scope=all]")?.classList.contains("on") && [...document.querySelectorAll(".glb-filt [data-glb-scope]")].map((b) => b.dataset.glbScope).join() === "all,month,week,today"), `${tag}: first open: All time (the period row starts with it)`);
  // the details are behind the (i): hidden until tapped, then shown (what is sent; that results are self-reported)
  const inf = await G(() => [...document.querySelectorAll(".glb .glb-more")].map((p) => p.hidden));
  ok(inf.length >= 2 && inf.every(Boolean), `${tag}: the details are hidden behind (i)`, inf);
  await page.click(".glb [data-glb-i=self]"); await sleep(100);
  ok(await G((nl) => { const p = document.querySelector("#glbM-self"); return !p.hidden && (nl ? /^Zelf gemeld: .*eigen uitslagen/.test(p.textContent) : /^Self-reported: .*report their own/.test(p.textContent)) && document.querySelector("[data-glb-i=self]").getAttribute("aria-expanded") === "true"; }, nl), `${tag}: (i) in the bar opens what self-reported means`);
  await page.click(".glb [data-glb-i=cta]"); await sleep(100);
  ok(await G((nl) => { const p = document.querySelector("#glbM-cta"); return !p.hidden && (nl ? /datum, spelvorm, spelers, botniveaus/ : /date, mode, players, bot levels/).test(p.textContent) && /(No moves|Geen zetten)/.test(p.textContent) && (nl ? /uit Eerdere spellen tellen mee/ : /from Past games are included/).test(p.textContent); }, nl), `${tag}: (i) on the card lists exactly what is sent, and that Past games come along`);
  await page.click(".glb [data-glb-i=self]"); await page.click(".glb [data-glb-i=cta]"); await sleep(100);
  ok((await G(() => document.querySelectorAll(".glb .plb-row").length)) > 0, `${tag}: the board lists players before joining`);
  await shot(page, `${tag}-1-board-optin.png`);
  await G(() => document.querySelector(".glb-cta").scrollIntoView()); await sleep(100); await shot(page, `${tag}-2-optin-card.png`);
  let s = await sizes(G); ok(!s.small.length && !s.tiny.length, `${tag}: board: text >= 11.5 px, taps >= 40 px`, s);
  let o = await overflow(G); ok(o.page <= 0 && !o.wide.length, `${tag}: board: no sideways overflow at ${VW}`, o);
  // join: the nickname is the puzzle nickname; w54 no backfill box (Past games come along)
  await page.click("[data-glb=join]"); await sleep(200);
  const j = await G(() => ({ nick: document.querySelector("#glbNick").value, box: !!document.querySelector("#glbBf, .glb-check") }));
  ok(j.nick === "Tessa", `${tag}: join reuses the Daily puzzle nickname`, j.nick);
  ok(!j.box, `${tag}: no backfill box`, j);
  await page.fill("#glbNick", "Kut"); await page.click(".glb-go"); await sleep(200);
  ok(!!(await G(() => document.querySelector("#glbErr").textContent)), `${tag}: a rude nickname is refused`);
  await page.fill("#glbNick", "Tessa");
  await shot(page, `${tag}-3-join-nickname.png`);
  s = await sizes(G); ok(!s.small.length && !s.tiny.length, `${tag}: join: text >= 11.5 px, taps >= 40 px`, s);
  await page.click(".glb-go"); await page.waitForSelector(".glb-code", { timeout: 8000 }); await sleep(150);
  const code = await G(() => document.querySelector(".glb-code").textContent.trim());
  ok(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(code), `${tag}: the recovery code is shown`, code);
  const bfs = log.filter((x) => x.route === "games/backfill");
  ok(bfs.length === 1 && bfs[0].body.games.length === 7 && bfs[0].body.games.every((g) => Object.keys(g).every((k) => ["id", "end", "mode", "n", "bots", "pts", "vp", "won", "ms", "turns", "acc"].includes(k))) && bfs[0].body.games.every((g, i, a) => !i || a[i - 1].end >= g.end), `${tag}: joined: the 7 Past games are backfilled at once, newest first, summaries only`, bfs[0]?.body.games[0]);
  await shot(page, `${tag}-4-code-once.png`);
  s = await sizes(G); ok(!s.small.length && !s.tiny.length, `${tag}: code: text >= 11.5 px, taps >= 40 px`, s);
  o = await overflow(G); ok(o.page <= 0 && !o.wide.length, `${tag}: code: no sideways overflow`, o);
  await page.click("[data-glb=saved]"); await waitBody(page); await sleep(200);
  // a finished game: sent as a summary; its accuracy follows
  const meta = { ...fakeMetas(1)[0], id: "new00001", end: NOW + 30e3, acc: null };
  await G((m) => document.dispatchEvent(new CustomEvent("colonist:gameSaved", { detail: m })), meta); await sleep(500);
  await G((m) => document.dispatchEvent(new CustomEvent("colonist:gameSaved", { detail: { ...m, acc: 83.27 } })), meta); await sleep(500);
  const rs = log.filter((x) => x.route === "games/result");
  ok(rs.length === 2 && !("acc" in rs[0].body.game) && rs[1].body.game.acc === 83.3 && !rs[0].body.game.seats && !rs[0].body.game.name, `${tag}: the game is sent as a summary, its accuracy once it is known`, rs.map((x) => x.body.game));
  await G((m) => document.dispatchEvent(new CustomEvent("colonist:gameSaved", { detail: { ...m, acc: 83.27 } })), meta); await sleep(300);
  ok(log.filter((x) => x.route === "games/result").length === 2, `${tag}: not sent again`);
  // the boards: own row lit; sorts, modes, periods
  const opts = await G(() => ({ mode: [...document.querySelectorAll("[data-glb-sel] option")].map((o) => o.textContent).join("|"), per: [...document.querySelectorAll(".glb-filt [data-glb-scope]")].map((b) => b.textContent).join("|"), label: document.querySelector("[data-glb-sel=mode]").getAttribute("aria-label") }));
  // v2.0.63 GAMES_BIG on: Roar Special is a mode on the board
  ok(opts.mode === (nl ? "Alle spelvormen|Klassiek|Rush|Zeevaarders|Roar Special" : "All modes|Classic|Rush|Seafarers|Roar Special") && opts.per === (nl ? "Altijd|Maand|Week|Vandaag" : "All time|Month|Week|Today") && opts.label === (nl ? "Spelvorm" : "Mode"), `${tag}: Mode (a picker) and Period (a row: All time first) say what they filter`, opts);
  const row = await G(() => { const f = document.querySelector(".glb-filt").getBoundingClientRect(), its = [...document.querySelectorAll(".glb-filt [data-glb-scope], .glb-filt .glb-mode")].map((e) => e.getBoundingClientRect()); const pb = [...document.querySelectorAll(".glb-filt [data-glb-scope]")]; return { one: its.every((r) => Math.abs(r.top - its[0].top) < 6), h: Math.round(f.height), taps: its.every((r) => r.width >= 40 && r.height >= 44), full: pb.every((b) => b.scrollWidth <= b.clientWidth + 1), fw: [...new Set(pb.map((b) => getComputedStyle(b).fontWeight))], face: document.querySelector(".glb-mode-f").textContent, onBg: getComputedStyle(pb.find((b) => b.classList.contains("on"))).backgroundColor, sortBg: getComputedStyle(document.querySelector("[data-glb-sort].on")).backgroundColor }; });
  ok(row.one && row.taps && row.full && row.h <= 54, `${tag}: Period and Mode in one row at ${VW} (<= 54 px), labels in full, taps >= 44 px`, row);
  ok(row.fw.length === 1 && row.face === (nl ? "Alle" : "All") && row.onBg !== row.sortBg, `${tag}: R6 the period row: one text weight (no jump), its own tint; the Mode picker says "${nl ? "Alle" : "All"}"`, row);
  const fit = await G(() => [...document.querySelectorAll("[data-glb-sel]")].filter((x) => !x.closest(".glb-mode")).map((sel) => { const cs = getComputedStyle(sel), c = document.createElement("canvas").getContext("2d"); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; const room = sel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); return Math.max(...[...sel.options].map((o) => c.measureText(o.textContent).width)) <= room + 0.5; }));
  ok(fit.every(Boolean), `${tag}: every picker option fits in full`, fit);
  await pick(page, "scope", "all"); await waitBody(page); await sleep(200);
  let me = await G(() => document.querySelector(".glb .plb-row.me")?.innerText || "");
  ok(/Tessa/.test(me), `${tag}: your own row is lit`, me);
  await shot(page, `${tag}-5-board-games-all.png`);
  // more players with 10+ games (a long board: your row out of view at the top); a long name that takes two lines at 360
  for (const [i, nick] of ["Joost-Willem", ...Array.from({ length: 13 }, (_, k) => "Speler" + (k + 1))].entries()) {
    const k = 200 + i; await GS.postJoin(store, env, { deviceId: uuid(k), body: { nick } });
    for (let g = 0; g < 10 + (i % 3); g++) { core._hits.clear(); await GS.postResult(store, env, { deviceId: uuid(k), body: { game: game({ won: g < 2 + (i % 7), end: NOW - (g + 1) * 3600e3 - i * 60e3 }) } }); }
  }
  core._hits.clear();
  await page.click("[data-glb-sort=win]"); await waitBody(page); await sleep(200);
  // the minimum: on your own (not yet ranked) row; the footer does not repeat it then
  const wb = await G(() => ({ body: document.querySelector("[data-glb-body]").innerText, foot: document.querySelector(".glb-foot").innerText }));
  ok((nl ? /Vanaf 10 spellen/ : /From 10 games/).test(wb.body) && !/10/.test(wb.foot), `${tag}: Win % shows its minimum once (on your row)`, wb.foot);
  await shot(page, `${tag}-6-board-win-all.png`);
  // w53 not ranked yet: the reason says what it takes, in full; a sticky chip at the top says where you are and jumps to your row
  const nr = await G(() => { const r = document.querySelector(".glb .plb-row.me"), w = r?.querySelector(".glb-why"); return { why: w?.textContent || "", cut: w ? w.scrollWidth > w.clientWidth + 1 || w.scrollHeight > w.clientHeight + 1 : true, chip: document.querySelector(".glb-mechip")?.textContent || "", pos: document.querySelector(".glb-mechip") && getComputedStyle(document.querySelector(".glb-hd")).position, hd: document.querySelector(".glb-hd .glb-c.on")?.textContent }; });
  const myN = 8; // w54 both runs: the 7 Past games came along with the join (+ the live one)
  ok((nl ? new RegExp(`^Vanaf 10 spellen \\(nog ${10 - myN}\\)$`) : new RegExp(`^From 10 games \\(${10 - myN} to go\\)$`)).test(nr.why) && !nr.cut, `${tag}: not ranked: "from 10 games (N to go)", never cut`, nr);
  ok(nr.chip === (nl ? `Jij: nog ${10 - myN}` : `You: ${10 - myN} to go`) && nr.pos === "sticky", `${tag}: "You: N to go" in the sticky header band`, nr);
  const al = await G(() => document.querySelector(".glb-mechip").getAttribute("aria-label"));
  ok((nl ? new RegExp(`^Naar je eigen rij: niet gerangschikt · ${myN} spel(len)?$`) : new RegExp(`^Go to your row: not ranked · ${myN} games?$`)).test(al), `${tag}: the chip's label says it in full`, al);
  ok(nr.hd === (nl ? "Winst %" : "Win %"), `${tag}: the sorted column's header is marked`, nr.hd);
  await G(() => document.querySelector(".glb-scroll").scrollTo(0, 0)); await sleep(300);
  const jw = await G(() => { const n = [...document.querySelectorAll(".glb .glb-nick")].find((e) => /Joost-Willem/.test(e.textContent)); return n ? { cut: n.scrollWidth > n.clientWidth + 1, lines: Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)), t: n.textContent } : null; });
  ok(jw && !jw.cut && jw.lines <= 2, `${tag}: a long name is never cut (two lines at most)`, jw);
  ok(await G(() => !document.querySelector(".glb-mechip").classList.contains("off")), `${tag}: the chip shows while your row is out of view`);
  await shot(page, `${tag}-6a0-chip-top.png`);
  await page.click(".glb-mechip"); await sleep(900);
  ok(await G(() => { const r = document.querySelector("#glbMe").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), `${tag}: the chip jumps to your row`);
  ok(await G(() => document.querySelector(".glb-mechip").classList.contains("off")), `${tag}: the chip hides while your row is in view`);
  await shot(page, `${tag}-6a-not-ranked-chip.png`);
  // w53 the board refreshes while open: a new result elsewhere shows when the app comes back to the front (and every minute)
  const before = await G(() => document.querySelector("[data-glb-body]").innerText);
  for (let i = 0; i < 9; i++) { core._hits.clear(); await GS.postResult(store, env, { deviceId: uuid(105), body: { game: game({ end: NOW - 1000 * (i + 1) }) } }); }
  await G(() => document.dispatchEvent(new Event("visibilitychange"))); await sleep(500);
  const after = await G(() => document.querySelector("[data-glb-body]").innerText);
  ok(!/Fenna/.test(before) && /Fenna/.test(after), `${tag}: the board refreshes when the app comes back to the front`);
  // w53 time played: a column on every row ("35 m" / "1 u 15 m"), and its own sort
  await page.click("[data-glb-sort=time]"); await waitBody(page); await sleep(200);
  const tm = await G(() => [...document.querySelectorAll(".glb ol:not(.plb-mine) .plb-row")].map((r) => ({ n: r.querySelector(".plb-nick").textContent.trim(), t: r.querySelector(".glb-t").textContent.trim(), on: r.querySelector(".glb-t").classList.contains("on") })));
  const mins = (t) => { const m = t.match(/^(?:(\d+) [hu] )?(\d+) m$/); return m ? (+(m[1] || 0)) * 60 + +m[2] : NaN; };
  ok(tm.length > 2 && tm.every((x) => x.on && Number.isFinite(mins(x.t))) && tm.every((x, i) => !i || mins(tm[i - 1].t) >= mins(x.t)) && tm.some((x) => (nl ? / u \d+ m$/ : / h \d+ m$/).test(x.t)), `${tag}: Time sort: rows by time played, "h u m m" / "m m"`, tm.slice(0, 4));
  ok(tm.filter((x) => / [hu] /.test(x.t)).every((x) => / [hu] \d\d m$/.test(x.t)), `${tag}: minutes as two digits after the hours ("7 u 00 m")`, tm.map((x) => x.t));
  ok(/^(Eva|Anna)/.test(tm[0].n) && mins(tm.find((x) => /^Eva/.test(x.n)).t) === 12 * 35, `${tag}: Time = the sum of the games' play time (Eva: 12 × 35 m = 7 h 0 m)`, tm.find((x) => /^Eva/.test(x.n)));
  ok((await G(() => document.querySelector(".glb .glb-hd").innerText)).match(nl ? /Aantal[\s\S]*Tijd[\s\S]*Winst %/ : /Played[\s\S]*Time[\s\S]*Win %/), `${tag}: columns Played, Time, Win %`);
  await shot(page, `${tag}-6b-board-time.png`);
  const tg = await G(() => Math.min(...[...document.querySelectorAll(".glb ol .glb-row")].map((r) => { const ext = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }; return ext(r.querySelector(".glb-t")).left - ext(r.querySelectorAll(".glb-c")[0]).right; })));
  ok(tg >= 8, `${tag}: Time sort: the Games number keeps its distance from the time (>= 8 px)`, Math.round(tg * 10) / 10);
  await pick(page, "scope", "all"); await waitBody(page); await sleep(200); // R4 all time: the widest times ("16 u 23 m")
  const tgA = await G(() => Math.min(...[...document.querySelectorAll(".glb ol .glb-row")].map((r) => { const ext = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }; return ext(r.querySelector(".glb-t")).left - ext(r.querySelectorAll(".glb-c")[0]).right; })));
  ok(tgA >= 8, `${tag}: Time sort, all time: still >= 8 px between the number and the time`, Math.round(tgA * 10) / 10);
  s = await sizes(G); o = await overflow(G); ok(!s.small.length && !s.tiny.length && o.page <= 0 && !o.wide.length, `${tag}: Time board: sizes and no overflow`, { s, o });
  await page.click("[data-glb-sort=acc]"); await pick(page, "mode", "classic"); await pick(page, "scope", "today"); await waitBody(page); await sleep(200);
  const mc = await G(() => ({ chip: document.querySelector(".glb-mchip")?.textContent, face: !!document.querySelector(".glb-mode.on .glb-mode-f svg"), me: document.querySelector(".glb-mechip")?.textContent || "" }));
  ok(mc.chip === (nl ? "Klassiek" : "Classic") && mc.face && (!mc.me || mc.me.startsWith(nl ? "Klassiek: " : "Classic: ")), `${tag}: R6 a chosen mode: a chip with its name (and an ✕), the picker a teal icon, your chip says it is your ${nl ? "Klassiek" : "Classic"} place`, mc);
  await shot(page, `${tag}-7-board-acc-classic-today.png`);
  await page.click("[data-glb-sort=games]"); await pick(page, "mode", "rush"); await pick(page, "scope", "week"); await waitBody(page); await sleep(200);
  ok((await G(() => [...document.querySelectorAll(".glb .plb-row")].length)) > 0, `${tag}: Rush · Week lists players`);
  await pick(page, "mode", "all"); await pick(page, "scope", "month"); await waitBody(page); await sleep(200);
  me = await G(() => document.querySelector(".glb .plb-row.me")?.innerText || "");
  ok(/Tessa/.test(me), `${tag}: own rank on Month`, me);
  await G(() => document.querySelector(".glb .plb-row.me")?.scrollIntoView({ block: "center" })); await sleep(100);
  await shot(page, `${tag}-8-own-rank.png`);
  s = await sizes(G); ok(!s.small.length && !s.tiny.length, `${tag}: boards: text >= 11.5 px, taps >= 40 px`, s);
  o = await overflow(G); ok(o.page <= 0 && !o.wide.length, `${tag}: boards: no sideways overflow`, o);
  // show the code again / rotate
  await page.click("[data-glb=code]"); await sleep(200);
  ok((await G(() => document.querySelector(".glb-code")?.textContent.trim())) === code, `${tag}: the code can be shown again on this phone`);
  await shot(page, `${tag}-9-code-again.png`);
  await page.click("[data-glb=board]"); await sleep(100);
  // w53 the Daily puzzle board in the same tab: "Games | Daily puzzle" at the top
  await page.click(".glb [data-glb-part=daily]"); await page.waitForFunction(() => /\d/.test(document.querySelector(".glb [data-lb-body]")?.innerText || ""), null, { timeout: 8000 }).catch(() => {});
  const dp = await G(() => ({ card: !!document.querySelector(".glb .plb-card"), rows: document.querySelectorAll(".glb .plb-card .plb-row").length, self: getComputedStyle(document.querySelector(".glb .hs-bar .glb-i-bar")).display, cur: document.querySelector(".sh-tabs [aria-current]")?.dataset.tab }));
  ok(dp.card && dp.rows > 0 && dp.self === "none" && dp.cur === "board", `${tag}: the tab's Daily puzzle part: that board, no "self-reported"`, dp);
  await shot(page, `${tag}-tab-daily.png`);
  await page.click(".glb [data-glb-part=games]"); await waitBody(page); await sleep(150);
  ok(await G(() => !!document.querySelector(".glb [data-glb-body] .glb-row")), `${tag}: back to the games board`);
  await G(() => document.querySelector(".glb-scroll").scrollTo(0, 0)); await sleep(100);
  const firstJ = await G(() => Math.round(document.querySelector(".glb ol .glb-row").getBoundingClientRect().top));
  ok(firstJ <= 330, `${tag}: joined: the first player starts within 330 px (the part switch is the title row)`, firstJ);
  await shot(page, `${tag}-tab-joined-top.png`);
  // the Play tab closes it (tab roots: no history entry each); the Leaderboard tab opens it again; Back returns to Play
  await page.click(".sh-tabs [data-tab=play]"); await sleep(250);
  ok(await G(() => !document.querySelector(".glb") && document.querySelector(".sh-tabs [aria-current]")?.dataset.tab === "play"), `${tag}: the Play tab closes the Leaderboard tab`);
  await page.click(".sh-tabs [data-tab=board]"); await waitBody(page); await sleep(250);
  ok(await G(() => !!document.querySelector(".glb.glb-tab") && document.querySelector(".sh-tabs [aria-current]")?.dataset.tab === "board"), `${tag}: the Leaderboard tab opens it`);
  const hv = await G(() => { const t = document.querySelector(".sh-tabs [data-tab=board]"), cs = getComputedStyle(t); return { sh: cs.boxShadow, tf: cs.transform, bg: cs.backgroundColor }; });
  ok(hv.sh === "none" && hv.tf === "none" && hv.bg === "rgba(0, 0, 0, 0)", `${tag}: the tapped tab keeps no raised hover card`, hv);
  await page.click(".sh-tabs [data-tab=review]"); await sleep(400);
  ok(await G(() => !document.querySelector(".glb") && document.querySelector(".sh-tabs [aria-current]")?.dataset.tab === "review"), `${tag}: another tab replaces it`);
  await page.click(".sh-tabs [data-tab=board]"); await waitBody(page); await sleep(300);
  await page.goBack().catch(() => {}); await sleep(500);
  ok(await G(() => !document.querySelector(".glb") && window.__colonistGame.home.open && document.querySelector(".sh-tabs [aria-current]")?.dataset.tab === "play"), `${tag}: Back from the Leaderboard tab: Play`);
  // w53 the Play card shows your week once you are on the board
  const lk = await G(() => document.querySelector("[data-glb-linksub]")?.textContent || "");
  ok((nl ? /^Deze week: (#\d+ · )?\d+ spel(len)?$/ : /^This week: (#\d+ · )?\d+ games?$/).test(lk), `${tag}: the Play card: your week`, lk);
  await G(() => { const sc = document.querySelector(".sh-home"); const c = document.querySelector("[data-glb-open]"); if (sc && c) sc.scrollTop = c.getBoundingClientRect().top - 300; }); await sleep(100);
  await shot(page, `${tag}-9b-play-link-joined.png`);
  // another phone: enter the code
  const two = await open(browser, { lang, pal });
  await two.G(() => { const sc = document.querySelector(".sh-home"); const c = document.querySelector("[data-glb-open]"); if (sc && c) sc.scrollTop = c.getBoundingClientRect().top - 300; });
  await two.page.click("[data-glb-open]"); await waitBody(two.page); await sleep(150);
  await two.page.click("[data-glb=enter]"); await sleep(200);
  ok((await two.G(() => document.querySelector("#glbCodeH")?.textContent || "")) === (nl ? "Staat op je andere telefoon: Instellingen › Ranglijst spellen › Herstelcode" : "On your other phone: Settings › Games leaderboard › Recovery code"), `${tag}: enter code: where to find it`);
  await two.page.fill("#glbCode", "ABCD-EFGH-JKMN-PQRS"); await two.page.click(".glb-go"); await sleep(300);
  const bad = await two.G(() => ({ t: document.querySelector("#glbErr").textContent, c: getComputedStyle(document.querySelector("#glbErr")).color, b: getComputedStyle(document.querySelector("#glbCode")).borderTopColor, d: getComputedStyle(document.documentElement).getPropertyValue("--danger").trim(), inv: document.querySelector("#glbCode").getAttribute("aria-invalid") }));
  ok(!!bad.t && bad.c === bad.b && bad.inv === "true", `${tag}: a wrong code is refused: the error and the field in the error colour`, bad);
  await shot(two.page, `${tag}-10a-enter-code-wrong.png`);
  await two.page.fill("#glbCode", code.toLowerCase().replace(/-/g, " "));
  await shot(two.page, `${tag}-10-enter-code.png`);
  s = await sizes(two.G); ok(!s.small.length && !s.tiny.length, `${tag}: enter code: text >= 11.5 px, taps >= 40 px`, s);
  await two.page.click(".glb-go"); await sleep(600);
  const t2 = await two.G(() => document.querySelector(".glb").innerText);
  ok(/Tessa/.test(t2), `${tag}: the second phone plays as Tessa`, t2.slice(0, 120));
  const toast2 = await two.G(() => document.querySelector(".sh-toast")?.innerText || "");
  ok((nl ? /Gekoppeld\. Deze telefoon speelt nu als Tessa/ : /Linked\. This phone now plays as Tessa/).test(toast2), `${tag}: the second phone says it is linked (a toast)`, toast2);
  const srvN = (await GS.getMe(store, env, { deviceId: await two.G(() => JSON.parse(localStorage.getItem("colonist.lb.v1")).dev) })).body.games;
  await two.G(() => window.__colonistGame.settingsUI.open()); await sleep(300);
  const set2 = await two.G(() => document.querySelector(".glb-set")?.innerText || "");
  ok(srvN > 0 && new RegExp(`\\b${srvN} (spel|game)`).test(set2), `${tag}: the second phone shows the server's count of games`, { srvN, set2 });
  ok(two.errs.length === 0, `${tag}: no page errors (phone 2)`, two.errs); await two.ctx.close();
  // Settings: remove me, two taps
  await G(() => window.__colonistGame.settingsUI.open()); await sleep(300);
  await G(() => document.querySelector(".glb-set").scrollIntoView({ block: "center" })); await sleep(100);
  ok(/Tessa/.test(await G(() => document.querySelector(".glb-set").innerText)), `${tag}: Settings: on the leaderboard as Tessa`);
  const sub0 = await G(() => document.querySelector("[data-glb-rmsg]").textContent);
  ok(nl ? /Je naam blijft op de ranglijst van de Dagpuzzel/.test(sub0) : /Your name stays on the Daily puzzle board/.test(sub0), `${tag}: remove says the shared name stays on the puzzle board`, sub0);
  await page.click('[data-glb-set="remove"]'); await sleep(150);
  ok(await G(() => document.querySelector('[data-glb-set="remove"]').classList.contains("sure")), `${tag}: remove: armed (filled)`);
  await page.clock.runFor(4300); await sleep(100);
  ok(await G(() => { const r = document.querySelector('[data-glb-set="remove"]'); return !r.classList.contains("sure") && !/Tik nog eens|Tap again/.test(r.innerText); }), `${tag}: remove: back by itself after 4 s`);
  await page.click('[data-glb-set="remove"]'); await sleep(150);
  await shot(page, `${tag}-11-remove-confirm.png`);
  s = await sizes(G, ".glb-set"); ok(!s.small.length && !s.tiny.length, `${tag}: Settings: text >= 11.5 px, taps >= 40 px`, s);
  ok(/Tik nog eens|Tap again/.test(await G(() => document.querySelector(".glb-set").innerText)), `${tag}: remove asks to tap again`);
  ok(!log.some((x) => x.route === "games/me" && x.method === "DELETE"), `${tag}: nothing deleted after one tap`);
  await page.click('[data-glb-set="remove"]'); await sleep(400);
  ok(log.some((x) => x.route === "games/me" && x.method === "DELETE"), `${tag}: removed after the second tap`);
  ok((nl ? /Gewist\. Je spellen staan niet meer op de ranglijst/ : /Removed\. Your games are no longer/).test(await G(() => document.querySelector(".sh-toast")?.innerText || "")), `${tag}: a toast says it is removed`);
  const left = [...(store.tables.get("Games") || new Map()).values()].filter((g) => g.nick === "Tessa").length + (await GS.getGamesBoard(store, env, { query: { scope: "all" } })).body.top.filter((x) => x.nick === "Tessa").length;
  ok(left === 0, `${tag}: Tessa is gone from the boards`);
  ok(/Niet op de ranglijst|Not on the leaderboard/.test(await G(() => document.querySelector(".glb-set").innerText)), `${tag}: Settings: not on the leaderboard`);
  await shot(page, `${tag}-12-removed.png`);
  if (nl) { const txt = await G(() => document.querySelector(".glb-set").innerText); ok(!/leaderboard|games|Remove/i.test(txt), `${tag}: no English of ours in Dutch`, txt); }
  ok(errs.length === 0, `${tag}: no page errors`, errs); await ctx.close();
}

// w54 an account joined before the backfill was automatic (games/me: backfill true): its Past games go once, on the next start, never twice;
// a period with no rows says which period, plus your all-time place and one tap to it; All time by default; a chosen period is remembered.
const oldMetas = (n, days) => fakeMetas(n).map((m, i) => ({ ...m, id: "pre" + String(i).padStart(5, "0"), start: NOW - (days + i) * 864e5 - 40 * 60e3, end: NOW - (days + i) * 864e5, star: true }));
async function w54(browser, { lang, pal, tag }) {
  store = memStore(); log = []; core._hits.clear(); GS._fails.clear();
  const nl = lang === "nl";
  // another player, all time only (a backfill 50 days back)
  await GS.postJoin(store, env, { deviceId: uuid(900), body: { nick: "Mo" } }); core._hits.clear();
  await GS.postBackfill(store, env, { deviceId: uuid(900), body: { games: [game({ end: NOW - 50 * 864e5 }), game({ end: NOW - 51 * 864e5, won: false, vp: 6 })] } }); core._hits.clear();
  const { page, G, errs, ctx } = await open(browser, { lang, pal });
  const dev = await G(() => { const d = JSON.parse(localStorage.getItem("colonist.lb.v1") || "{}"); if (!d.dev) { d.dev = crypto.randomUUID(); d.queue = []; } d.nick = "Tijs"; localStorage.setItem("colonist.lb.v1", JSON.stringify(d)); return d.dev; });
  const j = await GS.postJoin(store, env, { deviceId: dev, body: { nick: "Tijs" } }); core._hits.clear();
  ok(j.status === 200, `${tag}: Tijs joined on the server (before w54: nothing backfilled)`, j.status);
  // this phone: joined, the backfill not done (as before w54); 4 Past games, 40-43 days old (all time only), stored for real
  await G(([dev, m]) => { localStorage.setItem("colonist.glb.v1", JSON.stringify({ joined: true, dev, nick: "Tijs", games: 0, sent: {} })); localStorage.setItem("colonist.glb.view", JSON.stringify({ sort: "games", mode: "all", scope: "week" })); const H = window.__colonistGame.hist; return H.open().then(() => Promise.all(m.map((x) => H.put(x, { v: 1 }, { quiet: true })))); }, [dev, oldMetas(4, 40)]);
  const reload = async () => { await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(400); }; // (IndexedDB, Past games, stays)
  await reload();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("colonist.glb.v1") || "{}").bf === true, null, { timeout: 8000 }).catch(() => {});
  let bfs = log.filter((x) => x.route === "games/backfill");
  ok(bfs.length === 1 && bfs[0].body.games.length === 4, `${tag}: joined before: the 4 Past games are backfilled once, on the next start (no tap)`, bfs.map((x) => x.body.games.length));
  const srv = (await GS.getGamesBoard(store, env, { query: { scope: "all" } })).body.top.find((x) => x.nick === "Tijs");
  ok(srv && srv.games === 4, `${tag}: on the server: Tijs, 4 games, all time`, srv);
  // never twice: a restart, the board opened
  log.length = 0; await reload();
  await page.click(".sh-tabs [data-tab=board]"); await waitBody(page); await sleep(400);
  ok(!log.some((x) => x.route === "games/backfill"), `${tag}: never twice (a restart and the board opened: no backfill)`, log.map((x) => x.route));
  // All time by default (the "week" saved before w54 was no choice); Tijs is on it
  const st = await G(() => ({ on: document.querySelector(".glb-filt [data-glb-scope].on")?.dataset.glbScope, me: document.querySelector(".glb .plb-row.me")?.innerText || "" }));
  ok(st.on === "all" && /Tijs/.test(st.me), `${tag}: first open: All time, your row on it`, st);
  await shot(page, `${tag}-w54-0-alltime.png`);
  // an empty period: which one, your all-time place, one tap back; no "not on it yet", no "0 players"
  await page.click(".glb-filt [data-glb-scope=today]"); await waitBody(page);
  await page.waitForSelector(".glb .glb-else", { timeout: 8000 }).catch(() => {});
  const e = await G(() => ({ t: document.querySelector(".glb [data-glb-body]").innerText, btn: document.querySelector(".glb .glb-show")?.dataset.glbScope, bt: document.querySelector(".glb .glb-show")?.textContent }));
  ok((nl ? /Vandaag heeft nog niemand gespeeld\./ : /Nobody played today yet\./).test(e.t), `${tag}: empty period: "Nobody played today yet."`, e.t);
  ok((nl ? /Jij, altijd: #1 ·\u00a04\u00a0spellen/ : /You, all time: #1 ·\u00a04\u00a0games/).test(e.t) && (e.t.match(nl ? /Vandaag/g : /today/gi) || []).length === 1, `${tag}: your all-time place instead, said once (no repeat of the period; "· 4 games" kept together)`, e.t);
  ok(!/not on it yet|staat er nog niet op/.test(e.t) && !/\b0 (players|spelers)\b/.test(e.t), `${tag}: never "not on it yet", no "0 players"`, e.t);
  ok(e.btn === "all" && e.bt === (nl ? "Toon altijd" : "Show all time"), `${tag}: one tap to All time`, e);
  let o = await overflow(G); let sz = await sizes(G); ok(o.page <= 0 && !o.wide.length && !sz.small.length && !sz.tiny.length, `${tag}: empty period: no overflow, sizes`, { o, sz });
  await shot(page, `${tag}-w54-1-today-empty.png`);
  await page.click(".glb .glb-show"); await waitBody(page); await sleep(200);
  ok(await G(() => document.querySelector(".glb-filt [data-glb-scope].on")?.dataset.glbScope === "all" && !!document.querySelector(".glb .plb-row.me")), `${tag}: "Show all time" goes there`);
  // a chosen period is remembered
  await page.click(".glb-filt [data-glb-scope=month]"); await waitBody(page); await sleep(200);
  await shot(page, `${tag}-w54-2-month-empty.png`);
  await reload();
  await page.click(".sh-tabs [data-tab=board]"); await waitBody(page); await sleep(300);
  ok(await G(() => document.querySelector(".glb-filt [data-glb-scope].on")?.dataset.glbScope === "month"), `${tag}: the chosen period (Month) is remembered`);
  // the control block did not grow (241 px joined in 231e82f, title row included)
  await page.click(".glb-filt [data-glb-scope=all]"); await waitBody(page); await sleep(200);
  const first = await G(() => Math.round(document.querySelector(".glb ol .glb-row").getBoundingClientRect().top));
  ok(first <= 250, `${tag}: joined: the first player within 250 px (the period row replaced the pickers)`, first);
  await page.selectOption("[data-glb-sel=mode]", "rush"); await waitBody(page); await sleep(300);
  const md = await G(() => ({ on: document.querySelector(".glb-mode").classList.contains("on"), t: document.querySelector(".glb [data-glb-body]").innerText }));
  await shot(page, `${tag}-w54-3-mode-rush.png`);
  await page.click(".glb-mchip"); await waitBody(page); await sleep(200);
  ok(await G(() => !document.querySelector(".glb-mchip") && !document.querySelector(".glb-mode.on") && document.querySelector("[data-glb-sel=mode]").value === "all"), `${tag}: R6 the chip's ✕ shows all modes again`);
  ok(md.on && (nl ? /Nog niemand\. Spelvorm: Rush\./ : /Nobody here yet\. Mode: Rush\./).test(md.t) && !/not on it yet|staat er nog niet op/.test(md.t), `${tag}: Mode filtering: the picker is lit, the empty line names the mode`, md);
  ok(errs.length === 0, `${tag}: no page errors`, errs); await ctx.close();
}

(async () => {
  await new Promise((r) => api.listen(APORT, r));
  const browser = await chromium.launch();
  { await seed(); const { page, G, errs, ctx } = await open(browser, { lb: false });
    ok(!(await G(() => document.querySelector("[data-glb-open]"))), "no address: no games-board link");
    ok(await G(() => document.querySelectorAll(".sh-tab").length === 4 && !document.querySelector(".sh-tab[data-tab=board]")), "no address: four tabs (no Leaderboard tab)");
    await G(() => window.__colonistGame.settingsUI.open()); await sleep(300);
    ok(!(await G(() => document.querySelector(".glb-set"))), "no address: no games-board group in Settings");
    ok(log.length === 0, "no address: not one request", log.length);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  if (!process.env.ONLY54) await flow(browser, { lang: "nl", pal: "light", tag: `nl-light-${VW}` });
  if (!process.env.ONLY54) await flow(browser, { lang: "en", pal: "night", tag: `en-dark-${VW}` });
  await w54(browser, { lang: "nl", pal: "light", tag: `nl-light-${VW}` });
  await w54(browser, { lang: "en", pal: "night", tag: `en-dark-${VW}` });
  await browser.close(); api.close();
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
