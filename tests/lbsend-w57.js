// w57 GAMES LEADERBOARD: every finished game reaches the server. node tests/lbsend-w57.js PORT [ROOT]
// (server: node tests/serve.mjs ROOT PORT; with ROOT given this test serves ROOT on PORT itself, e.g. a checkout of an older commit)
// A mock of the API runs in this process on PORT+1 (the real handlers of api/src/lib on an in-memory table); the page uses it via ?lbapi=.
// Checks:
//  (a) a reload straight back into a running game (sessionStorage colonist.live, no Home in between): its game over is still sent (POST games/result).
//      Before w57 the games board (and its "colonist:gameSaved" listener) was only made by Home, so this game was never sent.
//  (b) catch-up at the start: a finished game in Past games that never reached the server is sent; one older than 3 days is not, nor one
//      already sent; also on the "online" event.
//  (c) a refusal (400 too_fast) is kept and Settings says it in a line ("1 game not counted: played too fast", NL too); a 403 says
//      "Signed out on this phone". No page errors.
const { chromium } = require("playwright"); const http = require("http"), path = require("path"), fs = require("fs");
const core = require("../api/src/lib/core.js"), GS = require("../api/src/lib/games.js"), { handle } = require("../api/src/lib/http.js"), { memStore } = require("../api/src/lib/memstore.js");
const port = +process.argv[2] || 8957, ROOT = process.argv[3], APORT = port + 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };

let store = memStore(), log = [];
const env = { PEPPER: "mock-pepper", ALLOWED_ORIGIN: "http://localhost:*", get now() { return Date.now(); } };
const api = http.createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", async () => {
    const u = new URL(req.url, "http://x"); let body = null; if (raw) { try { body = JSON.parse(raw); } catch (_) { body = undefined; } }
    const r = { method: req.method, route: u.pathname.replace(/^\/api\//, ""), origin: req.headers.origin, query: Object.fromEntries(u.searchParams), body, deviceId: req.headers["x-device-id"], ip: "127.0.0.1" };
    core._hits.clear();
    const out = await handle(store, env, r); res.writeHead(out.status, out.headers); res.end(out.body == null ? "" : JSON.stringify(out.body));
    if (req.method !== "OPTIONS") log.push({ method: r.method, route: r.route, body, status: out.status, out: out.body });
  });
});
let statics = null;
if (ROOT) { // a static server of ROOT (same as tests/serve.mjs)
  const root = path.resolve(ROOT), T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm", ".txt": "text/plain" };
  statics = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end("not found"); } res.writeHead(200, { "Content-Type": T[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(b); }); });
}

const DEV = "00000000-0000-4000-8000-000000005701";
const BASE = `http://localhost:${port}/index.html?lbapi=http://localhost:${APORT}`;
/** A phone that joined the games board (and did its backfill) as "Wessel". */
async function joined() {
  store = memStore(); log = []; core._hits.clear();
  const j = await GS.postJoin(store, env, { deviceId: DEV, body: { nick: "Wessel" } });
  await GS.postBackfill(store, env, { deviceId: DEV, body: { games: [] } });
  core._hits.clear(); log = [];
  return { joined: true, dev: DEV, nick: "Wessel", games: 0, bf: true, code: j.body.code, queue: [], sent: {} };
}
async function open(browser, { lang = "en", glb, keep = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", ...(keep ? { storageState: keep } : {}) });
  await ctx.addInitScript(([l, g, dev]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; if (!g) return; localStorage.clear(); for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_lang: l, "colonist.palette": "light", "colonist.paletteAuto": "off", colonist_intro_seen: "1", "colonist.intro": "done", "colonist.welcomed": "1", colonist_review_auto: "off", "colonist.explain": "off", "colonist.lbname.v1": "joined" })) localStorage.setItem(k, v);
    localStorage.setItem("colonist.lb.v1", JSON.stringify({ dev, queue: [], nick: "Wessel", asked: true })); localStorage.setItem("colonist.glb.v1", JSON.stringify(g)); } } catch (_) {} }, [lang, glb || null, DEV]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE);
  await ready(page);
  return { ctx, page, errs, G: (f, a) => page.evaluate(f, a) };
}
const ready = (page) => page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }).then(() => sleep(300));
const results = () => log.filter((x) => x.route === "games/result");
/** A Past-games entry of a finished game against 3 bots (what src/history.js keeps). */
const meta = (id, o = {}) => { const end = o.end ?? Date.now() - 3600e3; return { id, v: 1, start: end - 30 * 60e3, end, mode: "classic", board: "island", n: 4, pts: 10, hot: false, seats: [{ name: "You", vp: 10, you: true }, { name: "B1", vp: 6, prof: "expert" }, { name: "B2", vp: 5, prof: "master" }, { name: "B3", vp: 4, prof: "simple", custom: false }], me: 0, winner: 0, result: "won", turns: 60, ms: 30 * 60e3, star: false, rec: false, acc: null, ...o }; };
/** Past games written straight into the store (as if their game-over event was never heard). */
const putMetas = (G, ms) => G(async (ms) => { const H = window.__colonistGame.hist; await H.open(); for (const m of ms) await H.put(m, { state: null, rv: null }); return H.metas.length; }, ms);

async function partA(browser) {
  const g = await joined();
  const { page, G, errs, ctx } = await open(browser, { glb: g });
  // a game against 3 bots, past the set-up: then it is saved as a running game, and this tab is "live"
  await G(() => { const g = window.__colonistGame; g.startNewGame({ ...g.settings, mode: "classic", board: "island", players: 4 }); });
  await page.waitForFunction(() => { const g = window.__colonistGame; return g.players?.length && !g.onboardingHold; }, null, { timeout: 20000 });
  await sleep(500);
  const st = await G(() => { const g = window.__colonistGame; g.setupPhase = false; g.setupQueue = null; g.phase = "pre_roll"; g.turn = 40; g.stats.ms = 32 * 60e3; g.saveToStorage(); return { live: sessionStorage.getItem("colonist.live"), human: g.players.findIndex((p) => p.isHuman), id: g.stats.id }; });
  ok(st.live === "1" && st.human >= 0, "(a) a running game against bots, this tab marked live", st);
  // the reload (a service-worker update, Android restoring the tab): straight back into the game, no Home
  await page.reload(); await ready(page); await sleep(400);
  const back = await G(() => { const g = window.__colonistGame; return { home: !!g.home?.open, hold: !!g.onboardingHold, id: g.stats?.id, n: g.players.length }; });
  ok(!back.home && !back.hold && back.id === st.id, "(a) the reload goes straight back into the running game (Home never shown)", back);
  // the game ends: you reach 10 points on your turn
  await G(() => { const g = window.__colonistGame, me = g.players.find((p) => p.isHuman); g.stopAutoplay?.(); g.setupPhase = false; g.turn = Math.max(g.turn, 40); g.stats.ms = Math.max(g.stats.ms || 0, 32 * 60e3); g.currentPlayerIndex = me.id; g.phase = "main"; me.victoryPoints = g.winPoints; g.checkForWinner(me); });
  await page.waitForFunction(() => !!window.__colonistGame.winner, null, { timeout: 5000 }).catch(() => {});
  for (let i = 0; i < 30 && !results().length; i++) await sleep(200);
  const rs = results();
  ok(rs.length === 1 && rs[0].status === 200 && rs[0].body.game.id === String(st.id) && rs[0].body.game.won === true, "(a) its game over is sent: POST games/result", rs.map((x) => ({ s: x.status, g: x.body?.game })));
  ok(errs.length === 0, "(a) no page errors", errs); await ctx.close();
}

async function partB(browser) {
  const g = await joined(); g.sent = { done0001: 1 };
  const { page, G, errs, ctx } = await open(browser, { glb: g });
  await sleep(3500); // the start's own catch-up is over (nothing to send yet)
  const now = await G(() => Date.now());
  await putMetas(G, [meta("miss0001", { end: now - 5 * 3600e3 }), meta("old00001", { end: now - 3 * 864e5 - 3600e3 }), meta("done0001", { end: now - 2 * 3600e3 }), meta("short001", { end: now - 3600e3, ms: 90e3, turns: 20 })]);
  log = [];
  // the next start (Home this time): the missed game is caught up a moment later
  await page.reload(); await ready(page);
  for (let i = 0; i < 40 && !results().length; i++) await sleep(200); await sleep(800);
  let ids = results().map((x) => x.body.game.id);
  ok(ids.includes("miss0001"), "(b) catch-up at the start: a finished game that never reached the server is sent", ids);
  ok(!ids.includes("old00001"), "(b) a game older than 3 days is not", ids);
  ok(!ids.includes("done0001"), "(b) a game already sent is not", ids);
  ok(!ids.includes("short001"), "(b) a game under 2 minutes is not", ids);
  ok(ids.length === 1 && results()[0].status === 200, "(b) one request, accepted", results().map((x) => [x.body.game.id, x.status]));
  const sent = await G(() => JSON.parse(localStorage.getItem("colonist.glb.v1")).sent);
  ok(sent.miss0001 === 1 && !sent.old00001, "(b) marked sent on this phone", sent);
  // once more (a board open): nothing new is sent
  log = []; await G(() => window.__colonistGame.home?.chrome?.go("board")); await sleep(1500);
  ok(!results().length, "(b) opening the board sends nothing again", results().map((x) => x.body.game.id));
  // the "online" event: a game written while offline goes then
  await putMetas(G, [meta("miss0002", { end: Date.now() - 600e3 })]); log = [];
  await G(() => dispatchEvent(new Event("online"))); for (let i = 0; i < 20 && !results().length; i++) await sleep(200);
  ids = results().map((x) => x.body.game.id);
  ok(ids.length === 1 && ids[0] === "miss0002", "(b) back online: the missed game is sent", ids);
  ok(errs.length === 0, "(b) no page errors", errs); await ctx.close();
}

async function partC(browser, lang) {
  const nl = lang === "nl", g = await joined();
  let { page, G, errs, ctx } = await open(browser, { glb: g, lang });
  // a game the server refuses: 2.5 minutes over 120 turns (too_fast)
  await G((m) => document.dispatchEvent(new CustomEvent("colonist:gameSaved", { detail: m })), meta("fast0001", { end: Date.now() - 60e3, ms: 150e3, turns: 120 }));
  for (let i = 0; i < 20 && !results().length; i++) await sleep(200); await sleep(300);
  const r = results()[0];
  ok(r?.status === 400 && r.out?.error === "too_fast", `(c ${lang}) the server refuses it: 400 too_fast`, r && { s: r.status, b: r.out });
  const d = await G(() => JSON.parse(localStorage.getItem("colonist.glb.v1")));
  ok(d.refused?.length === 1 && d.refused[0].id === "fast0001" && d.refused[0].why === "too_fast" && d.refused[0].at > 0 && d.sent.fast0001 === 2 && !d.queue.length, `(c ${lang}) kept: { id, why, at }, not queued again`, d.refused);
  await G(() => window.__colonistGame.settingsUI.open("boards")); await sleep(400);
  const s = await G(() => { const e = document.querySelector(".glb-set"); const n = e?.querySelector("[data-glb-refused]"); return { row: e?.querySelector(".sh-set-row .sh-set-t b")?.textContent, note: n?.textContent || "", inRow: !!n?.closest(".sh-set-row"), fs: n ? parseFloat(getComputedStyle(n).fontSize) : 0 }; });
  ok(s.note === (nl ? "1 spel telt niet mee: te snel gespeeld" : "1 game not counted: played too fast") && s.inRow && s.fs >= 11.5, `(c ${lang}) Settings: under "${nl ? "Op de ranglijst als" : "On the leaderboard as"} Wessel" a line says why`, s);
  ok(!/[—]/.test(s.note), `(c ${lang}) no em-dash`);
  await G(() => window.__colonistGame.settingsUI.close()); await sleep(200);
  // signed out from another phone (the server no longer knows this device): a 403, and Settings says so
  store = memStore(); log = [];
  await G((m) => document.dispatchEvent(new CustomEvent("colonist:gameSaved", { detail: m })), meta("late0001", { end: Date.now() - 30e3 }));
  for (let i = 0; i < 20 && !results().length; i++) await sleep(200); await sleep(300);
  ok(results()[0]?.status === 403, `(c ${lang}) the server says 403 (signed out)`, results().map((x) => x.status));
  await G(() => window.__colonistGame.settingsUI.open("boards")); await sleep(400);
  const o = await G(() => ({ flag: JSON.parse(localStorage.getItem("colonist.glb.v1")).signedOut, t: document.querySelector(".glb-set [data-glb-signedout]")?.textContent || "" }));
  ok(o.flag === true && o.t === (nl ? "Afgemeld op deze telefoon" : "Signed out on this phone"), `(c ${lang}) Settings: "${nl ? "Afgemeld op deze telefoon" : "Signed out on this phone"}"`, o);
  ok(errs.length === 0, `(c ${lang}) no page errors`, errs); await ctx.close();
}

(async () => {
  await new Promise((r) => api.listen(APORT, r));
  if (statics) await new Promise((r) => statics.listen(port, r));
  const browser = await chromium.launch();
  const only = process.env.ONLY || "abc";
  if (only.includes("a")) await partA(browser);
  if (only.includes("b")) await partB(browser);
  if (only.includes("c")) { await partC(browser, "en"); await partC(browser, "nl"); }
  await browser.close(); api.close(); statics?.close();
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
