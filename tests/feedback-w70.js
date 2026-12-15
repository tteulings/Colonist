// w70 REPORT A PROBLEM / MY REPORTS: node tests/feedback-w70.js PORT [ROOT]   (this test serves ROOT (default .) on PORT itself)
// A mock of the API runs in this process on PORT+1 (the real handlers of api/src/lib on an in-memory table); the page uses it via ?lbapi=.
// 360x780 NL light and 412x923 EN dark, touch. Checks:
//  (a) in a game, the ☰ menu has "Report a problem"; the form opens with a SCREENSHOT of the game (a real picture: not empty, not one colour,
//      the menu not in it), category chips, the text, "Send the game position along" (on), a timeline of the last turns ("Now", "-1 turn", ...)
//      with the board of the picked moment, the privacy line and the AI consent line; no em-dash.
//  (b) send: POST feedback stores the text, category, picture, the PICKED moment's state, the history and the context (version, route, board).
//  (c) Settings > Help > My reports lists it: date, first line, status "New". An answer and an AI suggestion set through the admin path
//      (api/src/lib/feedback.js adminSet, what api/scripts/feedback-admin.mjs calls) show after a check: a badge in Settings and on the gear,
//      in the list "Fixed", our answer with "New answer", the suggestion apart and labelled "Suggestion (AI)"; once seen the badge goes.
//  (d) offline: the report waits on the phone ("Waiting to send" in the list) and goes when back online.
//  (e) when the screenshot fails, the form still works and offers "Add a picture" (a file), which becomes the thumbnail.
// Screenshots of the form and the list: SHOTS=dir (default /tmp/claude-1000/s/981030981086/scratchpad/w70).
const { chromium } = require("playwright"); const http = require("http"), path = require("path"), fs = require("fs");
const core = require("../api/src/lib/core.js"), FB = require("../api/src/lib/feedback.js"), { handle } = require("../api/src/lib/http.js"), { memStore } = require("../api/src/lib/memstore.js");
const port = +process.argv[2] || 8930, ROOT = process.argv[3] || path.join(__dirname, ".."), APORT = port + 1;
const SHOTS = process.env.SHOTS || "/tmp/claude-1000/s/981030981086/scratchpad/w70";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, checks = 0;
const ok = (c, m, x = "") => { checks++; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)).slice(0, 400) : ""}`); if (!c) fails++; };

let store = memStore(), log = [];
const env = { PEPPER: "mock-pepper", ALLOWED_ORIGIN: "http://localhost:*", get now() { return Date.now(); } };
const api = http.createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", async () => {
    const u = new URL(req.url, "http://x"); let body = null; if (raw) { try { body = JSON.parse(raw); } catch (_) { body = undefined; } }
    const route = u.pathname.replace(/^\/api\//, "");
    if (raw.length > require("../api/src/lib/http.js").maxBody(route)) { res.writeHead(413, { "Access-Control-Allow-Origin": req.headers.origin || "*" }); return res.end(); }
    const r = { method: req.method, route, origin: req.headers.origin, query: Object.fromEntries(u.searchParams), body, deviceId: req.headers["x-device-id"], ip: "127.0.0.1" };
    core._hits.clear();
    const out = await handle(store, env, r); res.writeHead(out.status, out.headers); res.end(out.body == null ? "" : JSON.stringify(out.body));
    if (req.method !== "OPTIONS") log.push({ method: r.method, route: r.route, body, status: out.status, out: out.body });
  });
});
const root = path.resolve(ROOT), TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm", ".txt": "text/plain" };
const statics = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end("not found"); } res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(b); }); });

const DEV = "00000000-0000-4000-8000-000000007001";
const BASE = `http://localhost:${port}/index.html?lbapi=http://localhost:${APORT}`;
const posts = () => log.filter((x) => x.route === "feedback" && x.method === "POST");

async function run(browser, { vw, vh, lang, dark }) {
  const nl = lang === "nl", tag = `${vw} ${lang} ${dark ? "dark" : "light"}`;
  store = memStore(); log = [];
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: "block", colorScheme: dark ? "dark" : "light", locale: nl ? "nl-NL" : "en-US" });
  await ctx.addInitScript(([l, pal, dev]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.clear(); for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_lang: l, "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.autoDarkToast": "1", colonist_intro_seen: "1", "colonist.intro": "done", "colonist.welcomed": "1", colonist_review_auto: "off", "colonist.explain": "off", "colonist.lbname.v1": "joined" })) localStorage.setItem(k, v);
    localStorage.setItem("colonist.lb.v1", JSON.stringify({ dev, queue: [], asked: true })); } } catch (_) {} }, [lang, dark ? "night" : "light", DEV]);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message + " @ " + String(e.stack || "").split("\n").slice(1, 3).join(" ").trim()));
  const G = (f, a) => page.evaluate(f, a);
  await page.goto(BASE);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(300);
  // a game against 3 bots (its set-up is turn 1); then turns 2-5 pass (each turn's last save is a moment: five in all)
  await G(() => { const g = window.__colonistGame; g.startNewGame({ ...g.settings, mode: "classic", board: "island", players: 4 }); });
  await page.waitForFunction(() => { const g = window.__colonistGame; return g.players?.length && !g.onboardingHold; }, null, { timeout: 20000 }); await sleep(800);
  await G(() => { const g = window.__colonistGame; const me = g.players.find((p) => p.isHuman); for (let t = 2; t <= 5; t++) { g.turn = t; me.resources.wood = t; g.saveToStorage(); } /* (the game waits for your first settlement: only the turn counter moves) */ });
  await sleep(600);

  // (a) the menu and the form
  await G(() => window.__colonistGame.menu.show()); await sleep(400); // (the ☰ button; hidden by the forced phase in this test)
  const row = await G(() => { const b = document.querySelector('[data-menu="report"]'); return b ? b.querySelector("b").textContent : null; });
  ok(row === (nl ? "Probleem melden" : "Report a problem"), `(a ${tag}) the ☰ menu has "${nl ? "Probleem melden" : "Report a problem"}"`, row);
  await page.click('[data-menu="report"]');
  await page.waitForSelector(".fb-sheet", { timeout: 5000 });
  await page.waitForSelector("[data-fb-img]", { timeout: 20000 }).catch(() => {});
  const f = await G(async () => {
    const el = document.querySelector(".fb-sheet"), img = el.querySelector("[data-fb-img]");
    let px = null;
    if (img) { await img.decode().catch(() => {}); const c = document.createElement("canvas"); c.width = 60; c.height = 120; const x = c.getContext("2d"); x.drawImage(img, 0, 0, 60, 120); const d = x.getImageData(0, 0, 60, 120).data; const cols = new Set(); for (let i = 0; i < d.length; i += 16) cols.add((d[i] >> 4) + "," + (d[i + 1] >> 4) + "," + (d[i + 2] >> 4)); px = { cols: cols.size, w: img.naturalWidth, h: img.naturalHeight, len: img.src.length }; }
    const tl = [...el.querySelectorAll("[data-fb-pick]")].map((b) => b.textContent);
    return { px, cats: [...el.querySelectorAll("[data-fb-cat]")].map((b) => b.textContent), on: el.querySelector("[data-fb-cat].on")?.dataset.fbCat, state: el.querySelector("[data-fb-state]")?.checked, stateL: el.querySelector(".fb-check span")?.textContent, tl, prev: !!el.querySelector("[data-fb-prev] svg [data-hex]"),
      privacy: el.querySelector("[data-fb-privacy]").textContent, consent: el.querySelector(".fb-consent").textContent, menuGone: !document.querySelector(".menu-sheet"), text: el.innerText, z: +getComputedStyle(el).zIndex };
  });
  ok(f.px && f.px.w > 300 && f.px.h >= 700 && f.px.len > 20000 && f.px.cols > 20, `(a ${tag}) a real screenshot is attached (not empty, many colours)`, f.px);
  ok(f.menuGone, `(a ${tag}) the menu closed before the picture`);
  ok(JSON.stringify(f.cats) === JSON.stringify(nl ? ["Fout", "Idee", "Bots", "Anders"] : ["Bug", "Idea", "Bots", "Other"]) && f.on === "bug", `(a ${tag}) category chips`, f.cats);
  ok(f.state === true && f.stateL === (nl ? "Stuur de stand van het potje mee" : "Send the game position along"), `(a ${tag}) "${nl ? "Stuur de stand van het potje mee" : "Send the game position along"}" is on`, f.stateL);
  ok(f.tl.length === 5 && f.tl[0] === (nl ? "Nu" : "Now") && f.tl[1] === (nl ? "−1 beurt" : "−1 turn") && f.tl[2] === (nl ? "−2 beurten" : "−2 turns"), `(a ${tag}) the timeline of the last turns`, f.tl);
  ok(f.prev, `(a ${tag}) the board of the picked moment is shown`);
  ok(f.consent === (nl ? "Je melding, screenshot en spelstand worden bekeken om het probleem op te lossen, ook met hulp van AI." : "Your report, screenshot and game position are looked at to fix the problem, also with the help of AI."), `(a ${tag}) the AI consent line`, f.consent);
  ok(/stand van het potje|game position/.test(f.privacy) && /e-mail/.test(f.privacy), `(a ${tag}) the privacy line says what is sent`, f.privacy);
  ok(!/—/.test(f.text), `(a ${tag}) no em-dash in the form`);
  // pick "-2 turns", the category Bots, write
  await page.click('[data-fb-pick="2"]'); await sleep(200);
  ok(await G(() => document.querySelector('[data-fb-pick="2"]').getAttribute("aria-checked") === "true" && !!document.querySelector("[data-fb-prev] svg")), `(a ${tag}) a tap on "-2" picks that moment`);
  await page.click('[data-fb-cat="bots"]');
  await page.fill("#fbText", "The bot traded with me twice in one turn.\nThen the board froze.");
  await sleep(300);
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true }); const nm = `${vw}-${lang}-${dark ? "dark" : "light"}`;
    await G(() => { document.activeElement?.blur(); document.querySelector(".fb-body").scrollTop = 0; }); await sleep(200);
    await page.screenshot({ path: path.join(SHOTS, `form-${nm}.png`) });
    await G(() => { const b = document.querySelector(".fb-body"); b.scrollTop = b.scrollHeight; }); await sleep(200);
    await page.screenshot({ path: path.join(SHOTS, `form-moments-${nm}.png`) });
  }
  // (b) send
  await page.click("[data-fb-send]");
  for (let i = 0; i < 50 && !posts().length; i++) await sleep(100); await sleep(500);
  const p = posts()[0];
  ok(p?.status === 200 && p.out?.id, `(b ${tag}) POST feedback: 200 with an id`, p && { s: p.status, o: p.out });
  const id = p?.out?.id;
  const got = id ? await FB.adminGet(store, id) : null;
  const ctxOk = got && got.report.ctx.route === "game" && got.report.ctx.board === "island" && /^2\.\d+\.\d+$/.test(got.report.ctx.v) && got.report.ctx.pick === 2 && got.report.ctx.lang === lang && got.report.ctx.w === vw;
  ok(got && got.report.cat === "bots" && got.report.text.startsWith("The bot traded") && got.shot?.buf.length > 10000 && got.shot.t === "image/jpeg", `(b ${tag}) stored: category, text, the picture (JPEG)`, got && { cat: got.report.cat, shot: got.shot?.buf.length });
  ok(got && JSON.parse(got.state).turn === 3 && JSON.parse(got.hist).length === 5 && JSON.parse(got.hist)[0].k === 0, `(b ${tag}) the PICKED moment (turn 3) is the state, all five moments (turns 5 to 1) the history`, got && { turn: JSON.parse(got.state || "{}").turn, h: got.hist && JSON.parse(got.hist).map((x) => x.turn) });
  ok(ctxOk, `(b ${tag}) the context: version, route, board, picked moment, language, screen`, got?.report.ctx);
  ok(await G(() => !document.querySelector(".fb-sheet")), `(b ${tag}) the form closed after sending`);
  // (c) My reports
  await G(() => window.__colonistGame.settingsUI.open()); await sleep(400);
  const set = await G(() => ({ h: document.querySelector("#shFbH")?.textContent, rows: [...document.querySelectorAll("[data-fb-go] .sh-set-t b")].map((b) => b.textContent) }));
  ok(set.h === (nl ? "Hulp" : "Help") && set.rows.join("|") === (nl ? "Probleem melden|Mijn meldingen" : "Report a problem|My reports"), `(c ${tag}) Settings has the Help group`, set);
  await page.click('[data-fb-go="mine"]');
  await page.waitForSelector(".fb-mine .fb-item", { timeout: 10000 }).catch(() => {});
  const l1 = await G(() => [...document.querySelectorAll(".fb-mine .fb-item")].map((e) => ({ line: e.querySelector(".fb-line").textContent, st: e.querySelector(".fb-st").textContent, date: e.querySelector(".fb-date").textContent, ans: !!e.querySelector(".fb-ans") })));
  ok(l1.length === 1 && l1[0].line === "The bot traded with me twice in one turn." && l1[0].st === (nl ? "Nieuw" : "New") && /Bots/.test(l1[0].date) && !l1[0].ans, `(c ${tag}) My reports: the report with its first line and "${nl ? "Nieuw" : "New"}"`, l1);
  await G(() => document.querySelector(".fb-mine [data-fb-x]").click()); await sleep(200);
  // the admin answers (what api/scripts/feedback-admin.mjs answer does), and an AI suggestion
  await FB.adminSet(store, id, { st: "fixed", ans: nl ? "Opgelost in 2.0.75: een bot ruilt nog maar één keer per beurt." : "Fixed in 2.0.75: a bot trades once per turn now." });
  await FB.adminSet(store, id, { sug: nl ? "Mogelijk telt de ruilteller de beurt van de bot niet mee." : "The trade counter may skip the bot's own turn." });
  await G(async () => { const m = await import("./src/feedback.js"); await m.feedback().poll(true); window.__colonistGame.settingsUI.renderBody(true); }); await sleep(300);
  const bd = await G(() => ({ badge: document.querySelector("[data-fb-badge]")?.textContent, hidden: document.querySelector("[data-fb-badge]")?.hidden, gear: !!document.querySelector(".sh-gear.fb-dot") }));
  ok(bd.badge === (nl ? "1 nieuw" : "1 new") && !bd.hidden && bd.gear, `(c ${tag}) a new answer: a badge on "My reports" and a dot on the gear`, bd);
  await page.click('[data-fb-go="mine"]');
  await page.waitForSelector(".fb-mine .fb-ans", { timeout: 10000 }).catch(() => {});
  await sleep(300);
  const l2 = await G(() => { const e = document.querySelector(".fb-mine .fb-item"); return { st: e.querySelector(".fb-st").textContent, ansH: e.querySelector(".fb-ans b")?.textContent, ans: e.querySelector(".fb-ans p")?.textContent, fresh: e.classList.contains("fresh"), aiH: e.querySelector(".fb-ai b")?.textContent, ai: e.querySelector(".fb-ai p")?.textContent, line: e.querySelector(".fb-line").textContent, text: document.querySelector(".fb-mine").innerText }; });
  ok(l2.st === (nl ? "Opgelost" : "Fixed") && l2.ansH.startsWith(nl ? "Ons antwoord" : "Our answer") && /2\.0\.75/.test(l2.ans) && l2.fresh && l2.ansH.includes(nl ? "Nieuw antwoord" : "New answer"), `(c ${tag}) the list: "${nl ? "Opgelost" : "Fixed"}", our answer, marked new`, l2);
  ok(l2.aiH === (nl ? "Suggestie (AI)" : "Suggestion (AI)") && /ruilteller|trade counter/.test(l2.ai) && l2.line.startsWith("The bot traded") && !/ruilteller|trade counter/.test(l2.ans), `(c ${tag}) the AI suggestion apart and labelled, never in our answer or the player's text`, { aiH: l2.aiH });
  ok(!/—/.test(l2.text), `(c ${tag}) no em-dash in the list`);
  await G(() => document.querySelector(".sh-toast")?.remove());
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `list-${vw}-${lang}-${dark ? "dark" : "light"}.png`) });
  await G(() => document.querySelector(".fb-mine [data-fb-x]").click()); await sleep(300);
  const bd2 = await G(() => ({ hidden: document.querySelector("[data-fb-badge]")?.hidden, gear: !!document.querySelector(".sh-gear.fb-dot") }));
  ok(bd2.hidden && !bd2.gear, `(c ${tag}) seen: the badge and the dot are gone`, bd2);
  await G(() => window.__colonistGame.settingsUI.close()); await sleep(200);

  // (d) offline: it waits, and goes when back online
  log = [];
  await page.route(`http://localhost:${APORT}/**`, (r) => r.abort());
  await G(() => window.__colonistGame.settingsUI.open()); await sleep(300);
  await page.click('[data-fb-go="report"]'); await page.waitForSelector(".fb-sheet"); await sleep(300);
  await page.fill("#fbText", "Sent while offline"); await page.click("[data-fb-send]");
  await page.waitForFunction(() => !document.querySelector(".fb-sheet"), null, { timeout: 30000 }).catch(() => {});
  const q = await G(() => ({ q: JSON.parse(localStorage.getItem("colonist.fb.v1")).queue.length, toast: document.querySelector(".sh-toast")?.textContent || "" }));
  ok(q.q === 1 && (nl ? /Bewaard/ : /Saved/).test(q.toast), `(d ${tag}) offline: kept on the phone, the toast says so`, q);
  await page.click('[data-fb-go="mine"]'); await sleep(1500);
  const w = await G(() => [...document.querySelectorAll(".fb-mine .fb-st")].map((e) => e.textContent));
  ok(w.includes(nl ? "Wacht op verzenden" : "Waiting to send"), `(d ${tag}) My reports shows it as waiting`, w);
  await G(() => document.querySelector(".fb-mine [data-fb-x]").click());
  await page.unroute(`http://localhost:${APORT}/**`);
  await G(() => dispatchEvent(new Event("online")));
  for (let i = 0; i < 40 && !posts().some((x) => x.status === 200); i++) await sleep(150); await sleep(300);
  const q2 = await G(() => JSON.parse(localStorage.getItem("colonist.fb.v1")).queue.length);
  ok(posts().some((x) => x.status === 200 && x.body.text === "Sent while offline") && q2 === 0, `(d ${tag}) back online: sent, the queue is empty`, { q2, n: posts().length });
  await G(() => window.__colonistGame.settingsUI.close()); await sleep(200);

  // (e) the capture fails: "Add a picture"
  await G(() => { window.__fbSer = XMLSerializer.prototype.serializeToString; XMLSerializer.prototype.serializeToString = () => { throw new Error("no capture"); }; });
  await G(() => window.__colonistGame.menu.show()); await sleep(300); await page.click('[data-menu="report"]');
  await page.waitForSelector(".fb-sheet [data-fb-file]", { state: "attached", timeout: 15000 }).catch(() => {});
  const e1 = await G(() => ({ add: document.querySelector(".fb-add span")?.textContent, img: !!document.querySelector("[data-fb-img]") }));
  ok(e1.add === (nl ? "Plaatje toevoegen" : "Add a picture") && !e1.img, `(e ${tag}) no picture: "${nl ? "Plaatje toevoegen" : "Add a picture"}"`, e1);
  const png = await G(() => { const c = document.createElement("canvas"); c.width = 200; c.height = 400; const x = c.getContext("2d"); x.fillStyle = "#3a8"; x.fillRect(0, 0, 200, 400); x.fillStyle = "#c33"; x.fillRect(20, 20, 80, 80); return c.toDataURL("image/png").split(",")[1]; });
  await page.setInputFiles(".fb-sheet [data-fb-file]", { name: "pic.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.waitForSelector("[data-fb-img]", { timeout: 5000 }).catch(() => {});
  ok(await G(() => !!document.querySelector("[data-fb-img]")?.src.startsWith("data:image/jpeg")), `(e ${tag}) the chosen picture becomes the thumbnail`);
  await page.click("[data-fb-rm]"); await sleep(100);
  ok(await G(() => !document.querySelector("[data-fb-img]") && !!document.querySelector(".fb-add")), `(e ${tag}) the x removes it`);
  await G(() => { XMLSerializer.prototype.serializeToString = window.__fbSer; document.querySelector(".fb-sheet [data-fb-x]").click(); });
  ok(errs.length === 0, `(${tag}) no page errors`, errs);
  await ctx.close();
}

(async () => {
  await new Promise((r) => api.listen(APORT, r)); await new Promise((r) => statics.listen(port, r));
  const browser = await chromium.launch();
  try {
    await run(browser, { vw: 360, vh: 780, lang: "nl", dark: false });
    await run(browser, { vw: 412, vh: 923, lang: "en", dark: true });
  } finally { await browser.close(); api.close(); statics.close(); }
  console.log(fails ? `\n${fails} of ${checks} FAILED` : `\nALL OK (${checks} checks)`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
