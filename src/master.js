// v0.90 "Master" bot, page side. A Master seat plays like the Expert, except that its set-up spot, its
// main-phase steps (build / trade-then-build / dev card / end turn) and its robber tile are searched by
// the Web Worker in src/master/worker.js (about 500 ms or 100 rollouts per decision, whichever comes
// first). The page keeps animating meanwhile; the bot simply takes its usual time. Without a worker (old
// browser, worker failed to load, or a game the search doesn't cover: Seafarers, 5–6 players, Rush) a
// Master seat plays exactly like the Expert.
//
// Analysis mode: a Master decision is noted with the Expert's own steps plus the Race and the Verdict
// (src/ai-tree.js masterSteps), and the panel shows a one-line verdict.
import { masterSteps, masterLineHtml, parallelDecide, RESOURCES as RES5, DEV_CARD_TYPES as DEV5, applySearchMove, redact } from "./sim/index.js";

// the budgets live in the package (src/sim/bots/budgets.js); re-exported here for the page's importers
import { WALL_CAP_MS, MASTER_BUDGET, SUPER_BUDGET, SUPER_PLUS_BUDGET, GRANDMASTER_BUDGET, SEA_LEAF, budgetFor, RUSH_BUDGET, isSearchPolicy, isSuperPolicy } from "./sim/index.js";
export { WALL_CAP_MS, MASTER_BUDGET, SUPER_BUDGET, SUPER_PLUS_BUDGET, GRANDMASTER_BUDGET, SEA_LEAF, budgetFor, RUSH_BUDGET, isSearchPolicy, isSuperPolicy };
/** Workers for one Grandmaster decision: the cores past the page's own, at most 3 (a Galaxy S24 has 8). */
export const GM_WORKERS = () => Math.max(1, Math.min(3, ((typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2) - 1));
const ASK_TIMEOUT_MS = 6000;   // a decision that takes longer falls back to the Expert (the cap + 3 s: Super Expert 3 s + 3 s)
const READY_TIMEOUT_MS = 8000, READY_CALM_MS = 30000; // the bots' worker: the player waits for it; the review's: nobody does (a slow phone gets the time)
// Pacing: the Expert makes all its builds of a turn at once; a Master shows each searched step, a short
// beat apart (the search itself takes ~0.2–0.5 s), so its turn takes only a little longer
const STEP_GAP_MS = 120; // the worker loads the whole game code once (~0.4 s on a laptop)
const RUSH_TICK = [1000, 2000], RUSH_HURRY_MS = 300; // as RUSH_TICK_MS / RUSH_HURRY_TICK_MS in game.js
const shared = { fast: true, worker: null, ready: null, broken: false, seq: 0, waiting: new Map() };

const RETRY_MS = 1000, DOWN_MS = 30000; // a worker that does not load: once more after a second; then not again for half a minute (each request would wait for it)
const NONE = Promise.resolve(null);
/** This pool has no worker now, and it is too soon to try again. */
const isDown = (pool) => pool.broken && Date.now() - pool.at < DOWN_MS;
const reset = (pool) => { pool.tok = null; pool.up = false; try { pool.worker?.terminate(); } catch (_) { /* gone already */ } Object.assign(pool, { worker: null, ready: null, broken: false }); };
/** A worker of src/master/worker.js with its request queue (`pool`: the bots' own, or the review's). One request that fails (a module that could not be fetched: a
 *  phone that changes network) must not end every search until the app is loaded again. fast (the bots' pools): only the first load is waited for, as always; while it
 *  is tried again the answer is null at once, so the player never waits for that: the Expert makes this one choice. */
function poolWorker(pool) {
  if (isDown(pool) || typeof Worker === "undefined") return null;
  const later = pool.broken && pool.fast;
  if (pool.broken) reset(pool);
  if (pool.ready) return pool.ready;
  let up = false, again = true, t = 0; const tok = (pool.tok = {});
  const flush = () => { const l = [...pool.waiting.values()]; pool.waiting.clear(); l.forEach((w) => w({ type: "error" })); };
  const start = (resolve) => {
    let w; const mine = () => pool.tok === tok && pool.worker === w, down = () => { pool.broken = true; pool.up = false; pool.at = Date.now(); clearTimeout(t); resolve(null); flush(); };
    try { w = pool.worker = new Worker(new URL("./master/worker.js?v=2239", import.meta.url), { type: "module" }); } catch (_) { pool.worker = null; down(); return; }
    w.addEventListener("message", (e) => {
      if (!mine()) return;
      const m = e.data;
      if (m.type === "ready") { clearTimeout(t); up = pool.up = true; pool.broken = false; pool.ready = Promise.resolve(w); resolve(w); return; } // (later than the time it had: used from now on)
      const f = pool.waiting.get(m.id);
      if (!f) return;
      if (m.type === "progress") { f.progress?.(m); return; } // lab-131: a lab game's live progress (the request stays open)
      pool.waiting.delete(m.id);
      f(m);
    });
    w.addEventListener("error", (e) => {
      if (!mine()) return;
      console.warn("Master worker failed", e.message || e);
      try { w.terminate(); } catch (_) { /* gone already */ }
      if (up || !again || pool.broken) { down(); return; }
      again = false; if (pool.fast) { pool.ready = NONE; resolve(null); }
      setTimeout(() => { if (mine() && !pool.broken) start(resolve); }, RETRY_MS);
    });
  };
  pool.ready = new Promise((resolve) => {
    t = setTimeout(() => { if (pool.tok !== tok) return; pool.broken = true; pool.at = Date.now(); resolve(null); }, pool.fast ? READY_TIMEOUT_MS : READY_CALM_MS);
    start(resolve);
  });
  if (later) pool.ready = pool.broken ? pool.ready : NONE;
  return pool.ready;
}
function poolRequest(pool, msg, timeoutMs, onProgress = null) {
  const ready = poolWorker(pool);
  if (!ready) return Promise.resolve(null);
  return ready.then((w) => new Promise((resolve) => {
    if (!w) { resolve(null); return; }
    const id = ++pool.seq;
    const t = timeoutMs ? setTimeout(() => { pool.waiting.delete(id); resolve(null); }, timeoutMs) : 0;
    const done = (m) => { clearTimeout(t); resolve(m.type === "error" ? (console.warn("Master search failed", m.message), null) : m); };
    done.progress = onProgress;
    pool.waiting.set(id, done);
    w.postMessage({ ...msg, id });
  }));
}
/** The worker, created once per page (null when workers are unavailable). */
export function masterWorker() { return poolWorker(shared); }
/** Send one request; resolves with the reply, or null (no worker, error, timeout). */
export function masterRequest(msg, timeoutMs = ASK_TIMEOUT_MS) { return poolRequest(shared, msg, timeoutMs); }
// eng-130 Grandmaster: helper workers next to the shared one (created on first use; each loads the game code once)
const helpers = [];
const gmPool = (w) => (w === 0 ? shared : (helpers[w - 1] = helpers[w - 1] || { fast: true, worker: null, ready: null, broken: false, seq: 0, waiting: new Map() }));
/** Warm the helper workers (a Grandmaster at the table). */
export function grandmasterWarm() { for (let w = 0; w < GM_WORKERS(); w++) poolWorker(gmPool(w)); }
/** One Grandmaster decision over GM_WORKERS() workers; resolves like masterRequest ({ choice, record } or null). Falls back to the
 *  shared worker alone when a helper cannot start. */
export async function grandmasterRequest(msg, timeoutMs = ASK_TIMEOUT_MS) {
  let W = GM_WORKERS();
  const ok = await Promise.all(Array.from({ length: W }, (_, w) => poolWorker(gmPool(w))));
  while (W > 1 && !ok[W - 1]) W--;
  if (!ok[0]) return null;
  const r = await parallelDecide((w, m) => poolRequest(gmPool(w), m, timeoutMs), W, msg);
  return r ? { type: "decision", kind: msg.kind, choice: r.choice, record: r.record } : null;
}
// v1.04 the Game review has a worker of its own: a check during the game never makes a Master bot wait
// (one shared worker queued the bots' searches behind ~5 s review steps: 4.4 s mean think time, timeouts).
const review = { worker: null, ready: null, broken: false, seq: 0, waiting: new Map() };
// v1.40 the analysis (Game review, luck in win chance, the others' and the AI Lab's reviews) spreads its decisions / events over
// several review workers, like the Grandmaster's search: lane 0 is the review worker above, lanes 1.. are extra ones. Every decision
// and every event is computed on its own (its own seeds), so which lane runs it changes nothing in the result.
const reviewLanes = [review];
const reviewPool = (w) => (reviewLanes[w] = reviewLanes[w] || { worker: null, ready: null, broken: false, seq: 0, waiting: new Map() });
// v1.53 one analysis request twice in a page session (Review again with the same model; the quick round of another model) is answered from
// memory: the position, the move or event and the options decide the result (own seeds, any lane gives the same; measured identical), so a
// second run would only repeat it. The first run of a game never hits it (no two positions of a game are the same). Not saved, bounded.
const memo = new Map(), MEMO_MAX = 1500;
const hash53 = (str) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < str.length; i += 1) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return `${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}${str.length}`; };
const copy = (x) => { try { return structuredClone(x); } catch (_) { return JSON.parse(JSON.stringify(x)); } };
export function reviewRequest(msg, timeoutMs, lane = 0) {
  const key = msg && (msg.type === "evaluate" || msg.type === "luck") ? hash53(JSON.stringify([msg.type, msg.base, msg.rec || msg.ev, msg.opts || null])) : null;
  if (key != null && memo.has(key)) return Promise.resolve({ type: msg.type, result: copy(memo.get(key)) });
  const p = poolRequest(reviewPool(lane), msg, timeoutMs);
  if (key == null) return p;
  return p.then((m) => { if (m?.result) { memo.set(key, copy(m.result)); if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value); } return m; });
}
/** Forget the remembered analysis results (tests). */
export function reviewMemoClear() { memo.clear(); }
export const reviewAvailable = () => !isDown(review) && typeof Worker !== "undefined";
/** This lane has no worker: an empty answer from it says nothing about the decision that was asked. */
export const reviewLaneDown = (lane = 0) => !!reviewPool(lane).broken;
/** Continue was pressed: try the lanes that did not load again, at once. */
export function reviewRevive() { reviewLanes.forEach((p) => { if (p?.broken) reset(p); }); }
/** How many review lanes may run now (the cores past the page's own, at most 3; GM_WORKERS), each one started and ready. 1: as before. */
export async function reviewLaneCount(max = GM_WORKERS()) {
  if (max <= 1 || typeof Worker === "undefined") return 1;
  const ok = await Promise.all(Array.from({ length: max }, (_, w) => poolWorker(reviewPool(w))));
  let n = 0; while (n < max && ok[n]) n += 1;
  return Math.max(1, n);
}
export const masterAvailable = () => typeof Worker !== "undefined";
// lab-131 the AI Lab's tournament games with a Master / Super seat have a worker of their own, so Stop can end a game at once
// (the worker is terminated; a whole game is one long synchronous call there) without touching the Analysis searches.
const labPool = { worker: null, ready: null, broken: false, seq: 0, waiting: new Map() };
/** One whole lab game in the lab worker; onProgress(m) hears { turn, setup, vp, think, d, state? } while it runs. Resolves null when stopped. */
export function labGameRequest(msg, onProgress) { return poolRequest(labPool, msg, 0, onProgress); }
/** Stop the lab worker's game now: its request resolves with null; the next request starts a fresh worker. */
export function labGameCancel() {
  if (!labPool.worker) return;
  try { labPool.worker.terminate(); } catch (_) { /* gone already */ }
  const w = [...labPool.waiting.values()];
  Object.assign(labPool, { worker: null, ready: null, broken: false, tok: null });
  labPool.waiting.clear();
  w.forEach((f) => f({ type: "stopped" }));
}

export const MasterMixin = {
  /** This seat's decisions are searched (live game, worker available, a game the search covers). */
  _masterLive(p) {
    return !!p && !p.isHuman && isSearchPolicy(p.strategy?.policy) && !this.labMode && masterAvailable()
      && this._searchGame();
  },
  /** A game the search covers: the island board, 2–6 players, Classic or Rush (Rush is searched as turn-based play, see rushToTurns
   *  in src/review/engine.js). v1.19 Seafarers (Heading for New Shores) is searched too, phase 1: set-up spot, builds, ships and the free
   *  ship move, robber / pirate; the set-up ship and gold picks stay with the Expert. */
  _searchGame() { return true; },
  /** Load the worker early when the table has a Master (the first decision then doesn't wait for it). */
  _masterWarm() { if (this.players?.some((p) => this._masterLive(p))) masterWorker(); if (this.players?.some((p) => this._masterLive(p) && p.strategy?.policy === "grandmaster")) grandmasterWarm(); },

  /** w65 The worker's request: the seat's VIEW of the position (src/sim/core/player-view.js redact: opponents' hands as sizes plus the floors
   *  this seat knows, their dev cards as counts, the deck an unordered multiset, the tracker always included), never the game's own state. */
  _masterMsg(kind, player) {
    const { state, trk } = redact(this, player.id);
    const opts = budgetFor(player.strategy?.policy, this.isRush() && !this.setupPhase, !!this.sea);
    return { type: "decide", kind, state, trk, turnSerial: this.turnSerial, seat: player.id, opts };
  },
  /** Ask the worker; resolves { choice, record } or null (then the Expert decides). */
  _masterReq(kind, player) {
    const msg = this._masterMsg(kind, player), opts = msg.opts;
    const key = JSON.stringify([kind, player.id, msg.state, msg.trk, this.turnSerial]);
    const cap = opts.capMs ?? opts.timeMs; // v1.42 the expected think time (the "thinking" ring); the budget itself is work, not time
    const wait = Math.max(ASK_TIMEOUT_MS, (opts.wallCapMs || cap) + 3000); // the emergency brake plus the worker's own overhead
    if (player.strategy?.policy === "grandmaster") return { key, cap, send: () => grandmasterRequest(msg, wait) };
    return { key, cap, send: () => masterRequest(msg, wait) };
  },
  /** Right after a Master's roll: start its first main-phase search during the usual pause before a bot
   *  acts (the answer is used only if nothing changed in between). */
  _masterPrefetch(player) {
    this._masterPre = null;
    if (!this._masterLive(player) || this.phase !== "main" || this.currentPlayer !== player || this.winner) return;
    const r = this._masterReq("main", player);
    this._masterPre = { key: r.key, promise: r.send(), t0: performance.now() };
  },
  /** The worker gave no answer: the Expert makes this choice. Kept with the game: [turn, seat, kind, "load" (no worker) or "none" (no answer)]. */
  _masterFell(player, kind) { if (this.stats) (this.stats.fell ||= []).push([this.turn, player.id, kind, shared.up ? "none" : "load"]); },
  /** one more choice this seat gave to its search (for "3 of 41 choices", src/substitute.js) */
  _masterCount(player) { if (this.stats) { const a = (this.stats.asked ||= []); a[player.id] = (a[player.id] || 0) + 1; } },
  _masterAsk(kind, player) {
    const gen = this.gameGen;
    const r = this._masterReq(kind, player);
    const pre = this._masterPre?.key === r.key ? this._masterPre.promise : null;
    this._masterBusy = { pid: player.id, kind, t0: pre ? this._masterPre.t0 : performance.now(), cap: r.cap, super: isSuperPolicy(player.strategy?.policy) };
    try { this.renderLog(); this.renderStatusAndControls(); } catch (_) { /* headless */ } // the dock says "… is thinking…"
    this._thinkTick(true);
    this._masterPre = null;
    return (pre || r.send())
      .then((m) => {
        if (gen !== this.gameGen) return { stale: true };
        this._masterBusy = null;
        this._thinkTick(false);
        try { this.renderLog(); this.renderStatusAndControls(); } catch (_) { /* headless */ }
        this._masterCount(player);
        if (!m || !m.record) { if (!m) this._masterFell(player, kind); return null; }
        return { choice: m.choice, record: m.record };
      });
  },

  /** v1.10 the seconds counter ("thinking… 2s") on the dock, the ticker and the bot's chip, and a fill over the cap time on the
   *  chip. Pure DOM (no render): on = start the 250 ms clock; it stops itself when nobody is thinking any more. */
  _thinkTick(on) {
    if (typeof document === "undefined") return;
    const paint = () => {
      const b = this._masterBusy;
      const live = !!b && b.kind !== "trade" && b.t0 != null;
      const sec = live ? Math.floor((performance.now() - b.t0) / 1000) : 0;
      const txt = live && sec >= 1 ? `${sec}s` : "";
      document.querySelectorAll("[data-think]").forEach((el) => { if (el.textContent !== txt) el.textContent = txt; });
      document.querySelectorAll(".pchip.thinking, .pstrip .pchip .th-s").forEach((el) => {
        if (el.classList.contains("th-s")) { if (!live || b.pid !== Number(el.closest(".pchip")?.dataset.seat)) el.remove(); }
        else if (!live || b.pid !== Number(el.dataset.seat)) { el.classList.remove("thinking"); el.style.removeProperty("--think"); }
      });
      if (live) {
        const chip = document.querySelector(`.pstrip .pchip[data-seat="${b.pid}"]`);
        if (chip) {
          chip.classList.add("thinking");
          if (b.cap) chip.style.setProperty("--think", Math.min(1, (performance.now() - b.t0) / b.cap).toFixed(3));
          let t = chip.querySelector(".th-s");
          if (!t) { t = document.createElement("span"); t.className = "th-s"; t.setAttribute("aria-hidden", "true"); chip.querySelector(".pn")?.appendChild(t); }
          if (t.textContent !== txt) t.textContent = txt;
        }
      }
      return live;
    };
    if (!on) { paint(); clearInterval(this._thinkTimer); this._thinkTimer = 0; return; }
    paint();
    if (!this._thinkTimer) this._thinkTimer = setInterval(() => { if (!paint()) { clearInterval(this._thinkTimer); this._thinkTimer = 0; } }, 250);
  },

  /** Analysis: the Expert's note for this decision, upgraded to the Master's: its title, the Race and
   *  Verdict steps, and the one-line verdict for the panel. */
  _masterNote(player, rec, title) {
    const a = this.analysis;
    if (!a || !rec || !a.last || a.last.pid !== player.id) return;
    const d = a.last;
    d.master = rec;
    d.masterLine = masterLineHtml(rec);
    if (title) d.title = title;
    const base = d.steps?.length ? d.steps : this._aiGenericSteps(d);
    d.steps = masterSteps(base, rec, player.name);
    a.last = d;
    this._renderAnalysis();
    this.requestBoardDraw?.();
  },

  // ── Rush (v1.17): the bot's tick asks the worker, one search at a time, and applies the answer if the roll interval is still the same ──
  /** A tick of a Master / Super Expert seat in Rush. True: this call took the tick over (it schedules the next one itself). */
  _rushMasterTick(player) {
    const hasCards = RES5.reduce((a, k) => a + player.resources[k], 0);
    const hasDev = DEV5.some((t) => player.devCards[t] > 0);
    if (hasCards < 2 && !hasDev) return false; // nothing to choose between: the Expert's tick (it votes Ready)
    const next = (ms) => { if (!this.winner) this._scheduleBotTick(player, ms); };
    if (this._rushMasterBusy) { next(120 + Math.random() * 120); return true; } // the worker takes one search at a time
    this._rushMasterBusy = player.id;
    const r = this.rush, roll = r.rollNo, gen = this.gameGen;
    const stale = () => gen !== this.gameGen || this.rush !== r || r.rollNo !== roll || r.paused || this.winner;
    const finish = (acted) => {
      if (acted) { r.ready = r.ready.filter((id) => id !== player.id); this._rushAfterAction(player); }
      else if (!r.ready.includes(player.id)) { r.ready.push(player.id); this._renderRushHud(); this._lastScoreKey = null; this.renderScoreboard(); }
      next(this._rushHumanReady() ? RUSH_HURRY_MS : RUSH_TICK[0] + Math.random() * (RUSH_TICK[1] - RUSH_TICK[0]));
    };
    this._masterReq("main", player).send().then((m) => {
      if (gen !== this.gameGen) return;
      if (stale()) { this._rushMasterBusy = null; next(250); return; } // the roll came in between: ask again for the new position
      this._masterCount(player); if (!m) this._masterFell(player, "main");
      const choice = m && m.record ? m.choice : null;
      const go = (hexPick) => {
        this._rushMasterBusy = null;
        if (stale()) { next(250); return; }
        let acted;
        if (!choice) acted = this._rushBotAct(player);
        else if (choice.kind === "end") acted = this._rushBotAct(player, true); // "do nothing now": only the Expert's player trade, then Ready
        else {
          if (hexPick != null) this._masterRobberPick = hexPick;
          let res;
          try { res = this._masterApply(player, choice); } finally { this._masterRobberPick = null; }
          acted = res === "noop" ? this._rushBotAct(player, true) : !!res;
        }
        finish(acted);
      };
      if (choice && choice.kind === "dev" && choice.t === "knight") { // the Knight's tile is searched too
        this._masterReq("robber", player).send().then((rr) => { if (gen !== this.gameGen) return; this._masterCount(player); if (!rr) this._masterFell(player, "robber"); go(rr && rr.choice != null && this._robberHexAllowed(rr.choice, player) && rr.choice !== this.robberHexId ? rr.choice : null); });
      } else go(null);
    });
    return true;
  },
  /** The 7 in Rush: the robber tile of a Master seat (null: the Expert's own pick). */
  _rushMasterHex(player) {
    return this._masterReq("robber", player).send().then((m) => {
      this._masterCount(player); if (!m) this._masterFell(player, "robber");
      const c = m && m.record ? m.choice : null;
      return c != null && this._robberHexAllowed(c, player) && c !== this.robberHexId ? c : null;
    });
  },

  // ── set-up ──
  _masterSetup(player) {
    this._masterAsk("setup", player).then(this._guard((res) => {
      if (res?.stale) return;
      const ok = res && res.choice != null && this.canBuildSettlement(player, res.choice, true);
      const nodeId = ok ? res.choice : this.getBestInitialSettlementNode(player);
      this._aiSetupPlace(player, nodeId);
      if (ok && this._aiRec()) this._masterNote(player, res.record, `Settlement on ${this._spotLabel(nodeId)}`);
    }));
    return true;
  },

  // ── robber (after a 7, or before a Knight it chose) ──
  _masterRobberHex(player) {
    this.robberBusy = true;
    return this._masterAsk("robber", player).then(this._guard((res) => {
      this.robberBusy = false;
      if (res?.stale) return null;
      const legal = res && res.choice != null && this._robberHexAllowed(res.choice, player) && res.choice !== this.robberHexId;
      return legal ? res : null;
    }));
  },
  _masterRobber(player) {
    return this._masterRobberHex(player).then(this._guard((res) => {
      const hex = res ? res.choice : this.chooseRobberHex(player);
      if (this._aiRec()) { this._aiNoteRobber(player, hex); if (res) this._masterNote(player, res.record, `Robber on ${this._hexName(hex)}`); }
      this.moveRobberAndSteal(player, hex);
      this.render();
    }));
  },

  // ── main phase: the Expert's player trade, then one searched step at a time ──
  _masterMainPhase(player, skipPlayerTrade = false) {
    let steps = 0, traded = skipPlayerTrade;
    const alive = () => !this.winner && this.currentPlayer === player && this.phase === "main";
    const finish = () => {
      this._masterBusy = null;
      if (this._aiRec() && !this.winner) this._aiNoteEnd(player);
      this.recomputeScores();
      this.checkForWinner(player);
      this._aiMainPhaseDone(player);
    };
    const later = (fn, ms) => this._later(() => (this._aiHeld() && !this.winner ? this._aiPark(fn) : fn()), ms);
    const run = () => {
      if (!alive()) { this._masterBusy = null; this.render(); return; }
      if (this._aiHeld()) { this._aiPark(run); return; }
      if (!traded) {
        traded = true;
        this._masterBusy = { pid: player.id, kind: "trade" }; // keep the bot loop off this turn
        const tr = this.aiTryPlayerTrade(player);
        if (tr && tr.type === "human") {
          this._pendingAiTradePlayer = player;
          this.showIncomingTrade(tr.fromPlayer, tr.give, tr.want, tr.toPlayer).then(this._guard(() => {
            if (this.winner || this.currentPlayer !== player) return;
            this._masterMainPhase(player, true);
          }));
          return;
        }
        if (tr) { this.render(); later(run, 0); return; }
      }
      if (steps >= 12) { finish(); return; }
      // the Expert's view of this step, for analysis mode (taken before anything changes)
      let snap = null;
      if (this._aiRec()) { const plan = this._aiPlan(player); snap = this._aiPlanSnap(player, plan); snap.steps = this._aiStepsNow("build", player); snap.goal0 = plan.goals[0] || null; }
      this._masterAsk("main", player).then(this._guard((res) => {
        if (res?.stale) return;
        if (!alive()) { this._masterBusy = null; this.render(); return; }
        steps += 1;
        if (!res) { // nothing to choose between (or no worker): the Expert's own step
          this._masterBusy = { pid: player.id, kind: "main" };
          if (!this._aiPlannedStep(player)) { finish(); return; }
          this.render(); later(run, STEP_GAP_MS); return;
        }
        const c = res.choice, rec = res.record, label = rec.cands[rec.pick]?.label;
        const note = () => { if (snap) { this._aiNote(this._aiPlanDecision(player, snap, snap.goal0, c.kind === "end" ? "end" : "build")); this._masterNote(player, rec, label); } };
        if (c.kind === "end") { note(); this._masterBusy = null; this.recomputeScores(); this.checkForWinner(player); this._aiMainPhaseDone(player); return; }
        const apply = (hexPick) => {
          this._masterBusy = { pid: player.id, kind: "main" };
          const a = this.analysis, cap = a?.capture;
          if (a && a.on) a.capture = true; // the inner steps' own notes are folded into this one
          let r;
          try {
            if (hexPick != null) this._masterRobberPick = hexPick;
            r = this._masterApply(player, c);
          } finally { this._masterRobberPick = null; if (a) { a.capture = cap; a.captured = null; } }
          note();
          if (r === false || r === "noop") { finish(); return; }
          this.render();
          later(run, STEP_GAP_MS);
        };
        if (c.kind === "dev" && c.t === "knight") { // the Knight's robber tile is searched too
          this._masterRobberHex(player).then(this._guard((rr) => { if (alive()) apply(rr ? rr.choice : null); }));
          return;
        }
        apply(null);
      }));
    };
    run();
    return "async";
  },
  /** Play a searched main-phase choice with the game's own functions. */
  _masterApply(player, c) {
    if (c.kind === "policy") return this._aiPlannedStep(player) ? true : "noop";
    if (c.kind === "dev") return this.canPlayDevelopmentCard(player, c.t) && this.playDevelopmentCard(player, c.t) !== false;
    if (c.kind === "move") return applySearchMove(this, player, c.a); // sv-search: a model-first move (action data)
    const plan = this._aiPlan(player);
    const goal = plan.goals.find((x) => x.type === c.g.type && (x.nodeId ?? null) === c.g.nodeId && (x.edge ?? null) === c.g.edge && (x.via ?? null) === c.g.via);
    if (!goal) return this._aiPlannedStep(player) ? true : "noop"; // the position moved on: the Expert's step
    if (c.kind === "tradebuild") for (const [give, get] of c.tr) if (!this.performBankTrade(player, give, get)) return false;
    return this._aiTryGoal(player, goal) ? true : false;
  },
};
