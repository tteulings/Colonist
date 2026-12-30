// THE NEW ENGINE (experiment, branch claude/wip-engine-all): one tree search that decides every choice of classic turn play, and values a position.
//   decide(g, seat, prompt, { info, budget, seed })    evaluate(g, { info, budget, seed })    engineBot(...)    (interface: near the end of this file)
// Not registered (registry.js), not exported by the package index, not used by the app. The old bots and the old search are untouched.
//
// One future = one walk through the tree:
//   HIDDEN CARDS  info "seat": the opponents' cards and the deck dealt from what the seat may know (canonicalize, engine-deal.js: the bank and every known card
//                 kept); info "all": the true hands, only the deck's order shuffled.
//   ROOT          every legal option is listed; the value model right after it orders them, the best few race on the SAME futures (successive halving), each
//                 with the tree below it. Hard's answer always races as one option among the others (switch: includeHard), with no default and no threshold.
//   DECISION NODE of the seat itself (rest of this turn, its next turn) and of every opponent alike: one node per information set = the public moves so far + the
//                 deciding seat's OWN cards. All dealt worlds share it, so no seat acts on cards it cannot see. A node picks the option with the best mean for
//                 the deciding seat (its own win chance, max^n) plus a bonus for little-tried ones (UCB); an option starts from the value model right after it.
//   CHANCE NODE   dice: a stream of their own on the game's clock, so future j has the same dice whatever option is tried; the first roll of the future is dealt
//                 evenly over the 36 outcomes. Stolen cards: a second stream. The bought card: the dealt deck. Everything else: a third stream.
//   LEAF          after `treeTurns` turn ends (at the medium budget: past the seat's own next turn), then `tailTurns` more played by a policy (0: none), the
//                 value model gives every seat's win chance. `leaf` is replaceable.
// NAMED APPROXIMATIONS (each an option, each to be measured): reuse (what a refusal tells about the partner's hand is not used, and no new offers join the race);
//   share (after the first roll or turn end, what a move gave is used for the same move in OTHER
//   positions of that turn: see choose()); backup; an opponent's node learns against the root seat's true hand (its start values do not see that hand);
//   keepOwn / keepOpp (inner nodes look at the first few options of engine-options.js's cheap order);
//   innerTrees (inner options start from the first part of the value model only); the start value of an inner option comes from ONE deal of the cards its seat cannot see;
//   mainDelta / mainMax / keep (options dropped at the root); no player offers are MADE inside the tree (only at the root), answers are; turnSteps
//   (moves of one seat in one turn inside the tree); set-up spots inside the tree follow the cheap order (setupInner).
import { legacyBot, DEALS, dealKey } from "./legacy.js";
import { probe, suspended, headlessMute, headlessUnmute } from "./probe.js";
import { mulberry32, withoutAgents } from "../core/state.js";
import { RESOURCES as RES, COSTS } from "../core/constants.js";
import { actionKey as coreKey } from "../core/actions.js";
import { canonicalize } from "../core/player-view.js";
import { playTurns, clockKey, mixKey } from "../mc/simulate.js";
import { finishSetup } from "../mc/w.js";
import { dealHidden, shuffle, borrowNotes } from "./engine-deal.js";
import { makeLeaf } from "./engine-value.js";
import { ENGINE_MODEL } from "./engine-model.js";
import { innerOptions, rootOptions, handScore } from "./engine-options.js";
import { ownTurnPlan, seenKey } from "./engine-turn.js";
import { setupPlanner } from "./engine-setup.js";
import { tradeOffers, tradeAnswers, turnTrades } from "./engine-trade.js";
import { createEngine } from "../core/engine.js";
import { newBelief, readAnswers, learnedYes } from "./engine-accept.js";
import { ACCEPT_MODEL } from "./engine-accept-model.js";
import { posteriorOf, posteriorValues } from "./engine-posterior.js";

/** The key of an action. core/actions.js drops WHICH card a bank trade gives (it cleans `give` as a hand, there it is one name): two trades would share one key. */
export const actionKey = (a) => (a.type === "tradeBank" ? `${a.give}>` : "") + coreKey(a);

export const ALL_KINDS = ["setupSettlement", "setupRoad", "preRoll", "main", "discard", "moveRobber", "steal", "yearOfPlenty", "monopoly", "freeRoad", "respondTrade"];
export const ENGINE_OPTS = { seed: 0, leaf: makeLeaf(ENGINE_MODEL), includeHard: true,
  futures: 320, setupFutures: 240, earlyZ: 3, earlyMin: 40, // counted futures per decision, never milliseconds
  treeTurns: 5, tailTurns: 0, jitter: 0.15, // 5 turn ends from the own turn (4 seats) = this turn, three opponents, the own next turn
  backup: "mean", // what a decision node passes up: "mean" of all its tries | "opp" opponents' nodes the option they prefer | "all" own nodes too
  reuse: true, topUp: 48, // after a refusal the same choice goes on with the futures it has (needs `memo`); a tie of the best two gets at most topUp more
  planAhead: 0, // (an experiment, off) n: the plan of the own turn is valued at the start of the seat's NEXT turn, the others' turns in between played n times by the rule policy, always the same n lucks
  sameDeal: false, // true: the same later decision deals the same hidden cards under every root option (less noise between options; see dealSeed)
  learnedYes: false, // true (or a model): the chance that a partner says yes to an own offer or counter-offer is the fitted one (engine-accept.js), also inside the futures, and learns from this partner's answers in the game; false: the partner's answer is searched with the own value model. A refusal changes the chances, so nothing is reused after one
  reuseYes: false, // true: with learnedYes the futures are kept after a refusal too: only the chances of a yes change, so every future after a yes is weighed again by the new chance, and only offers that come new into the race are played out
  minYes: 0, maxRefused: Infinity, maxDeals: Infinity, maxOffersPerTurn: null, // maxOffersPerTurn: own offers in one own turn, whatever became of them (taken, refused, countered, withdrawn); null: engine-trade.js's own cap (4). maxDeals: no own offer any more in a turn in which the seat has closed so many deals. The others: (for play against people) no offer whose learned chance of a yes is below minYes; none any more in a turn after so many refused ones
  ownTurn: true, turnWorlds: 4, turnCap: 4000, buildPlus: 0, // buildPlus: (0: off) win chance added to a settlement or city where the value right after the own turn CHOOSES: the moves of the worked-out turn and the cut at the root; never in a reported value nor in the race
  turnBeam: Infinity, halfPlans: true, // (cheaper forms, not the same choices) turnBeam: below the first step only so many moves of the cheap order; halfPlans false: no new plan after an answer to an offer, the rest of that turn is played by the start values
  // the seat's own turn worked out completely (engine-turn.js): worlds dealt at once, positions x worlds at most
  // (diagnosis of the gap to Super Expert+'s search, each off) turnBy "hard": inside a future the rule policy plays the rest of the own turn, and the worked-out turn is only the start value; blocks: n > 0: bank trades together with the
  // build they pay for as one option, the n best by start value (left out when the worked-out turn plays the same after the first trade); once chosen the whole block is played. hardFirst: never in play: Hard's move stays in the race and is left only for a gain above 1 standard error + 0.2 points
  turnBy: "plan", blocks: 0, hardFirst: false,
  fair: null, // { min, step, z, max }: instead of halving on a fixed total: every option gets min futures, then in steps an option drops out only when it is more than z standard errors of the PAIRED difference behind the best; at most max futures per option
  perOption: 0, // n: the total is n futures for every option raced
  byKind: null, // { main: { futures, treeTurns, tailTurns, ... }, ... }: other options for the decisions of that kind only (one that is read during a decision); the set-up also per round: setupSettlement1, setupSettlement2, setupRoad1, setupRoad2 (before the kind's own name)
  must: null, // (the review, never in play) an action that stays in the race to the end, so that its difference with the best has all the futures
  measure: false, // keep every option's futures in stats.all
  halve: true, // false (measuring only): no option is dropped on the way, all get the same number of futures, kept in stats.all
  insideOwn: "tree", insideOpp: "tree", // who plays the later turns of a future, the own seat and the others: "tree" (tries, shared by move) | "start" (the move the value model likes best right after it, no tries) | "hard" (the rule policy). Never a root choice
  setupModel: false, setupLook: 8, // (no gain shown: off) true: spots and roads of the set-up inside the tree, "spots": only the spots: the first so many of the cheap order, chosen by the value model for the seat that places
  posterior: false, // "A" | "B" | ...: a learned constant of engine-posterior-model.js ({ c }: for tests). Main turn with a worked-out own turn: the choice among all raced moves that are no offer is the best S + n / (n + c) x (F - S), each with its own n (engine-posterior.js)
  postKinds: ["main"], // the kinds of own decisions `posterior` counts for (all have a worked-out own turn as start value: main, moveRobber, steal, yearOfPlenty, monopoly, freeRoad)
  offerZ: 1, // an offer is chosen only when it beats the best other move by more than this many standard errors of the paired difference (0: off)
  share: "all", // later turns: what a move gave is shared by all root options ("all") or kept per root option ("root")
  setupRest: "tree", // who places the rest of the set-up inside a future: "tree" (tries among the first setupInner spots) | "hard" (the rule policy, every seat) | "mix" (futures in turn: Hard, then one likely way of the planner of setupBack). With treeTurns 0 and tailTurns n the n turns after the set-up are Hard's as well
  setupBack: false, backLook: 6, backSoft: 0.02, backDeep: 0, backOrder: 0, backTrees: 120, // the rest of the set-up worked out from what every seat wants, valued on finished boards only (engine-setup.js)
  keepOwn: 6, keepOpp: 4, keepOppLater: 4, innerTrees: 120, ucb: 0.12, turnSteps: 6, setupInner: 2,
  keep: { discard: 8, freeRoad: 8, yearOfPlenty: 8, setupSettlement: 12, moveRobber: 8, offers: 4, counters: 2 }, priorWorlds: 3, mainDelta: 0.03, mainMin: 4, mainMax: 10,
};
/** The one engine's budgets. small: a phone; medium: about the Super Expert+'s work; large: analysis (server, overnight). */
export const TIERS = {
  small: { futures: 60, setupFutures: 50, earlyMin: 24, treeTurns: 2, keepOwn: 4, keepOpp: 3, mainMax: 6, priorWorlds: 2, keep: { discard: 5, freeRoad: 5, yearOfPlenty: 5, setupSettlement: 6, moveRobber: 5, offers: 2, counters: 1 } },
  medium: {},
  large: { futures: 6000, setupFutures: 5000, earlyZ: 4, earlyMin: 200, treeTurns: 9, keepOwn: 12, keepOpp: 8, innerTrees: Infinity, priorWorlds: 12, mainDelta: 0.08, mainMin: 8, mainMax: 40,
    keep: { discard: 30, freeRoad: 30, yearOfPlenty: 15, setupSettlement: 54, moveRobber: 18, offers: 20, counters: 10 } },
};
const limits = (o) => ({ maxRefused: o.maxRefused, maxDeals: o.maxDeals, ...(o.maxOffersPerTurn == null ? {} : { maxOffersPerTurn: o.maxOffersPerTurn }) }); // the turn's limits on own offers (an undefined cap would be no cap at all)
const OWN_TURN = new Set(["main", "moveRobber", "steal", "yearOfPlenty", "monopoly", "freeRoad"]); // choices after which nobody else decides before the turn ends (offers apart)
const TERMINAL = new Set(["main", "preRoll", "sbp", "rushAny"]);
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const supported = (g) => !g.sea && !g.rush && !g.bigBoard && !g.fog && g.players.length >= 3 && g.players.length <= 4;

function put(engine, a, opts) {
  const r = engine.apply(a, { trusted: true, quiet: true, ...opts });
  engine.g.__noTrk = false;
  if (!r.ok) throw new Error(`engine-bot: ${JSON.stringify(a)}: ${r.reason}`);
}
/** How many cards the player to move bought this turn (public: from the engine's log; without a log nothing is known and the dealer counts itself). */
function boughtNow(engine) {
  const L = engine._log, cur = engine.g.currentPlayerIndex; let n = 0;
  for (let i = L.length - 1; i >= 0 && L[i].a.type !== "endTurn"; i--) if (L[i].a.type === "buyDev" && L[i].a.actor === cur) n++;
  return { seat: L.length ? cur : -1, n };
}
// ── the Hard bot: a labelled option, the opponent of the referee and an optional tail; never a decision of this engine ──
const HARD = legacyBot({ id: "expert" });
/** Hard's answer to a prompt by its own judgement now (legacy.js says yes unasked to a deal its planner arranged: not here). */
function hardOf(engine, pr) {
  const g = engine.g, o = pr.kind === "respondTrade" && engine._offers.find((x) => x.id === pr.offer), k = o && dealKey(o.from, pr.actor, o.give, o.want), had = o && DEALS.delete(k);
  try {
    if (pr.kind === "main") { // a card, then its planned step
      const p = g.players[pr.actor]; let r = probe(g, () => g.maybePlayBestDevCard(p));
      if (!r.actions.length) r = probe(g, () => g._aiPlannedStep(p));
      return r.actions[0] || { actor: pr.actor, type: "endTurn" };
    }
    if (pr.kind === "preRoll") HARD.init(pr.actor, null);
    return HARD.decide(null, pr, null, { game: g, engine });
  } finally { if (had) DEALS.add(k); if (pr.kind === "preRoll") HARD.init(pr.actor, null); g.__noTrk = false; }
}
/** fn() with the deal the seat just refused staying refused for the rest of that turn (else Hard's planner makes the same deal again behind the answer). */
function keepRefused(engine, W, a, fn) {
  const g = engine.g, f = W.offer; if (!f || a.answer === "accept") return fn();
  const had = Object.prototype.hasOwnProperty.call(g, "_aiTradeVerdict"), v0 = g._aiTradeVerdict, t = g.turnSerial, k = dealKey(f.from, W.seat, f.give, f.want), clean = (h) => Object.fromEntries(RES.filter((r) => h[r]).map((r) => [r, h[r]]));
  g._aiTradeVerdict = function (q, give, want, from) { return g.turnSerial === t && from && q.id === W.seat && dealKey(from.id, q.id, clean(give), clean(want)) === k ? { ok: false, why: "refused it already" } : v0.call(this, q, give, want, from); };
  try { return fn(); } finally { if (had) g._aiTradeVerdict = v0; else delete g._aiTradeVerdict; }
}
function hardDrain(engine) {
  const g = engine.g;
  for (let k = 0; k < 60 && !g.winner; k++) {
    const ps = engine.prompts(), pr = ps.find((p) => p.kind === "respondTrade") || ps[0];
    if (!pr || TERMINAL.has(pr.kind) || g.setupPhase) return;
    put(engine, hardOf(engine, pr));
  }
}

/** The search. decide(engine, prompt, { info, offers, value }) -> { action, record } | null (not supported / nothing to decide). */
export function makeEngineSearch(options = {}) {
  const T = TIERS[options.tier || "medium"];
  if (!T) throw new Error(`engine-bot: unknown tier ${options.tier}`);
  const o = { ...ENGINE_OPTS, ...T, ...options, keep: { ...ENGINE_OPTS.keep, ...(T.keep || {}), ...(options.keep || {}) } };
  const stats = { decisions: 0, futures: 0, byKind: {} };
  const POST = posteriorOf(o.posterior); let pend = null; // pend: the rest of a chosen block, { key, acts, turn }

  /** fn(W) on a scratch copy of the position (info "seat": the seat's canonical one); the live game exactly as it was afterwards. */
  function onView(engine, prompt, info, fn) {
    const g = engine.g, seat = prompt.actor, s0 = engine._save(), notesBack = borrowNotes(g), nLog = engine._log.length, ks = engine._knightSeat, R = Math.random, st = g.stats, dr = g.diceResult, pm = g._planMemo, noTrk = g.__noTrk, mute = headlessMute(g);
    g.stats = null; g.__noTrk = false;
    const offer = prompt.kind === "respondTrade" ? engine._offers.find((x) => x.id === prompt.offer) : null;
    try {
      Math.random = mulberry32(1);
      if (offer && info === "seat") { // the maker holds what it offers: a floor for this seat's eyes (on a copy of the tracker)
        g._aiTrk(); g._aiTrkLoad(g._aiTrkOut());
        const f = g._aiCardTrack.fo[seat][offer.from];
        RES.forEach((r) => { f[r] = Math.max(f[r], offer.give[r] || 0); });
      }
      const bought = boughtNow(engine);
      if (info === "seat") canonicalize(g, seat);
      const root = engine._save();
      const W = { setup: g.setupPhase,
        engine, g, seat, prompt, offer, info, p: () => g.players[seat],
        load(s = root) { engine._load(s); engine._knightSeat = ks; engine._log.length = nLog; g.diceResult = dr; g._planMemo = null; },
        sample(r) { if (info === "all") shuffle(g.devDeck.sort(), r); else dealHidden(g, seat, r, { need: offer ? { seat: offer.from, cards: offer.give } : null, bought }); },
      };
      return withoutAgents(g, () => fn(W));
    } finally {
      engine._load(s0); notesBack(); engine._log.length = nLog; engine._knightSeat = ks; headlessUnmute(g, mute); g.stats = st; g.diceResult = dr; g._planMemo = pm; g.__noTrk = noTrk; Math.random = R;
    }
  }

  // ── chance ──
  /** The luck of future j: s its seed, j36 its place in a round of 36 first rolls (null: not dealt evenly). */
  const luckOf = (s, j36 = null) => ({ dice: mixKey(s, 2), policy: mixKey(s, 1), steal: mixKey(s, 3), n: 0, rolls: 0, j36 });
  /** Play one action with the future's luck. */
  function act(engine, a, L) {
    const g = engine.g;
    Math.random = mulberry32(clockKey(L.steal, g, 16 + (L.n++ & 1023)));
    if (a.type === "steal" || a.type === "moveRobber") Math.random = mulberry32(clockKey(L.steal, g, 1)); // the stolen card: the same draw whatever came before in this turn
    if (a.type !== "roll") return put(engine, a);
    let d;
    if (L.rolls++ === 0 && L.j36 != null) d = [1 + Math.floor(L.j36 / 6), 1 + (L.j36 % 6)];
    else { const r = mulberry32(clockKey(L.dice, g, 0)); d = [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)]; }
    if (L.log) L.log.push([g.turn, a.actor, d[0], d[1]]);
    put(engine, a, { chance: [{ node: "dice", outcome: d }] });
  }

  // ── what a position right after an option is worth (the start value of options, never a decision by itself) ──
  /** Where a seat places inside the tree: of the first `setupLook` places of the cheap order the one after which the value model likes that seat best, the rest of the
   *  set-up filled in by the cheap order. Every seat for itself; the set-up is public, so the position is the key. */
  let spots = new Map();
  const byModel = (pr) => o.setupModel && (pr.kind === "setupSettlement" || (pr.kind === "setupRoad" && o.setupModel !== "spots"));
  function setupPick(engine, pr) {
    const g = engine.g, k = `${pr.kind}${pr.actor}|${pr.node ?? ""}|${g.setupStep}|${g.players.map((p) => [...p.settlements, "r", ...p.roads].join()).join("|")}`, was = spots.get(k);
    if (was) return was;
    const acts = innerOptions(engine, pr, o.setupLook); let best = acts[0];
    if (acts.length > 1) {
      const here = engine._save(), nl = engine._log.length, ks = engine._knightSeat, R = Math.random; let bv = -1;
      for (const a of acts) { engine._load(here); act(engine, a, luckOf(1)); settle(engine, luckOf(1), true); engine._log.length = nl; engine._knightSeat = ks; const v = o.leaf(g)[pr.actor]; if (v > bv + 1e-12) { bv = v; best = a; } }
      engine._load(here); Math.random = R;
    }
    spots.set(k, best); return best;
  }
  /** Carry on through what the option opened with the first option of the cheap order, until a new part of a turn (in set-up: until it is over). */
  function settle(engine, L, cheap = false) {
    const g = engine.g;
    for (let k = 0; k < 60 && !g.winner; k++) {
      const ps = engine.prompts(), pr = ps.find((p) => p.kind === "respondTrade") || ps[0];
      if (!pr || (TERMINAL.has(pr.kind) && !g.setupPhase)) return;
      act(engine, byModel(pr) && !cheap ? setupPick(engine, pr) : innerOptions(engine, pr, 1)[0], L);
    }
  }
  /** Every seat's value right after action a (g is changed; the caller restores it). A bought card: exact over the kinds still unseen by the buyer. */
  function valueAfter(engine, a, L, trees) {
    const g = engine.g;
    if (a.type === "endTurn" || a.type === "roll") return o.leaf(g, trees);
    if (a.type === "buyDev") {
      const p = g.players[a.actor], n = {}; let N = 0;
      const see = (t, k) => { if (k) { n[t] = (n[t] || 0) + k; N += k; } };
      g.devDeck.forEach((t) => see(t, 1)); g.players.forEach((q) => { if (q !== p) { for (const t in q.devCards) see(t, q.devCards[t] + q.newDevCards[t]); see("victoryPoint", q.devVictoryPoints); } });
      p.resources.sheep--; p.resources.wheat--; p.resources.ore--;
      const v = g.players.map(() => 0), top = g.devDeck.pop();
      for (const t in n) {
        if (t === "victoryPoint") { p.devVictoryPoints++; p.victoryPoints++; } else p.newDevCards[t]++;
        const w = p.victoryPoints >= g.winPoints ? g.players.map((q) => (q === p ? 1 : 0)) : o.leaf(g, trees);
        if (t === "victoryPoint") { p.devVictoryPoints--; p.victoryPoints--; } else p.newDevCards[t]--;
        w.forEach((x, q) => { v[q] += (x * n[t]) / N; });
      }
      g.devDeck.push(top);
      return v;
    }
    act(engine, a, L); settle(engine, L);
    return o.leaf(g, trees);
  }

  // ── the tree ──
  /** The start values of a seat's options: the value model right after each, on hidden cards dealt from THIS seat's view (the root seat's hand among them), so
   *  they cannot depend on what the seat does not see. The dealt world of the future is put back. */
  function startValues(engine, acts, seat, seed) {
    const g = engine.g, here = engine._save(), nl = engine._log.length, ks = engine._knightSeat, f = engine._offers.find((x) => x.to.includes(seat));
    dealHidden(g, seat, mulberry32(seed), { need: f && f.from !== seat ? { seat: f.from, cards: f.give } : null, bought: boughtNow(engine) });
    const own = engine._save(), out = acts.map((a, i) => { if (i) engine._load(own); const v = valueAfter(engine, a, { ...luckOf(mixKey(seed, 11)), j36: null }, o.innerTrees); engine._log.length = nl; engine._knightSeat = ks; return v; });
    engine._load(here);
    return out;
  }
  const moveKey = (a) => actionKey(a.type === "respondTrade" ? { ...a, offer: 0 } : a); // (an offer's number changes after a refusal; the tree is kept)
  const fresh = (n) => ({ n: 0, w: 0, s: new Float64Array(n) }); // what futures through an option gave MORE than its start value: visits, sum for the deciding seat, sums for all
  /** A decision inside the tree. Two kinds of nodes:
   *  exact   until the first roll or turn end of the future: one node per public path + the deciding seat's own cards;
   *  shared  later on: positions hardly ever return, so what is learned is kept per MOVE: (turn ends so far, seat, kind, move). An option's value = its start value
   *          in the position at hand + what this same move gave more than its start value in the other positions of that turn, under any root option.
   *          An approximation: it assumes that surprise is about the move and not about the position (share: "root" keeps the root options apart). */
  function choose(W, tree, pr, path, forced, plain = false) { // plain: the best start value, no tries (insideOwn, insideOpp: "start")
    const { engine, g } = W, seat = pr.actor, p = g.players[seat], own = seat === W.seat, setup = pr.kind.startsWith("setup");
    if (byModel(pr)) return setupPick(engine, pr);
    let opts;
    const list = () => (forced ? [{ actor: seat, type: "endTurn" }] : innerOptions(engine, pr, setup ? o.setupInner : own ? o.keepOwn : path.ends ? o.keepOppLater : o.keepOpp));
    if (!path.later) {
      let h1 = path.a, h2 = path.b; // the public path, then the deciding seat's own cards
      for (const r of RES) { h1 = mixKey(h1, p.resources[r]); h2 = mixKey(h2, p.resources[r] + 7); }
      for (const t in p.devCards) { const x = p.devCards[t] * 16 + p.newDevCards[t]; h1 = mixKey(h1, x); h2 = mixKey(h2, x + 3); }
      h1 = mixKey(h1, p.devVictoryPoints * 8 + seat); h2 = mixKey(h2, p.devVictoryPoints * 8 + seat);
      const key = (h1 >>> 0) * 2097152 + ((h2 >>> 0) & 2097151);
      opts = tree.nodes.get(key);
      if (!opts) {
        const acts = list(), v = acts.length > 1 && !setup ? startValues(engine, acts, seat, mixKey(h1, 11)) : null;
        opts = acts.map((a, i) => ({ a, v: v ? v[i] : null, S: fresh(g.players.length), i }));
        tree.nodes.set(key, opts);
      }
    } else {
      const acts = list();
      if (acts.length === 1) return acts[0];
      const v = setup ? null : startValues(engine, acts, seat, o.sameDeal ? dealSeed(path, g, seat, pr.kind) : mixKey(path.seed, 0x51 + path.trail.length)), pre = `${o.share === "root" ? path.k : ""}|${path.ends}|${seat}|${pr.kind}|`;
      opts = acts.map((a, i) => { const k = pre + moveKey(a); let S = tree.moves.get(k); if (!S) tree.moves.set(k, (S = fresh(g.players.length))); return { a, v: v ? v[i] : null, S, i }; });
    }
    const real = (a) => (a.type === "respondTrade" ? { ...a, offer: pr.offer } : a);
    if (opts.length === 1) return real(opts[0].a);
    let N = 0, best = null, bs = -Infinity, first = null, fs = -Infinity; for (const x of opts) N += x.S.n;
    const c = o.ucb * Math.sqrt(Math.log(N + 1));
    for (const x of opts) { const m = meanOf(x, seat), s = m + c / Math.sqrt(x.S.n + 1); if (s > bs) { bs = s; best = x; } const f = x.v ? x.v[seat] : -x.i; if (f > fs) { fs = f; first = x; } }
    if (plain) return real(first.a);
    path.trail.push([opts, best, seat]);
    const L = (tree.levels[!path.ends ? (own ? "own, this turn" : "others, this turn") : own ? "own, next turn" : `others, later`] ||= { choices: 0, first: 0, visits10: 0, visits: 0, changed: 0 });
    L.choices++; L.visits += best.S.n; if (!best.S.n) L.first++; if (best.S.n >= 10) L.visits10++; if (best !== first) L.changed++; // visits: earlier tries of the chosen move; changed: another move than the start value alone would play
    if (own && path.next) path.ownNext = true;
    return real(best.a);
  }
  /** The value of an option for seat q: its start value (counts as one visit) and what its futures gave. Without start value (set-up): the cheap order. */
  const meanOf = (x, q) => (x.v ? x.v[q] : 0.25 - 0.02 * x.i) + x.S.s[q] / (x.S.n + 1);
  const pathAdd = (path, a) => { // what everybody sees of the move
    const k = a.type === "roll" ? "roll" : a.type === "discard" ? `discard${RES.map((r) => a.cards[r] || 0)}` : moveKey(a);
    for (let i = 0; i < k.length; i++) { const c = k.charCodeAt(i); path.a = Math.imul(path.a ^ c, 16777619); path.b = Math.imul(path.b ^ c, 2246822519) + 1 | 0; }
  };
  const seen = (p) => ({ ...p.resources, ...Object.fromEntries(Object.keys(p.devCards).map((t) => [t, p.devCards[t] + p.newDevCards[t]])), victoryPoint: p.devVictoryPoints }); // a seat's own cards
  /** Every seat's win chance at the end of the own turn, as the plan reads it: the value model there, or (planAhead) one round later. The position is given back as it was. */
  function planLeaf(engine, g) {
    if (!o.planAhead) return o.leaf(g, undefined, 1);
    const s0 = engine._save(), nl = engine._log.length, ks = engine._knightSeat, R = Math.random, pm = g._planMemo, sum = g.players.map(() => 0);
    for (let j = 0; j < o.planAhead; j++) {
      const s = mixKey(mixKey(o.seed | 0, 0xa4ead), j), L = luckOf(s); if (j) { engine._load(s0); engine._log.length = nl; engine._knightSeat = ks; }
      Math.random = mulberry32(mixKey(s, 5)); g._planMemo = []; suspended(g, () => playTurns(g, g.players.length - 1, Math.random, null, o.jitter, null, { policy: L.policy, dice: L.dice }));
      const v = g.winner ? g.players.map((p) => (p.id === g.winner.id ? 1 : 0)) : o.leaf(g); v.forEach((x, q) => { sum[q] += x / o.planAhead; });
    }
    engine._load(s0); engine._log.length = nl; engine._knightSeat = ks; Math.random = R; g._planMemo = pm; return sum;
  }
  /** One future of root option k: luck seed s. Every seat's win chance at its leaf. */
  function future(W, k, a0, s, j36, tree, asked = null, n = 0, then = null) { // asked: [{ q, p, hold }] the partners of the root offer with their learned chance; n: which future of this option. Then: the future after a yes, with .weight = the chance of one in this world (null: nobody can)
    const { engine, g } = W, r = mulberry32(s), L = luckOf(s, j36), path = { a: mixKey(17, k), b: mixKey(71, k), trail: [], next: false, ownNext: false, later: false, ends: 0, seed: s, k };
    if (tree.diceLog) L.log = [];
    const plan = o.turnBy === "plan" ? tree.plan : null, todo = then ? then.slice() : null, trail = plan ? [] : null; let base = plan ? tree.first[k] : null, m1 = null, held = null; // base: what the worked-out own turn says of this option; m1: the value model at the end of that turn
    if (W.setup && (o.setupBack || (o.setupRest === "mix" && n % 2))) { // one likely way the set-up ends; the finished board as round 1 begins
      tree.back ||= setupPlanner(g, { leaf: o.leaf, look: o.backLook, soft: o.backSoft, deep: o.backDeep, order: o.backOrder, trees: o.backTrees });
      W.load(); act(engine, a0, L); const line = o.tailTurns > 0 ? [] : null; let v = tree.back.future(s, a0.piece === "settlement" ? a0.node : -1, line);
      if (line) { // (a diagnosis: the rest of the game, or a part, played by Hard from that finished board)
        W.load(); act(engine, a0, L);
        for (const x of line) { const pr = engine.prompts()[0]; act(engine, pr.kind === "setupRoad" ? { actor: pr.actor, type: "place", piece: "road", edge: x } : { actor: pr.actor, type: "place", piece: "settlement", node: x }, L); }
        g._planMemo = []; suspended(g, () => playTurns(g, o.tailTurns, Math.random, null, o.jitter, null, { policy: L.policy, dice: L.dice })); g._planMemo = null; v = g.winner ? g.players.map((p) => (p.id === g.winner.id ? 1 : 0)) : o.leaf(g);
      } else v = v.slice();
      v.when = 1e6; tree.futures++; return v;
    }
    W.load(); W.sample(r);
    let first = null, payers = null, weight = 1, ends = 0, steps = 0, moves = 0, serial = g.turnSerial | 0, a = a0;
    if (a0.answer === "counter" && !engine.isLegal(a0, { prompt: W.prompt }).ok) a = { actor: a0.actor, type: "respondTrade", offer: a0.offer, answer: "reject" }; // the maker cannot pay it in this world: it falls through
    for (let guard = 0; guard < 600; guard++) {
      pathAdd(path, a); moves++;
      const me = trail && !ends && (a.type === "buyDev" || a.type === "steal" || a.type === "moveRobber") && a.actor === W.seat ? seen(g.players[W.seat]) : null;
      act(engine, a, L);
      if (trail && !ends) { const t = me && seen(g.players[W.seat]); trail.push({ a, got: me ? Object.keys(t).find((c) => t[c] > me[c]) ?? null : null }); }
      if (o.measure && held == null && (g.winner || a.type === "endTurn")) held = RES.reduce((x, c) => x + g.players[W.seat].resources[c], 0); // (measuring: cards in hand at the end of the own turn)
      if (plan && !m1 && (g.winner || a.type === "endTurn")) m1 = g.winner ? g.players.map((p) => (p.id === g.winner.id ? 1 : 0)) : planLeaf(engine, g);
      if (a.type === "roll" || a.type === "endTurn" || (W.setup && !g.setupPhase)) path.later = true;
      if (a.type === "roll") { path.a = mixKey(path.a, g.lastRoll); path.b = mixKey(path.b, g.lastRoll); }
      if (g.winner) break;
      if (a.type === "endTurn") { path.ends = ++ends; steps = 0; if (g.currentPlayerIndex === W.seat) path.next = true; }
      const ps = engine.prompts(), pr = ps.find((p) => p.kind === "respondTrade") || ps[0];
      if (!pr) break;
      if (pr.kind === "preRoll" && ends >= o.treeTurns) break;
      if (pr.kind === "main") steps++;
      if (todo?.length && !ends && pr.actor === W.seat) { a = todo.shift(); continue; } // (the rest of a block)
      if (plan && !ends && pr.actor === W.seat) { // the own turn goes by the plan, no tries
        const key = seenKey(g, W.seat, pr); let x = plan.get(key);
        if (!x && !o.halfPlans) { tree.offPlan++; a = choose(W, tree, pr, path, pr.kind === "main" && steps > o.turnSteps, true); continue; }
        if (!x) { const here = engine._save(), log = engine._log.slice(), ks = engine._knightSeat, dr = g.diceResult; if (!tree.lazy.has(key)) { tree.lazy.set(key, plan.after(trail, key)); } x = tree.lazy.get(key); engine._load(here); engine._log.splice(0, engine._log.length, ...log); engine._knightSeat = ks; g.diceResult = dr; tree.after++; } // (after() goes back to the root: its log is shorter than the one of this future)
        if (x) { if (!base) base = x.v; tree.onPlan++; a = x.a; continue; }
        tree.offPlan++;
      }
      if (asked && !ends && pr.kind === "respondTrade" && asked.some((x) => x.q === pr.actor)) { // learnedYes: only the yes is played out; who says it first follows the learned chances, among those that can pay in this world
        const say = (q, answer) => ({ actor: q, type: "respondTrade", offer: pr.offer, answer });
        if (first == null) {
          const can = asked.filter((x) => RES.every((c) => g.players[x.q].resources[c] >= (a0.want[c] || 0))).map((x) => ({ q: x.q, c: Math.min(1, x.p / Math.max(x.hold, 1e-9)) }));
          let no = 1; for (const x of can) { x.f = no * x.c; no *= 1 - x.c; } weight = 1 - no; payers = can.map((x) => x.q); if (!(weight > 0)) return null; // nobody can say yes here: the same as a refusal
          let u = weight * ((((mixKey(tree.draw, 0x9e5) >>> 0) / 4294967296 + 0.6180339887498949 * n) % 1)); first = can.at(-1).q; for (const x of can) if ((u -= x.f) < 0) { first = x.q; break; }
        }
        a = say(pr.actor, pr.actor === first ? "accept" : "reject"); if (pr.actor === first) asked = null; continue;
      }
      const how = g.setupPhase && o.setupRest !== "tree" ? "hard" : !ends && tree.plan && o.turnBy === "hard" && pr.actor === W.seat ? "hard" : !ends || W.setup ? "tree" : pr.actor === W.seat ? o.insideOwn : o.insideOpp, stop = pr.kind === "main" && steps > o.turnSteps;
      if (how === "hard" && !stop) { Math.random = mulberry32(clockKey(L.policy, g, 64 + (moves & 1023))); a = hardOf(engine, pr); continue; }
      a = choose(W, tree, pr, path, stop, how === "start");
      if (tree.said && !ends && moves <= 3 && a.type === "respondTrade" && a.actor !== W.seat && (a0.type === "offerTrade" || a0.answer === "counter")) { const y = (tree.said[k] ||= { yes: 0, no: 0, counter: 0 }); y[a.answer === "accept" ? "yes" : a.answer === "reject" ? "no" : "counter"]++; } // (what the partners answered inside the tree)
    }
    if (!g.winner && o.tailTurns > 0) { g._planMemo = []; keepRefused(engine, W, a0, () => suspended(g, () => playTurns(g, o.tailTurns, Math.random, null, o.jitter, null, { policy: L.policy, dice: L.dice }))); g._planMemo = null; tree.policyTurns += o.tailTurns; }
    let v = g.winner ? g.players.map((p) => (p.id === g.winner.id ? 1 : 0)) : o.leaf(g);
    // back up from the leaf: what a node passes on is the future's result ("mean"), or, when this future only tried an option its seat does not prefer, the value
    // of the option it does prefer in that position ("opp": opponents' nodes; "all": own nodes too)
    let up = v;
    for (let i = path.trail.length - 1; i >= 0; i--) {
      const [opts, x, seat] = path.trail[i]; x.S.n++;
      for (let q = 0; q < up.length; q++) x.S.s[q] += up[q] - (x.v ? x.v[q] : 0.25 - 0.02 * x.i);
      if (o.backup === "mean" || (o.backup === "opp" && seat === W.seat)) continue;
      let b = null, bv = -Infinity; for (const y of opts) { if (!y.v && !y.S.n) continue; const m = meanOf(y, seat); if (m > bv) { bv = m; b = y; } }
      if (b !== x) { up = up.map((_, q) => meanOf(b, q)); tree.replaced++; }
    }
    // the future's result = the worked-out turn + what came after it: the luck of the own turn (cards bought and stolen) is in the plan, not in the sample
    if (base && m1) v = v.map((x, q) => base[q] + x - m1[q]);
    if (first != null) { v = v.slice(); v.weight = weight; v.first = first; v.payers = payers; }
    if (o.measure || !o.halve) { v = v.slice(); v.m1 = m1 ? m1[W.seat] : null; v.held = held; } // (measuring: the value model at the end of the own turn in this very future)
    v.when = g.winner?.id === W.seat ? 1000 * ends + moves : 1e6; // how soon this future is won (turn ends, then moves): only for options with the same win chance
    tree.futures++; tree.turnEnds += ends; if (path.ownNext) tree.ownNext++; if (L.log) tree.diceLog.push({ k, dice: L.log });
    return v;
  }

  // ── the root ──
  const tooRare = (x) => o.minYes > 0 && !!x.per && x.pAccept < o.minYes;
  /** Bank trades and the build they pay for, as one option: for every piece the hand cannot pay but can after trades, each legal place; the best o.blocks by start value, without those the worked-out turn plays anyway. */
  function tradeBuilds(W, plan, xs) {
    const { engine, g, seat } = W, p = W.p(), rates = Object.fromEntries(RES.map((r) => [r, g.getPlayerTradeRate(p, r)])), out = [];
    for (const [name, cost] of [["settlement", COSTS.settlement], ["city", COSTS.city], ["road", COSTS.road], ["dev", COSTS.development]]) {
      W.load(); if (RES.every((r) => p.resources[r] >= (cost[r] || 0))) continue; const tr = g._aiTradesToComplete(W.p().resources, cost, rates, {}); if (!tr?.length) continue;
      const acts = tr.map(([give, get]) => ({ actor: seat, type: "tradeBank", give, get })); acts.forEach((a) => act(engine, a, luckOf(1))); const q = engine.prompts()[0]; if (!q || q.kind !== "main" || q.actor !== seat) continue;
      for (const b of rootOptions(engine, q).filter((a) => (name === "dev" ? a.type === "buyDev" : a.type === "build" && a.piece === name))) out.push({ acts: [...acts, b] });
    }
    for (const x of out) { x.v = plan.line(x.acts); const y = xs.find((z) => z.key === actionKey(x.acts[0])); if (!x.v || (y && Math.abs(y.prior - x.v[seat]) < 1e-9)) x.v = null; }
    W.load(); return out.filter((x) => x.v).sort((a, b) => b.v[seat] - a.v[seat]).slice(0, o.blocks);
  }
  function rootList(W, offers, history) {
    const { engine, g, prompt, seat, info } = W, xs = []; W.load();
    const add = (action, more) => xs.push({ action, key: actionKey(action), ...more });
    let outside = null, plan = null;
    if (prompt.kind === "respondTrade") {
      const t = tradeAnswers(engine, seat, prompt.offer, { info, ...W.ask });
      let c = 0; t.list.forEach((x) => add(x.action, { pAccept: x.pAccept, ...(x.per ? { per: x.per } : {}), ...(x.action.answer === "counter" && ++c > o.keep.counters ? { dropped: `counter-offer rank ${c}, ${o.keep.counters} raced` } : {}) }));
      outside = [...t.dropped.map((d) => `${d.n} x ${d.why}`), t.closed, t.outside].filter(Boolean).join("; ");
    } else {
      const all = rootOptions(engine, prompt).filter((a, i, l) => !o.only || o.only(a, l)); all.forEach((a) => add(a)); // only: for tests (a shortlist to compare with), never in play
      if (o.ownTurn && !W.setup && xs.length > (offers ? 0 : 1) && OWN_TURN.has(prompt.kind) && g.currentPlayerIndex === seat) {
        plan = ownTurnPlan(W, { leaf: (x) => planLeaf(engine, x), worlds: o.turnWorlds, cap: o.turnCap, short: o.keepOwn, seed: mixKey(o.seed | 0, 0x9147), plus: o.buildPlus, beam: o.turnBeam });
        const v = plan.values(xs.map((x) => x.action)); W.load();
        if (v) xs.forEach((x, i) => { x.first = v[i]; x.prior = v[i][seat]; if (o.buildPlus) x.order = v[i][seat] + (v[i][g.players.length] ?? 0); }); else plan = null;
      }
      if (plan) { /* the start value of every option is the worked-out turn */ } else if (prompt.kind === "discard" && xs.length > o.keep.discard) { // only the own hand changes: the value model on the hand that is left (it sees hands coarsely: ties by nearness to the builds)
        const p = W.p(), hand = { ...p.resources };
        xs.forEach((x) => { RES.forEach((r) => { p.resources[r] = hand[r] - (x.action.cards[r] || 0); }); x.prior = o.leaf(g)[seat] + 1e-4 * handScore(g, p, p.resources); });
        W.load();
      } else if (xs.length > (prompt.kind === "main" ? o.mainMin : o.keep[prompt.kind] ?? Infinity)) xs.forEach((x) => {
        let v = 0;
        for (let w = 0; w < o.priorWorlds; w++) { W.load(); W.sample(mulberry32(0x5eed + 7919 * w)); v += valueAfter(engine, x.action, luckOf(0x77 + w))[seat]; }
        x.prior = v / o.priorWorlds;
      });
      W.load();
      if (xs.length && xs[0].prior != null) { // the cut
        const by = (x) => x.order ?? x.prior, rank = xs.slice().sort((a, b) => by(b) - by(a) || (a.key < b.key ? -1 : 1)), best = by(rank[0]), main = prompt.kind === "main", keep = main ? o.mainMax : o.keep[prompt.kind];
        rank.forEach((x, i) => { if (i >= keep) x.dropped = `start value rank ${i + 1}, ${keep} raced`; else if (main && i >= o.mainMin && by(x) < best - o.mainDelta) x.dropped = `start value ${(100 * (best - by(x))).toFixed(1)} points below the best (cut ${100 * o.mainDelta})`; });
      }
      if (o.blocks && plan && prompt.kind === "main") for (const x of tradeBuilds(W, plan, xs)) add(x.acts[0], { key: x.acts.map(actionKey).join("+"), then: x.acts.slice(1), first: x.v, prior: x.v[seat], ...(x.v[seat] < Math.max(...xs.map((y) => y.prior ?? -1)) - o.mainDelta ? { dropped: "block: start value too low" } : {}) });
      if (prompt.kind === "main") {
        if (!offers) outside = "own trade offers (switched off)";
        else { const t = tradeOffers(engine, seat, { info, max: 40, ...limits(o), ...W.ask, ...(history ? { history } : {}) }); t.list.forEach((x, i) => add(x.action, { pAccept: x.pAccept, ...(x.per ? { per: x.per } : {}), offer: true, ...(i >= o.keep.offers ? { dropped: `trade offer rank ${i + 1}, ${o.keep.offers} raced` } : tooRare(x) ? { dropped: `a yes in ${(100 * x.pAccept).toFixed(0)}%, under ${100 * o.minYes}%` } : {}) })); outside = [...t.dropped.map((d) => `${d.n} x ${d.why}`), t.closed, t.outside].filter(Boolean).join("; "); }
      }
    }
    // an option that wins at once is taken, whatever the futures of the others say (not: what depends on luck or on an answer)
    if (prompt.kind !== "respondTrade") for (const x of xs) {
      if (x.offer || ["roll", "endTurn", "buyDev", "steal", "moveRobber", "discard"].includes(x.action.type)) continue;
      W.load(); act(engine, x.action, luckOf(1)); if (g.winner?.id === seat) { x.wins = true; delete x.dropped; }
    }
    if (xs.some((x) => x.wins)) xs.forEach((x) => { if (!x.wins) x.dropped = "another option wins at once"; });
    W.load();
    if (o.includeHard && xs.length > 1 && !xs.some((x) => x.wins)) { Math.random = mulberry32(5); const h = hardOf(engine, prompt), k = h && actionKey(h), x = xs.find((y) => y.key === k); W.load(); if (x) { x.hard = true; if (x.dropped) { x.was = x.dropped; delete x.dropped; } } }
    if (o.must) { const k = actionKey(o.must), x = xs.find((y) => y.key === k); if (x) { x.must = true; if (x.dropped && !xs.some((y) => y.wins)) { x.was = x.dropped; delete x.dropped; } } }
    xs.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)); // a neutral order
    return { xs, outside, plan };
  }
  /** The futures after a yes, weighed by the new chances. One was played with the partner `first` saying yes, drawn with chance f(old) among those that could pay; so its weight goes with f(new) / f(old). */
  function reweigh(vs, per0, per1) {
    if (!vs || !per0 || !per1) return; const f = (per, payers, q) => { let no = 1; for (const z of payers) { const x = per.find((y) => y.q === z), c = x ? Math.min(1, x.p / Math.max(x.hold, 1e-9)) : 0; if (z === q) return no * c; no *= 1 - c; } return 0; };
    for (const v of vs) if (v) { const a = f(per0, v.payers, v.first); v.weight = a > 0 ? (v.weight * f(per1, v.payers, v.first)) / a : 0; }
  }
  /** Futures of the options `cands`. old: the race of the same choice before a refusal: its futures are kept, the options in old.dead are out, and only a tie
   *  between the best two is topped up (topUp futures at most). */
  function race(W, cands, seed, budget, tree, old = null) {
    const K = cands.length, seat = W.seat, X = old || { all: cands.map(() => []), sums: cands.map(() => 0), dead: new Set(), perm: new Map(), final: null }, { all, sums, dead } = X;
    const idx = cands.map((_, i) => i).filter((k) => !dead.has(k)), R = Math.max(1, Math.ceil(Math.log2(idx.length)));
    let alive = idx.slice(), used = 0, early = false;
    const mean = (k) => (all[k].length ? sums[k] / all[k].length : -1), pr = (k) => cands[k].prior ?? 0;
    const pair = (a, b) => { const n = Math.min(all[a].length, all[b].length); let m = 0, q = 0; for (let i = 0; i < n; i++) m += all[a][i][seat] - all[b][i][seat]; m /= n; for (let i = 0; i < n; i++) q += (all[a][i][seat] - all[b][i][seat] - m) ** 2; return { m, se: n > 1 ? Math.sqrt(q / (n - 1) / n) : Infinity, n }; };
    const soon = (k) => all[k].reduce((x, v) => x + v.when, 0) / Math.max(1, all[k].length);
    const better = (a, b) => { const d = mean(a) - mean(b); return Math.abs(d) > 1e-12 ? d : soon(b) - soon(a) || pr(a) - pr(b) || b - a; }, // equal win chances: the one that wins soonest
 top = (ks) => ks.reduce((b, k) => (b == null || better(k, b) > 0 ? k : b), null);
    // learnedYes: a refusal leaves the position as it was, so in the share of refusals an offer is worth what the best other option is worth on the same luck (a refused counter-offer: what "reject" is
    // worth), and only what a yes changes is played out: value = other + chance x (after the yes - other). An offer that nobody can take is worth exactly the other option.
    const yes = (X.yes ||= cands.map(() => [])), NOTHING = Object.assign(W.g.players.map(() => 0), { when: 1e6 }), rejectAt = cands.findIndex((c) => c.action.answer === "reject"), mixed = cands.map((_, k) => k).filter((k) => cands[k].per);
    const mix = (ks) => { if (!mixed.length) return; const q = plain(ks); for (const k of mixed) { const o0 = cands[k].action.answer === "counter" && rejectAt >= 0 ? rejectAt : q; if (o0 == null || !ks.includes(k)) continue; sums[k] = 0; all[k] = yes[k].map((v, j) => { const u = all[o0][j]; if (!v || !u) { const z = u || NOTHING; sums[k] += z[seat]; return z; } const w = v.weight, z = u.map((x, i) => x + w * (v[i] - x)); z.when = u.when; sums[k] += z[seat]; return z; }); } };
    const plain = (ks) => top(ks.filter((k) => !cands[k].offer)); // the best option that is no trade offer
    const one = (k) => { // the next future of option k: future j is the same luck for every option
      const j = all[k].length, b = j - (j % 36); if (!X.perm.has(b)) X.perm.set(b, shuffle(Array.from({ length: 36 }, (_, i) => i), mulberry32(mixKey(seed, 0x36 + b))));
      o.onFuture?.(j, k); const v = future(W, k, cands[k].action, mixKey(seed, j), X.perm.get(b)[j % 36], tree, cands[k].per || null, j, cands[k].then || null); used++; if (cands[k].per) { yes[k].push(v); all[k].push(NOTHING); return; } all[k].push(v); sums[k] += v[seat];
    };
    if (old && mixed.length) { // learnedYes after a refusal: the moves that are no offer have all their futures; an offer with fewer (new in the race, or dropped early under its old chance) gets a first share, and all of them only when it could still be the best
      const own = idx.filter((k) => !cands[k].offer), q = plain(own), full = all[q].length, offers = idx.filter((k) => cands[k].offer), has = (k) => (yes[k].length || all[k].length); mix([q, ...offers]);
      for (const k of offers) while (has(k) < Math.min(full, 24)) one(k); mix([q, ...offers]);
      for (let r = 0; r < 2; r++) { const b = top([q, ...offers]); for (const k of offers) if (has(k) < full && (k === b || !(pair(b, k).m > 2 * pair(b, k).se))) while (has(k) < full) one(k); mix([q, ...offers]); }
      alive = [...own.filter((k) => X.final.includes(k) || k === q), ...offers.filter((k) => has(k) >= full)];
    } else if (old) { // go on with the options that ran to the end; when the refusal leaves fewer than two (or no move that is no offer), the best eliminated ones come back
      const full = Math.max(...all.map((v) => v.length)), stay = idx.filter((k) => X.final.includes(k)), back = idx.filter((k) => !stay.includes(k)).sort((a, b) => better(b, a));
      while (back.length && (stay.length < 2 || (plain(stay) == null && back.some((k) => !cands[k].offer)))) { const i = plain(stay) == null ? Math.max(0, back.findIndex((k) => !cands[k].offer)) : 0; stay.push(back.splice(i, 1)[0]); }
      for (const k of stay) while (all[k].length < full) one(k); // equal futures first (this may cost more than topUp)
      alive = stay;
      for (let u0 = used; alive.length > 1 && used - u0 < o.topUp;) {
        const a = top(alive), b = top(alive.filter((k) => k !== a)); if (mean(a) - mean(b) > pair(a, b).se) break;
        for (let t = 0; t < 4; t++) for (const k of alive) one(k);
      }
    } else if (o.fair) {
      const { min, step, z, max } = o.fair;
      for (let j = 0; alive.length > 1 && j < max;) {
        for (const end = Math.min(max, j ? j + step : min); j < end; j++) for (const k of alive) one(k);
        mix(alive); const b = top(alive), q = plain(alive); // (the best move that is no offer always runs on, as in the halving)
        alive = alive.filter((k) => { if (k === b || k === q || (k === rejectAt && mixed.length)) return true; const d = pair(b, k); return !(d.m > z * d.se + 1e-9); });
      }
      early = alive.length < 2;
    } else {
      if (o.perOption) budget = o.perOption * K; let j = 0;
      for (let r = 0; r < R && !early; r++) {
        const end = (budget * (r + 1)) / R, j0 = j;
        while (j < j0 + 2 || used < end) {
          for (const k of alive) one(k);
          j++; mix(alive);
          if (idx.length > 1 && j >= o.earlyMin && j % 4 === 0) { const b = top(alive); if (alive.every((k) => { if (k === b) return true; const d = pair(b, k); return d.m > o.earlyZ * d.se + 1e-9; })) { early = true; break; } }
        }
        if (o.halve && r < R - 1 && !early) { const q = plain(alive); alive = alive.slice().sort((a, b) => better(b, a)).slice(0, Math.max(2, Math.ceil(alive.length / 2))); if (q != null && !alive.includes(q)) alive.push(q); if (rejectAt >= 0 && mixed.some((k) => alive.includes(k)) && !alive.includes(rejectAt)) alive.push(rejectAt); if (o.hardFirst) { const h0 = cands.findIndex((c) => c.hard); if (h0 >= 0 && !alive.includes(h0)) alive.push(h0); } if (o.must) { const m = cands.findIndex((c) => c.must); if (m >= 0 && !alive.includes(m)) alive.push(m); } alive.sort((a, b) => a - b); } // (the best move that is no offer always runs on: offers are judged against it)
      }
    }
    // the choice, only among the options that ran to the end, all on the same futures: the best mean; a trade offer only when it beats the best other option by
    // more than offerZ standard errors of their paired difference
    X.final = alive; if (o.measure || !o.halve) stats.all = all.map((v, k) => ({ key: cands[k].key, action: cands[k].action, S: cands[k].prior ?? null, v: v.map((x) => x[seat]), m1: v.map((x) => x.m1), held: v.map((x) => x.held) }));
    let pick = top(alive), held = null; const q = plain(alive);
    if (cands[pick].offer && q != null && o.offerZ > 0) { const ok = alive.filter((k) => { if (!cands[k].offer) return k === q; const d = pair(k, q); return d.m > o.offerZ * d.se; }), p2 = top(ok); if (p2 !== pick) { held = pick; pick = p2; } }
    // `posterior`: which move, when it is no offer: every raced one, also those that stopped early. Whether an offer is made stays the rule above, on the futures alone (an offer has no start value)
    let shrunk = null; if (POST && o.postKinds.includes(W.prompt.kind) && tree.plan && !cands[pick].offer) {
      const ks = idx.filter((k) => !cands[k].offer); if (ks.length > 1 && ks.every((k) => cands[k].prior != null)) { const v = posteriorValues(ks.map((k) => cands[k].prior), ks.map((k) => all[k].map((x) => x[seat])), POST.c); shrunk = all.map(() => null); ks.forEach((k, i) => { shrunk[k] = v[i]; }); pick = ks.reduce((b, k) => { const d = shrunk[k] - shrunk[b]; return (Math.abs(d) > 1e-12 ? d : better(k, b)) > 0 ? k : b; }); }
    }
    if (o.hardFirst) { const h0 = cands.findIndex((c) => c.hard); if (h0 >= 0) { let b = h0, bm = 0; for (const k of alive) { if (k === h0) continue; const d = pair(k, h0); if (d.m > d.se + 0.002 && d.m > bm) { bm = d.m; b = k; } } pick = b; } }
    const h = cands.findIndex((c) => c.hard), stat = (xs) => { const n = xs.length, m = xs.reduce((a, b) => a + b, 0) / n; return { m, se: n > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1) / n) : null }; };
    const per = all.map((v) => (v.length ? stat(v.map((x) => x[seat])) : { m: null, se: null })), dh = h < 0 ? null : pair(pick, h);
    // pickZ: what the old search's rule would play (leave Hard only for a gain above 1 standard error + 0.2 points): for comparison only
    return { X, K, pick, held, hard: h, pickZ: h < 0 || pick === h || dh.m > dh.se + 0.002 ? pick : h, used, early, n: all.map((v) => v.length), mean: per.map((x) => x.m), ses: per.map((x) => x.se), ...(shrunk ? { posterior: shrunk } : {}), gaps: all.map((_, k) => (k === pick || !all[k].length ? null : pair(k, pick))), gain: dh?.m ?? 0, se: dh?.se ?? 0, win: W.g.players.map((_, q) => stat(all[pick].map((x) => x[q]))) };
  }
  /** The seed: the caller's, plus what the seat sees (so two steps of one turn get different luck). */
  const seedOf = (g, prompt) => { const p = g.players[prompt.actor]; let h = mixKey(o.seed | 0, 0xe191e); [g.turn, g.turnSerial | 0, prompt.actor, ALL_KINDS.indexOf(prompt.kind), prompt.count | 0, prompt.offer | 0, g.setupStep | 0, ...RES.map((r) => p.resources[r]), p.roads.size, p.settlements.size, p.cities.size].forEach((x) => { h = mixKey(h, x | 0); }); return h; };

  /** What the acting seat sees in its main turn, trades aside: the same key = the same choice (only an offer was refused in between). */
  const posKey = (g, seat, info) => { const p = g.players[seat]; return [info, g.turn, g.turnSerial | 0, seat, g.robberHexId, g.currentTurnPlayedDevCard, g.devDeck.length, ...RES.map((r) => `${p.resources[r]}/${g.bank[r]}`), JSON.stringify(p.devCards), JSON.stringify(p.newDevCards), p.devVictoryPoints, ...g.players.map((q) => `${q.roads.size}.${q.settlements.size}.${q.cities.size}.${q.knightsPlayed}.${RES.reduce((a, r) => a + q.resources[r], 0)}`)].join("|"); };
  /** memo: { } kept by the caller through one game: after a refused offer the search of the same choice goes on where it was (reuse). history: the turn's offers and
   *  refusals (engine-trade.js turnTrades), for a caller whose engine does not carry the log of this turn. */
  function decide(engine, prompt, ask) {
    const k = (prompt.kind.startsWith("setup") ? o.byKind?.[prompt.kind + (engine.g.players[prompt.actor].settlements.size + (prompt.kind === "setupSettlement" ? 1 : 0))] : null) ?? o.byKind?.[prompt.kind]; if (!k) return decideNow(engine, prompt, ask);
    const was = Object.fromEntries(Object.keys(k).map((x) => [x, o[x]])); Object.assign(o, k);
    try { return decideNow(engine, prompt, ask); } finally { Object.assign(o, was); }
  }
  /** What is left of a block after its first move, and the position it then stands in. */
  const nextOf = (engine, prompt, info, acts) => onView(engine, prompt, info, (W) => { W.load(); act(engine, acts[0], luckOf(1)); const q = engine.prompts()[0]; return q ? { turn: W.g.turnSerial, key: seenKey(W.g, W.seat, q), acts: acts.slice(1) } : null; });
  function decideNow(engine, prompt, { info = "seat", offers = true, value = false, diceLog = false, memo = null, history = null, belief = null } = {}) {
    const g = engine.g, t0 = now(); if (o.learnedYes && !belief) belief = newBelief(yesModel(o.learnedYes), g.players.length);
    if (!supported(g) || !ALL_KINDS.includes(prompt.kind)) return null;
    if (info !== "seat" && info !== "all") throw new Error(`engine-bot: info ${info}`);
    const key = memo && o.reuse && (!belief || o.reuseYes) && prompt.kind === "main" && offers ? posKey(g, prompt.actor, info) : null, was = key && memo[prompt.actor]?.key === key && memo[prompt.actor].g === g ? memo[prompt.actor] : null;
    if (pend && prompt.kind === "main") { const x = pend; pend = null; const a = x.acts[0]; // the rest of a chosen block, when the seat stands where the block left it
      if (x.turn === g.turnSerial && x.key === seenKey(g, prompt.actor, prompt) && engine.isLegal(a, { prompt }).ok) { if (x.acts.length > 1) pend = nextOf(engine, prompt, info, x.acts); return { action: a, fallback: a, cand: { acts: [a], hard: false }, record: { K: 1, pick: 0, used: 0, n: [0], mean: [null], options: [], tree: {}, block: true, win: null } }; } }
    const res = onView(engine, prompt, info, (W) => {
      let xs, outside, plan, cands, tree, rec, one = false; spots = new Map(); { const f = belief && prompt.kind === "respondTrade" ? engine._offers.find((x) => x.id === prompt.offer) : null; W.ask = belief ? { yes: learnedYes(belief, o.leaf, f ? { seat: f.from, cards: f.give } : null) } : null; }
      if (was) { // the same choice again: only offers can have gone
        ({ xs, cands, tree } = was); W.load();
        const t = tradeOffers(engine, prompt.actor, { info, max: 40, ...limits(o), ...W.ask, ...(history ? { history } : {}) }), open = new Set(t.list.map((x) => actionKey(x.action)));
        cands.forEach((x, k) => { if (x.offer && !open.has(x.key)) was.X.dead.add(k); });
        outside = [...t.dropped.map((d) => `${d.n} x ${d.why}`), t.closed, t.outside, "offers that were not raced before the refusal"].filter(Boolean).join("; ");
        if (belief) { // the refusal moved the chances: every offer gets its new ones, and the offers that now belong to the first ones come into the race
          const now = new Map(t.list.slice(0, o.keep.offers).filter((x) => !tooRare(x)).map((x) => [actionKey(x.action), x]));
          cands.forEach((x, k) => { if (!x.offer) return; const y = now.get(x.key); if (!y) { was.X.dead.add(k); return; } was.X.dead.delete(k); reweigh(was.X.yes?.[k], x.per, y.per); x.per = y.per; x.pAccept = y.pAccept; now.delete(x.key); });
          for (const [k2, y] of now) { const x = { action: y.action, key: k2, offer: true, pAccept: y.pAccept, ...(y.per ? { per: y.per } : {}) }; xs.push(x); cands.push(x); tree.first.push(null); was.X.all.push([]); was.X.sums.push(0); was.X.yes?.push([]); }
        }
        rec = race(W, cands, was.seed, 0, tree, was.X); rec.reused = true;
      } else {
        ({ xs, outside, plan } = rootList(W, offers, history)); cands = xs.filter((x) => !x.dropped);
        if (!cands.length) return null;
        const seed0 = seedOf(g, prompt); tree = { nodes: new Map(), moves: new Map(), levels: {}, futures: 0, ownNext: 0, turnEnds: 0, policyTurns: 0, replaced: 0, plan, first: cands.map((x) => x.first || null), lazy: new Map(), after: 0, onPlan: 0, offPlan: 0, ...(diceLog ? { diceLog: [] } : {}), ...(o.saidLog ? { said: [] } : {}), draw: seed0 };
        one = cands.length === 1; const seed = seedOf(g, prompt);
        rec = one && !value ? { K: 1, pick: 0, hard: -1, pickZ: 0, used: 0, n: [0], mean: [null], ses: [null], gaps: [null], gain: 0, se: 0, win: null } : race(W, cands, seed, prompt.kind.startsWith("setup") ? o.setupFutures : o.futures, tree);
        if (memo) memo[prompt.actor] = key && !one ? { key, g, xs, cands, tree, seed, X: rec.X } : null;
      }
      rec.options = xs.map((x) => { const k = cands.indexOf(x); return { acts: [x.action], hard: !!x.hard, prior: x.prior ?? null, ...(x.pAccept != null ? { pAccept: x.pAccept } : {}), ...(x.must ? { must: true } : {}), ...(k < 0 ? { status: "dropped", why: x.dropped } : { status: k === rec.pick ? "chosen" : "raced", value: rec.mean[k], se: rec.ses[k], n: rec.n[k], gap: rec.gaps[k], ...(was?.X.dead.has(k) ? { status: "dropped", why: "refused this turn, or no better for that partner than a refused offer" } : one ? { why: "the only option" } : k === rec.held ? { why: `best mean, but not better than the best move without a trade by more than ${o.offerZ} standard error` } : x.was ? { why: `raced as Hard's answer (${x.was})` } : {}) }) }; });
      if (tree.said) rec.said = tree.said[rec.pick] || null;
      rec.notEvaluated = outside || null;
      rec.tree = { ownTurn: tree.plan ? { ...tree.plan.stat, positions: tree.plan.memo.size, after: tree.after, onPlan: tree.onPlan, offPlan: tree.offPlan } : null, nodes: tree.nodes.size, moves: tree.moves.size, levels: tree.levels, replaced: tree.replaced, futures: tree.futures, ownNext: tree.ownNext, turnEnds: tree.futures ? tree.turnEnds / tree.futures : 0, policy: o.tailTurns ? `Hard, ${o.tailTurns} turn ends after the tree` : "none", ...(tree.diceLog ? { diceLog: tree.diceLog } : {}) };
      const sure = cands.map((x, k) => k).filter((k) => cands[k].action.answer !== "counter" && !was?.X.dead.has(k)).sort((x, y) => rec.n[y] - rec.n[x] || rec.mean[y] - rec.mean[x])[0]; // (the most futures first: never an option that was eliminated early)
      return { action: cands[rec.pick].action, ...(cands[rec.pick].then ? { then: cands[rec.pick].then } : {}), ...(cands[rec.pick].per ? { per: cands[rec.pick].per } : {}), fallback: sure == null ? null : cands[sure].action, cand: { acts: [cands[rec.pick].action], hard: !!cands[rec.pick].hard }, record: rec };
    });
    if (res?.then) pend = nextOf(engine, prompt, info, [res.action, ...res.then]);
    if (res) { const R = res.record; stats.decisions++; stats.futures += R.used; const b = (stats.byKind[prompt.kind] ||= { n: 0, raced: 0, futures: 0, differs: 0, ownNext: 0, handedToHard: 0 }); b.n++; b.futures += R.used; { const y = ((b.cost ||= {})[R.reused ? "after a refusal" : R.K > 1 ? "first call" : "one option"] ||= { n: 0, ms: 0, futures: 0, offers: 0 }); y.n++; y.ms += now() - t0; y.futures += R.used; if (res.action.type === "offerTrade") y.offers++; } if (R.K > 1) { b.raced++; if (!res.cand.hard) b.differs++; } if (R.tree.ownNext) b.ownNext++; b.ownNextFutures = (b.ownNextFutures || 0) + R.tree.ownNext; for (const [k, x] of Object.entries(R.tree.levels || {})) { const y = ((b.levels ||= {})[k] ||= {}); for (const f in x) y[f] = (y[f] || 0) + x[f]; } }
    return res;
  }
  /** Independent referee: options [{ acts: [action, ...] }] played to the END of the game by Hard bots on `n` futures of another seed. [per option: [1 | 0]] */
  function referee(engine, prompt, options, n, seed, info = "seat", probeAt = null) { // probeAt(k, turn ends played after the option, g): for tests, called at the option's end, one round later and when the game is over (Infinity)
    return onView(engine, prompt, info, (W) => {
      const { g } = W, out = options.map(() => []), P1 = g.players.length - 1;
      for (let j = 0; j < n; j++) options.forEach((c, k) => {
        const s = mixKey(mixKey(seed, 0x4ef), j), L = luckOf(s);
        W.load(); W.sample(mulberry32(s)); let over = false;
        for (const a of c.acts) { if (g.winner || over) break; if (a.answer === "counter" && !engine.isLegal(a, { prompt }).ok) act(engine, { actor: a.actor, type: "respondTrade", offer: a.offer, answer: "reject" }, L); else act(engine, a, L); if (a.type === "roll" || a.type === "endTurn") over = true; }
        Math.random = mulberry32(mixKey(s, 5)); hardDrain(engine);
        g._planMemo = [];
        if (!g.winner) keepRefused(engine, W, c.acts[0], () => suspended(g, () => { if (g.setupPhase) finishSetup(g, mulberry32(mixKey(s, 4))); if (probeAt) { probeAt(k, 0, g); if (!g.winner) playTurns(g, P1, Math.random, null, o.jitter, null, { policy: L.policy, dice: L.dice }); probeAt(k, P1, g); } if (!g.winner) playTurns(g, 1e6, Math.random, null, o.jitter, null, { policy: L.policy, dice: L.dice }); }));
        if (probeAt) probeAt(k, Infinity, g); g._planMemo = null; out[k].push(g.winner?.id === W.seat ? 1 : 0);
      });
      return out;
    });
  }
  /** WITHOUT FUTURES (self-play, scripts/engine-selfplay-gen.mjs): every option with what the value model gives the seat right after it, or (cap > 0) at the end
   *  of the worked-out own turn. The seat's own view: hidden cards dealt `worlds` times. An offer: the best move now + the chance of a yes x what the cards would
   *  add. Set-up spots after the first `spots` of the cheap order have no value (null): they can be drawn, not preferred.
   *  cards "mean": a bought or stolen card counts by its mean over what it can be, not by the one the dealt world gives. counters: 0: only yes or no to an offer. trees: only the first so many trees of the model. maxOffers: offers a turn.
   *  -> { list: [{ a, v }] best first, plan: Map of seenKey -> { a } for the rest of the turn, or null } */
  function quick(engine, prompt, { worlds = 1, cap = 0, spots: look = 12, offers = 4, counters = o.keep.counters, trees = Infinity, maxOffers = 4, tradeWorlds = 0, margin = 0.002, cards = "one" } = {}) {
    const g = engine.g; if (!supported(g) || !ALL_KINDS.includes(prompt.kind)) return null;
    return onView(engine, prompt, "seat", (W) => {
      const { seat } = W, seed = seedOf(g, prompt), dealt = [], mean = (f) => { let v = 0; for (const s of dealt) { W.load(s); v += f(s); } return v / dealt.length; };
      for (let w = 0; w < worlds; w++) { W.load(); W.sample(mulberry32(mixKey(seed, 0x91 + w))); dealt.push(engine._save()); }
      const own = !W.setup && OWN_TURN.has(prompt.kind) && g.currentPlayerIndex === seat, won = () => (g.winner ? (g.winner.id === seat ? 1 : 0) : null);
      // the value of a move in the own turn: the model where it is at home, after the END of that turn (as the plan reads it); a bank trade or a card played may be followed by one more build
      const stop = () => { if (won() != null) return won(); const pr = engine.prompts()[0]; if (pr?.kind === "main" && pr.actor === seat) act(engine, { actor: seat, type: "endTurn" }, luckOf(1)); return won() ?? o.leaf(g, trees)[seat]; };
      const at = (a) => (s) => {
        if (cards === "mean" && own && a.type === "buyDev") { // a bought card: the mean over every kind this seat has not seen, instead of the one card on top of the dealt deck
          W.load(s); const n = {}; let N = 0, v = 0; const see = (t, k) => { if (k) { n[t] = (n[t] || 0) + k; N += k; } }; g.devDeck.forEach((t) => see(t, 1));
          g.players.forEach((q) => { if (q.id !== seat) { for (const t in q.devCards) see(t, q.devCards[t] + q.newDevCards[t]); see("victoryPoint", q.devVictoryPoints); } });
          for (const t in n) { W.load(s); const i = g.devDeck.indexOf(t); g.devDeck.splice(i < 0 ? g.devDeck.length - 1 : i, 1); g.devDeck.push(t); act(engine, a, luckOf(1)); v += (stop() * n[t]) / N; } return v;
        }
        if (cards === "mean" && (a.type === "steal" || a.type === "moveRobber" || (a.type === "playDev" && a.card === "knight"))) { // a stolen card: the mean over the cards of that hand; where to rob after a Knight, and whom: the first of the cheap order, whom after a tile: the best
          const later = () => { if (won() != null) return won(); settle(engine, luckOf(1)); return own ? stop() : won() ?? o.leaf(g, trees)[seat]; };
          const go = (b) => { const s1 = engine._save(), hands = g.players.map((q) => ({ ...q.resources })), nl = engine._log.length; Math.random = mulberry32(1); put(engine, b); const st = engine._log.at(-1)?.chance?.find((c) => c.node === "steal"); engine._log.length = nl;
            if (st) { const h = hands[g.players.findIndex((q) => q.id !== seat && q.resources[st.outcome] === hands[q.id][st.outcome] - 1)], N = RES.reduce((x, r) => x + h[r], 0); let v = 0; for (const r of RES) if (h[r]) { engine._load(s1); put(engine, b, { chance: [{ node: "steal", outcome: r }] }); engine._log.length = nl; v += (h[r] / N) * later(); } return v; }
            const pr = won() == null ? engine.prompts()[0] : null; if (!pr || pr.actor !== seat || !["moveRobber", "steal"].includes(pr.kind)) return later();
            const L = innerOptions(engine, pr, pr.kind === "steal" && b.type === "moveRobber" ? 3 : 1), s2 = engine._save(); return Math.max(...L.map((c) => { engine._load(s2); return go(c); })); };
          W.load(s); return go(a);
        }
        W.load(s); if (!own) return valueAfter(engine, a, luckOf(mixKey(seed, 0x33)), trees)[seat];
        act(engine, a, luckOf(mixKey(seed, 0x33))); if (a.type === "endTurn") return won() ?? o.leaf(g, trees)[seat]; settle(engine, luckOf(1)); if (won() != null) return won();
        const more = a.type === "tradeBank" || a.type === "playDev" || prompt.kind !== "main" ? engine._save() : null; let v = stop();
        if (more) { engine._load(more); const pr = engine.prompts()[0]; if (pr?.kind === "main") for (const b of innerOptions(engine, pr, 4)) if (b.type === "build" || b.type === "buyDev") { engine._load(more); act(engine, b, luckOf(2)); v = Math.max(v, stop()); } }
        return v;
      };
      let list, plan = null;
      const swap = (from, to, give, want) => RES.forEach((r) => { const d = (want[r] || 0) - (give[r] || 0); g.players[from].resources[r] += d; g.players[to].resources[r] -= d; });
      if (prompt.kind === "respondTrade") {
        const f = W.offer, no = mean(() => o.leaf(g, trees)[seat]); let c = 0; W.load();
        const A = counters > 0 ? tradeAnswers(engine, seat, prompt.offer, { info: "seat" }).list : innerOptions(engine, prompt, 2).map((action) => ({ action })); // (what it can pay with its own cards)
        list = A.filter((x) => x.action.answer !== "counter" || ++c <= counters).map(({ action: a, pAccept }) => ({ a, v: a.answer === "reject" ? no
          : a.answer === "accept" ? mean(() => { swap(f.from, seat, f.give, f.want); return o.leaf(g, trees)[seat]; })
          : no + (pAccept ?? 0.3) * Math.min(1, mean(() => { const m = g.players[f.from].resources; if (RES.some((r) => m[r] < (a.want[r] || 0))) return no; swap(seat, f.from, a.give, a.want); return o.leaf(g, trees)[seat]; }) - no) }));
      } else {
        W.load(); const acts = rootOptions(engine, prompt).filter((a) => a.type !== "offerTrade");
        if (cap > 0 && own) {
          const T = ownTurnPlan(W, { leaf: (x) => o.leaf(x), worlds, cap, short: 4, seed: mixKey(seed, 0x9147) }), v = T.values(acts); W.load(); if (v) { plan = T.memo; list = acts.map((a, i) => ({ a, v: v[i][seat] })); }
        }
        if (!list) {
          const some = prompt.kind === "setupSettlement" ? new Set(innerOptions(engine, prompt, look).map(actionKey)) : null;
          list = acts.map((a) => ({ a, v: some && !some.has(actionKey(a)) ? null : prompt.kind === "discard" ? mean(() => { const R = g.players[seat].resources; RES.forEach((r) => { R[r] -= a.cards[r] || 0; }); return o.leaf(g, trees)[seat] + 1e-4 * handScore(g, g.players[seat], R); }) : mean(at(a)) }));
        }
        if (prompt.kind === "main" && offers > 0) {
          W.load(); const L = tradeOffers(engine, seat, { info: "seat", max: offers, maxOffersPerTurn: maxOffers, ...(tradeWorlds ? { worlds: tradeWorlds } : {}) }).list;
          if (L.length) {
            const top = () => { const s = engine._save(); let b = -1; for (const a of innerOptions(engine, prompt, 5)) b = Math.max(b, at(a)(s)); return b; }, now = mean(top), best = Math.max(...list.map((x) => x.v));
            for (const { action: a, pAccept } of L) { const to = (Array.isArray(a.to) ? a.to : g.players.map((q) => q.id)).filter((q) => q !== seat); // (in a dealt world where nobody asked holds the cards the offer gives nothing)
              const gain = mean(() => { const q = to.find((q) => RES.every((r) => g.players[q].resources[r] >= (a.want[r] || 0))); if (q == null) return now; swap(seat, q, a.give, a.want); return top(); }) - now;
              list.push({ a, v: best + (pAccept ?? 0.3) * gain - margin }); }
          }
        }
      }
      list.forEach((x) => { x.key = actionKey(x.a); }); list.sort((x, y) => (y.v ?? -1) - (x.v ?? -1) || (x.key < y.key ? -1 : 1));
      return { list, plan };
    });
  }
  return { opts: o, stats, decide, quick, referee, setupPick: (e, pr) => { spots = new Map(); return setupPick(e, pr); } };
}

const yesModel = (x) => (x === true ? ACCEPT_MODEL : x);
/** sameDeal: the hidden cards behind the start values of a decision after the next roll follow from the future's seed, the turn, the seat and which decision of its kind this is for that seat in that turn:
 *  so the same decision sees the same cards under every root option, another future or a second decision sees others. Only public things go in; the cards themselves are dealt from the seat's own view. */
export function dealSeed(path, g, seat, kind) {
  const k = `${g.turnSerial | 0}|${seat}|${kind}`, n = (path.nth ||= new Map()).get(k) || 0; path.nth.set(k, n + 1);
  return mixKey(mixKey(mixKey(mixKey(path.seed, 0x5a3e), g.turnSerial | 0), 16 * seat + ALL_KINDS.indexOf(kind)), n);
}
/** The engine that drives g: the active one, or one made for this call. */
function withEngine(g, fn) {
  if (g.__api?.active) return fn(g.__api.active);
  const e = createEngine(g).takeControl("all");
  try { return fn(e); } finally { e.release(); }
}
export { turnTrades };
const searchFor = (budget, seed) => makeEngineSearch({ ...(typeof budget === "string" ? { tier: budget } : budget || {}), seed: seed | 0 });

/**
 * THE interface. The best action of `seat` under `prompt` (null: the prompt it holds now) in the game g; g is as it was afterwards.
 *   info "seat": only what that seat may know | "all": the true hands and development cards (future dice and the deck's order stay unknown)
 *   budget "small" | "medium" | "large", or options (ENGINE_OPTS)
 * -> { action, value, win, tree, options: [{ action, value, se, n, status: "raced" | "dropped" | "not evaluated", why, prior, chosen }], futures, ms }
 * memo: an object of the caller, kept through one game ({} at its start): after a refused offer the same choice goes on instead of starting again.
 * history: { made, refused } of this turn (turnTrades(engine)), when the engine that drives g does not carry this turn's log: the cap on offers and "no refused offer
 *   again" read it. Left out: read from the engine's log.
 * uncertain (only with a counter-offer): the maker may not hold the asked cards, which this seat cannot know; play `fallback` when the game refuses `action`.
 * action null: not supported here (other variants) or nothing to decide.
 * tree: what was searched (see the head of this file); policy: what plays beyond the tree.
 */
export function decide(g, seat, prompt = null, { info = "seat", budget = "medium", seed = 0, offers = true, memo = null, history = null } = {}) {
  const t0 = now();
  return withEngine(g, (e) => {
    const pr = prompt || e.promptFor(seat), d = pr && searchFor(budget, seed).decide(e, pr, { info, offers, value: true, memo, history });
    if (!d) return { action: null, value: null, win: null, options: [], futures: 0, ms: now() - t0, why: pr ? "this prompt or variant is not supported" : "this seat has nothing to decide" };
    const R = d.record, options = R.options.map((x) => ({ action: x.acts[0], value: x.value ?? null, se: x.se ?? null, n: x.n ?? 0,
      status: x.status === "dropped" ? "dropped" : "raced", why: x.why || null, prior: x.prior, chosen: x.status === "chosen", ...(x.pAccept != null ? { pAccept: x.pAccept } : {}) }));
    if (R.notEvaluated) options.push({ action: null, value: null, se: null, n: 0, status: "not evaluated", why: R.notEvaluated, prior: null, chosen: false });
    const sure = d.action.answer === "counter" ? d.fallback : null;
    return { action: d.action, ...(sure ? { uncertain: true, fallback: sure } : {}), value: R.mean[R.pick], win: R.win.map((x) => x.m), options, futures: R.used, reused: !!R.reused, tree: R.tree, ms: now() - t0 };
  });
}
/** Every seat's win chance now, with nothing to choose: the value of the best option of whoever has to decide (so it agrees with decide()).
 *  info "all" (default: the review) or "seat" (through the eyes of the one who has to decide). -> { win, se, futures, ms } */
export function evaluate(g, { info = "all", budget = "medium", seed = 0 } = {}) {
  const t0 = now();
  if (g.winner) return { win: g.players.map((p) => (p.id === g.winner.id ? 1 : 0)), se: g.players.map(() => 0), futures: 0, ms: now() - t0 };
  return withEngine(g, (e) => {
    const pr = e.prompts().find((p) => p.kind === "respondTrade") || e.prompt(), d = pr && searchFor(budget, seed).decide(e, pr, { info, value: true });
    if (!d) return { win: null, se: null, futures: 0, ms: now() - t0, why: "this prompt or variant is not supported" };
    return { win: d.record.win.map((x) => x.m), se: d.record.win.map((x) => x.se), futures: d.record.used, ms: now() - t0 };
  });
}

/** The playing bot: every prompt of classic turn play decided by the engine. Other variants (Seafarers, 5-6 players, Rush) are not done: `other` (a legacy Hard
 *  bot) answers there, counted in stats.byKind[kind].handedToHard. onRefuse(seat): called when this bot turns an offer of `seat` down. */
export function engineBot({ strategy = null, info = "seat", onRefuse = null, turnSteps = 24, ...opts } = {}) {
  const S = makeEngineSearch(opts), meta = { id: "engine", name: "Engine (experiment)" }, other = legacyBot(meta, { strategy }), turn = new Map(), memo = {}, beliefs = new WeakMap(); // beliefs: per game (its engine), what each seat of this bot believes about its partners
  return {
    ...other, ...meta, search: S,
    init(seat, setup) { turn.delete(seat); memo[seat] = null; other.init(seat, setup); },
    decide(view, prompt, legal, ctx) {
      const g = ctx.game, seat = prompt.actor, k = prompt.kind;
      if (k === "main") { let t = turn.get(seat); if (!t || t.serial !== g.turnSerial) turn.set(seat, (t = { serial: g.turnSerial, n: 0 })); if (++t.n > turnSteps) return { actor: seat, type: "endTurn" }; }
      const offer = k === "respondTrade" ? ctx.engine._offers.find((x) => x.id === prompt.offer) : null;
      if (offer) DEALS.delete(dealKey(offer.from, seat, offer.give, offer.want));
      let belief = null; if (S.opts.learnedYes) { let B = beliefs.get(ctx.engine); if (!B) beliefs.set(ctx.engine, (B = [])); belief = B[seat] ||= newBelief(yesModel(S.opts.learnedYes), g.players.length); readAnswers(belief, ctx.engine); }
      const d = S.decide(ctx.engine, prompt, { info, memo, belief });
      if (!d) { (S.stats.byKind[k] ||= { n: 0, raced: 0, futures: 0, differs: 0, ownNext: 0, handedToHard: 0 }).handedToHard++; return other.decide(view, prompt, legal, ctx); }
      let a = d.action;
      if (a.answer === "counter" && !ctx.isLegal(a)) a = d.fallback; // the maker cannot pay the counter-offer
      if (offer && a.answer === "reject") onRefuse?.(offer.from);
      if (belief && d.per && a === d.action) belief.asks.push({ id: ctx.engine._offerSeq + 1, per: d.per.map((x) => ({ ...x })) });
      return a;
    },
  };
}
/** Games of the new engine: Hard's planner only shows a bot the deals Hard itself would accept in its place. With this on, the seats in `seats` get every offer
 *  Hard would make that they can pay, and answer themselves. bots: Hard may then ask its next partner after a no. Returns the function that undoes it. */
export function openOffers(g, seats, bots = null) {
  const S = new Set(seats), v0 = g._aiTradeVerdict, own = Object.prototype.hasOwnProperty.call(g, "_aiTradeVerdict"), no = new Set();
  const key = (from, to, give, want) => `${g.turnSerial}|${dealKey(from, to, clean(give), clean(want))}`, clean = (h) => Object.fromEntries(RES.filter((r) => h[r]).map((r) => [r, h[r]]));
  g._aiTradeVerdict = function (q, give, want, from) {
    if (g.__hypo || !g.__probing || !S.has(q.id) || !from || from.id === q.id) return v0.call(this, q, give, want, from);
    if (RES.some((r) => q.resources[r] < (want[r] || 0))) return { ok: false, why: "doesn't have the cards" };
    const k = key(from.id, q.id, give, want);
    if (no.has(k)) return { ok: false, why: "refused it already" };
    no.add(k); return { ok: true, why: "asked", before: 0, after: 0 };
  };
  const undo = () => { if (own) g._aiTradeVerdict = v0; else delete g._aiTradeVerdict; };
  undo.onRefuse = (from) => bots?.[from]?.begin?.(from);
  return undo;
}
