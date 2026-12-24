// w89 The counter-offer: an offer card (Classic, Rush, pass & play) has a third button that opens the trade sheet, addressed to that one player.
//   node tests/counter-w89.js [PORT=9772]     env ONLY=classic|rush|hotseat|look   W=320|360|412 (part look)   SHOTS=dir      (serves the repo itself)
// Checks: the sheet is filled in from your side; Back keeps the offer and its clock; the bot answers exactly as aiEvaluateTrade does; a card the bot
// does not hold gets the same no as any other; one counter-offer per offer; the first offer stays after a no; both hands and the bank add up; the log;
// Rush's queue and clock; a person's counter-offer on one phone; sizes and languages; keyboard only.
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node-tools/node_modules/playwright"); } })();
const { humanStepFn } = require("./tlib-human.js"); const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), PORT = +process.argv[2] || 9772, ONLY = process.env.ONLY || "", SHOTS = process.env.SHOTS || "", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mime = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".mjs": "application/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; fs.readFile(path.join(ROOT, u), (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": mime[path.extname(u)] || "application/octet-stream" }); r.end(d); }); }).listen(PORT);
let bad = 0, n = 0; const ok = (c, m, x) => { n++; if (!c) bad++; console.log(`${c ? "ok  " : "FAIL"} ${m}${!c || x === undefined ? (x === undefined ? "" : "  " + JSON.stringify(x)) : ""}`); };
const want = (k) => !ONLY || ONLY === k;

async function open(b, { w = 360, h = 780, lang = "en", pal = "light", ts = "compact", mode = "classic", people = 1 } = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  await c.addInitScript((o) => { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, { colonist_sound: "off", colonist_lang: lang, "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.chipHint": "1" });
  const p = await c.newPage(), G = (f, a) => p.evaluate(f, a); p.errs = []; p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(`http://localhost:${PORT}/`); await p.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 60000 });
  await G(({ ts, mode }) => { document.documentElement.dataset.textsize = ts; const g = window.__colonistGame; g.startNewGame({ mode, board: "classic", map: "balanced", numBots: 3, botStyleMode: "all", allPreset: "intermediate" }); g.home?.close?.(); }, { ts, mode });
  await p.evaluate(humanStepFn); for (let i = 0; i < 400; i++) { if (await G(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; if (g.currentPlayer?.isHuman) window.__humanStep({ sloppy: 0 }); return false; })) break; await sleep(100); }
  // the table stands still in Blaauw's turn; every case lays out its own hands
  await G(({ mode, people }) => { const g = window.__colonistGame; g._aiHeld = () => mode !== "rush" || !!window.__hold; window.__hold = true; g._timers?.forEach?.((t) => clearTimeout(t));
    if (people > 1) { g.players[1].isHuman = true; g.hotseat = true; g.viewerId = 0; g._hsLastAck = 0; }
    if (mode !== "rush") { g.currentPlayerIndex = people > 1 ? 0 : 1; g.phase = "main"; }
    const R = ["wood", "brick", "sheep", "wheat", "ore"], H = (a) => Object.fromEntries(R.map((r, i) => [r, a[i]]));
    window.__t = { R, H, sum: () => R.map((r) => g.players[0].resources[r] + g.players[1].resources[r]).join(),
      offer: (me, bot, give, get) => { g._counter && g.closeTradeModal(); g.pendingIncomingTrade = null; g.players[0].resources = H(me); g.players[1].resources = H(bot); g._offerTapBlockUntil = 0; g._offerAnsweredAt = 0; window.__res = "open";
        if (g.rush) { g.rush.offers = []; g.rush.offeredBy = []; g.rush.declined = []; g.rush.ready = []; g._rushOfferToHuman(g.players[1], H(give), H(get)); } else g.showIncomingTrade(g.players[1], H(give), H(get), g.players[0]).then((x) => { window.__res = x; }); g.render(); },
      state: () => ({ me: R.map((r) => g.players[0].resources[r]).join(), bot: R.map((r) => g.players[1].resources[r]).join(), card: document.querySelector(".rush-offer")?.innerText.replace(/\s+/g, " ") || "", counter: !!document.querySelector(".rush-offer-counter"), sheet: g.tradeModal.style.display !== "none", log: g.logEntries.slice(-3).map((l) => l.text), hidden: g.rushOffersEl.classList.contains("yield") }),
      deal: (give, get) => { g.tradeOffer = H(give); g.tradeRequest = H(get); g._refreshTradeGrids(); } }; g.render(); }, { mode, people });
  await sleep(300);
  return { c, p, G };
}
const ME = [2, 1, 3, 1, 0], BOT = [0, 1, 0, 2, 2], ORE = [0, 0, 0, 0, 1], WOOD = [1, 0, 0, 0, 0], SHEEP = [0, 0, 1, 0, 0];
// how tall is the same card without the counter button (and its tighter layout)?
const BARE = () => { const g = window.__colonistGame, c = document.querySelector(".rush-offer"); c.classList.remove("can-counter", "full"); c.querySelector(".rush-offer-counter").remove(); const h = Math.round(c.getBoundingClientRect().height); g._lastOffersKey = null; g._renderRushOffers(); return h; };
// the offer card: are the buttons apart, whole and at least 44 px, and does nothing run under them?
const MEASURE = () => { const R = (e) => e.getBoundingClientRect(), card = R(document.querySelector(".rush-offer")), bs = [...document.querySelectorAll(".rush-offer button")].map((e) => { const { left, right, top, bottom } = R(e); return { left, right, top, bottom, hide: e.classList.contains("rush-offer-hide") }; }), d = document.querySelector(".rush-offer-deal"), kids = [...d.querySelectorAll(".oc, .ol, .owarn")].map(R); const over = (a, z) => a.left < z.right - 1 && z.left < a.right - 1 && a.top < z.bottom - 1 && z.top < a.bottom - 1; const k = R(document.querySelector(".rush-offer-counter")); return { h: Math.round(card.height), k: [k.width, k.height], over: bs.some((x, i) => bs.some((y, j) => j > i && over(x, y)) || kids.some((y, i) => kids.some((z, j) => j > i && over(y, z))) || (!x.hide && kids.some((y) => over(x, y)))), out: bs.some((x) => x.right > card.right || x.bottom > card.bottom + 1), sx: document.documentElement.scrollWidth - innerWidth }; };
const state = (G) => G(() => window.__t.state());

(async () => { const b = await chromium.launch(); try {
  for (const mode of ["classic", "rush"]) if (want(mode)) {
    const { c, p, G } = await open(b, { mode }), T = `${mode}:`;
    const lay = (a = {}) => G((a) => window.__t.offer(a.me, a.bot, a.give, a.get), { me: ME, bot: BOT, give: ORE, get: WOOD, ...a });
    await lay(); await sleep(300); let s = await state(G); ok(s.counter, `${T} the card has a Counter button`, s.card);
    // the sheet, filled in from your side
    await p.locator(".rush-offer-counter").tap(); await sleep(300); s = await state(G);
    const sh = await G(() => { const g = window.__colonistGame, m = g.tradeModal; return { give: { ...g.tradeOffer }, get: { ...g.tradeRequest }, txt: m.innerText.replace(/\s+/g, " "), dis: g.tradeProposalBtn.disabled, players: getComputedStyle(m.querySelector("#tradePlayers")).display, label: m.getAttribute("aria-label"), focus: m.contains(document.activeElement) }; });
    ok(s.sheet && s.hidden && sh.give.wood === 1 && sh.get.ore === 1, `${T} the sheet opens with the offer from your side`, sh);
    ok(/Counter-offer to Blaauw/.test(sh.txt) && /change it first/.test(sh.txt) && sh.players === "none" && !/bank/i.test(sh.txt) && sh.label === "Counter-offer to Blaauw" && sh.focus, `${T} it is addressed to that one player, without the bank`, sh);
    ok(sh.dis, `${T} the same deal cannot be sent back`);
    // the clock stands still, Back keeps the offer
    const clock = () => G(() => { const g = window.__colonistGame; return g.rush ? g.rush.offers[0]?.expiresAt - g.rush.clockMs : g.pendingIncomingTrade?.left; });
    if (mode === "rush") await G(() => { window.__hold = false; window.__colonistGame._rushLoop(); });
    const t0 = await clock(), r0 = await G(() => window.__colonistGame.rush?.remainingMs); await sleep(1500); const t1 = await clock(), r1 = await G(() => window.__colonistGame.rush?.remainingMs);
    ok(Math.abs(t0 - t1) < 260, `${T} the offer's clock stands still while you write`, [t0, t1]);
    if (mode === "rush") { ok(r0 - r1 > 900, "rush: the dice clock goes on", [r0, r1]); await G(() => { window.__hold = true; }); }
    await p.locator("#tradeExecuteBtn").tap(); await sleep(250); s = await state(G); ok(!s.sheet && s.counter && !s.hidden && s.me === ME.join(), `${T} Back brings the offer back untouched`, s);
    await sleep(500); await p.locator(".rush-offer-counter").tap(); await sleep(250); await p.locator("#tradeModalClose").tap(); await sleep(250); s = await state(G); ok(!s.sheet && s.counter, `${T} the close button goes back too`, s);
    // honest answers: every small deal, compared with the bot's own judgement; what it cannot pay looks the same as any other no
    const deals = await G(async ({ ME, BOT, ORE, WOOD }) => { const g = window.__colonistGame, t = window.__t, out = { yes: 0, no: 0, short: 0, wrong: [], texts: new Set(), logs: new Set(), sum: [] };
      const one = (i, k = 1) => [0, 1, 2, 3, 4].map((x) => (x === i ? k : 0));
      for (let gi = 0; gi < 5; gi++) for (let ge = 0; ge < 5; ge++) for (const [a, z] of [[1, 1], [2, 1], [1, 2]]) {
        if (gi === ge || ME[gi] < a || (gi === 0 && ge === 4 && a === 1 && z === 1)) continue;
        t.offer(ME, BOT, ORE, WOOD); const id = g.rush ? g.rush.offers[0].id : g.pendingIncomingTrade.id; g._openCounter(id); t.deal(one(gi, a), one(ge, z));
        const holds = BOT[ge] >= z, exp = holds && g.aiEvaluateTrade(g.players[1], t.H(one(gi, a)), t.H(one(ge, z)), g.players[0]), before = t.sum();
        g._sendCounter(); await null; const s = t.state(), traded = s.me !== ME.join();
        if (traded !== exp || t.sum() !== before) out.wrong.push([gi, ge, a, z, exp, traded]);
        if (traded) { out.yes++; if (s.card || s.sheet) out.wrong.push(["card left", gi, ge]); } else { holds ? out.no++ : out.short++; out.texts.add(s.card + "|" + s.counter + "|" + s.sheet); out.logs.add(s.log[s.log.length - 1]); }
        const again = g.api.isLegal({ actor: 0, type: "respondTrade", offer: id, answer: "counter", give: { sheep: 1 }, want: { ore: 1 } }); if (again.ok) out.wrong.push(["second counter legal", gi, ge]);
      } out.texts = [...out.texts]; out.logs = [...out.logs]; return out; }, { ME, BOT, ORE, WOOD });
    ok(!deals.wrong.length && deals.no > 0 && deals.short > 0, `${T} the bot answers as it judges any deal, hands add up, one counter-offer per offer`, deals);
    ok(deals.yes > 0, `${T} some counter-offers are accepted`, deals);
    ok(deals.texts.length === 1 && deals.logs.length === 1, `${T} every no looks the same, also when the bot lacks the cards`, deals);
    // after a no the first offer can still be taken
    await lay(); await G((d) => { const g = window.__colonistGame; g._openCounter(g.rush ? g.rush.offers[0].id : g.pendingIncomingTrade.id); g.aiEvaluateTrade = () => false; window.__t.deal(d, [0, 0, 0, 0, 1]); }, SHEEP);
    await p.locator("#tradeProposalBtn").tap(); await sleep(600); s = await state(G); ok(!s.counter && /Says no/.test(s.card) && !s.sheet && /said no to your counter-offer/.test(s.log.at(-1)) && /You offer Blaauw 1 Wool for 1 Ore instead/.test(s.log.at(-2)), `${T} a no: the first offer stays, no second counter-offer, the log tells it`, s);
    await p.locator(".rush-offer-accept").tap(); await sleep(400); s = await state(G); ok(s.me === "1,1,3,1,1" && !s.card, `${T} the first offer is still good`, s);
    await G(() => { delete window.__colonistGame.aiEvaluateTrade; });
    // a yes, by real taps
    await lay(); await sleep(200); await G(() => { window.__colonistGame.aiEvaluateTrade = () => true; }); await p.locator(".rush-offer-counter").tap(); await sleep(250); await p.locator("#tradeOfferGrid [data-give=sheep]").tap(); await sleep(150); await p.locator("#tradeOfferGrid [data-give-minus=wood]").tap(); await sleep(150);
    await p.locator("#tradeProposalBtn").tap(); await sleep(400); s = await state(G); ok(s.me === "2,1,2,1,1" && s.bot === "0,1,1,2,1" && !s.card && !s.sheet && s.log.some((l) => /Blaauw accepted your counter-offer: got 1 Ore for 1 Wool/.test(l)), `${T} a yes: the cards change hands at once`, s);
    if (mode === "classic") ok(await G(() => window.__res) === true, "classic: the bot's turn goes on after the deal"); await G(() => { delete window.__colonistGame.aiEvaluateTrade; });
    // no button where it leads nowhere
    const hidden = await G(({ ME, BOT, ORE, WOOD }) => { const g = window.__colonistGame, t = window.__t, src = () => g._counterAllowed(g._counterSource(g.rush ? g.rush.offers[0].id : g.pendingIncomingTrade.id)), out = {}; t.offer(ME, BOT, ORE, WOOD); out.base = src();
      const v = g.players[0].publicVictoryPoints; g.players[0].publicVictoryPoints = g.winPoints - 1; out.leader = src(); g.players[0].publicVictoryPoints = v; const st = g._aiStrat; g._aiStrat = (p) => ({ ...st.call(g, p), trading: "conservative" }); out.shy = src(); g._aiStrat = st; return out; }, { ME, BOT, ORE, WOOD });
    ok(hidden.base && !hidden.leader && !hidden.shy, `${T} no button for a leader or with a bot that never deals`, hidden);
    // keyboard only
    await lay(); await sleep(200); await p.focus(".rush-offer-counter"); await p.keyboard.press("Enter"); await sleep(300); ok((await state(G)).sheet, `${T} Enter opens the sheet`); await p.keyboard.press("Escape"); await sleep(300);
    s = await state(G); ok(!s.sheet && s.counter && await G(() => document.activeElement?.classList.contains("rush-offer-counter")), `${T} Escape goes back, the focus returns to Counter`, s);
    // a double tap on Back or on the close button reaches nothing below the sheet
    for (const [sel, name] of [["#tradeExecuteBtn", "Back"], ["#tradeModalClose", "the close button"]]) for (const gap of [40, 60, 150, 250]) {
      await lay(); await sleep(550); const act0 = await G(() => window.__colonistGame.pendingAction || null); await p.locator(".rush-offer-counter").tap(); await sleep(350); const r = await p.locator(sel).boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      await p.touchscreen.tap(x, y); await sleep(gap); await p.touchscreen.tap(x, y); await sleep(300); s = await state(G); const more = await G(() => { const g = window.__colonistGame; return { tray: g.trayMode || null, act: g.pendingAction || null }; });
      ok(!s.sheet && s.counter && !s.hidden && s.me === ME.join() && !more.tray && more.act === act0, `${T} a double tap on ${name} (${gap} ms) opens nothing else`, { s, more }); }
    if (mode === "rush") {
      // the button is only there while it works: not during a 7, a pause or after you are ready
      await lay(); await sleep(300); const shows = async (f) => { await G(f); await G(() => { const g = window.__colonistGame; g._renderRushOffers(); }); return (await state(G)).counter; };
      const dead = { base: await shows(() => {}), ready: await shows(() => { window.__colonistGame.rush.ready.push(0); }), again: await shows(() => { window.__colonistGame.rush.ready = []; }), pause: await shows(() => { window.__colonistGame.rush.paused = true; }), after: await shows(() => { window.__colonistGame.rush.paused = false; }) };
      ok(dead.base && !dead.ready && dead.again && !dead.pause && dead.after, "rush: no Counter button while you are ready or the game pauses, and it comes back", dead);
      await lay(); await sleep(500); await p.locator(".primary-slot button:visible").first().tap(); await sleep(400); s = await state(G); ok(!s.card && !s.counter && await G(() => window.__colonistGame.rush.ready.includes(0)), "rush: a real tap on Roll now takes the offers away, no Counter button is left", s); await G(() => { window.__colonistGame.rush.ready = []; }); await lay();
      await G(() => { const g = window.__colonistGame; g._openCounter(g.rush.offers[0].id); g.players[2].resources = window.__t.H([1, 1, 1, 1, 1]); g._rushOfferToHuman(g.players[2], window.__t.H([0, 0, 0, 1, 0]), window.__t.H([0, 0, 1, 0, 0])); }); await sleep(200);
      ok(await G(() => { const g = window.__colonistGame; return g.rush.offers.length === 2 && !!g._counter && !g.rush.offers[1].armed; }), "rush: a second offer waits behind it, its clock not started");
      await G(() => { const g = window.__colonistGame; g.players[1].resources.ore = 0; g._renderRushOffers(); }); await sleep(300); s = await state(G); ok(!s.sheet && await G(() => { const g = window.__colonistGame; return !g._counter && g.rush.offers.length === 1 && g.rush.offers[0].fromId === 2 && g.rush.offers[0].armed; }), "rush: the offer falls away: the sheet closes, the next one comes up", s);
      await G(() => { const g = window.__colonistGame; g._openCounter(g.rush.offers[0].id); g._rushBeginSeven(); }); await sleep(300); s = await state(G); ok(!s.counter, "rush: no Counter button during a 7", s); ok(!(await state(G)).sheet && await G(() => !window.__colonistGame._counter), "rush: a 7 closes the sheet");
    }
    ok(!p.errs.length, `${T} no page errors`, p.errs); await c.close();
  }
  if (want("hotseat")) { // two people on one phone: Anna asks, the other makes a counter-offer, Anna gets the phone back
    const { c, p, G } = await open(b, { people: 2 });
    await G(({ ME }) => { const g = window.__colonistGame, H = window.__t.H; g.players[0].resources = H(ME); g.players[1].resources = H([0, 1, 0, 2, 2]); g.render(); g.tradeOffer = H([0, 0, 1, 0, 0]); g.tradeRequest = H([0, 0, 0, 0, 1]); g._hsAsk(g.players[1]); }, { ME }); await sleep(500);
    await p.locator(".hs-go").tap(); await sleep(500); let s = await state(G); ok(s.counter && /Counter/.test(s.card), "hotseat: the person asked can make a counter-offer", s);
    for (const [w, ts] of [[320, "large"], [320, "compact"], [360, "large"], [412, "normal"], [360, "compact"]]) { await p.setViewportSize({ width: w, height: 780 }); await G((ts) => { document.documentElement.dataset.textsize = ts; window.dispatchEvent(new Event("resize")); }, ts); await sleep(800);
      const g = await G(MEASURE); ok(g.k[0] >= 44 && g.k[1] >= 43.99 && !g.over && !g.out && g.sx <= 0, `hotseat ${w} ${ts}: the three buttons fit`, g); if (SHOTS) await p.screenshot({ path: `${SHOTS}/hotseat-card-${w}-${ts}.png` }); }
    await p.locator(".rush-offer-counter").tap(); await sleep(300); const who = await G(() => { const g = window.__colonistGame; return [g._tradeSeat().id, g.tradeOffer.ore, g.tradeRequest.sheep, g.tradeModal.style.display, g.hsCoverOn, g._hsAway(), g._counterAllowed(g._counterSource(g.pendingIncomingTrade?.id)), g._offerTapBlockUntil - performance.now()]; }); ok(who.slice(0, 3).join() === "1,1,1", "hotseat: the sheet shows the cards of the one who answers", who);
    await p.locator("#tradeOfferGrid [data-give=wheat]").tap(); await sleep(150); await p.locator("#tradeOfferGrid [data-give-minus=ore]").tap(); await sleep(150); await p.locator("#tradeRequestGrid [data-get=sheep]").tap(); await sleep(150); await p.locator("#tradeProposalBtn").tap(); await sleep(500);
    const cover = await G(() => ({ on: window.__colonistGame.hsCoverOn, txt: document.querySelector("#hsCover")?.innerText })); ok(cover.on === 0 && /counter-offer/.test(cover.txt), "hotseat: the phone goes back to the asker", cover);
    await p.locator(".hs-go").tap(); await sleep(500); s = await state(G); ok(!s.counter && /This is a counter-offer/.test(s.card), "hotseat: no counter to a counter", s);
    await p.locator(".rush-offer-accept").tap(); await sleep(500); s = await state(G); ok(s.me === "2,1,1,2,0" && s.bot === "0,1,2,1,2", "hotseat: a yes swaps the cards", s);
    ok(!p.errs.length, "hotseat: no page errors", p.errs); await c.close();
  }
  if (want("look")) for (const [w, h] of [[320, 640], [360, 780], [412, 923]]) if (!process.env.W || +process.env.W === w) for (const lang of ["nl", "en"]) for (const mode of ["classic", "rush"]) {
    const pal = lang === "nl" ? "light" : "night", { c, p, G } = await open(b, { w, h, lang, pal, mode });
    for (const ts of ["compact", "normal", "large"]) { const T = `look ${w} ${lang} ${mode} ${ts}:`;
      await G((ts) => { document.documentElement.dataset.textsize = ts; window.dispatchEvent(new Event("resize")); }, ts); await sleep(300); await G(({ ME, BOT, ORE, WOOD }) => window.__t.offer(ME, BOT, ORE, WOOD), { ME, BOT, ORE, WOOD }); await sleep(600);
      const cut = (sel) => G((sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2)).map((e) => `${e.className || e.tagName}:${e.textContent.trim().slice(0, 40)} ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`), sel);
      const g1 = await G(MEASURE);
      ok(g1.k[0] >= 44 && g1.k[1] >= 44 && !g1.over && !g1.out && g1.sx <= 0, `${T} the button is at least 44 px and nothing overlaps`, g1); const h1 = await G(BARE); ok(g1.h <= h1 + 10, `${T} the card is not taller for the button`, [g1.h, h1]); console.log("     card height", g1.h, "without the button", h1); await sleep(500);
      const c1 = await cut(".rush-offer-counter, .rush-offer-counter span, .rush-offer-body, .rush-offer-deal .ol"); ok(!c1.length, `${T} no cut words on the card`, c1); if (SHOTS) await p.screenshot({ path: `${SHOTS}/look-${w}-${lang}-${mode}-${ts}-card.png` });
      await p.locator(".rush-offer-counter").tap(); await sleep(350); const c2 = await cut("#tradeCounterLine b, #tradeCounterLine small, #tradeModal .btn.route b, #tradeModal .btn.route small, #tradeModal .tlbl"), g2 = await G(() => { const m = window.__colonistGame.tradeModal.getBoundingClientRect(), s = document.querySelector("#tradeProposalBtn").getBoundingClientRect(); return { top: Math.round(m.top), sendIn: s.bottom <= innerHeight + 1 && s.height >= 44, left: /[A-Za-z]/.test(document.querySelector("#tradeModal").innerText) }; });
      const na = await G(() => [...document.querySelectorAll("#tradeModal .na")].filter((e) => { const a = e.getBoundingClientRect(), z = e.closest(".tcell").getBoundingClientRect(); return a.width && (a.left < z.left || a.right > z.right); }).map((e) => e.innerText)); ok(!na.length, `${T} "now → after" stays inside its card`, na);
      ok(!c2.length && g2.top >= 0 && g2.sendIn, `${T} the sheet fits, no cut words`, { c2, g2 }); if (SHOTS) await p.screenshot({ path: `${SHOTS}/look-${w}-${lang}-${mode}-${ts}-sheet.png` });
      if (lang === "nl") { const t = await G(() => document.querySelector("#tradeModal").innerText + [...document.querySelectorAll("#tradeModal [aria-label]")].map((e) => e.getAttribute("aria-label")).join("|")); ok(!/\b(offer|Send|Back|only|first|Give one|Get one)\b/.test(t), `${T} all Dutch`, t.slice(0, 300)); }
      await p.locator("#tradeExecuteBtn").tap(); await sleep(150);
      // two kinds of cards on both sides, and in Rush the note about a build it would cost you
      await G(({ ts }) => window.__t.offer([1, 1, 1, 1, 0], [1, 1, 1, 2, 2], [0, 0, 0, 1, 1], [1, 1, 0, 0, 0]), { ts }); await sleep(600); const g3 = await G(MEASURE), c3 = await cut(".rush-offer-counter, .rush-offer-body, .rush-offer-deal .ol");
      ok(g3.k[0] >= 44 && g3.k[1] >= 44 && !g3.over && !g3.out && !c3.length, `${T} two kinds of cards fit too`, { g3, c3 }); const n3 = await G(() => { const d = document.querySelector(".rush-offer .owarn"); return !!d && !!d.getAttribute("aria-label"); }), h3 = await G(BARE); ok(g3.h <= h3 + (w === 320 && ts === "large" && mode === "rush" ? 45 : 10) && n3, `${T} two kinds: not taller either, the warning is there`, [g3.h, h3, n3]); console.log("     card height, two kinds", g3.h, "without the button", h3); if (SHOTS) await sleep(500); if (SHOTS) await p.screenshot({ path: `${SHOTS}/look-${w}-${lang}-${mode}-${ts}-wide.png` }); }
    ok(!p.errs.length, `look ${w} ${lang} ${mode}: no page errors`, p.errs); await c.close();
  }
} finally { await b.close(); srv.close(); } console.log(`\n${bad ? bad + " FAILED" : "ALL OK"} (${n} checks)`); process.exit(bad ? 1 : 0); })().catch((e) => { console.error("Error", e); process.exit(1); });
