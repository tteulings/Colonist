// w62 GAMES LEADERBOARD, the visual board: node tests/games-board-w62.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// A mock of the API runs in this process on PORT+1 (the real handlers of api/src/lib on an in-memory table), as in tests/games-board-w48.js.
// Checks: points by default on 7 days; the podium (2 · 1 · 3, crown, gold / silver / bronze, a free step with 2 players); movement since
// yesterday (▲ / ▼ / new); the weekly champion line and trophies on rows; your row lit and the progress hint ("N points to pass Rosa"); the
// "+24 points · you passed Rosa!" moment after a game, its count-up and confetti (none with reduced motion); swiping between the pages
// (follows the finger, axis lock, past 25% or a flick, rubber band at the ends, vertical scroll left alone); the page dots; the ⋯ menu (mode,
// your entry → recovery code); w64: no You page (4 pages; its numbers are on Past games, tests/paststats-w64.js); the ranked table under the
// podium (every player, the podium too; place, movement, name, the page's number in bold, games / won / win % / accuracy; the Won column
// gone below 380 px; your row lit); a server without points shows games, never "– pts"; text >= 11.5 px, taps >= 40 px, no sideways overflow,
// Dutch without English of ours, no page errors.
// SHOTS: 360x780 nl light and 412x923 en dark (both runs), see the names below.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path"), http = require("http");
const core = require("../api/src/lib/core.js"), GS = require("../api/src/lib/games.js"), { handle } = require("../api/src/lib/http.js"), { memStore } = require("../api/src/lib/memstore.js");
const port = +process.argv[2] || 8801, SHOTS = process.env.SHOTS || process.argv[3], APORT = port + 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const DAY = "2026-12-02T10:00:00+01:00", NOW = Date.parse(DAY), D = 864e5;

let store = memStore(), log = [], noPts = false; // w64 noPts: the API answers as a server from before points (no `pts` on a row)
const env = { PEPPER: "mock-pepper", ALLOWED_ORIGIN: "http://localhost:*", CHAMP_FROM: "2026-11-02", get now() { return NOW + 60e3; } }; // r2: trophies start at the deploy week (default 14 Dec 2026); this test lives on 2 Dec, so it moves the start back (api/test/points.test.js checks the default)
const api = http.createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", async () => {
    const u = new URL(req.url, "http://x"); let body = null; if (raw) { try { body = JSON.parse(raw); } catch (_) { body = undefined; } }
    const r = { method: req.method, route: u.pathname.replace(/^\/api\//, ""), origin: req.headers.origin, query: Object.fromEntries(u.searchParams), body, deviceId: req.headers["x-device-id"], ip: "127.0.0.1" };
    if (req.method !== "OPTIONS") log.push({ method: r.method, route: r.route, body, query: r.query });
    core._hits.clear();
    const out = await handle(store, env, r);
    if (noPts && r.route === "games/board" && out.body && Array.isArray(out.body.top)) { for (const x of out.body.top.concat(out.body.me ? [out.body.me] : [])) delete x.pts; if (out.body.champ) delete out.body.champ.pts; }
    res.writeHead(out.status, out.headers); res.end(out.body == null ? "" : JSON.stringify(out.body));
  });
});
const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
let gid = 0;
// w68 game times vary as on the live server (a board's time is the sum of its games: "57m" for 2 quick ones, "7u35" for 13)
const MINS = [18, 41, 27, 52, 23, 36, 14, 47, 31, 22, 58, 26, 39, 19, 44, 33, 16, 49, 28, 37, 21];
const W = (bots, o = {}) => { const k = ++gid; return { id: "s" + k.toString(36).padStart(7, "0"), mode: "classic", n: bots.length + 1, bots, pts: 10, vp: 10, won: true, ms: MINS[k % MINS.length] * 60e3 + ((k * 13) % 60) * 1e3, turns: 40 + ((k * 7) % 45), place: 1, ...o }; };
const L = (place, o = {}) => ({ ...W(["expert", "expert", "expert"], o), won: false, vp: 7, place, ...o });
const E3 = ["expert", "expert", "expert"], M3 = ["master", "master", "master"], G3 = ["grandmaster", "grandmaster", "grandmaster"];
async function put(dev, g, end) { core._hits.clear(); const e = { PEPPER: env.PEPPER, now: Math.min(end + 3600e3, NOW + 60e3) }; const r = await GS.postResult(store, e, { deviceId: dev, body: { game: { ...g, end } } }); if (r.status !== 200) console.log("seed refused", r.body, g); }
const TODAY = NOW - 2 * 3600e3, YDAY = NOW - D - 2 * 3600e3, AGO = (d) => NOW - d * D - 3600e3;
/** 10 players + you (Tijs): Rosa 56 is 16 above you (40); Anna passes Rosa today; Mo new today; trophies: Rosa (week of 23 Nov), Bram ×2 */
async function seedFull() {
  store = memStore(); log = []; let k = 300;
  const P = {
    Bram: [[W(G3), YDAY], [W(E3), AGO(3)], [L(2), TODAY], [W(G3), AGO(14)], [W(M3), AGO(21)]],
    Anna: [[W(M3, { acc: 88 }), TODAY], [W(E3, { acc: 84 }), AGO(4)], [L(2, { acc: 79 }), AGO(5)], ...Array.from({ length: 9 }, (_, i) => [L(3, { acc: 80 + i }), AGO(9 + i)])],
    Rosa: [[W(E3), YDAY], [W(E3), AGO(2)], [W(M3, { acc: 91 }), AGO(8)], ...Array.from({ length: 9 }, (_, i) => [L(2, { acc: 85 + i / 2 }), AGO(10 + i)])],
    Cor: [[W(E3), AGO(2)], [L(2), TODAY]],
    Dewi: [[W(["expert", "expert"]), YDAY], [L(4), AGO(3)]],
    Eva: [[L(2), YDAY], [L(3), AGO(2)], [L(2), AGO(4)], [L(4), TODAY]],
    Fenna: [[W(["simple", "beginner", "simple"]), AGO(5)]],
    "Joost-Willem": [[L(2), AGO(2)], [L(4), YDAY]],
    Mo: [[L(4), TODAY]],
    Sanne: [[W(G3), AGO(25)], [W(G3), AGO(26)], [W(G3), AGO(27)]],
  };
  for (const [nick, gs] of Object.entries(P)) { const dev = uuid(++k); core._hits.clear(); await GS.postJoin(store, env, { deviceId: dev, body: { nick } }); for (const [g, end] of gs) await put(dev, g, end); }
  // Rosa wins the week of 23 Nov; Bram already won two
  core._hits.clear();
}
async function seedTwo() { store = memStore(); log = []; const dev = uuid(400); core._hits.clear(); await GS.postJoin(store, env, { deviceId: dev, body: { nick: "Rosa" } }); await put(dev, W(E3), TODAY); }
const tmT = (ms, nl) => { const m = Math.round(ms / 60e3), h = Math.floor(m / 60); return h ? `${h}${nl ? "u" : "h"}${String(m % 60).padStart(2, "0")}` : `${m}m`; }; // the app's compact time
const TIJS = [[W(E3, { acc: 74 }), AGO(2)], [L(2), YDAY], [L(3), AGO(3)], [L(4, { vp: 5 }), TODAY]]; // 28 + 3 (a review at 74%) + 6 + 4 + 2 = 43 (w64 r3: your own row carries an accuracy, as on the live server)
const TIJS_MS = TIJS.reduce((a, [g]) => a + g.ms, 0); // w68 the table shows this sum (the row's time), not games × a constant

const BASE = `http://localhost:${port}/index.html`;
async function open(browser, { lang = "en", pal = "night", vw = 360, vh = 780, motion = "no-preference" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light", reducedMotion: motion });
  await ctx.clock.install({ time: new Date(DAY) });
  await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); localStorage.setItem("colonist.lbname.v1", "joined"); } } catch (_) {} }, [lang, pal === "night" ? "night" : "light"]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(`${BASE}?lbapi=http://localhost:${APORT}`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(300);
  return { ctx, page, errs, G: (f, a) => page.evaluate(f, a) };
}
/** this phone joined as Tijs (server + phone), the backfill done, with `games` on the server and Past games `metas` on the phone */
async function asTijs(G, games, metas = []) {
  const dev = await G(() => { const d = JSON.parse(localStorage.getItem("colonist.lb.v1") || "{}"); if (!d.dev) { d.dev = crypto.randomUUID(); d.queue = []; } d.nick = "Tijs"; d.asked = true; localStorage.setItem("colonist.lb.v1", JSON.stringify(d)); return d.dev; });
  core._hits.clear(); await GS.postJoin(store, env, { deviceId: dev, body: { nick: "Tijs" } }); core._hits.clear(); await GS.postBackfill(store, env, { deviceId: dev, body: { games: [] } });
  for (const [g, end] of games) await put(dev, g, end);
  await G(([dev, m]) => { localStorage.setItem("colonist.glb.v1", JSON.stringify({ joined: true, dev, nick: "Tijs", games: 4, sent: Object.fromEntries(m.map((x) => [x.id, 2])), bf: true, queue: [] })); const H = window.__colonistGame.hist; return H.open().then(() => { H.metas.push(...m); }); }, [dev, metas]);
  core._hits.clear(); return dev;
}
const shot = async (page, f) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); };
const waitBody = (page) => page.waitForFunction(() => { const b = document.querySelector("[data-glb-body]"); return b && !/Loading|Laden/.test(b.textContent); }, null, { timeout: 10000 }).catch(() => {});
const overflow = (G) => G(() => ({ page: document.documentElement.scrollWidth - innerWidth, wide: [...document.querySelectorAll(".glb *")].filter((e) => { if (e.closest(".glb-conf, .glb-dots")) return false; /* the chip row scrolls sideways */ const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 4).map((e) => e.className?.baseVal ?? e.className) }));
const sizes = (G) => G(() => {
  const small = [], tiny = [];
  for (const e of document.querySelectorAll(".glb *")) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(cs.fontSize) < 11.5 && cs.visibility !== "hidden" && !e.closest(".glb-vh")) small.push(e.className + ":" + cs.fontSize);
    if (e.matches("button, input, a[href]") && !e.disabled && (r.height < 40 || r.width < 40)) tiny.push(e.className + ":" + Math.round(r.width) + "x" + Math.round(r.height));
  }
  return { small: small.slice(0, 5), tiny: tiny.slice(0, 5) };
});
/** a one-finger drag over the board (CDP touch events, so the page sees real touchstart / touchmove / touchend) */
async function drag(page, x0, y0, x1, y1, { steps = 10, ms = 300, hold = false } = {}) {
  // the events carry their own timestamps (CDP `timestamp`, seconds): the speed the page measures is the one asked for, however busy the machine
  const c = await page.context().newCDPSession(page), t0 = Date.now() / 1000, dt = ms / 1000 / steps;
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }], timestamp: t0 });
  for (let i = 1; i <= steps; i++) { await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }], timestamp: t0 + i * dt }); await sleep(ms / steps); }
  if (hold) return c;
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: t0 + steps * dt + 0.005 }); await c.detach(); await sleep(350);
}
const pageNow = (G) => G(() => document.querySelector(".glb-dot.on")?.dataset.glbPage);
const metasOf = () => {
  // Past games of Tijs on this phone (the You page): 14 games, a 3-win streak at the end, a Grandmaster beaten, a rival (Master)
  const bots = [["expert", "expert", "master"], ["master", "master", "master"], ["simple", "beginner", "intermediate"], ["expert", "super", "expert"], ["grandmaster", "expert", "expert"]];
  return Array.from({ length: 14 }, (_, i) => { const b = bots[i % bots.length], won = [0, 3, 4, 7, 11, 12, 13].includes(i), win = won ? 0 : 1 + (i % 3);
    const seats = [{ name: "Tijs", vp: won ? 10 : 7, you: true }, ...b.map((p, j) => ({ name: "B" + j, vp: !won && j + 1 === win ? 10 : 5 + j, prof: p, custom: false }))];
    if (!won) seats[win].prof = i % 2 ? "master" : seats[win].prof;
    return { id: "yh" + String(i).padStart(6, "0"), v: 1, start: NOW - (14 - i) * D * 0.9 - 40 * 60e3, end: NOW - (14 - i) * D * 0.9, mode: "classic", board: "island", n: 4, pts: 10, hot: false, seats, me: 0, winner: won ? 0 : win, result: won ? "won" : "lost", turns: 50 + i, ms: (22 + (i * 7) % 30) * 60e3, star: false, rec: true, acc: i % 3 ? 70 + i * 1.7 : null }; });
};

async function run(browser, { lang, pal, vw, vh, tag }) {
  const nl = lang === "nl";
  await seedFull();
  const { page, G, errs, ctx } = await open(browser, { lang, pal, vw, vh });
  // trophies: Bram won 2 weeks, Rosa the week of 23 Nov (results sent then)
  const rosa = uuid(303), bram = uuid(301);
  await put(rosa, W(G3), Date.parse("2026-11-25T12:00:00+01:00")); await put(bram, W(G3), Date.parse("2026-11-11T12:00:00+01:00")); await put(bram, W(G3), Date.parse("2026-11-17T12:00:00+01:00"));
  await asTijs(G, TIJS, metasOf());
  await page.click(".sh-tabs [data-tab=board]"); await waitBody(page); await sleep(500);
  // the first look: 7 days, points
  const st = await G(() => ({ page: document.querySelector(".glb-dot.on")?.dataset.glbPage, label: document.querySelector(".glb-dot.on")?.textContent.trim(), q: null,
    pod: [...document.querySelectorAll(".glb-pod .glb-pd")].map((e) => ({ cls: e.className, n: e.querySelector(".glb-pd-n")?.textContent.trim(), v: e.querySelector(".glb-pd-v")?.textContent.trim(), h: Math.round(e.querySelector(".glb-pd-b").getBoundingClientRect().height), x: Math.round(e.getBoundingClientRect().left) })),
    crown: !!document.querySelector(".glb-pd1 .glb-crown"), rows: [...document.querySelectorAll(".glb-t .glb-li:not(.glb-mine)")].map((r) => ({ r: r.querySelector(".glb-rk2").textContent, n: r.querySelector(".glb-nm").textContent, v: r.querySelector(".glb-v").textContent, mv: r.querySelector(".glb-mv")?.textContent.trim() || "", cls: r.querySelector(".glb-mv")?.className, cup: r.querySelector(".glb-cup")?.getAttribute("aria-label") || "", me: r.classList.contains("me") })),
    champ: document.querySelector(".glb-champ")?.textContent.trim(), hint: document.querySelector(".glb-hint2")?.textContent.trim() }));
  const q = log.filter((x) => x.route === "games/board").map((x) => x.query);
  ok(st.page === "week" && st.label === (nl ? "7 dagen" : "7 days") && q.some((x) => x.scope === "7d" && x.sort === "points"), `${tag}: opens on 7 days, ranked by points`, { page: st.page, label: st.label });
  ok(st.pod.length === 3 && st.pod.map((p) => p.n.replace(/[×\d].*$/, "")).join() === "Anna,Bram,Rosa" && st.crown, `${tag}: a podium of three (Bram, Anna, Rosa), a crown on #1`, st.pod.map((p) => p.n));
  const pos = Object.fromEntries(st.pod.map((p) => [p.cls.match(/glb-pd(\d)/)[1], p]));
  ok(pos[2].x < pos[1].x && pos[1].x < pos[3].x && pos[1].h > pos[2].h && pos[2].h > pos[3].h, `${tag}: podium order 2 · 1 · 3, #1 the highest step`, st.pod.map((p) => [p.cls, p.x, p.h]));
  ok(/^86/.test(pos[1].v), `${tag}: #1 shows points (Bram 86)`, pos[1].v);
  const tijs = st.rows.find((r) => r.n === "Tijs"), mo = st.rows.find((r) => r.n === "Mo"), dewi = st.rows.find((r) => r.n === "Dewi");
  ok(tijs && tijs.me && /^43/.test(tijs.v), `${tag}: your row lit, 43 points`, tijs);
  const moL = await G(() => [...document.querySelectorAll(".glb-t .glb-li")].find((r) => r.querySelector(".glb-nm").textContent === "Mo")?.querySelector(".glb-mv.nw")?.getAttribute("aria-label"));
  ok(mo && mo.cls.includes("nw") && moL === (nl ? "nieuw sinds gisteren" : "new since yesterday") && (await G(() => [...document.querySelectorAll(".glb-t .glb-mv.nw")].map((e) => e.textContent).join())) === "\u2726", `${tag}: a player new since yesterday is marked (in the table: a labelled dot)`, { mo, moL });
  const mvs = await G(() => [...document.querySelectorAll(".glb-pd, .glb-li")].map((e) => (e.querySelector(".glb-nm") || e.querySelector(".glb-pd-n")).textContent.replace(/×\d/, "").trim() + ":" + (e.querySelector(".glb-mv")?.className.replace("glb-mv", "").trim() || "") + (e.querySelector(".glb-mv")?.textContent.trim() || "")));
  ok(mvs.some((r) => /:up\d/.test(r)) && mvs.some((r) => /^Rosa:dn\d/.test(r)), `${tag}: movement arrows up and down since yesterday (Rosa down)`, mvs);
  const podMv = await G(() => [...document.querySelectorAll(".glb-pd2 .glb-mv")].map((e) => e.className));
  ok(podMv.some((c) => c.includes("up")), `${tag}: Anna (#2, passed Rosa today) moved up`, podMv);
  ok(new RegExp(nl ? "Kampioen vorige week: Rosa" : "Champion last week: Rosa").test(st.champ || ""), `${tag}: last week's champion`, st.champ);
  const cups = await G(() => Object.fromEntries([...document.querySelectorAll(".glb-pd, .glb-li")].map((e) => [(e.querySelector(".glb-nm") || e.querySelector(".glb-pd-n")).textContent.replace(/×\d/, "").trim(), e.querySelector(".glb-cup")?.getAttribute("aria-label") || ""])));
  ok(/^2×/.test(cups.Bram) && /^1×/.test(cups.Rosa) && !cups.Anna, `${tag}: trophies: Bram 2×, Rosa 1×`, cups);
  ok((nl ? /^#4Nog 14 punten om Rosa in te halenNog 44 tot #1$/ : /^#414 points to pass Rosa44 to #1$/).test(st.hint || "") && (await G(() => !!document.querySelector(".glb-hint2 .glb-hint-s"))), `${tag}: the progress hint ("47 to #1" on a line of its own, no dangling dot)`, st.hint);
  // w64 the ranked table: every player (the podium too), in rank order; the bold column is points; your row lit
  const tb = await G(() => { const t = document.querySelector(".glb-t"); if (!t) return null; const rs = [...t.querySelectorAll(".glb-li")];
    return { head: [...t.querySelectorAll(".glb-th > *")].map((e) => e.textContent.trim()), on: t.querySelector(".glb-th .glb-tc.on")?.textContent.trim(), n: rs.length, count: +(document.querySelector(".glb-foot span")?.textContent.match(/\d+/)?.[0] || 0),
      names: rs.map((r) => r.querySelector(".glb-nm").textContent), ranks: rs.map((r) => r.querySelector(".glb-rk2").textContent), main: rs.map((r) => r.querySelector(".glb-v").textContent), bold: getComputedStyle(rs[0].querySelector(".glb-v")).fontWeight,
      cells: rs.map((r) => [...r.querySelectorAll(".glb-tc")].filter((c) => getComputedStyle(c).display !== "none").length), 
      me: rs.filter((r) => r.classList.contains("me")).map((r) => ({ n: r.querySelector(".glb-nm").textContent, cur: r.getAttribute("aria-current"), bg: getComputedStyle(r).backgroundColor, other: getComputedStyle(rs.find((x) => !x.classList.contains("me"))).backgroundColor })),
      rec: rs.map((r) => [...r.querySelectorAll(".glb-tc-play > *")].map((e) => e.textContent).join(" | ")), recL: rs.map((r) => r.querySelector(".glb-tc-play")?.getAttribute("aria-label")), tijsPl: rs.filter((r) => r.classList.contains("me")).map((r) => r.querySelector(".glb-tc-play").textContent)[0], hs: rs.map((r) => Math.round(r.getBoundingClientRect().height)), bars: rs.map((r) => Math.round(parseFloat(r.querySelector(".glb-rbar i").style.width))),
      scope: document.querySelector(".glb-scope")?.textContent, titles: rs.every((r) => r.querySelector(".glb-nm").title === r.querySelector(".glb-nm").textContent),
      acctIc: rs.filter((r) => r.querySelector(".glb-acct")).every((r) => !!r.querySelector(".glb-acct svg")), nwTxt: rs.map((r) => r.querySelector(".glb-mv.nw")?.textContent).filter(Boolean), acct: rs.filter((r) => r.querySelector(".glb-acct")).map((r) => r.querySelector(".glb-nm").textContent + ":" + r.querySelector(".glb-acct").textContent), mvGap: Math.min(...rs.filter((r) => r.querySelector(".glb-mv")).map((r) => { const m = [...r.querySelector(".glb-mv").childNodes].length ? r.querySelector(".glb-mv").getBoundingClientRect() : null, av = r.querySelector(".glb-av"); if (!m || !av) return 99; const sh = av.classList.contains("me") ? 4 : 2; return Math.round(av.getBoundingClientRect().left - sh - m.right); })), mvInline: rs.filter((r) => r.querySelector(".glb-mv.up, .glb-mv.dn")).every((r) => { const a = r.querySelector(".glb-rk2").getBoundingClientRect(), m = r.querySelector(".glb-mv.up, .glb-mv.dn").getBoundingClientRect(); return m.left >= a.right - 1 && Math.abs((m.top + m.bottom) / 2 - (a.top + a.bottom) / 2) < 6; }),
      mvRows: rs.filter((r) => r.querySelector(".glb-mv.up, .glb-mv.dn, .glb-mv.nw")).length,
      txt: document.querySelector(".glb").innerText, role: t.getAttribute("role"), rw: Math.round(t.getBoundingClientRect().right), vw: innerWidth }; });
  ok(tb && tb.role === "table" && tb.names.slice(0, 3).join() === "Bram,Anna,Rosa" && tb.n === tb.count && tb.n >= 10 && tb.ranks[0] === "1", `${tag}: the table lists every player, the podium three first`, tb && { names: tb.names, n: tb.n, count: tb.count });
  ok(tb && tb.on === (nl ? "Ptn" : "Pts") && tb.main.every((v) => /^\d+$/.test(v)) && +tb.bold >= 800 && tb.main.map(Number).every((v, i, a) => !i || a[i - 1] >= v), `${tag}: the table: points in bold, highest first`, tb && { on: tb.on, main: tb.main, bold: tb.bold });
  ok(tb && tb.head.join("|") === (nl ? "#|Speler|Ptn|Gespeeld" : "#|Player|Pts|Played") && tb.cells.every((c) => c === 2) && tb.rec.every((r) => (nl ? /^\d+( · (\d+u\d\d|\d+m))? \| \d+ gew\.$/ : /^\d+( · (\d+h\d\d|\d+m))? \| \d+ won$/).test(r)) && tb.tijsPl === `4 · ${tmT(TIJS_MS, nl)}${nl ? "1 gew." : "1 won"}` && new Set(tb.rec.map((r) => r.split(" | ")[0].replace(/^\d+ · /, ""))).size >= 5 && tb.recL.every((l) => (nl ? /^\d+ spel(len)?, .* gespeeld, \d+ gewonnen \(\d+%\)$/ : /^\d+ games?, .* played, \d+ won \(\d+%\)$/).test(l)), `${tag}: w68 the columns: points, and what you played ("4 · 2u25": games and the row's own summed time, varied as live) over the wins ("1 gew."; the win % only in the label on the points pages), labelled; was: the record "2/3" over its win % (nothing dropped at 360)`, tb && { head: tb.head, cells: tb.cells, rec: tb.rec.slice(0, 3), me: tb.tijsPl, l: tb.recL[0] });
  ok(tb && tb.hs.every((h) => h === tb.hs[0]) && tb.hs[0] >= 56 && tb.hs[0] <= 66 && tb.bars[0] === 100 && tb.bars.every((w, i, a) => !i || w <= a[i - 1]) && tb.bars[3] > 30 && tb.bars[3] < 60, `${tag}: rows of one height; a bar per row scaled to the leader`, tb && { hs: [...new Set(tb.hs)], bars: tb.bars });
  ok(tb && tb.scope === (nl ? "Telt potjes die naar de ranglijst gingen" : "Counts games sent to the leaderboard") && tb.titles, `${tag}: the scope line under the table; every name carries its full name (title) for an ellipsis`, tb && tb.scope);
  ok(tb && tb.me.length === 1 && tb.me[0].n === "Tijs" && tb.me[0].cur === "true" && tb.me[0].bg !== tb.me[0].other, `${tag}: your row is lit (and aria-current)`, tb?.me);
  ok(tb && tb.acct.join() === "Anna:84%,Tijs:74%" && tb.acctIc && tb.mvRows >= 3 && tb.mvInline && tb.mvGap >= 6, `${tag}: accuracy as a tag by the name only when there is one (Anna; your own row: Tijs 74%), with the target icon; movement beside the place, at least 6 px clear of the avatar ring`, tb && { acct: tb.acct, mvGap: tb.mvGap, mv: tb.mvRows, inline: tb.mvInline });
  ok(tb && !/[\u2013\u2014-] ?(pts|pt|punten|points)\b/.test(tb.txt) && tb.rw <= tb.vw, `${tag}: no "– pts" anywhere; the table fits the width`, tb && { rw: tb.rw, vw: tb.vw });
  const pg = await G(() => ({ chips: [...document.querySelectorAll(".glb-dot")].map((b) => b.querySelector(".glb-dot-l")?.textContent.trim() || ""), dots: document.querySelectorAll(".glb-pdots i").length, on: [...document.querySelectorAll(".glb-pdots i")].findIndex((i) => i.classList.contains("on")), menu: (() => { const r = document.querySelector(".glb-menu-b").getBoundingClientRect(); return r.width >= 40 && r.right <= innerWidth && r.left > innerWidth / 2; })(), per: document.querySelector(".glb-per")?.textContent }));
  ok(pg.chips.join() === (nl ? "7 dagen,Altijd,Precisie,Potjes" : "7 days,All time,Accuracy,Played") && pg.dots === 4 && pg.on === 0 && pg.menu, `${tag}: every page chip has a short name; dots under them; ⋯ pinned at the end`, pg);
  ok(pg.per === (nl ? "Punten · laatste 7 dagen" : "Points · last 7 days"), `${tag}: the card says what and over which period`, pg.per);
  ok(!mvs.some((r) => /:eq/.test(r)) && mvs.some((r) => /^Cor:$/.test(r)), `${tag}: only what moved is marked (no dash for an unchanged place: Cor)`, mvs);
  const fd = await G(() => { const d = document.querySelector(".glb-dots"), r = d.getBoundingClientRect(); return { mask: getComputedStyle(d).maskImage || getComputedStyle(d).webkitMaskImage, fit: d.classList.contains("fit"), whole: [...d.querySelectorAll(".glb-dot")].every((c) => { const b = c.getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1; }) }; });
  ok(fd.fit && fd.whole && fd.mask === "none", `${tag}: every page chip whole (no clipped label, no fade) at this width`, fd);
  const bar1 = await G(() => { const i = document.querySelector(".glb-hint2 .glb-bar i"); return i && i.style.width + "|" + getComputedStyle(i).animationName; });
  await G(() => import("./src/games-board.js").then((m) => m.gamesBoard().paintBody())); await sleep(60);
  const bar2 = await G(() => { const i = document.querySelector(".glb-hint2 .glb-bar i"); return i && i.style.width + "|" + getComputedStyle(i).animationName; });
  ok(bar1 && bar1 === bar2 && /\|none$/.test(bar1), `${tag}: the progress bar: the same fill on every paint, no grow animation`, [bar1, bar2]);
  let s = await sizes(G), o = await overflow(G); ok(!s.small.length && !s.tiny.length && o.page <= 0 && !o.wide.length, `${tag}: 7 days: text >= 11.5 px, taps >= 40 px, no overflow`, { s, o });
  if (nl) { const t = await G(() => document.querySelector(".glb").innerText); ok(!/\b(points|games|won|you passed|Champion|days|All time|new)\b/.test(t), `${tag}: no English of ours`, t.match(/\b(points|games|won|Champion|days|new)\b/)); }
  await shot(page, `${tag}-1-podium-7days.png`);
  await G(() => document.querySelector(".glb-scroll").scrollTo(0, 99999)); await sleep(150);
  await shot(page, `${tag}-2-list-you.png`);
  await G(() => document.querySelector(".glb-scroll").scrollTo(0, 0)); await sleep(100);

  // the moment: a game goes in (+24: a win against Hard + Master), you pass Rosa
  const meta = { id: "mom00001", v: 1, start: NOW - 30 * 60e3, end: NOW + 20e3, mode: "classic", board: "island", n: 3, pts: 10, hot: false, seats: [{ name: "Tijs", vp: 10, you: true }, { name: "B1", vp: 6, prof: "expert" }, { name: "B2", vp: 8, prof: "master" }], me: 0, winner: 0, result: "won", turns: 60, ms: 30 * 60e3, star: false, rec: false, acc: null };
  await G((m) => document.dispatchEvent(new CustomEvent("colonist:gameSaved", { detail: m })), meta);
  await page.waitForSelector(".glb-moment", { timeout: 8000 }).catch(() => {}); await sleep(250);
  const res = log.filter((x) => x.route === "games/result").pop();
  ok(res && res.body.game.place === 1, `${tag}: the summary carries your place`, res?.body.game);
  const mo1 = await G(() => ({ t: document.querySelector(".glb-moment")?.innerText.replace(/\s+/g, " ").trim(), anim: getComputedStyle(document.querySelector(".glb-moment") || document.body).animationName, conf: document.querySelectorAll(".glb-moment .glb-conf i").length }));
  ok((nl ? /^\+\d+ punten · je bent Rosa voorbij!$/ : /^\+\d+ points · you passed Rosa!$/).test(mo1.t) && mo1.anim !== "none" && mo1.conf > 8, `${tag}: the moment: "+24 points · you passed Rosa!", animated, confetti`, mo1);
  await sleep(900);
  const mo2 = await G(() => ({ n: document.querySelector(".glb-mo-n")?.textContent, me: document.querySelector(".glb-li.me .glb-rk2, .glb-pd.me .glb-pd-b")?.textContent }));
  ok(mo2.n === "+24", `${tag}: it counts up to +24`, mo2);
  const hit = await G(() => [...document.querySelectorAll(".glb-hit")].map((e) => (e.querySelector(".glb-nm") || e.querySelector(".glb-pd-n"))?.textContent.replace(/×\d/, "").trim() + ":" + getComputedStyle(e.matches(".glb-pd") ? e.querySelector(".glb-av") : e).animationName));
  const mm = await G(() => { const t = [".glb-mo-n", ".glb-mo-t"].map((q) => document.querySelector(q).getBoundingClientRect()), over = [...document.querySelectorAll(".glb-conf i")].filter((i) => { const r = i.getBoundingClientRect(); return t.some((x) => r.right > x.left && r.left < x.right); }).length;
    const up = document.querySelector(".glb-up"); return { over, up: up ? (up.classList.contains("me") ? "me" : "?") + ":" + getComputedStyle(up.matches(".glb-pd") ? up.querySelector(".glb-av") : up).animationName : null, tag: document.querySelector(".glb-hit .glb-passed")?.textContent }; });
  ok(hit.length === 1 && /^Rosa:/.test(hit[0]) && mm.tag === (nl ? "ingehaald" : "passed"), `${tag}: the one you passed (Rosa): a "passed" tag and tint, not gold`, { hit, mm });
  ok(mm.over === 0 && /^me:glb-up/.test(mm.up || ""), `${tag}: the moment: confetti only at the edges (never over the text); your own place pulses with a glow ring`, mm);
  await shot(page, `${tag}-3-moment.png`);
  // once: the next board load does not show it again
  await G(() => window.__colonistGame && document.dispatchEvent(new Event("visibilitychange"))); await sleep(500);
  await page.click(".sh-tabs [data-tab=play]"); await sleep(200);
  const lk = await G(() => document.querySelector("[data-glb-linksub]")?.textContent || "");
  ok((nl ? /^7 dagen: #\d+ · 67 punten$/ : /^7 days: #\d+ · 67 points$/).test(lk), `${tag}: the Play card: your 7 days in points`, lk);
  await page.click(".sh-tabs [data-tab=board]"); await waitBody(page); await sleep(400);
  ok(!(await G(() => !!document.querySelector(".glb-moment"))), `${tag}: the moment shows once`);

  // swipe: follows the finger (mid-drag offset), axis lock, past 25% → next page; vertical leaves the page alone; rubber band at the start
  const W0 = vw, y = Math.round(vh * 0.55);
  const c = await drag(page, W0 - 60, y, W0 - 160, y, { hold: true });
  const mid = await G(() => getComputedStyle(document.querySelector(".glb-page")).transform);
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await c.detach(); await sleep(400);
  ok(/matrix\(1, 0, 0, 1, -\d+/.test(mid), `${tag}: the page follows the finger`, mid);
  ok((await pageNow(G)) === "all", `${tag}: a swipe past 25% goes to All time`, await pageNow(G));
  await waitBody(page); await sleep(200);
  const all = await G(() => [...document.querySelectorAll(".glb-pd .glb-pd-n")].map((e) => e.textContent.replace(/\d.*$/, "").trim()));
  ok(all.includes("Sanne"), `${tag}: All time has its own podium (Sanne)`, all);
  const at = await G(() => ({ champ: !!document.querySelector(".glb-champ"), per: document.querySelector(".glb-per")?.textContent, mv: [...document.querySelectorAll(".glb-pd:not(.free), .glb-li")].map((e) => e.querySelector(".glb-mv")?.className.replace("glb-mv", "").trim() || "") }));
  ok(!at.champ && at.per === (nl ? "Punten · altijd" : "Points · all time") && at.mv.every((c) => /^(up|dn|nw|)$/.test(c)), `${tag}: All time: no "champion last week" (that is the 7 days page's), marks only where something moved (as on 7 days)`, at);
  await shot(page, `${tag}-4-alltime.png`);
  await drag(page, W0 / 2, y, W0 / 2 + 6, y - 220, { ms: 250 }); ok((await pageNow(G)) === "all", `${tag}: a vertical drag scrolls, no page change`);
  await drag(page, W0 / 2 + 40, y, W0 / 2 - 20, y, { steps: 6, ms: 600 }); ok((await pageNow(G)) === "all", `${tag}: a short slow drag springs back`);
  await drag(page, W0 / 2 + 42, y, W0 / 2 - 42, y, { steps: 2, ms: 20 }); ok((await pageNow(G)) === "acc", `${tag}: a flick goes on (Accuracy)`, { p: await pageNow(G), sw: await G(() => import("./src/games-board.js").then((m) => m.gamesBoard()._sw)) });
  await waitBody(page); await sleep(200); await shot(page, `${tag}-5-accuracy.png`);
  const acc = await G(() => [...document.querySelectorAll(".glb-pd .glb-pd-v")].map((e) => e.textContent.trim()));
  ok(acc.every((t) => /%$/.test(t) || !t.trim()), `${tag}: Accuracy ranks by accuracy`, acc);
  const af = await G(() => ({ ranked: !!document.querySelector(".glb-l:not(.glb-mine) .glb-li.me, .glb-pd.me"), t: document.querySelector(".glb-inv-acc b")?.textContent, of: document.querySelector(".glb-inv-acc small")?.textContent, bar: !!document.querySelector(".glb-inv-acc .glb-bar i"), play: !!document.querySelector(".glb-inv-acc .btn.primary[data-glb=play]"), mine: !!document.querySelector(".glb-mine"), foot: [...document.querySelectorAll(".glb-foot")].map((e) => e.textContent.trim()) }));
  ok(af.ranked || ((nl ? /^Nog \d+ beoordeelde potjes tot je meedoet$|^Nog 1 beoordeeld potje tot je meedoet$/ : /^(\d+ more reviewed games|1 more reviewed game) until you join$/).test(af.t || "") && (nl ? /^\d+ van 10 beoordeeld$/ : /^\d+ of 10 reviewed$/).test(af.of || "") && af.bar && af.play && !af.mine && !af.foot.some((t) => /spelers|players/.test(t))), `${tag}: Accuracy without you: an invitation (N to go, a 0/10 bar, Play), no placeholder row, no player count`, af);
  await page.click(".glb-dot[data-glb-page=played]"); await waitBody(page); await sleep(250);
  ok((await pageNow(G)) === "played", `${tag}: a dot goes to its page`);
  ok(log.filter((x) => x.route === "games/board").pop().query.scope === "all" && (await G(() => document.querySelector(".glb-per")?.textContent)) === (nl ? "Meest gespeeld · altijd" : "Most played · all time"), `${tag}: Most played: all time, and it says so`);
  const pl = await G(() => ({ pod: [...document.querySelectorAll(".glb-pd:not(.free) .glb-pd-v")].map((e) => e.textContent.trim()), rows: [...document.querySelectorAll(".glb-li")].map((e) => [e.querySelector(".glb-rk2").textContent, e.querySelector(".glb-v").textContent.trim()]), steps: [...document.querySelectorAll(".glb-pd:not(.free) .glb-pd-b")].map((e) => e.textContent), podT: [...document.querySelectorAll(".glb-pd:not(.free) .glb-pd-t")].map((e) => e.textContent), time: [...document.querySelectorAll(".glb-li .glb-tc-time")].map((e) => [...e.children].map((c) => c.textContent).join(" | ")), th: [...document.querySelectorAll(".glb-th > *")].map((e) => e.textContent.trim()), nmCut: [...document.querySelectorAll(".glb-li .glb-nm")].filter((e) => e.textContent.length <= 6 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent), accTags: document.querySelectorAll(".glb-li .glb-acct").length }));
  const U = nl ? "(spel|spellen)" : "(game|games)";
  const plh = await G(() => document.querySelector(".glb-th .glb-tc.on")?.textContent.trim());
  ok(pl.pod.every((t) => new RegExp("^\\d+ " + U + "$").test(t)) && pl.rows.every(([, v]) => /^\d+$/.test(v)) && plh === (nl ? "Spellen" : "Games") && pl.time.every((t) => (nl ? /^(\d+u\d\d|\d+m) \| \d+ gew\. · \d+%$/ : /^(\d+h\d\d|\d+m) \| \d+ won · \d+%$/).test(t)) && pl.podT.length === 3 && pl.podT.every((t) => (nl ? /^(\d+u\d\d|\d+m)$/ : /^(\d+h\d\d|\d+m)$/).test(t)) && !pl.nmCut.length && pl.accTags === 0 && pl.th.join("|") === (nl ? "#|Speler|Spellen|Tijd" : "#|Player|Games|Time"), `${tag}: Most played: the unit on the podium and the time played under it; the table's bold column is games, then the time played (wins under it); no points column, no accuracy tag: short names whole at 360`, { pl, plh });
  const rks = pl.rows.map(([r]) => r), nums = rks.map((r) => r.replace("=", "")), shared = nums.filter((n, i) => nums.indexOf(n) !== i);
  ok(shared.length > 0 && rks.every((r, i) => (shared.includes(nums[i]) ? r === "=" + nums[i] : !r.startsWith("="))), `${tag}: ties: a shared place is marked "=N" on every row that has it, a single place never`, rks);
  ok(await G(() => { const r = document.querySelector(".glb-menu-b").getBoundingClientRect(), c = document.querySelector(".glb-dot.on").getBoundingClientRect(); return r.right <= innerWidth && r.width >= 40 && c.right <= r.left + 1 && c.left >= 0; }), `${tag}: Most played: the ⋯ still there, the current chip in view`);
  await shot(page, `${tag}-6-most-played.png`);
  // w64 Played is the last page (no You page): a rubber band there
  const rb = await drag(page, W0 - 60, y, 40, y, { hold: true });
  const rub = await G(() => { const m = getComputedStyle(document.querySelector(".glb-page")).transform.match(/matrix\(1, 0, 0, 1, (-?[\d.]+)/); return m ? +m[1] : 0; });
  await rb.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await rb.detach(); await sleep(350);
  ok(rub < 0 && rub > -(W0 - 100) * 0.5 && (await pageNow(G)) === "played", `${tag}: rubber band at the last page, Played (moves less than the finger, stays)`, rub);
  ok(!(await G(() => !!document.querySelector(".glb-tiles, .glb-tile, [data-glb-page=you]"))), `${tag}: no You page on the leaderboard`);

  // the ⋯ menu: the mode, your entry
  await page.click(".glb [data-glb=menu]"); await sleep(150);
  const mn = await G(() => ({ modes: [...document.querySelectorAll(".glb-mopt")].map((b) => b.textContent), me: document.querySelector(".glb-menu .glb-rowbtn")?.innerText.replace(/\s+/g, " ") }));
  ok(mn.modes.length >= 4 && (nl ? /Op de ranglijst als Tijs/ : /On the leaderboard as Tijs/).test(mn.me || "") && !/Herstelcode|Recovery code/.test(mn.me || ""), `${tag}: ⋯ holds the mode and your entry (its subline: your games, no code)`, mn);
  s = await sizes(G); ok(!s.small.length && !s.tiny.length, `${tag}: menu: sizes`, s);
  await shot(page, `${tag}-8-menu.png`);
  await page.click(".glb-mopt[data-glb-mode=rush]"); await waitBody(page); await sleep(300);
  ok(await G(() => document.querySelector(".glb-menu-b").classList.contains("on") && !!document.querySelector(".glb-mchip") && !document.querySelector(".glb-menu")), `${tag}: a mode: the ⋯ button lit, a chip to clear it`);
  ok(log.filter((x) => x.route === "games/board").pop().query.mode === "rush", `${tag}: the board asked for Rush`);
  await page.click(".glb-mchip"); await waitBody(page); await sleep(200);
  await page.click(".glb [data-glb=menu]"); await page.click(".glb-menu .glb-rowbtn"); await sleep(200);
  ok(await G(() => !!document.querySelector(".glb .glb-code, .glb .glb-warn") && /Herstelcode|recovery code/i.test(document.querySelector(".glb-scroll").innerText)), `${tag}: your entry → the recovery code`);
  await page.click(".glb [data-glb=board]"); await waitBody(page); await sleep(150);
  // the (i): points explained in plain words
  await page.click(".glb [data-glb-i=self]"); await sleep(100);
  const inf = await G(() => ({ h: document.querySelector("#glbM-self > :first-child.glb-more-h")?.textContent, li: [...document.querySelectorAll("#glbM-self li")].map((e) => e.textContent), t: document.querySelector("#glbM-self").textContent }));
  ok(inf.h === (nl ? "Zo verdien je punten" : "How you earn points") && inf.li.length === 6 && inf.li.some((t) => (nl ? /^Winst: 10, plus de sterkte van elke bot/ : /^A win: 10, plus the strength of each bot/).test(t)) && /Zelf gemeld\. |Self-reported\. /.test(inf.t), `${tag}: the (i) leads with how you earn points (a list); then self-reported, no double colon`, inf);
  await shot(page, `${tag}-9-info.png`);
  // w64 a server from before points (no `pts`): games on the podium and in bold, no Pts column, never "– pts"; the Play card says games
  noPts = true;
  await G(() => import("./src/games-board.js").then((m) => { const b = m.gamesBoard(); b.cache = {}; b.setPage("week"); })); await waitBody(page); await sleep(300);
  const np = await G(() => import("./src/games-board.js").then((m) => ({ pod: [...document.querySelectorAll(".glb-pd:not(.free) .glb-pd-v")].map((e) => e.textContent.trim()), head: [...document.querySelectorAll(".glb-th > *")].map((e) => e.textContent.trim()), on: document.querySelector(".glb-th .glb-tc.on")?.textContent.trim(), per: document.querySelector(".glb-per")?.textContent, hint: !!document.querySelector(".glb-hint2"), txt: document.querySelector(".glb").innerText, link: m.gamesBoard().linkSub() })));
  ok(np.pod.length === 3 && np.pod.every((t) => new RegExp("^\\d+ " + U + "$").test(t)) && np.on === (nl ? "Spellen" : "Games") && !np.head.includes(nl ? "Ptn" : "Pts") && !np.hint && !/[\u2013\u2014-] ?(pts|pt|points|punten)\b/.test(np.txt) && np.per === (nl ? "Spellen · laatste 7 dagen" : "Games · last 7 days"), `${tag}: no points from the server: games on the podium and in bold, no Pts column, no "– pts"`, { pod: np.pod, head: np.head, on: np.on, per: np.per, hint: np.hint });
  ok((nl ? /^7 dagen: #\d+ · \d+ spel(len)?$/ : /^7 days: #\d+ · \d+ games?$/).test(np.link), `${tag}: no points: the Play card says games, not "0 points"`, np.link);
  noPts = false;
  ok(errs.length === 0, `${tag}: no page errors`, errs); await ctx.close();

  // nearly empty: two players (a free third step); reduced motion: no animation
  await seedTwo();
  const two = await open(browser, { lang, pal, vw, vh, motion: "reduce" });
  await asTijs(two.G, [[L(2), TODAY]]);
  await two.page.click(".sh-tabs [data-tab=board]"); await waitBody(two.page); await sleep(400);
  const e2 = await two.G(() => ({ pd: [...document.querySelectorAll(".glb-pd")].map((e) => e.className), free: document.querySelector(".glb-pd.free .glb-pd-n")?.textContent, crown: getComputedStyle(document.querySelector(".glb-pd1 .glb-crown")).animationName }));
  ok(e2.pd.length === 3 && e2.pd.filter((c) => c.includes("free")).length === 1 && e2.free === (nl ? "Nog vrij" : "Free spot") && e2.crown === "none", `${tag}: two players: the podium with a free step; reduced motion: no animation`, e2);
  const inv = await two.G(() => ({ t: document.querySelector(".glb-inv b")?.textContent, b: document.querySelector(".glb-inv [data-glb=play]")?.textContent, primary: !!document.querySelector(".glb-inv .btn.primary[data-glb=play]"), me: !!document.querySelector(".glb-pd.me"), hint: document.querySelector(".glb-hint2")?.textContent.trim(), lead: !!document.querySelector(".glb-bar.lead s"), av: [document.querySelector(".glb-pd1 .glb-av").getBoundingClientRect().width, document.querySelector(".glb-pd2 .glb-av").getBoundingClientRect().width] }));
  ok(inv.primary && inv.b === (nl ? "Spelen" : "Play") && (inv.me ? (nl ? /^Plek 3 is nog vrij/ : /^Spot 3 is still free/) : (nl ? /^Speel een potje om plek 3 te pakken$/ : /^Play a game to take spot 3$/)).test(inv.t || ""), `${tag}: two players: an invitation to take spot 3, with Play`, inv);
  ok(inv.av[0] > inv.av[1] + 12, `${tag}: #1's avatar is the biggest`, inv.av);
  s = await sizes(two.G); o = await overflow(two.G); ok(!s.small.length && !s.tiny.length && o.page <= 0 && !o.wide.length, `${tag}: two players: sizes, no overflow`, { s, o });
  await shot(two.page, `${tag}-10-two-players.png`);
  ok(two.errs.length === 0, `${tag}: no page errors (two players)`, two.errs); await two.ctx.close();
}

(async () => {
  await new Promise((r) => api.listen(APORT, r));
  const browser = await chromium.launch();
  if (process.env.ONLY !== "en") await run(browser, { lang: "nl", pal: "light", vw: 360, vh: 780, tag: "nl-light-360" });
  if (process.env.ONLY !== "nl") await run(browser, { lang: "en", pal: "night", vw: 412, vh: 923, tag: "en-dark-412" });
  await browser.close(); api.close();
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
