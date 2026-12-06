// v1.99.5 DAILY PUZZLE, the game side (moved from src/daily-game.js in lane R; the page keeps the run's screens, the tab's "in a run" flag,
// Home / New game / the end screen and starting / resuming a run: src/daily-game.js installDaily, which installs this first). Inert while
// `game.daily` is null, so a normal game plays, saves and serializes exactly as before.
//   game.daily = { day, rules, practice, startedAt, rollIx, stealIx, dk: [n, n, n], timeUp, gaveUp }   the run (null: a normal game)
//   - the dice: the day's list indexed by roll number; a steal: the day's list indexed by steal number; a development card: your n-th buy is the
//     n-th card of your own stack (so what you build never changes what a roll or a card is)
//   - the limit is 40 of your turns ("Tijd op"); the run saves under its own key (the host's storage), apart from the normal saved game
//   - the board, the ports and the development deck of a day come from its seed (Cls.dailyBoard; startDaily runs resetGame on that seed)
// H: { normalizeSettings, loadLast, createBoardGeometry, assignTiles } (src/sim/node.js and src/game.js pass their own).
import { dayDef, DAY_SETTINGS, TURN_LIMIT, WIN_POINTS, KEYS, mulberry32, nowMs, encode } from "./daily.js";

export function installDailyCore(Cls, H) {
  const P = Cls.prototype;
  const wrap = (name, fn) => { const orig = P[name]; if (!orig) return; P[name] = function (...a) { return fn.call(this, orig, ...a); }; };
  /** Run `fn` with the saved-game key swapped to the daily run's (everything is synchronous, so nothing else can see the swap). */
  const withKey = (key, fn) => { const k0 = Cls.STORAGE_KEY; Cls.STORAGE_KEY = key; try { return fn(); } finally { Cls.STORAGE_KEY = k0; } };
  const def = (g) => dayDef(g.daily.day, g.daily.rules);

  // ── the chance ──
  wrap("rollDice", function (orig, ...a) {
    const d = this.daily;
    if (!d) return orig.apply(this, a);
    const rolls = def(this).rolls, r = rolls[d.rollIx % rolls.length]; d.rollIx += 1;
    this.lastDiceTotal = r[0] + r[1];
    return { total: r[0] + r[1], d1: r[0], d2: r[1] };
  });
  wrap("_doSteal", function (orig, ...a) {
    const d = this.daily;
    if (!d) return orig.apply(this, a);
    const u = def(this).steal[d.stealIx % def(this).steal.length]; d.stealIx += 1;
    const saved = Math.random; Math.random = () => u;
    try { return orig.apply(this, a); } finally { Math.random = saved; }
  });
  wrap("buyDevelopmentCard", function (orig, player, ...a) {
    const d = this.daily;
    if (!d || !this.devDeck?.length) return orig.call(this, player, ...a);
    const stack = def(this).dev[player.id % 3], card = stack[d.dk[player.id % 3] % stack.length], top = this.devDeck[this.devDeck.length - 1];
    this.devDeck[this.devDeck.length - 1] = card; // the card this purchase will draw
    const ok = orig.call(this, player, ...a);
    if (ok) d.dk[player.id % 3] += 1; else if (this.devDeck.length && this.devDeck[this.devDeck.length - 1] === card) this.devDeck[this.devDeck.length - 1] = top;
    return ok;
  });


  // ── the limit ──
  wrap("_advanceTurn", function (orig, ...a) {
    const r = orig.apply(this, a);
    const d = this.daily;
    if (d && !this.winner && this.turn > TURN_LIMIT) {
      const leader = this.players.reduce((best, cur) => (cur.victoryPoints > best.victoryPoints ? cur : best));
      d.timeUp = true; this.winner = leader; this.phase = "game_over";
      this.emit({ type: "turnLimit", seat: leader.id });
      this.stopAutoplay?.();
      this.saveToStorage();
      this.showGameOverOverlay();
    }
    return r;
  });

  // ── saving: the run has its own key ──
  wrap("saveToStorage", function (orig, ...a) { const d = this.daily; if (!d) return orig.apply(this, a); if (d.practice) return undefined; return withKey(KEYS.run, () => orig.apply(this, a)); });
  wrap("clearStorage", function (orig, ...a) { const d = this.daily; if (!d) return orig.apply(this, a); if (d.practice) return undefined; return withKey(KEYS.run, () => orig.apply(this, a)); });
  wrap("serializeState", function (orig, ...a) { const s = orig.apply(this, a); if (this.daily) s.daily = JSON.parse(JSON.stringify(this.daily)); return s; });
  wrap("loadFromStorage", function (orig, state = null, ...a) {
    let d = null;
    try {
      const raw = state ? null : this.host.local.getItem(this._dailyLoad ? KEYS.run : Cls.STORAGE_KEY); // (the page's host: its localStorage)
      const data = state || (raw ? JSON.parse(raw) : null);
      if (data?.daily && data.winnerId == null && (state || this._dailyLoad)) d = data.daily;
    } catch (_) { /* unreadable: the original reports it */ }
    this.daily = d;
    return this._dailyLoad ? withKey(KEYS.run, () => orig.call(this, state, ...a)) : orig.call(this, state, ...a);
  });
  /** The finished run as a record. */
  P._dailyResult = function () {
    const d = this.daily, me = this.players[0], bots = this.players.slice(1), w = !d.timeUp && !d.gaveUp && this.winner === me && me.victoryPoints >= WIN_POINTS;
    const p = [me.victoryPoints, bots[0]?.victoryPoints ?? 0, bots[1]?.victoryPoints ?? 0].map((x) => Math.max(0, Math.min(15, x)));
    const t = d.timeUp ? TURN_LIMIT : Math.max(1, Math.min(TURN_LIMIT, this.turn));
    const lr = this.longestRoadHolder === 0 ? 1 : 0;
    const rec = { day: d.day, rules: d.rules, w: w ? 1 : 0, t, p, pc: [me.settlements.size, me.cities.size, lr], n: bots.map((b) => b.name), h: this.stats?.id || null, ts: nowMs(), practice: !!d.practice, by: !w && this.winner && this.winner !== me ? this.winner.name : null };
    rec.code = encode({ day: rec.day, w: rec.w, t: rec.t, p: rec.p });
    return rec;
  };
  /** "Opgeven": the run ends as a loss with the points as they are. */
  P.dailyGiveUp = function () {
    const d = this.daily; if (!d || this.winner) return;
    const leader = this.players.slice(1).reduce((best, cur) => (cur.victoryPoints > best.victoryPoints ? cur : best));
    d.gaveUp = true; this.winner = leader; this.phase = "game_over";
    this.stopAutoplay?.(); this._cancelPendingWork?.();
    this.saveToStorage();
    this.showGameOverOverlay();
  };

  // ── what the cards show before a run ──
  /** The day's board as { hexes: [{ resource, number }], ports } from its seed (the same call order as resetGame: the first thing that draws is the tiles). */
  Cls.dailyBoard = function (day) {
    const dd = dayDef(day), keep = Math.random;
    Math.random = mulberry32(dd.seed);
    try {
      const geo = H.createBoardGeometry(600, 600, null, false, false);
      H.assignTiles(geo, DAY_SETTINGS.map);
      return geo.hexes.map((h) => ({ q: h.q, r: h.r, resource: h.resource, number: h.number }));
    } finally { Math.random = keep; }
  };
}
