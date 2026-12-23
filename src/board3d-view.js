// w81 The optional 3D board (Settings > Appearance > Board: Flat / 3D). This small file is all the page loads while the board is flat: three.js and the
// renderer (src/board3d/, src/vendor/three-board3d.js) come in with the first game shown in 3D, and the service worker keeps them from then on.
// The 3D board is for looking: as soon as you must pick a spot (set-up, building, the robber) the flat board is there, and 3D comes back by itself.
// It never writes to the game and never runs inside the game's own calls: a change only asks for a look at the board a moment later.
import { t as tt, onLang } from "./i18n.js";
import { motionReduced, effectivePalette } from "./themes/manager.js";
const KEY = "colonist_board3d", NOTE = "colonist_board3d_note", BACK_MS = 900;
const get = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } };
export const board3dOn = () => get(KEY) === "3d";
export function setBoard3d(on) { put(KEY, on ? "3d" : "flat"); view?.choice(!!on); }
export function webglOk() { try { const c = document.createElement("canvas"), gl = c.getContext("webgl2"); gl?.getExtension("WEBGL_lose_context")?.loseContext(); return !!gl; } catch (_) { return false; } }

/** True while the player has to (or chose to) use the flat board. */
export function needsFlat(g) {
  const me = (p) => !!p && p.isHuman && !g.autoplayInterval;
  if (g.setupPhase) return g.players.some(me); // the whole set-up, or the boards would swap at every pick
  if (g.confirmBuild || g.robberVictimOptions?.length > 0 || g._replay || g._rvEl || g._rvStep != null || g._analysisShown?.()) return true;
  if (g.pendingAction && !(g._isAutoGlow() && g.trayMode !== "build")) return true;
  return g.trayMode === "build" || (g.freeRoadsRemaining > 0 && me(g.players[g.currentPlayer?.id]));
}

let view = null;
export function installBoard3d(game) {
  if (document.documentElement.dataset.lab || view) return null;
  view = new View(game); game._b3d = view; if (board3dOn()) view.choice(true); return view;
}

class View {
  constructor(g) { this.g = g; this.board = null; this.shown = false; this.hold = null; this.dead = ""; this.sig = ""; this.flatAt = 0; this.last = 0; }
  get active() { return this.shown; }
  choice(on) {
    this.on = on; this.dead = ""; this.hold = null; clearInterval(this.timer);
    if (!on) { this.drop(); return; }
    if (!webglOk()) { this.fail(tt("3D does not work on this phone or browser. The board stays flat.")); return; }
    if (!this.wired) { this.wired = true; document.addEventListener("visibilitychange", () => this.sync()); document.addEventListener("colonist:palette", () => { this.night(); this.sync(); }); onLang(() => this.words()); }
    this.timer = setInterval(() => this.look(), 350); this.sync();
  }
  /** The game changed something: look at it after the game's own work is done. */
  sync() { if (!this.on || this.dead || this.queued) return; this.queued = true; setTimeout(() => { this.queued = false; this.look(); }, 30); }
  /** Something else (Home, a sheet, a review) lies over the board. */
  covered() { const w = document.getElementById("boardWrap"); if (!w || document.hidden) return true; const r = w.getBoundingClientRect(); if (r.width < 40 || r.height < 40) return true; return ![[0.5, 0.35], [0.3, 0.55], [0.7, 0.55]].some(([a, b]) => { const e = document.elementFromPoint(r.left + r.width * a, r.top + r.height * b); return e && w.contains(e); }); }
  look() {
    const g = this.g; if (!this.on || this.dead || !g.geometry || !g.players?.length) return;
    if (this.covered()) { this.board?.stop(); return; }
    const now = performance.now(), turn = `${g.gameGen}:${g.turnSerial}`, must = needsFlat(g); if (this.hold && this.hold.turn !== turn) this.hold = null; if (this.hold?.built != null && this.hold.built !== this.pieces()) this.hold = null;
    if (must || this.hold) { this.flatAt = now; if (this.shown) { this.flat(); if (must && !get(NOTE)) { put(NOTE, "1"); this.note(tt("Pick your spot on the flat board. The 3D board comes back by itself.")); } } this.words(); return; }
    if (!this.shown && this.flatAt && now - this.flatAt < BACK_MS) return; // let the piece land first
    this.show();
  }
  pieces() { return this.g.geometry.nodes.filter((n) => n.structure).length + this.g.geometry.nodes.filter((n) => n.structure === "city").length + this.g.geometry.edges.filter((e) => e.owner != null).length; }
  async show() {
    if (this.loading) return; const g = this.g;
    if (!this.board) {
      this.loading = true; const gen = (this.gen = (this.gen || 0) + 1);
      try {
        const [mod] = await Promise.all([import("./board3d/adapter.js"), Promise.race([document.fonts?.load("700 100px Outfit", "0123456789:"), new Promise((r) => setTimeout(r, 1200))]).catch(() => 0)]); if (gen !== this.gen || !this.on) return;
        this.mod = mod; this.dom(); this.canvas.style.visibility = "hidden";
        this.board = mod.createBoard3D(this.canvas, { calm: motionReduced, pad: () => this.pads(), onTap: (p) => this.tap(p), onSlow: () => this.slow(), onLost: () => this.fail(tt("The 3D board stopped. The flat board is back.")) }); this.night(); this.sig = "";
      } catch (e) { console.warn("[3D board]", e); this.fail(navigator.onLine === false ? tt("The 3D board is not on this phone yet. It needs the internet once.") : tt("The 3D board could not start. The board stays flat.")); return; } finally { this.loading = false; }
      this.look(); return;
    }
    const now = performance.now(), wait = this.shown && now - this.last < 300; // Rush: many builds in a row share a rebuild
    if (!wait) { const sig = this.mod.boardSig(g); if (sig !== this.sig) { try { this.board.set(this.mod.position(g)); } catch (e) { console.warn("[3D board]", e); this.fail(tt("The 3D board could not show this board. The board stays flat.")); return; } this.sig = sig; this.last = now; } }
    if (!this.shown) {
      this.shown = true; const v = this.board, V = (x, y) => { const [a, b] = this.mod.toBoard(g, x, y), p = v.project(a, v._.TOP, b); return { x: p[0], y: p[1] }; };
      g.worldToScreen = V; g.resetViewTransform = () => v.home(); g.zoomBy = (k) => { v.view.d /= k; v.zoomed(); }; // while 3D shows, the page's own effects and buttons use this view
      v.resize(); this.canvas.style.visibility = ""; this.canvas.classList.add("on"); g.canvas.style.visibility = "hidden"; this.words();
    }
    if (!this.board.running) this.board.start();
  }
  /** The part of the board the tools and your hand leave free: the island sits in the middle of that. */
  pads() { const w = document.getElementById("boardWrap").getBoundingClientRect(), t = document.querySelector("#boardWrap .board-tools")?.getBoundingClientRect(), h = this.g.isMobileLayout ? this.g.resourceCardStrip?.getBoundingClientRect() : null; return { x: 4, top: t?.height && t.top - w.top < w.height * 0.3 ? t.bottom - w.top + 6 : 24, bottom: h?.height && h.top > w.top + w.height * 0.4 && h.top < w.bottom ? w.bottom - h.top + 4 : 24 }; }
  flat() { const g = this.g; this.shown = false; delete g.worldToScreen; delete g.resetViewTransform; delete g.zoomBy; if (g.canvas) g.canvas.style.visibility = ""; this.board?.stop(); this.canvas?.classList.remove("on"); g.requestBoardDraw?.(); this.words(); }
  drop() { this.gen = (this.gen || 0) + 1; this.loading = false; if (this.shown) this.flat(); this.ro?.disconnect(); this.board?.dispose(); this.board = null; this.canvas?.remove(); this.btn?.remove(); this.canvas = this.btn = null; this.sig = ""; }
  fail(text) { this.dead = text; clearInterval(this.timer); this.drop(); this.note(text); }
  night() { this.board?.setNight(effectivePalette() === "night"); }
  /** A tap on the 3D board while you can build: the flat board comes up for the rest of this turn (or until you have built). */
  tap() { const g = this.g; if (g.pendingAction === "build" && g._isAutoGlow()) this.toFlat(true); }
  toFlat(once) { this.hold = { turn: `${this.g.gameGen}:${this.g.turnSerial}`, built: once ? this.pieces() : null }; this.look(); }
  slow() { if (this.told) return; this.told = true; this.note(tt("The 3D board runs slowly on this phone."), [tt("Use the flat board"), () => setBoard3d(false)]); }
  words() {
    const b = this.btn; if (!b) return; const back = !this.shown && !!this.hold && !needsFlat(this.g); b.hidden = !this.shown && !back; const s = this.shown ? tt("Flat") : "3D"; if (b.textContent !== s) b.textContent = s; b.setAttribute("aria-label", this.shown ? tt("Show the flat board") : tt("Show the 3D board")); this.canvas.setAttribute("aria-label", tt("The board in 3D. Drag to turn, pinch to zoom."));
  }
  dom() {
    if (!document.getElementById("b3dCss")) { const s = document.createElement("style"); s.id = "b3dCss"; s.textContent = CSS; document.head.appendChild(s); }
    const c = (this.canvas = document.createElement("canvas")); c.id = "board3d"; c.tabIndex = 0; c.setAttribute("role", "img"); this.g.canvas.after(c);
    const b = (this.btn = document.createElement("button")); b.id = "b3dBtn"; b.type = "button"; b.className = "btn"; b.hidden = true; b.setAttribute("data-i18n-skip", ""); b.addEventListener("click", () => { if (this.shown) this.toFlat(false); else { this.hold = null; this.flatAt = 0; this.look(); } }); (document.querySelector("#boardWrap .board-tools") || document.getElementById("boardWrap")).appendChild(b);
    this.ro = new ResizeObserver(() => this.board?.resize()); this.ro.observe(document.getElementById("boardWrap"));
  }
  note(text, act) {
    if (!document.getElementById("b3dCss")) { const s = document.createElement("style"); s.id = "b3dCss"; s.textContent = CSS; document.head.appendChild(s); }
    document.getElementById("b3dNote")?.remove(); const n = document.createElement("div"); n.id = "b3dNote"; n.setAttribute("role", "status"); n.setAttribute("data-i18n-skip", ""); const p = document.createElement("span"); p.textContent = text; n.appendChild(p); if (act) { const b = document.createElement("button"); b.type = "button"; b.textContent = act[0]; b.addEventListener("click", () => { n.remove(); act[1](); }); n.appendChild(b); }
    const close = document.createElement("button"); close.type = "button"; close.className = "x"; close.textContent = "×"; close.setAttribute("aria-label", tt("Close")); close.addEventListener("click", () => n.remove()); n.appendChild(close); const at = document.querySelector("#boardWrap .board-tools")?.getBoundingClientRect(); if (at?.height && at.top < innerHeight * 0.4 && !this.covered()) n.style.top = `${Math.round(at.bottom + 8)}px`; document.body.appendChild(n); setTimeout(() => n.remove(), act ? 15000 : 7000);
  }
}
const CSS = `
#board3d{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;opacity:0;pointer-events:none;transition:opacity .22s}
#board3d.on{opacity:1;pointer-events:auto;cursor:grab}
#board3d:focus-visible{outline:3px solid currentColor;outline-offset:-3px}
#b3dBtn{pointer-events:auto;min-width:48px;height:44px;padding:0 12px;font-weight:700}
#b3dBtn[hidden]{display:none}
#b3dNote{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 64px);transform:translateX(-50%);z-index:9000;display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;width:max-content;max-width:min(420px,calc(100vw - 24px));padding:8px 6px 8px 16px;border-radius:14px;background:#22313A;color:#fff;font-size:15px;line-height:1.35;box-shadow:0 4px 18px rgba(0,0,0,.3)}
#b3dNote span{flex:1 1 180px}
#b3dNote button{min-height:44px;min-width:44px;border:0;border-radius:10px;background:rgba(255,255,255,.16);color:inherit;font:inherit;font-weight:600;padding:0 12px;cursor:pointer}
#b3dNote .x{background:none;font-size:22px}
html[data-motion="reduced"] #board3d{transition:none}`;
