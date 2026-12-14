// w56 Why a bot says no to your trade offer: a guarded one-line bubble under each declining bot in the trade sheet.
//   node tests/serve.mjs ROOT 9400 &   node tests/tradewhy-w56.js 9400        (SHOTS=dir: screenshots 360 NL light + 412 EN dark)
// Checks, per size (360x780, 412x923) x language (nl, en) x theme (light, dark):
//   - decisions unchanged: _aiTradeWhy is null exactly when aiEvaluateTrade says yes (every bot, a sweep of small offers)
//   - guarded: "notEnough" only when the public card tracker proves the bot holds the asked cards; the same deal with an unknown hand says
//     "spare" (one line for "has none" and "needs it"); a bot without the card never says "not enough"; every shown line is one of the six fixed lines
//   - ahead (a leader near the win, public points) comes first for every bot that deals; a bot that never deals with players says so
//   - the sheet: one bubble per declining bot, in the right language (aria-label too), >= 12px, inside its column and the screen, no line
//     clamped away, no sideways scroll, readable contrast (>= 4.5) in light and dark; no console errors
//   - the user's case: 3 Lumber + 1 Brick + 1 Wool for 1 Grain, every bot's answer and reason printed
const { chromium } = require("playwright");
const port = +process.argv[2] || 9400, SH = process.env.SHOTS || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const LINES = {
  en: { spare: "Can't spare that", ahead: "You're too far ahead", notEnough: "Not enough for me", noUse: "No use to me", noDeals: "I don't trade", notNow: "Not right now" },
  nl: { spare: "Kan ik niet missen", ahead: "Jij staat te ver voor", notEnough: "Te weinig voor mij", noUse: "Heb ik niks aan", noDeals: "Ik ruil niet", notNow: "Nu even niet" },
};

async function run(browser, { w, h, lang, theme }) {
  const tag = `${w} ${lang} ${theme}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|404/.test(m.text())) errors.push("console: " + m.text().slice(0, 200)); });
  await page.addInitScript(({ lang, theme }) => {
    localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1");
    localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", lang); localStorage.setItem("colonist.theme", "A");
    localStorage.setItem("colonist.palette", theme === "dark" ? "night" : "light"); localStorage.setItem("colonist.paletteAuto", "off");
    let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, { lang, theme });
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
  const G = (f, a) => page.evaluate(f, a);
  await G(() => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: "classic", map: "balanced", numBots: 3, botStyleMode: "all", allPreset: "intermediate" }); });
  await sleep(1200); await G(() => window.__colonistGame.home?.close?.());
  await page.evaluate(require("./tlib-human.js").humanStepFn);
  for (let t0 = Date.now(); Date.now() - t0 < 60000;) {
    const done = await G(() => { const g = window.__colonistGame; if (!g.setupPhase && g.phase === "pre_roll" && g.currentPlayer?.isHuman) return true; if (g.currentPlayer?.isHuman && g.setupPhase) window.__humanStep({ sloppy: 0 }); return false; });
    if (done) break; await sleep(120);
  }
  await G(() => { const g = window.__colonistGame; g.rollDice = () => ({ total: 8, d1: 4, d2: 4 }); g.handleHumanRoll(); }); await sleep(1500);
  ok(await G(() => window.__colonistGame.phase === "main"), `${tag}: in the main phase`);

  // ── logic (in-page; nothing is traded) ──
  const L = await G(() => {
    const g = window.__colonistGame, me = g.players[0], K = ["wood", "brick", "sheep", "wheat", "ore"], bots = g.players.filter((p) => !p.isHuman);
    const E = () => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });
    const out = { mismatch: [], leak: [], seen: {}, noCardNotEnough: 0, n: 0 };
    const realPH = g._publicHand.bind(g);
    const fullPH = (p) => ({ known: { ...p.resources }, unknown: 0 }), nonePH = (p) => ({ known: E(), unknown: K.reduce((a, r) => a + p.resources[r], 0) });
    const keep = bots.map((b) => ({ ...b.resources }));
    // a sweep: each bot's hand set to a few shapes, offers of 1-2 of one card for 1-2 of another
    const hands = [{ wood: 1, brick: 1, sheep: 1, wheat: 1, ore: 1 }, { wood: 0, brick: 2, sheep: 0, wheat: 2, ore: 3 }, { wood: 3, brick: 0, sheep: 2, wheat: 0, ore: 1 }, { wood: 0, brick: 0, sheep: 0, wheat: 4, ore: 0 }];
    for (const b of bots) for (const hd of hands) {
      Object.assign(b.resources, hd);
      for (const gv of K) for (const wn of K) { if (gv === wn) continue; for (const ng of [1, 2, 3]) for (const nw of [1, 2]) {
        const give = E(), want = E(); give[gv] = ng; want[wn] = nw; out.n++;
        const yes = g.aiEvaluateTrade(b, give, want, me);
        g._publicHand = fullPH; const rFull = g._aiTradeWhy(b, give, want, me);
        g._publicHand = nonePH; const rNone = g._aiTradeWhy(b, give, want, me);
        g._publicHand = realPH;
        if (yes !== (rFull === null)) out.mismatch.push([b.id, give, want, yes, rFull]);
        out.seen[rFull] = (out.seen[rFull] || 0) + 1;
        if (rFull === "notEnough" ? rNone !== "spare" : rNone !== rFull) out.leak.push([b.id, gv, ng, wn, nw, rFull, rNone]);
        if (b.resources[wn] < nw && rFull === "notEnough") out.noCardNotEnough++;
      } }
    }
    bots.forEach((b, i) => Object.assign(b.resources, keep[i]));
    // ahead: a leader near the win (public points) hears it from every bot that deals
    const H = g._aiHelpsLeader; g._aiHelpsLeader = (p) => p === me || H.call(g, p);
    const give = E(), want = E(); give.wood = 1; want.ore = 1;
    out.ahead = bots.map((b) => g._aiTradeWhy(b, give, want, me));
    out.aheadYes = bots.map((b) => g.aiEvaluateTrade(b, give, want, me));
    g._aiHelpsLeader = H;
    // a bot that never deals with players
    const s0 = bots[0].strategy; bots[0].strategy = { ...s0, trading: "conservative" };
    out.noDeals = g._aiTradeWhy(bots[0], give, want, me); bots[0].strategy = s0;
    return out;
  });
  ok(L.mismatch.length === 0, `${tag}: a reason exactly when the bot says no (${L.n} deals)`, L.mismatch.slice(0, 3));
  ok(L.leak.length === 0, `${tag}: guarded: an unknown hand only turns "not enough" into "can't spare", nothing else changes`, L.leak.slice(0, 3));
  ok(L.noCardNotEnough === 0, `${tag}: a bot without the card never says "not enough"`);
  ok(Object.keys(L.seen).every((k) => k === "null" || k in LINES.en), `${tag}: only the six fixed lines`, L.seen);
  ok(["spare", "noUse", "notEnough"].every((k) => L.seen[k] > 0), `${tag}: the sweep sees spare, noUse and notEnough`, L.seen);
  ok(L.ahead.every((r) => r === "ahead") && L.aheadYes.every((y) => !y), `${tag}: a leader near the win hears "too far ahead" from every bot`, L.ahead);
  ok(L.noDeals === "noDeals", `${tag}: a bot that never deals with players says so`, L.noDeals);

  // ── the sheet: the user's case (3 Lumber + 1 Brick + 1 Wool for 1 Grain) ──
  const offer = async (give, want, prep = null) => {
    await G(({ give, want, prep }) => {
      const g = window.__colonistGame, me = g.players[0], K = ["wood", "brick", "sheep", "wheat", "ore"];
      K.forEach((k) => { g.bank[k] += me.resources[k]; me.resources[k] = 0; }); Object.assign(me.resources, give); K.forEach((k) => { g.bank[k] -= me.resources[k]; });
      if (prep) new Function("g", prep)(g);
      g.closeTradeModal(); g.openTradeModal(); Object.assign(g.tradeOffer, give); Object.assign(g.tradeRequest, want); g._refreshTradeGrids(); g.render(); g.handleHumanPlayerTrade();
    }, { give, want, prep });
    await sleep(900);
    await G(() => document.querySelector("#tradePlayers")?.scrollIntoView({ block: "center" })); await sleep(300);
    return G(() => {
      const g = window.__colonistGame, me = g.players[0], ans = g._tradeAnswers;
      const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
      const bgOf = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return "rgb(255,255,255)"; };
      const vw = document.documentElement.clientWidth;
      return {
        answers: ans ? ans.responses.map((x) => ({ id: x.player.id, name: x.player.name, accepts: x.accepts, why: x.why, verdict: g._aiTradeVerdict(x.player, ans.offer, ans.request, me).why, hasGrain: x.player.resources.wheat, cards: Object.values(x.player.resources).reduce((a, b) => a + b, 0) })) : null,
        hint: document.querySelector("#tradeHint")?.textContent, counter: ans?.counter ? ans.counter.player.id : null, meVP: me.publicVictoryPoints, vps: g.players.map((p) => p.publicVictoryPoints),
        scroll: document.documentElement.scrollWidth - vw,
        tps: [...document.querySelectorAll("#tradePlayerRow .tp")].map((b) => {
          const s = b.querySelector(".tp-why"), r = b.getBoundingClientRect(), q = s?.getBoundingClientRect(), inner = s?.firstElementChild, cs = s && getComputedStyle(s);
          const L1 = s && lum(cs.color), L2 = s && lum(bgOf(s));
          return { id: +b.dataset.partner, cls: b.className, aria: b.getAttribute("aria-label"), text: s?.textContent || null, fs: s ? parseFloat(cs.fontSize) : null,
            inCol: !s || (q.left >= r.left - 1 && q.right <= r.right + 1), inScreen: !s || (q.left >= 0 && q.right <= vw), clamped: !!inner && inner.scrollHeight > inner.clientHeight + 2,
            contrast: s ? (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05) : null, opacity: s ? +getComputedStyle(s).opacity : null };
        }),
      };
    });
  };
  const S = await offer({ wood: 3, brick: 1, sheep: 1 }, { wheat: 1 });
  if (w === 360 && lang === "nl") console.log("user's case (3 Lumber + 1 Brick + 1 Wool for 1 Grain):", JSON.stringify({ answers: S.answers, counter: S.counter, vps: S.vps }));
  const checkSheet = (S, what) => {
    const no = S.answers.filter((a) => !a.accepts && a.id !== S.counter);
    ok(S.answers && S.tps.length === 3, `${tag} ${what}: three bots answered`, S.hint);
    if (!S.answers) return;
    for (const a of S.answers) {
      const tp = S.tps.find((t) => t.id === a.id);
      if (a.accepts || a.id === S.counter) { ok(!tp.text, `${tag} ${what}: ${a.name} says yes / counters: no bubble`); continue; }
      ok(tp.text === LINES[lang][a.why], `${tag} ${what}: ${a.name}'s bubble is the ${lang} line for "${a.why}"`, [tp.text]);
      ok(tp.aria && tp.aria.toLowerCase().includes(LINES[lang][a.why].toLowerCase()), `${tag} ${what}: ${a.name}'s aria-label carries the reason`, tp.aria);
      if (lang === "nl") ok(!/declines|Can't|No use|Not enough|too far/.test(tp.aria), `${tag} ${what}: aria-label all Dutch`, tp.aria);
      ok(tp.fs >= 12, `${tag} ${what}: bubble text >= 12px`, tp.fs);
      ok(tp.inCol && tp.inScreen, `${tag} ${what}: bubble inside its column and the screen`);
      ok(!tp.clamped, `${tag} ${what}: bubble not cut`);
      ok(tp.contrast >= 4.5 && tp.opacity === 1, `${tag} ${what}: bubble readable (contrast ${tp.contrast?.toFixed(1)})`);
    }
    ok(no.length === 0 || S.tps.filter((t) => t.text).length === no.length, `${tag} ${what}: one bubble per declining bot`);
    ok(S.scroll <= 0, `${tag} ${what}: no sideways scroll`, S.scroll);
  };
  checkSheet(S, "user's case");
  if (SH && ((w === 360 && lang === "nl" && theme === "light") || (w === 412 && lang === "en" && theme === "dark"))) {
    await page.screenshot({ path: `${SH}/${w}-${lang}-${theme}-users-case.png` });
  }
  // a mixed table: one bot never deals, one has no Grain, one is left as it is
  const M = await offer({ wood: 1 }, { wheat: 1 }, `const b = g.players.filter((p) => !p.isHuman); window.__s0 = b[2].strategy; b[2].strategy = { ...b[2].strategy, trading: "conservative" }; g.bank.wheat += b[1].resources.wheat; b[1].resources.wheat = 0;`);
  checkSheet(M, "mixed");
  ok(M.answers.find((a) => a.id === M.tps[2].id)?.why === "noDeals", `${tag} mixed: the non-dealer says so`);
  const nb = M.answers[1]; ok(nb.why !== "notEnough" && !nb.accepts, `${tag} mixed: the bot with no Grain declines, guarded (${nb.why})`);
  if (SH && ((w === 360 && lang === "nl" && theme === "light") || (w === 412 && lang === "en" && theme === "dark"))) {
    await page.screenshot({ path: `${SH}/${w}-${lang}-${theme}-mixed.png` });
    await page.locator("#tradePlayers").screenshot({ path: `${SH}/${w}-${lang}-${theme}-mixed-row.png` }).catch(() => {});
  }
  await G(() => { const g = window.__colonistGame; const b = g.players.filter((p) => !p.isHuman); b[2].strategy = window.__s0; });
  // ahead: everyone who deals says so
  const A = await offer({ wood: 1 }, { ore: 1 }, `const H = g._aiHelpsLeader; g._aiHelpsLeader = (p) => p === g.players[0] || H.call(g, p);`);
  checkSheet(A, "ahead");
  ok(A.answers.every((a) => a.why === "ahead"), `${tag} ahead: every bot says "too far ahead"`, A.answers.map((a) => a.why));
  if (SH && w === 412 && lang === "en" && theme === "dark") await page.screenshot({ path: `${SH}/${w}-${lang}-${theme}-ahead.png` });
  ok(errors.length === 0, `${tag}: no console errors`, errors.slice(0, 3));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const combos = process.env.QUICK ? [{ w: 360, h: 780, lang: "nl", theme: "light" }]
    : [{ w: 360, h: 780, lang: "nl", theme: "light" }, { w: 360, h: 780, lang: "en", theme: "dark" }, { w: 412, h: 923, lang: "en", theme: "dark" }, { w: 412, h: 923, lang: "nl", theme: "light" }];
  for (const c of combos) { try { await run(browser, c); } catch (e) { ok(false, `${c.w} ${c.lang} ${c.theme}: run`, String(e.stack || e).slice(0, 400)); } }
  await browser.close();
  console.log(`tradewhy-w56: ${total - fails}/${total} ok${fails ? `, ${fails} FAILED` : ""}`);
  process.exit(fails ? 1 : 0);
})();
