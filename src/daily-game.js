// v1.99.5 DAILY PUZZLE: what the game class needs (installed on the prototype like history.js; inert while `game.daily` is null, so a normal game plays,
// saves and serializes exactly as before).
//   game.daily = { day, rules, practice, startedAt, rollIx, stealIx, dk: [n, n, n], timeUp, gaveUp }   the run on screen (null: a normal game)
//   - the board, the ports and the development deck come from the day seed (Math.random is the seeded stream while resetGame() runs)
//   - the dice: the day's list indexed by roll number; a steal: the day's list indexed by steal number; a development card: your n-th buy is the
//     n-th card of your own stack (so what you build never changes what a roll or a card is)
//   - you sit in seat 0 and start; the limit is 40 of your turns ("Tijd op"); the run saves under its own key, apart from the normal saved game
//   - the end of the run is the daily result screen (src/daily-ui.js), the stock end screen stays under it for Review
// The game side of the run (dice, steals, cards, the 40-turn limit, the run's own save, the result record) is the package's installDailyCore
// (src/sim/rules/daily-game.js, lane R); this file adds the page's part on top: the run's screens, the tab's "in a run" flag, Home / New game,
// the end screen, starting and resuming a run.
import { installDailyCore, dayDef, dayLook, DAY_SETTINGS, DAILY_RULES, dailyMulberry32 as mulberry32, dailyNowMs as nowMs } from "./sim/index.js";
import { clearRun, dayLink, loadRunMeta } from "./daily.js"; // (the page's storage and share link)

const LIVE_DAILY = "colonist.live.daily"; // sessionStorage: this tab is in a daily run (a reload goes back into it)
const ss = { get() { try { return sessionStorage.getItem(LIVE_DAILY); } catch (_) { return null; } }, set(v) { try { if (v) sessionStorage.setItem(LIVE_DAILY, "1"); else sessionStorage.removeItem(LIVE_DAILY); } catch (_) { /* private mode */ } } };

export function installDaily(Cls, H) {
  installDailyCore(Cls, H);
  const P = Cls.prototype;
  const wrap = (name, fn) => { const orig = P[name]; if (!orig) return; P[name] = function (...a) { return fn.call(this, orig, ...a); }; };

  wrap("render", function (orig, ...a) { const r = orig.apply(this, a); if (this.dailyUi) this.dailyUi.strip(); return r; }); // the strip with the turn

  wrap("_hasResumableSave", function (orig, ...a) { return this.daily ? false : orig.apply(this, a); });
  wrap("startNewGame", function (orig, ...a) { this.daily = null; ss.set(false); this.dailyUi?.sync?.(); return orig.apply(this, a); });
  wrap("goHome", function (orig, ...a) {
    const d = this.daily, r = orig.apply(this, a); // (a run saves itself here, to its own key)
    if (d) { ss.set(false); if (d.practice || this.winner) this.daily = null; }
    this.dailyUi?.sync?.();
    return r;
  });

  // ── the end ──
  wrap("showGameOverOverlay", function (orig, opts = {}, ...a) {
    const d = this.daily;
    if (!d || d.done) return orig.call(this, opts, ...a);
    d.done = true;
    const res = this._dailyResult();
    const r = orig.call(this, { ...(opts || {}), quiet: true }, ...a); // the stock end screen (and the history entry for Review) is made quietly under the daily screen
    ss.set(false);
    if (!d.practice) clearRun();
    this.daily = null; // from here the finished game is a normal one on screen (nothing of it saves to the run key any more)
    window.setTimeout(() => this.dailyUi?.finish(res), 0);
    return r;
  });

  // ── start, resume ──
  /** Start the day (practice: nothing is saved or counted). The player's own New game settings are neither used nor changed. */
  P.startDaily = function (day, { practice = false } = {}) {
    const dd = dayDef(day);
    this._releaseOnboarding(false);
    this._markLive(false); ss.set(!practice);
    const mine = H.normalizeSettings(H.loadLast()).look?.[0] ?? 0;
    this.settings = H.normalizeSettings({ ...DAY_SETTINGS, look: dayLook(mine) });
    this._hostBroken = false;
    this.daily = { day, rules: DAILY_RULES, practice: !!practice, startedAt: nowMs(), rollIx: 0, stealIx: 0, dk: [0, 0, 0] };
    const keep = Math.random; Math.random = mulberry32(dd.seed);
    try { this.resetGame(); } finally { Math.random = keep; }
    this._buildStrategyUI();
    if (!practice) this.saveToStorage();
    this.dailyUi?.sync?.();
  };
  /** Home › Maak af: the saved run comes back (it was saved after every move). */
  P.resumeDaily = function () {
    this._markLive(false); ss.set(true);
    this.onboardingHold = false; this._homeSave = false; this.uiPaused = false;
    this.home?.close(); this.onboarding?.close();
    this._chipEnterPending = true;
    this._dailyLoad = true;
    let ok = false;
    try { ok = this.loadFromStorage(); } finally { this._dailyLoad = false; }
    if (!ok) { this.daily = null; ss.set(false); this.goHome?.(); return false; }
    window.setTimeout(() => { if (this._chipEnterPending) this._playStripEntrance(); }, 120);
    this._buildStrategyUI();
    this.dailyUi?.sync?.();
    return true;
  };
  /** A reload in the middle of a run goes straight back into it (game.js constructor). */
  P._dailyBoot = function () { return ss.get() === "1" && !!loadRunMeta() && this.resumeDaily(); };

  Cls.dailyLink = dayLink;
}
