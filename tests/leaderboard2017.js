// v2.0.17 Daily puzzle leaderboard (client): node tests/leaderboard2017.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT)
// A mock of the leaderboard API runs in this process on PORT+1 (the real handlers of api/src/lib on an in-memory table); the page is pointed at it with
// ?lbapi= (honoured on localhost only). Checks: the feature is fully hidden without an address; the nickname sheet (rude, taken + suggestion, skip);
// only the FIRST answer of the day's puzzle is sent (never a practice puzzle, never a second try); Today / This week / This month; your own row lit;
// offline: "not reachable", the puzzle unharmed, the answer queued and sent on Try again; Settings: change nickname, remove me; Dutch has no English
// left; no sideways overflow at 360x780 and 412x923; no page errors. w53: the one-time games-board name prompt is answered first (tests/lbname-w53.js). SHOTS: the card at 412x923 EN night and 360x780 NL light.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path"), http = require("http");
const core = require("../api/src/lib/core.js"), { handle } = require("../api/src/lib/http.js"), { memStore } = require("../api/src/lib/memstore.js");
const port = +process.argv[2] || 8917, SHOTS = process.env.SHOTS || process.argv[3], APORT = port + 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const DAY = "2026-12-02T10:00:00+01:00", NOW = Date.parse(DAY);

// ── the mock API ──
let store = memStore(), down = false; const log = [];
const env = { PEPPER: "mock-pepper", ALLOWED_ORIGIN: "http://localhost:*", get now() { return NOW; } };
const api = http.createServer((req, res) => {
  if (down) { req.socket.destroy(); return; }
  let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", async () => {
    const u = new URL(req.url, "http://x"); let body = null; if (raw) { try { body = JSON.parse(raw); } catch (_) { body = undefined; } }
    const r = { method: req.method, route: u.pathname.replace(/^\/api\//, ""), origin: req.headers.origin, query: Object.fromEntries(u.searchParams), body, deviceId: req.headers["x-device-id"], ip: "127.0.0.1" };
    if (req.method !== "OPTIONS") log.push({ method: r.method, route: r.route, body });
    core._hits.clear();
    const out = await handle(store, env, r); res.writeHead(out.status, out.headers); res.end(out.body == null ? "" : JSON.stringify(out.body));
  });
});
const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
const TODAY = core.dayIdOf(NOW), N = core.GRADES.n;
async function seed() {
  store = memStore(); log.length = 0;
  const pl = [["Anna", [0, 0]], ["Bram", [0, 9]], ["Cor", [9, 0]], ["Dewi", [1, 1]], ["Eva", [null, 2]]];
  for (const [k, [nick, ch]] of pl.map((x, i) => [i + 1, x])) {
    for (const [j, c] of ch.entries()) { if (c == null) continue; const d = TODAY - 1 + j, g = core.GRADES.list[core.dayIndex(d)].g; await core.postAnswer(store, { ...env, now: NOW - (1 - j) * 864e5 }, { body: { deviceId: uuid(k), day: d, puzzleIndex: core.dayIndex(d), choice: Math.min(c, g.length - 1), nick } }); }
  }
  core._hits.clear();
}
const answers = () => log.filter((x) => x.route === "answer");

// ── the page ──
const BASE = `http://localhost:${port}/index.html`;
async function open(browser, { vw = 412, vh = 923, lang = "en", pal = "night", lb = true, keep = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light", ...(keep ? { storageState: keep } : {}) });
  await ctx.clock.install({ time: new Date(DAY) });
  await ctx.addInitScript(([l, p, k]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; if (!k) localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); if (!k) localStorage.setItem("colonist.lbname.v1", "skip"); } } catch (_) {} }, [lang, pal === "night" ? "night" : "light", !!keep]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(lb ? `${BASE}?lbapi=http://localhost:${APORT}` : BASE);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(400);
  return { ctx, page, errs, G: (f, a) => page.evaluate(f, a) };
}
const toTab = async (page) => { await page.click('[data-tab="daily"]'); await sleep(300); };
const openToday = async (page) => { await page.click("[data-pz=open]"); await page.waitForSelector(".pz-task, .pz-verdict", { timeout: 15000 }); await sleep(150); };
const pick = async (page, ci) => { await page.click(`[data-pz-o="${ci}"]`); await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await sleep(150); };
const done = async (page) => { await page.click("[data-pz-a=done]"); await sleep(300); };
const board = (G) => G(() => { const c = document.querySelector("[data-lb-card]"); return c ? { scope: c.querySelector("[data-lb-scope].on")?.dataset.lbScope, rows: [...c.querySelectorAll(".plb-row")].map((r) => ({ t: r.querySelector(".plb-nick").textContent.trim(), p: r.querySelector(".plb-pts").textContent.trim(), me: r.classList.contains("me") })), err: !!c.querySelector(".plb-err"), text: c.innerText } : null; });
const waitRows = (page) => page.waitForFunction(() => document.querySelector("[data-lb-card] .plb-row, [data-lb-card] .plb-err, [data-lb-card] .plb-msg:not(:empty)") && !/Loading|laden/.test(document.querySelector("[data-lb-body]").textContent), null, { timeout: 10000 }).catch(() => {});
const overflow = (G) => G(() => { const el = document.querySelector(".pz-screen") || document.querySelector(".sh-home"); return { page: document.documentElement.scrollWidth - innerWidth, el: el ? el.scrollWidth - el.clientWidth : 0, wide: [...(el || document.body).querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest(".px-mapw"); }).slice(0, 4).map((e) => e.className?.baseVal ?? e.className) }; });
const shot = async (page, f) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); };
const toCard = (G) => G(() => { const c = document.querySelector("[data-lb-card]"); const sc = c.closest(".sh-home"); sc.scrollTop = 0; sc.scrollTop = c.getBoundingClientRect().top - 120; });

(async () => {
  await new Promise((r) => api.listen(APORT, r));
  const browser = await chromium.launch();

  // ── 1. no address: nothing of the leaderboard, no request ──
  { await seed(); const { page, G, errs, ctx } = await open(browser, { lb: false });
    await toTab(page);
    ok(!(await G(() => document.querySelector("[data-lb-card]"))), "no address: no leaderboard card on the tab");
    await openToday(page); await pick(page, 0);
    const s = await G(() => ({ sheet: !!document.querySelector(".plb-sheet"), line: !!document.querySelector("[data-lb-line]") }));
    ok(!s.sheet && !s.line, "no address: no nickname sheet, no leaderboard line after the answer", s);
    await done(page); await G(() => window.__colonistGame.settingsUI.open("boards")); await sleep(300);
    ok(!(await G(() => document.querySelector(".plb-set"))), "no address: no leaderboard group in Settings");
    ok(log.length === 0, "no address: not one request to the API", log.length);
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 2. EN night 412: the board, the sheet, the answer sent once ──
  let keep;
  { await seed(); const { page, G, errs, ctx } = await open(browser);
    await toTab(page); await waitRows(page);
    let b = await board(G);
    ok(b && b.scope === "today" && b.rows.length === 5 && b.rows[0].p.startsWith("3") && !b.rows.some((r) => r.me), "the card: today's top list (named players only), nobody lit yet", b?.rows);
    const cb = await G(() => { const x = document.querySelector("[data-lb-a=nick]"), cs = getComputedStyle(x); return { nm: x.classList.contains("nm-done"), jc: cs.justifyContent, ta: cs.textAlign, fw: cs.fontWeight, img: cs.backgroundImage, bg: cs.backgroundColor }; });
    ok(/Choose a name/.test(b.text) && !/nickname/.test(b.text) && cb.nm && (cb.jc === "center" || cb.ta === "center") && parseInt(cb.fw) >= 700 && cb.img === "none", "the card invites you to choose a name (the standard bold centred button)", { cb, t: b.text.slice(0, 200) });
    await G(() => document.querySelector("[data-lb-a=nick]").scrollIntoView({ block: "center" })); await sleep(100); await shot(page, "lb-en-night-412-choose-name.png");
    // practice first: never sent
    await page.click("[data-pz=practice]"); await page.waitForSelector(".pz-task"); await pick(page, 0);
    ok(answers().length === 0 && !(await G(() => document.querySelector(".plb-sheet"))), "a practice puzzle is never sent and asks nothing");
    await done(page);
    // the day's puzzle
    await openToday(page); const idx = await G(() => window.__colonistGame.dailyUi.pz.screen.index);
    await pick(page, 0); await page.waitForSelector(".plb-sheet", { timeout: 3000 }).catch(() => {});
    const sh = await G(() => ({ open: !!document.querySelector(".plb-sheet"), t: document.querySelector(".plb-sheet")?.innerText || "" }));
    ok(sh.open && /Choose a name for the leaderboard/.test(sh.t) && /Only your name is public\. No account, no e\u2011mail\./.test(sh.t) && /Skip/.test(sh.t), "first daily answer: the name sheet (the games prompt's title; only your name is public; Skip)", sh.t.slice(0, 120));
    // w53 aligned with the games prompt: no keyboard by itself, the Save label centred, the label readable
    const sf = await G(() => { const s = document.querySelector(".plb-save"), cs = getComputedStyle(s); return { focus: document.activeElement?.className || "", jc: cs.justifyContent, ta: cs.textAlign, ph: document.querySelector(".plb-in").placeholder }; });
    ok(!/plb-in/.test(sf.focus) && sf.jc === "center" && sf.ph === "Name", "the sheet: no autofocus on the field, Save centred, placeholder Name", sf);
    await shot(page, "lb-en-night-412-sheet.png");
    await page.fill(".plb-in", "kut"); await page.click(".plb-save"); await sleep(300);
    ok(/^2–16 characters/.test(await G(() => document.querySelector(".plb-sheet-err").textContent)) && (await G(() => document.querySelector(".plb-in").classList.contains("bad"))), "a rude nickname is refused (short error, the field marked)");
    await page.fill(".plb-in", "anna"); await page.click(".plb-save"); await page.waitForSelector("[data-lb-s=use]", { timeout: 3000 }).catch(() => {});
    const sug = await G(() => ({ e: document.querySelector(".plb-sheet-err").textContent, v: document.querySelector("[data-lb-s=use]")?.dataset.v }));
    ok(/taken/.test(sug.e) && sug.v === "anna2", "a taken nickname (any case): refused with a suggestion", sug);
    await page.fill(".plb-in", "Tess"); await page.click(".plb-save"); await page.waitForSelector(".plb-sheet", { state: "detached", timeout: 3000 }).catch(() => {});
    await page.waitForFunction(() => /place/.test(document.querySelector("[data-lb-line]")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});
    const line = await G(() => document.querySelector("[data-lb-line]")?.textContent);
    const a = answers();
    ok(a.length === 1 && a[0].body.day === TODAY && a[0].body.puzzleIndex === idx && a[0].body.choice === 0 && !("cls" in a[0].body) && !("points" in a[0].body), "one answer sent: day, puzzle index, choice (the server grades it)", a.map((x) => x.body));
    ok(/^Leaderboard: \+3 pts · place 1 today$/.test(line || ""), "the reveal: +3 points and your place today", line);
    await done(page); await waitRows(page);
    b = await board(G); const me = b.rows.filter((r) => r.me);
    ok(me.length === 1 && /^Tess/.test(me[0].t) && /you/.test(me[0].t) && b.rows.length === 6, "the board: your own row lit (Tess, you)", b.rows);
    await toCard(G); await sleep(150); await shot(page, "lb-en-night-412-today.png");
    let o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, "412: the tab has no sideways overflow", o);
    // the week and the month
    await page.click("[data-lb-scope=week]"); await page.waitForFunction(() => /days?/.test(document.querySelector("[data-lb-card] .plb-days")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});
    b = await board(G);
    ok(b.scope === "week" && b.rows[0].t.startsWith("Anna") && b.rows[0].p.startsWith("6") && b.rows.some((r) => r.me), "This week: points add up over the days (Anna 6), your row still lit", b.rows.map((r) => r.t + " " + r.p));
    await shot(page, "lb-en-night-412-week.png");
    // w53 the points line is short; what counts is behind the (i)
    await page.click("[data-lb-card] [data-lb-a=rule]"); await sleep(100);
    ok(await G(() => /^Points: ★ 3 · good 2 · weaker 1$/.test(document.querySelector(".plb-rule").textContent) && /first answer of the day/.test(document.querySelector("#lbRuleM:not([hidden])")?.textContent || "")), "the points line, the rule behind the (i)");
    await shot(page, "lb-en-night-412-rule-info.png");
    await page.click("[data-lb-card] [data-lb-a=rule]");
    await page.click("[data-lb-scope=month]"); await sleep(400); b = await board(G);
    ok(b.scope === "month" && b.rows.length === 6, "This month", b.rows.length);
    o = await overflow(G); ok(o.page <= 0 && !o.wide.length, "412: no overflow on the month board", o);
    // the same day again: nothing more is sent
    await openToday(page); await sleep(300); await G(() => window.__colonistGame.dailyUi.pz.check()); await sleep(300); await done(page);
    ok(answers().length === 1, "today's puzzle again: no second answer sent", answers().length);
    // Settings: change the nickname
    await G(() => window.__colonistGame.settingsUI.open("boards")); await sleep(300);
    const set = await G(() => document.querySelector(".plb-set")?.innerText || "");
    ok(/^Daily puzzle leaderboard/i.test(set) && /Name: Tess/.test(set) && /Remove me from this leaderboard/.test(set), "Settings: Daily puzzle leaderboard, your name and Remove me", set.replace(/\n/g, " | "));
    await page.click('[data-lb-set="nick"]'); await page.waitForSelector(".plb-sheet");
    await page.fill(".plb-in", "Tessa"); await page.click(".plb-save"); await sleep(500);
    ok(/Name: Tessa/.test(await G(() => document.querySelector(".plb-set")?.innerText || "")) && (await store.get("Players", "n", "tessa")) && !(await store.get("Players", "n", "tess")), "Settings: the nickname changes (the old one is freed)");
    keep = await ctx.storageState();
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 3. remove me ──
  { const { page, G, errs, ctx } = await open(browser, { keep });
    await G(() => window.__colonistGame.settingsUI.open("boards")); await sleep(300);
    await page.click('[data-lb-set="remove"]'); await sleep(100);
    ok(/Tap again/.test(await G(() => document.querySelector(".plb-remove").innerText)) && (await G(() => document.querySelector(".plb-remove").classList.contains("sure"))), "Remove asks for a second tap (armed: filled)");
    await page.click('[data-lb-set="remove"]'); await sleep(600);
    const left = (await store.list("Answers", { pkFrom: "00000", pkTo: "99999" })).length, named = (await store.list("Players", { pk: "p" })).map((p) => p.nick);
    ok(!named.includes("Tessa") && !(await store.get("Players", "n", "tessa")) && left === 9, "removed on the server: nickname and answers gone", { named, left });
    ok(/Not on the leaderboard/.test(await G(() => document.querySelector(".plb-set")?.innerText || "")), "Settings: Not on the leaderboard (Join)");
    ok(/Removed\. You are no longer on the leaderboard/.test(await G(() => document.querySelector(".sh-toast")?.innerText || "")), "a toast says it is removed");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 4. offline: never breaks the puzzle; queued and sent later ──
  { await seed(); down = true; const { page, G, errs, ctx } = await open(browser);
    await toTab(page); await waitRows(page);
    let b = await board(G);
    ok(b.err && /Leaderboard not reachable/.test(b.text) && /Try again/.test(b.text), "API down: the card says Leaderboard not reachable, with Try again", b.text.slice(0, 80));
    await openToday(page); await pick(page, 0);
    await page.click("[data-lb-s=skip]"); await sleep(400);
    const v = await G(() => ({ verdict: !!document.querySelector(".pz-verdict"), line: document.querySelector("[data-lb-line]")?.textContent, q: JSON.parse(localStorage.getItem("colonist.lb.v1")).queue.length }));
    ok(v.verdict && v.q === 1 && /when you are online/.test(v.line), "the puzzle is revealed as always; the answer waits in the queue", v);
    await done(page);
    o = await overflow(G); ok(o.page <= 0 && !o.wide.length, "offline card: no overflow", o);
    down = false; await page.click("[data-lb-a=retry]"); await waitRows(page); await sleep(300);
    b = await board(G);
    ok(answers().length === 1 && !b.err && b.rows.length === 6 && b.rows[5].me && /You \(no name\)/.test(b.rows[5].t) && (await G(() => JSON.parse(localStorage.getItem("colonist.lb.v1")).queue.length)) === 0, "back online: Try again sends the queued answer and shows the board (skipped the nickname: not in the list, only your own row below it)", { sent: answers().length, rows: b.rows });
    ok(/Choose a name/.test(b.text), "skipped the nickname: the card still offers one");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }
  var o;

  // ── 5. Dutch, 360x780 light ──
  { await seed(); const { page, G, errs, ctx } = await open(browser, { vw: 360, vh: 780, lang: "nl", pal: "light" });
    await toTab(page); await waitRows(page);
    await openToday(page); await pick(page, 0); await page.waitForSelector(".plb-sheet");
    const EN = /\b(Leaderboard|Today|This week|This month|Points|points|pts|players|Choose|nickname|Nickname|Skip|Save|Only|shown|Try again|not reachable|place|you|You|day|days|Remove|Change)\b/;
    const sheetT = await G(() => document.querySelector(".plb-sheet").innerText);
    ok(/Kies een naam voor de ranglijst/.test(sheetT) && /e\u2011mail/.test(sheetT) && !sheetT.split("\n").some((l) => EN.test(l)), "nl: the nickname sheet is Dutch", sheetT.split("\n").filter((l) => EN.test(l)));
    o = await overflow(G); ok(o.page <= 0 && !o.wide.length, "360: the sheet has no overflow", o);
    await shot(page, "lb-nl-light-360-sheet.png");
    await page.fill(".plb-in", "Femke"); await page.click(".plb-save"); await page.waitForFunction(() => /plaats/.test(document.querySelector("[data-lb-line]")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});
    const line = await G(() => document.querySelector("[data-lb-line]")?.textContent);
    ok(/^Ranglijst: \+3 pt · plaats 1 vandaag$/.test(line || ""), "nl: the reveal line", line);
    await done(page); await waitRows(page);
    for (const sc of ["today", "week", "month"]) {
      await page.click(`[data-lb-scope=${sc}]`); await sleep(400);
      const t = (await board(G)).text.replace(/Anna|Bram|Cor|Dewi|Eva|Femke/g, "");
      ok(!t.split("\n").some((l) => EN.test(l)), `nl: the ${sc} board has no English`, t.split("\n").filter((l) => EN.test(l)));
    }
    await page.click("[data-lb-scope=today]"); await sleep(400);
    o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, "360: the tab has no sideways overflow", o);
    const b = await board(G); ok(b.rows.some((r) => r.me && /Femke/.test(r.t) && /jij/.test(r.t)), "nl: your row lit (jij)", b.rows);
    await toCard(G); await sleep(150); await shot(page, "lb-nl-light-360-today.png");
    await G(() => window.__colonistGame.settingsUI.open("boards")); await sleep(300);
    const set = await G(() => document.querySelector(".plb-set")?.innerText || "");
    ok(/Ranglijst/i.test(set) && /Ranglijst Dagpuzzel/i.test(set) && /Naam: Femke/.test(set) && !set.split("\n").some((l) => EN.test(l.replace("Femke", ""))), "nl: the Settings group is Dutch", set.replace(/\n/g, " | "));
    await G(() => document.querySelector(".plb-set").scrollIntoView()); await sleep(100); await shot(page, "lb-nl-light-360-settings.png");
    ok(errs.length === 0, "no page errors", errs); await ctx.close(); }

  // ── 6. EN 360 / NL 412: overflow of the card ──
  for (const [vw, vh, lang, pal] of [[360, 780, "en", "night"], [412, 923, "nl", "light"]]) {
    await seed(); const { page, G, errs, ctx } = await open(browser, { vw, vh, lang, pal }); await toTab(page); await waitRows(page);
    for (const sc of ["today", "week", "month"]) { await page.click(`[data-lb-scope=${sc}]`); await sleep(300); const ov = await overflow(G); ok(ov.page <= 0 && ov.el <= 0 && !ov.wide.length, `${vw} ${lang} ${sc}: no sideways overflow`, ov); }
    ok(errs.length === 0, `${vw} ${lang}: no page errors`, errs); await ctx.close();
  }

  await browser.close(); api.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
