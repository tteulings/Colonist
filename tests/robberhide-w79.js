// w79 the robber shows no hidden cards. User report: "je krijgt te zien wat iemand heeft bij de rover" (at the robber you see what someone holds).
//  1. A steal between two bots: the log line and its toast say WHO stole from whom, never WHICH card (at a real table nobody else sees it).
//     The human's own steals keep the card: "You stole 1 Ore from X." / "X stole 1 Wool from You." (the human saw it change hands).
//  2. "Steal from…" (both pickers: after the tile, and the 3+ victims tray): portrait, name, card COUNT and points, no resource icons and no
//     resource names in the text or the aria-label (before w79: chips from the public tracker, "2 lumber, 1 grain, 1 unknown").
//  3. Played game: no log line names the card of a steal between two bots.
//   node tests/robberhide-w79.js PORT      (server: node tests/serve.mjs ROOT PORT)   env SHOTS=dir writes the screenshots (360x780 nl light)
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node-tools/node_modules/playwright"); } })();
const fs = require("fs"); const path = require("path");
const { humanStepFn } = require("./tlib-human.js");
const port = +process.argv[2] || 9192, SHOTS = process.env.SHOTS || "";
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RES_WORDS = /\b(lumber|brick|wool|grain|ore|hout|baksteen|wol|graan|erts|unknown|onbekend)\b/i;

async function openGame(browser, { lang, palette, w, h }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(({ lang, palette }) => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1");
    localStorage.setItem("colonist.theme", "A"); localStorage.setItem("colonist.palette", palette); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_lang", lang); localStorage.setItem("colonist.chipHint", "1");
    let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, { lang, palette });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
  await page.locator(".hm-start").waitFor({ timeout: 10000 });
  await page.locator(".hm-start").tap();
  await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
  await page.evaluate(humanStepFn);
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => { const g = window.__colonistGame; return !g.setupPhase && g.currentPlayer?.isHuman; })) break; await page.evaluate(() => window.__humanStep()); await sleep(40); }
  await sleep(300);
  return { ctx, page, errors };
}

/** In-page: give B and C public cards, then C steals from B (two bots) and returns the log line + toast; then the human steals and is robbed. */
const STEALS = () => {
  const g = window.__colonistGame, me = g.players.find((p) => p.isHuman), [A, B, C] = g.players.filter((p) => !p.isHuman);
  const R = ["wood", "brick", "sheep", "wheat", "ore"];
  g.players.forEach((p) => R.forEach((r) => { g.bank[r] += p.resources[r]; p.resources[r] = 0; }));
  g.takeFromBank(A, "wood", 2); g.takeFromBank(A, "wheat", 1); g.takeFromBank(B, "ore", 3); g.takeFromBank(B, "brick", 1); g.takeFromBank(C, "sheep", 2);
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const last = () => g.logEntries[g.logEntries.length - 1]?.text || "";
  const toast = () => { const t = [...document.querySelectorAll(".toast")].pop(); return t ? { text: t.textContent, html: t.innerHTML } : null; };
  g._doSteal(C, B.id); const bot = { log: last(), toast: toast(), cReal: { ...C.resources } };
  g.takeFromBank(me, "sheep", 1);
  g._doSteal(me, A.id); const mine = { log: last() };
  g._doSteal(B, me.id); const robbed = { log: last() };
  window.__ids = [A.id, B.id, C.id];
  return { bot, mine, robbed, names: { A: A.name, B: B.name, C: C.name } };
};

async function showPicker(page, mode) {
  await page.evaluate((mode) => {
    const g = window.__colonistGame, cur = g.currentPlayer, ids = window.__ids;
    if (mode === "victims") { g.robberVictimOptions = ids; g.render(); return; }
    g.robberVictimOptions = []; g.pendingAction = "robber";
    g._stealVictims = () => ids;
    const hexId = g._legalRobberHexes(cur).map((h) => h.id).find((id) => id !== g.robberHexId);
    g.confirmBuild = { type: "robber", id: hexId, victim: null }; g.render();
  }, mode);
  await sleep(300);
}

const READ = () => {
  const g = window.__colonistGame; const out = {};
  document.querySelectorAll("[data-steal],[data-victim]").forEach((b) => {
    const id = +(b.dataset.steal ?? b.dataset.victim);
    out[id] = { chips: b.querySelectorAll(".vh, .vr, [data-res]").length, text: b.textContent.replace(/\s+/g, " ").trim(), aria: b.getAttribute("aria-label") || "",
      cards: g.players[id].resources ? Object.values(g.players[id].resources).reduce((a, x) => a + x, 0) : -1, over: b.scrollWidth > b.clientWidth + 1 };
  });
  return { picks: out, pageOver: document.documentElement.scrollWidth > innerWidth + 1 };
};

(async () => {
  const browser = await chromium.launch();
  for (const cfg of [{ lang: "nl", palette: "light", w: 360, h: 780, shot: "360x780-nl-light" }, { lang: "en", palette: "night", w: 412, h: 923, shot: "412x923-en-dark" }]) {
    const tag = `${cfg.lang}/${cfg.palette}/${cfg.w}`;
    const { page, errors } = await openGame(browser, cfg);
    const S = await page.evaluate(STEALS);
    ok(/stole a card from/.test(S.bot.log) && !RES_WORDS.test(S.bot.log), `${tag}: a steal between two bots: the log says who, not which card`, S.bot.log);
    ok(!!S.bot.toast && !RES_WORDS.test(S.bot.toast.text) && !/data-res=|res-(wood|brick|sheep|wheat|ore)|\/(wood|brick|sheep|wheat|ore)\.(svg|png)/.test(S.bot.toast.html), `${tag}: its toast names no card (no word, no icon)`, S.bot.toast?.text);
    ok(/^You stole 1 \w+ from /.test(S.mine.log), `${tag}: the human's own steal keeps the card`, S.mine.log);
    ok(/ stole 1 \w+ from You\.$/.test(S.robbed.log), `${tag}: a steal from the human keeps the card`, S.robbed.log);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.evaluate(() => { const g = window.__colonistGame, [A, B, C] = g.players.filter((p) => !p.isHuman); document.querySelectorAll(".toast").forEach((t) => t.remove()); g.takeFromBank(B, "ore", 1); g._doSteal(C, B.id); }); await sleep(250); await page.screenshot({ path: path.join(SHOTS, `w79-${cfg.shot}-botsteal-toast.png`) }); }
    for (const mode of ["victims", "robber"]) {
      await showPicker(page, mode);
      const R = await page.evaluate(READ); const ids = Object.keys(R.picks);
      ok(ids.length === 3, `${tag} ${mode}: 3 victim buttons`, ids.length);
      for (const id of ids) {
        const p = R.picks[id];
        ok(p.chips === 0, `${tag} ${mode}: seat ${id} no resource chips`, p.chips);
        ok(!RES_WORDS.test(p.text) && !RES_WORDS.test(p.aria), `${tag} ${mode}: seat ${id} no resource names in text / aria`, { text: p.text, aria: p.aria });
        ok(new RegExp(`(^|\\D)${p.cards}(\\D|$)`).test(p.text) /* w86 a phone shows the number with a card icon */ && new RegExp(`(^|\\D)${p.cards} (cards?|kaarten|kaart)\\b`).test(p.aria), `${tag} ${mode}: seat ${id} shows its card count (${p.cards})`, { text: p.text, aria: p.aria });
        ok(!p.over, `${tag} ${mode}: seat ${id} no overflow`);
      }
      ok(!R.pageOver, `${tag} ${mode}: no horizontal page scroll`);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `w79-${cfg.shot}-${mode}.png`) });
    }
    await page.evaluate(() => { const g = window.__colonistGame; g.robberVictimOptions = []; g.confirmBuild = null; g.render(); });
    ok(errors.length === 0, `${tag}: no page errors`, errors.slice(0, 2));
    await ctx_close(page);
  }
  // 3. a played game (all-bot autoplay, the human seat played by a bot): no log line names the card of a steal between two bots
  {
    const { page, errors } = await openGame(browser, { lang: "en", palette: "light", w: 412, h: 923 });
    await page.evaluate(() => {
      const g = window.__colonistGame; window.__w79 = { bot: 0, named: [], hum: 0 };
      g.events.on("w79chk", (e) => { if (e.type !== "stole") return; const both = !g.players[e.seat].isHuman && !g.players[e.victim].isHuman; if (both) window.__w79.bot++; else window.__w79.hum++;
        setTimeout(() => { const t = g.logEntries[g.logEntries.length - 1]?.text || ""; if (both && / stole 1 \w+ from /.test(t)) window.__w79.named.push(t); }, 0); });
      g.startAutoplay();
    });
    const t0 = Date.now();
    while (Date.now() - t0 < 150000) { const d = await page.evaluate(() => ({ b: window.__w79.bot, w: !!window.__colonistGame.winner })); if (d.w || d.b >= 4) break; await sleep(500); }
    const W = await page.evaluate(() => { window.__colonistGame.stopAutoplay(); return window.__w79; });
    ok(W.bot >= 1 && W.named.length === 0, "played game: steals between bots never name the card in the log", { botSteals: W.bot, humanSteals: W.hum, named: W.named.slice(0, 3) });
    ok(errors.length === 0, "played game: no page errors", errors.slice(0, 2));
    await ctx_close(page);
  }
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok"); process.exit(fails ? 1 : 0);
})();
async function ctx_close(page) { await page.context().close(); }
