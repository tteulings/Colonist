// w81 The optional 3D board (w85: the sixth theme, "3D island", in Settings > Board; Flat / 3D on the start screen). This small file is all the page loads while the board is flat: three.js and the
// renderer (src/board3d/, src/vendor/three-board3d.js) come in with the first game shown in 3D, and the service worker keeps them from then on.
// You pick on the 3D board itself (set-up, building, the robber): a tap goes through the game's own board click, with the spot you meant. For picks in Seafarers, a review
// and Analysis step by step the flat board is there, and 3D comes back by itself. The 3D board never writes to the game and never runs inside the game's own calls:
// a change only asks for a look at the board a moment later.
// w90 "Game table" is a second 3D theme: the same board, picked and turned the same way, as cardboard and wood on a table, with real dice (src/board3d/table.js, only loaded
// for it). So far it is there for every map (tableFits).
import { t as tt, onLang } from "./i18n.js";
import { harbourBadges, harbourScale } from "./themes/art-util.js";
import { motionReduced, effectivePalette, storedThemeId, saveThemeId, THEMES } from "./themes/manager.js";
const KEY = "colonist_board3d", LOOK = "colonist_board3d_look" /* "table": which of the two 3D themes, also while the board is flat */, TABLE_LEVEL = "colonist_table_level", FLAT = "colonist.flatTheme", NOTE = "colonist_board3d_note", BACK_MS = 900, LENT_MS = 12000 /* w111 so long the review waits for 3D */, WAIT_MS = 4000, PICK_MS = 1500, RUSH_MS = 700 /* w93 a game opens: how long the calm sea waits for 3D before the flat board comes; shorter when you have to pick, and shortest in Rush */, UP_MS = 600, DOWN_MS = 400, AUTO_MS = 300, FADE_MS = 170 /* w95 the island stands up from the flat board, and lies down again; quicker when the boards change by themselves */, LOOK_S = 0.5 /* 3D has just come back: what answers to the robber waits until you can see it */;
const USED = "colonist_board3d_used"; // w97 somebody chose 3D on this phone at least once: then the flat board has the 3D button too
const get = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } };
/** w91 How the 3D island looks: "" the living island, "world" a realistic landscape (src/board3d/world.js). The one place that decides; ISLAND in the storage tries the other one. */
const ISLAND = "colonist_board3d_island", ISLAND_NOW = "world", WORLD_MAPS = ["island", "island6", "seafarers", "randsea", "fog", "double", "lake", "isthmus", "shape"], // the maps the world look is good enough for (island6: the Island with 5 or 6 players); any other keeps the island it has (Rush plays on the same maps)
  mapOf = (g) => { const b = g.settings?.board || "island"; return b === "island" && g.players?.length > 4 ? "island6" : b; }, islandStyle = (g) => { if (tired) return ""; const s = get(ISLAND); return s === "world" || (s == null && ISLAND_NOW === "world" && WORLD_MAPS.includes(mapOf(g)) && Date.now() / 864e5 >= (get(WORLD_OFF) || 0)) ? "world" : ""; };
/** The world look was too much here: too slow even at its lighter level (then not again for two weeks), not ready in time (a day), or it stopped (then not until the page opens again). The living island takes over by itself. */
const WORLD_OFF = "colonist_world_off" /* until which day */, WORLD_WAIT = 20000 /* ms in sight, from when its files are in */, WORLD_TOOK = "colonist_world_took"; let tired = false;
/** How long the first world picture took on this device and at which level, "1840 full", then what the 3D board uses now: "full px 2.5/2.5/2.5 max 2.5 gpu 9ms" (now, at rest, while the camera moves); for the feedback form (it goes along only when you send one). */
export const worldTook = () => [get(WORLD_TOOK), view?.board && `${view.table ? "table " : ""}${view.board.speed.note}${view.board.groundPx ? ` ground ${view.board.groundPx}` : ""}`].filter(Boolean).join(" | ");
/** w115 What this phone turned out to need: the level and how many pixels (./board3d/pace.js). New names: what versions up to 2.2.24 stored was measured too early and is not read any more. */
const PACE = "colonist_world_pace", TABLE_PACE = "colonist_table_pace", paceKey = (table) => (table ? TABLE_PACE : PACE);
/** w97 A map card shows the realistic world only when that is what opens: not on a map that keeps its own look, not on a phone where it was too much. */
export const worldShown = (players = 4, board = "island") => islandStyle({ settings: { board }, players: { length: players } }) === "world";
export const board3dOn = () => get(KEY) === "3d" && !view?.gaveUp;
export const board3dTable = () => get(LOOK) === "table";
/** Can this game be shown on the table? Every map that is one piece of land: the Island, Roar Special, Lake, Isthmus and the random shape; and Mist, Seafarers and random islands, where water and fog are tiles too. */
export function tableFits(g) {
  const H = g.geometry?.hexes; return !!H?.length && (!!g.sea || !!g.fog || (TABLE_MAPS.includes(g.settings?.board || "island") && !H.some((h) => h.resource === "sea" || h.resource === "fog")));
}
export const TABLE_MAPS = ["island", "double", "lake", "isthmus", "shape", "fog", "seafarers", "randsea"]; // the maps the game table can show (tableFits looks at the board itself)
const styleOf = (g) => (board3dTable() && tableFits(g) ? "table" : islandStyle(g)); // which 3D board this game gets
/** The level of detail that suited this phone (measured, see scene.js grade). After two weeks it may show again what it can do. */
const tableLevel = (past) => { const l = get(TABLE_LEVEL); return +l > 0 ? +l : past.level; }; // a number: so many exposures (tests)
/** The line under the themes in Settings while 3D is the pick: what the board really does now ("" for a flat theme). */
export const board3dSub = () => (get(KEY) !== "3d" ? "" : !view?.dead ? (board3dTable() ? "Cardboard tiles and wooden pieces on a table." : `<span>Turn and zoom the island.</span>`) : view.gaveUp ? "3D did not work here, so the board is drawn. Tap the style to try again." : "3D stopped for a moment, so the board is drawn. It tries again by itself.");
/** w85 3D is a theme of its own: its menus, cards and the flat board for picking are Sunny Island's. Going to 3D remembers the drawn style, going back returns to it
 *  (or to `theme`). */
export function setBoard3d(on, theme = "", look = "") {
  if (look) put(LOOK, look);
  const was = get(KEY) === "3d", g = view?.g, now = g?.theme?.id || storedThemeId(), kept = get(FLAT);
  if (on && !was) put(FLAT, now);
  put(KEY, on ? "3d" : "flat"); view?.choice(!!on);
  const to = on ? "A" : THEMES[theme] ? theme : was && THEMES[kept] ? kept : now;
  if (to !== now) { if (g) g.setTheme(to); else saveThemeId(to); }
  document.dispatchEvent(new CustomEvent("colonist:board3d-pick")); // w83 the start screen's Board row and pictures follow
}
/** w110 The chosen style, one choice for the whole app: "3d" (3D world), "table" (Game table) or a drawn style's id. It is what you chose, also while 3D cannot be shown: then styleNote says so. */
export const lookId = () => (get(KEY) === "3d" ? (board3dTable() ? "table" : "3d") : view?.g.theme?.id || storedThemeId());
/** One short line on the chosen style when the board will not look like this now ("" when it will): 3D is not there on this phone, or the game table does not have this map yet. */
export const styleNote = (id, board = "island") => (id !== "3d" && id !== "table" ? "" : lookId() !== id ? "" : view?.dead ? "3D is off now" : id === "table" && !TABLE_MAPS.includes(board) ? "Here: 3D world" : "");
export const pickLook = (id) => (id === "3d" || id === "table" ? setBoard3d(true, "", id === "table" ? "table" : "island") : setBoard3d(false, id));
export function webglOk() { try { const c = document.createElement("canvas"), gl = c.getContext("webgl2"); gl?.getExtension("WEBGL_lose_context")?.loseContext(); return !!gl; } catch (_) { return false; } }

/** A choice that will not wait lies open: cards to hand back, the robber, a trade offer, a pick. */
export function forced(g) {
  const h = g.players?.find((p) => p.isHuman); const idle = g._isAutoGlow?.() && g.trayMode !== "build" && !g.confirmBuild; /* spots that light up by themselves because you can pay for them can wait */ return !!(needsFlat(g) || (!idle && choosing(g)) || g.pendingDiscard || g.devPick || g.pendingIncomingTrade || g._robberInProgress?.() || g._seaHumanBlocked?.() || (g.rush?.seven && h) || (g.tradeModal && g.tradeModal.style.display !== "none" && g.tradeModal.offsetParent));
}

/** True while the page draws its own board (the review and the replay borrow the 3D one: see lend). */
export function needsFlat(g) {
  return !!(g._replay || g._rvEl || g._rvStep != null); // every pick is made in 3D, since w111 in Seafarers too
}

/** picking(), but not when there is only a ship you might move: that can wait. */
const choosing = (g) => { const s = picking(g); return s && (s.hexes || s.nodes.length + (s.cities || []).length + s.edges.length) ? s : null; };
/** The spots you may choose on the 3D board now, or null: { nodes, cities, edges (Seafarers: with those for a ship) } or, for the robber and the pirate, { hexes }; lift: your ships that may sail on. */
export function picking(g) {
  if (g.autoplayInterval || (g.sea && !g.setupPhase && g._seaHumanBlocked?.()) || g.pendingDiscard || g.robberVictimOptions?.length > 0 || (g.hotseat && (g.hsCoverOn != null || g._hsAway?.()))) return null;
  if (g.pendingAction === "robber" && !g.setupPhase) return g.currentPlayer?.isHuman && !g.winner ? { nodes: [], cities: [], edges: [], hexes: [...g.api.robberHexes(g.currentPlayer.id)].filter((id) => !g.sea?.thief || g._seaHexKind(id) === g.sea.thief) } : null;
  const s0 = g._legalPlacementSpots?.(), s = s0 && s0.ships?.length ? { ...s0, edges: [...new Set([...s0.edges, ...s0.ships])] } : s0, who = g.sea && !g.setupPhase && (!g.pendingAction || g.pendingAction === "build") && !g.winner ? g._seaMover?.() : null, lift = who ? g._seaMovable(who) : g.pendingAction === "moveShip" && g.sea?.moveSel ? [g.sea.moveSel.from] : [];
  return s && s.nodes.length + (s.cities || []).length + s.edges.length ? (lift.length ? { ...s, lift } : s) : lift.length ? { nodes: [], cities: [], edges: [], lift } : null;
}

let view = null;
if (get(KEY) === "3d" && storedThemeId() !== "A") { put(FLAT, storedThemeId()); saveThemeId("A"); } // w110 one style for the whole app: who has had 3D on since before w85 could still have the menus of another style
export function installBoard3d(game) {
  if (document.documentElement.dataset.lab || view) return null;
  view = new View(game); game._b3d = view; if (board3dOn()) view.choice(true); else view.words(); return view;
}

class View {
  constructor(g) { this.g = g; this.board = null; this.shown = false; this.hold = null; this.dead = ""; this.sig = ""; this.flatAt = 0; this.last = 0; this.fails = 0; this.gaveUp = false; this.net = this.said = false; this.style = null; this.line = {}; this.always = get("colonist_board3d_swing") === "always"; /* tests on a slow computer */ }
  get active() { return this.shown; }
  get table() { return this.style === "table"; }
  /** The page round the table (its wood goes on behind the bars) as long as the table is in sight. */
  room() { const d = document.documentElement.dataset; if (this.table && this.canvas?.classList.contains("on")) d.table3d = this.night_ ? "night" : "day"; else delete d.table3d; }
  // ── w111 the review and the replay in the chosen style: they borrow this same 3D board (its island is there already, so a step is only other pieces on it) ──
  /** The review's box (.rs-board) or the replay's (.gs-rp-board) wants a board. True: 3D comes there, and the drawn picture under it stays out of sight. False: draw it, as always.
   *  Until the box is closed there is one style in it: where 3D is not there in time or stops, the drawn board comes and stays for that visit. */
  lend(cv, w, h, of = null) { // of: { g, up() } a board of its own (a puzzle) instead of the game you play
    const box = cv?.parentElement; if (box?.matches(".gs-intro") && this.on && !this.dead && !this.gaveUp && !this.bare) { box.classList.add("b3d-in"); if (!this.board || this.board.ready === false || this.style !== styleOf(this.g)) return false; } /* the fast-forward behind "wins": 3D when it is there, else the sea, never the drawn board */
    if (!this.on || this.dead || this.gaveUp || this.bare || this.lentFlat || !box?.isConnected || !box.matches(".rs-board, .gs-rp-board, .gs-intro, .pz-board")) { if (this.lent && box !== this.lent.box) this.unlend(true); if (this.on && !this.lentFlat && box?.isConnected) { this.lentFlat = true; this.lentSay(); } return false; }
    clearTimeout(this.lentT); this.lentT = 0; const L = this.lent; this.css(); box.classList.add("b3d-in");
    if (!L) { this.leaving?.(); const v = this.board; this.board?.finish?.(); this.lent = { since: performance.now(), was: this.shown, view: this.shown && v ? { ...v.view } : null, up: false }; this.lent.wait = setInterval(() => this.lentLook(), 120); }
    if ((this.lent.of?.g || null) !== (of?.g || null)) { this.lent.up = false; this.lent.since = performance.now(); /* another board: its own time to appear, also when you thought long about the one before */ } Object.assign(this.lent, { box, w, h, of, sig: "" }); this.lentPut(); return true;
  }
  /** Before the box is measured: with 3D it gets the size it has there. */
  room4(box) { box.classList.toggle("b3d-in", !!(this.on && !this.dead && !this.gaveUp && !this.bare && !this.lentFlat)); }
  /** The canvas goes into the box, at its size. */
  lentPut() {
    const L = this.lent, v = this.board, c = this.canvas; if (!L) return; const note = L.box.querySelector(".b3d-lw");
    if (!v || !c || (this.style != null && this.style !== styleOf(L.of?.g || this.g)) || v.ready === false) { if (!note) { const n = document.createElement("div"); n.className = "b3d-lw"; n.setAttribute("role", "status"); n.setAttribute("data-i18n-skip", ""); n.textContent = tt("Loading the 3D board\u2026"); L.box.querySelector("canvas:not(#board3d)").after(n); } if (!v || !c) return; }
    if (c.parentElement !== L.box) { this.grown = null; c.removeAttribute("style"); L.box.querySelector("canvas").after(c); this.room(); L.sig = ""; }
  }
  /** Shows the position the review stands on, as soon as the board has its land. */
  lentLook() {
    const L = this.lent, g = L?.of?.g || this.g; if (!L) return; if (!L.box.isConnected) { this.unlend(); return; } if (document.hidden) { L.since = performance.now(); return; }
    if (!L.up && performance.now() - L.since > (this.always || window.__hold ? 2e5 : LENT_MS)) { this.lentBack(); return; }
    if (this.loading) return; if (this.board && this.style !== styleOf(g)) { this.drop(); } if (!this.board) { this.load().then(() => { if (this.lent) this.lentLook(); }); return; }
    this.lentPut(); const v = this.board, r = L.box.getBoundingClientRect(), size = `${Math.round(r.width)}x${Math.round(r.height)}|${this.lentOverlay().map((q) => q.map((n) => Math.round(n / 6))).join(";")}`;
    try {
      const N = L.box.closest(".rv-show") ? g._rvNear : null, near = N ? `${N.x}|${N.y}|${N.px}` : "", sig = this.mod.boardSig(g), first = L.sig === ""; let moved = sig !== L.sig || size !== L.size || near !== L.near; if (moved) { L.sig = sig; this.sig = sig; this.markKey = null; v.steep?.(false); v.spots?.(null); v.light?.([]); v.toss?.clear?.(); v.set(this.mod.position(g), 0); v.finish?.(); if (size !== L.size || first) { L.size = size; v.resize(); L.box.querySelector(".rs-marks, .gs-rp-glow")?.setAttribute("viewBox", `0 0 ${Math.round(r.width)} ${Math.round(r.height)}`); } v.home(true); L.near = near; }
      if (N && v.ppu < N.px - 0.5 && v.ready !== false) { const [x, z] = this.mod.toBoard(g, N.x, N.y); Object.assign(v.view, { d: v.view.d * v.ppu / N.px, x, z }); v.zoomed(); moved = true; } /* Show: close to the marks, tilted as ever; again when the board, just made, went back to its first view */
      if (v.ready === false) { if (L.up) L.since = performance.now(); L.up = false; this.canvas.style.visibility = "hidden"; this.lentPut(); if (v.running) v.stop(); /* nothing to draw before there is land; ready starts it */ return; } L.box.querySelector(".b3d-lw")?.remove(); if (!v.running) v.start(); if (moved || !L.up) { this.canvas.paintNow?.(); L.up = true; this.canvas.style.visibility = ""; this.canvas.classList.add("on"); if (L.of) L.of.up?.(); else g._rpMarks?.(); }
    } catch (e) { console.warn("[3D board]", e); this.lentBack(); }
  }
  /** 3D is not to be had here: the drawn board, for as long as this review or replay is open. */
  lentBack(quiet) { this.lentFlat = true; const g = this.g, of = this.lent?.of; this.unlend(true); of?.up?.(); if (!quiet) this.lentSay(); g.boardRenderer?.resync?.(); g.boardRenderer?.invalidateStatic?.(); g.boardRenderer?.requestDraw?.(); g._rpMarks?.(); if (g._rvBoardKey) g._rvReboard?.(); }
  /** Never a silent change of style: one short line. */
  lentSay() { if (!document.getElementById("b3dNote")) this.note(tt("3D did not work here, so this board is drawn.")); }
  /** The step is over. The next one comes in the same breath: only when none does the board go home. */
  lentOver() { if (!this.lent && !this.lentFlat) return; clearTimeout(this.lentT); this.lentT = setTimeout(() => { if (this.g._replay) return; this.unlend(); this.lentFlat = false; }, 0); }
  unlend() {
    const L = this.lent, g = this.g, v = this.board, c = this.canvas; if (!L) return; clearInterval(L.wait); this.lent = null; if (!L.box.matches(".gs-intro")) L.box.classList.remove("b3d-in"); /* "wins" fades away: not with the drawn board in it at the last moment */ L.box.querySelector(".b3d-lw")?.remove(); if (L.of) { this.drop(); if (!this.shown) this.seen = false; this.since = null; this.look(); return; } /* that was another island: the one of the game you play is made again when you are back there */ if (!v || !c) return;
    v.stop(); g.canvas.after(c); c.removeAttribute("style"); if (!this.shown) { c.classList.remove("on"); c.style.visibility = "hidden"; } this.spread(); if (g._replay) { this.sig = ""; return; }
    try { this.sig = this.mod.boardSig(g); v.set(this.mod.position(g), 0); v.finish?.(); v.resize(); v.home(true); if (L.view && this.shown) { Object.assign(v.view, L.view); v.zoomed(); } if (this.shown) this.canvas.paintNow?.(); } catch (e) { this.sig = ""; } this.room(); this.look();
  }
  /** World units of the game to px in the box, and how large a tile (its side) is there. Null: the drawn board is up, with the game's own view. */
  lentAt(p) { const L = this.lent; if (!L?.up || !this.board) return null; const [a, b] = this.mod.toBoard(L.of?.g || this.g, p.x, p.y); return this.board.project(a, this.board._.TOP, b); }
  /** The other way round: a point of the page to world units. */
  lentFrom(X, Y) { const L = this.lent; if (!L?.up || !this.board) return null; const r = this.canvas.getBoundingClientRect(), q = this.board.ground(X - r.left, Y - r.top); return q && this.mod.fromBoard(L.of?.g || this.g, ...q); }
  get lentScale() { return this.lent?.up && this.board ? this.board.ppu / (this.lent.of?.g || this.g).geometry.hexSize : null; }
  /** What the 3D board keeps free in the box: the row with the chances and Play above, the switch A / B below. The same for every step, so the island stands still. */
  lentPads() { const L = this.lent, rs = L.box.matches(".rs-board"), out = this.style === "table"; if (L.box.matches(".pz-board")) return { x: out ? 5 : 7, top: out ? 8 : 18, bottom: out ? 20 : 14 /* the cards of the harbours below are the nearest, so the largest */, keep: [], whole: true, full: true, under: [], moonAt: null }; /* a puzzle: the land as large as its frame allows */ /* its harbour signs stand out beside the land, on every side */ return { x: out ? 20 : 6, top: rs ? (out ? 74 : 52) : out ? 26 : 10, bottom: rs ? (out ? 92 : 66) : out ? 26 : 10, keep: [], whole: true /* no sign off the screen */, under: this.lentOverlay(), moonAt: null }; }
  /** What lies over the box: the chances, Play and the switch, in px of the box. The harbour signs keep off them. */
  lentOverlay() { const b = this.lent.box, R = b.getBoundingClientRect(); return [...b.querySelectorAll(".rs-wc > *, .rs-pbp, .rs-tog")].map((e) => e.getBoundingClientRect()).filter((q) => q.width && q.height).map((q) => [q.left - R.left - 4, q.top - R.top - 3, q.right - R.left + 4, q.bottom - R.top + 3]); }
  choice(on) {
    if (this.lent) this.lentBack(true);
    if (this.dead) setTimeout(() => document.dispatchEvent(new CustomEvent("colonist:board3d")), 0);
    if (on) { put(USED, "1"); if (document.body?.dataset?.gameReady && !(this.g.onboardingHold || this.g.home?.open)) { this.gen2 = this.g.gameGen; this.seen = true; } /* chosen in a game: its flat board has been in sight, so no sea */ }
    if (on && this.board && this.style !== styleOf(this.g)) this.drop(); this.on = on; this.dead = ""; this.hold = null; this.fails = 0; this.gaveUp = false; clearInterval(this.timer); clearTimeout(this.again);
    if (!on) { if (this.shown && !this.covered()) this.flat(DOWN_MS, () => { if (!this.on) this.drop(); }); else this.drop(); this.veil(); return; }
    if (!this.wired) { this.wired = true; const down = (n) => (e) => { if (e.target === this.g.canvas) this.press = { on: n, at: performance.now() }; }; window.addEventListener("pointerdown", down(true), true); window.addEventListener("click", () => { this.clickAt = performance.now(); }, true); ["pointerup", "pointercancel"].forEach((k) => window.addEventListener(k, () => { if (this.press) this.press = { on: false, at: performance.now() }; }, true)); document.addEventListener("visibilitychange", () => { if (document.hidden) this.wasAway = true; if (!document.hidden) this.retry(); this.sync(); }); window.addEventListener("online", () => { this.tried = this.bare = false;  if (this.dead && this.net) { this.fails = 0; if (this.gaveUp) { this.gaveUp = false; clearInterval(this.timer); this.timer = setInterval(() => this.look(), 350); } } this.retry(); }); document.addEventListener("colonist:palette", () => { this.night(); this.sync(); }); onLang(() => this.words()); }
    this.gen0 = this.g.gameGen; this.timer = setInterval(() => this.look(), 350); this.tried = this.bare = false; // w93 index.html fetches the files with the page; prepare() builds the board behind the start screen
    if (!webglOk()) { this.fail(tt("3D does not work on this phone or browser. The board stays flat.")); return; }
    this.veil(); this.sync();
  }
  /** w92 the seasonal look was switched: the island is built again with (or without) it, at once. */
  seasonChanged() { if (!this.on || this.dead || !this.board) return; this.drop(); this.look(); }
  /** The game changed something: look at it after the game's own work is done. */
  sync() { if (!this.on) this.words(); const r = this.g.highlightRoll; if (this.on && r) this.due = r; /* Classic forgets it after two seconds */ if (!this.on || this.dead || this.queued) return; this.queued = true; setTimeout(() => { this.queued = false; this.look(); }, 30); }
  /** Something else (Home, a sheet, a review) lies over the board. */
  covered() { const w = document.getElementById("boardWrap"); if (!w || document.hidden) return true; const r = w.getBoundingClientRect(); if (r.width < 40 || r.height < 40) return true; return ![[0.5, 0.35], [0.3, 0.55], [0.7, 0.55]].some(([a, b]) => { const e = document.elementFromPoint(r.left + r.width * a, r.top + r.height * b); return e && w.contains(e); }); }
  /** The small drawn maps (review, lessons, the daily card) take the colours of the board you chose: html[data-land], see post.css. */
  land() { const d = document.documentElement.dataset, k = !this.on || this.dead || this.gaveUp ? "" : board3dTable() ? "table" : get(ISLAND) === "live" ? "" : "world"; if ((d.land || "") !== k) { if (k) d.land = k; else delete d.land; } }
  look() {
    this.land();
    if (this.lent) { this.lentLook(); return; }
    const g = this.g; if (this.on && this.dead && g.gameGen !== this.gen0) { this.gen0 = g.gameGen; this.retry(); return; }
    if (this.on) this.waiting(); this.veil(); if (!this.shown) this.words();
    if (!this.on || this.dead || !g.geometry || !g.players?.length) return;
    const n7 = g.rollHistory?.[7] || 0, seven = this.n7?.gen === g.gameGen && n7 > this.n7.n; this.n7 = { gen: g.gameGen, n: n7 }; if (seven) this.due7 = { turn: `${g.gameGen}:${g.turnSerial}`, at: Date.now() }; // kept until 3D is in sight: your own 7 first brings the flat board
    if (this.covered()) { this.leaving?.(); this.seenAt = Date.now(); this.board?.stop(); this.prepare(); return; } this.lentFlat = false; /* back at the game: the next review or puzzle tries 3D again */
    const now = performance.now(), turn = `${g.gameGen}:${g.turnSerial}`, must = needsFlat(g); if (this.hold && (this.hold.turn ? this.hold.turn !== turn : this.hold.gen !== g.gameGen)) this.hold = null; if (this.hold?.built != null && this.hold.built !== this.pieces()) this.hold = null;
    if (must || this.hold) { this.flatAt = now; if (this.shown) { this.flat(AUTO_MS); if (must && !get(NOTE)) this.pickNote = true; } this.words(); return; }
    if (!this.shown && this.flatAt && now - this.flatAt < BACK_MS) return; // let the piece land first
    if (!this.shown && this.press && (this.press.on || now - this.press.at < 400)) return; // never swap the boards under a finger
    const back = !this.shown; this.show(); this.marks(); this.ana(); this.glow(); this.lieDice(); if (this.due7 && this.shown) { const q = this.due7; this.due7 = null; if (q.turn === turn || (q.turn.startsWith(`${g.gameGen}:`) && Date.now() - q.at < 15000)) this.board.seven(back ? LOOK_S : 0); } if (g.winner && this.won !== g.gameGen && this.shown) { this.won = g.gameGen; this.board.salvo?.(); } // w106 on New Year's Eve a salvo when someone wins
  }
  /** The legal spots, and the one that waits for Place. */
  // ── w111 Analysis on the 3D board: the page's own marks (candidates, scores, routes, letters) are drawn on a clear sheet right over it, at the places where the 3D board has them ──
  /** While there is something to show: looks at every picture whether the board turned or the step changed. */
  ana() {
    if (this.anaRaf || !this.shown || !this.g._analysisShown?.()) return;
    const go = () => { this.anaRaf = 0; const d = this.shown && this.board?.ready !== false && !this.lent ? this.g._analysisShown?.() : null; if (!d) { this.sheet?.remove(); this.sheet = this.anaKey = null; this.anaRoom(); return; } this.anaRoom(); this.anaDraw(d); this.anaRaf = requestAnimationFrame(go); }; go();
  }
  anaDraw(d) {
    const g = this.g, v = this.board, c = this.canvas, sv = g.analysis?.stepView, w = c.offsetWidth, h = c.offsetHeight, V = v.view, now = performance.now(), cam = `${V.yaw.toFixed(4)},${V.el.toFixed(4)},${V.d.toFixed(3)},${V.x.toFixed(3)},${V.z.toFixed(3)},${w}x${h},${this.sig}`, what = sv ? `${sv.cur}|${sv.sel}` : g.analysis?.last;
    if (this.anaKey && this.anaKey[0] === cam && this.anaKey[1] === what && this.anaKey[2] === sv && now - this.anaKey[3] < 400) return; this.anaKey = [cam, what, sv, now];
    let s = this.sheet; if (!s || s.previousElementSibling !== c) { s?.remove(); s = this.sheet = document.createElement("canvas"); s.id = "b3dAna"; s.setAttribute("aria-hidden", "true"); c.after(s); }
    const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(w * dpr), H = Math.round(h * dpr); if (s.width !== W || s.height !== H) { s.width = W; s.height = H; } s.style.cssText = `left:${c.offsetLeft}px;top:${c.offsetTop}px;width:${w}px;height:${h}px`;
    const G = g.geometry, at = (p) => { const [a, b] = this.mod.toBoard(g, p.x, p.y), q = v.project(a, v._.TOP, b); return { x: q[0], y: q[1] }; }, flat = { hexSize: v.ppu, edges: G.edges, nodes: G.nodes.map((n) => ({ ...n, ...at(n) })), hexes: G.hexes.map((q) => ({ ...q, center: at(q.center), corners: (q.corners || []).map(at) })) };
    const x = s.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h); Object.create(g, { geometry: { value: flat }, view: { value: { scale: 1 } } }).drawAnalysisOverlay(x, d);
  }
  /** Step through: the whole island stands above the card with the step, for every step at the same place (the highest card counts). */
  anaRoom() {
    const g = this.g, on = !!(this.shown && g.analysis?.on && g.analysis.stepView), r = on ? document.getElementById("aiPanel")?.getBoundingClientRect() : null, w = r ? document.getElementById("boardWrap").getBoundingClientRect() : null, was = this.anaLow ?? null;
    const top = r ? g._aiStepTop() : 0; // the tallest the card can get: the island does not move from one step to the next
    const low = !on ? null : r?.height && w.height ? Math.min(was ?? 1e9, Math.max(w.top + 170, top) - 8) : was; if (low === was || (low != null && was != null && was - low < 3)) return; /* a rounding is no reason to move */ this.anaLow = low; if (this.board && this.shown) { this.board.resize(); this.board.home(); }
  }
  marks() {
    if (!this.shown) return; const g = this.g, s = picking(g), c = s && g.confirmBuild, rob = g._stealSpots?.() || null, up = rob ? rob.spots.filter((q) => q.node != null && (rob.sel == null || rob.sel === q.owner)).map((q) => q.node) : s?.cities || [], key = s || rob ? `${this.sig.length}|${g.currentPlayer.id}|${s?.nodes}|${up}|${s?.edges}|${s?.hexes}|${s?.lift}|${rob ? "rob" + rob.hexId : c ? c.type + c.id : ""}` : ""; /* the robber: the tile, and rings round whom you can rob there */ if (key !== this.markKey) { this.markKey = key; if (!s) this.board.away?.(); this.board.spots?.((s || rob) && { nodes: s?.nodes || [], cities: up, tints: rob ? Object.fromEntries(rob.spots.filter((q) => q.node != null).map((q) => [q.node, this.mod.seatColor(g, g.players[q.owner])])) : null, at: rob ? rob.spots.filter((q) => q.node == null && (rob.sel == null || rob.sel === q.owner)).map((q) => ({ x: q.x, y: q.y, tint: this.mod.seatColor(g, g.players[q.owner]) })).map((q) => { const [x, z] = this.mod.toBoard(g, q.x, q.y); return { x, z, tint: q.tint }; }) : (s?.lift || []).map((id) => { const [a, b] = g.geometry.edges[id].nodes.map((i) => g.geometry.nodes[i]), [x, z] = this.mod.toBoard(g, (a.x + b.x) / 2, (a.y + b.y) / 2); return { x, z }; }), edges: s?.edges || [], hexes: s?.hexes || null, color: rob ? "#E0A100" : this.mod.seatColor(g, g.currentPlayer), chosen: rob ? { hex: true, id: rob.hexId } : c ? { edge: c.type === "road" || c.type === "ship", hex: false, id: c.id } : null }); }
    this.nums(); this.above(c); this.okay(c && !g.isMobileLayout && !(c.type === "robber" && c.victim == null && g._stealVictims(c.id, g.currentPlayer).length > 1) ? c : null); // (with several to steal from, first choose whom)
  }
  /** The harbour signs as they stand in the picture now: middle and half size, px. */
  signBoxes() { const B = this.board; return B?.table ? (B.table.signs || []).map((l) => { const c = l.map((q) => B.project(...q)), X = c.map((q) => q[0]), Y = c.map((q) => q[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y); return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: (x1 - x0) / 2, h: (y1 - y0) / 2 }; }) : (B?.life?.signs || []).map((q) => { const c = B.project(q.x, 0.3, q.z), h = Math.max(7.4, Math.min(17, 0.19 * B.ppu)); return { x: c[0], y: c[1], w: h * (q.type === "any" ? 1.8 : 2.55), h }; }); }
  /** w111 "Settlement or move ship": the number of each choice stands at its place on the island, as on the drawn board, with a ring round the ship that would sail. */
  nums() {
    const g = this.g, pv = g._seaPreview, on = pv?.numbered && pv.items?.length; if (this.numsOf === (on ? pv : null)) return; this.numsOf = on ? pv : null; this.numEls?.forEach(([e]) => e.remove()); this.numEls = null; if (!on) return;
    const G = g.geometry, make = (it, ring) => { const e = document.createElement("span"); e.className = `b3d-num${ring ? " ring" : ""}`; e.setAttribute("aria-hidden", "true"); e.setAttribute("data-i18n-skip", ""); if (!ring) e.textContent = it.n; this.canvas.after(e); return [e, it, ring]; };
    this.numEls = pv.items.flatMap((it) => (it.type === "move" ? [make(it, true), make(it)] : [make(it)]));
    // beside its place, off the numbers of the tiles, off each other and off the ring; looked at again a few times a second, for the island may turn
    const TAG = [[20, 16], [-22, -20], [22, -18], [-20, 18], [0, -27], [0, 27], [29, 0], [-29, 0], [27, 27], [-27, -27], [27, -27], [-27, 27]], spot = (it) => { const n = it.type === "settlement" || it.type === "city", [a, b] = n ? [G.nodes[it.id], G.nodes[it.id]] : G.edges[it.id].nodes.map((i) => G.nodes[i]); return g.worldToScreen((a.x + b.x) / 2, (a.y + b.y) / 2); }; let last = -1e9, discs = []; const side = new Map();
    const sides = () => { const nums = G.hexes.filter((h) => h.number && h.resource !== "sea" && h.resource !== "fog").map((h) => g.worldToScreen(h.center.x, h.center.y)), signs = this.signBoxes(), at = pv.items.map((it) => ({ it, ...spot(it) })), laid = []; discs = nums; at.forEach(({ it, x, y }) => { const list = it.type === "move" || it.type === "ship" ? [TAG[1], TAG[0], ...TAG.slice(2)] : TAG, cost = ([dx, dy]) => { const X = x + dx, Y = y + dy, near = (q, r) => Math.max(0, r - Math.hypot(q.x - X, q.y - Y)); return nums.reduce((s, q) => s + near(q, 23) * 3, 0) + signs.reduce((s, q) => s + Math.max(0, 11 - Math.hypot(Math.max(0, Math.abs(X - q.x) - q.w), Math.max(0, Math.abs(Y - q.y) - q.h))) * 1.2, 0) + laid.reduce((s, q) => s + near(q, 24) * 5, 0) + at.reduce((s, q) => s + (q.it === it ? 0 : near(q, q.it.type === "move" ? 28 : 20) * 2), 0) + Math.max(0, Math.hypot(dx, dy) - 30) * 0.2; }, k = list.map(cost), low = Math.min(...k), was = side.get(it), d = was && cost(was) <= low + 3 ? was : list[k.indexOf(low)]; side.set(it, d); laid.push({ x: x + d[0], y: y + d[1] }); }); };
    const put_ = () => { if (this.numsOf !== pv) return; if (!this.shown || g._seaPreview !== pv) { this.numsOf = null; this.numEls?.forEach(([e]) => e.remove()); this.numEls = null; return; }
      const now = performance.now(); if (now - last > 250) { last = now; sides(); } this.numEls.forEach(([e, it, ring]) => { const q = spot(it), d = side.get(it), x = q.x + (ring ? -18 : d[0] - 10), y = q.y + (ring ? -18 : d[1] - 10); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (ring) { const m = discs.filter((n) => Math.hypot(n.x - q.x, n.y - q.y) < 30).map((n) => `radial-gradient(circle at ${(n.x - x).toFixed(1)}px ${(n.y - y).toFixed(1)}px, transparent 10.5px, #000 11.5px)`).join(", "); if (e.style.maskImage !== m) { e.style.maskImage = m; e.style.maskComposite = "intersect"; } } /* it goes behind the number of a tile */ else if (it.type !== "move") { const far = Math.hypot(d[0], d[1]); e.classList.toggle("far", far > 30); if (far > 30) { e.style.setProperty("--fl", `${far.toFixed(0)}px`); e.style.setProperty("--fa", `${Math.atan2(-d[1], -d[0]).toFixed(3)}rad`); } } /* a line to its place */ }); requestAnimationFrame(put_); }; put_();
  }
  /** Where a card of w x h (px of the page) covers no land and none of the places it is about, as near to its spot (sx, sy) as can be; null: nowhere. It may lie over the buttons for a moment, rather not over the players or your cards. */
  offLand(w, h, sx, sy, items) {
    const g = this.g, G = g.geometry, R = g.canvas.getBoundingClientRect() /* the board's own corner: the picture of the table is larger than the board */, px = (x, y) => { const q = g.worldToScreen(x, y); return [R.left + q.x, R.top + q.y]; }, land = G.hexes.filter((q) => q.resource !== "sea").map((q) => { const [x, y] = px(q.center.x, q.center.y), [a, b] = px(q.center.x + G.hexSize, q.center.y); return [x, y, Math.hypot(a - x, b - y) * 0.95]; });
    const spots = (items || []).map((it) => { const l = it.type === "settlement" || it.type === "city" ? [G.nodes[it.id]] : G.edges[it.id].nodes.map((i) => G.nodes[i]); return px(l.reduce((s, q) => s + q.x, 0) / l.length, l.reduce((s, q) => s + q.y, 0) / l.length); }), box = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((q) => q.width && q.height), keep = box("#playerStrip, #dock");
    const over = (x, y, q, m = 0) => Math.max(0, Math.min(x + w + m, q.right) - Math.max(x - m, q.left)) * Math.max(0, Math.min(y + h + m, q.bottom) - Math.max(y - m, q.top)), xs = [...new Set([sx - w / 2, 8, innerWidth - w - 8, (innerWidth - w) / 2].map((x) => Math.round(Math.max(8, Math.min(innerWidth - w - 8, x)))))]; let best = null;
    for (const x of xs) for (let y = 8; y <= innerHeight - h - 8; y += 6) {
      let c = Math.hypot(x + w / 2 - sx, y + h / 2 - sy) * 0.3 + keep.reduce((s, q) => s + over(x, y, q) / 40, 0); if (best && c >= best.c) continue;
      spots.forEach(([a, b]) => { if (a > x - 24 && a < x + w + 24 && b > y - 24 && b < y + h + 24) c += 600; });
      land.forEach(([a, b, r]) => { const d = Math.hypot(a - Math.max(x, Math.min(a, x + w)), b - Math.max(y, Math.min(b, y + h))); if (d < r) c += 40 + (1 - d / r) * 160; });
      if (!best || c < best.c) best = { x, y, c };
    }
    return best && [best.x, Math.round(best.y)];
  }
  /** On a phone the sheet "Steal from" may lie over the tile you chose: the island slides up. */
  above(c) {
    if (!c || c.type !== "robber" || !this.g.isMobileLayout) { this.board.lower?.(); return; } if (this.board.lifted) return;
    const e = document.getElementById("dockPicker"), r = e && !e.hidden ? e.getBoundingClientRect() : null, R = this.canvas.getBoundingClientRect(); if (r?.height && r.width > R.width * 0.6 /* not the buttons beside the board of a phone on its side */ && r.top > R.top + 120 && r.top < R.bottom) this.board.lift?.(c.id, r.top - R.top);
  }
  /** On a computer the chosen spot gets its tick beside it, as on the flat board (a phone has Place in the bar below). */
  okay(c) {
    if (!c) { this.tick?.remove(); this.tick = null; return; } let b = this.tick; if (!b) { b = this.tick = document.createElement("button"); b.type = "button"; b.id = "b3dOk"; b.className = "btn primary"; b.textContent = "\u2713"; b.setAttribute("aria-label", tt("Place")); b.addEventListener("click", () => { this.g._confirmViaIcon(); this.look(); }); this.canvas.after(b); }
    // beside the spot, above it if that is free: never over another spot you may mean (the village at the top end of a road), nor under a text or button of the page
    if (b.dataset.at === c.type + c.id) return; b.dataset.at = c.type + c.id; const g = this.g, G = g.geometry, S = c.type === "robber" ? null : g.api.spots(g.currentPlayer.id, { free: g.freeRoadsRemaining > 0 }), near = !S ? [] : [...[...S.settlement, ...S.city].map((id) => G.nodes[id]), ...[...S.road].map((id) => { const [a, d] = G.edges[id].nodes.map((n) => G.nodes[n]); return { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 }; })];
    const D = [[0, -44], [44, 0], [-44, 0], [0, 44], [33, -33], [-33, -33], [33, 33], [-33, 33], [62, 0], [-62, 0], [0, -62], [0, 62]]; let side = 0, last = -1e9;
    const cost = (q, [dx, dy], R, over, l) => { const x = q.x + dx, y = q.y + dy; return x < 24 || y < 24 || x > R.width - 24 || y > R.height - 24 || over.some((r) => x + 24 > r.left - R.left && x - 24 < r.right - R.left && y + 24 > r.top - R.top && y - 24 < r.bottom - R.top) ? 100 : l.filter((o) => Math.hypot(o.x - x, o.y - y) < 36).length; };
    const at = () => {
      if (this.tick !== b || !this.shown || b.dataset.at !== c.type + c.id) return; const p = g.getBuildPosition(c), q = g.worldToScreen(p.x, p.y), now = performance.now();
      if (now - last > 200) { last = now; const R = g.canvas.getBoundingClientRect(), over = [...document.querySelectorAll("#turnBanner, #boardWrap .dice-tray, #undoToast, #boardWrap .board-tools .btn, #boardWrap .sh-toast")].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height), l = near.map((n) => g.worldToScreen(n.x, n.y)), k = D.map((d) => cost(q, d, R, over, l)), low = Math.min(...k); if (k[side] > low) side = k.indexOf(low); }
      b.style.transform = `translate(${Math.round(q.x + D[side][0] - 22)}px,${Math.round(q.y + D[side][1] - 22)}px)`; requestAnimationFrame(at);
    }; at();
  }
  /** The tiles that pay light up for as long as they do on the flat board. */
  glow() { const g = this.g, r = g.highlightRoll || this.due; if (!this.shown || !r?.number || r === this.roll) return; this.roll = r; this.board.light(g.geometry.hexes.filter((h) => h.number === r.number && h.id !== g.robberHexId && h.resource !== "fog").map((h) => h.id), this.age(r)); }
  /** How much of the light is over: none of it when 3D was in sight as the dice fell, however late this look comes on a busy phone. */
  age(r) { const a = Math.max(0, Date.now() - r.startTime); return r.startTime >= (this.seenAt || 0) && a < 6000 ? 0 : a; }
  pieces() { return this.g.geometry.nodes.filter((n) => n.structure).length + this.g.geometry.nodes.filter((n) => n.structure === "city").length + this.g.geometry.edges.filter((e) => e.owner != null).length; }
  /** w93 A game opens (or goes on) in 3D: until the 3D board is there you see the calm sea with one line, not the flat board first. It never holds you up: after WAIT_MS
   *  (PICK_MS when you have to pick a spot, RUSH_MS in Rush), at an error, without internet or WebGL, and wherever the flat board is the board to use, that one is there at once. */
  veil() {
    const g = this.g, w = document.getElementById("boardWrap"), home = !!(g.onboardingHold || g.home?.open), now = performance.now(); if (!w) return;
    if (this.gen2 !== g.gameGen) { this.gen2 = g.gameGen; this.seen = false; this.since = null; } /* once you have seen the flat board of a game, that game never shows the sea again */ if (home) { this.homeAt = now; this.since = null; }
    let up = this.on && !this.dead && !this.fails && !this.bare && !this.shown && !this.seen && !this.hold && !needsFlat(g);
    if (up && !home && !document.hidden) { this.since ??= now - (this.clickAt ?? -1e9) < 9000 ? this.clickAt : now - (this.homeAt || 0) < 9000 ? this.homeAt : now; /* from the tap that opened the game: what the game itself needs to start counts too */ const left = this.since + (g.isRush?.() ? RUSH_MS : forced(g) ? PICK_MS : WAIT_MS) - now; if (left <= 0) { if (!this.board || this.board.ready === false /* the world has no land yet */) up = false; /* (built: this same look shows it) */ } else { clearTimeout(this.lift); this.lift = setTimeout(() => this.look(), left); } }
    if (!up && !home && !this.shown) this.seen = true; // the flat board has been in sight: from here on 3D comes in later, as it always did
    if (up === !!this.veiled) return; this.veiled = up; clearTimeout(this.lift); this.css();
    if (up) { if (!this.wait) { this.wait = document.createElement("div"); this.wait.id = "b3dWait"; this.wait.setAttribute("role", "status"); this.wait.setAttribute("data-i18n-skip", ""); this.wait.append((this.waitT = document.createElement("span"))); } this.waitT.textContent = tt("Loading the 3D board\u2026"); g.canvas.before?.(this.wait); w.classList.add("b3d-wait"); return; }
    if (!this.shown) this.unveil(); // (else enter() does, when the 3D picture lies over it)
  }
  unveil() { if (this.veiled) return; document.getElementById("boardWrap")?.classList.remove("b3d-wait"); this.wait?.remove(); if (!this.shown) this.g.requestBoardDraw?.(); }
  css() { if (document.getElementById("b3dCss")) return; const s = document.createElement("style"); s.id = "b3dCss"; s.textContent = CSS; document.head.appendChild(s); }
  /** w93 While the start screen lies over the board: build the 3D board, the island that is there and its first picture, each in a quiet moment. Opening a game then only has to show it. */
  async prepare() {
    if (this.board || this.loading || this.tried || !document.body?.dataset.gameReady || document.getElementById("splash") || document.hidden) return; this.tried = true;
    const quiet = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1000 }) : setTimeout(r, 80))), still = () => this.on && this.board && !this.lent /* a puzzle or review that came meanwhile has the board: never the island of your game in it */ && !this.shown && !this.dead && this.covered();
    await quiet(); if (!this.on || this.dead || this.board || this.loading) return; await this.load(true); if (this.lent) { this.tried = false; return; } if (!this.covered()) { this.look(); return; }
    try { await quiet(); if (!still()) return; const sig = this.mod.boardSig(this.g); this.board.set(this.mod.position(this.g), 0); this.sig = sig; await quiet(); if (still()) { this.spread(); this.board.resize(); if (this.board.ready !== false) this.canvas.paintNow?.(); } } catch (e) { console.warn("[3D board]", e); this.sig = ""; /* the game itself tries again, and says so if it fails */ }
  }
  /** The code and an empty 3D board. early: nobody waits for it yet, so a failure is not told; opening a game tries again. */
  async load(early) {
    this.loading = true; let loaded = false; const gen = (this.gen = (this.gen || 0) + 1);
    try {
      const [mod] = await Promise.all([import("./board3d/adapter.js"), Promise.race([document.fonts?.load("700 100px Outfit", "0123456789:"), new Promise((r) => setTimeout(r, 1200))]).catch(() => 0)]), style = styleOf(this.lent?.of?.g || this.g), kit = style === "table" ? await this.kit() : null; if (gen !== this.gen || !this.on) return;
      this.mod = mod; loaded = true; this.bare = false; this.style = style; this.dom(); this.canvas.style.visibility = "hidden";
      const g = this.g, past = mod.recall(get(paceKey(kit))), onPace = (level, n, ratio) => put(paceKey(kit), mod.keep(level, n, ratio, past)); this.board = mod.createBoard3D(this.canvas, { calm: motionReduced, pad: () => this.pads(), diceAvoid: () => this.avoid(), avoid: () => document.querySelectorAll("#boardWrap .board-tools .btn"), openTop: () => document.getElementById("boardWrap").getBoundingClientRect().top, tempo: (who) => this.tempo(who), style, level: past.level, past, onPace, ...(kit ? { kit: kit.mod, tiles: kit.tiles, level: tableLevel(past), avoid: () => this.avoid() } : {}), onReady: () => { if (this.style === "world" && this.madeAt && !this.wasAway) put(WORLD_TOOK, `${Math.round(performance.now() - this.madeAt)} ${past.level}`); this.madeAt = this.waited = 0; this.sync(); }, onTap: (p) => this.tap(p), swing: this.always ? "always" : "", onSlow: () => { if (get(ISLAND) === "world" || !this.plainer(14)) this.slow(); }, onLost: () => this.fail(tt("The 3D board stopped. The drawn board is back."), true) }); this.night(); this.sig = ""; this.madeAt = this.lastWait = performance.now(); this.waited = 0; this.wasAway = false;
    } catch (e) { console.warn("[3D board]", e); if (early && this.covered()) { this.bare = !loaded; /* the files are not to be had: no sea to wait behind */ if (gen === this.gen) this.drop(); this.veil(); return; } this.fail(navigator.onLine === false ? tt("The 3D board is not on this phone yet. It needs the internet once.") : tt("The 3D board could not start. The board stays flat."), !loaded, !loaded); } finally { if (gen === this.gen) this.loading = false; }
  }
  /** How long building takes against your own at an easy pace: another player's about half, in Rush and at a fast bot speed always short. */
  tempo(who) { const g = this.g; if (g.isRush?.() || (g.botStepMs?.() ?? 999) < 750) return 0.33; const me = g.viewerId ?? 0, p = who ?? g._turnOwnerIndex?.() ?? me; return p === me ? 1 : 0.5; }
  async show() {
    if (this.loading) return; const g = this.g;
    if (!this.board) { await this.load(); if (this.board) this.look(); return; }
    if (this.style != null && this.style !== styleOf(g)) { this.drop(); this.look(); return; } // a new game on a map with the other look, or the other 3D theme
    this.board.steep?.(g.setupPhase && !g.sea);
    const now = performance.now(), wait = this.shown && now - this.last < 300; // Rush: many builds in a row share a rebuild
    const turn = g.setupPhase ? null : g._turnOwnerIndex?.() ?? g.currentPlayerIndex; if (turn !== this.turn) { this.turn = turn; if (turn != null) this.board.finish?.(); } // the turn went on: what was being built stands
    if (!wait) { const sig = this.mod.boardSig(g); if (sig !== this.sig) { try { this.markKey = null; this.board.set(this.mod.position(g), this.shown ? 0 : LOOK_S); } catch (e) { console.warn("[3D board]", e); this.fail(tt("The 3D board could not show this board. The board stays flat.")); return; } this.sig = sig; this.last = now; } }
    if (this.board.ready === false) { if (this.shown) this.flat(); this.waited += Math.min(1000, now - this.lastWait); this.lastWait = now; /* only the time you were looking */ if (get(ISLAND) !== "world" && this.waited > WORLD_WAIT) this.plainer(1); return; } // the world look makes its land first, in small pieces: you play on the flat board meanwhile
    if (!this.shown) {
      this.shown = true; this.fresh = !this.veiled; /* nothing to tap was in sight behind the sea */ this.upAt = now; this.seenAt = Date.now(); this.words(); const v = this.board, V = (x, y) => { const [a, b] = this.mod.toBoard(g, x, y), p = v.project(a, v._.TOP, b), o = this.origin; return { x: p[0] - o[0], y: p[1] - o[1] }; };
      g.worldToScreen = V; g.screenToWorld = (x, y) => { const p = v.ground(x + this.origin[0], y + this.origin[1]) || [0, 0]; return this.mod.fromBoard(g, ...p); }; g.resetViewTransform = () => v.home(); g.zoomBy = (k) => { v.view.d /= k; v.zoomed(); }; // while 3D shows, the page's own effects and buttons use this view
      const opens = this.veiled; if (!this.leaving) { this.spread(); v.resize(); } this.canvas.style.visibility = ""; g.boardLife?.clear(); this.words(); this.veil(); this.enter(opens || this.hand ? UP_MS : AUTO_MS); this.hand = false;
    }
    if (!this.board.running) this.board.start(); if (this.fails && now - this.upAt > 20000) this.fails = 0;
  }
  /** What only the table needs: its code and its painted tiles. */
  kit() { return (this.kit_ ||= import("./board3d/table.js").then(async (mod) => ({ mod, tiles: await mod.loadTiles("./assets/table3d/tiles.webp") })).catch((e) => { this.kit_ = null; throw e; })); }
  /** The table goes on behind the cards of the players and the bar below: its picture is as large as the whole page, the island's as large as the board. origin: where the board's own corner lies in it. */
  get origin() { return this.grown || [0, 0]; }
  spread() { if (this.lent) return; /* w111 the box has its own size */
    const el = document.getElementById("boardWrap"), app = this.table && this.g.isMobileLayout /* on a computer the bars beside the board are solid */ && document.getElementById("app"); if (!app || !this.canvas) { if (this.grown) { this.grown = null; this.canvas?.removeAttribute("style"); } return; } const w = el.getBoundingClientRect(), a = app.getBoundingClientRect(), s = this.canvas.style;
    const o = [w.left - a.left, w.top - a.top]; if (this.grown && Math.abs(o[0] - this.grown[0]) + Math.abs(o[1] - this.grown[1]) + Math.abs(a.width - this.grown[2]) + Math.abs(a.height - this.grown[3]) < 0.5) return; this.grown = [...o, a.width, a.height]; s.left = `${-o[0]}px`; s.top = `${-o[1]}px`; s.width = `${a.width}px`; s.height = `${a.height}px`;
  }
  /** Where no die may come to lie, in px of the 3D picture: cards, buttons, bars and the place of the chip with the total. */
  avoid() {
    const o = this.canvas.getBoundingClientRect(), d = this.dice(); return [...document.querySelectorAll("#playerStrip, #turnBanner, .tkrow, .topbar, .rail, #rushHud, #boardWrap .board-tools .btn, #resourceCardStrip, #handTotal, #dock")].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]).concat([[d[0] - o.left, d[1] - o.top, d[2] - o.left, d[3] - o.top]]);
  }
  /** Whose hand throws: 0 yours (or who holds the phone), then round the table 1 left, 2 across, 3 right. */
  throwSide(p) { const g = this.g, n = g.players.length, me = g._me?.()?.id ?? 0, k = p ? ((p.id - me) % n + n) % n : 0; return !p || p.isHuman || !k ? 0 : n === 2 ? 2 : k === 1 ? 1 : k === n - 1 ? 3 : 2; }
  /** The game rolled d1 and d2 and goes on in ms: two real dice show it, if the table is in sight and has room for them. True: then no other dice are needed. Never the other way round: nothing here decides or delays a thing. */
  throwDice(d1, d2, ms, still) {
    const snd = this.snd, toss = this.board?.toss, g = this.g; this.snd = null; clearTimeout(snd?.timer); let r = null; if (window.__colonistFlatDice && this.style !== "table") { snd?.play(); return false; } // (tests: the dice as they were before w112)
    try { if (this.shown && toss && !this.covered() && this.raftGame(toss)) r = toss.roll([d1, d2], g.rush ? null : this.throwSide(g.currentPlayer), ms, still); } catch (e) { console.warn("[3D board]", e); }
    if (r) this.rolledTill = performance.now() + ms + 600; if (!snd) return !!r;
    if (!r?.land) snd.play(); else { const t0 = performance.now(), gen = g.gameGen; setTimeout(() => { const left = ms - (performance.now() - t0); if (left > 60 && g.gameGen === gen && !g.winner) snd.play(left / 600); }, r.land); } // the clacks begin as the first die lands, and never once the game has gone on
    return !!r;
  }
  /** w112 On the island and the world: does this game throw its dice onto the raft? Decided once, at the first roll, and kept for the whole game: a map with no room for
   *  the raft at this size (Double, New Shores, Mist at 360) has the drawn dice landing in the chip on every roll, never the one now and the other then. The table: always. */
  raftGame(toss) { const g = this.g; if (this.style === "table") return true; if (this.raftFor?.gen !== g.gameGen) { try { toss.finish(0); } catch (_) { /* no throw: no raft */ } this.raftFor = { gen: g.gameGen, ok: !!toss.room }; } return this.raftFor.ok; }
  /** w112 ms a game tip waits so that it does not come up over the raft and its dice (0: show it now). Not with reduced motion or Fast, and never for prompts or errors (they do not ask). */
  tipWait() { const r = this.shown && this.board?._?.raft; if (!r || motionReduced() || this.g.fx?.fast) return 0; return r.goneIn(performance.now()); }
  /** The sound of the roll waits for the dice (throwDice comes in the same breath); if none come it plays at once. */
  holdSound(play) { if (!this.shown || !this.board?.toss) return false; this.snd = { play, timer: setTimeout(() => { this.snd = null; play(); }, 0) }; return true; }
  /** Between two rolls: the last roll lies on the table (also in a game you open again), and the next throw is prepared in idle moments. */
  lieDice() {
    const t = this.shown && this.board?.toss, g = this.g; if (!t || t.busy) return; const d = g.lastDice, n = g.players.length; t.prepare(this.throwSide(g.phase === "pre_roll" ? g.currentPlayer : g.players[((g.currentPlayer?.id ?? 0) + 1) % n])); if (performance.now() < (this.rolledTill || 0)) return;
    { const k = d && !g.rush ? `${g.gameGen}:${g.turnSerial}:${d.d1}${d.d2}` : "", was = this.said3; this.said3 = k; if (this.say && k && was != null && was !== k) this.say.textContent = `${d.d1 + d.d2}: ${g.lastDiceDisplay?.querySelector(".dl")?.textContent || ""}`; } // the same words as on the chip with the total; not in Rush, where it never stops
    if (this.style !== "table") return; // w112 on the island and the world the dice go a moment after the result; only the table keeps the last roll lying there
    if (!d) { if (t.two) t.clear(); } else if (!t.two || t.two[0] !== d.d1 || t.two[1] !== d.d2) t.lay([d.d1, d.d2]);
  }
  /** w95 The flat board as the 3D camera sees it from straight above: the same place, the same size. Null when nothing should swing. */
  pose() {
    const g = this.g, v = this.board, f = Object.getPrototypeOf(g)?.worldToScreen; if (!v?.above || !f || motionReduced() || document.hidden) return null;
    const R = g.canvas.getBoundingClientRect(), C = this.canvas.getBoundingClientRect(), k = R.width / g.boardWidth, h = g.geometry.hexes[0].center, at = (x, y) => { const p = f.call(g, x, y); return [R.left - C.left + p.x * k, R.top - C.top + p.y * k]; }, a = at(h.x, h.y), b = at(h.x + g.geometry.hexSize, h.y), u = b[0] - a[0]; if (!(u > 2)) return null;
    return v.above(...this.mod.toBoard(g, h.x, h.y), a[0], a[1], u);
  }
  /** 3D comes in: its first picture lies exactly on the flat board, fades in over it, and then the island stands up. The flat board (or the calm sea) stays until the 3D picture is really there. */
  enter(ms) {
    const g = this.g, v = this.board, c = this.canvas, id = (this.turnNo = (this.turnNo || 0) + 1), mine = () => this.turnNo === id && this.shown && this.board === v, over = () => { g.canvas.style.visibility = "hidden"; this.unveil(); };
    if (!v.swing) { c.classList.add("on"); this.room(); over(); return; } if (this.leaving) { this.leaving = null; v.swing({ ms }); over(); return; } // it was still lying down: up again from there
    const from = this.pose(); if (from) { this.fresh = false; v.swing({ from }); } let n = 0;
    const drawn = () => {
      if (!mine()) return; if ((v.since == null || (from && v.held && v.held < 4)) && (n += 1) < 900) { requestAnimationFrame(drawn); return; }
      const slow = v.lag > 50 && !this.always; if (from && slow) { v.release(0); this.fresh = !this.wait?.isConnected; } c.classList.add("on"); this.room(); if (from && !slow) setTimeout(() => { if (mine()) v.release(ms); }, FADE_MS / 3); /* it starts to move while the two pictures still blend */ setTimeout(() => { if (mine()) over(); }, FADE_MS);
    }; requestAnimationFrame(drawn);
  }
  /** The free part of the board, in px from its edges. The lines above and below it are kept for the whole game: a bar that comes, goes or grows never moves the island. */
  pads() {
    if (this.lent) return this.lentPads(); this.spread(); const [ox, oy, W, H] = this.origin, p = this.pads0(); if (!W) return p; const w = document.getElementById("boardWrap").getBoundingClientRect(), right = W - w.width - ox; // seen from the larger picture
    return { ...p, top: p.top + oy, bottom: p.bottom + H - w.height - oy, left: ox, right, keep: p.keep.map(([a, b, c, d]) => [a + ox, b + oy, c + ox, d + oy]), clear: p.under.slice(0, -1).map(([a, b, c, d]) => [a + ox, b + oy, c + ox, d + oy]) /* the buttons and the pill, not the corner of the dice: the table's own dice lie where there is room */, roof: oy + 6 /* the bars above the board */, middle: this.g.settings?.board === "isthmus", /* narrow: beside the buttons it would hang on the right with empty table on the left */ moonAt: null };
  }
  pads0() {
    const g = this.g, el = document.getElementById("boardWrap"), w = el.getBoundingClientRect(), box = (q) => { const e = typeof q === "string" ? document.querySelector(q) : q, r = e?.getBoundingClientRect(); return r?.height && r.width ? r : null; }, phone = !!g.isMobileLayout, wide = w.width > w.height;
    const key = `${innerWidth}x${innerHeight}|${g.gameGen}|${phone}`, L = this.line.key === key ? this.line : (this.line = { key, top: 0, low: innerHeight * 2 }), tools = box("#boardWrap .board-tools"), strip = phone && !wide ? box(g.resourceCardStrip) : null, tick = phone && wide ? box(".tkrow") : null;
    if (phone && !wide) L.top = Math.max(L.top, tools && tools.top < innerHeight * 0.4 ? tools.bottom + 6 : w.top + 24); else L.top = Math.max(L.top, tick && tick.bottom < innerHeight * 0.4 ? tick.bottom + 8 : w.top + 12);
    if (strip && !g.trayMode && !g.pendingDiscard && strip.top > innerHeight * 0.4) L.low = Math.min(L.low, strip.top - 24);
    if (!phone || wide) L.low = Math.min(L.low, w.bottom - 16); // the lowest the free part ever got
    const step = this.anaLow != null && phone && !wide, top = step ? 34 /* the signs of the harbours behind the island */ : Math.max(12, L.top - w.top), bottom = Math.max(phone && !wide ? 24 : 16, w.bottom - Math.min(L.low, this.anaLow ?? 1e9)), keep = [];
    if (wide) { const put = (r, m = 6) => r && keep.push([r.left - w.left - m, r.top - w.top - m, r.right - w.left + m, r.bottom - w.top + m]); document.querySelectorAll("#boardWrap .board-tools .btn").forEach((b) => put(box(b))); if (phone) keep.push([w.width - 160, top - 6, w.width, top + 50]); /* the dice */ else keep.push([0, 0, 250, 104]); /* whose turn */ }
    const zoom = phone && !wide && tools && this.night_ ? box("#boardWrap .board-tools .btn") : null; /* the moon hangs at the height of the zoom buttons, as on the flat board: there the sea may not fade away */
    el.style.setProperty("--b3dt", zoom ? "12px" : phone ? `${Math.min(this.style === "world" && !this.night_ ? 130 : 72, Math.round(wide ? Math.max(0, top - 12) : top))}px` : "0px"); el.style.setProperty("--b3db", !phone ? "0px" : wide ? "10px" : this.style === "world" && !this.night_ ? "125px" : "40px"); // where the 3D sea fades into the page's
    const under = (step ? [] : [...document.querySelectorAll("#boardWrap .board-tools .btn")]).map(box).filter(Boolean), sw = box("#b3dBtn"), d = this.dice(); if (sw) under.push({ left: sw.left, top: sw.top, right: Math.max(sw.right, sw.left + 64) /* "3D" becomes a longer word */, bottom: sw.bottom }); if (strip) { const n = box("#handTotal"), q = L.hand ||= { left: w.left, top: 1e5, right: w.left + 100, bottom: 0 }; if (n) { q.right = Math.max(q.right, n.right); q.off = Math.max(q.off ?? -99, strip.top - n.top); } q.top = L.low + 24 - (q.off ?? 14); q.bottom = w.bottom; under.push({ ...q }, { left: w.left, top: L.low + 24, right: w.right, bottom: w.bottom }); } /* w109 the pill with the number of your cards, and the cards: both kept at their largest, so that no sign moves in the game */ under.push({ left: d[0], top: d[1], right: d[2], bottom: d[3] }); /* also while there are no dice: the signs stay where they are */
    under.forEach((r, i) => { under[i] = [r.left - w.left - 3, r.top - w.top - 3, r.right - w.left + 3, r.bottom - w.top + 3]; }); // no harbour sign under a button
    return { x: phone && !wide ? 16 : 12 /* the outermost city stays whole */, top, bottom, keep, under, moonAt: zoom ? [Math.round(w.width * 0.8), Math.round(zoom.top + zoom.height / 2 - w.top)] : null };
  }
  /** The flat board takes over. ms: the island first lies down until it covers the flat board; the game itself is on the flat board from the first moment (a tap counts there, see tap()). */
  flat(ms = 0, then = null) {
    const g = this.g, v = this.board, on = !!this.canvas?.classList.contains("on"); this.shown = false; this.seen = true; delete g.worldToScreen; delete g.screenToWorld; this.okay(null); delete g.resetViewTransform; delete g.zoomBy;
    const end = () => { if (this.leaving !== end) return; this.leaving = null; if (g.canvas) g.canvas.style.visibility = ""; /* not before: it would shine through the edge of the 3D sea */ this.canvas?.classList.remove("on"); this.room(); v?.stop(); v?.settle?.(); then?.(); }; this.leaving = end;
    const to = ms && on && v?.running && (v.lag <= 50 || this.always) ? this.pose() : null; if (to) v.swing({ to, ms, done: end }); else end();
    this.unveil(); g.requestBoardDraw?.(); this.words(); this.hush();
  }
  drop() { if (this.lent) { this.lent.up = false; this.lent.sig = ""; } this.gen = (this.gen || 0) + 1; this.loading = false; if (this.shown) this.flat(); this.leaving = null; if (this.g.canvas) this.g.canvas.style.visibility = ""; this.ro?.disconnect(); this.board?.dispose(); this.board = null; this.canvas?.remove(); this.canvas = null; this.say?.remove(); this.say = null; this.grown = null; this.markKey = null; this.room(); this.sig = ""; this.words(); }
  /** Something broke: flat for now, with a line the first time. It tries again when you come back to the page, when the network is back and in a new game
   *  (after a lost picture or a failed download also by itself); after three failures in a row it stays flat and Settings says so. */
  /** The living island instead of the world look. False: that is what you already have. */
  plainer(days = 0) { if (this.style !== "world" || tired) return false; tired = true; if (days) put(WORLD_OFF, (Date.now() / 864e5 + days).toFixed(2)); setTimeout(() => { this.drop(); this.look(); }, 0); return true; }
  fail(text, soon, net = false) {
    if (!net && this.board && this.plainer()) return;
    this.dead = text; this.net = net; const off = net && navigator.onLine === false, tell = off ? !this.said : !this.fails; if (off) this.said = true; else this.fails += 1; /* no internet is not a fault of 3D: it does not count */
    this.gen0 = this.g.gameGen; this.slowNote = this.pickNote = false; this.drop(); clearTimeout(this.again);
    if (this.fails >= 3) { this.gaveUp = true; clearInterval(this.timer); this.note(tt("3D did not work here, so the board is flat. Tap 3D in Settings to try again.")); } else { if (tell) this.note(text); if (soon && !off) this.again = setTimeout(() => { if (!document.hidden) this.retry(); }, 4000 * this.fails ** 2); }
    if (this.lent) this.lentBack(tell || this.gaveUp); this.veil();
    document.dispatchEvent(new CustomEvent("colonist:board3d"));
  }
  retry() {
    if (!this.on || !this.dead || this.gaveUp || this.loading || document.hidden) return; clearTimeout(this.again);
    if (!webglOk()) { this.fail(this.dead); return; } this.dead = ""; this.sync(); document.dispatchEvent(new CustomEvent("colonist:board3d"));
  }
  night() { this.night_ = effectivePalette() === "night"; this.board?.setNight(this.night_); if (this.shown) this.board.resize(); this.room(); }
  /** A tap on the 3D board while you can build: the flat board comes up for the rest of this turn (or until you have built). */
  tap(p) {
    const g = this.g; if (this.leaving) { if (p.x == null) return; const w = this.mod.fromBoard(g, p.x, p.z), q = g.worldToScreen(w.x, w.y), R = g.canvas.getBoundingClientRect(); g.handleBoardClick({ clientX: R.left + q.x * R.width / g.boardWidth, clientY: R.top + q.y * R.height / g.boardHeight, t: p.at }); g.renderStatusAndControls(); return; } // still lying down: the flat board gets the spot you saw under your finger
    if (p.x == null) return; if (this.built && performance.now() - this.built.t < 350 && Math.hypot(p.px - this.built.x, p.py - this.built.y) < 24) return; // the second half of a double tap is not the next pick
    if (this.fresh) { const t = this.board.since; if (t == null || (p.at ?? performance.now()) < t + 350) return; this.fresh = false; } // just swapped: that finger was on its way to the flat picture
    const had = this.pieces();
    const s = picking(g), at = this.mod.fromBoard(g, p.x, p.z), G = g.geometry, R = g.canvas.getBoundingClientRect(); let { x, y } = at; this.marks(); g._tapScale = this.board.ppu / G.hexSize; const rob = g._stealSpots?.(), own = (s && !s.hexes) || rob ? this.board.onPlace(p.px, p.py) : null;
    if (own != null && (!rob || rob.many) && (!rob || rob.spots.some((q) => q.node === own))) ({ x, y } = G.nodes[own]); // on a village or city itself: a city there, or nothing; never a road beside it
    else if (s && !s.hexes && (g.setupPhase || (!(g.sea && g._seaShipAt(g.currentPlayer, x, y) != null) /* one of your ships that may sail on */ && !this.meant(x, y)))) { // set-up: always the nearest spot; later the game's own rule (corner or road, "when unsure") goes first, and the nearest spot in sight only helps where it finds nothing
      const n = this.board.nearest(p.px, p.py); if (n?.unclear) { g._tapScale = 0; this.board.closer(p.px, p.py); return; }
      if (n?.edge) { const [a, b] = G.edges[n.id].nodes.map((i) => G.nodes[i]); x = (a.x + b.x) / 2; y = (a.y + b.y) / 2; } else if (n) ({ x, y } = G.nodes[n.id]);
    }
    const q = g.worldToScreen(x, y); try { g.handleBoardClick({ clientX: R.left + q.x * R.width / g.boardWidth, clientY: R.top + q.y * R.height / g.boardHeight, t: p.at }); } finally { g._tapScale = 0; } g.renderStatusAndControls(); if (this.pieces() !== had) this.built = { t: performance.now(), x: p.px, y: p.py }; this.look();
  }
  /** Would the game itself find a spot under this tap? */
  meant(x, y) { const g = this.g; try { return !!g._buildTargetAt(g.currentPlayer, x, y); } catch (_) { return false; } }
  toFlat(once) { this.hold = { turn: once ? `${this.g.gameGen}:${this.g.turnSerial}` : "", gen: this.g.gameGen, built: once ? this.pieces() : null }; /* w95 your own tap on Flat stays until you tap 3D or a new game opens; for a short pick 3D comes back by itself */ this.look(); }
  slow() { if (this.told) return; this.told = this.slowNote = true; this.waiting(); }
  /** "Runs slowly" offers the flat board: gone as soon as that is up. It comes back later, unless you chose the flat board yourself. */
  hush() { if (this.up?.kind === "slow" && (forced(this.g) || !this.shown)) { this.up.t.close(); this.up = null; this.slowNote = this.on && !this.dead && !this.hold; } }
  /** The notices that can wait: "runs slowly" never lies over a choice you have to make now, and goes away (to come back later) when one opens. */
  waiting() {
    this.hush();
    if (this.up?.kind === "pick" && this.shown) { this.up.t.close(); this.up = null; }
    if (this.noting || document.querySelector(".sh-toast:not(.out):not(#b3dNote)") || this.covered()) return;
    if (this.pickNote) { if (!needsFlat(this.g)) { this.pickNote = false; return; } this.pickNote = false; put(NOTE, "1"); this.note(tt("Pick on the drawn board. 3D comes back by itself."), { kind: "pick" }); } else if (this.slowNote && this.shown && !forced(this.g)) { this.slowNote = false; this.note(tt("The 3D board runs slowly on this phone."), { kind: "slow", ms: 12000, action: { label: tt("Use the drawn board"), onClick: () => setBoard3d(false) } }); }
  }
  words() {
    if (this.waitT) this.waitT.textContent = tt("Loading the 3D board\u2026"); const g = this.g, soon = this.on && !this.dead && !this.gaveUp && !this.shown && !this.veiled && !this.hold && !needsFlat(g) && (!this.board || this.board.ready === false), failed = get(KEY) === "3d" && (this.gaveUp || !!this.dead), back = (failed || (this.on && !this.shown && !!this.hold)) && !needsFlat(g); // w110 no button while the board looks as you chose: another style is in the menu
    if (!this.btn && !soon && !back) return; const b = this.button(); b.hidden = !back && !soon; b.disabled = soon; /* 3D is on its way: a quiet sign, not a button */ const s = soon ? "3D\u2026" : "3D"; if (b.textContent !== s) b.textContent = s; b.setAttribute("aria-label", soon ? tt("Loading the 3D board\u2026") : tt("Show the 3D board")); this.canvas?.setAttribute("aria-label", tt("The board in 3D. Drag to turn, pinch to zoom."));
  }
  /** The button 3D beside the zoom buttons: only when 3D is not in sight although you chose it (it failed, it is on its way, or Analysis asked for the drawn board). */
  button() {
    if (this.btn) return this.btn; this.css();
    const b = (this.btn = document.createElement("button")); b.id = "b3dBtn"; b.type = "button"; b.className = "btn"; b.hidden = true; b.setAttribute("data-i18n-skip", ""); b.addEventListener("click", () => { if (this.dead || this.gaveUp) setBoard3d(true); else { this.hand = true; /* your own tap: it stands up calmly */ this.hold = null; this.flatAt = 0; this.look(); } }); (document.querySelector("#boardWrap .board-tools") || document.getElementById("boardWrap")).appendChild(b);
    return b;
  }
  dom() {
    this.css();
    const c = (this.canvas = document.createElement("canvas")); c.id = "board3d"; c.tabIndex = 0; c.setAttribute("role", "img"); this.g.canvas.after(c);
    // the board picks as the finger lifts; the click the browser makes of that same touch afterwards would press whatever the pick just opened there (a player in "Steal from"). As on the flat board: a touch on the board never becomes a click
    c.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    if (this.table) { const e = (this.say = document.createElement("span")); e.id = "b3dSay"; e.className = "sr-only"; e.setAttribute("role", "status"); e.setAttribute("data-i18n-skip", ""); c.after(e); } // the roll for who cannot see the dice (lieDice)
    this.ro = new ResizeObserver(() => { if (!this.leaving) this.spread(); this.board?.resize(); }); /* w90 the table's picture first takes the new size (it covers the whole screen), then it is drawn */ this.ro.observe(document.getElementById("boardWrap"));
  }
  /** The game's own short notice, with a close button, where it covers nothing you need: never your hand, the bar with Build and End turn, or a spot. */
  async note(text, { kind = "", ms = 7000, action = null } = {}) {
    this.css();
    this.noting = true;
    try {
      const { toast } = await import("./toast.js"), t = toast({ text, ms, action }), el = t.el; if (!el) return; el.id = "b3dNote"; el.setAttribute("data-i18n-skip", "");
      const x = document.createElement("button"); x.type = "button"; x.className = "sh-toast-act b3dX"; x.textContent = "\u00d7"; x.setAttribute("aria-label", tt("Close")); x.addEventListener("click", () => t.close()); el.appendChild(x); this.up = { t, kind }; if (!this.covered()) this.spot(el); const look = setInterval(() => (el.isConnected ? this.clearDice() : clearInterval(look)), 200);
    } catch (_) { /* no notice: the board itself goes on */ } finally { this.noting = false; }
  }
  /** Where the dice lie, or will lie after the roll (they are not on the page before it): right of the zoom buttons. */
  dice() { const w = document.getElementById("boardWrap").getBoundingClientRect(), r = this.g.lastDiceDisplay?.getBoundingClientRect(), key = `${innerWidth}x${innerHeight}`; if (r?.width && r.height) { this.tray = { key, box: [r.left, r.top, r.right, r.bottom] }; return this.tray.box; } if (this.tray?.key === key) return this.tray.box; const t = document.querySelector("#boardWrap .board-tools")?.getBoundingClientRect(); return [w.right - 172, t?.height ? t.top : w.top + 8, w.right, (t?.height ? t.top : w.top + 8) + 50]; }
  /** A notice that is up steps aside when the dice come where it lies. */
  clearDice() { const el = this.up?.t.el; if (!el?.isConnected || el.classList.contains("out")) return; const r = this.g.lastDiceDisplay?.getBoundingClientRect(), n = el.getBoundingClientRect(); if (r?.width && n.left < r.right && n.right > r.left && n.top < r.bottom && n.bottom > r.top) this.spot(el); }
  /** Tries places over the board and takes the one that covers the least. */
  spot(el) {
    const g = this.g, w = document.getElementById("boardWrap").getBoundingClientRect(), r = g.canvas.getBoundingClientRect(), no = [], add = (q, c) => document.querySelectorAll(q).forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && b.height) no.push([b.left, b.top, b.right, b.bottom, c]); });
    add("#resourceCardStrip, #handTotal, #dock, #dock .btn, #buildCard, #discardPanel, #confirmPill, #playerStrip, .tkrow, .topbar, .rail", 50); add("#boardWrap .turn-banner, #boardWrap .dice-tray, #boardWrap .board-tools .btn", 40); no.push([...this.dice(), 40]); // (with 4 px of air round each)
    const pills = []; try { const G = g.geometry, u = G.hexSize / 100; if (this.shown) this.board.life.signs.forEach((s) => { const [x, y] = this.board.project(s.x, 0.3, s.z); pills.push([r.left + x - this.origin[0], r.top + y - this.origin[1], 24, 10]); }); else harbourBadges(g, harbourScale(g)).forEach((q) => { const p = g.worldToScreen(G.centerX + q.x * u, G.centerY + q.y * u), k = r.width / g.boardWidth, z = u * g.worldToScreen(1, 0).x - u * g.worldToScreen(0, 0).x; pills.push([r.left + p.x * k, r.top + p.y * k, q.w / 2 * z * k, q.h / 2 * z * k]); }); } catch (_) { /* no harbours */ }
    const pts = g.geometry ? [...g.geometry.nodes.map((n) => [n.x, n.y, 16]), ...g.geometry.hexes.filter((h) => h.resource !== "sea").map((h) => [h.center.x, h.center.y, 20])].map(([x, y, m]) => { const p = g.worldToScreen(x, y); return [r.left + p.x * r.width / g.boardWidth, r.top + p.y * r.height / g.boardHeight, m]; }) : [], cost = this.shown ? 250 : 9000;
    let best = null; Object.assign(el.style, { right: "auto", bottom: "auto", margin: "0", animation: "none" });
    for (const width of [340, 270, 220, 190]) {
      const W = Math.min(width, w.width - 24); el.style.width = `${W}px`; el.style.maxWidth = "none"; const h = el.offsetHeight;
      for (let y = w.top + 6; y <= w.bottom - h - 6; y += 6) for (const x of [w.left + 12, w.left + (w.width - W) / 2, w.right - W - 12]) {
        if (y < 4) continue; let c = (y - w.top) * 0.05 + (340 - width) * 0.2; for (const [a, b, d, e, k] of no) { const o = Math.max(0, Math.min(x + W, d + 4) - Math.max(x, a - 4)) * Math.max(0, Math.min(y + h, e + 4) - Math.max(y, b - 4)); if (o) c += (k === 40 && !this.shown ? 9000 : 30000) + k * o; } for (const [a, b, m, n] of pills) if (a > x - m && a < x + W + m && b > y - n && b < y + h + n) c += this.shown ? 60 : 3000; for (const [a, b, m] of pts) if (a > x - m && a < x + W + m && b > y - m && b < y + h + m) c += cost;
        if (!best || c < best.c) best = { c, x, y, W };
      }
    }
    if (best) Object.assign(el.style, { left: `${Math.round(best.x)}px`, top: `${Math.round(best.y)}px`, width: `${Math.round(best.W)}px` });
  }
}
const CSS = `
#board3d{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;opacity:0;pointer-events:none;transition:opacity .17s;-webkit-mask-image:var(--b3dm);mask-image:var(--b3dm);--b3dm:linear-gradient(transparent,#000 var(--b3dt,72px),#000 calc(100% - var(--b3db,40px)),transparent)}
#b3dNote{display:grid;grid-template-columns:1fr 44px;gap:0 6px}
#b3dNote .sh-toast-act:not(.b3dX){grid-column:1/-1;grid-row:2;justify-self:start;margin-left:-10px;text-align:left}
#b3dNote .sh-toast-act{margin:0;min-width:44px;min-height:44px}
#b3dNote{padding:4px 4px 4px 14px}
#b3dNote .b3dX{grid-column:2;grid-row:1;font-size:24px;color:inherit}
#board3d.on{opacity:1;pointer-events:auto;cursor:grab}
#board3d:focus-visible{outline:3px solid currentColor;outline-offset:-3px}
#b3dBtn{pointer-events:auto;min-width:48px;height:44px;padding:0 12px;font-weight:700}
#b3dBtn[hidden]{display:none}
#b3dBtn:disabled{opacity:.6;pointer-events:none}
.b3d-num{position:absolute;left:0;top:0;z-index:3;width:20px;height:20px;box-sizing:border-box;border-radius:50%;background:#FBF6EA;border:2px solid #22313A;color:#22313A;font:800 12px/16px system-ui,sans-serif;text-align:center;pointer-events:none}
.b3d-num.far::after{content:"";position:absolute;left:8px;top:5px;width:var(--fl);height:6px;transform-origin:0 50%;transform:rotate(var(--fa));background:radial-gradient(circle at calc(100% - 3px) 50%,#22313A 2.4px,transparent 3px),linear-gradient(#22313A,#22313A) 10px 50%/calc(100% - 13px) 2px no-repeat;filter:drop-shadow(0 0 1px #FBF6EA) drop-shadow(0 0 1px #FBF6EA)}
.b3d-num.ring{width:36px;height:36px;border:0;background:radial-gradient(circle,transparent 11.5px,rgba(8,24,32,.5) 12px,rgba(8,24,32,.5) 12.6px,#FBF6EA 13.2px,#FBF6EA 15.8px,rgba(8,24,32,.6) 16.3px,rgba(8,24,32,.6) 17.5px,transparent 18px)}
#b3dOk{position:absolute;left:0;top:0;width:44px;height:44px;min-width:44px;padding:0;border-radius:50%;font-size:22px;z-index:3;transition:none}
@media (min-width:901px) and (min-height:501px){
#boardWrap:has(#board3d.on) #turnBanner{position:relative;box-sizing:border-box;max-width:264px}
#boardWrap:has(#board3d.on) #turnBanner .banner-text span{-webkit-line-clamp:3}
#boardWrap:has(#board3d.on) #turnBanner:has(#cancelActionBtn:not([hidden])){width:264px;gap:9px}
#boardWrap:has(#board3d.on) #turnBanner:has(#cancelActionBtn:not([hidden])) .banner-text{flex:1;padding-right:0}
#boardWrap:has(#board3d.on) #turnBanner:has(#cancelActionBtn:not([hidden])) .banner-text b{font-size:18px;line-height:28px;padding-right:84px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#boardWrap:has(#board3d.on) #turnBanner:has(#cancelActionBtn:not([hidden])) .banner-text span{line-height:1.25;font-size:13px}
#boardWrap:has(#board3d.on) #cancelActionBtn{position:absolute;right:6px;top:6px;height:30px;min-height:30px;padding:0 10px;font-size:13px}
#boardWrap:has(#board3d.on) #cancelActionBtn::after{content:"";position:absolute;inset:-6px -6px -8px -6px}
#boardWrap:has(#board3d.on) #cancelActionBtn .kbd{display:none}
.app.robber-pick #boardWrap:has(#board3d.on) #lastDiceDisplay .dl,#boardWrap:has(#board3d.on):has(#cancelActionBtn:not([hidden])) #lastDiceDisplay .dl{display:none}
}
html[data-table3d] #board3d{-webkit-mask-image:none;mask-image:none;--b3dm:none}
html[data-table3d] #boardWrap{overflow:visible}
html[data-table3d] #boardWrap>.sea{display:none}
html[data-table3d] :is(body,.app,#boardWrap){background:#8F5C31}
html[data-table3d="night"] :is(body,.app,#boardWrap){background:#20140B}
#boardWrap.b3d-wait>#board{visibility:hidden}
#b3dWait{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
#b3dWait span{padding:9px 16px;border-radius:999px;background:rgba(8,38,48,.62);color:#fff;font:650 15px/1.3 var(--font-body,system-ui,sans-serif);animation:b3dSay .25s ease .35s backwards} /* a quick start never shows it */
@keyframes b3dSay{from{opacity:0}}
.b3d-in>canvas:not(#board3d){visibility:hidden}
.b3d-in:has(>.b3d-lw)>svg{visibility:hidden}
.b3d-in>#board3d{-webkit-mask-image:none;mask-image:none;pointer-events:none;transition:none}
.b3d-lw{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:9px 16px;border-radius:999px;background:rgba(8,38,48,.62);color:#fff;font:650 15px/1.3 var(--font-body,system-ui,sans-serif);white-space:nowrap;animation:b3dSay .25s ease .35s backwards}
#b3dAna{position:absolute;pointer-events:none}
html[data-motion="reduced"] #board3d{transition:none}
html[data-motion="reduced"] #b3dWait span{animation:none}`;
