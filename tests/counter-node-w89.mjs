// w89 The counter-offer without a browser: the page's own game (src/game.js on the stub DOM of tests/golden) and its Action API.
//   node tests/counter-node-w89.mjs save     a game with a counter-offer (yes, no, void, no cards) is saved, loaded, played on, replayed on the board; the review's record; the action log
//   node tests/counter-node-w89.mjs old      saves and recordings from before still load and replay, and their offers can be countered
//   node tests/counter-node-w89.mjs honest   over many positions and hands the answer is aiEvaluateTrade's, and a no never tells what the bot holds
// Each part runs alone (one core, well under a minute).
import fs from "node:fs";
globalThis.setTimeout = () => 0; globalThis.setInterval = () => 0; // nothing moves by itself: every step is this script's
globalThis.self = globalThis;
await import("./golden/page-dom.mjs");
await import("../src/game.js");
const S = await import("../src/sim/index.js"), { unpackRecs, packRecs } = await import("../src/review/pack.js"), { replay } = await import("../src/sim/core/engine.js");
const g = self.__colonistGame, RES = ["wood", "brick", "sheep", "wheat", "ore"], here = new URL("./", import.meta.url).pathname, readJson = (f) => JSON.parse(fs.readFileSync(here + f, "utf8"));
const H = (a) => Object.fromEntries(RES.map((r, i) => [r, a[i]])), hand = (p) => RES.map((r) => p.resources[r]).join(), clone = (x) => JSON.parse(JSON.stringify(x));
const LS = (f) => { const d = readJson(f), m = d.origins ? Object.fromEntries(d.origins[0].localStorage.map((x) => [x.name, x.value])) : d; return JSON.parse(m.colonist_save_v3); };
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let bad = 0, n = 0; const ok = (c, m, x) => { n++; if (!c) bad++; console.log(`${c ? "ok  " : "FAIL"} ${m}${c || x === undefined ? "" : "  " + JSON.stringify(x).slice(0, 900)}`); };
document.hidden = false; g.scheduleAiTurnsUntilHuman = () => {}; g._aiHeld = () => true; // (the bots stand still)
const load = (st) => { g.onboardingHold = false; g._counter = null; g.pendingIncomingTrade = null; return g.loadFromStorage(clone(st)); };
// what a save must bring back: everything but the clock times and the "restored" line in the log
const plain = (s) => { const c = clone(s); delete c.logEntries; if (c.stats) { delete c.stats.ms; } if (c.rush) delete c.rush.ts; return JSON.stringify(c); };
const src = () => g._counterSource(g.rush ? g.rush.offers[0]?.id : g.pendingIncomingTrade?.id);
const offer = (bot, give, want) => { const me = g.players[0]; g.pendingIncomingTrade = null; if (g.rush) { Object.assign(g.rush, { offers: [], offeredBy: [], declined: [], ready: [], paused: false }); g._rushOfferToHuman(bot, H(give), H(want)); } else g.showIncomingTrade(bot, H(give), H(want), me).then((x) => { offer.res = x; }); offer.res = "open"; return src()?.id ?? null; };
/** the sheet's Send, with these picks */
const send = (id, give, want) => { g._openCounter(id); if (!g._counter) return false; g.tradeOffer = H(give); g.tradeRequest = H(want); g._refreshTradeGrids(); g._sendCounter(); return true; };
const texts = (k = 4) => g.logEntries.slice(-k).map((l) => l.text);
const table = (mode) => { load(LS(mode === "rush" ? "golden/fixtures/rush-save.json" : "golden/fixtures/classic-save.json")); g.players.forEach((p) => { p.publicVictoryPoints = p.victoryPoints = Math.min(p.victoryPoints, 3); }); if (!g.rush) g.currentPlayerIndex = 1; g.phase = "main"; g.recomputeScores?.(); };
const ME = [2, 1, 3, 1, 0], BOT = [0, 1, 0, 2, 2], ORE = [0, 0, 0, 0, 1], WOOD = [1, 0, 0, 0, 0], SHEEP = [0, 0, 1, 0, 0];

async function partSave() {
  const saves = [];
  for (const mode of ["classic", "rush"]) for (const kind of ["yes", "no", "nocards", "void", "open"]) {
    const T = `${mode} ${kind}:`; table(mode); g._rvOff = false; g._rvReset();
    const me = g.players[0], bot = g.players[1]; me.resources = H(ME); bot.resources = H(BOT); g._stSync();
    const ev0 = g.stats.ev.length, rec0 = g._rv.recs.length, id = offer(bot, ORE, WOOD), before = [hand(me), hand(bot)];
    ok(id != null && g._counterAllowed(src()), `${T} the offer can be countered`);
    if (kind === "yes" || kind === "no" || kind === "void") g.aiEvaluateTrade = () => kind === "yes"; // here only the paths; the judgement itself is part "honest"
    if (kind === "open") { g._openCounter(id); } else send(id, SHEEP, kind === "nocards" ? WOOD : ORE);
    delete g.aiEvaluateTrade; await null;
    const x = g.stats.ev.slice(ev0).filter((e) => e[1] === "x"), rec = g._rv.recs.slice(rec0);
    if (kind === "yes") {
      ok(hand(me) === "2,1,2,1,1" && hand(bot) === "0,1,1,2,1" && !src(), `${T} the cards changed hands, the offer is gone`, [hand(me), hand(bot)]);
      ok(x.length === 1 && x[0].slice(2).join() === "1,0,1,1", `${T} one player trade in the statistics`, x);
      ok(rec.length === 1 && rec[0].k === "ptrade" && rec[0].a.with === 1, `${T} one trade in the review's record`, rec.map((r) => [r.k, r.a]));
      const back = unpackRecs(clone(packRecs(g._rv.recs))).at(-1), at = JSON.parse(back.st).players[0].resources; ok(RES.map((r) => at[r]).join() === before[0], `${T} the record holds the position before the trade`, at);
      ok(/accepted your counter-offer: got 1 Ore for 1 Wool/.test(texts().join("|")), `${T} the log tells it`, texts());
      if (mode === "classic") ok(offer.res === true, `${T} the bot's turn may go on`);
    } else {
      ok([hand(me), hand(bot)].join() === before.join() && !x.length && !rec.length, `${T} no card moved, nothing recorded as a trade`, [hand(me), hand(bot), x, rec.length]);
      if (kind !== "open") ok(!!src()?.raw.countered && !g._counterAllowed(src()) && /said no to your counter-offer/.test(texts(1)[0]), `${T} the first offer stands, no second counter-offer`, texts());
      if (kind === "void") { me.resources = H([0, 1, 3, 1, 0]); const b = hand(bot); if (g.rush) g._answerRushOffer(id, true); else g.resolveIncomingTrade(true); await null; ok(hand(me) === "0,1,3,1,0" && hand(bot) === b && !src() && /no longer possible/.test(texts().join("|")), `${T} accepting without the cards: void, no card moves`, texts()); }
    }
    // save, load, save again
    const s1 = clone(g.serializeState()), log1 = g.logEntries.map((l) => l.text); JSON.stringify(s1); ok(load(s1), `${T} the save loads`); const s2 = clone(g.serializeState());
    ok(plain(s1) === plain(s2), `${T} the loaded game is the saved game`, diff(s1, s2)); ok(log1.slice(-3).every((t) => g.logEntries.some((l) => l.text === t)), `${T} the log lines came along`);
    if (kind === "open") ok(!g._counter, `${T} loaded while a counter-offer was being written: no half sheet is left`);
    if (mode === "rush" && kind === "no") { ok(!!src()?.raw.countered && !g._counterAllowed(src()), `${T} after loading the offer still cannot be countered again`, g.rush.offers); const h = hand(g.players[0]); g._answerRushOffer(src().id, true); ok(hand(g.players[0]) !== h, `${T} and can still be accepted`); }
    if (mode === "rush" && kind === "open") ok(g._counterAllowed(src()), `${T} the waiting offer is there and can be countered`, g.rush.offers);
    saves.push([T, s1]);
  }
  // the log of actions: an offer, a counter-offer and its answer, played again action by action on a fresh game (the engine's own route)
  const strat = Array.from({ length: 4 }, () => ({ ...g.constructor.labHelpers.AI_PRESETS.intermediate }));
  const L = await import("./golden/lib.mjs"), h = L.g;
  for (const answer of ["accept", "reject", "no offer"]) { // "no offer": the control
    const e = S.startLabGame(h, strat, { seed: 5, map: "random" }), bots = strat.map((s) => S.botForStrategy(s)), host = S.newHost(); let k = null;
    const can = () => { const p = e.prompt(); if (h.turn < 6 || p?.kind !== "main") return false; const a = h.players[p.actor], q = h.players.find((z) => z.id !== a.id && RES.some((r) => z.resources[r] && a.resources[r] === 0) && RES.some((r) => a.resources[r])); if (!q) return false; const own = RES.filter((r) => a.resources[r]), his = RES.filter((r) => q.resources[r] && !a.resources[r]); if (!own.length || !his.length || RES.filter((r) => q.resources[r]).length < 1) return false; k = { a: a.id, q: q.id, own: own[0], his: his[0] }; return true; };
    S.runSync(e, bots, { host, until: answer === "no offer" ? () => h.turn >= 6 : can }); if (answer !== "no offer") { ok(!!k, `action log ${answer}: a place for an offer`);
    const act = (a) => { const r = e.apply(a); if (!r.ok) throw new Error(JSON.stringify(a) + " " + r.reason); };
    act({ actor: k.a, type: "offerTrade", to: [k.q], give: { [k.own]: 1 }, want: { [k.his]: 1 } }); const o = e.prompts().find((p) => p.kind === "respondTrade"); act({ actor: k.q, type: "respondTrade", offer: o.offer, answer: "counter", give: { [k.his]: 1 }, want: { [k.own]: h.players[k.a].resources[k.own] > 1 ? 2 : 1 } });
    const c = e.prompts().find((p) => p.kind === "respondTrade"); ok(c.actor === k.a && c.from === k.q, `action log ${answer}: the counter-offer comes back to the asker`); act({ actor: k.a, type: "respondTrade", offer: c.offer, answer }); }
    S.runSync(e, bots, { host, until: () => h.turn >= 14 }); const log = clone(e.log()), game = () => { const { trk, ...x } = clone(h.serializeState()); return [L.stateHash(x), L.stateHash(trk)]; }, end = game(); e.release?.();
    const e2 = replay(h, log), end2 = game(); e2.release?.(); if (answer === "no offer") console.log(`      the bots' card estimates after a replay without any offer: ${end[1] === end2[1] ? "the same" : "differ too"}`);
    ok(end[0] === end2[0] && (answer === "no offer" || log.actions.some((x) => x.a.answer === "counter")), `action log ${answer}: ${log.actions.length} actions played again give the same game`, [end, end2]);
  }
  // the search's quiet game gets the statistics recorder back, and its bots move again
  ["_stReset", "_stRestore", "_stSave", "_stEv", "_stRoll", "_stTrade"].forEach((k) => { delete h[k]; }); h._aiHeld = () => false;
  // every saved game played on to the end by the bots, twice the same; then the board replay of the whole game ends on the real board
  for (const [T, s] of saves) {
    const run = () => L.playOn(clone(s), { seat: s.currentPlayerIndex, turns: 240, seed: 11 }); const a = await run(), b = await run();
    ok(a.stateHash === b.stateHash && a.movesHash === b.movesHash && a.winner != null, `${T} played on to a winner, twice the same`, [a.winner, a.turns, a.stateHash, b.stateHash]);
    const real = board(h); ok(h.stats.steps.length > 5 && (!/yes/.test(T) || h.stats.ev.some((e) => e[1] === "x")), `${T} the statistics went on after loading`); h._st = h._stCompute(); const ends = []; h._rpOpen({ getContext: () => ({}), width: 0, height: 0 }, 300, 300); try { h._rpSeek(h._st.N); ends.push(board(h)); h._rpSeek(0); h._rpSeek(h._st.N); ends.push(board(h)); } finally { h._rpClose(); }
    ok(ends[0] === real && ends[1] === real && board(h) === real && h._st.N > 0, `${T} the board replay (${h._st.N} steps) ends on the real board`); }
}
const board = (q) => JSON.stringify([q.geometry.nodes.map((x) => (x.owner == null ? 0 : `${x.owner}${x.structure[0]}`)), q.geometry.edges.map((x) => x.owner ?? "-"), q.robberHexId]);
const diff = (a, b) => Object.keys({ ...a, ...b }).filter((k) => k !== "logEntries" && JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, JSON.stringify(a[k])?.slice(0, 200), JSON.stringify(b[k])?.slice(0, 200)]);

async function partOld() {
  const old = [["classic", LS("golden/fixtures/classic-save.json")], ["rush", LS("golden/fixtures/rush-save.json")], ["seafarers", readJson("golden/fixtures/sea-save.json")], ["5-6 players", readJson("golden/fixtures/six-save.json")], ["v1.91 finished", LS("fixtures/upgrade1911-state.json")]];
  for (const [name, s] of old) {
    ok(load(s), `old save ${name}: loads`); const a = clone(g.serializeState()); ok(load(a) && plain(a) === plain(g.serializeState()), `old save ${name}: saved and loaded again it is the same`, diff(a, clone(g.serializeState())));
    ok(s.players.every((p, i) => RES.every((r) => p.resources[r] === g.players[i].resources[r])) && s.turn === g.turn, `old save ${name}: hands and turn as they were`);
    g._st = g._stCompute(); const real = board(g); g._rpOpen({ getContext: () => ({}) }, 300, 300); let end; try { g._rpSeek(g._st.N); end = board(g); } finally { g._rpClose(); } ok(end === real, `old save ${name}: its board replay ends on the real board`);
    if (g.winner) continue; g.currentPlayerIndex = g.rush ? 0 : 1; g.phase = "main"; g.players[0].resources = H(ME); g.players[1].resources = H(BOT); const id = offer(g.players[1], ORE, WOOD), can = g._counterAllowed(src()), late = g.players[0].publicVictoryPoints >= g.players[1].publicVictoryPoints + 2 || g._aiHelpsLeader(g.players[0]); ok(id != null && (can || late), `old save ${name}: an offer in it can be countered`, [id, can]);
  }
  // a Rush save made by 2.0.96 with an offer waiting: the offer has no `countered` field
  table("rush"); g.players[0].resources = H(ME); g.players[1].resources = H(BOT); offer(g.players[1], ORE, WOOD); const s = clone(g.serializeState()); s.rush.offers.forEach((o) => { delete o.countered; }); ok(load(s) && g.rush.offers.length === 1 && g._counterAllowed(src()), "a Rush save with a waiting offer: the offer is there and can be countered", g.rush?.offers);
  const E = readJson("fixtures/ui191-game.json"), recs = unpackRecs(E.rv.recs); let same = 0; for (const r of recs) { S.loadRecord(g, E.rv.base, r); const st = JSON.parse(r.st); if (st.players.every((p, i) => RES.every((x) => p.resources[x] === g.players[i].resources[x])) && st.turn === g.turn) same++; } ok(same === recs.length && same > 100, `an old review recording: all ${recs.length} positions load`, same);
}

async function partHonest() {
  const E = readJson("fixtures/ui191-game.json"), recs = unpackRecs(E.rv.recs), rnd = mulberry(89), int = (k) => Math.floor(rnd() * k), PRE = g.constructor.labHelpers.AI_PRESETS;
  const presets = Object.keys(PRE), sum = { asked: 0, yes: 0, no: 0, short: 0, wrong: [], moved: [], rnd: 0, hidden: 0, hiddenYes: [] }, faces = new Set(), kinds = {};
  g._rvOff = true; const t0 = performance.now(); let seen = null; g._tradeHint = (t) => { if (t) seen = (seen || "") + t; };
  let calls = 0; const R = Math.random; Math.random = () => { calls++; return R(); };
  for (let round = 0; round < 400 && performance.now() - t0 < 30000; round++) for (let i = 3 + round % 7; i < recs.length && performance.now() - t0 < 30000; i += 7) {
    S.loadRecord(g, E.rv.base, recs[i]); if (g.setupPhase) continue; g.onboardingHold = false; g.phase = "main"; g.winner = null; g.pendingAction = null; g.devPick = null; g.freeRoadsRemaining = 0; g.pendingDiscard = null;
    const me = g.players[0], bi = 1 + int(3), bot = g.players[bi], name = presets[int(presets.length)]; me.isHuman = true; me.strategy = null; bot.strategy = { ...PRE[name] }; g.currentPlayerIndex = bi; if (round % 2) { me.victoryPoints = me.publicVictoryPoints = Math.min(me.publicVictoryPoints, bot.publicVictoryPoints + 1); }
    me.resources = H([0, 0, 0, 0, 0].map(() => int(4))); bot.resources = H([0, 0, 0, 0, 0].map(() => int(4)));
    const o = RES.findIndex((r) => bot.resources[r]), w = RES.findIndex((r, j) => me.resources[r] && j !== o); if (o < 0 || w < 0) continue;
    const one = (j, k = 1) => [0, 0, 0, 0, 0].with(j, k), gi = int(5), ge = (gi + 1 + int(4)) % 5, a = 1 + int(2), z = 1 + int(2); if (me.resources[RES[gi]] < a || (gi === w && ge === o && a === 1 && z === 1)) continue;
    const holds = bot.resources[RES[ge]] >= z, exp = holds && g.aiEvaluateTrade(bot, H(one(gi, a)), H(one(ge, z)), me);
    const id = offer(bot, one(o), one(w)); if (id == null) continue;
    if (!g._counterAllowed(src())) { sum.hidden++; if (exp && !S.isRulesBot?.(bot)) sum.hiddenYes.push([name, i]); g.pendingIncomingTrade = null; continue; }
    const pos = () => { const s = g.serializeState(); return JSON.stringify([s.players, s.bank, s.trk, s.turn, s.phase, s.currentPlayerIndex, s.devDeck]); }, p0 = pos(), h0 = hand(me), b0 = hand(bot), c0 = calls;
    seen = null; send(id, one(gi, a), one(ge, z)); await null; sum.asked++; kinds[name] = (kinds[name] || 0) + 1; const traded = hand(me) !== h0;
    if (traded !== exp) sum.wrong.push([name, i, gi, ge, a, z, exp, traded]);
    if (traded) { sum.yes++; const m2 = RES.map((r, j) => +h0.split(",")[j] - (j === gi ? a : 0) + (j === ge ? z : 0)).join(), b2 = RES.map((r, j) => +b0.split(",")[j] + (j === gi ? a : 0) - (j === ge ? z : 0)).join(); if (hand(me) !== m2 || hand(bot) !== b2) sum.moved.push([h0, b0, hand(me), hand(bot)]); }
    else { holds ? sum.no++ : sum.short++; if (pos() !== p0) sum.moved.push(["a no changed the position", name, i]); if (!src()?.raw.countered) sum.moved.push(["the offer is gone after a no", name, i]); if (calls !== c0) sum.rnd++;
      // everything the player gets to see of a no, with the names and cards of this deal taken out
      faces.add(JSON.stringify([texts(2)[1].replace(bot.name, "BOT"), texts(2)[0].replace(bot.name, "BOT").replace(/\d \w+/g, "CARDS"), !!g._counter, g._counterAllowed(src()), seen, src()?.raw.left])); }
    g.pendingIncomingTrade = null;
  }
  Math.random = R; const { wrong, moved, hiddenYes, ...count } = sum; console.log("     ", JSON.stringify(count), JSON.stringify(kinds), `${Math.round((performance.now() - t0) / 1000)} s`);
  ok(sum.asked >= 500 && sum.yes >= 30 && sum.no >= 100 && sum.short >= 100, "enough cases of every kind", count); ok(!wrong.length, "every answer is the one aiEvaluateTrade gives", wrong.slice(0, 5)); ok(!moved.length, "a yes moves exactly those cards; a no changes nothing", moved.slice(0, 5));
  ok(faces.size === 1, "every no looks the same, whether the bot lacks the cards or does not want the deal", [...faces]); ok(sum.rnd === 0, "a no uses no random number (the bots' later play stays the same)", sum.rnd); ok(!hiddenYes.length, "where the button is missing the bot would never have said yes", hiddenYes.slice(0, 5));
}
const part = process.argv[2]; const P = { save: partSave, old: partOld, honest: partHonest }[part]; if (!P) { console.error("which part: save | old | honest"); process.exit(2); }
const start = performance.now(); try { await P(); } catch (e) { bad++; console.log("FAIL", e.stack); }
console.log(`\n${part}: ${bad ? bad + " FAILED" : "ALL OK"} (${n} checks, ${((performance.now() - start) / 1000).toFixed(0)} s)`); process.exit(bad ? 1 : 0);
