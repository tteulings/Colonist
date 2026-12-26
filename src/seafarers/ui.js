// Seafarers, game side: board set-up, the human's ship / pirate / gold interactions and the dock trays.
// Mixed into ColonistFullGame.prototype (so `this` is the game); game.js calls these from marked hooks. The game's half (board set-up, ship
// rules, the ship move, island bonus, automatic gold, restore) is the package's SeaGameRules (src/sim/rules/seafarers/game.js, lane R);
// SeaGame below is that plus this file's screen half.
import { SeaGameRules, Seafarers, RESOURCES as RES, COSTS_SEA } from "../sim/index.js";
import { icon, cardSvg } from "../themes/manager.js";
import { drawSpec } from "../themes/board-renderer.js";
import { drawChoiceIcon } from "./render.js";
// w69 why a tapped ship of yours can't move (rules.js shipStuckWhy); translated by the localizer (src/i18n-nl-game.js)
const SHIP_WHY = {
  closed: "Stuck between your own pieces. Move a ship at an open end.", // (two ticker lines at 360 px)
  moved: "You already moved a ship this turn.",
  built: "Built this turn: it can move from your next turn.",
  pirate: "The pirate is next to it: it can't move.",
  notNow: "Ships move on your own turn, after the roll.",
  noTarget: "This ship has nowhere to go.",
};
const LBL = { wood: "Lumber", brick: "Brick", sheep: "Wool", wheat: "Grain", ore: "Ore" };
const COST = { road: COSTS_SEA.road, ship: COSTS_SEA.ship, settlement: COSTS_SEA.settlement, city: COSTS_SEA.city, development: COSTS_SEA.development };

const SeaGameUi = {

  // the variant and its rule modules (game.sea, the Seafarers bots) come from GameCore._seaNew; the page only marks the board on the document
  _uiVariant() {
    document.documentElement.dataset.map = this.sea ? "seafarers" : "island";
  },

  /** Seafarers build target for an edge tap: "road" or "ship" (null when neither is legal). */
  _seaEdgeType(player, edgeId, pa, free, S = this.api.spots(player.id, { free })) { // S: the engine's legal spots (pass it when asking about many edges)
    const road = S.road.has(edgeId);
    const ship = S.ship.has(edgeId);
    if (pa === "ship") return ship ? "ship" : null;
    if (pa === "road" && !free) return road ? "road" : null;
    if (road && ship) return this._seaPrefer(player, edgeId);
    return road ? "road" : ship ? "ship" : null;
  },

  /** v0.98: a coast edge where a road and a ship both fit and the mode leaves the choice open (build / Road Building). */
  _seaBoth(player, edgeId, pa, free, S = this.api.spots(player.id, { free })) {
    if (pa === "ship" || (pa === "road" && !free)) return false;
    return S.road.has(edgeId) && S.ship.has(edgeId);
  },

  /** v0.98: the tiny "Road / Ship" chooser by the tapped coast edge (44 px buttons). A pick builds at once when building
   *  is direct, else it becomes the chosen spot (Place / a 2nd tap builds it); a mode-less pick only selects. */
  _seaChoosePiece(player, target, x, y, auto) {
    const modeless = !this.pendingAction;
    const NAME = { road: "Road", ship: "Ship" }, free = this.freeRoadsRemaining > 0;
    // the pieces the tap could mean are the engine's candidates for that edge (intentFor over the legal builds)
    const pieces = this.api.candidates(player.id, { edge: target.id }, null, { free }).map((a) => a.piece).filter((t) => NAME[t]);
    this._seaOpenChooser(x, y, "Build a road or a ship here", (pieces.length ? ["road", "ship"].filter((t) => pieces.includes(t)) : ["road", "ship"]).map((t) => [t, NAME[t]]).map(([type, label]) => ({
      piece: type, id: target.id, label, run: () => this._seaPickBuild(player, { type, id: target.id }, modeless, auto) })));
  },

  /** v1.31 Build the piece picked in a chooser: a mode-less pick only selects; otherwise it builds at once when building
   *  is direct, else it becomes the chosen spot (Confirm / a 2nd tap builds it). */
  _seaPickBuild(player, target, modeless, auto = false) {
    const free = this.freeRoadsRemaining > 0, t = { type: target.type, id: target.id, ambiguous: false };
    if (this.winner || this.currentPlayer !== player) return;
    const ok = this.api.spots(player.id, { free })[t.type]?.has(t.id);
    if (!ok) return;
    if (modeless) { this.pendingAction = t.type; this.confirmBuild = t; this._cbAt = performance.now(); this._autoPick = true; this.canvas.style.cursor = "crosshair"; this.render(); return; }
    if (this._confirmLevel() !== "always" && !auto) { this._applyPiece(player, t); return; }
    if (auto) this.pendingAction = t.type;
    this.confirmBuild = t;
    this._cbAt = performance.now();
    this.render();
  },

  /** v1.31 A tap that could mean building here or moving your ship: "Settlement · Move ship" (or Road / Ship · Move ship). */
  _seaChooseShipOrBuild(player, ship, targets, x, y) {
    const modeless = !this.pendingAction;
    const NAME = { settlement: "Settlement", city: "City", road: "Road", ship: "New ship" };
    const builds = targets.flatMap((t) => (t.both ? [{ type: "road", id: t.id }, { type: "ship", id: t.id }] : [{ type: t.type, id: t.id }]));
    const opts = builds.map((t) => ({ piece: t.type, id: t.id, label: NAME[t.type], run: () => this._seaPickBuild(player, t, modeless) }));
    opts.push({ piece: "move", id: ship, label: "Move ship", run: () => { if (!this.winner && this.currentPlayer === player && this._seaMovable(player).includes(ship)) this._seaStartMove(player, ship); } });
    this._seaOpenChooser(x, y, `${builds.map((b) => NAME[b.type]).join(" or ")}, or move your ship`, opts);
  },

  /**
   * The chooser by the tapped spot, shared by Road / Ship and Build / Move ship. v1.31 (ux-132): big tiles side by side,
   * each with its piece in your seat colour (as on the board) and a short word under it; the board previews what each
   * option means (`_seaPreview`): "numbered" shows every option at once with its tile's number, "focus" only the
   * option under the finger / keyboard focus (the first by default).
   */
  _seaOpenChooser(x, y, aria, opts) {
    this._seaCloseChooser();
    const cr = this.canvas.getBoundingClientRect(), at = this.worldToScreen(x, y); // (on the board that is up: drawn or 3D)
    const sx = cr.left + at.x, sy = cr.top + at.y;
    const numbered = (this._seaChooserStyle || "numbered") === "numbered" && opts.length > 1;
    const R = this.boardRenderer, pl = this.currentPlayer, c = R && pl ? R.pc(pl) : null;
    const el = document.createElement("div");
    el.className = "sea-chooser"; el.setAttribute("role", "group"); el.setAttribute("aria-label", aria);
    el.style.cssText = "position:fixed;z-index:60;display:flex;gap:6px;padding:6px;border-radius:16px;background:var(--float,#FBF6EA);border:var(--float-border,1px solid rgba(0,0,0,.12));box-shadow:var(--float-shadow,0 6px 18px rgba(0,0,0,.25));font:700 12px/1.1 var(--font-ui,system-ui);color:var(--ink,#1F1A17)";
    this._seaPreview = { items: opts.map((o, i) => ({ type: o.piece, id: o.id, n: i + 1 })), focus: 0, numbered };
    opts.forEach(({ piece, label, run }, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.piece = piece; b.setAttribute("aria-label", label);
      b.style.cssText = "position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-width:68px;min-height:68px;padding:6px 6px 7px;border-radius:12px;border:0;background:var(--chip,rgba(0,0,0,.06));color:inherit;font:inherit;cursor:pointer;white-space:nowrap";
      if (c) { const cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); try { drawChoiceIcon(R, cv, piece, c, drawSpec); } catch { /* icon only */ } b.appendChild(cv); }
      else b.insertAdjacentHTML("beforeend", icon(piece === "move" ? "ship" : piece).replace('class="ic ', 'style="font-size:32px" class="ic '));
      const t = document.createElement("span"); t.textContent = label; b.appendChild(t);
      if (numbered) b.insertAdjacentHTML("beforeend", `<i aria-hidden="true" style="position:absolute;top:3px;left:4px;width:16px;height:16px;border-radius:8px;background:#FBF6EA;border:1.5px solid #22313A;font:800 10px/14px system-ui,sans-serif;font-style:normal;color:#22313A;text-align:center;box-sizing:border-box">${i + 1}</i>`);
      const ring = (on) => { b.style.boxShadow = on ? "inset 0 0 0 2.5px var(--pick-ring,#22313A)" : "none"; };
      if (!numbered) ring(i === 0);
      const focusMe = () => {
        if (!this._seaPreview || numbered || this._seaPreview.focus === i) return;
        this._seaPreview.focus = i; el.querySelectorAll("button").forEach((x, j) => { x.style.boxShadow = j === i ? "inset 0 0 0 2.5px var(--pick-ring,#22313A)" : "none"; }); this.render();
      };
      b.addEventListener("pointerenter", focusMe); b.addEventListener("focus", focusMe);
      b.addEventListener("click", (ev) => { ev.stopPropagation(); this._seaCloseChooser(); run(); });
      el.appendChild(b);
    });
    document.body.appendChild(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, sx - w / 2)))}px`;
    el.style.top = `${Math.round(sy - h - 28 < 8 ? sy + 28 : sy - h - 28)}px`;
    const free = this._b3d?.shown ? this._b3d.offLand(w, h, sx, sy, this._seaPreview.items) : null; if (free) { el.style.left = `${free[0]}px`; el.style.top = `${free[1]}px`; } // w111 on the 3D board: where it covers no land
    this._seaChooser = el;
    this._seaChooserOff = (ev) => { if (ev.type === "keydown" ? ev.key === "Escape" : !el.contains(ev.target)) this._seaCloseChooser(); };
    setTimeout(() => { if (this._seaChooser !== el) return; document.addEventListener("pointerdown", this._seaChooserOff, true); document.addEventListener("keydown", this._seaChooserOff, true); }, 0);
    this.sfx.click();
    this.render();
  },
  _seaCloseChooser() {
    if (!this._seaChooser) return;
    this._seaChooser.remove(); this._seaChooser = null;
    if (this._seaPreview) { this._seaPreview = null; this.render?.(); }
    document.removeEventListener("pointerdown", this._seaChooserOff, true); document.removeEventListener("keydown", this._seaChooserOff, true);
  },

  /** A coast edge where both fit: continue whatever network reaches it (ships win at sea-only ends). */
  _seaPrefer(player, edgeId) {
    const e = this.geometry.edges[edgeId];
    const shipEnd = e.nodes.some((n) => this.geometry.nodes[n].edgeIds.some((id) => id !== edgeId && this.geometry.edges[id].owner === player.id && this.geometry.edges[id].ship));
    const roadEnd = e.nodes.some((n) => this.geometry.nodes[n].edgeIds.some((id) => id !== edgeId && this.geometry.edges[id].owner === player.id && !this.geometry.edges[id].ship));
    return shipEnd && !roadEnd ? "ship" : "road";
  },

  // ── set-up: road or ship (rulebook p. 6 §10) ─────────────────────────
  /** The piece the set-up road step places now: the only one that fits, else the dock's Road / Ship choice. */
  _seaSetupType(player) {
    const n = this.lastSetupNodeId;
    if (n == null) return "road";
    const ids = this.geometry.nodes[n].edgeIds, S = this.api.spots(player.id);
    const road = ids.some((id) => S.road.has(id));
    const ship = ids.some((id) => S.ship.has(id));
    return road && ship ? this.sea.setupPiece : ship ? "ship" : "road";
  },
  _seaSetupSpots(player) {
    const n = this.lastSetupNodeId, type = this._seaSetupType(player);
    const ids = this.geometry.nodes[n].edgeIds, S = this.api.spots(player.id);
    if (type === "ship") return { edges: [], ships: ids.filter((id) => S.ship.has(id)) };
    return { edges: ids.filter((id) => S.road.has(id)), ships: [] };
  },
  _seaSetupEdgeAt(player, x, y) {
    const { edges, ships } = this._seaSetupSpots(player);
    const id = this.findEdgeAt(x, y, (e) => edges.includes(e) || ships.includes(e));
    return id == null ? null : { type: ships.includes(id) ? "ship" : "road", id };
  },

  // ── moving a ship (human) ────────────────────────────────────────────
  /** Own movable ship under the tap, or null. */
  _seaShipAt(player, x, y) {
    const sea = this.sea;
    if (!sea || !player?.isHuman) return null;
    const movable = new Set(this.api.shipMoves(player.id).map((m) => m.from)); // the ships that have a legal moveShip
    return this.findEdgeAt(x, y, (id) => movable.has(id));
  },

  /** w69 A tap on one of your own ships that can't move now: the reason in one line ("" = no such ship under the tap, or it can move).
   *  The official rule stays (only a ship at an open end moves, once a turn, not the turn it was built, not next to the pirate); the tap explains it. */
  _seaShipWhy(player, x, y, node = null) {
    const sea = this.sea;
    if (!sea?.shipStuckWhy || !player?.isHuman || this.setupPhase) return "";
    const id = this.findEdgeAt(x, y, (e) => this.geometry.edges[e].owner === player.id && !!this.geometry.edges[e].ship);
    if (id != null && node != null) { // a corner under the finger too: the nearer one is meant (the ship's middle or the corner)
      const geo = this.geometry, [a, c] = geo.edges[id].nodes.map((n) => geo.nodes[n]), nd = geo.nodes[node];
      if (Math.hypot(x - (a.x + c.x) / 2, y - (a.y + c.y) / 2) >= Math.hypot(x - nd.x, y - nd.y)) return "";
    }
    const why = id == null ? null : sea.shipStuckWhy(player, id);
    return why ? SHIP_WHY[why] || "" : "";
  },

  /** v1.18 The ships you may move now (cached: moveTargets is not free and the board draws every frame). */
  _seaMovable(player) {
    const sea = this.sea;
    if (!sea || !player?.isHuman) return [];
    const key = [this.turn, this.phase, player.id, player.ships.size, sea.builtThisTurn?.size ?? 0, sea.moved?.has(player.id) ? 1 : 0, sea.pirateHexId ?? "-", this.winner ? 1 : 0, this.setupPhase ? 1 : 0].join(":");
    if (this._seaMovKey !== key) { this._seaMovKey = key; this._seaMovList = [...new Set(this.api.shipMoves(player.id).map((m) => m.from))]; }
    return this._seaMovList;
  },
  /** The human whose ships can move right now (Rush: any time; otherwise on your own turn). */
  _seaMover() {
    const h = this.players.find((p) => p.isHuman);
    if (!h) return null;
    if (this.hotseat) return this.currentPlayer?.isHuman ? this.currentPlayer : null;
    return this.isRush() || this.currentPlayer === h ? h : null;
  },
  /** The "Move ship" entry of the build sheet: one movable ship starts the move, several: they light up. */
  _seaMoveButton() {
    const p = this._seaMover(), list = p ? this._seaMovable(p) : [];
    if (!list.length) { this._flashPrompt?.(this.sea?.moved?.has(p?.id) ? "You moved a ship this turn · next move next turn" : "No ship can move now: a ship moves from the open end of a route, not on the turn it was built", 3600); return; }
    if (list.length === 1) { this._seaStartMove(p, list[0]); return; }
    this.sea.movePulse = performance.now();
    this._flashPrompt?.(`Tap one of your ${list.length} ringed ships to move it`, 3600);
    this.render();
  },

  _seaStartMove(player, edgeId) {
    this._dropUndo();
    this.trayMode = null;
    this.confirmBuild = null;
    this.sea.moveSel = { from: edgeId, targets: this.api.shipMoves(player.id).filter((m) => m.from === edgeId).map((m) => m.to) };
    this.pendingAction = "moveShip";
    this.canvas.style.cursor = "crosshair";
    this.sfx.click();
    this.render();
  },

  /** A tap while a ship is lifted: a dotted spot moves it, the ship itself (or elsewhere) puts it back. */
  _seaMoveTap(player, x, y) {
    const sel = this.sea.moveSel;
    if (!sel) { this.pendingAction = null; this.render(); return; }
    const to = this.findEdgeAt(x, y, (id) => sel.targets.includes(id));
    if (to != null) { this._applyMove(player, sel.from, to); return; }
    const other = this._seaShipAt(player, x, y);
    if (other != null && other !== sel.from) { this._seaStartMove(player, other); return; }
    this._seaCancelMove();
  },

  /** Move the lifted ship through the API; a move that is no longer legal puts the ship back down. */
  _applyMove(player, from, to) {
    const r = this.api.act({ actor: player.id, type: "moveShip", from, to });
    if (!r.ok) this._seaCancelMove();
    return r.ok;
  },

  // ── gold (human) ─────────────────────────────────────────────────────
  _seaGoldPending(player = this._me()) { return !!(this.sea && player && this.sea.goldFor(player.id)); },

  _seaGoldTap(res) {
    const human = this._me();
    if (!human || !RES.includes(res) || !this.sea?.goldFor(human.id) || !(this.bank[res] > 0)) { this.sfx.error?.(); return; }
    const item = this.sea.goldFor(human.id);
    const total = this.sea.goldTotal(item);
    const logLen = this.logEntries.length;
    const done = this.sea.pickGold(human, res);
    this.fx?.flyResources?.(this.players.map((p) => (p === human ? { [res]: 1 } : {})), null);
    this.sfx.click();
    if (done) {
      this.sfx.trade?.();
      // v0.86: a short Undo after the last pick, like after a build
      const picks = item.order || [];
      if (picks.length) this._setUndo({ kind: "gold", pid: human.id, picks, total, logs: this.logEntries.slice(logLen), icon: "gold", label: `Took ${picks.map((r) => LBL[r]).join(" + ")}` });
    }
    this.recomputeScores();
    if (this.rush) this._rushAfterAction(human);
    else { this.saveToStorage(); this.render(); }
  },

  /** v0.86: a gold pick in progress with at least one card taken: the ticker's Cancel slot says Undo. */
  _seaGoldUndoable() {
    const human = this._me();
    const item = human && this.sea?.goldFor(human.id);
    return !!item?.order?.length;
  },

  /** Undo one gold pick (the last card taken goes back to the bank). */
  _seaGoldUndo() {
    const human = this._me();
    if (!human || !this.sea?.unpickGold(human)) { this.sfx.error?.(); return; }
    this.sfx.click();
    this.recomputeScores();
    if (this.rush) this._rushAfterAction(human);
    else { this.saveToStorage(); this.render(); }
  },

  /** Dock / ticker words for a chosen pirate hex: whose ships it touches, what it blocks. */
  _seaPirateText(hexId, mover) {
    const hex = this.geometry.hexes[hexId];
    const owners = [...new Set(hex.edges.map((e) => this.geometry.edges[e]).filter((e) => e.ship && e.owner != null).map((e) => e.owner))];
    const others = owners.filter((o) => o !== mover.id).map((o) => this.players[o].name);
    const mine = owners.includes(mover.id) ? " (yours too)" : "";
    const who = others.length ? `Pirate next to ${others.join(" and ")}'s ships` : "Pirate on open water";
    return { hint: `${who} · no new ships on its edges${mine}`, sub: others.length ? "steals 1 card · blocks ships here" : "blocks ships here" };
  },

  _seaSetThief(mode) {
    if (!this.sea || this.pendingAction !== "robber") return;
    this.sea.thief = mode;
    if (this.confirmBuild?.type === "robber" && this._seaHexKind(this.confirmBuild.id) !== mode) { this._cancelRobberTimer(); this.confirmBuild = null; }
    this.sfx.click();
    this.render();
  },

  // ── dock trays ───────────────────────────────────────────────────────
  /** Gold pick: shown whenever the human owes a pick (also during a bot's turn). */
  _seaTrayGold(human, tbtn) {
    const item = this.sea?.goldFor(human.id);
    if (!item) return null;
    const got = item.got || {};
    const btns = RES.map((r) => tbtn(`data-gold="${r}" ${this.bank[r] > 0 ? "" : "disabled"}`, `<span class="card">${cardSvg(r)}</span><span>${LBL[r]}</span>${got[r] ? `<i class="pk">+${got[r]}</i>` : ""}`, `res${got[r] ? " sel" : ""}`)).join("");
    const total = this.sea.goldTotal(item); // v0.86: "Pick 2 · 0/2" → "1/2" (Undo sits in the ticker's Cancel slot)
    return { mode: "gold", hint: `Pick ${total} · ${total - item.count}/${total}`, html: btns };
  },

  /** Seafarers trays for the player whose turn it is (null: not ours). */
  _seaTray(human, cur, tbtn, close) {
    const sea = this.sea;
    if (!sea) return null;
    const cb = this.confirmBuild;
    if (this.setupPhase && this.setupAction === "road" && this.lastSetupNodeId != null && cur.isHuman && !cb) {
      const node = this.geometry.nodes[this.lastSetupNodeId];
      const S = this.api.spots(cur.id);
      const roads = node.edgeIds.some((id) => S.road.has(id));
      const ships = node.edgeIds.some((id) => S.ship.has(id));
      if (roads && ships) {
        const on = sea.setupPiece;
        return { mode: "setupPiece", hint: on === "ship" ? "Tap a dotted spot on the water for your ship" : "Tap a road next to it · or start with a ship",
          html: tbtn(`data-setup-piece="road" aria-pressed="${on === "road"}"`, `${icon("road")}<span>Road</span>`, on === "road" ? "sel" : "")
            + tbtn(`data-setup-piece="ship" aria-pressed="${on === "ship"}"`, `${icon("ship")}<span>Ship</span>`, on === "ship" ? "sel" : "") };
      }
      return null;
    }
    if (this.pendingAction === "robber" && !cb && sea.thief == null && !this.robberVictimOptions?.length) {
      return { mode: "thief", hint: "7: Robber or Pirate?", // v0.96: step 1 of 3 (choose, tap a hex, steal)
        html: tbtn("data-thief=\"robber\"", `${icon("robber")}<span>Robber<small>on land</small></span>`, "wide")
          + tbtn("data-thief=\"pirate\"", `${icon("pirate")}<span>Pirate<small>on the sea</small></span>`, "wide") };
    }
    if (this.pendingAction === "moveShip" && sea.moveSel) {
      return { mode: "moveShip", hint: "Move ship: tap a dotted spot",
        html: `<div class="tinfo">${icon("ship")}<span>Move this ship<small>Tap a dotted spot · once a turn</small></span></div>`
          + tbtn("data-move-cancel", `${icon("close")}<span>Cancel</span>`) };
    }
    const u = this.undoState;
    if (u?.kind === "moveShip" && u.dock) {
      return { mode: "moved", key: String(u.from) + ":" + u.to,
        hint: "Ship moved · Undo for a few seconds",
        html: `<div class="tinfo">${icon("ship")}<span>Ship moved<small>Next move: next turn</small></span></div>`
          + tbtn("data-dock-undo", `${icon("undo")}<span>Undo</span>`) + tbtn("data-dock-done", `${icon("check")}<span>Done</span>`, "primary") };
    }
    if (u?.kind === "build" && u.isle && u.dock) {
      return { mode: "island", key: String(u.id),
        hint: `New island! First settlement on ${sea.islandName(u.isle.island)}: +2 points`,
        html: `<div class="tinfo">${icon("island")}<span>+2 points<small>New island · ${sea.islandName(u.isle.island)}</small></span></div>`
          + tbtn("data-dock-undo", `${icon("undo")}<span>Undo</span>`) + tbtn("data-dock-done", `${icon("check")}<span>OK</span>`, "primary") };
    }
    return null;
  },

  /** Build tray (phones): Ship sits next to Road. Each button shows its cost in small chips (Seafarers). */
  _seaCostChips(type) {
    const cost = COST[type] || {};
    return `<span class="tcost">${RES.filter((r) => cost[r]).flatMap((r) => Array(cost[r]).fill(`<i class="cc ${r}">${icon(r)}</i>`)).join("")}</span>`;
  },

  /** Tray clicks for the Seafarers modes; true when handled. */
  _seaTrayClick(d) {
    if (!this.sea) return false;
    const cur = this.currentPlayer;
    if (d.gold) { this._seaGoldTap(d.gold); return true; }
    if (d.thief) { this._seaSetThief(d.thief); return true; }
    if ("moveCancel" in d) { this._seaCancelMove(); return true; }
    if ("dockUndo" in d) { this.undoLast(); return true; }
    if ("dockDone" in d) { this._dropUndo(); this._seaIslandNote = null; this.render(); return true; }
    if (d.setupPiece) { this.sea.setupPiece = d.setupPiece; this.confirmBuild = null; this.sfx.click(); this.render(); return true; }
    if (cur && d.trayBuild === "ship") return false;
    return false;
  },

  /** The human may not act while a gold pick waits (it's quick, and it keeps the bank honest). */
  _seaHumanBlocked() { return this._seaGoldPending(); },

  /** Status / ticker line while a Seafarers prompt is up (null: none). */
  _seaStatus() {
    if (!this.sea) return null;
    const n = this._seaIslandNote;
    if (n && n.until > Date.now()) return n.text;
    return null;
  },

  /** VP breakdown rows (tooltip). */
  _seaVpRows(player) {
    if (!this.sea) return [];
    const b = this.sea.bonus[player.id] || [];
    return b.length ? [{ label: `New islands (${b.length})`, value: `${b.length} x 2 = ${b.length * 2}` }] : [];
  },

};
/** The page's SeaGame: the package's SeaGameRules (src/sim) plus this file's screen part (property descriptors, so getters stay getters). */
export const SeaGame = Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(SeaGameRules), ...Object.getOwnPropertyDescriptors(SeaGameUi) });
