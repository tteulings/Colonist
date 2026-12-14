// v2.0.22 AI Lab: the history of finished Tournament runs (this phone, localStorage, the last 20), pure parts so node can test them.
// A run: { id (start time), end, n, spec (the line-up as set), cfg (mode, shape, tboard, dice, rotate, distinct, nSeats), rows (aggregate
// rows, small), curve? }. The line-up signature ignores seat order and a custom bot's version, so "earlier runs, same line-up" finds them.
export const RUNS_KEY = "colonist.lab.history";
export const RUNS_MAX = 20;
const ROWF = ["key", "label", "n", "wins", "p", "lo", "hi", "fair", "avgVp", "avgTurns"];
export const lineupSig = (spec) => (spec || []).map((k) => String(k).split("@")[0]).slice().sort().join("|");
export function loadRuns(storage) {
  let raw = null;
  try { raw = JSON.parse(storage.getItem(RUNS_KEY) || "null"); } catch (_) { raw = null; }
  return Array.isArray(raw) ? raw.filter((r) => r && Number.isFinite(r.id) && Array.isArray(r.rows) && Array.isArray(r.spec)).map(relabel) : [];
}
/** w55: the three level bots were renamed (Easy -> Basic, Medium -> Advanced, Hard -> Expert); a run saved before keeps the old label in
 *  its rows. Read it under the current name (only for those preset keys: a custom bot may be called anything). */
const OLD_LABEL = { beginner: ["Easy", "Basic"], intermediate: ["Medium", "Advanced"], expert: ["Hard", "Expert"] };
export function relabel(r) {
  if (!r.rows.some((x) => OLD_LABEL[String(x?.key || "").split("@")[0]]?.[0] === x.label)) return r;
  return { ...r, rows: r.rows.map((x) => { const o = OLD_LABEL[String(x?.key || "").split("@")[0]]; return o && x.label === o[0] ? { ...x, label: o[1] } : x; }) };
}
export function saveRuns(storage, runs) { try { storage.setItem(RUNS_KEY, JSON.stringify(runs.slice(0, RUNS_MAX))); return true; } catch (_) { return false; } }
/** Add (or replace, same id) a finished run; newest first, at most RUNS_MAX. Returns the new list. */
export function addRun(runs, run) {
  const r = { ...run, rows: (run.rows || []).map((x) => Object.fromEntries(ROWF.map((f) => [f, x[f]]))), sig: lineupSig(run.spec) };
  return [r, ...runs.filter((x) => x.id !== r.id)].sort((a, b) => b.id - a.id).slice(0, RUNS_MAX);
}
/** Earlier runs with the same line-up as `run` (newest first, `run` itself left out). */
export const sameLineup = (runs, run) => runs.filter((x) => x.id !== run.id && (x.sig || lineupSig(x.spec)) === (run.sig || lineupSig(run.spec)));
/** The runs saved by hand before v2.0.22 ("colonist.lab.runs"), in the new form. */
export function fromOld(old) {
  return (Array.isArray(old) ? old : []).filter((r) => r && Number.isFinite(r.id) && Array.isArray(r.rows)).map((r) => ({ id: r.id, end: r.id, n: r.n, spec: r.who || r.rows.map((x) => x.key), cfg: { mode: r.mode, shape: r.shape, tboard: r.board, dice: r.dice, nSeats: r.nSeats }, rows: relabel(r).rows, sig: lineupSig(r.who || r.rows.map((x) => x.key)) }));
}
