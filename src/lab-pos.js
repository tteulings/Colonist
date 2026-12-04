// v2.0.22 AI Lab: positions to ask a bot about. Your own games first (Past games, src/history.js: a game kept with its review recording
// has the position before every decision you made, and, once reviewed, the review's options with their win chances), else a sample
// position from a bot game played on the spot (same seed every time). A position: { key, base, rec, res, title, gameId, turn }.
import { HistoryStore } from "./history.js?v=2033";
import { unpackRecs } from "./review/pack.js?v=2033";
import { isSeaBoard } from "./maps.js?v=2033";

const hist = new HistoryStore(); // "colonist_history": read only here
const KINDS = ["build", "bank", "buy", "play", "end", "setup", "robber"];
const cache = new Map();
/** Your recent games that can be asked about (kept with a recording; Classic, not Seafarers), newest first. */
export async function myGames(limit = 12) {
  try { await hist.open(); } catch (_) { return []; }
  return hist.metas.filter((m) => m && m.rec && m.me != null && m.mode !== "rush" && !isSeaBoard(m.board) && !m.lab).slice(0, limit);
}
/** The positions of one of your games: your decisions, most at stake first when the game was reviewed (else by turn). */
export async function gamePositions(meta) {
  if (cache.has(meta.id)) return cache.get(meta.id);
  let out = [];
  try {
    const g = await hist.get(meta.id);
    const rv = g?.rv;
    if (rv?.recs && rv.base) {
      const recs = unpackRecs(rv.recs), me = meta.me, res = rv.reviews?.[me]?.results || [];
      const byI = new Map(res.map((x) => [x.i, x]));
      out = recs.map((rec, i) => ({ rec, i, res: byI.get(i) || null })).filter(({ rec }) => rec.pid === me && KINDS.includes(rec.k) && !(rec.k === "build" && rec.a?.free))
        .map(({ rec, i, res: r }) => ({ key: `${meta.id}:${i}`, base: rv.base, rec, res: r && !r.skip && r.cands?.length ? r : null, gameId: meta.id, turn: rec.t, stake: r?.spread ?? null, i }));
      // one position per turn (the first decision of the turn: the turn as it began), most at stake first
      const seen = new Set(); out = out.filter((p) => { if (seen.has(p.turn)) return false; seen.add(p.turn); return true; });
      const mid = Math.max(...out.map((p) => p.turn), 0) * 0.5; // not reviewed: builds around the middle of the game first (the end is often decided)
      out.sort((a, b) => (b.stake ?? -1) - (a.stake ?? -1) || (b.rec.k === "build") - (a.rec.k === "build") || Math.abs(a.turn - mid) - Math.abs(b.turn - mid));
    }
  } catch (e) { console.warn("lab positions", e); }
  cache.set(meta.id, out);
  return out;
}
/** A sample position: a bot game (4 Hard bots, seed 4242) played in the sim frame `g` to turn 14, recorded. */
let sample = null;
export async function samplePositions(g, recordOn) {
  if (sample) return sample;
  const P = g.constructor.labHelpers.AI_PRESETS;
  recordOn(g, true);
  try {
    g._labSimStart([0, 1, 2, 3].map(() => ({ ...P.expert })), { players: 4, map: "random", seed: 4242 });
    let r = { done: false };
    while (!r.done && g.turn < 16) r = g._labSimStep(1);
    const R = g._rv;
    if (!R?.recs?.length || !R.base) return [];
    const base = JSON.parse(JSON.stringify(R.base));
    const seen = new Set();
    sample = R.recs.map((rec, i) => ({ rec, i })).filter(({ rec }) => rec.t >= 8 && ["build", "bank", "buy", "end"].includes(rec.k))
      .filter(({ rec }) => { const k = `${rec.t}:${rec.pid}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .map(({ rec, i }) => ({ key: `sample:${i}`, base, rec: JSON.parse(JSON.stringify(rec)), res: null, gameId: null, turn: rec.t, sample: true, i }))
      .sort((a, b) => (b.rec.k === "build") - (a.rec.k === "build") || Math.abs(a.turn - 14) - Math.abs(b.turn - 14)); // a build first: its options sit on the board
    return sample;
  } finally { recordOn(g, false); }
}
/** The engine's mode for a position's decision. */
export const modeOf = (rec) => (rec.k === "setup" ? "setup" : rec.k === "robber" ? "robber" : "build");
/** The position's state for loadFromStorage (the board layout merged back in). */
export const stateOf = (pos) => ({ ...JSON.parse(pos.rec.st), ...pos.base });
