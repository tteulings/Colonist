// 5–6 players: the bigger island, the extension's card counts and the Special Building Phase.
//
// Rules: CATAN 5–6 Player Extension (Catan Studio, 5th ed. rulebook): 11 more terrain hexes (1 desert,
// 2 each of fields/forest/pasture/mountains/hills) on top of the base 19 = 30 hexes in rows
// 3-4-5-6-5-4-3; 28 number tokens that replace the base set (2 and 12 twice, 3–6 and 8–11 three times);
// 2 more harbours (one 3:1, one 2:1 wool) = 11; 25 more resource cards (5 each) = 24 per resource;
// 9 more development cards (6 Knights, 1 Monopoly, 1 Year of Plenty, 1 Road Building) = 34.
// Special Building Phase: after each turn every other player, in turn order, may build or buy
// development cards with the cards in hand; no trading (players or bank/ports), no development cards played.
//
// The engine parts are a mixin on ColonistFullGame (installed by game.js), kept apart from the 4-player
// code so the classic game is untouched.

export const BIG_RUSH_INTERVAL = 15; // Rush with 5–6: a roll every 15 s by default (v0.93: 20 → 15, the slowest option)
export const SBP_WINDOW_MS = 8000;   // the human's build window closes by itself after this (paused while busy)
// the board half (30-hex island, tiles, harbours, the 34-card deck) lives in the package since S2b: src/sim/rules/six-board.js
export { BIG_MIN_PLAYERS, BIG_HEX_COUNT, isBigTable, bigAxialHexes, BIG_CENTER_SHIFT, assignBigTiles, assignBigPorts, createBigDevDeck } from "./sim/index.js";
import { isBigTable, DEV_CARD_TYPES, COSTS as COST, BIG_BANK_SIZE } from "./sim/index.js";
export { BIG_BANK_SIZE };
const has = (hand, cost) => Object.entries(cost).every(([r, n]) => hand[r] >= n);

// ══ Special Building Phase (engine + bots) ════════════════════════════════════════════════════
// State while it runs (phase "sbp"): this.sbp = { after: id whose turn just ended, order: [ids of the
// others, clockwise from the next player], pos: index of the builder now, log: [{ id, what }] }.
// currentPlayerIndex is the builder (so the normal build code applies to the human's window);
// the player strip keeps the turn ring on `after`. Nobody can win during it (only on their own turn).

const AI_SBP_MAX_ACTIONS = 6;

export const SbpMixin = {
  /** 5–6 players, Classic: the Special Building Phase runs between turns. */
  _sbpEnabled() {
    return !this.isRush() && isBigTable(this.players?.length || 0);
  },

  /** The seat whose turn it is (during the build window: whoever just ended theirs). */
  _turnOwnerIndex() {
    return this.sbp ? this.sbp.after : this.currentPlayerIndex;
  },

  /** endTurn() hook: start the build phase after `owner`'s turn. False when it does not apply. */
  _sbpBegin(owner) {
    if (!this._sbpEnabled() || this.winner) return false;
    const n = this.players.length;
    const order = [];
    for (let k = 1; k < n; k += 1) order.push((owner.id + k) % n);
    this.sbp = { after: owner.id, order, pos: 0, log: [] };
    this.sbpRecent = null;
    this.phase = "sbp";
    this._sbpRun();
    return true;
  },

  /** Can the human take part: some build or a card is affordable and placeable right now? */
  _sbpCanAct(player) {
    if (this.devDeck.length > 0 && has(player.resources, COST.development)) return true;
    return this._sbpCanPlace(player);
  },
  _sbpCanPlace(player) {
    const g = this.geometry;
    if (has(player.resources, COST.city) && [...player.settlements].some((id) => this.canBuildCity(player, id, false))) return true;
    if (has(player.resources, COST.settlement) && g.nodes.some((nd) => this.canBuildSettlement(player, nd.id, false))) return true;
    return has(player.resources, COST.road) && g.edges.some((e) => this.canBuildRoad(player, e.id));
  },

  /** Run builders in order until the human's window opens (waits) or everyone has had a go. */
  _sbpRun() {
    const s = this.sbp;
    if (!s || this.winner) return;
    this.phase = "sbp";
    this._sbpQuiet = true; // bots' builds become one summary line (no toast per piece)
    const logLen = this.logEntries.length;
    try {
      while (s.pos < s.order.length) {
        const p = this.players[s.order[s.pos]];
        this.currentPlayerIndex = p.id;
        if (this._isInteractive(p)) {
          if (s.human) return; // your window is already open
          if (this._sbpCanAct(p)) {
            this._sbpQuiet = false;
            this._sbpFlushLog(logLen);
            this._sbpOpenWindow(p);
            return;
          }
        } else {
          if (s.human) { delete s.human; this._sbpStopTimer(); } // "Watch bots play" took over your window
          this._aiSpecialBuild(p);
          this._sbpMature(p);
        }
        s.pos += 1;
      }
    } finally {
      this._sbpQuiet = false;
    }
    this._sbpFlushLog(logLen);
    this._sbpFinish();
  },

  /** Cards bought in the build window are playable from the buyer's next turn. */
  _sbpMature(player) {
    DEV_CARD_TYPES.forEach((t) => {
      player.devCards[t] += player.newDevCards[t];
      player.newDevCards[t] = 0;
    });
  },

  /** Replace the bots' per-piece log lines with one line: "Build window: De Wit built a road, Pimpel bought a card." */
  _sbpFlushLog(logLen) {
    const s = this.sbp;
    const fresh = this.logEntries.splice(logLen);
    if (!fresh.length) return;
    const per = new Map();
    const other = [];
    fresh.forEach((e) => {
      const m = /^(.+?) (built a road|built a settlement|upgraded to a city|bought a development card)\.$/.exec(e.text);
      const p = m && this.players.find((q) => q.name === m[1]);
      if (!p || p.isHuman) { other.push(e); return; }
      const k = { "built a road": "road", "built a settlement": "settlement", "upgraded to a city": "city", "bought a development card": "card" }[m[2]];
      if (!per.has(p.id)) per.set(p.id, { road: 0, settlement: 0, city: 0, card: 0 });
      per.get(p.id)[k] += 1;
    });
    this.logEntries.push(...other);
    if (!per.size) return;
    per.forEach((c, id) => s?.log.push({ id, ...c }));
    this.emit({ type: "buildWindow", per: [...per.entries()].map(([seat, c]) => ({ seat, ...c })) });
  },

  /** Everyone has had their go: the next player's turn starts. */
  _sbpFinish() {
    const s = this.sbp;
    if (!s) return;
    this.sbpRecent = { after: s.after, seats: [...new Set(s.log.map((x) => x.id))] };
    this.sbp = null;
    this._sbpStopTimer();
    this.pendingAction = null;
    this.confirmBuild = null;
    this.trayMode = null;
    this._dropUndo();
    this.currentPlayerIndex = s.after;
    this.phase = "main";
    this._advanceTurn();
  },

  // ── the human's window ──
  _sbpOpenWindow(player) {
    const s = this.sbp;
    this.currentPlayerIndex = player.id;
    this.phase = "sbp";
    this.pendingAction = null;
    this.confirmBuild = null;
    this.trayMode = null;
    s.human = { leftMs: SBP_WINDOW_MS, built: false };
    this._sbpStartTimer();
    this.sfx.yourTurn?.();
    this.saveToStorage();
    this.render();
  },

  /** The window is "busy" while you pick or place something: the countdown waits. */
  _sbpBusy() {
    return !!(this.pendingAction || this.confirmBuild || this.trayMode || this.undoState || this.uiPaused
      || this.onboardingHold || this.hsCoverOn != null || document.hidden || document.querySelector(".newgame-modal"));
  },

  _sbpStartTimer() {
    this._sbpStopTimer();
    this._sbpLastTs = performance.now();
    const tick = () => {
      const s = this.sbp;
      if (!s?.human || this.winner) return;
      const now = performance.now();
      const dt = Math.min(1000, now - this._sbpLastTs);
      this._sbpLastTs = now;
      if (!this._sbpBusy()) s.human.leftMs -= dt;
      this._sbpPaintTimer();
      if (s.human.leftMs <= 0) { this._sbpTimerId = null; this.sbpSkip(true); return; }
      this._sbpTimerId = this._later(tick, 200);
    };
    this._sbpTimerId = this._later(tick, 200);
  },
  _sbpStopTimer() {
    if (this._sbpTimerId) { window.clearTimeout(this._sbpTimerId); this._timers?.delete(this._sbpTimerId); }
    this._sbpTimerId = null;
  },

  /** Skip / Done (or the timer ran out): the next builder, then the next turn. */
  sbpSkip(timedOut = false) {
    const s = this.sbp;
    if (!s?.human || this.winner) return;
    if (timedOut || this._applyDepth > 0) { this._sbpSkipNow(timedOut); return; } // the window ran out: the game ends it itself
    const r = this.api.act({ actor: this.currentPlayer.id, type: "passSbp" }); // a tap on Skip / Done: the human's passSbp
    if (!r.ok) this._flashPrompt?.(this._say(r.reason));
  },

  /** End the human's Special Building window (UiEngine._do_passSbp). */
  _sbpSkipNow(timedOut = false) {
    const s = this.sbp;
    if (!s?.human || this.winner) return;
    const p = this.currentPlayer;
    this._sbpStopTimer();
    this._dropUndo();
    if (this.pendingAction && this.pendingAction !== "robber") this.pendingAction = null;
    this.confirmBuild = null;
    this.trayMode = null;
    this.canvas.style.cursor = "grab";
    this._sbpMature(p);
    if (!s.human.built && !timedOut) this.sfx.click?.();
    delete s.human;
    s.pos += 1;
    this._sbpRun();
    this.saveToStorage();
    this.render();
    if (!this.winner && !this.currentPlayer.isHuman) this.scheduleAiTurnsUntilHuman();
  },

  /** After you build in the window: the clock starts over (time to undo or build again). */
  _sbpAfterHumanBuild() {
    const s = this.sbp;
    if (!s?.human) return;
    s.human.built = true;
    s.human.leftMs = SBP_WINDOW_MS;
  },

  /** A saved game resumes inside the build window. */
  _sbpResume() {
    const s = this.sbp;
    if (!s) return;
    const p = this.currentPlayer;
    if (this._isInteractive(p)) {
      if (s.human || this._sbpCanAct(p)) { this._sbpOpenWindow(p); return; }
      s.pos += 1;
      delete s.human;
      this._sbpRun();
      this.render();
    }
    if (!this.winner && !this.currentPlayer.isHuman) this.scheduleAiTurnsUntilHuman();
  },

  // ── bots ──
  /**
   * A bot's go in the build window: build whatever its plan wants that it can pay for now; a build
   * off the plan only when it doesn't delay the plan (or when holding more than the discard limit).
   * Development cards only as its devCards level allows. Never trades, never plays a card.
   */
  _aiSpecialBuild(player) {
    const s = this._aiStrat(player);
    for (let k = 0; k < AI_SBP_MAX_ACTIONS && !this.winner; k += 1) {
      const acted = s.expansion === "simple" ? this._aiSbpSimpleStep(player, s) : this._aiSbpPlannedStep(player);
      if (!acted) break;
    }
  },

  _aiSbpSimpleStep(player, s) {
    if (this.tryBuildSettlement(player)) return true;
    if (this.tryBuildCity(player)) return true;
    if (this.tryBuildRoad(player)) return true;
    return s.devCards !== "none" && this.devDeck.length > 0 && has(player.resources, COST.development) && this.buyDevelopmentCard(player);
  },

  _aiSbpPlannedStep(player) {
    const plan = this._aiPlan(player);
    const [goal, ...rest] = plan.goals;
    if (!goal) return false;
    if (has(player.resources, this._aiStepCost(goal)) && this._aiTryGoal(player, goal)) return true;
    const over = this._aiOverLimit(player);
    for (const side of rest) {
      const step = this._aiStepCost(side);
      if (!has(player.resources, step)) continue;
      const after = { ...player.resources };
      Object.entries(step).forEach(([r, n]) => { after[r] -= n; });
      const delay = this._aiEta(goal.cost, after, plan.incTurn, plan.rates) - goal.eta;
      if ((delay <= plan.W.sideBuildDelay || over) && this._aiTryGoal(player, side)) return true;
    }
    return false;
  },
};
