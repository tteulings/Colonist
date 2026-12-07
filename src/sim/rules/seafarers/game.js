// Seafarers, the game's side of the mixin (moved from src/seafarers/ui.js in lane R; the human's chooser, ship-move taps, gold taps and
// the dock trays stay the page's, in src/seafarers/ui.js): the board set-up, what may be built where, the ship move and its undo, the island
// bonus, the automatic gold pick and a saved game's ships. Mixed into GameCore's subclasses (the page's game through src/seafarers/ui.js
// SeaGame, src/sim/node.js's HeadlessGame directly), so `this` is the game.
import { layoutHexes } from "./scenario.js";
import { randSeaLayout, randSeaStyle, SEA_STYLE_NAME } from "./randsea.js";
import { seaAssignBoard, seaAssignRand, seaPorts, seaPortsRand } from "../boards.js";
export const SeaGameRules = {
  /** Board layout for createBoardGeometry (null in a normal game). */
  _seaLayout(settings = this.settings) { return settings?.board === "seafarers" ? layoutHexes() : settings?.board === "randsea" && this.mapShape ? randSeaLayout(this.mapShape) : null; },

  /** v2.0.1 Random Seafarers: the tiles, the robber (desert) and the pirate come from the seeded map (this.mapShape), nothing is drawn here. */
  _seaAssignRand() {
    const { robber, pirate } = seaAssignRand(this.geometry, this.mapShape);
    if (pirate != null) this.sea.pirateHexId = pirate;
    return robber;
  },

  /** The style of this game's archipelago ("home" | "sister" | "many" | "far"), null on the fixed map. */
  _seaStyle() { return this.settings?.board === "randsea" && this.mapSeed != null ? randSeaStyle(this.mapSeed) : null; },

  /** "Seafarers" or, on a random map, "Seafarers · Many isles". */
  seaLabel() { const st = this._seaStyle(); return "Seafarers" + (st ? " · " + SEA_STYLE_NAME[st] : ""); },

  /**
   * New Seafarers board: the main island gets a basic 19-hex board in the chosen map mode (random /
   * balanced / beginner — rulebook p. 8 "Variable set-up"), the small islands their 9 tiles (fixed for
   * Beginner, shuffled otherwise with no 6/8 side by side and the two gold fields on different islands).
   * Returns the robber hex (the desert). `mk` / `assign` are game.js's createBoardGeometry / assignTiles.
   */
  _seaAssignBoard(mapMode, mk, assign) {
    if (this.settings?.board === "randsea") return this._seaAssignRand();
    const { robber, pirate } = seaAssignBoard(this.geometry, mapMode, { mk, assign }); // the package's generator (src/sim/rules/boards.js), the game's stream
    this.sea.pirateHexId = pirate;
    return robber;
  },

  /** 9 harbours (5 × 2:1, 4 × 3:1) spread round the main island's coast (rulebook p. 8). */
  _seaPorts() {
    if (this.settings?.board === "randsea") return this._seaPortsRand();
    return seaPorts(this.geometry);
  },

  /** v2.0.1 harbours of a random archipelago: nine spread evenly round the home land's coast (every home island gets its share), seeded like the map. */
  _seaPortsRand() { return seaPortsRand(this.geometry, this.mapSeed); },

  // ── building ships ──────────────────────────────────────────────────
  canBuildShip(player, edgeId, opts = {}) { return !!this.sea && this.sea.canBuildShip(player, edgeId, opts); },

  _seaCancelMove() {
    if (this.sea) this.sea.moveSel = null;
    if (this.pendingAction === "moveShip") this.pendingAction = null;
    this._uiCursor("grab"); // (the page's board cursor)
    this.render();
  },

  _seaCommitMove(player, from, to) {
    const logLen = this.logEntries.length;
    const lr = this.longestRoadHolder;
    const always = this._undoAlways(), ev = always && this.stats && !this._replay ? (this._stSync(), this.stats.ev.length) : null; // Undo always: the statistics log goes back too
    if (!this.sea.moveShip(player, from, to)) { this._seaCancelMove(); return; }
    this.sea.moveSel = null;
    this.pendingAction = null;
    this._uiCursor("grab");
    this.emit({ type: "shipMoved", seat: player.id, from, to });
    const pos = this.getBuildPosition({ type: "road", id: to });
    this.placementAnims.push({ ...pos, type: "road", startTime: Date.now() });
    if (this.rush) this._rushAfterAction(player);
    else { this.recomputeScores(); this.checkForWinner(player); this.saveToStorage(); this.render(); }
    if (this.winner) this._dropUndo();
    else this._setUndo({ kind: "moveShip", from, to, pid: player.id, lr, ev, logs: this.logEntries.slice(logLen), icon: "ship", label: "Ship moved", noun: "", dock: !always }, always ? 0 : 5000); // v0.81: expires after 5 s (Undo always: no limit, the Undo pill, End turn stays)
    this.render();
  },

  _seaUndoMove(u) {
    const p = this.players[u.pid];
    if (!this.sea.unmoveShip(p, u.from, u.to)) return;
    this.longestRoadHolder = u.lr;
    if (u.logs?.length) this.logEntries = this.logEntries.filter((e) => !u.logs.includes(e));
    this.recomputeScores();
    this._undoStats(u);
  },

  // ── island bonus ─────────────────────────────────────────────────────
  _seaOnSettlement(player, nodeId) {
    const got = this.sea.onSettlementBuilt(player, nodeId);
    if (!got) return null;
    const name = this.sea.islandName(got.island);
    this.emit({ type: "islandReached", seat: player.id, island: name });
    this.sea.glow = { island: got.island, until: performance.now() + 2600 };
    if (player.isHuman) this._seaIslandNote = { text: `New island! First settlement on ${name}: +2 points`, until: Date.now() + 3200 };
    return got;
  },

  /** A gold pick left open when the Rush roll comes: made for the human, as the `pickGold` action flagged auto (UiEngine._do_pickGold). */
  _goldAuto(player) {
    if (!this.sea?.goldFor(player.id)) return;
    const r = this.api.dispatch({ actor: player.id, type: "pickGold", resources: this.sea.aiGoldPicks(player, this.sea.goldFor(player.id).count) }, { auto: true });
    if (!r.ok) this.sea.autoGold(player);
  },

  /** Undo after the last gold pick: the cards go back and the pick opens again. */
  _seaUndoGold(u) {
    const p = this.players[u.pid];
    if (!p || !this.sea?.reopenGold(p, u.picks, u.total)) return false;
    if (u.logs?.length) this.logEntries = this.logEntries.filter((e) => !u.logs.includes(e));
    this.recomputeScores();
    return true;
  },

  // ── robber or pirate ─────────────────────────────────────────────────
  _seaHexKind(hexId) { return this.geometry.hexes[hexId]?.resource === "sea" ? "pirate" : "robber"; },

  _seaRestore(data) {
    this._seaNew(data?.sea || {});
    if (!this.sea) return;
    (data.shipEdges || []).forEach((id) => { const e = this.geometry.edges[id]; if (e) e.ship = true; });
    this.players.forEach((p, i) => { p.ships = new Set((data.players?.[i]?.ships) || []); });
  },

};
