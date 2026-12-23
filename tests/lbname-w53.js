// w53 THE ONE-TIME NAME PROMPT: node tests/lbname-w53.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// A mock of the leaderboard API runs in this process on PORT+1 (the real handlers of api/src/lib on an in-memory table), as in games-board-w48.js.
// Checks: a first run shows the sheet once, on Home after the splash; Skip is remembered (a reload does not ask again) and the entry points stay
// (Play card, Settings); Join works against the mock (the name on the server, the recovery code right after, compact, with Copy; the backfill
// w54 no box: the Past games go along with the join, once); an existing user (puzzle nickname, history, no prompt flag) is asked once, prefilled;
// an already-joined phone is never asked (locally, or known to the server); never during a running game or the review (it waits and shows on
// Play afterwards); no sideways overflow at 360 and 412, text >= 11.5 px, taps >= 40 px, Dutch with no English; no page errors.
// SHOTS: the sheet, its (i) and the code, at 360x780 NL light and 412x923 EN dark.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path"), http = require("http");
const core = require("../api/src/lib/core.js"), GS = require("../api/src/lib/games.js"), { handle } = require("../api/src/lib/http.js"), { memStore } = require("../api/src/lib/memstore.js");
const port = +process.argv[2] || 8971, SHOTS = process.env.SHOTS || process.argv[3], APORT = port + 1;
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
    core._hits.clear(); GS._fails.clear();
    const out = await handle(store, env, r); res.writeHead(out.status, out.headers); res.end(out.body == null ? "" : JSON.stringify(out.body));
  });
});
const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
async function seed() { store = memStore(); log = []; for (const [i, nick] of ["Anna", "Bram"].entries()) await GS.postJoin(store, env, { deviceId: uuid(100 + i), body: { nick } }); core._hits.clear(); }

const BASE = `http://localhost:${port}/index.html?lbapi=http://localhost:${APORT}`;
const CONF = { nl: { lang: "nl", pal: "light", vw: 360, vh: 780 }, en: { lang: "en", pal: "night", vw: 412, vh: 923 } };
/** pre: localStorage set before the app runs (only on the first load of the context); fresh: a phone that never ran the app (no intro flags). */
async function open(browser, { c = CONF.nl, pre = {}, fresh = false, ctx = null } = {}) {
  ctx = ctx || await browser.newContext({ viewport: { width: c.vw, height: c.vh }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: c.lang === "nl" ? "nl-NL" : "en-US", colorScheme: c.pal === "night" ? "dark" : "light" });
  if (!ctx.__init) {
    ctx.__init = true; await ctx.clock.install({ time: new Date(DAY) });
    await ctx.addInitScript(([l, p, fresh, pre]) => { try { if (!localStorage.getItem("__t")) { localStorage.clear(); localStorage.setItem("__t", "1"); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off");
      if (!fresh) { localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); localStorage.setItem("colonist.autoDarkToast", "1"); }
      for (const [k, v] of Object.entries(pre)) localStorage.setItem(k, v); } } catch (_) {} }, [c.lang, c.pal === "night" ? "night" : "light", fresh, pre]);
  }
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 });
  return { ctx, page, errs, G: (f, a) => page.evaluate(f, a) };
}
const shot = async (page, f) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); };
const askOpen = (G) => G(() => document.querySelectorAll(".glb-ask").length);
const waitAsk = (page, ms = 6000) => page.waitForSelector(".glb-ask", { timeout: ms }).then(() => true, () => false);
const flag = (G) => G(() => localStorage.getItem("colonist.lbname.v1"));
const overflow = (G) => G(() => ({ page: document.documentElement.scrollWidth - innerWidth, wide: [...document.querySelectorAll(".glb-ask *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 4).map((e) => e.className?.baseVal ?? e.className) }));
const sizes = (G) => G(() => {
  const small = [], tiny = [];
  for (const e of document.querySelectorAll(".glb-ask *")) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(cs.fontSize) < 11.5 && !e.closest(".glb-vh")) small.push(e.className + ":" + cs.fontSize);
    if (e.matches("button, input, label.glb-check") && !e.disabled && !e.matches("label.glb-check input") && (r.height < 40 || r.width < 40)) tiny.push(e.className + ":" + Math.round(r.width) + "x" + Math.round(r.height));
  }
  return { small: small.slice(0, 5), tiny: tiny.slice(0, 5) };
});
const EN = /\b(Choose|name|Name|leaderboard|Leaderboard|Skip|Join|public|Public|self-reported|boards|Also|earlier|games|Done|Copy|recovery|code|phone|private|More info|You're)\b/;
const english = (G) => G((src) => { const re = new RegExp(src); const t = [document.querySelector(".glb-ask").innerText, ...[...document.querySelectorAll(".glb-ask [aria-label], .glb-ask [placeholder]")].map((e) => e.getAttribute("aria-label") || e.getAttribute("placeholder"))]; return t.join("\n").split("\n").filter((l) => re.test(l.replace(/Tessa|Femke/g, ""))); }, EN.source);
const fakeMetas = (n) => Array.from({ length: n }, (_, i) => ({ id: "old" + String(i).padStart(5, "0"), v: 1, start: NOW - (i + 2) * 864e5 - 40 * 60e3, end: NOW - (i + 2) * 864e5, mode: "classic", board: "island", n: 4, pts: 10, hot: false, seats: [{ name: "You", vp: i % 2 ? 7 : 10, you: true }, { name: "B1", vp: 5, prof: "expert" }, { name: "B2", vp: i % 2 ? 10 : 6, prof: "master" }, { name: "B3", vp: 4, prof: "simple" }], me: 0, winner: i % 2 ? 2 : 0, result: i % 2 ? "lost" : "won", turns: 70, ms: 38 * 60e3, acc: 80 }));

(async () => {
  await new Promise((r) => api.listen(APORT, r));
  const browser = await chromium.launch();

  // ── 1. a first run (NL 360 light): the sheet once, on Home after the splash; Skip is remembered; the entry points stay ──
  { await seed(); const { page, G, errs, ctx } = await open(browser, { fresh: true });
    const shown = await waitAsk(page);
    const st = await G(() => ({ n: document.querySelectorAll(".glb-ask").length, home: !!document.querySelector(".sh-home") && window.__colonistGame.home.tab === "play", splash: !!document.getElementById("splash"), t: document.querySelector(".glb-ask")?.innerText || "", focus: document.activeElement?.tagName }));
    ok(shown && st.n === 1 && st.home && !st.splash, "first run: one name sheet, on Home (Play) after the splash", st);
    ok(/Kies een naam voor de ranglijst/.test(st.t) && /Overslaan/.test(st.t) && /Doe mee/.test(st.t), "nl: title, Overslaan and Doe mee", st.t.replace(/\n/g, " | "));
    ok(/openbaar/.test(st.t) && /zelf gemeld/.test(st.t) && st.t.split("\n").filter((l) => /openbaar|zelf gemeld/.test(l)).length === 1, "one short line: the name is public, the boards are self-reported");
    ok(st.focus !== "INPUT", "no keyboard pops up by itself (the field is not focused)", st.focus);
    ok((await english(G)).length === 0, "nl: no English in the sheet", await english(G));
    let s = await sizes(G), o = await overflow(G);
    ok(!s.small.length && !s.tiny.length, "360: text >= 11.5 px, taps >= 40 px", s); ok(o.page <= 0 && !o.wide.length, "360: no sideways overflow", o);
    ok(await G(() => document.body.dataset.shTab === "" && document.querySelector(".sh-tabs").hidden), "the tab bar steps back while the sheet is up");
    await shot(page, "nl-light-360-ask.png");
    // w53 round 2: the line says Skip is fine (and where to find it later); the (i) stays inside the card's padding; a short error
    ok(/Overslaan kan, later via Ranglijst/.test(st.t), "the line: Skip is fine, later via Ranglijst (the tab)", st.t);
    const gut = await G(() => { const c = document.querySelector(".glb-ask-card").getBoundingClientRect(), i = document.querySelector(".glb-ask [data-glb-i=ask] circle").getBoundingClientRect(), pr = parseFloat(getComputedStyle(document.querySelector(".glb-ask-card")).paddingRight), f = document.querySelector(".glb-ask #glbNick").getBoundingClientRect(); return { edge: Math.round(c.right - pr), circle: Math.round(i.right * 10) / 10, field: Math.round(f.right), page: document.documentElement.scrollWidth - innerWidth }; });
    ok(gut.circle <= gut.edge + 0.5 && gut.circle >= gut.edge - 4 && Math.abs(gut.field - gut.edge) <= 1 && gut.page <= 0, "the (i) circle lines up with the content edge (inside the gutter, as the field)", gut);
    await page.fill(".glb-ask #glbNick", ""); await page.click(".glb-ask .glb-go"); await sleep(200);
    const e0 = await G(() => ({ t: document.querySelector(".glb-ask #glbErr").textContent, bad: document.querySelector(".glb-ask #glbNick").classList.contains("bad") }));
    ok(/^2–16 tekens/.test(e0.t) && e0.t.length <= 48 && e0.bad, "a short error, the field marked", e0);
    await page.fill(".glb-ask #glbNick", ""); await sleep(50);
    await page.click(".glb-ask [data-glb-i=ask]"); await sleep(100);
    const more = await G(() => document.querySelector("#glbM-ask")?.hidden === false ? document.querySelector("#glbM-ask").textContent : "");
    ok(/datum, spelvorm/.test(more) && /Geen zetten/.test(more), "(i): what is sent, only when asked", more);
    ok((await english(G)).length === 0, "nl: no English with the (i) open either");
    await shot(page, "nl-light-360-ask-info.png");
    await page.click(".glb-ask [data-glb-ask=skip]"); await sleep(200);
    ok((await askOpen(G)) === 0 && (await flag(G)) === "skip", "Skip closes it and is remembered", await flag(G));
    ok(!log.some((x) => x.route === "games/join"), "Skip sends nothing");
    ok(await G(() => JSON.parse(localStorage.getItem("colonist.lb.v1") || "{}").asked === true), "Skip: the Daily puzzle does not ask by itself either");
    ok(await G(() => !!document.querySelector("[data-glb-open]")), "the Play card to the leaderboard is still there");
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"));
    ok(!(await waitAsk(page, 4000)), "after a reload: not asked again");
    await G(() => window.__colonistGame.settingsUI.open("boards")); await sleep(300);
    ok(await G(() => /Niet op de ranglijst/.test(document.querySelector(".glb-set")?.innerText || "")), "Settings still offers the games leaderboard");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 2. join (EN 412 dark), against the mock: the code right after, compact, with Copy; w54 no backfill box: Past games come along ──
  { await seed(); const { page, G, errs, ctx } = await open(browser, { c: CONF.en, pre: { "colonist.lbname.v1": "skip" } });
    // a phone with 5 finished games, then Home shows again with the flag gone (as after the update)
    await G((m) => { const H = window.__colonistGame.hist; return H.open().then(() => { H.metas.push(...m); localStorage.removeItem("colonist.lbname.v1"); window.__colonistGame.home.show(); }); }, fakeMetas(5));
    ok(await waitAsk(page), "en: the sheet shows on Home");
    const j = await G(() => ({ box: !!document.querySelector(".glb-ask #glbBf, .glb-ask .glb-check"), t: document.querySelector(".glb-ask").innerText, more: document.querySelector(".glb-ask .glb-more")?.textContent || "" }));
    ok(!j.box && /from Past games are included/.test(j.more), "no backfill box; the (i) says Past games are included", j);
    ok(/Choose a name for the leaderboard/.test(j.t) && /Public name · self-reported boards/.test(j.t) && /Skip/.test(j.t), "en: title, the one line, Skip", j.t.replace(/\n/g, " | "));
    let s = await sizes(G), o = await overflow(G);
    ok(!s.small.length && !s.tiny.length, "412: text >= 11.5 px, taps >= 40 px", s); ok(o.page <= 0 && !o.wide.length, "412: no sideways overflow", o);
    await page.fill(".glb-ask #glbNick", "anna"); await page.click(".glb-ask .glb-go"); await page.waitForSelector(".glb-ask [data-glb=use]", { timeout: 4000 }).catch(() => {});
    ok(await G(() => /taken/.test(document.querySelector(".glb-ask #glbErr").textContent) && document.querySelector(".glb-ask [data-glb=use]")?.dataset.v === "anna2"), "a taken name: refused with a suggestion");
    await page.fill(".glb-ask #glbNick", "Tessa");
    await shot(page, "en-dark-412-ask.png");
    await page.click(".glb-ask [data-glb-i=ask]"); await sleep(100);
    ok(await G(() => /date, mode, players, bot levels/.test(document.querySelector("#glbM-ask:not([hidden])")?.textContent || "")), "en (i): what is sent");
    await shot(page, "en-dark-412-ask-info.png"); await page.click(".glb-ask [data-glb-i=ask]");
    await page.click(".glb-ask .glb-go"); await page.waitForSelector(".glb-ask .glb-code", { timeout: 8000 }).catch(() => {});
    const code = await G(() => document.querySelector(".glb-ask .glb-code")?.textContent.trim());
    ok(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(code || ""), "joined: the recovery code is shown right away", code);
    const t = await G(() => document.querySelector(".glb-ask").innerText);
    ok(/You're on it as Tessa/.test(t) && /Copy/.test(t) && /Done/.test(t) && t.split("\n").filter(Boolean).length <= 6, "compact: who you are, the code, Copy and Done", t.replace(/\n/g, " | "));
    ok(/Also in Settings later\. Keep it private\./.test(t), "the code: also in Settings later", t);
    const w0 = await G(() => document.querySelector(".glb-ask [data-glb-ask=copy]").getBoundingClientRect().width), d0 = await G(() => document.querySelector(".glb-ask [data-glb-ask=done]").getBoundingClientRect().left);
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {}); await page.click(".glb-ask [data-glb-ask=copy]"); await sleep(150);
    const w1 = await G(() => ({ w: document.querySelector(".glb-ask [data-glb-ask=copy]").getBoundingClientRect().width, t: document.querySelector(".glb-ask [data-glb-ask=copy]").textContent }));
    const d1 = await G(() => document.querySelector(".glb-ask [data-glb-ask=done]").getBoundingClientRect().left);
    ok(Math.abs(w1.w - w0) < 0.5 && Math.abs(d1 - d0) < 0.5 && /Copied/.test(w1.t), "Copy keeps its width (Copy / Copied); Done does not move", { w0, ...w1, d0, d1 });
    const top = (await GS.getGamesBoard(store, env, { query: { scope: "all" } })).body;
    ok(log.filter((x) => x.route === "games/join").length === 2 && (await store.get("Players", "n", "tessa")) && (await flag(G)) === "joined", "the server has Tessa; the prompt is answered", { flag: await flag(G) });
    const bf0 = log.filter((x) => x.route === "games/backfill");
    ok(bf0.length === 1 && bf0[0].body.games.length === 5 && top.top.some((x) => x.nick === "Tessa" && x.games === 5), "joined: the 5 Past games are backfilled once (no box), on the board", { n: bf0.length, top: top.top.map((x) => x.nick + ":" + x.games) });
    ok(await G(() => JSON.parse(localStorage.getItem("colonist.lb.v1")).nick === "Tessa"), "one name on both boards (the Daily puzzle nickname is Tessa)");
    s = await sizes(G); o = await overflow(G); ok(!s.small.length && !s.tiny.length && o.page <= 0 && !o.wide.length, "code: sizes and no overflow", { s, o });
    await shot(page, "en-dark-412-ask-code.png");
    await page.click(".glb-ask [data-glb-ask=done]"); await sleep(200);
    ok((await askOpen(G)) === 0, "Done closes it");
    const lk = await G(() => document.querySelector("[data-glb-linksub]")?.textContent || "");
    ok(/^7 days: #1 · \d+ points?$/.test(lk), "the Play card right after joining: 7 days with the backfilled game (5 Past games, 1 of them in the last 7 days), in points (w62)", lk); // w54 the backfill comes along
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"));
    ok(!(await waitAsk(page, 4000)), "joined: never asked again");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 2b. NL 360: join (the Past games come along), the code screen in Dutch ──
  { await seed(); const { page, G, errs, ctx } = await open(browser, { pre: { "colonist.lbname.v1": "skip" } });
    await G((m) => { const H = window.__colonistGame.hist; return H.open().then(() => { H.metas.push(...m); localStorage.removeItem("colonist.lbname.v1"); window.__colonistGame.home.show(); }); }, fakeMetas(3));
    await waitAsk(page); await page.fill(".glb-ask #glbNick", "Femke"); await page.click(".glb-ask .glb-go");
    await page.waitForSelector(".glb-ask .glb-code", { timeout: 8000 }).catch(() => {});
    const bf = log.filter((x) => x.route === "games/backfill");
    ok(bf.length === 1 && bf[0].body.games.length === 3, "the 3 earlier games are backfilled once", bf.length);
    ok((await english(G)).length === 0 && /Je staat erop als Femke/.test(await G(() => document.querySelector(".glb-ask").innerText)), "nl: the code screen is Dutch", await english(G));
    const s = await sizes(G), o = await overflow(G); ok(!s.small.length && !s.tiny.length && o.page <= 0 && !o.wide.length, "360 code: sizes and no overflow", { s, o });
    await shot(page, "nl-light-360-ask-code.png");
    // w53 round 4: on the real 360 viewport: the (i) circle sits on the 16 px gutter line; "Kopieer" -> "Gekopieerd" keeps the button's width
    const vi = await G(() => { const c = document.querySelector(".glb-ask [data-glb-i] circle").getBoundingClientRect(); return { vw: innerWidth, right: Math.round(c.right * 10) / 10, gap: Math.round((innerWidth - c.right) * 10) / 10 }; });
    ok(vi.gap >= 15.5 && vi.gap <= 17.5, "360: the (i) circle ends on the 16 px gutter", vi);
    await page.click(".glb-ask [data-glb-i]"); await sleep(120); // R4 open: no shaded disc past the gutter (the button has a -12px margin)
    const vo = await G(() => { const b = document.querySelector(".glb-ask [data-glb-i]"), c = b.querySelector("circle").getBoundingClientRect(), cs = getComputedStyle(b); return { open: b.getAttribute("aria-expanded"), bg: cs.backgroundColor, gap: Math.round((innerWidth - c.right) * 10) / 10 }; });
    ok(vo.open === "true" && vo.bg === "rgba(0, 0, 0, 0)" && vo.gap >= 15.5, "360: the (i) open: the icon turns teal, no shaded disc reaching the screen edge", vo);
    await shot(page, "nl-light-360-ask-info-open.png");
    await page.click(".glb-ask [data-glb-i]"); await sleep(80);
    const cb = () => G(() => { const b = document.querySelector(".glb-ask [data-glb-ask=copy]"), k = document.querySelector(".glb-ask [data-glb-ask=done]"); return { t: b.textContent, w: Math.round(b.getBoundingClientRect().width * 10) / 10, done: Math.round(k.getBoundingClientRect().left * 10) / 10 }; });
    const c0 = await cb(); await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {}); await page.click(".glb-ask [data-glb-ask=copy]"); await sleep(150); const c1 = await cb();
    ok(c1.t === "Gekopieerd" && c0.w === c1.w && c0.done === c1.done, "nl: Kopieer -> Gekopieerd: same width, Klaar does not move", { c0, c1 });
    await shot(page, "nl-light-360-ask-copied.png");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 3. an existing user after the update: asked once, the puzzle nickname prefilled ──
  { await seed(); await core.postNick(store, env, { body: { deviceId: uuid(7), nick: "Bramble" } });
    const { page, G, errs, ctx } = await open(browser, { c: CONF.en, pre: { "colonist.lb.v1": JSON.stringify({ queue: [], dev: uuid(7), nick: "Bramble", asked: true }) } });
    ok(await waitAsk(page), "existing user: asked once after the update");
    ok((await G(() => document.querySelector(".glb-ask #glbNick").value)) === "Bramble", "prefilled with the Daily puzzle nickname");
    ok((await askOpen(G)) === 1, "one sheet, not two");
    await page.keyboard.press("Escape"); await sleep(200);
    ok((await askOpen(G)) === 0 && (await flag(G)) === "skip", "Escape counts as Skip (remembered)");
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"));
    ok(!(await waitAsk(page, 4000)), "existing user: not asked a second time");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 4. an already-joined phone: never asked (joined here; or only the server knows) ──
  { await seed(); await GS.postJoin(store, env, { deviceId: uuid(8), body: { nick: "Joined" } });
    const glb = JSON.stringify({ queue: [], sent: {}, joined: true, dev: uuid(8), nick: "Joined", code: "AAAA-BBBB-CCCC-DDDD" });
    let { page, G, errs, ctx } = await open(browser, { pre: { "colonist.lb.v1": JSON.stringify({ queue: [], dev: uuid(8), nick: "Joined" }), "colonist.glb.v1": glb } });
    ok(!(await waitAsk(page, 4000)), "joined on this phone: no prompt"); ok(errs.length === 0, "no page errors", errs); await ctx.close();
    ({ page, G, errs, ctx } = await open(browser, { pre: { "colonist.lb.v1": JSON.stringify({ queue: [], dev: uuid(8) }) } }));
    ok(!(await waitAsk(page, 4000)), "known to the server only: no prompt");
    ok((await flag(G)) === "joined", "…and the answer is kept (no server call next time)", await flag(G));
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 5. never in a running game or the review, nor over another sheet or a waiting update: it waits and shows on Play afterwards ──
  // (each case starts answered, makes the situation, then forgets the answer and lets Home ask, as on the first launch after the update)
  const ready = (page) => page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 });
  const unask = (G) => G(() => { localStorage.removeItem("colonist.lbname.v1"); });
  { await seed(); const { page, G, errs, ctx } = await open(browser, { pre: { "colonist.lbname.v1": "skip" } });
    await page.click("[data-home=start]"); await sleep(1500);
    ok(await G(() => !window.__colonistGame.home.open), "a game is running");
    await unask(G); await page.reload(); await ready(page); // a reload of a running game goes straight back into it
    ok(await G(() => !window.__colonistGame.home.open && !window.__colonistGame.onboardingHold), "reloaded: back in the running game");
    await sleep(3500);
    ok((await askOpen(G)) === 0, "no sheet during a running game");
    await G(() => window.__colonistGame.goHome());
    ok(await waitAsk(page), "back on Home: the sheet shows");
    await page.click(".glb-ask [data-glb-ask=skip]"); await sleep(100);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  { await seed(); const { page, G, errs, ctx } = await open(browser, { c: CONF.en, pre: { "colonist.lbname.v1": "skip" } });
    await page.click('.sh-tabs [data-tab="review"]'); await sleep(400);
    await unask(G); await G(() => window.__colonistGame.home.show()); await sleep(3500);
    ok((await askOpen(G)) === 0, "no sheet over the Review tab", await G(() => window.__colonistGame.home.chrome.current()));
    await page.click('.sh-tabs [data-tab="play"]');
    ok(await waitAsk(page), "back on Play: the sheet shows");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  { await seed(); const { page, G, errs, ctx } = await open(browser, { pre: { "colonist.lbname.v1": "skip" } });
    await G(() => window.__colonistGame.settingsUI.open()); await sleep(300);
    await unask(G); await G(() => window.__colonistGame.home.show()); await sleep(3000);
    ok((await askOpen(G)) === 0, "not on top of Settings (another sheet)");
    await G(() => window.__colonistGame.settingsUI.close());
    ok(await waitAsk(page), "Settings closed: the sheet shows");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  { await seed(); const { page, G, errs, ctx } = await open(browser, { pre: { "colonist.lbname.v1": "skip" } });
    await page.click("[data-home=adjust]"); await sleep(300);
    await unask(G); await G(() => window.__colonistGame.home.show()); await sleep(3000);
    ok((await askOpen(G)) === 0 && (await G(() => !!document.querySelector(".newgame-modal"))), "not on top of the New game sheet");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  { await seed(); const { page, G, errs, ctx } = await open(browser, { pre: { "colonist.lbname.v1": "skip" } });
    await G(() => { window.__colonistUpdate = { version: "9.9.9" }; }); await unask(G); await G(() => window.__colonistGame.home.show()); await sleep(3000);
    ok((await askOpen(G)) === 0, "not while an update is waiting (the Update row is on Home)");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  await browser.close(); api.close();
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
