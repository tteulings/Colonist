// v2.0.22 AI Lab, direction A: a Lab home with four doors.   node tests/labA2022.js [PORT=8971] [SHOTS=dir]   (starts its own server: tests/serve.mjs)
//  Home: the four tiles open Tournament, Build your bot, Watch bots play, Free board (hash routes); the top bar's Back and the browser's Back
//    return to the home; Back on the home goes to the game (or the Bots page with ?from=bots); a deep link (#build) opens its page.
//  Every page at 360x780 and 412x923, EN and NL, light and night: no sideways scroll, nothing out of the screen, the top bar's title clear of its buttons.
//  Run history: a finished run is kept (localStorage, the last 20), shown on the home after a reload, and opens its result page; earlier runs with the same line-up.
//  Build your bot: a new bot, knobs in 3 groups (11 knobs), Save makes v1, a changed knob + Save makes v2 (versions listed), the preview names its pick
//    on a real position; Test starts a short tournament with the bot in seat 1. The Free board has no "Your bot" dials any more (a bot picker instead).
//  Ask a bot (a saved game of yours, seeded): the position on the board, a plain answer with the win chance, the top 3 options with win %,
//    "What it is aiming for", the tree folded away; the game and turn can be picked. Free board: loads, plain labels, raw multipliers behind a toggle.
//  No page errors.
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node-tools/node_modules/playwright"); } })();
const path = require("path"), fs = require("fs"), { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), PORT = +process.argv[2] || 8971, SHOTS = process.env.SHOTS || process.argv[3];
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PHASE2 = !process.env.PHASE1;

// the page's layout: no sideways scroll, visible boxes inside the screen, the top bar clear
const LAYOUT = () => {
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  const R = (el) => el.getBoundingClientRect(), W = document.documentElement.clientWidth;
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const bad = [];
  if (document.documentElement.scrollWidth > W + 1) bad.push(`sideways scroll ${document.documentElement.scrollWidth} > ${W}`);
  document.querySelectorAll(".lb-main .lx-card, .lb-main .lb-card, .lx-tile, .lb-btn, .lb-bchip, .lx-charcard").forEach((e) => { if (!vis(e) || e.closest(".lb-mybots, .lb-sheet")) return; const r = R(e); if (r.left < -1 || r.right > W + 1) bad.push(`out of the screen: ${(e.id || e.className).slice(0, 30)} ${Math.round(r.left)}..${Math.round(r.right)}`); });
  const act = document.getElementById("labAct"), tt = document.querySelector(".lb-tt"), bk = document.getElementById("labBack");
  if (vis(act) && hit(R(act), R(tt))) bad.push("top bar: action over the title");
  if (hit(R(bk), R(tt))) bad.push("top bar: back over the title");
  document.querySelectorAll(".lx-tile b, .lb-sr .wp, .lx-podium b, .lb-vtitle, .lx-charcard h2").forEach((e) => { if (vis(e) && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== "ellipsis") bad.push(`text cut: ${e.textContent.slice(0, 20)}`); });
  document.querySelectorAll(".lb-sr").forEach((row) => { if (!vis(row)) return; const nm = row.querySelector(".nm"), w = row.querySelector(".wcol"); if (hit(R(nm), R(w))) bad.push(`standings: name over win rate (${nm.textContent.slice(0, 12)})`); });
  const btns = [...document.querySelectorAll(".lb-btnrow .lb-btn, .lx-btns .lb-btn, .lb-testrow .lb-btn")].filter(vis);
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (hit(R(btns[i]), R(btns[j]))) bad.push(`buttons overlap: ${btns[i].textContent.slice(0, 12)} / ${btns[j].textContent.slice(0, 12)}`);
  return bad;
};

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "serve.mjs"), ROOT, String(PORT)], { stdio: "ignore" });
  await sleep(600);
  const browser = await chromium.launch();
  const errs = [];
  const URL0 = `http://localhost:${PORT}/lab.html`;
  const ctxOf = async (w, h, lang, pal) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: "block" });
    await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); } } catch (e) {} }, [lang, pal]);
    return ctx;
  };
  const open = async (ctx, url = URL0, tag = "") => {
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push(`${tag}: ${e.message}`));
    await page.goto(url);
    await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 40000 });
    await page.waitForTimeout(500);
    return page;
  };
  const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300); await page.screenshot({ path: path.join(SHOTS, name), fullPage: true }); };
  const pageNow = (page) => page.evaluate(() => ({ page: document.body.dataset.page, hash: location.hash, title: document.getElementById("labTitle").textContent }));
  /** A game of "yours" in Past games (IndexedDB colonist_history): a bot game played in the sim frame, recorded, you in seat 0. */
  const seedGame = (page) => page.evaluate(async () => {
    const { HistoryStore } = await import("./src/history.js?v=2021");
    const { packRecs } = await import("./src/review/pack.js?v=2021");
    const { recordOn } = await import("./src/lab-games.js?v=2021");
    const f = document.getElementById("labSim"); if (!f.src) f.src = "./index.html?lab=sim";
    while (!f.contentWindow?.__colonistGame || !f.contentWindow.document.body?.dataset.gameReady) await new Promise((r) => setTimeout(r, 60));
    const g = f.contentWindow.__colonistGame, P = g.constructor.labHelpers.AI_PRESETS;
    recordOn(g, true);
    g._labSimStart([P.intermediate, P.expert, P.expert, P.expert], { players: 4, map: "random", seed: 777 });
    let r = { done: false }; while (!r.done && g.turn < 18) r = g._labSimStep(1);
    const R = g._rv; recordOn(g, false);
    const state = g.serializeState(); state.logEntries = [];
    const id = "seed-" + Date.now();
    const meta = { id, v: 1, start: Date.now() - 864e5 - 3600e3, end: Date.now() - 864e5, mode: "classic", board: "island", n: 4, pts: 10, hot: false, seats: g.players.map((p, s) => ({ name: s ? "Bot" : "You", vp: p.victoryPoints, prof: s ? "expert" : null, custom: false })), me: 0, winner: null, result: "table", turns: g.turn, ms: 1000, star: false, rec: true, acc: null };
    const H = new HistoryStore(); await H.open();
    await H.put(meta, { state, rv: { base: R.base, recs: packRecs(R.recs), reviews: {}, bots: 1 } }, { quiet: true });
    return { id, recs: R.recs.length, mine: R.recs.filter((x) => x.pid === 0).length };
  });

  // ── 1. navigation (412 EN night) ──
  {
    const ctx = await ctxOf(412, 923, "en", "night");
    const page = await open(ctx, `${URL0}?from=bots`, "nav");
    let n = await pageNow(page);
    ok(n.page === "home" && n.title === "AI Lab" && await page.evaluate(() => document.getElementById("labBack").getAttribute("href") === "./index.html#bots"), "?from=bots lands on the Lab home; Back points at the Bots page", n);
    const tiles = await page.evaluate(() => [...document.querySelectorAll("#labTiles .lx-tile")].map((a) => a.dataset.go));
    ok(tiles.join() === "tournament,build,watch,board", "four doors: Tournament, Build your bot, Watch bots play, Free board", tiles);
    for (const [go, title] of [["tournament", "Tournament"], ["build", "Build your bot"], ["watch", "Watch bots play"], ["board", "Free board"]]) {
      await page.locator(`#labTiles [data-go="${go}"]`).tap(); await page.waitForTimeout(500);
      n = await pageNow(page);
      ok(n.page === go && n.hash.startsWith(`#${go}`) && n.title === title, `tile ${go} opens its page (${title})`, n);
      await page.goBack(); await page.waitForTimeout(400);
      n = await pageNow(page);
      ok(n.page === "home", `browser Back from ${go}: the home again`, n);
    }
    await page.locator('#labTiles [data-go="tournament"]').tap(); await page.waitForTimeout(400);
    await page.locator("#labBack").tap(); await page.waitForTimeout(400);
    n = await pageNow(page);
    ok(n.page === "home" && !n.hash, "the top bar's Back on a page: the home", n);
    await page.goto(`${URL0}#build`); await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 40000 }); await page.waitForTimeout(400);
    n = await pageNow(page);
    ok(n.page === "build", "a deep link (#build) opens Build your bot", n);
    await page.locator("#labBack").tap(); await page.waitForTimeout(400);
    n = await pageNow(page);
    ok(n.page === "home" && /lab\.html$/.test(page.url()), "Back from a deep link: the Lab home (not out of the lab)", { n, url: page.url() });
    // the Free board: loads, a bot picker instead of the old dials
    await page.evaluate(() => window.__lab.go("board")); await page.waitForTimeout(800);
    const fb = await page.evaluate(() => ({ chips: document.querySelectorAll("#labPreset [data-fb]").length, dims: !!document.getElementById("labDims"), calc: !!document.getElementById("labCalc"), board: !!window.__lab.view()?.players?.length, result: document.getElementById("labResult").textContent.length }));
    ok(fb.chips >= 6 && !fb.dims && !fb.calc && fb.board && fb.result > 5, "Free board loads: a bot picker, no duplicate 'Your bot' dials", fb);
    await ctx.close();
  }

  // ── 2. run history, builder (412 EN night) ──
  {
    const ctx = await ctxOf(412, 923, "en", "night");
    let page = await open(ctx, URL0, "hist");
    await page.evaluate(() => { localStorage.removeItem("colonist.lab.history"); localStorage.removeItem("colonist.lab.custom"); });
    await page.reload(); await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 40000 });
    const r1 = await page.evaluate(async () => { const L = window.__lab; L.go("tournament"); L.st.speed = "instant"; const o = await L.runGames(6, { spec: ["expert", "beginner", "beginner", "beginner"], review: false }); return { n: o.results.length, runs: L.runsOf().length, stored: JSON.parse(localStorage.getItem("colonist.lab.history") || "[]").length }; });
    ok(r1.n === 6 && r1.runs === 1 && r1.stored === 1, "a finished run goes into the run history (localStorage)", r1);
    await page.evaluate(async () => { await window.__lab.runGames(6, { spec: ["beginner", "expert", "beginner", "beginner"], review: false }); });
    await page.waitForTimeout(300);
    const same = await page.evaluate(() => ({ earlier: !!document.querySelector("#labSummary .lb-earlier"), rows: document.querySelectorAll("#labSummary .lb-earlier .lx-fill").length, facts: document.querySelectorAll("#labSummary .lb-facts li").length }));
    ok(same.earlier && same.rows === 2 && same.facts >= 1, "finished page: earlier runs with the same line-up (seat order aside), what stood out", same);
    await page.goto(URL0); await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 40000 }); await page.waitForTimeout(400);
    const home = await page.evaluate(() => ({ recent: document.querySelectorAll("#labRecent [data-run]").length, first: document.querySelector("#labRecent [data-run] b")?.textContent }));
    ok(home.recent === 2 && /Expert/.test(home.first || ""), "after a reload the home lists the recent tournaments", home);
    await page.evaluate(() => document.querySelectorAll("#labRecent [data-run]")[1].click()); await page.waitForTimeout(400);
    const past = await page.evaluate(() => ({ page: document.body.dataset.page, hash: location.hash, pod: document.querySelectorAll("#labSummary .lb-pod").length, stand: document.querySelectorAll("#labSummary .lb-sr").length }));
    ok(past.page === "tournament" && /^#tournament\/\d+$/.test(past.hash) && past.pod >= 2 && past.stand === 2, "a recent tournament opens its result page", past);
    await page.evaluate(() => window.__lab.go("runs")); await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.querySelectorAll("#labHist .lb-rr").length === 2), "the history page lists the runs");
    // builder
    await page.evaluate(() => window.__lab.go("build")); await page.waitForTimeout(1500);
    const b0 = await page.evaluate(() => ({ knobs: document.querySelectorAll("#labCBCard .lb-knob").length, groups: document.querySelectorAll("#labCBCard .lb-ktabs [data-ktab]").length, vis: [...document.querySelectorAll("#labCBCard .lb-knob")].filter((k) => k.getBoundingClientRect().height > 0).length, prev: document.querySelector("#labCBPrev .lb-prev li")?.textContent || "", card: !!document.querySelector(".lx-charcard") }));
    ok(b0.knobs === 11 && b0.groups === 3 && b0.vis === 5 && b0.card && /:/.test(b0.prev), "builder: a character card, 11 knobs in 3 groups (one shown), a preview of its pick", b0);
    await page.fill("#cbName", "Sneaky");
    await page.evaluate(() => document.getElementById("cbSave").click()); await page.waitForTimeout(300);
    let v = await page.evaluate(() => ({ n: window.__lab.CB().length, v: window.__lab.CB()[0]?.v, hash: location.hash, sub: document.getElementById("labSub").textContent }));
    ok(v.n === 1 && v.v === 1 && /^#build\/[a-z0-9]+$/.test(v.hash) && /Sneaky · version 1/.test(v.sub), "Save makes version 1 (the address names the bot)", v);
    const prev1 = await page.evaluate(() => document.querySelector("#labCBPrev .lb-prev")?.textContent || "");
    await page.evaluate(() => { document.querySelector('[data-ktab="1"]').click(); });
    await page.evaluate(() => { const i = document.getElementById("cbk-trading"); i.value = "0"; i.dispatchEvent(new Event("input", { bubbles: true })); const j = document.getElementById("cbk-devCards"); j.value = "0"; j.dispatchEvent(new Event("input", { bubbles: true })); });
    await page.waitForTimeout(600);
    const mid = await page.evaluate(() => ({ save: document.getElementById("cbSave").textContent, delta: document.getElementById("cbo-trading").textContent, tags: document.querySelector(".lx-charcard .lx-chips").textContent }));
    ok(/version 2/.test(mid.save) && /−/.test(mid.delta) && /no trades/.test(mid.tags), "a knob shows its step from the base, the card its traits, Save offers version 2", mid);
    await page.evaluate(() => document.getElementById("cbSave").click()); await page.waitForTimeout(300);
    await page.evaluate(() => document.getElementById("labAct").click()); await page.waitForTimeout(300);
    v = await page.evaluate(() => ({ v: window.__lab.CB()[0].v, vers: Object.keys(window.__lab.CB()[0].vers).length, list: document.querySelectorAll(".lb-vers .lx-row").length, strat: window.__lab.stratOf(`cb:${window.__lab.CB()[0].id}`) }));
    ok(v.v === 2 && v.vers === 2 && v.list === 2 && v.strat.trading === "none" && v.strat.devCards === "none", "the changed knobs + Save make version 2; the versions list shows both", v);
    await shot(page, "builder-412-en-night.png");
    // Test it: a short tournament with the bot in seat 1
    const t = await page.evaluate(async () => { const L = window.__lab; L.st.testVs = "beginner"; L.st.speed = "instant"; document.getElementById("cbTest").click(); await new Promise((r) => setTimeout(r, 300)); const s = { page: document.body.dataset.page, running: L.sim.running, spec: L.sim.cfg?.spec, n: L.sim.n }; L.sim.running = false; while (L.sim.running) await new Promise((r) => setTimeout(r, 50)); return s; });
    ok(t.page === "tournament" && t.running && t.n === 50 && /^cb:/.test(t.spec[0]) && t.spec.slice(1).every((k) => k === "beginner"), "Test: 50 games against 3 of the chosen bot, the new bot in seat 1", t);
    await ctx.close();
  }

  // ── 3. every page at 360/412 × EN/NL × light/night ──
  for (const [w, h, lang, pal] of [[412, 923, "en", "night"], [360, 780, "nl", "light"], [360, 780, "en", "night"], [412, 923, "nl", "light"]]) {
    const tag = `${w} ${lang} ${pal}`, ctx = await ctxOf(w, h, lang, pal);
    const page = await open(ctx, URL0, tag);
    if (PHASE2) await seedGame(page);
    await page.evaluate(async () => { const L = window.__lab; L.st.speed = "instant"; await L.runGames(8, { spec: ["expert", "builder", "trader", "shark"], review: false }); });
    const pages = ["home", "tournament", "build", "watch", "board", "runs", ...(PHASE2 ? ["ask"] : [])];
    for (const p of pages) {
      await page.evaluate((p) => window.__lab.go(p), p); await page.waitForTimeout(p === "ask" || p === "build" ? 2500 : 700);
      const bad = await page.evaluate(LAYOUT);
      const nlText = lang === "nl" ? await page.evaluate(() => document.getElementById("labTitle").textContent) : "";
      ok(bad.length === 0 && (lang !== "nl" || !/^(Tournament|Build your bot|Watch bots play|Free board|Ask a bot|Recent tournaments)$/.test(nlText)), `${tag} ${p}: no overlap, nothing off screen${lang === "nl" ? `, Dutch (${nlText})` : ""}`, bad.slice(0, 4));
      if ((w === 412 && lang === "en" && pal === "night") || (w === 360 && lang === "nl" && pal === "light")) await shot(page, `${p === "tournament" ? "done" : p}-${w}-${lang}-${pal}.png`);
    }
    // tournament set-up and running
    await page.evaluate(() => { const L = window.__lab; L.go("tournament"); document.getElementById("labNewT").click(); });
    await page.waitForTimeout(300);
    let bad = await page.evaluate(LAYOUT);
    ok(bad.length === 0, `${tag} tournament set-up: no overlap`, bad.slice(0, 3));
    if ((w === 412 && lang === "en" && pal === "night") || (w === 360 && lang === "nl" && pal === "light")) await shot(page, `setup-${w}-${lang}-${pal}.png`);
    await page.evaluate(() => { const L = window.__lab; L.st.speed = "instant"; L.runTournament({ n: 200, spec: ["expert", "builder", "trader", "shark"], review: false }); });
    await page.waitForFunction(() => window.__lab.sim.done >= 30, null, { timeout: 60000 });
    bad = await page.evaluate(LAYOUT);
    ok(bad.length === 0, `${tag} tournament running: no overlap`, bad.slice(0, 3));
    if ((w === 412 && lang === "en" && pal === "night") || (w === 360 && lang === "nl" && pal === "light")) await shot(page, `run-${w}-${lang}-${pal}.png`);
    await page.evaluate(() => document.getElementById("labAct").click());
    await page.waitForFunction(() => !window.__lab.sim.running, null, { timeout: 20000 });
    await ctx.close();
  }

  // ── 4. Ask a bot on a saved game (Phase 2) ──
  if (PHASE2) {
    const ctx = await ctxOf(412, 923, "en", "night");
    const page = await open(ctx, URL0, "ask");
    const sd = await seedGame(page);
    ok(sd.mine > 5, "seeded: a saved game of yours with its recording", sd);
    await page.reload(); await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 40000 }); await page.waitForTimeout(800);
    const card = await page.evaluate(() => ({ hidden: document.getElementById("labAskCard").hidden, text: document.getElementById("labAskCard").textContent }));
    ok(!card.hidden && /yesterday · turn \d+/.test(card.text), "home: Ask a bot about your last game (yesterday · turn N)", card.text.slice(0, 80));
    await page.evaluate(() => document.querySelector("#labAskCard [data-ask]").click());
    await page.waitForFunction(() => document.querySelectorAll("#labAskBody .lb-opt3").length >= 3 || document.querySelector("#labAskBody .lb-askerr"), null, { timeout: 90000 });
    const a = await page.evaluate(() => ({ page: document.body.dataset.page, opts: [...document.querySelectorAll("#labAskBody .lb-opt3")].map((o) => o.querySelector(".pc")?.textContent), answer: document.querySelector("#labAskBody .lb-answer")?.textContent || "", aims: document.querySelectorAll("#labAskBody .lb-aim").length, tree: !!document.querySelector("#labAskBody details.lb-asktree:not([open])"), bots: document.querySelectorAll("#labAskTop [data-askbot]").length, board: !!window.__lab.view()?.players?.length, est: document.querySelector("#labAskBody .lb-est")?.textContent || "" }));
    ok(a.page === "ask" && a.opts.length >= 3 && a.opts.slice(0, 3).every((x) => /^\d+%$/.test(x)), "Ask a bot: the top 3 options with their win chance", a.opts);
    ok(/win chance/.test(a.answer) && a.answer.length > 30 && a.est.length > 5, "a plain answer with the win chance (labelled as an estimate)", { answer: a.answer.slice(0, 160), est: a.est });
    ok(a.tree && a.bots >= 4 && a.board, "the decision tree folded away; a bot picker; the position on the board", a);
    ok(a.aims >= 1, "What it is aiming for: steps", a.aims);
    // another bot, another turn
    await page.evaluate(() => document.querySelector('#labAskTop [data-askbot="builder"]').click());
    await page.waitForTimeout(1500);
    const b2 = await page.evaluate(() => document.querySelector("#labAskBody .lb-answer")?.textContent || "");
    ok(/Builder/.test(b2), "another bot answers for the same position", b2.slice(0, 80));
    const turns = await page.evaluate(() => document.querySelectorAll("#labAskTop [data-askpos]").length);
    ok(turns >= 3, "turns of your game to pick from (most at stake first)", turns);
    await page.evaluate(() => document.querySelectorAll("#labAskTop [data-askpos]")[1].click());
    await page.waitForFunction(() => document.querySelectorAll("#labAskBody .lb-opt3").length >= 2, null, { timeout: 90000 });
    ok(true, "a second turn answers too");
    await shot(page, "ask-412-en-night-b.png");
    await ctx.close();
  }

  ok(errs.length === 0, "no page errors", errs.slice(0, 4));
  await browser.close(); srv.kill();
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})();
