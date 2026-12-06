// The base-game rules engine, DOM-free (single-version plan, lane R). `GameCore` holds the rules of a game of Colonist: state, setup queue,
// rolls and production, builds, trades, robber, development cards, scoring, winner, the turn loop and the legacy bots' planning. The page's
// game (`src/game.js`, `class ColonistFullGame extends GameCore`) adds the screen: board drawing, panels, input, sound, animation.
//
// Two seams keep the rules free of the browser:
//  1. `this.host`: the environment services the rules need (timers, a frame callback, "is the tab hidden", local / session storage). The page
//     passes `browserHost()` of src/game.js (the window / document / localStorage of the page, looked up at call time); a worker or Node gets
//     `headlessHost()` below (the global timers, no frames, in-memory storage), which is what the Proxy DOM of src/master/dom.js answered.
//  2. Presentation hooks: every place where a rule used to touch the screen calls a method instead (`render()`, `_softRender()`, `_ui*()`, ...).
//     GameCore defines each as a no-op; the page's class overrides it with the drawing code. A rule never reads the DOM back, so a game without
//     a screen plays exactly the same moves (and draws the same Math.random numbers, in the same order) as one with a screen.
//
// Variants (Seafarers, the 5-6 player table, the daily puzzle, Rush) reach the rules through their own hooks: `this.sea` (the Seafarers rules
// object, null on a classic board), the Sbp mixin (src/six.js), `this.daily`, `this.rush`. The list of those hook points is in src/sim/README.md
// ("rules-core").

/** In-memory Storage (the subset the rules use): what a worker / Node has instead of localStorage / sessionStorage. */
export function memoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
    key: () => null,
    get length() { return store.size; },
  };
}

/** The environment of a game without a screen: the global timers (looked up at call time, so a virtual clock installed later is used),
 *  no animation frames, never hidden, storage in memory. */
export function headlessHost() {
  const local = memoryStorage(), session = memoryStorage();
  return {
    kind: "headless",
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (id) => globalThis.clearInterval(id),
    frame: () => 0,
    hidden: () => false,
    wide: () => false,
    get local() { return local; },
    get session() { return session; },
  };
}

export class GameCore {
  /** The host the class's static helpers use (saved settings); the page sets its browser host here. */
  static host = null;

  constructor(host = null) {
    this.host = host || new.target.host || headlessHost();
  }

  // ── Presentation hooks: where a rule used to touch the screen. Nothing to show without one; the page's class (src/game.js) draws. ──
  /** A game's pending work was cancelled (panels and overlays of the old game go). */
  _uiDropPending() {}
  /** endTurn(): last turn's trade hint / proposal result go. */
  _uiTurnEnded() {}
  /** Watch-bots-play started (true) / stopped (false). */
  _uiAutoplay(on) {}
  /** A Rush game started. */
  _uiRushStarted() {}
  /** A Rush roll was made (the total). */
  _uiRushRolled(total) {}

  /** The static helpers' host (no instance yet: the saved settings are read before the game is built). */
  static envHost() {
    if (!this.host) this.host = headlessHost();
    return this.host;
  }
}
