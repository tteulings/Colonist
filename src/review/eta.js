// w47 THE REVIEW'S TIME ESTIMATES, one source for every screen (Review again's models, the review button, the progress card and chip, the
// check during the game, the help text, Settings' "Deep takes about 2x as long"). Live v2.0.46 quoted a Deep review of a 4-player game at
// about 28 min on a recent phone where it took about 2.5 min (your moves ~30 s, luck ~15 s, the bots ~90 s): the fixed numbers were
// desktop seconds from older engines times guessed phone factors.
//
// The unit is LANE-SECONDS per item: how long one review request (one decision, one luck event) keeps one review lane busy, measured with
// every lane of the run working (so the contention of a busy phone is in it). Wall time = items x unit / lanes. Every review run feeds
// it (etaRecord: a block's request times, summed, and its item count), and the device's numbers are kept in ONE localStorage key
// (versioned; every access wrapped). Per kind a robust running estimate: an EMA in log space, weighted by items (a block of 40
// decisions counts more than one of 3), the prior weighs PRIOR items, each block's mean clamped to 1/4..4x of the estimate once it rests
// on CLAMP_N items (a stray block, a worker restart, cannot throw it off). Kinds this device never ran take the defaults scaled by the
// device's speed (the items-weighted geometric mean of measured / default over the kinds it did run), so one Standard review also
// calibrates Deep and the luck, and the models keep their measured ratios.
//
// DEFAULTS (DEF): lane-seconds measured on a Pixel 9 (8 cores, 3 review lanes; live v2.0.46, Review again with Deep on a 4-player Classic
// game: 49 own decisions, 36 to the deep round, ~30 s; luck ~15 s, about 93 events; the bots' 105 decisions, about 83 % to the deep
// round, ~90 s) split over the kinds by their CPU cost measured on one machine (one request at a time, the kinds interleaved, the fixture
// game post199/r1, 10 decisions a seat: m100 0.14 s, full 0.63, deep 1.69 (2.7x full), a bot's m100 0.11, full 0.62, deep 1.82, a luck
// event 0.38) plus 0.1 lane-second a request (the message and the page's redraw: what Quick, 4 ms of CPU, costs on a phone). Then x SLOW:
// a little conservative for slower phones; the first review on a device replaces them.
import { REVIEW_MODELS } from "../sim/index.js";

export const ETA_KEY = "colonist_review_eta";
export const ETA_VER = 1;
const PRIOR = 6, CAP_N = 160, CLAMP_N = 20, SLOW = 1.25;
/** Lane-seconds per item on the anchor phone (before SLOW). q: the first look (m100, every decision of a Standard or Deep review); direct:
 *  Quick's one round; full: Standard's deep round; deep: Deep's deep round; luck: one luck event. b.*: a bot's decisions (its own kinds:
 *  a bot's turn has other moves). frac: the share of a seat's decisions that goes to the deep round (a real choice). */
export const ETA_ANCHOR = {
  q: 0.27, direct: 0.12, full: 0.86, deep: 2.14, luck: 0.48,
  "b.q": 0.26, "b.direct": 0.12, "b.full": 1.02, "b.deep": 2.79,
};
export const ETA_FRAC = { mine: 0.73, bots: 0.83 };
const DEF = Object.fromEntries(Object.entries(ETA_ANCHOR).map(([k, v]) => [k, v * SLOW]));
const LANES_DEF = 3;
const KINDS = Object.keys(ETA_ANCHOR);
/** The engine of a review round -> its kind ("m100" is the first look). */
export const kindOf = (eng, bot = false) => {
  const k = eng === "m100" ? "q" : eng === "direct" ? "direct" : eng === "deep" ? "deep" : eng === "luck" ? "luck" : "full";
  return bot && k !== "luck" ? `b.${k}` : k;
};

// ── the store: { v, lanes, u: { kind: { s, n } }, f: { mine: { s, n }, bots: { s, n } } } ──
let mem = null; // the last state read or written (also what is used when localStorage is not there)
const fresh = () => ({ v: ETA_VER, lanes: null, u: {}, f: {} });
const valid = (x) => !!x && typeof x === "object" && x.v === ETA_VER && x.u && typeof x.u === "object";
export function etaLoad() {
  let s = null;
  try { const raw = localStorage.getItem(ETA_KEY); s = raw ? JSON.parse(raw) : null; } catch (_) { s = null; }
  if (valid(s)) { mem = s; return s; }
  return mem || (mem = fresh());
}
function save(s) { mem = s; try { localStorage.setItem(ETA_KEY, JSON.stringify(s)); } catch (_) { /* private mode, full storage: kept in memory */ } }
/** Forget this device's numbers (tests; a settings reset). */
export function etaReset() { mem = null; try { localStorage.removeItem(ETA_KEY); } catch (_) { /* none */ } }

const ok = (x) => typeof x === "number" && isFinite(x) && x > 0;
/** A block of a review run: `items` requests of one kind took `laneSec` seconds of request time in all (summed over the lanes), on `lanes`
 *  lanes. Blocks of fewer than 2 items are left out (a single request is mostly the worker's start-up). */
export function etaRecord(kind, items, laneSec, lanes = null) {
  if (!KINDS.includes(kind) || !(items >= 2) || !ok(laneSec)) return;
  const s = etaLoad(), cur = s.u[kind], d = DEF[kind] * speed(s, kind);
  let x = laneSec / items;
  const est = cur && ok(cur.s) ? cur.s : d, n = cur && cur.n > 0 ? cur.n : 0;
  if (n >= CLAMP_N) x = Math.min(est * 4, Math.max(est / 4, x));
  const w = items / ((n || PRIOR) + items);
  s.u = { ...s.u, [kind]: { s: Math.exp(Math.log(est) + w * (Math.log(x) - Math.log(est))), n: Math.min(CAP_N, n + items) } };
  if (lanes >= 1) s.lanes = Math.min(8, Math.round(lanes));
  save(s);
}
/** The share of a seat's decisions that went to the deep round (seat: "mine" | "bots"). */
export function etaRecordFrac(seat, deepN, n) {
  if (!(n >= 4) || !(deepN >= 0) || !(seat in ETA_FRAC)) return;
  const s = etaLoad(), cur = s.f[seat], est = cur?.s ?? ETA_FRAC[seat], m = cur?.n || 0, w = n / ((m || PRIOR) + n);
  s.f = { ...s.f, [seat]: { s: est + w * (Math.min(1, deepN / n) - est), n: Math.min(CAP_N, m + n) } };
  save(s);
}
// the device's speed against the defaults: items-weighted geometric mean of measured / default (1 with no data; `skip` leaves a kind out)
function speed(s, skip = null) {
  let lw = 0, w = 0;
  for (const k of KINDS) { const c = s.u[k]; if (k === skip || !c || !ok(c.s) || !(c.n > 0)) continue; lw += c.n * Math.log(c.s / DEF[k]); w += c.n; }
  return w ? Math.exp(lw / w) : 1;
}
/** Lane-seconds per item of a kind on this device: measured, else the default at the device's speed. */
export function etaUnit(kind, s = etaLoad()) {
  const c = s.u[kind];
  if (c && ok(c.s) && c.n > 0) return c.s;
  return (DEF[kind] ?? DEF.full) * speed(s);
}
export function etaFrac(seat, s = etaLoad()) { const c = s.f?.[seat]; return c && c.s >= 0 && c.s <= 1 ? c.s : ETA_FRAC[seat]; }
/** Has this device measured anything yet? */
export const etaMeasured = (s = etaLoad()) => KINDS.some((k) => s.u[k]?.n > 0);
/** The review lanes: what the last run had, else the page's guess (src/master.js GM_WORKERS), else 3. */
export function etaLanes(guess = null, s = etaLoad()) { const l = s.lanes || guess || LANES_DEF; return Math.max(1, Math.min(8, Math.round(l))); }

/** Wall seconds of a review (model "quick" | "standard" | "deep"): `mine` the person's decisions, `bots` the bots' decisions (a number,
 *  their sum), `luck` the luck events; `deepMine` / `deepBots` the deep round's decisions when known (else the device's share). Each part
 *  apart: { mine, luck, bots, total }. */
/** w48 Start spots in review "All": an own set-up pick raced over every free spot costs SETUP_UNITS.all of the model's deep unit, a model-first one
 *  SETUP_UNITS.fast (w47 timing on the user's 4-player game, Review again in the browser on 3 lanes: a set-up decision took 2.5 / 17.3 lane-s with
 *  Deep, 0.8 / 5.7 with Standard; over the deep unit: ~1.6x and ~11x). The opening (the empty board, once a review, when the person is not the
 *  first picker) is one more all-spots race over every spot of the empty board: open, ~1.4x an own pick (w48 node timing, 8 games, Deep: the opening
 *  23.8 s median against 16.9 s for an own pick, 54 spots against ~41). */
export const SETUP_UNITS = { all: 11, fast: 1.6, open: 15 };
export function etaWork({ model = "standard", mine = 0, bots = 0, luck = 0, deepMine = null, deepBots = null, lanes = null, setup = null } = {}) {
  const s = etaLoad(), L = etaLanes(lanes, s), u = (k) => etaUnit(k, s), eng = REVIEW_MODELS[model]?.eng || "full";
  const part = (n, nd, bot) => {
    if (!n) return 0;
    const p = bot ? "b." : "";
    if (model === "quick") return (n * u(`${p}direct`)) / L;
    const d = nd ?? Math.round(n * etaFrac(bot ? "bots" : "mine", s));
    return (n * u(`${p}q`) + d * u(`${p}${eng === "deep" ? "deep" : "full"}`)) / L;
  };
  // w48 setup = { own, opening } under "All": the extra lane time of the all-spots races (not for Quick: its two futures a spot cost next to nothing)
  const sx = setup && model !== "quick" ? (((setup.own || 0) * (SETUP_UNITS.all - SETUP_UNITS.fast) + (setup.opening || 0) * SETUP_UNITS.open) * u(eng === "deep" ? "deep" : "full")) / L : 0;
  const m = part(mine, deepMine, false) + sx, b = part(bots, deepBots, true), l = (luck * u("luck")) / L;
  return { mine: m, luck: l, bots: b, total: m + l + b };
}
/** Seconds one item of a kind takes on this device's lanes (wall: unit / lanes): the help text's "about 0.3 s a move". */
export const etaPer = (kind, lanes = null) => etaUnit(kind) / etaLanes(lanes);
/** How much longer Deep takes than Standard for a whole review of a typical game (the anchor game: 49 own decisions, 105 of the bots, 93
 *  luck events), rounded to a half: Settings' line and Review again's note. */
export const ETA_GAME = { mine: 49, bots: 105, luck: 93 };
export function etaDeepX() {
  const g = ETA_GAME, d = etaWork({ ...g, model: "deep" }).total, st = etaWork({ ...g, model: "standard" }).total;
  return Math.max(1, Math.round((2 * d) / Math.max(1e-6, st)) / 2);
}
/** A time in words, rounded: "a few seconds", "about 30 s" (to 10 s; to 5 s under 30), "about 2 min" (from 90 s), "about 1.5 h" (from 90 min). */
export function etaText(sec) {
  if (!(sec >= 10)) return "a few seconds";
  if (sec < 30) return `about ${Math.round(sec / 5) * 5} s`;
  if (sec < 90) return `about ${Math.round(sec / 10) * 10} s`;
  if (sec < 5400) return `about ${Math.round(sec / 60)} min`;
  return `about ${Math.round(sec / 360) / 10} h`;
}
/** The time per item in words: "0.3 s", "2 s" (the help text). */
export const etaPerText = (sec) => (sec < 1 ? `${Math.max(0.1, Math.round(sec * 10) / 10)} s` : sec < 10 ? `${Math.round(sec * 2) / 2} s` : `${Math.round(sec)} s`);
/** A block timer for a review round: t = etaTimer(kind, lanes); t.req(ms) per finished request; t.end() records the block (a block that
 *  was paused, its tab hidden, is left out: t.pause()). */
export function etaTimer(kind, lanes) {
  let sum = 0, n = 0, paused = false;
  return {
    req(ms) { if (ok(ms)) { sum += ms / 1000; n += 1; } },
    pause() { paused = true; },
    end() { if (!paused && n) etaRecord(kind, n, sum, lanes); return { n, sum }; },
  };
}
