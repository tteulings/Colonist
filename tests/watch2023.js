// v2.0.23 AI Lab "Watch bots play": the spectator theatre (src/lab-watch.js).   node tests/watch2023.js [PORT=8973] [SHOTS=dir]   (starts its own server)
//  A quick line-up starts a game full screen; it plays on its own; Pause stops it, Step moves one beat, Next turn skips to the next turn, Play
//  resumes; the speed changes the pace (4x plays a whole game to the end); commentary lines appear (and open as a list); a tap on a player chip
//  (inside the game frame) follows that bot: its hand face up; the end card names the winner with the final scores, the win-chance graph and
//  Rematch (a new game starts). A tournament can be followed live in the same theatre (standings strip, interstitial, Next game, Highlights,
//  Hide = Instant) and gives the same results as an Instant run with the same seeds. No sideways overflow at 360x780 and 412x923, EN and NL, light and night. No page errors.
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node-tools/node_modules/playwright"); } })();
const path = require("path"), fs = require("fs"), { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), PORT = +process.argv[2] || 8973, SHOTS = process.env.SHOTS || process.argv[3];
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// nothing sideways: the page and every visible box of the theatre inside the screen, the top bar's title clear of the dice
const LAYOUT = () => {
  const W = document.documentElement.clientWidth, bad = [];
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && !el.closest("[hidden]"); };
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  if (document.documentElement.scrollWidth > W + 1) bad.push(`sideways scroll ${document.documentElement.scrollWidth} > ${W}`);
  const T = document.getElementById("wtTheatre");
  const scope = T && !T.hidden ? T : document.querySelector(".lb-main");
  scope.querySelectorAll("*").forEach((e) => { if (!vis(e) || e.closest(".wt-conf, .wt-float")) return; const r = e.getBoundingClientRect(); if (r.left < -1 || r.right > W + 1) bad.push(`out of the screen: ${(e.id || String(e.className)).slice(0, 30)} ${Math.round(r.left)}..${Math.round(r.right)}`); });
  if (T && !T.hidden) {
    const h = document.getElementById("wtHead"), d = document.getElementById("wtDice");
    if (vis(h) && vis(d) && hit(h.getBoundingClientRect(), d.getBoundingClientRect())) bad.push("top bar: title under the dice");
    T.querySelectorAll(".wt-ebtns .lb-btn, .wt-speed button, .wt-pre").forEach((b) => { if (vis(b) && b.scrollWidth > b.clientWidth + 2) bad.push(`text cut: ${b.textContent.slice(0, 20)}`); });
    const btns = [...T.querySelectorAll(".wt-ctl > button, .wt-ctl .wt-speed")].filter(vis);
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (hit(btns[i].getBoundingClientRect(), btns[j].getBoundingClientRect())) bad.push("controls overlap");
  } else document.querySelectorAll(".wt-pre").forEach((b) => { if (vis(b) && b.scrollWidth > b.clientWidth + 2) bad.push(`text cut: ${b.textContent.slice(0, 20)}`); });
  return bad;
};

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "serve.mjs"), ROOT, String(PORT)], { stdio: "ignore" });
  await sleep(600);
  const browser = await chromium.launch();
  const errs = [];
  const ctxOf = async (w, h, lang, pal) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: "block" });
    await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist.lab", JSON.stringify({ wspeed: 1 })); } } catch (e) {} }, [lang, pal]);
    return ctx;
  };
  const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(250); await page.screenshot({ path: path.join(SHOTS, name) }); };
  const S = (page) => page.evaluate(() => { const A = window.__lab.watch(), W = A.W; return { n: W.frames.length, cur: W.cur, done: W.done, playing: W.playing, feed: W.feed.length, gen: W.gen, kind: W.frames[W.cur]?.kind, turn: W.frames[W.cur]?.turn, seat: W.frames[W.cur]?.seat }; });
  const combos = process.env.ONLY_T ? [] : [[412, 923, "en", "night", true], [360, 780, "nl", "light", false], [360, 780, "en", "night", false], [412, 923, "nl", "light", false]];
  try {
    for (const [w, h, lang, pal, full] of combos) {
      const tag = `${w}x${h} ${lang} ${pal}`;
      const ctx = await ctxOf(w, h, lang, pal);
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errs.push(`${tag}: ${e.message}`));
      await page.goto(`http://localhost:${PORT}/lab.html#watch`);
      await page.waitForFunction(() => window.__lab?.ready && document.querySelector("#labWatchSet .wt-pre"), null, { timeout: 90000 });
      await page.waitForTimeout(400);
      const setup = await page.evaluate(() => ({ pres: [...document.querySelectorAll(".wt-pre")].map((b) => b.dataset.pre), seats: document.querySelectorAll("[data-wseat]").length, maps: document.querySelectorAll("#labWShape button").length, text: document.getElementById("labWatchSet").textContent }));
      ok(setup.pres.includes("four") && setup.pres.includes("gm") && setup.pres.includes("chaos") && setup.seats === 4 && setup.maps === 6 && (lang === "nl" ? /Snelle opstellingen/.test(setup.text) : /Quick line-ups/.test(setup.text)),
        `${tag} line-up: presets, 4 seats, 6 maps, ${lang === "nl" ? "Dutch" : "English"}`, { pres: setup.pres, maps: setup.maps });
      let bad = await page.evaluate(LAYOUT);
      ok(bad.length === 0, `${tag} line-up page: nothing sideways`, bad.slice(0, 4));
      // Chaos: 4 random resolves to four (quick) bots
      await page.click('[data-pre="four"]');
      await page.click("#labWatchGo");
      await page.waitForFunction(() => { const W = window.__lab.watch().W; return W.cur >= 2 && !document.getElementById("wtTheatre").hidden; }, null, { timeout: 40000 });
      let s = await S(page);
      ok(s.playing && s.cur >= 2, `${tag} the game starts full screen and plays on its own`, s);
      await page.waitForFunction(() => window.__lab.watch().W.feed.length >= 3, null, { timeout: 30000 });
      if (full) {
        // pause / step / next turn / resume
        await page.click("#wtPlay");
        const a = await S(page); await page.waitForTimeout(1500); const b = await S(page);
        ok(!a.playing && a.cur === b.cur, `${tag} Pause holds the game`, { a: a.cur, b: b.cur });
        await page.click("#wtStep"); const c = await S(page);
        ok(c.cur === b.cur + 1 && !c.playing, `${tag} Step moves one beat`, { b: b.cur, c: c.cur });
        await page.click("#wtTurn"); const d = await S(page);
        ok(d.cur > c.cur && (d.turn !== c.turn || d.seat !== c.seat || d.kind === "roll"), `${tag} Next turn skips to the next turn`, { c, d });
        await page.click("#wtPlay"); await page.waitForTimeout(2200); const e = await S(page);
        ok(e.playing && e.cur > d.cur, `${tag} Play resumes`, { d: d.cur, e: e.cur });
        // commentary
        await page.click("#wtFeedT");
        const feed = await page.evaluate(() => ({ items: [...document.querySelectorAll("#wtFeedList .wt-it")].map((x) => x.textContent), open: document.getElementById("wtFeedT").getAttribute("aria-expanded") }));
        ok(feed.items.length >= 3 && feed.open === "true", `${tag} commentary lines appear (and open as a list)`, feed.items.slice(0, 4));
        // follow: a tap on a player chip in the game frame
        const fr = page.frameLocator("#wtFrame");
        await fr.locator('.pchip[data-seat="2"]').click();
        const fo = await page.evaluate(() => { const el = document.getElementById("wtFollow"); return { shown: !el.hidden, cards: el.querySelectorAll(".wt-rc img").length, name: el.querySelector("b")?.textContent, follow: window.__lab.watch().W.follow, sum: [...el.querySelectorAll(".wt-rc b")].reduce((s, x) => s + Number(x.textContent), 0) }; });
        const handN = await page.evaluate(() => { const W = window.__lab.watch().W, P = W.frames[W.cur].state.players[2]; return Object.values(P.resources).reduce((s, x) => s + x, 0); });
        ok(fo.shown && fo.cards === 5 && fo.follow === 2 && fo.name && fo.sum === handN, `${tag} a tap on a chip follows that bot: its hand face up`, fo);
        await page.waitForTimeout(1200);
        bad = await page.evaluate(LAYOUT);
        ok(bad.length === 0, `${tag} mid-game (commentary open, following): nothing sideways`, bad.slice(0, 4));
        await shot(page, `watch-${w}-${lang}-${pal}-mid.png`);
        // speed: 4x plays faster, and on to the end
        const t0 = await S(page); await page.waitForTimeout(2000); const t1 = await S(page);
        await page.click('#wtSpeed [data-sp="4"]');
        const sp = await page.evaluate(() => ({ st: window.__lab.st.wspeed, on: document.querySelector('#wtSpeed [data-sp="4"]').getAttribute("aria-checked"), sub: document.getElementById("wtSub").textContent }));
        const t2 = await S(page); await page.waitForTimeout(2000); const t3 = await S(page);
        ok(sp.st === 4 && sp.on === "true" && /4×/.test(sp.sub) && t3.cur - t2.cur > t1.cur - t0.cur, `${tag} 4x plays faster`, { x1: t1.cur - t0.cur, x4: t3.cur - t2.cur, sp });
        await page.click("#wtFeedT");
        await page.waitForFunction(() => !document.getElementById("wtEnd").hidden, null, { timeout: 120000 });
        s = await S(page);
        ok(s.done && s.cur === s.n - 1 && s.kind === "end", `${tag} 4x plays the game to the end`, s);
      } else {
        await page.waitForTimeout(1500);
        bad = await page.evaluate(LAYOUT);
        ok(bad.length === 0, `${tag} mid-game: nothing sideways`, bad.slice(0, 4));
        if (lang === "nl") {
          const nl = await page.evaluate(() => ({ head: document.getElementById("wtHead").textContent, feed: window.__lab.watch().W.feed.map((x) => x.text).join(" | ") }));
          ok(/Beurt|Opbouw/.test(nl.head) && /Daar gaan we/.test(nl.feed), `${tag} the theatre speaks Dutch`, nl.head);
        }
        await shot(page, `watch-${w}-${lang}-${pal}-mid.png`);
        await page.click("#wtToEnd");
        await page.waitForFunction(() => !document.getElementById("wtEnd").hidden, null, { timeout: 60000 });
      }
      // the end card
      await page.waitForTimeout(700);
      const end = await page.evaluate(() => { const el = document.getElementById("wtEnd"); return { win: el.querySelector(".wt-ewin b")?.textContent, rows: el.querySelectorAll(".wt-scores li").length, won: el.querySelectorAll(".wt-scores li.won").length, lines: el.querySelectorAll(".wt-graph polyline").length, rematch: !!document.getElementById("wtRematch"), feedWin: window.__lab.watch().W.feed.some((x) => x.cls === "win") }; });
      ok(end.rows === 4 && end.won === 1 && end.lines === 4 && end.rematch && end.feedWin && /wins|wint/.test(end.win), `${tag} end card: winner, final scores, win-chance graph, Rematch`, end);
      bad = await page.evaluate(LAYOUT);
      ok(bad.length === 0, `${tag} end card: nothing sideways`, bad.slice(0, 4));
      if (full) await shot(page, `watch-${w}-${lang}-${pal}-end.png`);
      const g0 = (await S(page)).gen;
      await page.click("#wtRematch");
      await page.waitForFunction((g) => { const W = window.__lab.watch().W; return W.gen > g && W.cur >= 1 && document.getElementById("wtEnd").hidden; }, g0, { timeout: 40000 });
      ok(true, `${tag} Rematch starts a new game`);
      // close: back to the line-up; leaving the page ends the game
      await page.click("#wtClose");
      const closed = await page.evaluate(() => ({ hidden: document.getElementById("wtTheatre").hidden, open: window.__lab.watch().W.open, page: document.body.dataset.page }));
      ok(closed.hidden && !closed.open && closed.page === "watch", `${tag} Close: back to the line-up`, closed);
      await ctx.close();
    }
    // Chaos: four random (quick) bots, all different
    if (!process.env.ONLY_T) {
      const ctx = await ctxOf(412, 923, "en", "light");
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errs.push(`chaos: ${e.message}`));
      await page.goto(`http://localhost:${PORT}/lab.html#watch`);
      await page.waitForFunction(() => window.__lab?.ready && document.querySelector("#labWatchSet .wt-pre"), null, { timeout: 90000 });
      await page.click('[data-pre="chaos"]'); await page.click("#labWatchGo");
      await page.waitForFunction(() => window.__lab.watch().W.cur >= 1, null, { timeout: 40000 });
      const k = await page.evaluate(() => window.__lab.watch().W.keys);
      ok(k.length === 4 && new Set(k).size === 4 && !k.includes("random"), "Chaos: four different random bots", k);
      await page.evaluate(() => { location.hash = "#tournament"; });
      await page.waitForTimeout(400);
      const left = await page.evaluate(() => ({ open: window.__lab.watch().W.open, hidden: document.getElementById("wtTheatre").hidden }));
      ok(!left.open && left.hidden, "leaving the Watch page ends the game", left);
      await ctx.close();
    }
    // ── following a tournament live: Watch live opens the theatre on the running game (joining mid-game), the standings strip, an interstitial
    //    between games (Skip), Next game, Highlights, Hide = Instant for the rest; the results are those of an Instant run with the same seeds ──
    {
      const ctx = await ctxOf(412, 923, "en", "night");
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errs.push(`tourney: ${e.message}`));
      await page.goto(`http://localhost:${PORT}/lab.html#tournament`);
      await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 90000 });
      await page.waitForTimeout(500);
      const RUN = { n: 3, spec: ["expert", "builder", "trader", "shark"], review: false, seed0: 4242 };
      await page.evaluate((o) => { const L = window.__lab; L.st.wspeed = 4; L.st.speed = "watch"; window.__runA = L.runTournament(o).then((r) => r.results.map((x) => [x.keys.join(), x.winner, x.turns, x.vp.join()])); }, RUN);
      await page.waitForSelector("#labWatchLive", { state: "visible", timeout: 30000 });
      await page.waitForTimeout(150);
      await page.click("#labWatchLive");
      await page.waitForFunction(() => { const A = window.__lab.watch(); return A.tOn() && A.W.mode === "tourney" && A.W.cur >= 1 && !document.getElementById("wtTheatre").hidden; }, null, { timeout: 40000 });
      const t1 = await page.evaluate(() => ({ strip: document.getElementById("wtTourT").textContent, speed: window.__lab.st.speed, running: window.__lab.sim.running, kind: window.__lab.watch().W.frames[0]?.kind, live: document.getElementById("labWatchLive")?.textContent }));
      ok(/Game [12] of 3/.test(t1.strip) && t1.speed === "watch" && t1.running, "tournament: Watch live opens the theatre on the running game, with the standings strip", t1);
      let bad = await page.evaluate(LAYOUT);
      ok(bad.length === 0, "tournament theatre: nothing sideways", bad.slice(0, 4));
      await page.click("#wtToEnd");
      await page.waitForFunction(() => !document.getElementById("wtInter").hidden, null, { timeout: 60000 });
      const it = await page.evaluate(() => ({ text: document.getElementById("wtInter").textContent, rows: document.querySelectorAll("#wtInter .wt-scores li").length, strip: document.getElementById("wtTourT").textContent }));
      ok(/Game \d: .* wins|no winner/.test(it.text) && it.rows >= 1 && /Skip/.test(it.text) && /leads|level/.test(it.strip), "tournament: between games the result and the standings, with Skip", it);
      bad = await page.evaluate(LAYOUT);
      ok(bad.length === 0, "tournament interstitial: nothing sideways", bad.slice(0, 4));
      await shot(page, "watch-tourney-412-en-night-between.png");
      const g0 = await page.evaluate(() => window.__lab.watch().T.info.game);
      await page.click("#wtInterGo");
      await page.waitForFunction((g) => { const A = window.__lab.watch(); return A.T.info.game > g && A.W.cur >= 2; }, g0, { timeout: 40000 });
      await page.waitForTimeout(800);
      await shot(page, "watch-tourney-412-en-night-mid.png");
      await page.click("#wtHiBtn");
      const hi = await page.evaluate(() => ({ shown: !document.getElementById("wtHi").hidden, games: document.querySelectorAll("#wtHi .wt-hg").length, text: document.getElementById("wtHi").textContent.slice(0, 160) }));
      ok(hi.shown && hi.games >= 1, "tournament: Highlights list the notable moments per game", hi);
      await page.click("#wtHiX");
      const g1 = await page.evaluate(() => window.__lab.watch().T.info.game);
      if (g1 < 3) {
        await page.click("#wtNextG");
        await page.waitForFunction((g) => { const A = window.__lab.watch(); return !document.getElementById("wtInter").hidden || A.T.info.game > g; }, g1, { timeout: 40000 });
        ok(true, "tournament: Next game skips the rest of the game");
        if (await page.evaluate(() => !document.getElementById("wtInter").hidden)) await page.click("#wtInterGo");
      }
      await page.waitForFunction(() => window.__lab.watch().W.cur >= 1 || !window.__lab.sim.running, null, { timeout: 40000 });
      if (await page.evaluate(() => window.__lab.watch().tOn())) {
        await page.click("#wtClose");
        const hid = await page.evaluate(() => ({ hidden: document.getElementById("wtTheatre").hidden, speed: window.__lab.st.speed, on: window.__lab.watch().tOn() }));
        ok(hid.hidden && hid.speed === "instant" && !hid.on, "tournament: Hide stops watching (Instant for the rest), the run goes on", hid);
      }
      const A = await page.evaluate(() => window.__runA);
      const B = await page.evaluate((o) => { const L = window.__lab; L.st.speed = "instant"; return L.runTournament(o).then((r) => r.results.map((x) => [x.keys.join(), x.winner, x.turns, x.vp.join()])); }, RUN);
      ok(A.length === 3 && JSON.stringify(A) === JSON.stringify(B), "tournament: watching never changes the results (same games as Instant, same seeds)", { A, B });
      await ctx.close();
    }
  } catch (e) { ok(false, "test crashed", String(e && e.stack || e).slice(0, 600)); }
  ok(errs.length === 0, "no page errors", errs.slice(0, 5));
  await browser.close();
  srv.kill();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
