// v2.0.11 The 7 in Seafarers: node tests/sea7-2011.js PORT [games per map=4]   (server: node tests/serve.mjs ROOT PORT; ONLY=headless|browser; TABLE=1 prints the measurement table; HOST=1 plays the bots through the bot host)
//  1. headless bot games on Seafarers ("seafarers"), Random Seafarers ("randsea") and the classic Island (the reference), 4 / 3 seats, mixed levels, Classic and Rush:
//     for EVERY 7 (rolled event): each seat's hand before; a seat above the limit (Rush >= 9) hands back exactly floor(n/2) in ONE discard (and the cards really leave the hand), a seat at or under
//     the limit hands back nothing; the robber OR the pirate moves exactly once (onto land / onto sea, off its old hex); no 7 skipped, none handled twice; a steal is at most one card.
//  2. the human, 412x923 touch, on both Seafarers maps: over the limit on his own 7 and on a bot's 7 (the dock tray "Hand back", the cards in the hand, the robber / pirate dock after it), exactly at the limit
//     (nothing to discard), a raised limit (More rules > Discard limit) on a Seafarers board, Rush + Seafarers (limit 9);
//  3. the strip: the cards count on every chip and scoreboard row == the real hand, over a played Seafarers game (gold picks, ships, settlements, bank trades, 7s); the public tracker never claims more than the hand.
const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 9871, PER = +process.argv[3] || +process.env.PER || 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };
const SUM = (r) => Object.values(r).reduce((a, b) => a + b, 0);

/** The 7 monitor: one record per rolled 7, filled from the game's own events (so it sees Classic, Rush, the bot host and the human flow alike). */
function monitor(g) {
  const M = { recs: [], cur: null, knight: false, stray: 0, rolls: 0 };
  const emit0 = g.emit.bind(g);
  g.emit = (e) => {
    if (!g.__probing) {
      if (e.type === "rolled") {
        M.rolls += 1;
        if (e.total === 7) {
          M.cur = { turn: e.turn ?? g.turn, roller: e.seat, rush: !!e.rush, lim: g._discardLimit(), before: g.players.map((p) => SUM(p.resources)), disc: [], moves: [], steals: 0, badCards: [],
            robber0: g.robberHexId, pirate0: g.sea ? g.sea.pirateHexId : null };
          M.recs.push(M.cur);
        } else M.cur = null;
      } else if (e.type === "devPlayed" && e.card === "knight") M.knight = true;
      else if (e.type === "robberMoved") { if (M.knight) { M.knight = false; M.kst = true; } else if (M.cur) M.cur.moves.push({ hex: e.hex, pirate: !!e.pirate, sea: g.geometry.hexes[e.hex].resource === "sea" }); else M.stray += 1; }
      else if (M.cur && e.type === "discarded") M.cur.disc.push({ seat: e.seat, n: e.n, left: SUM(g.players[e.seat].resources) });
      else if (e.type === "stole") { if (M.kst) M.kst = false; else if (M.cur) M.cur.steals += 1; }
      else if (e.type === "turnEnded" && M.cur && !M.cur.rush) M.cur = null;
    }
    return emit0(e);
  };
  return M;
}
/** The invariants of one 7; returns a list of what is wrong. */
function judge(c) {
  const bad = [];
  c.before.forEach((n, seat) => {
    const d = c.disc.filter((x) => x.seat === seat);
    if (n > c.lim) {
      if (d.length !== 1) bad.push(`seat ${seat} holds ${n} (limit ${c.lim}) and discarded ${d.length}x`);
      else if (d[0].n !== Math.floor(n / 2) || n - d[0].left !== Math.floor(n / 2)) bad.push(`seat ${seat} holds ${n}: told ${d[0].n}, hand went to ${d[0].left} (owed ${Math.floor(n / 2)})`);
    } else if (d.length) bad.push(`seat ${seat} holds ${n} (limit ${c.lim}) and discarded`);
  });
  if (c.moves.length !== 1) bad.push(`${c.moves.length} robber / pirate moves`);
  else if (c.moves[0].pirate !== c.moves[0].sea) bad.push("pirate flag and hex disagree");
  else if (c.moves[0].hex === (c.moves[0].sea ? c.pirate0 : c.robber0)) bad.push("the piece stayed on its hex");
  if (c.steals > 1) bad.push(`${c.steals} steals`);
  return bad;
}

async function headless() {
  const T0 = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, clearTimeout: globalThis.clearTimeout, clearInterval: globalThis.clearInterval }; // (a Rush game runs on a virtual clock: the real timers come back for the browser part)
  try { await headless1(); } finally { Object.assign(globalThis, T0); }
}
async function headless1() {
  const { g, playGame, hostMode } = await import("./golden/lib.mjs");
  hostMode.on = !!process.env.HOST;
  const M = monitor(g);
  const LADDER = [["expert", "intermediate", "simple", "trader"], ["shark", "builder", "expert", "beginner"], ["intermediate", "intermediate", "intermediate", "intermediate"], ["trader", "expert", "intermediate"]];
  const table = [];
  for (const [mode, boards] of [["classic", ["seafarers", "randsea", "island"]], ["rush", ["seafarers"]]]) {
    for (const board of boards) {
      const T = { board: mode === "rush" ? "rush+" + board : board, games: 0, finished: 0, sevens: 0, over: 0, seats: 0, hands: 0, max: 0, bad: [], steals: 0, pirate: 0, stray: 0 };
      for (let i = 0; i < (mode === "rush" ? Math.max(1, PER >> 1) : PER); i += 1) {
        M.recs.length = 0; M.cur = null; M.knight = false; M.stray = 0;
        const r = playGame({ id: "s7", seed: 7100 + i * 11 + (board === "island" ? 1 : board === "randsea" ? 2 : 0), seats: LADDER[i % LADDER.length], board, mode, sea: board !== "island", map: i % 3 === 1 ? "balanced" : "random", maxVirtualMs: 2400000 });
        T.games += 1; if (r.winner != null) T.finished += 1;
        for (const c of M.recs) {
          T.sevens += 1; T.steals += c.steals; T.pirate += c.moves.filter((m) => m.pirate).length;
          c.before.forEach((n) => { T.seats += 1; T.hands += n; T.max = Math.max(T.max, n); if (n > c.lim) T.over += 1; });
          judge(c).forEach((w) => T.bad.push(`game ${i} T${c.turn}: ${w}`));
        }
        T.stray += M.stray;
      }
      table.push(T);
      ok(T.sevens >= 5 && T.bad.length === 0, `${T.board}: ${T.games} games, ${T.sevens} sevens, every 7 right (discard exactly half above the limit, one robber / pirate move, nothing skipped or doubled)`, T.bad.slice(0, 4));
      ok(T.finished === T.games, `${T.board}: all games finished`, `${T.finished}/${T.games}`);
    }
  }
  if (process.env.TABLE) {
    console.log("\nmap              games sevens  hands/7  avg  max  over-limit%  pirate  steals");
    for (const T of table) console.log(`${T.board.padEnd(16)} ${String(T.games).padStart(5)} ${String(T.sevens).padStart(6)} ${String(T.seats).padStart(8)} ${(T.hands / T.seats).toFixed(2).padStart(4)} ${String(T.max).padStart(4)} ${((100 * T.over) / T.seats).toFixed(1).padStart(11)} ${String(T.pirate).padStart(7)} ${String(T.steals).padStart(7)}`);
  }
}

// ── in the browser ──
async function browser() {
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const b = await chromium.launch();
  const { page, errors } = await T.newPage(b, { seed: null, speed: 25, palette: "light", viewport: { width: 412, height: 923 }, port });
  const G = (f, a) => page.evaluate(f, a);
  const stacks = []; page.on("pageerror", (e) => stacks.push(String(e.stack || e.message).split("\n").slice(0, 5).join(" | ")));
  const start = async (opts) => {
    await G(() => window.__colonistGame.goHome()); await sleep(250);
    await G((o) => window.__colonistGame.startNewGame({ mode: "classic", numBots: 3, winPoints: 14, ...o }), opts);
    await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && (g.setupPhase || g.rush); }, null, { timeout: 15000 });
    await G(T.humanStepFn);
    for (let i = 0; i < 900; i += 1) { const r = await G(() => window.__humanStep()); if (await G(() => !window.__colonistGame.setupPhase && (!window.__colonistGame.settings.mode || window.__colonistGame.settings.mode !== "rush" || window.__colonistGame.rush))) break; await sleep(r === "wait" ? 40 : 10); }
    await G(() => { // the 7 monitor, in the page
      const g = window.__colonistGame, S = (r) => Object.values(r).reduce((a, b) => a + b, 0); window.__ring = window.__ring || []; const M = window.__m7 = { recs: [], cur: null, knight: false, stray: 0 };
      if (!g.__m7wrapped) { g.__m7wrapped = true; const e0 = g.emit.bind(g);
        g.emit = (e) => { const M = window.__m7; window.__ring.push(e.type + (e.seat != null ? ":" + e.seat : "")); if (window.__ring.length > 12) window.__ring.shift();
          if (e.type === "rolled") { if (e.total === 7) { M.cur = { lim: g._discardLimit(), before: g.players.map((p) => S(p.resources)), disc: [], moves: [], steals: 0, robber0: g.robberHexId, pirate0: g.sea ? g.sea.pirateHexId : null, rush: !!e.rush }; M.recs.push(M.cur); } else M.cur = null; }
          else if (e.type === "devPlayed" && e.card === "knight") M.knight = true;
          else if (e.type === "robberMoved") { if (M.knight) { M.knight = false; M.kst = true; } else if (M.cur) M.cur.moves.push({ hex: e.hex, pirate: !!e.pirate, sea: g.geometry.hexes[e.hex].resource === "sea" }); else M.stray++; }
          else if (M.cur && e.type === "discarded") M.cur.disc.push({ seat: e.seat, n: e.n, left: S(g.players[e.seat].resources) });
          else if (e.type === "stole") { if (M.kst) M.kst = false; else if (M.cur) M.cur.steals++; }
          else if (e.type === "turnEnded" && M.cur && !M.cur.rush) M.cur = null;
          return e0(e); }; }
    });
  };
  const humanTurn = async () => { for (let i = 0; i < 800; i += 1) { if (await G(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && g.phase === "pre_roll" && !g.rollDiceBtn?.disabled && !g.pendingDiscard && !g._robberInProgress(); })) return true; await G(() => window.__humanStep()); await sleep(40); } return false; };
  const setHand = (h) => G((h) => { window.__m7.cur = null; const g = window.__colonistGame; const me = g.players.find((p) => p.isHuman); me.resources = { ...h }; g.render(); }, h);
  const force7 = () => G(() => { const g = window.__colonistGame; g.rollDice = () => ({ d1: 3, d2: 4, total: 7 }); });
  const unforce = () => G(() => { delete window.__colonistGame.rollDice; });
  const tray = () => G(() => { const g = window.__colonistGame; const pd = g.pendingDiscard; const me = g.players.find((p) => p.isHuman);
    return { pd: pd ? { count: pd.count, sel: SUMF(pd.selected), mine: pd.player === me } : null, ok: !!document.querySelector("[data-discard-ok]"), okOff: document.querySelector("[data-discard-ok]")?.disabled ?? null, hint: document.querySelector("#dockHint, .tray-hint, .dock-hint")?.textContent || null,
      bar: !document.querySelector("#handBar")?.hidden ? document.querySelector("#handBar")?.textContent : null, thief: [...document.querySelectorAll("[data-thief]")].map((e) => e.dataset.thief), pa: g.pendingAction, hand: SUMF(me.resources) };
    function SUMF(r) { return Object.values(r).reduce((a, b) => a + b, 0); } });
  const SUMF = SUM;
  /** a real touch discard: tap cards in the hand until the count is chosen, then the tray's "Hand back" */
  const tapDiscard = async (count) => {
    for (let i = 0; i < count + 6; i += 1) {
      const t = await tray(); if (!t.pd || t.pd.sel >= count) break;
      const res = await G(() => { const g = window.__colonistGame, pd = g.pendingDiscard; return ["wood", "brick", "sheep", "wheat", "ore"].filter((r) => pd.player.resources[r] > pd.selected[r]); });
      await page.locator(`#resourceCardStrip .dcard[data-card="${res[0]}"]`).tap({ timeout: 4000 });
      await sleep(60);
    }
    const t = await tray();
    await page.locator("[data-discard-ok]").tap({ timeout: 4000 });
    await sleep(500);
    return t;
  };
  const m7 = () => G(() => window.__m7.recs.map((c, i, a) => ({ ...c, open: i === a.length - 1 && window.__colonistGame._robberInProgress() }))); // (the last 7 may still be waiting for its robber)
  const inv = (recs) => recs.flatMap((c) => { const x = []; c.before.forEach((n, seat) => { const d = c.disc.filter((y) => y.seat === seat); if (n > c.lim && (d.length !== 1 || d[0].n !== Math.floor(n / 2) || n - d[0].left !== Math.floor(n / 2))) x.push(`seat ${seat}: ${n} cards, discards ${JSON.stringify(d)}`); if (n <= c.lim && d.length) x.push(`seat ${seat}: ${n} cards discarded`); }); if (c.moves.length !== 1 && !(c.open && !c.moves.length)) x.push(c.moves.length + " moves " + JSON.stringify(c)); return x; });

  let t, recs, st;
  for (const board of ["seafarers", "randsea"]) {
    // ── 2a. the human rolls the 7 with 12 cards ──
    await start({ board });
    ok(await humanTurn(), `${board}: the human's turn is reached`);
    ok((await G(() => window.__colonistGame._discardLimit())) === 7, `${board}: the default limit is 7`);
    await setHand({ wood: 4, brick: 3, sheep: 2, wheat: 2, ore: 1 }); await force7();
    await G(() => window.__colonistGame.handleHumanRoll()); await sleep(1800);
    t = await tray();
    ok(t.pd && t.pd.mine && t.pd.count === 6 && t.ok && t.okOff === true && /Hand back <b>6<\/b>|Hand back 6/.test(t.bar || ""), `${board}: your own 7, 12 cards: the dock tray and the hand bar ask for 6`, t);
    const done = await tapDiscard(6);
    ok(done.pd.sel === 6 && done.okOff === false, `${board}: 6 taps on the hand choose 6, "Hand back" lights up`);
    t = await tray();
    ok(!t.pd && t.hand === 6, `${board}: the discard went through: 6 cards left`, t);
    ok(t.thief.length === 2 && t.pa === "robber", `${board}: then the robber / pirate dock is offered (step 2)`, t);
    await page.locator('[data-thief="pirate"]').tap({ timeout: 4000 });
    await G(() => { const g = window.__colonistGame; const cur = g.currentPlayer; g._commitRobber(cur, g.chooseRobberHex(cur)); }); await sleep(900);
    await G(() => { const g = window.__colonistGame; if (g.robberVictimOptions?.length) { g.stealFromVictim(g.currentPlayer, g.robberVictimOptions[0]); g.robberContext = null; g.robberVictimOptions = []; g.render(); } }); await sleep(300);
    st = await G(() => { const g = window.__colonistGame; return { pa: g.pendingAction, vic: g.robberVictimOptions?.length || 0, blocked: g._robberInProgress(), phase: g.phase }; });
    ok(!st.blocked && st.phase === "main", `${board}: the 7 is over (no robber left pending), the turn goes on`, st);
    recs = await m7();
    recs = recs.slice(-1);
    ok(recs.length === 1 && recs[0].disc.filter((d) => d.seat === 0).length === 1 && !inv(recs).length, `${board}: the 7 just played: one 7 recorded, exactly one discard and one move`, { n: recs.length, bad: inv(recs), recs: JSON.stringify(recs).slice(0, 400) });
    await unforce();

    // ── 2b. exactly at the limit: nothing to hand back ──
    await G(() => window.__colonistGame.handleHumanEndTurn());
    ok(await humanTurn(), `${board}: next human turn`);
    await setHand({ wood: 3, brick: 2, sheep: 1, wheat: 1, ore: 0 }); await force7();
    await G(() => window.__colonistGame.handleHumanRoll()); await sleep(1800);
    t = await tray();
    ok(!t.pd && t.pa === "robber", `${board}: 7 cards (the limit): no discard, the robber / pirate move is next`, t);
    await G(() => { const g = window.__colonistGame; const cur = g.currentPlayer; g._commitRobber(cur, g.chooseRobberHex(cur)); }); await sleep(600);
    await G(() => { const g = window.__colonistGame; if (g.robberVictimOptions?.length) { g.stealFromVictim(g.currentPlayer, g.robberVictimOptions[0]); g.robberContext = null; g.robberVictimOptions = []; g.render(); } });
    await unforce();

    // ── 2c. a BOT rolls the 7 while the human is above the limit ──
    await G(() => window.__colonistGame.handleHumanEndTurn()).catch(() => {});
    for (let i = 0; i < 400 && !(await G(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && g.phase === "pre_roll"; })); i += 1) { await G(() => window.__humanStep()); await sleep(40); }
    await setHand({ wood: 3, brick: 3, sheep: 2, wheat: 2, ore: 1 }); // 11
    await force7();
    const n0 = (await m7()).length;
    await G(() => { const g = window.__colonistGame; g.handleHumanRoll(); }); // (my own 7 first, so the next roll is a bot's)
    await sleep(1500);
    // my own 7: discard 5 through the tray, then move
    t = await tray();
    if (t.pd) await tapDiscard(t.pd.count);
    await G(() => { const g = window.__colonistGame; if (g.pendingAction === "robber") g._commitRobber(g.currentPlayer, g.chooseRobberHex(g.currentPlayer)); }); await sleep(500);
    await G(() => { const g = window.__colonistGame; if (g.robberVictimOptions?.length) { g.stealFromVictim(g.currentPlayer, g.robberVictimOptions[0]); g.robberContext = null; g.robberVictimOptions = []; g.render(); } });
    await G(() => { window.__m7.cur = null; const me = window.__colonistGame.players.find((p) => p.isHuman); me.resources = { wood: 3, brick: 3, sheep: 2, wheat: 2, ore: 1 }; window.__colonistGame.render(); });
    await G(() => window.__colonistGame.handleHumanEndTurn()); // bots now roll 7s (still forced)
    let seenPd = null;
    for (let i = 0; i < 400; i += 1) { const x = await tray(); if (x.pd && !(await G(() => window.__colonistGame.currentPlayer.isHuman))) { seenPd = x; break; } await sleep(50); }
    ok(!!seenPd && seenPd.pd.mine && seenPd.pd.count === Math.floor(seenPd.hand / 2) && seenPd.ok, `${board}: a bot's 7 with the human above the limit: the discard tray comes up on the bot's turn`, seenPd);
    await unforce();
    if (seenPd) await tapDiscard(seenPd.pd.count);
    await G(() => { window.__fast = true; });
    for (let i = 0; i < 600; i += 1) { if (await G(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && !g.pendingDiscard && !g._robberInProgress() && (g.phase === "pre_roll" || g.phase === "main"); })) break; await G(() => window.__humanStep()); await sleep(50); }
    recs = await m7();
    ok(await G(() => window.__colonistGame.currentPlayer.isHuman), `${board}: after the human's discard the bots finish their 7 and the turn comes back to the human`);
    ok(!inv(recs).length && recs.length > n0, `${board}: every recorded 7 (${recs.length}) has exact discards and one move`, inv(recs).slice(0, 3));

    // ── 2d. a raised limit on a Seafarers board ──
    await start({ board, discardLimit: 10 });
    ok(await G(() => window.__colonistGame._discardLimit()) === 10, `${board}: More rules > Discard limit 10 is kept on a Seafarers board`);
    ok(await humanTurn(), `${board}: human turn (limit 10)`);
    await setHand({ wood: 3, brick: 3, sheep: 2, wheat: 2, ore: 0 }); await force7(); // 10: no discard
    await G(() => window.__colonistGame.handleHumanRoll()); await sleep(1800);
    t = await tray();
    ok(!t.pd && t.pa === "robber", `${board}: limit 10, 10 cards: nothing to hand back`, t);
    await G(() => { const g = window.__colonistGame; g._commitRobber(g.currentPlayer, g.chooseRobberHex(g.currentPlayer)); }); await sleep(500);
    await unforce();
    await G(() => window.__colonistGame.handleHumanEndTurn());
    ok(await humanTurn(), `${board}: human turn again (limit 10)`);
    await setHand({ wood: 4, brick: 3, sheep: 2, wheat: 2, ore: 0 }); await force7(); // 11 -> hands back 5
    await G(() => window.__colonistGame.handleHumanRoll()); await sleep(1800);
    t = await tray();
    ok(t.pd && t.pd.count === 5, `${board}: limit 10, 11 cards: hands back 5`, t);
    await unforce();
    await tapDiscard(5);
    await G(() => { const g = window.__colonistGame; if (g.pendingAction === "robber") g._commitRobber(g.currentPlayer, g.chooseRobberHex(g.currentPlayer)); }); await sleep(500);
    await G(() => { const g = window.__colonistGame; if (g.robberVictimOptions?.length) { g.stealFromVictim(g.currentPlayer, g.robberVictimOptions[0]); g.robberContext = null; g.robberVictimOptions = []; g.render(); } }); await sleep(300);
  }

  // ── 2d2. a new game on a smaller Seafarers board: the pirate does not glide from the old game's hex (that hex id is not on the new board: the frame threw) ──
  let big = null;
  for (let sd = 1; sd < 40 && !big; sd += 1) {
    const r = await G(async (sd) => { const g = window.__colonistGame; g._seaSeedOverride = sd; g.startNewGame({ mode: "classic", board: "randsea", numBots: 3, winPoints: 14 }); await new Promise((r) => setTimeout(r, 400)); return { n: g.geometry.hexes.length, pirate: g.sea.pirateHexId }; }, sd);
    if (r.pirate >= 54) big = r;
  }
  ok(!!big, "a Random Seafarers board with its pirate beyond hex 53 is found", big);
  await sleep(600);
  const e0 = errors.length;
  await G(() => { window.__colonistGame.startNewGame({ mode: "classic", board: "seafarers", numBots: 3, winPoints: 14 }); }); await sleep(1500);
  ok(errors.length === e0, "a new game on the 54-hex Seafarers board after a 56-70 hex one: the board draws at once (the pirate does not glide from a hex of the old game)", errors.slice(e0, e0 + 2));

  // ── 2e. Rush + Seafarers (limit 9) ──
  for (const [cards, owed] of [[9, 0], [10, 5]]) {
    await start({ board: "seafarers", mode: "rush" });
    const rush = await G(() => { const g = window.__colonistGame; return { rush: g.isRush(), sea: !!g.sea, limit: g._discardLimit() }; });
    if (cards === 9) ok(rush.rush && rush.sea && rush.limit === 9, "Rush + Seafarers starts, the limit is 9", rush);
    await G((n) => { const g = window.__colonistGame; const me = g.players.find((p) => p.isHuman); me.resources = { wood: Math.ceil(n / 4), brick: Math.ceil((n - 1) / 4), sheep: Math.ceil((n - 2) / 4), wheat: Math.ceil((n - 3) / 4), ore: 0 }; g.rollDice = () => { delete g.rollDice; return { d1: 3, d2: 4, total: 7 }; }; g._rushRoll(); }, cards);
    await sleep(400);
    t = await tray();
    if (owed) {
      ok(t.pd && t.pd.count === owed && t.ok && t.hand === cards, `Rush + Seafarers: ${cards} cards: the tray asks for ${owed}`, t);
      await tapDiscard(owed);
      await sleep(200);
    } else ok(!t.pd, `Rush + Seafarers: ${cards} cards (the limit) hand nothing back`, t);
    for (let i = 0; i < 200 && (await G(() => window.__colonistGame.rush.seven)); i += 1) { await G(() => { const g = window.__colonistGame; if (g.pendingAction === "robber") g._commitRobber(g.players.find((p) => p.isHuman), g.chooseRobberHex(g.players.find((p) => p.isHuman))); if (g.robberVictimOptions?.length) { g.stealFromVictim(g.players.find((p) => p.isHuman), g.robberVictimOptions[0]); g.robberContext = null; g.robberVictimOptions = []; } }); await sleep(100); }
    recs = await m7();
    ok(recs.length >= 1 && !inv(recs.slice(0, 1)).length && !(await G(() => window.__colonistGame.rush.seven)) && (!owed || recs[0].disc[0]?.left === cards - owed), `Rush + Seafarers: ${cards} cards: the 7 ended with exactly ${owed} handed back and one move`, { bad: inv(recs.slice(0, 1)), disc: recs[0]?.disc });
  }

  // ── 3. the strip and the real hand over a played game ──
  await start({ board: "seafarers", winPoints: 15 });
  const stripCheck = () => G(() => {
    const g = window.__colonistGame, S = (r) => Object.values(r).reduce((a, b) => a + b, 0), bad = [];
    document.querySelectorAll('#playerStrip [data-seat], #scoreboard [data-seat]').forEach((el) => {
      const seat = +el.dataset.seat, s = el.querySelector('[data-stat="cards"]'); if (!s) return;
      if (+s.textContent.trim() !== S(g.players[seat].resources)) bad.push(`seat ${seat}: strip ${s.textContent.trim()} real ${S(g.players[seat].resources)}`);
    });
    g.players.forEach((p) => { const h = g._publicHand(p); if (h.known && S(h.known) + h.unknown !== S(p.resources) || h.unknown < 0) bad.push(`tracker seat ${p.id}: ${S(h.known)}+${h.unknown} vs ${S(p.resources)}`); });
    return bad;
  });
  // gold: two picks by touch, on a bot's turn or mine: the hand grows by 2, the bank shrinks by 2, the chip says so
  await humanTurn();
  const g0 = await G(() => { const g = window.__colonistGame, me = g.players.find((p) => p.isHuman), S = (r) => Object.values(r).reduce((a, b) => a + b, 0); const o = { hand: S(me.resources), bank: S(g.bank) }; g.sea.payGold([2, 0, 0, 0], null, me); g.render(); return o; });
  await sleep(300);
  for (let i = 0; i < 2; i += 1) await page.locator('[data-gold="ore"]').tap({ timeout: 4000 });
  await sleep(500);
  const g1 = await G(() => { const g = window.__colonistGame, me = g.players.find((p) => p.isHuman), S = (r) => Object.values(r).reduce((a, b) => a + b, 0); return { hand: S(me.resources), bank: S(g.bank), chip: +document.querySelector('#playerStrip [data-seat="0"] [data-stat="cards"]').textContent.trim(), pending: !!g.sea.goldFor(me.id) }; });
  ok(g1.hand === g0.hand + 2 && g1.bank === g0.bank - 2 && g1.chip === g1.hand && !g1.pending, "gold: two picks by touch: +2 in the hand, -2 in the bank, the chip shows the new count", { g0, g1 });
  let checks = 0, drift = [], sevens = 0, golds = 0;
  for (let i = 0; i < 3000 && checks < 400; i += 1) {
    const r = await G(() => {
      const g = window.__colonistGame, me = g.players.find((p) => p.isHuman);
      if (g.winner) return "over";
      const gi = g.sea?.goldFor(me.id);
      if (gi) { const res = ["wood", "brick", "sheep", "wheat", "ore"].find((x) => g.bank[x] > 0); g.sea.pickGold(me, res); g.render(); return "gold"; }
      if (g.phase === "main" && g.currentPlayer?.isHuman && !g.pendingDiscard && !g._robberInProgress() && Math.random() < 0.5) { // sea spends: a ship, a bank trade
        if (me.resources.wood >= 1 && me.resources.sheep >= 1 && g.sea.aiBuildShip) { const plan = g._aiPlan(me); const goal = plan.goals.find((x) => x.via === "ship"); if (goal && g.sea.aiBuildShip(me, goal.edge)) { g.render(); return "ship"; } }
      }
      return window.__humanStep({ sloppy: 0.2 });
    });
    if (r === "over") break; if (r === "gold") golds += 1;
    await sleep(r === "wait" ? 60 : 25);
    if (i % 3 === 0) { const bad = await stripCheck(); checks += 1; if (bad.length) { await sleep(700); const again = await stripCheck(); if (again.length) drift.push(...again, await G(() => window.__ring.join(" ")), await G(() => window.__colonistGame.phase + " cur" + window.__colonistGame.currentPlayerIndex)); } }
    if (i % 40 === 0 && (await G(() => { const g = window.__colonistGame; return g.currentPlayer?.isHuman && g.phase === "pre_roll" && !g.pendingDiscard && !g.robberBusy && !g._robberInProgress() && !g._humanRolling && !g.rollDiceBtn?.disabled; }))) { /* a forced 7 now and then, hand big */ await G(() => { const g = window.__colonistGame; const me = g.players.find((p) => p.isHuman); window.__m7.cur = null; me.resources.wood += 4; me.resources.brick += 4; g.rollDice = () => { delete g.rollDice; return { d1: 3, d2: 4, total: 7 }; }; }); sevens += 1; }
  }
  // a bot's steal in the middle of its turn (a Knight before the roll, the pirate): the chips follow within 300 ms, not at the end of its move
  const steal = await G(async () => {
    const g = window.__colonistGame, S = (r) => Object.values(r).reduce((a, b) => a + b, 0), me = g.players.find((p) => p.isHuman), bot = g.players.find((p) => !p.isHuman), out = {};
    const shows = () => [...document.querySelectorAll('#playerStrip [data-seat]')].map((el) => [+el.dataset.seat, +el.querySelector('[data-stat="cards"]').textContent.trim()]);
    const wrong = () => shows().filter(([seat, n]) => n !== S(g.players[seat].resources)).length;
    me.resources.wood += 3; g.render(); out.before = wrong();
    const hex = g.geometry.hexes.find((h) => h.resource !== "sea" && h.id !== g.robberHexId && h.nodes.some((n) => g.geometry.nodes[n].owner === me.id));
    if (!hex) return { skip: true };
    g.moveRobberAndSteal(bot, hex.id);
    await new Promise((r) => setTimeout(r, 300)); out.after = wrong(); return out;
  });
  ok(steal.skip || (steal.before === 0 && steal.after === 0), "a bot's steal mid-turn: the chips show the real hands 300 ms later (before this fix they waited for the bot's next render, ~0.8 s)", steal);
  const recs3 = await m7();
  ok(checks >= 40 && !drift.length, `strip count == real hand on every chip and row over ${checks} checks (${golds} gold picks, ${recs3.length} sevens), tracker never above the hand`, drift.slice(0, 12));
  recs3.length && ok(!inv(recs3.slice(0, -1)).length, `the played game (${recs3.length} sevens): every finished 7 right`, inv(recs3.slice(0, -1)).slice(0, 3));
  ok(!errors.length, "no page errors", { errors: errors.slice(0, 2), stacks: stacks.slice(0, 2) });
  await b.close();
}

(async () => {
  if (process.env.ONLY !== "browser") await headless();
  if (process.env.ONLY !== "headless") await browser();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
