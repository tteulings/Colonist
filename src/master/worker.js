// v0.90 Master bot: the Web Worker. It owns a private, headless copy of the game (lane R: bootCore() of src/sim/node.js, the rules
// engine without a page, made synchronous by the lab's "sim" stubs) and runs the search there, so the page keeps animating.
// It never sees more than the bot may: the page sends the seat's view (w65 src/sim/core/player-view.js redact: opponents' hands as sizes plus
// the floors that seat knows, dev cards as counts, the deck as a multiset, the tracker `trk` always included), and opponents' hands, dev
// cards and the deck are re-dealt in every future from that tracker.
//   → { type: "decide", id, kind: "setup" | "main" | "robber", state, trk, turnSerial, seat, opts, lab }
//   ← { type: "decision", id, kind, choice, record }          (choice null: nothing to choose between)
//   → { type: "game", id, seed, strategies: [4], opts }        (lab tournament: one whole game)
//   ← { type: "progress", id, turn, setup, vp, think, d, state? }  (lab-131: while that game runs; `state` only with m.watch)
//   ← { type: "game", id, winner, turns, vp, ms, stats }
//   → { type: "detect", id, base, recs }                        (v1.02 review: the person's missed chances)
//   ← { type: "detect", id, findings, ms }
//   → { type: "evaluate", id, base, rec, opts }                 (v1.03 Game review: one decision, Monte Carlo)
//   ← { type: "evaluate", id, result }
//   → { type: "sprep" | "srun" | "send", sid, ... }               (eng-130 Grandmaster: a share of one parallel search, src/master/parallel.js)
//   → { type: "luck", id, base, ev, opts }                      (v1.31 luck in win chance: one chance event, src/review/luck-mc.js; v1.90 ev.kind "pos": one position of the step ledger, step-mc.js)
//                                                                (v2.0.40 ev.kind "w": W at a position, "wb": W after the review's best move, "wd": W after the played move in the decider's view, step-mc.js wValue / wBest)
//   ← { type: "luck", id, result }
//   → { type: "live", op: "start" | "pause" | "resume" | "stop", job, ... }   (v1.60 the live win-chance bar keeps refining: futures in batches)
//   ← { type: "live", job, n, p }                                 (running average of the seats' win chances after n futures)
//   → { type: "daily", id, day }                                 (v1.99.5 Daily puzzle: the reference bot plays the day headless)
//   ← { type: "daily", id, day, turns, vp, end, ms }               (turns: its own turns at 10 points, null when it did not win)
//   ← { type: "ready" } once loaded, { type: "error", id, message } on failure
const { bootCore } = await import("../sim/node.js"); // the headless game (no page, no saving)
const { makeMaster } = await import("../sim/index.js");
const { detectMissed } = await import("../review/detect.js");
const { loadPosition, loadRecord } = await import("../sim/index.js");
const { evaluateRecord } = await import("../sim/index.js");
const { luckEvent } = await import("../sim/index.js");
const { posValue } = await import("../review/step-mc.js");
const { snapshot, restore, rollout, withoutAgents, mulberry32 } = await import("../sim/index.js");
const { gbmProbs, finishSetup } = await import("../sim/index.js");
const { playDay } = await import("../sim/index.js");
const g = bootCore(); // prepared for the search; v1.02: this copy never records a review (bootCore sets _rvOff and the analysis state)
const H = g.constructor.labHelpers;

/** Load the page's position (src/review/engine.js; the review's detectors use the same loader). */
const load = (m) => loadPosition(g, m);

function decide(m) {
  const P = load(m);
  const agent = makeMaster(m.opts || {});
  let d = null;
  if (m.kind === "setup") d = agent.decideSetup(g, P, g._masterBaseInit);
  else if (m.kind === "robber") d = agent.decideRobber(g, P);
  else d = agent.decideMain(g, P);
  return { choice: d ? d.choice : null, record: d ? d.record : null };
}

// eng-130 Grandmaster: a share of one decision's futures (src/master/parallel.js coordinates; see agent.session in search.js)
const sessions = new Map();
let loadedSid = null;
function sprep(m) {
  const P = load(m);
  loadedSid = null;
  const agent = makeMaster(m.opts || {});
  const S = agent.session(g, P, m.kind, g._masterBaseInit);
  if (!S) return { K: 0 };
  sessions.set(m.sid, { m, agent, S });
  while (sessions.size > 6) sessions.delete(sessions.keys().next().value);
  loadedSid = m.sid;
  const named = S.P.named();
  return { K: S.K, depth: S.depth, kind: S.P.kind, named, choices: S.P.cands.map((_, k) => S.P.choiceOf(k)), sig: JSON.stringify(named.map((x) => x.label)) };
}
function srun(m) {
  const x = sessions.get(m.sid);
  if (!x) throw new Error("no such search session");
  if (loadedSid !== m.sid) { load(x.m); loadedSid = m.sid; } // another request used this copy in between: the same position again
  return x.agent.sessionRun(g, x.S, m.alive, m.js, m.budgetMs ?? Infinity, !!m.force);
}

function detect(m) {
  const t0 = performance.now();
  const findings = detectMissed(g, m.recs, (rec) => loadRecord(g, m.base, rec), m.opts || {});
  return { findings, ms: Math.round(performance.now() - t0) };
}

/** One whole lab-tournament game (same board and dice stream as the lab's own headless engine). */
function playGame(m) {
  const t0 = performance.now();
  const orig = Math.random;
  // v1.13: a Super Expert seat searches with its own (bigger) budget (m.budgets[i]); a Master with m.opts
  const agents = m.strategies.map((s, i) => (s.policy === "master" || s.policy === "super" || s.policy === "superplus" || s.policy === "grandmaster" ? makeMaster(m.budgets?.[i] || m.opts || {}) : null));
  // lab-131: the page hears how the game goes (turn, points, which seat is searching; with m.watch the position too, so
  // Watch can follow a Master / Super game): before every searched decision and after every turn, at most every 300 ms
  let last = 0, decisions = 0;
  const script = []; // lab-131: every searched decision's outcome in order [seat, 0 setup | 1 main | 2 robber, choice], so the page can play the same game again (recorded, for Replay and the review)
  const tell = (think, force = false) => {
    const now = performance.now();
    if (!force && now - last < 300) return;
    last = now;
    self.postMessage({ type: "progress", id: m.id, turn: g.turn, setup: !!g.setupPhase, vp: g.players.map((p) => p.victoryPoints), think, d: decisions, state: m.watch ? g.serializeState() : undefined });
  };
  agents.forEach((a, i) => {
    if (!a) return;
    ["decideSetup", "decideMain", "decideRobber"].forEach((f, fi) => { const o = a[f]; a[f] = (...x) => { decisions += 1; tell(i); quiet += 1; let d; try { d = o(...x); } finally { quiet -= 1; } script.push([i, fi, d ? d.choice : null]); return d; }; });
  });
  // lab-137: the game log of the real moves (not the searches' imagined futures), so a watched game has its ticker
  const noLog = g.addLog;
  let quiet = 0;
  if (m.watch) g.attachLog();
  if (m.watch) g.addLog = (text, meta = null) => { if (!quiet) { g.logEntries.push({ text, meta, time: Date.now() }); if (g.logEntries.length > 80) g.logEntries.splice(0, 30); } return 0; };
  try {
    g._labSimStart(m.strategies, { players: m.strategies.length, map: m.map || "random", mode: m.mode, board: m.board, dice: m.dice, seed: m.seed, agents });
    let r = { done: false };
    tell(null, true);
    while (!r.done) { r = g._labSimStep(1); if (!r.done) tell(null, !!m.everyTurn); } // v2.0.23 Watch bots play (m.everyTurn): every turn's position, not one per 300 ms
    return { winner: r.winner, turns: r.turns, vp: g.players.map((p) => p.victoryPoints), ms: Math.round(performance.now() - t0), script, ...(m.everyTurn ? { state: g.serializeState() } : {}),
      stats: agents.map((a) => (a ? { d: a.stats.decisions, dev: a.stats.deviations, ms: a.stats.ms } : null)) };
  } finally { Math.random = orig; g.players.forEach((p) => { p.agent = null; }); g.addLog = noLog; g.events.off("log"); }
}

// v1.60 live win chance that keeps deepening (src/live-bar.js): futures of the position as it stands (nobody's hand hidden, as the
// Quick model sees it), `depth` turn ends of normal bot play each, scored by the gbm leaf; posted as a running average after every batch.
// Its own RNG (mulberry32 on a clock seed), never the game's. A new "start" replaces the job at the next batch; "stop" drops it.
let LJ = null, LPREV = null;
/** w48 the bar's value after n futures of a position: the running average, steadied by the position before it (a control variate).
 *  Future k of both positions played on the same stream (one seed per game), so for the first futures the new average is corrected by
 *  how far the previous position's own first futures were off the value it ended on: E = mean(F) - beta (mean(Fp) - Ep), beta from the
 *  pairs (0..1; a roll, whose dice no longer line up, gets ~0 and keeps the plain average). Futures past the previous position's count
 *  enter plainly, so the value runs into the plain average. Measured (5 games, first 4 rounds and the set-up): after 10 futures the bar's
 *  change is 0.4 points per seat in the set-up (plain 3.8), 1.0 after a build (3.8), 2.0 after a turn end (3.6), unchanged on a roll. */
export function liveEstimate(F, prev) {
  const n = F.length, k = prev ? Math.min(n, prev.F.length) : 0, S = F[0].length, out = new Array(S);
  for (let q = 0; q < S; q++) {
    let plain = 0; for (let j = 0; j < n; j++) plain += F[j][q];
    if (k < 2) { out[q] = plain / n; continue; }
    let ma = 0, mb = 0; for (let j = 0; j < k; j++) { ma += F[j][q]; mb += prev.F[j][q]; } ma /= k; mb /= k;
    let c = 0, v = 0; for (let j = 0; j < k; j++) { c += (F[j][q] - ma) * (prev.F[j][q] - mb); v += (prev.F[j][q] - mb) ** 2; }
    const beta = v > 1e-12 ? Math.max(0, Math.min(1, c / v)) : 0;
    let rest = 0; for (let j = k; j < n; j++) rest += F[j][q];
    out[q] = (k * (ma - beta * (mb - prev.E[q])) + rest) / n;
  }
  let z = 0; for (let q = 0; q < S; q++) { out[q] = Math.min(1, Math.max(0, out[q])); z += out[q]; }
  return z > 0 ? out.map((x) => x / z) : out.map(() => 1 / S);
}
function liveStart(m) {
  // w48 the job before this one (same game seed, same seats, some futures played) steadies this one's first batches (liveEstimate)
  const old = LPREV; LPREV = null;
  LJ = null;
  loadPosition(g, { state: m.state, trk: m.trk, turnSerial: m.turnSerial || 0, seat: m.seat });
  g.players.forEach((p, i) => { if (m.humans?.[i]) p.strategy = { ...H.AI_PRESETS.expert }; });
  // w48: m.seed is the game's own seed (the page keeps one per game): future k of every position plays on the same random stream
  // (common random numbers), so two positions in a row differ by what changed on the board, not by fresh dice. Without it: the clock.
  const seed = Number.isFinite(m.seed) ? m.seed >>> 0 : (Date.now() ^ (m.job * 2654435761)) >>> 0;
  const prev = old && old.seed === seed && old.F.length && old.F[0].length === g.players.length && old.E ? { F: old.F, E: old.E } : null;
  LJ = { job: m.job, root: snapshot(g), n: 0, F: [], E: null, prev, cap: m.cap, batch: m.batch, depth: m.depth, seed, paused: false };
  LPREV = LJ;
  setTimeout(liveStep, 0);
}
/** One future of the live bar: w48 a position in the set-up is first finished by the seats' own set-up policies (W's finishSetup; a
 *  settlement still waiting for its road gets it), then `depth` turn ends of bot play, the gbm leaf at the end. */
function liveFuture(root, depth, r) {
  restore(g, root);
  if (g.setupPhase) finishSetup(g, r);
  if (!g.winner && !g.setupPhase) rollout(g, depth, r);
  return gbmProbs(g);
}
function liveStep() {
  const J = LJ;
  if (!J) return;
  if (J.paused) { setTimeout(liveStep, 120); return; }
  const t0 = performance.now();
  for (let k = 0; k < J.batch && J.n < J.cap; k++) {
    const r = mulberry32(J.seed + J.n * 7919);
    const w = withoutAgents(g, () => liveFuture(J.root, J.depth, r));
    J.F.push(w);
    J.n += 1;
  }
  restore(g, J.root);
  J.E = liveEstimate(J.F, J.prev);
  self.postMessage({ type: "live", job: J.job, n: J.n, p: J.E, ms: Math.round(performance.now() - t0) });
  if (J.n < J.cap) setTimeout(liveStep, 0); else if (LJ === J) LJ = null;
}

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === "live") {
      if (m.op === "start") liveStart(m);
      else if (m.op === "stop") LJ = null;
      else if (LJ && LJ.job === m.job) LJ.paused = m.op === "pause";
      return;
    }
    if (m.type === "decide") { loadedSid = null; self.postMessage({ type: "decision", id: m.id, kind: m.kind, ...decide(m) }); }
    else if (m.type === "sprep") self.postMessage({ type: "sprep", id: m.id, ...sprep(m) });
    else if (m.type === "srun") self.postMessage({ type: "srun", id: m.id, ...srun(m) });
    else if (m.type === "send") { sessions.delete(m.sid); if (loadedSid === m.sid) loadedSid = null; if (m.id != null) self.postMessage({ type: "send", id: m.id }); }
    else if (m.type === "game") { loadedSid = null; self.postMessage({ type: "game", id: m.id, ...playGame(m) }); }
    else if (m.type === "daily") { loadedSid = null; self.postMessage({ type: "daily", id: m.id, day: m.day, ...playDay(g, m.day) }); } // v1.99.5 the Daily puzzle's "Slimme bot"
    else if (m.type === "detect") { loadedSid = null; self.postMessage({ type: "detect", id: m.id, ...detect(m) }); }
    else if (m.type === "luck") { loadedSid = null; self.postMessage({ type: "luck", id: m.id, result: ["pos", "w", "wb", "wd"].includes(m.ev?.kind) ? posValue(g, m.base, m.ev, m.opts || {}) : luckEvent(g, m.base, m.ev, m.opts || {}) }); } // v1.90 kind "pos": one ledger position (src/review/step-mc.js); v2.0.40 "w" / "wb": W at a position / after the best move (step-mc.js wValue / wBest)
    else if (m.type === "evaluate") { loadedSid = null; self.postMessage({ type: "evaluate", id: m.id, result: evaluateRecord(g, m.rec, (rec) => loadRecord(g, m.base, rec), m.opts || {}) }); }
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, message: String(err && err.stack || err) });
  }
};
self.postMessage({ type: "ready" });
