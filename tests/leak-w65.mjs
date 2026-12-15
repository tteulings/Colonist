// w65 hidden-information leak test (black box). Question: does a bot decide ONLY from what its seat may know (own hand, own dev cards, public
// info: board, hand sizes, bank, dev-deck size, the public card tracker incl. the floors that seat knows, its own steals)?
//
// Method. Seeded all-bot games are played headless through the bot host (src/sim/bots/host.js). At sampled prompts (set-up spot, set-up road,
// pre-roll knight, main-phase step, discard, robber tile, steal victim, Year of Plenty, Monopoly, free road, plus a synthetic trade offer to
// accept / decline) the deciding seat `me` is asked for its answer on the real position and on TWINS of it: positions that differ only in
// what `me` cannot see and that stay consistent with everything `me` can see:
//   hands: opponents' hand compositions are permuted AMONG the opponents (hand sizes, bank and every opponent's floor that `me` knows,
//          floorOf(g, me, q), kept; the proposer of an offer on the table keeps what it offers);
//   dev:   opponents' unplayed dev cards and hidden VP cards are re-dealt with the deck (counts per seat kept, VP total adjusted, nobody at the
//          win), the deck gets the rest in a new order;
//   deck:  the dev deck order only.
// The bot answers every twin with the same Math.random seed and a fresh bot object. A different answer is a LEAK, with two exceptions that
// are not: (a) a player-trade offer whose partner would answer differently in the other twin (the planner asks the partner bot's own verdict,
// = the offer / answer protocol; shown as "p"); (b) the search bots' FINAL answer under dev/deck twins: their sampler (determinize) builds one
// pool from the deck plus the opponents' cards and shuffles it, so the same seed gives other worlds from another pool ORDER while the
// distribution is the same. Those cells are read against the search's own seed noise; what is pointwise valid for a search bot is (1) the
// root: agent.prepare (the moves it will race and their priors), compared on every twin kind, and (2) the sampler itself (pointwise for
// hands twins, by distribution for dev twins). A control (the real position asked twice) must agree, and the test checks it leaves the game
// exactly as it found it. Extra checks: an offer to a person (every opponent flagged human), and the live worker path (src/master/worker.js:
// agent.decide* after loadPosition) with the page's tracker and without it (what the page sends after a reload: _aiTrkOut() is null).
// w65 after the fix (src/sim/core/player-view.js): the search runs on the seat's canonical position, so its final answer is pointwise the
// same under every twin kind too. Added: (1) the worker PAYLOAD: the page's request (src/master.js MasterMixin._masterMsg, = redact(g, seat))
// must be byte-identical on every twin (it carries nothing the seat cannot see) and must hold no opponent's true hand where a twin differs;
// a fresh headless game that loads it (worker.js loadPosition) must answer the same on every twin; (2) a reload / resume: serializeState ->
// loadFromStorage keeps the tracker (estimates and floors), and a payload made after the reload equals the one before.
// Exit code 1 on any leak (cells, root candidate sets, offers to a person, sampler, payload, worker answers, reload).
//
//   node tests/leak-w65.mjs [--games 11] [--cap 30] [--seed 1] [--quick] [--json out.json]    (11 games ~15 s; --games 33 --cap 80 ~45 s)
// Read-only: changes no engine or bot code. Search bots run on a tiny counted budget (the information model does not depend on it).
import { bootCore } from "../src/sim/node.js";
import * as S from "../src/sim/index.js";
import { MasterMixin } from "../src/master.js";

const args = Object.fromEntries(process.argv.slice(2).map((a, i, A) => (a.startsWith("--") ? [a.slice(2), A[i + 1] && !A[i + 1].startsWith("--") ? A[i + 1] : true] : null)).filter(Boolean));
const QUICK = !!args.quick;
const GAMES = +(args.games ?? (QUICK ? 4 : 11)), CAP = +(args.cap ?? (QUICK ? 8 : 30)), SEED = +(args.seed ?? 1);
const RES = ["wood", "brick", "sheep", "wheat", "ore"], DEV = ["knight", "roadBuilding", "yearOfPlenty", "monopoly"];
const BOTS = ["simple", "beginner", "intermediate", "trader", "shark", "builder", "expert", "master", "super", "superplus", "grandmaster"];
const SEARCH = new Set(["master", "super", "superplus", "grandmaster"]);
const KINDS = ["setupSettlement", "setupRoad", "preRoll", "main", "discard", "moveRobber", "steal", "yearOfPlenty", "monopoly", "freeRoad", "respondTrade"];
const { mulberry32, snapshot, restore, sampleView, floorOf, DEALS, suspended, probe } = S;

const g = bootCore();
const budget = (id) => ({ n: 4, timeMs: id === "master" ? 0 : 4, rollClock: id !== "master", timeSlice: id !== "master", depth: 2, setupDepth: 3, earlyZ: 3, earlyMin: 4,
  wallCapMs: 1e9, capMs: 1e9, ...(id === "superplus" || id === "grandmaster" ? { leaf: "gbm" } : {}) });
const mkBot = (id, seed = 0) => (SEARCH.has(id) ? S.createBot(id, { agent: S.makeMaster({ ...budget(id), seed }) }) : S.createBot(id));
const hash = (...xs) => { let h = 2166136261; for (const x of xs) for (const c of String(x) + "|") { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const canon = (a) => (a == null ? "null" : JSON.stringify(a, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().filter((x) => !(v[x] === 0 && RES.includes(x))).map((x) => [x, v[x]])) : v))); // (a hand's zero counts dropped)
const sum = (h) => RES.reduce((a, r) => a + (h[r] || 0), 0);
const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ── the whole mutable state a decision may touch, and putting it back ──
function capture() {
  const t = g._aiCardTrack, live = t?.players === g.players; // (a tracker of an earlier game on this object is stale: put back as it was)
  return { snap: snapshot(g), trk0: t, trk: live ? structuredClone({ est: t.est, fp: t.fp, fo: t.fo, lb: t.lb }) : null, deals: [...DEALS], noTrk: g.__noTrk,
    x: { devPick: g.devPick ? structuredClone(g.devPick) : null, victims: (g.robberVictimOptions || []).slice(), busy: g.robberBusy }, players: g.players.map((p) => p.isHuman) };
}
function reset(B) {
  restore(g, B.snap);
  g._aiCardTrack = B.trk ? { players: g.players, ...structuredClone(B.trk) } : B.trk0;
  DEALS.clear(); B.deals.forEach((d) => DEALS.add(d));
  g.__noTrk = B.noTrk; g.devPick = B.x.devPick ? structuredClone(B.x.devPick) : null; g.robberVictimOptions = B.x.victims.slice(); g.robberBusy = B.x.busy;
  g.players.forEach((p, i) => { p.isHuman = B.players[i]; });
}
const fingerprint = (engine) => { const { logEntries, stats, ...st } = g.serializeState(); return JSON.stringify([st, g._aiTrkOut(), [...DEALS], engine._offers, g.__noTrk ?? null]); };

// ── twins: only what seat `me` cannot see differs; consistent with all it can see ──
/** hands: permute card kinds among the opponents (sizes, bank, known floors kept). extra[q] = more floor (an offer's give). */
function twinHands(me, rnd, extra = {}) {
  const opp = g.players.filter((p) => p.id !== me), orig = opp.map((p) => ({ ...p.resources }));
  const fl = opp.map((p) => { const f = floorOf(g, me, p.id) || {}; return Object.fromEntries(RES.map((r) => [r, Math.max(f[r] || 0, extra[p.id]?.[r] || 0)])); });
  if (opp.some((p, i) => RES.some((r) => p.resources[r] < fl[i][r]))) return false; // a floor above the hand: the tracker is off (counted as no twin)
  for (let it = 0; it < 60; it++) {
    const a = Math.floor(rnd() * opp.length), b = Math.floor(rnd() * opp.length);
    if (a === b) continue;
    const A = opp[a].resources, Bh = opp[b].resources;
    const xs = RES.filter((r) => A[r] > fl[a][r]), ys = RES.filter((r) => Bh[r] > fl[b][r]);
    if (!xs.length || !ys.length) continue;
    const x = xs[Math.floor(rnd() * xs.length)], y = ys[Math.floor(rnd() * ys.length)];
    if (x === y) continue;
    A[x]--; A[y]++; Bh[y]--; Bh[x]++;
  }
  return opp.some((p, i) => RES.some((r) => p.resources[r] !== orig[i][r]));
}
/** dev: re-deal the opponents' hidden dev cards (unplayed + VP) with the deck; per seat the count of old cards (incl. VP) and of cards bought
 *  this turn (never VP: a bought VP card is in devVictoryPoints) is kept; the VP total follows the VP cards; nobody reaches the win. */
function twinDev(me, rnd) {
  const opp = g.players.filter((p) => p.id !== me);
  const before = JSON.stringify([opp.map((p) => [p.devCards, p.newDevCards, p.devVictoryPoints]), g.devDeck]);
  for (let tries = 0; tries < 8; tries++) {
    const pool = g.devDeck.slice(), cnt = [];
    opp.forEach((p) => { let old = p.devVictoryPoints, nw = 0; DEV.forEach((t) => { for (let k = 0; k < p.devCards[t]; k++) pool.push(t); for (let k = 0; k < p.newDevCards[t]; k++) pool.push(t); old += p.devCards[t]; nw += p.newDevCards[t]; }); for (let k = 0; k < p.devVictoryPoints; k++) pool.push("victoryPoint"); cnt.push([old, nw]); });
    shuffle(pool, rnd);
    const deal = [];
    let ok = true;
    opp.forEach((p, i) => {
      const d = { dev: Object.fromEntries(DEV.map((t) => [t, 0])), nd: Object.fromEntries(DEV.map((t) => [t, 0])), vp: 0 };
      for (let k = 0; k < cnt[i][1]; k++) { const j = pool.findIndex((c) => c !== "victoryPoint"); if (j < 0) { ok = false; return; } d.nd[pool.splice(j, 1)[0]]++; }
      for (let k = 0; k < cnt[i][0]; k++) { const c = pool.pop(); if (c === "victoryPoint") d.vp++; else d.dev[c]++; }
      if (p.victoryPoints - p.devVictoryPoints + d.vp >= g.winPoints) ok = false;
      deal.push(d);
    });
    if (!ok) continue;
    opp.forEach((p, i) => { const d = deal[i]; p.victoryPoints += d.vp - p.devVictoryPoints; p.devVictoryPoints = d.vp; p.devCards = d.dev; p.newDevCards = d.nd; });
    g.devDeck = pool;
    return JSON.stringify([opp.map((p) => [p.devCards, p.newDevCards, p.devVictoryPoints]), g.devDeck]) !== before;
  }
  return false;
}
function twinDeck(me, rnd) { const b = g.devDeck.join(); shuffle(g.devDeck, rnd); return g.devDeck.join() !== b; }
const TWINS = { hands: twinHands, dev: twinDev, deck: twinDeck };

/** Is any opponent's hand composition hidden from `me` (a hands twin exists)? Most of the time the public floors pin every hand: only steals hide cards. */
function handsHidden(me) {
  const opp = g.players.filter((p) => p.id !== me).map((p) => { const f = floorOf(g, me, p.id) || {}; return RES.filter((r) => p.resources[r] > (f[r] || 0)); });
  return opp.some((xs, a) => xs.length && opp.some((ys, b) => b !== a && ys.some((y) => xs.some((x) => x !== y))));
}
const ckey = (id, kind, me) => id + kind + (handsHidden(me) ? "H" : "-");

// ── asking a bot ──
const NOB = { ms: Infinity, nodes: Infinity, deadline: Infinity, spent: () => 0 };
function ctxFor(engine, prompt, offers = null) {
  return { game: g, engine: offers ? { _offers: offers } : engine, seat: prompt.actor, prompt, adoptOk: false, adopt() {}, isLegal: (a) => engine.isLegal(a, { prompt }).ok,
    enumerate: (max = 200) => engine.enumerate(prompt.actor, { prompt, max }), warn() {}, rng: mulberry32(4242 + prompt.actor), note() {}, sim: null, signal: null, humanTrade: false, budget: NOB };
}
function ask(engine, B, botId, prompt, seed, mut, offers = null, agentSeed = 0) {
  reset(B);
  if (mut && !mut()) return { skip: true };
  Math.random = mulberry32(seed);
  const bot = mkBot(botId, agentSeed);
  return { a: canon(bot.decide(null, { ...prompt }, null, ctxFor(engine, prompt, offers))) };
}
/** Would partner `to` take this deal (its own verdict, its own hand)? (the planner's protocol: asked in turn, the first yes gets it) */
function dealOk(act) {
  const give = Object.fromEntries(RES.map((r) => [r, act.give[r] || 0])), want = Object.fromEntries(RES.map((r) => [r, act.want[r] || 0]));
  const q = g.players[act.to[0]];
  return RES.every((r) => q.resources[r] >= want[r]) && g._aiTradeVerdict(q, give, want, g.players[act.actor]).ok;
}
/** a difference between two twins' answers that the partners' answers explain (not a leak) */
function explainedByPartner(B, aX, mutX, aY, mutY) {
  const offX = aX && JSON.parse(aX), offY = aY && JSON.parse(aY);
  const test = (off, mut) => { if (!off || off.type !== "offerTrade") return false; reset(B); if (mut) mut(); return !dealOk(off); };
  return test(offX, mutY) || test(offY, mutX);
}

// ── tallies ──
const T = {}; // T[bot][kind][twin] = { n, leak, ok, why: Map }
const cell = (bot, kind, tw) => (((T[bot] ||= {})[kind] ||= {})[tw] ||= { n: 0, leak: 0, partner: 0, ex: [] });
const extra = { root: {}, nondet: 0, harness: 0, tested: 0, humanTrade: { n: 0, leak: 0, by: {}, ex: [] }, sampler: { n: 0, diff: 0, depleted: 0, ex: [] }, devDist: [], worker: { withTrk: { n: 0, leak: 0 }, noTrk: { n: 0, leak: 0 }, fallback: { n: 0, truth: 0 }, ex: [] }, seedNoise: {},
  payload: { n: 0, differ: 0, truth: 0, hidden: 0, ex: [] }, loaded: { n: 0, leak: 0, ex: [] }, reload: { n: 0, lost: 0, payload: 0 } };
const gw = bootCore({ fresh: true }); // the worker's own headless copy (src/master/worker.js: bootCore + loadPosition)
const counts = {}; // tests per bot x kind

function testPrompt(engine, prompt, botId, gi, step) {
  const me = prompt.actor, B = capture(), fp0 = fingerprint(engine), rnd0 = Math.random;
  const seed = hash(SEED, gi, step, "s");
  try {
    let offers = null, kind = prompt.kind, pr = prompt, extraFloor = {};
    if (kind === "respondTrade") { // the real bot-to-bot offers are planned (always yes): ask about a synthetic offer from the seat to move instead
      const from = g.currentPlayerIndex, F = g.players[from], P = g.players[me];
      const gives = RES.filter((r) => F.resources[r] > 0), wants = RES.filter((r) => P.resources[r] > 0);
      if (from === me || !gives.length || !wants.length) return;
      const rr = mulberry32(seed ^ 77), give = { [gives[Math.floor(rr() * gives.length)]]: 1 }, want = { [wants[Math.floor(rr() * wants.length)]]: 1 };
      if (Object.keys(give)[0] === Object.keys(want)[0]) return;
      offers = [{ id: 9001, from, to: [me], give, want, answered: {} }];
      pr = { kind: "respondTrade", actor: me, offer: 9001, from };
      extraFloor = { [from]: give }; // the offer on the table tells everyone the proposer holds it
    }
    const base = ask(engine, B, botId, pr, seed, null, offers), again = ask(engine, B, botId, pr, seed, null, offers);
    if (base.a !== again.a) { extra.nondet++; return; }
    extra.tested++;
    counts[ckey(botId, kind, me)] = (counts[ckey(botId, kind, me)] || 0) + 1;
    const twins = SEARCH.has(botId) ? [["hands", 1], ["dev", 2], ["deck", 3]] : [["hands", 1], ["hands", 2], ["dev", 3], ["deck", 4]];
    for (const [tw, k] of twins) {
      const tseed = hash(SEED, gi, step, tw, k);
      const mut = () => (tw === "hands" ? twinHands(me, mulberry32(tseed), extraFloor) : TWINS[tw](me, mulberry32(tseed)));
      const r = ask(engine, B, botId, pr, seed, mut, offers);
      if (r.skip) continue;
      const c = cell(botId, kind, tw); c.n++;
      if (r.a === base.a) continue;
      if (explainedByPartner(B, base.a, null, r.a, mut)) { c.partner++; continue; }
      c.leak++;
      if (c.ex.length < 3) c.ex.push({ game: gi, turn: g.turn, seat: me, real: base.a, twin: r.a });
    }
    if (SEARCH.has(botId) && ["main", "moveRobber", "setupSettlement"].includes(kind)) rootCands(B, botId, me, kind, gi, step, extraFloor);
    if (SEARCH.has(botId) && ["main", "moveRobber", "setupSettlement"].includes(kind)) { // the search's own noise: the same position, another agent seed
      const r = ask(engine, B, botId, pr, seed, null, offers, 1);
      const c = (extra.seedNoise[botId + ":" + kind] ||= { n: 0, diff: 0 }); c.n++; if (r.a !== base.a) c.diff++;
    }
    // the sampler (determinize, the search's and W's one information model): hands twins must give the same worlds, seed for seed
    if (kind !== "respondTrade" && g._aiCardTrack) {
      const world = (mut) => { reset(B); if (mut && !mut()) return null; sampleView(g, "decider", me, mulberry32(seed ^ 0x5eed)); return JSON.stringify(g.players.filter((p) => p.id !== me).map((p) => p.resources)); };
      const w0 = world(null), w1 = world(() => twinHands(me, mulberry32(hash(SEED, gi, step, "sv")), extraFloor));
      if (w1 != null) {
        extra.sampler.n++;
        if (w0 !== w1) { extra.sampler.diff++; reset(B); const dep = RES.some((r) => g.bank[r] <= 1); if (dep) extra.sampler.depleted++; if (extra.sampler.ex.length < 4) extra.sampler.ex.push({ game: gi, turn: g.turn, me, bank: { ...g.bank }, w0, w1 }); }
      }
      if (extra.devDist.length < 12 && g.players.some((p) => p.id !== me && (DEV.some((t) => p.devCards[t]) || p.devVictoryPoints))) extra.devDist.push(devDistribution(B, me, seed));
    }
    // a human partner: the planner only puts an offer in front of a person who can pay it (game-core _aiTryPlayerTrade)
    if (kind === "main" && g.currentPlayerIndex === me) humanPartner(B, me, seed, gi, botId);
    // the live worker path (src/master/worker.js decide): the page sends trk = _aiTrkOut(); after a reload that is null
    if (SEARCH.has(botId) && (kind === "main" || kind === "moveRobber") && extra.worker.withTrk.n < 2 * CAP) workerPath(B, botId, me, kind, seed, gi);
    if (SEARCH.has(botId) && (kind === "main" || kind === "moveRobber" || kind === "setupSettlement") && extra.payload.n < 3 * CAP) payloadCheck(B, botId, me, kind, seed, gi, step, extraFloor);
    if (extra.reload.n < CAP && (kind === "main" || kind === "discard" || kind === "steal")) reloadCheck(B, me);
  } finally {
    reset(B); Math.random = rnd0;
    const fp1 = fingerprint(engine);
    if (fp1 !== fp0) { extra.harness++; if (process.env.LEAK_DEBUG) console.error("not put back:", prompt.kind, botId, firstDiff(JSON.parse(fp0), JSON.parse(fp1))); }
  }
}

const firstDiff = (a, b, path = "") => { if (JSON.stringify(a) === JSON.stringify(b)) return null; if (a && b && typeof a === "object" && typeof b === "object") { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = firstDiff(a[k], b[k], path + "." + k); if (d) return d; } } return `${path}: ${JSON.stringify(a)?.slice(0, 200)} -> ${JSON.stringify(b)?.slice(0, 200)}`; };

/** The search's root, before any future is sampled: agent.prepare (the candidate moves it will race and, main phase, their priors =
 *  gbmProbs right after each move on the position as it is). Pointwise valid for every twin kind (no sampler involved). */
function rootCands(B, botId, me, kind, gi, step, extraFloor) {
  const K = { main: "main", moveRobber: "robber", setupSettlement: "setup" }[kind];
  const run = (mut) => {
    reset(B); if (mut && !mut()) return null;
    Math.random = mulberry32(hash(SEED, gi, step, "rc"));
    const A = S.makeMaster(budget(botId)), P = g.players[me];
    const X = suspended(g, () => A.prepare(g, P, K, g._masterBaseInit || ((pp) => g.getBestInitialSettlementNode(pp))));
    if (!X) return { set: "null", order: "null", pri: "null" };
    const nm = X.named();
    const cs = nm.map((x) => canon(x.c));
    return { set: JSON.stringify(cs.slice().sort()), order: JSON.stringify(cs), pri: canon(nm.map((x) => (x.prior == null ? null : +x.prior.toFixed(9)))) };
  };
  const a = run(null);
  for (const [tw, k] of [["hands", 1], ["dev", 2], ["deck", 3]]) {
    const tseed = hash(SEED, gi, step, "rc", tw, k);
    const b = run(() => (tw === "hands" ? twinHands(me, mulberry32(tseed), extraFloor) : TWINS[tw](me, mulberry32(tseed))));
    if (!b) continue;
    const c = ((extra.root[botId + ":" + kind] ||= {})[tw] ||= { n: 0, set: 0, order: 0, pri: 0, ex: [] }); c.n++;
    if (a.set !== b.set) {
      c.set++;
      const A = JSON.parse(a.set), Bs = JSON.parse(b.set);
      if (c.ex.length < 2) c.ex.push({ game: gi, turn: g.turn, seat: me, real: A.filter((x) => !Bs.includes(x)).join(" "), twin: Bs.filter((x) => !A.includes(x)).join(" ") });
    } else if (a.order !== b.order) c.order++;
    else if (a.pri !== b.pri) c.pri++;
  }
}

function humanPartner(B, me, seed, gi, botId) {
  // every partner a person: no bot verdict is consulted, so only the planner's own check of the person's hand can tell the twins apart
  const run = (mut) => { reset(B); if (mut && !mut()) return null; g.players.forEach((p) => { if (p.id !== me) p.isHuman = true; });
    Math.random = mulberry32(seed); const r = probe(g, () => g.aiTryPlayerTrade(g.players[me]), { suspend: true }).result;
    return r?.type === "human" ? canon({ to: r.toPlayer.id, give: r.give, want: r.want }) : canon(r?.type ?? null); };
  const a = run(null);
  for (let k = 0; k < 2; k++) {
    const b = run(() => twinHands(me, mulberry32(hash(SEED, gi, me, "hp", k, g.turn))));
    if (b == null) continue;
    extra.humanTrade.n++; const hb = (extra.humanTrade.by[botId] ||= { n: 0, leak: 0 }); hb.n++;
    if (a !== b) { extra.humanTrade.leak++; hb.leak++; if (extra.humanTrade.ex.length < 3) extra.humanTrade.ex.push({ game: gi, turn: g.turn, seat: me, real: a, twin: b }); }
  }
}

function workerPath(B, botId, me, kind, seed, gi) {
  const decide = (mut, trkNull) => {
    reset(B); if (mut && !mut()) return null;
    if (trkNull) g._aiTrkLoad(null); // = loadPosition(g, { trk: null }): what the worker gets when the page's _aiTrkOut() is null
    Math.random = mulberry32(seed);
    const A = S.makeMaster(budget(botId)), P = g.players[me];
    const d = suspended(g, () => (kind === "main" ? A.decideMain(g, P) : A.decideRobber(g, P)));
    return canon(d ? d.choice : null);
  };
  { // white box: with no tracker, sampleView leaves every opponent's hand and dev cards as they truly are (it only shuffles the deck)
    reset(B); const truth = JSON.stringify(g.players.map((p) => [p.resources, p.devCards, p.newDevCards, p.devVictoryPoints]));
    g._aiTrkLoad(null); sampleView(g, "decider", me, mulberry32(seed));
    extra.worker.fallback.n++; if (JSON.stringify(g.players.map((p) => [p.resources, p.devCards, p.newDevCards, p.devVictoryPoints])) === truth) extra.worker.fallback.truth++;
  }
  for (const trkNull of [false, true]) {
    const a = decide(null, trkNull), b = decide(() => twinHands(me, mulberry32(hash(SEED, gi, g.turn, me, "wk"))), trkNull);
    if (b == null) continue;
    const c = trkNull ? extra.worker.noTrk : extra.worker.withTrk; c.n++;
    if (a !== b) { c.leak++; if (trkNull && extra.worker.ex.length < 3) extra.worker.ex.push({ game: gi, turn: g.turn, bot: botId, kind, real: a, twin: b }); }
  }
}

/** w65 the worker's request as the page builds it (src/master.js _masterMsg = redact): identical on every twin, and no opponent's true hand in it
 *  where the seat cannot know it; then the worker's answer on a fresh headless game that loads it (worker.js decide), on every twin. */
function payloadCheck(B, botId, me, kind, seed, gi, step, extraFloor) {
  const K = { main: "main", moveRobber: "robber", setupSettlement: "setup" }[kind];
  const msgOf = (mut) => { reset(B); if (mut && !mut()) return null; const P = g.players[me]; return MasterMixin._masterMsg.call(g, K, P); };
  const answer = (msg) => {
    const P = S.loadPosition(gw, JSON.parse(JSON.stringify(msg)));
    Math.random = mulberry32(seed);
    const A = S.makeMaster(budget(botId));
    const d = K === "setup" ? A.decideSetup(gw, P, gw._masterBaseInit) : K === "robber" ? A.decideRobber(gw, P) : A.decideMain(gw, P);
    return canon(d ? d.choice : null);
  };
  const m0 = msgOf(null), s0 = JSON.stringify([m0.state, m0.trk]), a0 = answer(m0);
  // the true hands of the opponents, and whether the seat can know them (a hands twin exists: then the payload must not carry them)
  reset(B);
  const hidden = handsHidden(me), truth = g.players.filter((p) => p.id !== me).map((p) => canon(p.resources)).join();
  const sent = m0.state.players.filter((p, q) => q !== me).map((p) => canon(p.resources)).join();
  extra.payload.n++;
  if (hidden) { extra.payload.hidden++; if (sent === truth) extra.payload.truth++; }
  for (const [tw, k] of [["hands", 1], ["dev", 2], ["deck", 3]]) {
    const tseed = hash(SEED, gi, step, "pl", tw, k);
    const m = msgOf(() => (tw === "hands" ? twinHands(me, mulberry32(tseed), extraFloor) : TWINS[tw](me, mulberry32(tseed))));
    if (!m) continue;
    if (JSON.stringify([m.state, m.trk]) !== s0) { extra.payload.differ++; if (extra.payload.ex.length < 3) extra.payload.ex.push({ game: gi, turn: g.turn, bot: botId, kind, tw, d: firstDiff([m0.state, m0.trk], [m.state, m.trk]) }); }
    const a = answer(m);
    extra.loaded.n++;
    if (a !== a0) { extra.loaded.leak++; if (extra.loaded.ex.length < 3) extra.loaded.ex.push({ game: gi, turn: g.turn, bot: botId, kind, tw, real: a0, twin: a }); }
  }
}
/** w65 a page reload in the middle of the game: the tracker comes back with the save (serializeState -> loadFromStorage), and the worker's
 *  request made after the reload is the one made before it (so the bots know after a reload what they knew before). */
function reloadCheck(B, me) {
  reset(B);
  if (!g._aiTrkOut()) return;
  const before = JSON.stringify(g._aiTrkOut()), m0 = MasterMixin._masterMsg.call(g, "main", g.players[me]);
  gw.onboardingHold = true; gw.loadFromStorage(JSON.parse(JSON.stringify(g.serializeState()))); gw.onboardingHold = false;
  gw.turnSerial = g.turnSerial; gw.players.forEach((p, i) => { p.isHuman = g.players[i].isHuman; p.strategy = g.players[i].strategy; });
  extra.reload.n++;
  if (JSON.stringify(gw._aiTrkOut()) !== before) extra.reload.lost++;
  const m1 = MasterMixin._masterMsg.call(gw, "main", gw.players[me]);
  [m0, m1].forEach((m) => { m.state.robberVictimOptions = []; m.state.pendingRobberFlow = null; }); // (a held reload resumes these later; the worker clears both: loadPosition)
  if (JSON.stringify([m1.state, m1.trk]) !== JSON.stringify([m0.state, m0.trk])) { extra.reload.payload++; if (process.env.LEAK_DEBUG) console.error("reload payload", firstDiff([m0.state, m0.trk], [m1.state, m1.trk])); }
}

/** The dev-card part of the sampler by distribution: the opponents' sampled holdings on the real position vs a dev twin, 300 seeds each;
 *  total-variation distance against the same measure between two halves of the real position's own samples (the noise floor). */
function devDistribution(B, me, seed) {
  // per opponent: the marginal of its sampled holding (count of each dev type, VP cards); TV averaged over the opponents
  const M = QUICK ? 400 : 1500, opp = g.players.filter((p) => p.id !== me).map((p) => p.id);
  const hist = (mut, s0) => { const H = opp.map(() => new Map()); for (let j = 0; j < M; j++) { reset(B); if (mut) mut(); sampleView(g, "decider", me, mulberry32(s0 + j)); opp.forEach((q, i) => { const p = g.players[q], k = DEV.map((t) => p.devCards[t] + p.newDevCards[t]).join() + "|" + p.devVictoryPoints; H[i].set(k, (H[i].get(k) || 0) + 1); }); } return H; };
  const tv = (A, Bm) => A.reduce((acc, a, i) => { let d = 0; new Set([...a.keys(), ...Bm[i].keys()]).forEach((k) => { d += Math.abs((a.get(k) || 0) - (Bm[i].get(k) || 0)); }); return acc + d / (2 * M); }, 0) / A.length;
  let twinOk = true; const mut = () => (twinOk = twinDev(me, mulberry32(seed ^ 0xd3)));
  const a = hist(null, 1), a2 = hist(null, 1e6), b = hist(mut, 2e6);
  // exactness: the pool the sampler shuffles (deck + every opponent's hidden cards) is the same multiset in both
  const poolOf = (m) => { reset(B); if (m) m(); const P = g.devDeck.slice(); g.players.forEach((p) => { if (p.id === me) return; DEV.forEach((t) => { for (let k = 0; k < p.devCards[t] + p.newDevCards[t]; k++) P.push(t); }); for (let k = 0; k < p.devVictoryPoints; k++) P.push("victoryPoint"); }); return P.sort().join(); };
  return { noise: tv(a, a2), twin: tv(a, b), sameMultiset: poolOf(null) === poolOf(mut), twinOk };
}

// ── the games ──
const t0 = Date.now();
for (let gi = 0; gi < GAMES; gi++) {
  const lineup = Array.from({ length: 4 }, (_, s) => BOTS[(gi * 3 + s * 3) % BOTS.length]); // every bot in several line-ups and seats
  const seedG = hash(SEED, "game", gi) % 1e9;
  const engine = S.startLabGame(g, lineup.map((id) => ({ ...S.getBot(id).strategy })), { players: 4, seed: seedG });
  const bots = lineup.map((id) => mkBot(id));
  const host = S.newHost({ seed: seedG });
  const pick = mulberry32(seedG ^ 0xabc);
  let step = 0;
  while (engine.winner() == null && g.turn <= 120 && step < 6000) {
    const pr = S.nextPrompt(engine, bots);
    if (!pr) break;
    const id = lineup[pr.actor];
    const hp = handsHidden(pr.actor), rate = hp ? 0.6 : ({ main: 0.15, preRoll: 0.15 }[pr.kind] ?? 0.5);
    if (KINDS.includes(pr.kind) && (counts[ckey(id, pr.kind, pr.actor)] || 0) < (hp ? CAP : CAP / 2) && pick() < rate) testPrompt(engine, pr, id, gi, step);
    // the offer-response test rides on main prompts: another seat is asked about an offer from the seat to move
    if (pr.kind === "main" && pick() < 0.2) { const q = (pr.actor + 1 + Math.floor(pick() * 3)) % 4, qid = lineup[q]; if ((counts[ckey(qid, "respondTrade", q)] || 0) < (handsHidden(q) ? CAP : CAP / 2)) testPrompt(engine, { kind: "respondTrade", actor: q }, qid, gi, step + 0.5); }
    S.hostStep(engine, bots, host);
    step++;
  }
  engine.release?.();
  if (!args.json) process.stderr.write(`game ${gi + 1}/${GAMES} [${lineup}] turn ${g.turn}  ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
}

// ── a reload in the app: does the page still send a tracker? (src/master.js _masterReq: trk = this._aiTrkOut()) ──
const g2 = bootCore({ fresh: true });
g2.loadFromStorage(JSON.parse(JSON.stringify(g.serializeState())));
const reloadTrk = g2._aiTrkOut();

// ── report ──
const out = [];
const short = { setupSettlement: "setupSpot", setupRoad: "setupRd", preRoll: "preRoll", main: "main", discard: "discard", moveRobber: "robber", steal: "steal", yearOfPlenty: "YoP", monopoly: "mono", freeRoad: "freeRd", respondTrade: "offerAns" };
out.push(`\nleak-w65: ${GAMES} games, ${extra.tested} decisions tested, ${((Date.now() - t0) / 1000).toFixed(0)} s. cell = twins tested / leaks (p: differences the partner's answer explains)`);
out.push("bot".padEnd(13) + KINDS.map((k) => short[k].padStart(13)).join(""));
for (const id of BOTS) {
  for (const tw of ["hands", "dev", "deck"]) {
    out.push((tw === "hands" ? id : "").padEnd(9) + tw.padEnd(6).slice(0, 4) + KINDS.map((k) => { const c = T[id]?.[k]?.[tw]; return (c ? `${c.n}/${c.leak}${c.partner ? " p" + c.partner : ""}` : "-").padStart(13); }).join(""));
  }
}
const leaks = []; for (const id of BOTS) for (const k of KINDS) for (const tw of ["hands", "dev", "deck"]) { const c = T[id]?.[k]?.[tw]; if (c?.leak) leaks.push({ bot: id, kind: k, twin: tw, n: c.n, leak: c.leak, ex: c.ex }); }
out.push(`\nsearch seed noise (same position, agent seed 0 vs 1: how often the answer changes anyway): ${Object.entries(extra.seedNoise).map(([k, v]) => `${k} ${v.diff}/${v.n}`).join(", ")}`);
out.push(`search root (agent.prepare: the moves it will race; main: their gbm priors). twins tested / candidate SET differs / only their ORDER / only the PRIORS:`);
for (const [k, v] of Object.entries(extra.root)) out.push(`  ${k.padEnd(26)} ${["hands", "dev", "deck"].map((tw) => (v[tw] ? `${tw} ${v[tw].n}/${v[tw].set}/${v[tw].order}/${v[tw].pri}` : `${tw} -`).padEnd(20)).join("")}`);
for (const [k, v] of Object.entries(extra.root)) for (const tw of ["hands", "dev", "deck"]) for (const e of v[tw]?.ex || []) out.push(`  root ${k} ${tw} g${e.game} t${e.turn} s${e.seat}: only real ${e.real || "-"} | only twin ${e.twin || "-"}`);
out.push(`offer to a person (every opponent flagged human, hands twins; game-core _aiTryPlayerTrade): ${extra.humanTrade.n} tested, ${extra.humanTrade.leak} leaks (${Object.entries(extra.humanTrade.by).map(([k, v]) => `${k} ${v.n}/${v.leak}`).join(", ")})`);
out.push(`sampler, hands twins, seed for seed: ${extra.sampler.n} positions, ${extra.sampler.diff} differ (${extra.sampler.depleted} of those with a bank pile at 0-1)`);
out.push(`sampler, dev cards by distribution (per-opponent marginals, real vs dev twin; noise = real vs real, other seeds): ${extra.devDist.filter((d) => d.twinOk).map((d) => `TV ${d.twin.toFixed(3)}/${d.noise.toFixed(3)}${d.sameMultiset ? "" : " POOL DIFFERS"}`).join("  ")}`);
out.push(`worker path (agent.decide* on hands twins): tracker sent ${extra.worker.withTrk.n}/${extra.worker.withTrk.leak} leaks, no tracker (after a reload) ${extra.worker.noTrk.n}/${extra.worker.noTrk.leak} leaks`);
out.push(`sampleView without a tracker keeps the TRUE opponents' hands and dev cards in ${extra.worker.fallback.truth}/${extra.worker.fallback.n} positions`);
out.push(`worker payload (_masterMsg = redact, hands/dev/deck twins): ${extra.payload.n} positions, ${extra.payload.differ} twins with another payload; where a hands twin exists the sent hands coincide with the true ones in ${extra.payload.truth}/${extra.payload.hidden} (the canonical fill; the same payload goes for every twin)`);
out.push(`worker answer on the loaded payload (fresh headless game, worker.js loadPosition + decide*): ${extra.loaded.n} twins, ${extra.loaded.leak} leaks`);
out.push(`reload / resume (serializeState -> loadFromStorage): ${extra.reload.n} positions, tracker lost in ${extra.reload.lost}, another worker payload after the reload in ${extra.reload.payload}`);
out.push(`after loadFromStorage (a page reload) the page's _aiTrkOut() is ${reloadTrk === null ? "NULL: the worker samples nothing (sampleView fallback, true hands and dev cards)" : "present"}`);
out.push(`controls: ${extra.nondet} nondeterministic answers skipped, ${extra.harness} positions the test failed to put back`);
for (const l of leaks) out.push(`LEAK ${l.bot} ${l.kind} (${l.twin}) ${l.leak}/${l.n}: ${l.ex.map((e) => `g${e.game} t${e.turn} s${e.seat} ${e.real} -> ${e.twin}`).join(" | ")}`);
if (extra.humanTrade.ex.length) out.push("human-partner examples: " + extra.humanTrade.ex.map((e) => `g${e.game} t${e.turn} s${e.seat} ${e.real} -> ${e.twin}`).join(" | "));
if (extra.worker.ex.length) out.push("worker no-tracker examples: " + extra.worker.ex.map((e) => `g${e.game} t${e.turn} ${e.bot} ${e.kind} ${e.real} -> ${e.twin}`).join(" | "));
for (const e of extra.payload.ex) out.push(`PAYLOAD g${e.game} t${e.turn} ${e.bot} ${e.kind} (${e.tw}): ${e.d}`);
for (const e of extra.loaded.ex) out.push(`LOADED g${e.game} t${e.turn} ${e.bot} ${e.kind} (${e.tw}): ${e.real} -> ${e.twin}`);
if (extra.sampler.ex.length) out.push("sampler examples: " + extra.sampler.ex.map((e) => `g${e.game} t${e.turn} me${e.me} bank ${JSON.stringify(e.bank)} ${e.w0} -> ${e.w1}`).join(" | "));
console.log(out.join("\n"));
if (args.json) (await import("node:fs")).writeFileSync(args.json, JSON.stringify({ T, extra, reloadTrkNull: reloadTrk === null }, null, 1));
const rootSet = Object.values(extra.root).reduce((a, v) => a + Object.values(v).reduce((b, c) => b + c.set + c.order + c.pri, 0), 0);
const fails = leaks.length + rootSet + extra.humanTrade.leak + extra.sampler.diff + extra.worker.withTrk.leak + extra.worker.noTrk.leak + extra.worker.fallback.truth
  + extra.payload.differ + extra.loaded.leak + extra.reload.lost + extra.reload.payload + (reloadTrk === null ? 1 : 0);
console.log(fails ? `\nFAIL: ${fails} leak findings` : "\nPASS: 0 leaks");
if (fails) process.exitCode = 1;
if (extra.harness) { console.error("harness error: a test did not put the position back"); process.exitCode = 2; }
