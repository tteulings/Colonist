// v2.0.18 AI Lab Tournament, phone first, and custom bots.   node tests/tourney2018.js [PORT=8981] [SHOTS=dir]
//  Layout at 360 and 412, English and Dutch, light and night: idle (every setting row: label beside its control, no overlap,
//    hints inside the card), running (the set-up folds into the run card; Stop clear of the speed switch; Edit disabled),
//    finished (podium, headline, buttons, standings rows without overlap); no sideways scroll.
//  A short Instant tournament completes. Win rate display: under 5 games a grey count + "too few games", from 5 "52% (38–66)".
//  The headline names a winner only when the 95% test says so.
//  Custom bots: create, save, reload (still there), use in a seat; a knob changed mid-run makes v2 and the standings keep v1 and v2 apart.
//  A knob changes play (headless: Development cards Never buys 0 cards, Strategic + card value ×2 buys cards).
//  Built-in bots unchanged: the same games before and after a custom bot exists. No page errors.
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node-tools/node_modules/playwright"); } })();
const path = require("path"), fs = require("fs"), { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), PORT = +process.argv[2] || 8981, SHOTS = process.env.SHOTS || process.argv[3];
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// every visible box of `sel` pairs that must not intersect (1 px slack)
const LAYOUT = () => {
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
  const R = (el) => el.getBoundingClientRect();
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const bad = [];
  const sw = document.documentElement.scrollWidth, cw = document.documentElement.clientWidth;
  if (sw > cw + 1) bad.push(`sideways scroll ${sw} > ${cw}`);
  const setup = document.getElementById("labSetupCard");
  if (vis(setup)) {
    const rows = [...setup.querySelectorAll(":scope > .lb-row")].filter(vis);
    rows.forEach((row) => { const l = row.querySelector(":scope > span"), c = row.querySelector(":scope > .lb-seg"); if (l && c && hit(R(l), R(c))) bad.push(`label over control: ${l.textContent}`); if (c && R(c).right > R(setup).right + 1) bad.push(`control out of the card: ${l?.textContent}`); });
    for (let i = 1; i < rows.length; i++) if (hit(R(rows[i - 1]), R(rows[i]))) bad.push(`rows overlap: ${rows[i - 1].textContent.slice(0, 12)} / ${rows[i].textContent.slice(0, 12)}`);
    const rev = document.getElementById("labRevN").closest(".lb-row"), run = document.getElementById("labRun");
    if (vis(rev) && vis(run) && hit(R(rev), R(run))) bad.push("Review over Start/Stop");
    setup.querySelectorAll(".lb-fine, .lb-itext, .lb-tog").forEach((p) => { if (vis(p) && (R(p).right > R(setup).right + 1 || p.scrollWidth > p.clientWidth + 1)) bad.push(`hint cut: ${p.textContent.slice(0, 30)}`); });
    setup.querySelectorAll(".lb-seg button").forEach((b) => { if (vis(b) && !b.textContent.trim()) bad.push("empty pill"); if (vis(b) && b.scrollWidth > b.clientWidth + 2) bad.push(`pill text cut: ${b.textContent}`); });
  }
  const rc = document.getElementById("labRunCard");
  if (vis(rc)) {
    const stop = document.getElementById("labStop"), speed = document.getElementById("labRunSpeed"), edit = document.getElementById("labEdit");
    if (vis(stop) && vis(speed) && hit(R(stop), R(speed))) bad.push("Stop over the speed switch");
    [stop, speed, edit, ...rc.querySelectorAll(".lb-sumchip")].forEach((e) => { if (vis(e) && (R(e).right > R(rc).right + 1 || R(e).left < R(rc).left - 1)) bad.push(`out of the run card: ${e.id || e.textContent.slice(0, 20)}`); });
  }
  document.querySelectorAll(".lb-sr").forEach((row) => { if (!vis(row)) return; const nm = row.querySelector(".nm"), w = row.querySelector(".wcol"); if (hit(R(nm), R(w))) bad.push(`standings: name over win rate (${nm.textContent.slice(0, 12)})`); });
  const btns = [...document.querySelectorAll("#labSummary .lb-btnrow .lb-btn")].filter(vis);
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (hit(R(btns[i]), R(btns[j]))) bad.push("summary buttons overlap");
  return bad;
};

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "serve.mjs"), ROOT, String(PORT)], { stdio: "ignore" });
  await sleep(600);
  const browser = await chromium.launch();
  const errs = [];
  const open = async (w, h, lang, palette, keep = false, ctxIn = null) => {
    const ctx = ctxIn || await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: "block" });
    if (!ctxIn) await ctx.addInitScript(([l, p, keep]) => { try { localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); if (!keep) localStorage.setItem("colonist.lab", JSON.stringify({ pane: "tournament", games: 20, speed: "watch", revN: 5 })); } catch (e) {} }, [lang, palette, keep]);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errs.push(`${w} ${lang}: ${e.message}`));
    await page.goto(`http://localhost:${PORT}/lab.html`);
    await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 40000 });
    await page.waitForTimeout(700);
    return { ctx, page };
  };
  const shot = async (page, name, sel) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); if (sel) await page.evaluate((s) => { const e = document.querySelector(s); if (e) { e.scrollIntoView({ block: "start" }); scrollBy(0, -112); } }, sel); await page.waitForTimeout(350); await page.screenshot({ path: path.join(SHOTS, name) }); };

  // ── layout: 360 / 412 × EN / NL × light / night, idle · running · finished ──
  for (const [w, h, lang, pal] of [[360, 780, "en", "light"], [360, 780, "nl", "light"], [412, 923, "en", "night"], [412, 923, "nl", "night"]]) {
    const { ctx, page } = await open(w, h, lang, pal);
    const tag = `${w} ${lang} ${pal}`;
    const nl = await page.evaluate(() => ({ tab: document.getElementById("tabTournament").textContent.trim(), games: document.querySelector("#labSetupCard .lb-row span").textContent }));
    ok(lang === "nl" ? nl.tab === "Toernooi" && nl.games === "Potjes" : nl.tab === "Tournament" && nl.games === "Games", `${tag}: page language`, nl);
    let bad = await page.evaluate(LAYOUT);
    ok(bad.length === 0, `${tag} idle: settings rows, hints, Review vs Start: no overlap`, bad.slice(0, 4));
    // running (Watch)
    await page.evaluate(() => { const L = window.__lab; L.st.speed = "watch"; L.runTournament({ n: 20, spec: ["expert", "intermediate", "intermediate", "intermediate"], review: false }); });
    await page.waitForFunction(() => window.__lab.sim.running && !document.getElementById("labRunCard").hidden, null, { timeout: 20000 });
    await page.waitForTimeout(2500);
    const run = await page.evaluate(() => ({ setupHidden: getComputedStyle(document.getElementById("labSetupCard")).display === "none" && getComputedStyle(document.getElementById("labLineupCard")).display === "none", edit: document.getElementById("labEdit").disabled, big: document.querySelector(".lb-runbig")?.textContent, chips: document.querySelectorAll("#labRunCard .lb-sumchip").length }));
    ok(run.setupHidden && run.edit && /20/.test(run.big) && run.chips >= 6, `${tag} running: set-up folded into the run card (chips, progress, Edit disabled)`, run);
    bad = await page.evaluate(LAYOUT);
    ok(bad.length === 0, `${tag} running: Stop clear, chips in the card`, bad.slice(0, 4));
    if (w === 412 && lang === "en" && pal === "night") await shot(page, "412-en-night-running.png", "#labRunCard");
    if (w === 360 && lang === "nl" && pal === "light") await shot(page, "360-nl-light-running.png", "#labRunCard");
    await page.evaluate(() => document.getElementById("labStop").click());
    await page.waitForFunction(() => !window.__lab.sim.running, null, { timeout: 20000 });
    // finished (Instant, fast bots)
    await page.evaluate(async () => { const L = window.__lab; L.st.speed = "instant"; await L.runGames(6, { spec: ["expert", "beginner", "beginner", "beginner"], review: false }); });
    await page.waitForTimeout(400);
    const fin = await page.evaluate(() => ({ summary: !document.getElementById("labSummary").hidden, pod: document.querySelectorAll(".lb-pod").length, head: document.getElementById("labHeadline")?.textContent, more: !!document.getElementById("labMore"), edit: !document.getElementById("labEdit").disabled }));
    ok(fin.summary && fin.pod >= 2 && fin.head && fin.more && fin.edit, `${tag} finished: podium, headline, Play more, Edit back on`, fin);
    bad = await page.evaluate(LAYOUT);
    ok(bad.length === 0, `${tag} finished: standings and buttons without overlap`, bad.slice(0, 4));
    if (w === 412 && lang === "en" && pal === "night") { await shot(page, "412-en-night-finished.png", "#labSummary"); }
    // Edit opens the set-up again, still without overlap
    await page.evaluate(() => document.getElementById("labEdit").click()); await page.waitForTimeout(300);
    bad = await page.evaluate(LAYOUT);
    const opened = await page.evaluate(() => getComputedStyle(document.getElementById("labSetupCard")).display !== "none");
    ok(opened && bad.length === 0, `${tag}: Edit opens the set-up (no overlap)`, bad.slice(0, 3));
    await ctx.close();
  }

  // ── one page for the rest (412 EN) ──
  const { ctx, page } = await open(412, 923, "en", "night");
  // built-in games before any custom bot
  const base = () => page.evaluate(async () => { const L = window.__lab; L.st.speed = "instant"; const o = await L.runGames(3, { spec: ["expert", "beginner", "intermediate", "shark"], review: false }); return o.results.map((r) => [r.winner, r.turns, r.vp.join()].join("/")).join(" "); });
  const before = await base();
  const inst = await page.evaluate(async () => { const L = window.__lab; const o = await L.runGames(4, { spec: ["expert", "beginner", "beginner", "beginner"], review: false });
    const rows = [...document.querySelectorAll("#labSummary .lb-sr")].map((r) => ({ key: r.dataset.key, wp: r.querySelector(".wp").textContent, few: r.querySelector(".wp").classList.contains("few"), small: r.querySelector(".wcol small").textContent }));
    return { res: o.results.length, errors: o.errors, rows, plusminus: /±/.test(document.getElementById("labSummary").textContent) }; });
  ok(inst.res === 4 && inst.errors === 0, "Instant tournament: 4 games complete without errors", { res: inst.res, errors: inst.errors });
  const ex = inst.rows.find((r) => r.key === "expert"), bg = inst.rows.find((r) => r.key === "beginner");
  ok(ex && ex.few && /^\d\/4$/.test(ex.wp) && /too few games/.test(ex.small) && bg && !bg.few && /^\d+%$/.test(bg.wp) && /^\(\d+–\d+\)$/.test(bg.small) && !inst.plusminus, "win rate: under 5 games a grey count + 'too few games'; from 5 games '52% (38–66)'; no ±", inst.rows);
  const hl = await page.evaluate(() => { const L = window.__lab; const row = (key, label, wins, n) => ({ key, label, wins, n, p: wins / n });
    return { clear: L.headline([row("expert", "Hard", 18, 20), row("beginner", "Easy", 2, 20)]), close: L.headline([row("expert", "Hard", 6, 20), row("shark", "Shark", 5, 20)]), few: L.headline([row("expert", "Hard", 3, 3), row("shark", "Shark", 0, 3)]) }; });
  ok(hl.clear.clear && /Hard wins 18 of 20 · significantly better than Easy/.test(hl.clear.text) && !hl.close.clear && /No clear winner yet/.test(hl.close.text) && !hl.few.clear, "headline: a winner only when the 95% test says so", [hl.clear.text, hl.close.text, hl.few.text]);
  ok(await page.evaluate(() => !!document.querySelector("#labSummary .lb-seatbd")), "per-seat breakdown (collapsible) under the standings");

  // custom bot: create in the builder, save
  await page.evaluate(() => document.getElementById("cbNew").click()); await page.waitForTimeout(200);
  await page.fill("#cbName", "Robo");
  await page.evaluate(() => { const set = (k, v) => { const i = document.getElementById(`cbk-${k}`); i.value = String(v); i.dispatchEvent(new Event("input", { bubbles: true })); }; set("devCards", 0); set("trading", 3); });
  const words = await page.evaluate(() => ({ dev: document.getElementById("cbs-devCards").textContent, card: document.getElementById("cbs-card").textContent, off: document.querySelector('[data-knob="card"]').classList.contains("off") }));
  ok(/Never buys/.test(words.dev) && /no effect/.test(words.card) && words.off, "builder: plain words follow the knob (and say when a knob does nothing)", words);
  if (SHOTS) { await shot(page, "412-en-night-builder.png", "#labCBCard"); }
  await page.evaluate(() => document.getElementById("cbSave").click()); await page.waitForTimeout(200);
  const saved = await page.evaluate(() => { const L = window.__lab, b = L.CB()[0]; return { n: L.CB().length, name: b?.name, v: b?.v, strat: L.stratOf(`cb:${b?.id}`), stored: JSON.parse(localStorage.getItem("colonist.lab.custom") || "[]").length }; });
  ok(saved.n === 1 && saved.name === "Robo" && saved.v === 1 && saved.strat.devCards === "none" && saved.strat.trading === "aggressive" && saved.strat.placement === "complex" && saved.stored === 1, "custom bot saved (from Hard, Never buys cards, Eager trading)", saved);
  await page.reload(); await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 40000 }); await page.waitForTimeout(500);
  const re = await page.evaluate(() => ({ n: window.__lab.CB().length, list: document.querySelector("#labCBCard .lb-cbrow b")?.textContent }));
  ok(re.n === 1 && re.list === "Robo", "custom bot still there after a reload", re);
  // seat 1 + mid-run change → v2 apart in the standings
  const live = await page.evaluate(async () => {
    const L = window.__lab, id = L.CB()[0].id;
    document.querySelector(`[data-cbseat="${id}"]`).click();
    const seat = L.st.seats[0];
    L.st.speed = "instant";
    const p = L.runGames(8, { spec: [`cb:${id}`, "beginner", "beginner", "beginner"], review: false });
    while (L.sim.done < 3 && L.sim.running) await new Promise((r) => setTimeout(r, 20));
    L.cbStartEdit(id);
    const note = document.querySelector(".lb-livenote")?.textContent || "";
    const i = document.getElementById("cbk-devCards"); i.value = "2"; i.dispatchEvent(new Event("input", { bubbles: true }));
    document.getElementById("cbSave").click();
    const v = L.CB()[0].v, msg = document.querySelector(".lb-cbmsg")?.textContent || "";
    const out = await p;
    const keys = [...new Set(out.results.flatMap((r) => r.keys.filter((k) => k.startsWith("cb:"))))];
    const labels = [...document.querySelectorAll("#labSummary .lb-sr .nm > span")].map((e) => e.textContent);
    return { seat, v, note, msg, keys, labels, res: out.results.length };
  });
  ok(live.seat.startsWith("cb:") && live.res === 8 && live.v === 2 && /next game/.test(live.note) && /plays from game/.test(live.msg), "live: a change while the run goes is v2, from the next game (said so)", { note: live.note, msg: live.msg });
  ok(live.keys.length === 2 && live.keys.some((k) => k.endsWith("@1")) && live.keys.some((k) => k.endsWith("@2")) && live.labels.includes("Robo") && live.labels.includes("Robo v2"), "standings keep v1 and v2 apart (Robo, Robo v2)", { keys: live.keys, labels: live.labels });

  // a knob changes play: Development cards Never vs Strategic (+ card value ×2), same 4 boards
  const beh = await page.evaluate(async () => {
    const M = await import("./src/lab-custom.js?v=2017"), f = document.getElementById("labSim").contentWindow.__colonistGame, P = f.constructor.labHelpers.AI_PRESETS;
    const cards = (knobs) => { let tot = 0; for (let i = 0; i < 4; i++) { const s0 = M.strategyOf({ base: "expert", knobs }, P); f._labSimStart([s0, P.intermediate, P.intermediate, P.intermediate], { players: 4, map: "random", seed: 4242 + i * 31 }); let r; do r = f._labSimStep(400); while (!r.done); const p = f.players[0]; tot += p.knightsPlayed + Object.values(p.devCards).reduce((a, b) => a + b, 0) + Object.values(p.newDevCards).reduce((a, b) => a + b, 0) + (p.devVictoryPoints || 0); } return tot; };
    return { never: cards({ devCards: "none" }), loves: cards({ devCards: "strategic", card: 2 }) };
  });
  ok(beh.never === 0 && beh.loves >= 3, "a knob changes play: Never buys 0 development cards, Strategic ×2 buys some (4 games)", beh);
  const after = await base();
  ok(before === after, "built-in bots unchanged: the same games before and after a custom bot exists", { before, after });
  await ctx.close();

  ok(errs.length === 0, "no page errors", errs.slice(0, 3));
  await browser.close(); srv.kill();
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})();
