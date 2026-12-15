// w48 OPTION LINK: the LIST half of a list <-> board link: one list of options tied to their spots on a board, both ways. Generic (no puzzle, no review): the host
// draws the board (its board half has the shape of src/board-link.js createBoardLink of the Start chart, claude/wip-w47-setup: highlight(id, o), onBoardTap(cb), clear(),
// has(id), destroy(); the puzzle's is PuzzleBoard.link in src/puzzle-board.js); this keeps the selection and the preview and handles the gestures.
//   - highlight(id): a live preview (a finger dragging over the scrub strip, a mouse over a row): rows and cells get .hl, the host's show() draws the ghost piece;
//     highlight(null) falls back to the selected option.
//   - select(id): the chosen option (.on, aria-pressed); onSelect(cb) hears it.
//   - onBoardTap(cb): the host calls boardTap(id) when a tap on the board hit an option's spot; every cb hears the id (the host usually selects it).
//   - bindScrub(el): a strip of cells ([data-bl-id]) a finger can drag across: each cell under the finger is highlighted live, lifting the finger selects it
//     (touch-action: none on the strip, so the drag never scrolls the page). bindHover(el): rows highlight under a mouse pointer (not on touch: a touch scrolls).
// Rows / cells are any elements with data-bl-id inside `root`; ids are strings. highlight / onBoardTap mirror the board half's names, so the two can merge.
// Animations are the host's CSS (150 ms, none under prefers-reduced-motion).
import { hapticsOn } from "./haptics.js"; // w71 Settings > Vibration

export class OptionLink {
  /** root: the element holding the rows / cells; show(id | null, { sel, hl }): draw the preview on the board (called on every change) */
  constructor({ root = null, show = null } = {}) {
    this.root = root; this.show = show; this.sel = null; this.hl = null; this._tap = []; this._sel = []; this._off = [];
  }
  /** the option the board shows now: the preview, else the selection */
  current() { return this.hl ?? this.sel; }
  highlight(id) { const v = id == null ? null : String(id); if (v === this.hl) return; this.hl = v; this.paint(); }
  select(id, quiet = false) { const v = id == null ? null : String(id); this.sel = v; this.hl = null; this.paint(); if (!quiet) this._sel.forEach((cb) => cb(v)); }
  onSelect(cb) { this._sel.push(cb); return () => { this._sel = this._sel.filter((f) => f !== cb); }; }
  onBoardTap(cb) { this._tap.push(cb); return () => { this._tap = this._tap.filter((f) => f !== cb); }; }
  /** the host: a tap on the board landed on option id */
  boardTap(id) { if (id == null) return; const v = String(id); this._tap.forEach((cb) => cb(v)); }
  /** the rows / cells and the board preview follow the state */
  paint() {
    const r = this.root;
    if (r) r.querySelectorAll("[data-bl-id]").forEach((e) => { const id = e.dataset.blId, on = id === this.sel; e.classList.toggle("on", on); e.classList.toggle("hl", id === this.hl); if (e.hasAttribute("aria-pressed")) e.setAttribute("aria-pressed", String(on)); });
    this.show?.(this.current(), { sel: this.sel, hl: this.hl });
  }
  /** the id under a screen point (a cell of the strip, or a row) */
  idAt(x, y) { const e = typeof document !== "undefined" ? document.elementFromPoint(x, y)?.closest?.("[data-bl-id]") : null; return e && (!this.root || this.root.contains(e)) ? e.dataset.blId : null; }
  bindScrub(el) {
    if (!el) return;
    let id0 = null, down = false;
    const buzz = () => { try { if (hapticsOn()) navigator.vibrate(5); } catch (_) { /* not allowed */ } }; // w53 a tick on each new cell, where the device has one (w71: unless Settings > Vibration is off)
    const on = (t, f) => { el.addEventListener(t, f); this._off.push(() => el.removeEventListener(t, f)); };
    on("pointerdown", (e) => { down = true; id0 = this.idAt(e.clientX, e.clientY); try { el.setPointerCapture(e.pointerId); } catch (_) { /* a synthetic event */ } if (id0 != null) this.highlight(id0); e.preventDefault(); });
    on("pointermove", (e) => { if (!down) return; const id = this.idAt(e.clientX, e.clientY); if (id != null) { if (id !== id0) buzz(); id0 = id; this.highlight(id); } });
    on("pointerup", (e) => { if (!down) return; down = false; const id = this.idAt(e.clientX, e.clientY) ?? id0; if (id != null) this.select(id); else this.highlight(null); });
    on("pointercancel", () => { down = false; this.highlight(null); });
  }
  bindHover(el) {
    if (!el) return;
    let armed = false; // w53 a row that appears under a still mouse (the reveal) is no hover: only after the mouse really moved
    const move = (e) => { if (e.pointerType === "mouse" && (e.movementX || e.movementY)) { armed = true; const r = e.target.closest?.("[data-bl-id]"); if (r && el.contains(r) && r.dataset.blId !== this.hl) this.highlight(r.dataset.blId); } };
    const over = (e) => { if (e.pointerType !== "mouse" || !armed) return; const r = e.target.closest?.("[data-bl-id]"); if (r) this.highlight(r.dataset.blId); };
    const out = (e) => { if (e.pointerType !== "mouse") return; if (!el.contains(e.relatedTarget)) this.highlight(null); };
    el.addEventListener("pointerover", over); el.addEventListener("pointerout", out); el.addEventListener("pointermove", move);
    this._off.push(() => { el.removeEventListener("pointerover", over); el.removeEventListener("pointerout", out); el.removeEventListener("pointermove", move); });
  }
  destroy() { this._off.forEach((f) => f()); this._off = []; this._tap = []; this._sel = []; this.show = null; this.root = null; }
}
