// One beat of a scripted person, run in the page (tests/engine-seat.js, preview/shot-app.cjs).
function person() { // one beat of the scripted person; tells what it did
  const g = window.__colonistGame, R = ["wood", "brick", "sheep", "wheat", "ore"], M = (window.__M ||= { did: {}, bad: [], turns: 0 }), did = (k) => { M.did[k] = (M.did[k] || 0) + 1; return k; };
  R.forEach((r) => { const n = g.bank[r] + g.players.reduce((a, p) => a + p.resources[r], 0); if (n !== 19) M.bad.push(`${r} ${n} turn ${g.turn}`); if (g.players.some((p) => p.resources[r] < 0)) M.bad.push(`negative ${r}`); });
  if (g.winner) return "over";
  const rnd = Math.random, me = g.players.find((p) => p.isHuman), one = (r, n = 1) => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0, [r]: n });
  if (g._counter || g._engWait) return "wait";
  if (g.pendingIncomingTrade) {
    const p = g.pendingIncomingTrade, src = g._counterSource(p.id), eng = p.fromPlayer.strategy.policy === "engine";
    if (eng && g._counterAllowed(src) && rnd() < 0.5) { // another card back (never the offer itself: Send is off for that)
      const give = R.find((r) => me.resources[r] > 0 && !p.give[r] && !p.want[r]), want = R.find((r) => p.give[r]);
      if (give && want) { g._openCounter(p.id); R.forEach((r) => { g.tradeOffer[r] = r === give ? 1 : 0; g.tradeRequest[r] = r === want ? 1 : 0; }); g._refreshTradeGrids(); g._sendCounter(); if (g._counter && !g._engWait) M.bad.push(`counter-offer not sent, turn ${g.turn}`); return did("counter to engine"); }
    }
    const y = rnd() < 0.5; g.resolveIncomingTrade(y); return did(`${y ? "yes" : "no"} to ${eng ? "engine" : "Hard"}`);
  }
  if (g.pendingDiscard?.player?.isHuman) { const pd = g.pendingDiscard, h = { ...pd.player.resources }; R.forEach((r) => { pd.selected[r] = 0; }); for (let i = 0; i < pd.count; i++) { const r = R.slice().sort((a, b) => h[b] - h[a])[0]; h[r]--; pd.selected[r]++; } g._confirmDiscard(); return did("discard"); }
  const cur = g.currentPlayer; if (!cur?.isHuman) return "wait";
  if (g.robberVictimOptions?.length) { g.stealFromVictim(cur, g.robberVictimOptions[0]); g.robberContext = null; g.robberVictimOptions = []; g.render(); return did("steal"); }
  if (g.pendingAction === "robber") { g._commitRobber(cur, g.chooseRobberHex(cur)); return did("robber"); }
  if (g.setupPhase) {
    if (g.setupAction === "settlement") { g._commitSetup(cur, { type: "settlement", id: g.getBestInitialSettlementNode(cur) }); return did("set-up"); }
    if (g.setupAction === "road") { const e = g.geometry.edges.find((x) => x.owner == null && x.nodes.includes(g.lastSetupNodeId)); g._commitSetup(cur, { type: "road", id: e.id }); return did("set-up"); }
    return "wait";
  }
  if (g.phase === "pre_roll") { if (g.rollDiceBtn?.disabled) return "wait"; g.handleHumanRoll(); M.asked = 0; return did("roll"); }
  if (g.phase !== "main" || g._robberInProgress() || g.devPick) return "wait";
  if (M.askedAt === g.turnSerial && !M.done) { // the answers to its offer are there: take one now and then
    const T = g._tradeAnswers; M.done = true;
    if (T) { const y = T.responses.find((x) => x.accepts); did(`offer: ${y ? `yes by ${y.player.strategy.policy || "Hard"}` : T.counter ? `counter by ${T.counter.player.strategy.policy || "Hard"}` : "no takers"}`);
      if (y && rnd() < 0.7) { g._executePlayerTrade(y.player, T.offer, T.request); return did("took a yes"); } if (T.counter && rnd() < 0.7 && R.every((r) => me.resources[r] >= T.counter.want[r])) { g._executePlayerTrade(T.counter.player, T.counter.want, T.counter.give, T.counterId); return did("took a counter"); } }
    return "wait";
  }
  if (M.askedAt !== g.turnSerial) { const a = R.filter((r) => me.resources[r] > 0).sort((x, y) => me.resources[y] - me.resources[x])[0], w = R.filter((r) => r !== a).sort((x, y) => me.resources[x] - me.resources[y])[0];
    M.askedAt = g.turnSerial; M.done = true; if (a) { M.done = false; g.tradeOffer = one(a, me.resources[a] > 3 && rnd() < 0.5 ? 2 : 1); g.tradeRequest = one(w); g.handleHumanPlayerTrade(); return did("own offer"); } }
  if (g._aiPlannedStep(cur)) { g.render(); return did("build"); }
  g.handleHumanEndTurn(); return did("end");
}
module.exports = { person };
