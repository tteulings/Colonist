// v1.02 review: putting a headless engine (the Master Web Worker's, or the Node harness's) on a saved
// position. loadPosition is the Master's own loader (moved here from src/master/worker.js unchanged);
// loadRecord loads one recorded decision (src/review.js) under the review's table model (TABLE below).
import { referenceStrategy } from "../bots/registry.js"; // step 4: the review's reference player comes from the bot registry
/** v1.17 Rush as turn-based play. Rush has no turns (everyone acts at any time, the dice roll on a timer), so a Rush position is
 *  searched / reviewed as the same position under the Classic rules, with these assumptions: the seat in question acts next and
 *  the table then follows in seat order, one roll per turn; a 7 discards above the Rush limit (9); a dev card bought this roll
 *  interval is playable from the next turn on (Rush: from the next roll); one dev card per turn (Rush: per roll). Not modelled:
 *  the clock, several moves in one interval by different seats at once, spots lost to a faster bot. */
export function rushToTurns(d, seat) {
  if (!d || d.settings?.mode !== "rush") return d;
  const lim = Math.max(9, Number(d.settings.discardLimit) || 7);
  d.settings = { ...d.settings, mode: "classic", discardLimit: lim };
  d.rush = null;
  if (!d.setupPhase) {
    d.phase = "main";
    if (seat != null && seat >= 0) { d.currentPlayerIndex = seat; d.currentTurnPlayedDevCard = !!d.players?.[seat]?.rushDevPlayed; }
    d.pendingAction = null; d.robberContext = null; d.pendingRobberFlow = null; d.robberVictimOptions = [];
  }
  return d;
}

/** Load the page's position. Lab boards past set-up can still ask for a set-up spot ("as if" one more). */
export function loadPosition(g, m) {
  const H = g.constructor.labHelpers;
  g.onboardingHold = true; // loadFromStorage must not continue the game by itself
  const data = typeof m.state === "string" ? JSON.parse(m.state) : JSON.parse(JSON.stringify(m.state));
  g._rushPos = data.settings?.mode === "rush"; // the position came from a Rush game (read by the review to word "End turn" as "Wait")
  g.loadFromStorage(rushToTurns(data, m.seat));
  g.onboardingHold = false;
  g.players.forEach((p) => { p.isHuman = false; p.agent = null; if (!p.strategy) p.strategy = { ...H.AI_PRESETS.intermediate }; });
  g.turnSerial = m.turnSerial || 0;
  g._aiTrkLoad(m.trk); // the estimates and (v2.0.40, when recorded) the floors; an old record: estimates only
  g.robberVictimOptions = [];
  g.pendingRobberFlow = null;
  const P = g.players[m.seat];
  if (m.lab) { // AI Lab: decide for this seat as if it were its turn
    g.winner = null;
    g.currentPlayerIndex = m.seat;
    g.pendingAction = null;
    if (m.kind === "setup") {
      const need = (p) => Math.max(0, 2 - p.settlements.size - p.cities.size);
      const ids = g.players.map((p, i) => g.players[(m.seat + i) % g.players.length].id);
      const left = new Map(ids.map((id) => [id, need(g.players[id])]));
      const q = [];
      [...ids, ...ids.slice().reverse()].forEach((id) => { if (left.get(id) > 0) { q.push(id); left.set(id, left.get(id) - 1); } });
      if (q[0] !== m.seat) q.unshift(m.seat);
      g.setupPhase = true; g.setupQueue = q; g.setupStep = 0; g.setupAction = null;
    } else { g.setupPhase = false; g.phase = "main"; }
  }
  return P;
}


/** v2.0.41 THE REVIEW'S TABLE MODEL: one fixed strategy per seat for every evaluation of a game's review (set-up picks, main-phase moves, the
 *  step ledger and W, the luck): a person's seat plays the reference player (the Expert), a bot its own recorded strategy, the deciding seat
 *  included. Before it the deciding seat played like the Expert and every other person's seat like Intermediate, so each decision was measured
 *  with other seat strategies than its neighbours (the set-up line jumped at every hand-over: +12.9 points for the seat taking over).
 *  `search`: how the deciding seat LISTS the moves it is judged against: "reference" (the Expert's candidate list, then every candidate is
 *  played on by the seat's own strategy) or "own" (its own strategy's list). The values (win chances) always use the table model. */
export const TABLE = { search: "reference" };
/** The strategy the deciding seat lists its candidates with (null: its own). */
export const searchStrategy = () => (TABLE.search === "own" ? null : referenceStrategy());
/** The table model on a loaded position: a person's seat (humans[i]) or a seat without a strategy plays the reference player. */
export function tablePolicy(g, humans) {
  g.players.forEach((p, i) => { if ((humans && humans[i]) || !p.strategy) p.strategy = referenceStrategy(); });
}

export function loadRecord(g, base, rec) {
  const st = JSON.parse(rec.st), humans = (st.players || []).map((p) => !!p?.isHuman);
  const P = loadPosition(g, { state: { ...st, ...base }, trk: rec.trk, turnSerial: rec.ts, seat: rec.pid });
  tablePolicy(g, humans);
  return P;
}
