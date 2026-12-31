// v1.04 Past games: every finished game is kept (this device) and can be opened again.
//
// What is kept per game (IndexedDB "colonist_history", two stores so the list never reads the heavy part):
//   games  – the entry: id, start/end time, mode, board, players + bot level, result, VP, turns, time played,
//            accuracy (+ `mid` when only checked mid-game), star, size.        ~0.6 KB, read all at once
//   blobs  – one gzip (CompressionStream; plain JSON when the browser has none) of
//            { state: serializeState() without the chat log (board, pieces, players, stats event log),
//              rv: the review recording + review result, if the game has one }.   ~3-20 KB gzipped
//   The id is the game's stats.id, so archiving twice (game over, then after the review) updates one entry.
//
// Limits: 50 games that are not starred, 10 MB in total; the oldest un-starred game goes first, starred games
// never go automatically. A full disk / quota error, a private window without IndexedDB: the list says so and
// the game itself is never affected (every call is try/catch, history is best effort).
//
// Opening a past game reuses the real screens: the game is loaded read-only (saveToStorage / clearStorage are
// off while `_histView` is set), the end screen (Stats) or the Replay or the Game review opens on it, and
// "Past games" in the top-left puts your running game back (it stays in localStorage untouched).
// Styles: themes/history.css.
import { histCounts } from "./post-facts.js";
import { isMapBoard, mapName, isSeaBoard, boardKind, randSeaStyle } from "./sim/index.js"; // v1.99.3 // v2.0.1
import { decide } from "./sim/index.js";
import { tallyKinds } from "./review/coach-rules.js";
import { upgradeSpots } from "./review/spot-names.js";
import { oicon } from "./ui-icons.js";
import { dateLocale, num, t } from "./i18n.js";
import { icon, avatarSvg, avatarLive } from "./themes/manager.js";
import * as MG from "./themes/manager.js"; // namespace: a stale manager.js without avatarChar falls back to the seat portrait
/** v1.99.3: the portrait of seat i of a past game, in the character it had then (m.look; an older game: the default characters). */
/** Up to 2.2.36 a deep check that got no answer (the worker had not loaded, or took too long) kept the quick score but was saved as checked, marked err: true (written
 *  nowhere else; a later round that kept the score has `kept`). Those decisions are open again, once: since then such a row gets err: 1. */
const reopenFailed = (rv) => { for (const x of rv?.results || []) if (x.err === true && !x.kept) { x.eng = "m100"; delete x.err; rv.done = false; } };
const seatAv = (m, i, cls, live) => (MG.avatarChar ? MG.avatarChar((m.look || [0, 1, 2, 3, 4, 5])[i] ?? i, cls, live) : live ? avatarLive(i, cls) : avatarSvg(i, cls));
import { BOT_PROFILES, profileMini } from "./bot-profiles.js";
import { profileOf } from "./bot-profile-ui.js";
import { summarize, clsOf, ACC, FMT, rescoreReview, reviewStatus, needsFull } from "./sim/index.js";
import { reviewAvailable } from "./master.js";
import { packRecs, unpackRecs } from "./review/pack.js";
import { Names, dispName } from "./names.js";
import { recapLang } from "./review-recap.js";
import { rowOf, rowKey, ROW_V } from "./lessons-row.js"; // v1.94 the Lessons row of a reviewed game is saved with its list entry

const DB_NAME = "colonist_history";
// A small second copy of the list in localStorage (results and statistics, not the games): when the browser drops the database, the app must not say "No past games yet".
export const HIST_COPY = `${DB_NAME}_copy`; const HIST_LOSTOK = `${DB_NAME}_lostok`, COPY_MAX = 90e3; // characters; 50 games are about 36e3
export const LIMITS = { games: 50, bytes: 10 * 1024 * 1024, nearFull: 0.8 };
// lab-131 the AI Lab keeps the games of its last run in a store of its own (same format), so Past games and its limits are untouched
export const LAB_DB = "colonist_lab", LAB_LIMITS = { games: 50, bytes: 5 * 1024 * 1024, nearFull: 0.8 };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ── storage ─────────────────────────────────────────────────────────────────────────────────────
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = () => no(tx.error || new Error("aborted")); }); // (a failed request aborts too; only then tx.error names the cause)
const isFull = (e) => e?.name === "QuotaExceededError";

async function pack(obj) {
  const json = JSON.stringify(obj);
  try {
    if (typeof CompressionStream === "function") {
      const buf = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
      return { enc: "gz", data: buf, bytes: buf.byteLength };
    }
  } catch (_) { /* fall through to plain JSON */ }
  return { enc: "json", data: json, bytes: json.length };
}
async function unpack(b) {
  if (b.enc === "gz") return JSON.parse(await new Response(new Blob([b.data]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  return JSON.parse(b.data);
}

/** v1.87 the result tag of a past game is a word, not a letter: Won / Lost (Gewonnen / Verloren), Table for a pass & play game. */
export class HistoryStore {
  constructor(name = DB_NAME, limits = LIMITS) { this.name = name; this.lim = limits; this.db = null; this.mem = new Map(); this.mode = "idb"; this.metas = []; this.ready = null; this.full = false; this.pruned = 0; this.budget = limits.bytes; this.onChange = null;
    this.unavailable = false; this.queue = new Map(); this._failAt = 0; // v1.99.5: an open that failed is not a final answer (see open())
    try { if (typeof document !== "undefined") { const kick = () => { if (document.visibilityState === "hidden") return; if (this.unavailable) this.retry(); else if (this.queue.size) this._flush().then(() => this.onChange?.()); }; document.addEventListener("visibilitychange", kick); addEventListener("pageshow", kick); } } catch (_) { /* no DOM */ }
  }

  open() {
    if (this.ready) return this.ready;
    if (this.unavailable && Date.now() - this._failAt < 5000) return Promise.resolve(this); // asked again right after a failure: answer at once
    this.ready = (async () => {
      let ok = false, noIdb = false;
      try { if (typeof indexedDB === "undefined") noIdb = true; } catch (_) { noIdb = true; }
      // v1.99.5 a transient failure (iOS/Android "connection lost", a blocked upgrade, a slow start) must not look like an empty history: retry, then say so
      for (let i = 0; i < 4 && !noIdb && !ok; i += 1) {
        if (i) await new Promise((r) => setTimeout(r, [0, 150, 600, 1500][i]));
        try {
          const r = indexedDB.open(this.name, 1);
          r.onupgradeneeded = () => { r.result.createObjectStore("games", { keyPath: "id" }); r.result.createObjectStore("blobs", { keyPath: "id" }); };
          const db = await req(r);
          let all = await req(db.transaction("games").objectStore("games").getAll()), gone = new Set([...this._goneList(), ...(this._gone || [])]);
          if (!all.length) all = await this._fromCopy(db, gone);
          this.metas = all.filter((m) => !gone.has(m.id));
          this.db = db; ok = true;
          if (this.metas.length < all.length) this._del(all.filter((m) => gone.has(m.id)).map((m) => m.id)).catch(() => {}); // removed by the person while the store could not be reached
          this._copy({ all: true });
        } catch (_) { /* try again */ }
      }
      if (ok) { this.mode = "idb"; this.unavailable = false; this._failAt = 0; } else { this.db = null; this.mode = "memory"; if (!noIdb) { this.unavailable = true; this._failAt = Date.now(); } } // no IndexedDB at all = private window: this tab only
      this._sort();
      if (ok && !this._reo) await this._flush();
      else if (ok) { for (const { meta } of this.queue.values()) if (!this.metas.some((m) => m.id === meta.id)) this.metas.push(meta); this._sort(); } // opened again in the middle of a save: a flush here would wait for that same save
      if (this.unavailable) this.ready = null; // not cached: the next access tries again (retry() / open() after 5 s)
      this.onChange?.();
      if (ok) try { document.dispatchEvent(new Event("colonist:update")); } catch (_) { /* no DOM */ }
      return this;
    })();
    return this.ready;
  }
  /** v1.99.5 the store failed to open: try once more (page visible again). */
  retry() { if (!this.unavailable || this._busy) return Promise.resolve(this); this._busy = true; this.ready = null; this._failAt = 0; return this.open().finally(() => { this._busy = false; }); }
  /** Games that could not be written yet (the store did not open, no room) are tried again: when it opens, after a save that worked, after a removal, when the page is
   *  visible again. put() puts what still does not fit back in the queue. */
  async _flush() {
    if (!this.db || !this.queue.size || this._flushing) return;
    const q = [...this.queue.values()]; this.queue.clear(); this._flushing = true;
    try { for (const { meta, payload, fresh } of q) await this.put(meta, payload, { quiet: true, fresh }); } finally { this._flushing = false; }
  }
  /** The games of the list that are in no store yet: they last until the app closes. */
  get unsaved() { return this.metas.filter((m) => this.isUnsaved(m.id)); }
  isUnsaved(id) { const q = this.queue.get(id); return !!q && q.fresh !== false; }
  /** The browser can close the connection while the app is open; every later call on it fails. Open it once more (one time for all who wait). */
  _reopen(was) {
    if (this.db && this.db !== was) return Promise.resolve(true); // someone else did
    return (this._reo ||= (async () => { try { was?.close(); } catch (_) { /* closed already */ } this.db = null; this.ready = null; this._failAt = 0; await this.open(); return !!this.db; })().finally(() => { this._reo = null; }));
  }
  /** fn on the store; when it fails for another reason than room: once more on a new connection. */
  async _try(fn) {
    const db = this.db;
    try { return await fn(); } catch (e) { if (!db || isFull(e) || e?.name === "DataCloneError" || !(await this._reopen(db))) throw e; return fn(); }
  }
  /** One transaction: write a game and / or take games out. All of it happens or nothing does. */
  async _write(meta, blob, out = []) {
    if (!this.db) { if (blob) this.mem.set(blob.id, blob); out.forEach((id) => this.mem.delete(id)); return; }
    const tx = this.db.transaction(["games", "blobs"], "readwrite"), end = done(tx);
    try {
      if (meta) tx.objectStore("games").put(meta);
      if (blob) tx.objectStore("blobs").put(blob);
      for (const id of out) { tx.objectStore("games").delete(id); tx.objectStore("blobs").delete(id); }
    } catch (e) { end.catch(() => {}); try { tx.abort(); } catch (_) { /* over already */ } throw e; }
    await end;
  }
  _del(ids) { return this._try(() => this._write(null, null, ids)); }
  /** Keep the copy in step: set / out (ids) one change on what is there now (another tab may have written), all: the list as it was just read. It never throws and never
   *  holds more than COPY_MAX: then the oldest go, starred ones last. When a shorter copy cannot be written there is none: a removed game must not come back from it. */
  _copy({ set = null, out = [], all = false }) {
    if (this.name !== DB_NAME || (!this.db && !out.length)) return;
    try {
      const have = localStorage.getItem(HIST_COPY); if (!this.db && have == null) return;
      const drop = new Set([...out, ...(set ? [set.id] : [])]), slim = ({ lr, ...m }) => m;
      let rows = all || have == null ? this.metas.filter((m) => !drop.has(m.id) && !this.isUnsaved(m.id)).map(slim) : this._copyRows().filter((m) => !drop.has(m.id));
      if (set) rows.push(slim(set));
      if (!rows.length) { localStorage.removeItem(HIST_COPY); return; }
      rows.sort((a, b) => !!b.star - !!a.star || b.end - a.end);
      let size = 0; const parts = [];
      for (const m of rows) { const j = JSON.stringify(m); if (size + j.length > COPY_MAX) break; size += j.length + 1; parts.push(j); }
      const text = `[${parts.join(",")}]`;
      if (have === text) return;
      try { localStorage.setItem(HIST_COPY, text); } catch (_) { if (out.length || all) localStorage.removeItem(HIST_COPY); }
    } catch (_) { /* no localStorage: no copy */ }
  }
  _copyRows() { try { const l = JSON.parse(localStorage.getItem(HIST_COPY) || "[]"); return Array.isArray(l) ? l.filter((m) => m?.id && Array.isArray(m.seats)) : []; } catch (_) { return []; } }
  /** The database opened empty but the copy has games the person did not remove: their list entries come back, marked lost (the game itself is gone). */
  async _fromCopy(db, gone) {
    if (this.name !== DB_NAME) return [];
    const rows = this._copyRows().filter((m) => !gone.has(m.id)).map((m) => ({ ...m, lost: 1, rec: false, kb: 0 }));
    if (!rows.length) return [];
    try { localStorage.removeItem(HIST_LOSTOK); } catch (_) { /* the notice shows anyway */ }
    try { const tx = db.transaction("games", "readwrite"), end = done(tx); rows.forEach((m) => tx.objectStore("games").put(m)); await end; } catch (_) { /* shown from the copy; the next start tries again */ }
    return rows;
  }
  _sort() { this.metas.sort((a, b) => b.end - a.end); }
  get count() { return this.metas.length; }
  get bytes() { return this.metas.reduce((a, m) => a + (m.kb || 0), 0); }

  /** The games the person removed on this device (the last 100 ids): a save that was still under way, a review that ends later, another open tab or the next
   *  start must not put them back. In localStorage: read at once, the same for every tab. In memory too, for when that is full or not allowed. */
  _goneList() { try { const l = JSON.parse(localStorage.getItem(`${this.name}_gone`) || "[]"); return Array.isArray(l) ? l : []; } catch (_) { return []; } }
  gone(id) { return !!this._gone?.has(id) || this._goneList().includes(id); }
  _setGone(id) { (this._gone ||= new Set()).add(id); try { localStorage.setItem(`${this.name}_gone`, JSON.stringify([...this._goneList().filter((x) => x !== id), id].slice(-100))); } catch (_) { /* in memory only */ } }

  /** The person puts a removed game back from a file. */
  _unGone(id) { this._gone?.delete(id); try { localStorage.setItem(`${this.name}_gone`, JSON.stringify(this._goneList().filter((x) => x !== id))); } catch (_) { /* full: this session only */ } }

  /** Save a game. Another game is only ever taken out for a game that is new here, and only in the transaction that saves it. What cannot be saved goes to the queue
   *  (hold: false = not needed, the old entry is good enough) and the answer is false; nothing that was kept is lost. */
  async put(meta, payload, { quiet = false, hold = true, fresh } = {}) {
    if (!this._flushing) await this.open(); // (the flush runs inside open(): waiting for it here would wait for ourselves)
    if (this.gone(meta.id)) return false;
    const show = () => { const i = this.metas.findIndex((m) => m.id === meta.id); if (i >= 0) this.metas[i] = meta; else this.metas.push(meta); this._sort(); };
    if (this.unavailable && !this.db) { // v1.99.5 kept in the queue (and shown) until IndexedDB opens; never pruned, never written over IndexedDB from here
      this.queue.set(meta.id, { meta, payload });
      show(); this.full = false; if (!quiet) this.onChange?.();
      return true;
    }
    const isNew = fresh ?? (this.isUnsaved(meta.id) || !this.metas.some((m) => m.id === meta.id));
    const p = await pack(payload);
    meta.kb = p.bytes; delete meta.lost; // (a lost game that is saved again is whole again)
    const blob = { id: meta.id, enc: p.enc, data: p.data };
    if (this.gone(meta.id)) return false; // removed while it was being packed (from here to the transaction nothing waits: a later removal runs after it)
    let out = [];
    try {
      try { await this._try(() => this._write(meta, blob)); } catch (e) {
        if (this.gone(meta.id)) return false;
        out = isNew && isFull(e) ? this._oldest(meta.id).slice(0, 3).map((m) => m.id) : [];
        if (!out.length) throw e;
        await this._write(meta, blob, out); // no room: the oldest go and this one comes, or nothing changes
      }
    } catch (e) {
      if (this.gone(meta.id)) return false;
      if (hold) { this.full = isFull(e); this.queue.set(meta.id, { meta, payload, fresh: isNew }); show(); this.onChange?.(); }
      return false;
    }
    this.full = false;
    this.queue.delete(meta.id);
    if (out.length) { this.metas = this.metas.filter((m) => !out.includes(m.id)); this.pruned += out.length; }
    if (this.gone(meta.id)) return false; // removed while it was being written: the removal's own transaction took it out
    show();
    this._copy({ set: meta, out });
    if (isNew) await this._prune(meta.id);
    if (this.queue.size) await this._flush(); // (does nothing while a flush is running)
    if (!quiet) this.onChange?.();
    return true;
  }
  /** The games that may go to make room: kept in the store, not starred, not this one; the oldest first. */
  _oldest(keep) { return this.metas.filter((m) => !m.star && m.id !== keep && !this.isUnsaved(m.id)).sort((a, b) => a.end - b.end); }
  /** Keep to the limits after a new game was saved. That game stays. */
  async _prune(keep) {
    const c = this._oldest(keep), out = [];
    let n = this.metas.filter((m) => !m.star).length, bytes = this.bytes;
    while (c.length && (n > this.lim.games || bytes > this.budget)) { const m = c.shift(); out.push(m.id); n -= 1; bytes -= m.kb || 0; }
    if (!out.length) return;
    try { await this._del(out); } catch (_) { return; } // still there: the next save tries again
    this.metas = this.metas.filter((m) => !out.includes(m.id));
    this.pruned += out.length;
    this._copy({ out });
  }
  /** v1.94 the stored blob of a game as it is ({ id, enc, data }), not unpacked: the Lessons analysis hands it to its worker */
  async getRaw(id) {
    await this.open();
    const q = this.queue.get(id);
    if (q) return { id, enc: "json", data: JSON.stringify(q.payload) }; // not in the store yet
    try { return (await this._try(() => (this.db ? req(this.db.transaction("blobs").objectStore("blobs").get(id)) : this.mem.get(id)))) || null; } catch (_) { return null; }
  }
  async get(id) {
    try { const b = await this.getRaw(id); return b ? await unpack(b) : null; } catch (_) { return null; }
  }
  /** The person removes a game. */
  async remove(id, quiet = false) {
    this._copy({ out: [id] }); this._setGone(id); this.queue.delete(id); // (the copy first: a shorter one makes room for the note)
    if (!this._flushing) await this.open();
    try { await this._del([id]); } catch (_) { /* the store cannot be reached: open() takes it out later (see _gone) */ }
    this.metas = this.metas.filter((m) => m.id !== id);
    if (this.queue.size) await this._flush(); // there may be room now
    if (!quiet) this.onChange?.();
  }
  async patch(id, fields) {
    const m = this.metas.find((x) => x.id === id);
    if (!m || this.gone(id)) return;
    Object.assign(m, fields);
    if (this.isUnsaved(id)) Object.assign(this.queue.get(id).meta, fields); // written with the game itself
    else try { if (this.db) { await this._try(() => this._write(m)); this._copy({ set: m }); } } catch (_) { /* kept in memory */ }
    this.onChange?.();
  }
  /** How full: our share of the budget and what the device says (navigator.storage.estimate). */
  async usage() {
    let est = null;
    try { est = await navigator.storage?.estimate?.(); } catch (_) { est = null; }
    const share = Math.max(this.bytes / this.budget, this.metas.filter((m) => !m.star).length / this.lim.games);
    const free = est?.quota ? 1 - (est.usage || 0) / est.quota : null;
    return { share, free, count: this.count, bytes: this.bytes, near: this.full || share >= this.lim.nearFull || this.metas.filter((m) => !m.star).length >= this.lim.games - 4 || (free != null && free < 0.05), mode: this.mode };
  }
}

// ── the entry ───────────────────────────────────────────────────────────────────────────────────
const startOf = (id) => { const t = parseInt(String(id).slice(0, 8), 36); return Number.isFinite(t) && t > 1.5e12 && t < 4e12 ? t : Date.now(); };
const PROBLEM = ["lean", "could", "mistake", "blunder", "missed"];
/** The kind of a marked decision, for "your most frequent mistake" (what the review says the better move was). */
const mistKey = (x) => (x.k === "end" && /^(City|Settlement|Road|Development|Ship)/.test(x.best?.label || "") ? "end>build" : x.k);
export const MIST_TEXT = { "end>build": "ended your turn while a build was possible", build: "built something weaker", bank: "a weaker bank trade", robber: "a weaker robber tile", setup: "a weaker set-up spot", end: "ended your turn with a better move left", buy: "a development card at the wrong time", play: "a development card played too early or late" };
/** The v1.99 kinds of one seat's review ({ strong, close, could, err, start, out, triv }), by the one function the review's own tiles use (coach-rules kindOfDecision); null when it cannot be told. */
export function kindsOfReview(rv) {
  try { const n = rv.results.find((x) => x.seats)?.seats?.length || 4; return tallyKinds(decide(rv.results.filter((x) => !x.skip || x.skip === "trivial"), n, rv.pid)); } catch (_) { return null; }
}
/** The history fields of one person's review (accuracy, counts, kinds of mistake, provisional?), from the review and its records alone. */
export function revMeta(recs, rv, pid, prev = null) {
  if (!rv || rv.pid !== pid || !rv.results?.length) return { acc: prev?.acc ?? null, mid: prev?.mid || false };
  const sum = summarize(rv.results), cls = {}, mist = {};
  PROBLEM.forEach((c) => { cls[c] = 0; });
  rv.results.forEach((x) => { const c = clsOf(x); if (PROBLEM.includes(c)) { cls[c] += 1; const k = mistKey(x); mist[k] = (mist[k] || 0) + 1; } });
  const st = reviewStatus(recs, rv);
  return { acc: sum.acc, rn: sum.n, lost: sum.lost, cls, k99: kindsOfReview(rv), mist, prov: !st.complete, mid: !!rv.midCheck, rk: ACC.id, fmt: FMT, rp: [st.deep, rv.total || rv.results.length] };
}
const seatProf = (p, game) => { if (p.isHuman) return {}; const pr = game ? profileOf(game, game.players[p.id] || p) : null; const k = pr?.key || (BOT_PROFILES[p.personality] ? p.personality : "intermediate"); return { prof: k, custom: pr ? pr.custom : !BOT_PROFILES[p.personality], ...(k === "engine" && game?._eng?.v ? { ev: game._eng.v } : {}) }; }; // ev: the version of the new engine that played

/** A game from a file: only the shape the list and the store can hold. */
const importable = (g) => { const m = g?.meta; return !!m && typeof m.id === "string" && /^[\w-]{4,40}$/.test(m.id) && Number.isFinite(m.end) && ["won", "lost", "table"].includes(m.result) && /^\w{1,20}$/.test(String(m.mode)) && /^[\w-]{1,30}$/.test(String(m.board))
  && Array.isArray(m.seats) && m.seats.length > 1 && m.seats.length <= 6 && m.seats.every((s) => s && typeof s === "object" && Number.isFinite(+s.vp)) && Array.isArray(g.state?.players) && g.state.players.length === m.seats.length; };

/** v1.94 the entry gets its Lessons row (about 1 KB, see src/lessons-row.js) when the game has a review of its player; never throws, never blocks the save */
function lessonRow(meta, payload) {
  try { if (meta.me != null && meta.rec && meta.acc != null && payload?.rv?.reviews) { const lr = rowOf(payload, meta); meta.lr = lr || { v: ROW_V, k: rowKey(meta), none: 1 }; } } catch (_) { /* the Lessons make it later, in the background */ }
  return meta;
}
/** w48 tell the games leaderboard (src/games-board.js, opt-in) that a finished game's entry was saved; it sends only a summary, and only when joined. */
const savedEvt = (meta, ok) => { try { if (ok && typeof document !== "undefined") document.dispatchEvent(new CustomEvent("colonist:gameSaved", { detail: meta })); } catch (_) { /* no DOM */ } return ok; };
export const HistoryMixin = {
  _hist: null,
  get hist() { return this._hist || (this._hist = Object.assign(new HistoryStore(), { onChange: () => { this._histChanged?.(); } })); },

  /** The entry of the game on screen (a finished game). */
  _histMeta(acc = undefined, prev = null) {
    const S = this.stats, sea = !!this.sea, rush = this.isRush?.() || this.settings?.mode === "rush";
    const me = this.hotseat ? null : this._me?.();
    const win = this.winner;
    const end = Date.now();
    return {
      id: S.id, v: 1, start: startOf(S.id), end: prev?.end || end,
      mode: rush ? "rush" : "classic", board: sea ? (this.settings?.board === "randsea" ? "randsea" : "seafarers") : isMapBoard(this.settings?.board) || this.settings?.board === "double" || this.settings?.board === "fog" ? this.settings.board : "island", ...(sea && this.settings?.board === "randsea" && this._seaStyle?.() ? { sty: this._seaStyle() } : {}), n: this.players.length, pts: this.winPoints, hot: !!this.hotseat,
      seats: this.players.map((p) => ({ name: p.name, vp: p.victoryPoints, you: !!me && p.id === me.id, ...seatProf(p, this) })),
      look: Array.isArray(this.settings?.look) ? this.settings.look.slice() : undefined,
      me: me ? me.id : null, winner: win ? win.id : null,
      result: !me ? "table" : win === me ? "won" : "lost",
      turns: rush ? (this.rush?.rollNo ?? S.steps.length) : this.turn, ms: S.ms || 0,
      star: prev?.star || false,
      rec: !!this._rv && this._rv.id === S.id && this._rv.recs.length > 0,
      ...(me && this._rv?.id === S.id ? { rd: this._rvTodo?.(me.id).length || 0, ...this._histRev(this._rvOf(me.id), me.id, prev) } : { acc: prev?.acc ?? null }),
      // pass & play (v1.12): each person has their own accuracy / marked moves, under their name
      ...(this.hotseat ? { hn: this._histHn(this._rv?.id === S.id ? this._rv : null, prev?.hn) } : {}),
    };
  },
  /** A name was renamed (or merged into another) in the Names sheet: the entries follow. */
  async histRenameName(from, to) {
    try {
      const H = this.hist; await H.open();
      for (const m of H.metas.filter((x) => x.hn?.some((h) => h.name.toLowerCase() === from.toLowerCase()))) {
        const hn = m.hn.map((h) => (h.name.toLowerCase() === from.toLowerCase() ? { ...h, name: to } : h));
        const seats = m.seats.map((s, i) => (hn.some((h) => h.pid === i && h.name === to) ? { ...s, name: to } : s));
        await H.patch(m.id, { hn, seats });
      }
      this._histChanged?.();
    } catch (_) { /* best effort */ }
  },
  /** Pass & play: one entry per person: { pid, name, rd, acc, rn, cls, mist, prov, mid, rk }. */
  _histHn(R, prevHn = null) {
    return this.players.filter((p) => p.isHuman).map((p) => {
      const prev = (prevHn || []).find((h) => h.pid === p.id) || null;
      const rv = R?.revs?.[p.id] || null;
      const rd = R && this._rv === R ? this._rvTodo?.(p.id).length || 0 : prev?.rd || 0;
      return { pid: p.id, name: p.name, rd, ...this._histRev(rv, p.id, prev, R?.recs) };
    });
  },
  /** What the review has so far (quick round: provisional; deep round done: final): accuracy, class counts, kinds of mistake. */
  _histRev(rv, pid, prev = null, recs = this._rv?.recs) {
    // w75 ONE Accuracy per game (user: the review said 67, Past games 53): the entry carries what the review shows, i.e. the review at the chosen depth
    // (Diep / Super diep re-judge moves from their W gap, src/review-depth.js _dpRv) once a depth result exists; `ad` says which depth it came from
    let v = rv, ad;
    try { if (rv && this._rv?.revs?.[pid] === rv) { const d = this._dpRv?.(pid); if (d?.results?.length) { v = d; ad = this._dpDepth?.(); } } } catch (_) { v = rv; ad = undefined; }
    const o = this._histRevOf(recs, v, pid, prev, ad), lk = this._histLk?.(pid);
    if (lk != null) o.lk = lk; // v2.0.14 the win-chance luck of the user, once it is known (done, 90% of the rolls covered)
    return o;
  },
  /** the entry's review fields of review v (at depth ad: "deep" | "super" | else Standard); also for a review no longer on screen (w76 a Deep run
   *  that ends in the background, src/review-depth.js _dpSave) */
  _histRevOf(recs, v, pid, prev = null, ad = undefined) {
    const o = revMeta(recs, v, pid, prev);
    o.ad = v?.results?.length && (ad === "deep" || ad === "super") ? ad : undefined;
    if (prev?.lk != null) o.lk = prev.lk;
    return o;
  },
  /** the user's luck in win chance as a fraction (4 decimals), or null while it is not known */
  _histLk(pid) {
    try { const LK = this._lkState?.(); if (!LK || LK.na || !LK.done || LK.cover < 0.9 || LK.tot?.[pid] == null || !isFinite(LK.tot[pid])) return null; return Math.round(LK.tot[pid] * 1e4) / 1e4; } catch (_) { return null; }
  },
  /** The review moved on (a round step, stop, done): keep the entry up to date, at most once a second. */
  _histSoon() {
    if (!this.winner || this._replay || this.labMode) return;
    if (this._histT) return; // finding 3: a throttle, not a debounce: a running review saves every few results, a debounce that restarts each time never fired until the run ended
    this._histT = setTimeout(() => { this._histT = 0; (this._histView ? this.histUpdateView() : this.histArchive()); }, 500);
  },
  /** w75 the review's Accuracy changed (a Diep / Super diep run, the depth chosen, Review again): the stored entry follows, so the games list, Past
   *  games and the history average show the review's number. Cheap: it looks only when the depth's signature or the number of results moved. */
  _histAccSync() {
    try {
      if (!this.winner || this._replay || this.labMode || !this.hist?.metas) return;
      const R = this._rv, id = this._histView?.id ?? R?.id, m = id && this.hist.metas.find((x) => x.id === id);
      if (!m || m.me == null || m.hn || R?.id !== id) return;
      const rv = R.revs?.[m.me]; if (!rv?.results?.length) return;
      const k = `${id}|${this._dpSig?.() || ""}|${rv.results.length}|${rv.results.filter((x) => !needsFull(x)).length}`; if (this._histAccK === k) return; this._histAccK = k;
      const o = this._histRev(rv, m.me, m);
      if (o.acc != null && (o.acc !== m.acc || (o.ad || null) !== (m.ad || null) || !!o.prov !== !!m.prov)) this._histSoon();
    } catch (_) { /* best effort: the entry follows at the next save */ }
  },
  /** w76 leaving a past game (Back to the list, another game): what the review shows goes into its entry NOW. A change in the last half second
   *  (the throttle of _histSoon) was lost: its timer fired after Back, when there was no past game on screen any more (histArchive: nothing). */
  _histFlush() {
    try {
      const v = this._histView, R = this._rv; this._histAccK = null; // (opened again: the check runs again)
      if (!v || !R || R.id !== v.id || !this.winner || this._replay || this.labMode) return null;
      const m = this.hist?.metas?.find((x) => x.id === v.id); if (!m) return null;
      let due = !!this._histT;
      if (!due && m.me != null && !m.hn && R.revs?.[m.me]?.results?.length) { const o = this._histRev(R.revs[m.me], m.me, m); due = o.acc != null && (o.acc !== m.acc || (o.ad || null) !== (m.ad || null) || !!o.prov !== !!m.prov); }
      if (!due) return null;
      clearTimeout(this._histT); this._histT = 0;
      return this.histUpdateView().catch(() => false); // (it takes the game and its review now, before they are let go; the write finishes on its own)
    } catch (_) { return null; }
  },
  /** finding 7: write the entry of the game on screen NOW when its review has results the stored entry does not know yet (the Lessons list only has games with an accuracy) */
  async _histNow() {
    if (!this.winner || this._replay || this.labMode) return;
    const R = this._rv, id = this._histView?.id ?? R?.id, m = id && this.hist.metas.find((x) => x.id === id), me = m?.me ?? this._me?.()?.id;
    const fresh = me != null && R?.id === id && (R.revs?.[me]?.results?.length || 0) > 0 && (!m || m.acc == null || this._histT);
    if (!fresh) return;
    clearTimeout(this._histT); this._histT = 0;
    try { await (this._histView ? this.histUpdateView() : this.histArchive()); } catch (_) { /* best effort */ }
  },
  async histUpdateView() {
    const v = this._histView, R = this._rv;
    if (!v || !R || R.id !== v.id) return;
    const m = this.hist.metas.find((x) => x.id === v.id);
    if (!m || (m.me == null && !m.hn)) return;
    const payload = { state: v.state, rv: { base: R.base, recs: packRecs(R.recs), reviews: this._rvAll(R), bots: R.bots ? 1 : 0, ...(R.luck ? { luck: R.luck } : {}), ...(R.recap ? { recap: R.recap } : {}), ...(R.vdAi ? { vdAi: R.vdAi } : {}), ...(R.ai ? { ai: R.ai } : {}), ...(R.engv ? { engv: R.engv } : {}) } };
    const meta = lessonRow({ ...m, ...(m.hn ? { hn: this._histHn(R, m.hn) } : this._histRev(R.revs?.[m.me], m.me, m)), rec: true }, payload);
    savedEvt(meta, await this.hist.put(meta, payload));
  },

  /** Game over (and again when the review finishes): keep this game. Never throws, never waits. */
  histArchive() {
    if (!this.winner || !this.stats?.id || this._replay || this._histView || this.labMode) return Promise.resolve(false);
    const H = this.hist, id = this.stats.id;
    try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch (_) { /* v1.99.5 ask the browser not to evict the history; ignore any failure */ }
    return H.open().then(async () => {
      const prev = H.metas.find((m) => m.id === id) || null;
      const rv = this._rv && this._rv.id === id && this._rv.recs.length ? this._rv : null;
      const state = this.serializeState();
      state.logEntries = [];
      const payload = { state, rv: rv ? { base: rv.base, recs: packRecs(rv.recs), reviews: this._rvAll(rv), bots: rv.bots ? 1 : 0, ...(rv.luck ? { luck: rv.luck } : {}), ...(rv.recap ? { recap: rv.recap } : {}), ...(rv.vdAi ? { vdAi: rv.vdAi } : {}), ...(rv.ai ? { ai: rv.ai } : {}), ...(rv.engv ? { engv: rv.engv } : {}) } : null }; // v1.29 packed records (src/review/pack.js), the bots' decisions too
      const meta = lessonRow(this._histMeta(undefined, prev), payload);
      return savedEvt(meta, await H.put(meta, payload));
    }).catch(() => false);
  },
  /** What the old single-slot storage holds (strings, read before a new game can clear it). */
  histOldSlot() {
    try {
      const save = localStorage.getItem(this.constructor.STORAGE_KEY);
      // v1.98 a FINISHED game still in the slot (closed before its archive was written, or no room then) is rescued on every launch, not only the first
      let finished = false; try { finished = !!save && JSON.parse(save)?.winnerId != null; } catch (_) { /* unreadable */ }
      if (localStorage.getItem("colonist_hist_migrated") === "1" && !finished) return null;
      return { save, rv: localStorage.getItem("colonist_review_v1"), hist: localStorage.getItem("colonist_review_hist_v1") };
    } catch (_) { return null; }
  },

  /** First run: the last game of the old storage becomes the first entry (with its recording and accuracy). */
  async histMigrate(old) {
    if (!old) return;
    if (this.hist.unavailable) return; // v1.99.5 the store is not open: the old slot stays where it is until the next launch
    try {
      const st = old.save ? JSON.parse(old.save) : null;
      if (st?.winnerId != null && st.stats?.id && !this.hist.metas.some((m) => m.id === st.stats.id && !m.lost) && !this.hist.gone(st.stats.id)) {
        const rv = old.rv ? JSON.parse(old.rv) : null;
        const same = rv && rv.id === st.stats.id;
        const recs = same ? (rv.v === 3 ? unpackRecs(rv.recs) : rv.recs) : []; // v1.98 (the recording is stored packed since v1.29)
        const a = (JSON.parse(old.hist || "[]") || []).find((x) => x.id === st.stats.id);
        const winner = st.winnerId, me = (st.players || []).findIndex((p) => p.isHuman);
        const rush = st.settings?.mode === "rush";
        const seats = st.players.map((p, i) => ({ name: p.name, vp: p.victoryPoints, you: i === me, ...seatProf({ ...p, id: i }, null) }));
        const meta = { id: st.stats.id, v: 1, start: startOf(st.stats.id), end: a?.at || Date.now(), mode: rush ? "rush" : "classic", board: st.sea ? (st.settings?.board === "randsea" ? "randsea" : "seafarers") : isMapBoard(st.settings?.board) || st.settings?.board === "double" || st.settings?.board === "fog" ? st.settings.board : "island", ...(st.settings?.board === "randsea" && st.shapeSeed != null ? { sty: randSeaStyle(st.shapeSeed) } : {}), n: seats.length,
          pts: st.settings?.winPoints || 10, hot: false, seats, look: Array.isArray(st.settings?.look) ? st.settings.look.slice() : undefined, me: me >= 0 ? me : null, winner,
          result: me < 0 ? "table" : winner === me ? "won" : "lost", turns: st.turn, ms: st.stats.ms || 0, acc: a?.acc ?? null, mid: !!a?.midCheck, star: false, rec: !!same, rd: same ? recs.filter((r) => r.pid === me).length : 0 };
        st.logEntries = [];
        const revs = same ? (rv.reviews || (rv.review?.results?.length ? { [rv.review.pid]: rv.review } : {})) : {};
        Object.values(revs).forEach((r) => rescoreReview(r));
        if (!(await this.hist.put(meta, { state: st, rv: same ? { base: rv.base, recs: packRecs(recs), reviews: revs, ...(rv.bots ? { bots: 1 } : {}), ...(rv.luck ? { luck: rv.luck } : {}) } : null }))) {
          // no room: the finished game goes back into its slot (the launch cleared it) so the next start tries again; a game started since is never overwritten
          try { if (localStorage.getItem(this.constructor.STORAGE_KEY) == null) localStorage.setItem(this.constructor.STORAGE_KEY, old.save); } catch (_) { /* full */ }
          return;
        }
      }
      localStorage.setItem("colonist_hist_migrated", "1");
    } catch (_) { /* nothing to migrate / private mode */ }
  },

  // ── opening a past game on the real screens ──
  async histView(id, what = "stats", pid = null) {
    const meta = this.hist.metas.find((m) => m.id === id);
    const same = !!meta && this.winner && this.stats?.id === id && !this._histView; // the game on the end screen: use it as it is
    const rec = same ? null : await this.hist.get(id);
    if (!meta || (!same && !rec)) { this._histToast(meta?.lost ? this._histLostTx() : "This game can’t be opened any more."); return; }
    // v2.0.43 where the game was opened from: Back from its review returns there (the list, or Home for a link from elsewhere); kept with the game and in the history entry
    const from = this._histEl ? "list" : "home";
    try { history.replaceState({ ...(history.state || {}), rvFrom: from }, ""); } catch (_) { /* no history */ }
    this.histClose();
    this.menu?.close(); this.home?.close();
    if (!same) {
      this._histFlush(); // w76 a past game on screen (another opened over it): its entry first
      const fromEnd = !!this.winner && !this.home?.open;
      if (!this._histView && !this.onboardingHold && !this.winner) this.saveToStorage(); // the running game is safe in localStorage
      this._cancelPendingWork?.();
      this.removeGameOverOverlay?.();
      this._histView = { id, state: rec.state, fromEnd, from };
      this.onboardingHold = false; this.uiPaused = false;
      this.loadFromStorage(rec.state); // (this resets the recorder: the saved recording goes back in after it)
      // lab-131 a lab game has no person: seat 0 (a person after every load) is the bot it was
      if (this._labBack) this.players.forEach((p, i) => { const sp = rec.state.players?.[i]; if (p.isHuman && sp?.strategy) Object.assign(p, { isHuman: false, strategy: { ...sp.strategy }, personality: sp.personality || p.personality }); });
      const revs = rec.rv ? (rec.rv.reviews || (rec.rv.review?.results?.length ? { [rec.rv.review.pid]: rec.rv.review } : {})) : {}; // (older entries: one review)
      Object.values(revs).forEach((r) => rescoreReview(r)); // v1.21 today's numbers, classes and labels from the saved candidates
      Object.values(revs).forEach((r) => reopenFailed(r));
      Object.values(revs).forEach((r) => upgradeSpots(this, r)); // v1.91 old "6·11·10" spot names become "Grain 6, Lumber 11, …"
      this._rv = rec.rv ? { id, base: rec.rv.base, recs: unpackRecs(rec.rv.recs), res: null, busy: false, ms: 0, revs, queue: [], bots: !!rec.rv.bots, review: this._rvMine?.(revs) || undefined, ...(rec.rv.luck ? { luck: rec.rv.luck } : {}), ...(rec.rv.recap ? { recap: rec.rv.recap } : {}), ...(rec.rv.vdAi ? { vdAi: rec.rv.vdAi } : {}), ...(rec.rv.ai ? { ai: rec.rv.ai } : {}), ...(rec.rv.engv ? { engv: rec.rv.engv } : {}) } : null;
      this._rv?.recs?.length && this._rvFinish?.(false); // v1.11: the missed-chance detectors run for a past game too (no auto review): without this the end screen said "checking…" for ever
    } else if (!document.querySelector(".game-over-overlay")) this.showGameOverOverlay({ quiet: true });
    const ready = () => {
      const ov = document.querySelector(".game-over-overlay");
      if (!ov) return false;
      if (what === "replay") ov.querySelector("[data-replay]")?.click();
      else if ((what === "review" || what === "gamestats") && (pid != null || meta.me != null || meta.hn?.length)) { // lab-131: a bot's review (pid) in a game without people
        this._rvOpenReview?.(pid != null ? pid : meta.me ?? meta.hn[0].pid);
        if (what === "gamestats") window.setTimeout(() => this._gmStatsOpen?.(), 0); // v2.0.43 the ⋯ menu's Stats: the Spel tab with its Game stats page open
      }
      return true;
    };
    let tries = 0;
    const poll = () => { if (!same && (!this._histView || this._histView.id !== id)) return; if (!ready() && tries++ < 60) window.setTimeout(poll, 100); };
    poll();
  },
  /** Back to the list: the game you came from (a running game, or the end screen of the one just played) returns as it was.
   *  v2.0.43 list: false (a past game opened from elsewhere than the list, e.g. a link): back to Home without the list. */
  async histExit({ list = true } = {}) {
    if (this._labBack) { location.href = "./lab.html#tournament"; return; } // lab-131: a lab game opened from the AI Lab goes back there (v2.0.22: to the Tournament page)
    const from = this._histView?.fromEnd;
    this._histFlush(); // w76 the review's Accuracy into the entry before the game is let go
    this._rpExit?.(true);
    this._rvCloseReview?.();
    this.removeGameOverOverlay?.();
    this._histView = null;
    this._rv = null;
    if (from && this._savedFinished()) { this.onboardingHold = false; this.uiPaused = false; this.loadFromStorage(); if (list) this.histOpen(); return; } // the end screen comes back under the list
    this._homeSave = this._hasResumableSave?.() && this.loadFromStorage();
    if (!this._homeSave) this.resetGame();
    this.goHome();
    if (list) this.histOpen();
  },
  /** lab-131 index.html?labgame=ID[&what=replay|review][&pid=N]: open a game of the AI Lab's last run (its own store) on the
   *  real screens (end screen, Replay with the running win chance, a bot's review); leaving goes back to the lab. */
  async histOpenLab(id, what = "stats", pid = null) {
    this._hist = Object.assign(new HistoryStore(LAB_DB, LAB_LIMITS), { onChange: () => { this._histChanged?.(); } });
    this._labBack = true;
    await this.hist.open();
    if (!this.hist.metas.some((m) => m.id === id)) { location.href = "./lab.html"; return; }
    return this.histView(id, what, pid);
  },
  _savedFinished() { try { return JSON.parse(localStorage.getItem(this.constructor.STORAGE_KEY) || "null")?.winnerId != null; } catch (_) { return false; } },
  _histToast(t) { const el = this._histEl?.querySelector(".hs-note"); if (el) { el.textContent = t; el.hidden = false; } },

  // ── the screens ──
  async histOpen() {
    this.histClose();
    const el = document.createElement("div");
    el.className = "hs tm";
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Past games");
    document.body.appendChild(el);
    this._histEl = el;
    this._histF = this._histF || { res: "all", mode: new Set(), rev: false, star: false };
    this._histChanged = () => { if (this._histEl === el) this._histDraw(); };
    el.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (this._pxHmenu && this._pxHmenuClose) this._pxHmenuClose(); else this.histClose(); });
    await this.hist.open();
    this._histDraw();
    this.histRescoreAll();
  },
  /** v1.21 Saved reviews get today's numbers: each reviewed game that is not in the current format is re-scored from its own
   *  candidates (no engine), its list entry (accuracy, counts, kinds of mistake) is rebuilt from the result, one game at a time, quietly. */
  async histRescoreAll() {
    if (this._histRescoring) return;
    this._histRescoring = true;
    try {
      const H = this.hist; await H.open();
      const live = !this._histView && this._rv?.run ? this.stats?.id : null; // a running check writes its own entry
      const todo = H.metas.filter((m) => m.rec && m.id !== live && (m.hn?.length ? m.hn.some((h) => h.acc != null && h.fmt !== FMT) : m.acc != null && m.fmt !== FMT));
      let n = 0;
      for (const m of todo) {
        const rec = await H.get(m.id);
        if (!rec?.rv) continue;
        const reviews = rec.rv.reviews || (rec.rv.review?.results?.length ? { [rec.rv.review.pid]: rec.rv.review } : {});
        Object.values(reviews).forEach((r) => rescoreReview(r));
        const meta = m.hn?.length ? { ...m, hn: m.hn.map((h) => ({ ...h, ...revMeta(rec.rv.recs, reviews[h.pid], h.pid, h) })), fmt: FMT } : { ...m, ...revMeta(rec.rv.recs, reviews[m.me], m.me, m), fmt: FMT };
        if (await H.put(meta, { state: rec.state, rv: { base: rec.rv.base, recs: rec.rv.recs, reviews, ...(rec.rv.bots ? { bots: 1 } : {}), ...(rec.rv.luck ? { luck: rec.rv.luck } : {}), ...(rec.rv.recap ? { recap: rec.rv.recap } : {}), ...(rec.rv.vdAi ? { vdAi: rec.rv.vdAi } : {}), ...(rec.rv.ai ? { ai: rec.rv.ai } : {}), ...(rec.rv.engv ? { engv: rec.rv.engv } : {}) } }, { quiet: true, hold: false })) n += 1;
        else break; // not the moment to write: the old numbers stay, the next open tries again
      }
      if (n) H.onChange?.();
      // the v1.99 counts of the game sheet (real errors, could be better, close calls): a saved game gets them once, from its own review, with the same function the Moves tiles use
      for (const m of H.metas.filter((x) => x.rec && x.acc != null && !x.k99 && !x.hn?.length && x.me != null && x.id !== live)) {
        const rec = await H.get(m.id), rv = rec?.rv?.reviews?.[m.me] || (rec?.rv?.review?.pid === m.me ? rec.rv.review : null), k = rv?.results?.length ? kindsOfReview(rv) : null;
        if (k) await H.patch(m.id, { k99: k });
      }
    } catch (_) { /* best effort: the next open tries again */ }
    this._histRescoring = false;
  },
  histClose() {
    this._histEl?.remove(); this._histEl = null; this._histChanged = null; this._pxHmenu = null; this._pxHdel = null;
  },

  async _histDraw() {
    const el = this._histEl;
    if (!el) return;
    const H = this.hist, F = this._histF;
    const all = H.metas;
    const use = await H.usage();
    if (this._histEl !== el) return;
    const fil = all.filter((m) => (F.res === "all" || m.result === F.res) && (!F.mode.size || F.mode.has(isSeaBoard(m.board) ? "seafarers" : m.board === "double" ? "big" : m.board === "fog" ? "fog" : m.mode)) && (!F.rev || m.acc != null) && (!F.star || m.star));
    const n = (f) => all.filter(f).length;
    const seg = [["all", "All", all.length], ["won", "Won", n((m) => m.result === "won")], ["lost", "Lost", n((m) => m.result === "lost")]];
    const chips = [["classic", "Classic"], ["rush", "Rush"], ["seafarers", "Seafarers"], ...(all.some((m) => m.board === "double") ? [["big", "Roar Special"]] : []), ...(all.some((m) => m.board === "fog") ? [["fog", "Fog"]] : [])]; // w51 the Big board's chip once one is played
    const scroll = el.querySelector(".hs-scroll")?.scrollTop || 0, HC = histCounts(seg.map(([k, , v]) => [k, v]));
    el.innerHTML = `<div class="hs-bar"><button type="button" class="hs-x" data-hclose aria-label="Back">${CHEV_L}</button><div><h3>Past games</h3><small>${all.length ? `${HC.ph("{n} on this device", { n: ["h.cnt.all:-"] })}${H.mode === "memory" ? " · until you close this tab" : ""}` : "Finished games are kept here"}</small></div></div>
      <div class="hs-scroll">
        ${this._histBanner(use)}
        <p class="hs-note" role="status" hidden></p>
        ${this._histProgress(all)}
        ${all.length ? `<div class="hs-filters"><div class="hs-seg" role="radiogroup" aria-label="Result">${seg.map(([k, l, c]) => `<button type="button" role="radio" aria-checked="${F.res === k}" data-hres="${k}" class="${F.res === k ? "on" : ""}">${l}<i>${HC.n(`h.cnt.${k}:-`)}</i></button>`).join("")}</div>
          <div class="hs-chips">${chips.map(([k, l]) => `<button type="button" aria-pressed="${F.mode.has(k)}" data-hmode="${k}" class="${F.mode.has(k) ? "on" : ""}">${l}</button>`).join("")}<button type="button" aria-pressed="${F.rev}" data-hrev class="${F.rev ? "on" : ""}">Reviewed</button><button type="button" aria-pressed="${F.star}" data-hstar class="${F.star ? "on" : ""}">${STAR(true)}Starred</button></div></div>` : ""}
        ${all.length ? (fil.length ? `<ul class="hs-list">${fil.map((m) => this._histRow(m)).join("")}</ul>` : `<div class="hs-none"><b>No game matches</b><p>Try another filter.</p><button type="button" class="hs-btn" data-hreset>Show all games</button></div>`) : this._histEmpty()}
      </div>`;
    el.querySelector(".hs-scroll").scrollTop = scroll;
    el.querySelector("[data-hclose]").addEventListener("click", () => this.histClose());
    el.querySelector("[data-hinfo]")?.addEventListener("click", () => { this._histInfo = !this._histInfo; this._histDraw(); });
    el.querySelectorAll("[data-hwho]").forEach((b) => b.addEventListener("click", () => { this._histWho = b.dataset.hwho; this._histDraw(); }));
    el.querySelectorAll("[data-hres]").forEach((b) => b.addEventListener("click", () => { F.res = b.dataset.hres; this._histDraw(); }));
    el.querySelectorAll("[data-hmode]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.hmode; F.mode.has(k) ? F.mode.delete(k) : F.mode.add(k); this._histDraw(); }));
    el.querySelector("[data-hrev]")?.addEventListener("click", () => { F.rev = !F.rev; this._histDraw(); });
    el.querySelector("[data-hstar]")?.addEventListener("click", () => { F.star = !F.star; this._histDraw(); });
    el.querySelector("[data-hreset]")?.addEventListener("click", () => { F.res = "all"; F.mode.clear(); F.rev = F.star = false; this._histDraw(); });
    el.querySelectorAll("[data-hreload]").forEach((b) => b.addEventListener("click", () => location.reload()));
    el.querySelector("[data-hfile]")?.addEventListener("click", () => this.histPickFile());
    el.querySelector("[data-hplay]")?.addEventListener("click", () => { this.histClose(); this.goHome(); });
    el.querySelector("[data-hlostok]")?.addEventListener("click", () => { try { localStorage.setItem(HIST_LOSTOK, "1"); } catch (_) { /* it comes back next time */ } this._histDraw(); });
    el.querySelector("[data-hfree]")?.addEventListener("click", async () => { const old = H.metas.filter((m) => !m.star).sort((a, b) => a.end - b.end).slice(0, 10); for (const m of old) await H.remove(m.id, true); H.full = H.full && H.queue.size > 0; H.onChange?.(); });
    el.querySelectorAll("[data-hrow]").forEach((b) => b.addEventListener("click", () => this._histOpenGame(b.dataset.hrow)));
    el.querySelectorAll("[data-hrstar]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); this._histStar(b.dataset.hrstar); }));
  },
  async _histStar(id) {
    const m = this.hist.metas.find((x) => x.id === id);
    if (!m) return;
    await this.hist.patch(id, { star: !m.star });
    if (!m.star) return;
    try { navigator.storage?.persist?.(); } catch (_) { /* optional: asks the browser not to evict this */ }
  },

  /** "Your progress": accuracy over time, win rate, marked moves per game, the most frequent kind of mistake. */
  /** One row per person per game: pass & play games count under each name; one-person games under "You". */
  _histEntries(all) {
    const out = [];
    all.forEach((m) => {
      if (m.hot && m.hn?.length) m.hn.forEach((h) => out.push({ ...h, end: m.end, result: m.winner === h.pid ? "won" : "lost", who: h.name }));
      else if (m.me != null) out.push({ ...m, who: "You" });
    });
    return out;
  },
  _histProgress(all) {
    const ents = this._histEntries(all);
    const cnt = {};
    ents.forEach((e) => { cnt[e.who] = (cnt[e.who] || 0) + 1; });
    const names = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
    const me = Names.me();
    let who = names.includes(this._histWho) ? this._histWho : names.find((n) => me && n.toLowerCase() === me.toLowerCase()) || names[0];
    this._histWho = who;
    const old = ents.filter((e) => e.who === who).sort((a, b) => a.end - b.end);
    const fin = old.filter((m) => m.result === "won" || m.result === "lost");
    const rev = old.filter((m) => m.acc != null && !m.prov && m.rn && m.cls);
    if (fin.length < 2 && rev.length < 2 && names.length < 2) return "";
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const trend = (v, dec = 0, good = 1) => { const f = 10 ** dec, d = Math.round(v * f) / f; return !d ? "" : `<i class="pg-d ${d * good > 0 ? "up" : "down"}">${d > 0 ? "▲" : "▼"}${num(Math.abs(d), dec)}</i>`; }; // v1.91: Dutch decimals use a comma everywhere
    // accuracy: only games checked after play, with the review settings of the latest one
    const kNow = rev.length ? rev[rev.length - 1].rk : null;
    const pts = rev.filter((m) => !m.mid && m.rk === kNow);
    let accHtml = `<div class="pg-t"><b>–</b><small>Accuracy</small></div>`, spark = "";
    if (pts.length) {
      const last = pts.slice(-5), prev = pts.slice(-10, -5);
      accHtml = `<div class="pg-t"><b>${Math.round(avg(last.map((m) => m.acc)))}${prev.length ? trend(avg(last.map((m) => m.acc)) - avg(prev.map((m) => m.acc))) : ""}</b><small>Accuracy · last ${last.length}</small></div>`;
    }
    if (pts.length >= 2) {
      // v1.88: a small chart in the app's chart style (the Win chance tab): % axis with grid lines, "oldest / latest" under the ends, the last value beside its dot
      const v = pts.slice(-12).map((m) => m.acc), lo = Math.floor(Math.min(...v, 70) / 10) * 10, hi = Math.min(100, Math.ceil(Math.max(...v, 90) / 10) * 10), W = 318, H = 112, X0 = 30, X1 = W - 10, T = 14, B = H - 18;
      const X = (i) => X0 + 6 + (i / (v.length - 1)) * (X1 - X0 - 12), Y = (a) => T + (1 - (a - lo) / (hi - lo)) * (B - T), mid = Math.round((lo + hi) / 2);
      const grid = [lo, mid, hi].map((t) => `<line x1="${X0}" x2="${X1}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" class="pg-grid"/><text x="${X0 - 5}" y="${(Y(t) + 3.5).toFixed(1)}" text-anchor="end" class="pg-ax">${t}</text>`).join("");
      const lx = X(v.length - 1), ly = Y(v[v.length - 1]);
      spark = `<p class="pg-cap">Accuracy <small>last ${v.length} reviewed games</small></p><svg class="pg-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Accuracy of your last ${v.length} reviewed games, oldest first: ${v.join(", ")}">${grid}<path d="${v.map((a, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(a).toFixed(1)}`).join("")}" class="pg-line"/>${v.map((a, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(a).toFixed(1)}" r="${i === v.length - 1 ? 4.2 : 2.8}" class="pg-dot"/>`).join("")}<text x="${lx.toFixed(1)}" y="${(ly - 9).toFixed(1)}" text-anchor="end" class="pg-val">${v[v.length - 1]}</text><text x="${X0}" y="${H - 3}" class="pg-ax">oldest</text><text x="${X1}" y="${H - 3}" text-anchor="end" class="pg-ax">latest</text></svg>`;
    }
    // wins
    const won = fin.filter((m) => m.result === "won").length, l10 = fin.slice(-10);
    const winHtml = fin.length ? `<div class="pg-t"><b>${Math.round((100 * won) / fin.length)}%</b><small>Won ${won} of ${fin.length}</small><span class="pg-wl" aria-hidden="true">${l10.map((m) => `<i class="${m.result}"></i>`).join("")}</span></div>` : "";
    // marked moves per game
    const per = rev.map((m) => ({ c: (m.cls.lean || 0) + (m.cls.could || 0) + (m.cls.missed || 0), m: m.cls.mistake || 0, b: m.cls.blunder || 0 }));
    let markHtml = `<div class="pg-t"><b>–</b><small>Marked moves</small></div>`, bars = "";
    if (per.length) {
      const tot = (p) => p.c + p.m + p.b, last = per.slice(-5), prev = per.slice(-10, -5);
      markHtml = `<div class="pg-t"><b>${num(avg(last.map(tot)), 1)}${prev.length ? trend(avg(last.map(tot)) - avg(prev.map(tot)), 1, -1) : ""}</b><small>Marked per game</small></div>`;
    }
    if (per.length >= 2) {
      const v = per.slice(-12), mx = Math.max(4, ...v.map((p) => p.c + p.m + p.b)), W = 318, H = 98, X0 = 30, X1 = W - 10, T = 8, B = H - 18, bw = (X1 - X0) / v.length, Yb = (n) => B - (n / mx) * (B - T);
      const grid = (mx % 2 ? [0, mx] : [0, mx / 2, mx]).map((t) => `<line x1="${X0}" x2="${X1}" y1="${Yb(t).toFixed(1)}" y2="${Yb(t).toFixed(1)}" class="pg-grid"/><text x="${X0 - 5}" y="${(Yb(t) + 3.5).toFixed(1)}" text-anchor="end" class="pg-ax">${t}</text>`).join("");
      bars = `<p class="pg-cap">Marked moves <small>per reviewed game</small></p><svg class="pg-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Marked moves per game, oldest first: ${v.map((p) => p.c + p.m + p.b).join(", ")}">${grid}${v.map((p, i) => { let y = B; return [["b", p.b], ["m", p.m], ["c", p.c]].map(([k, n]) => { const h = (n / mx) * (B - T); y -= h; return h ? `<rect x="${(X0 + i * bw + 2).toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" class="pg-${k}"/>` : ""; }).join(""); }).join("")}<text x="${X0}" y="${H - 3}" class="pg-ax">oldest</text><text x="${X1}" y="${H - 3}" text-anchor="end" class="pg-ax">latest</text></svg><p class="pg-key"><i class="pg-c"></i>could be better <i class="pg-m"></i>mistake <i class="pg-b"></i>blunder</p>`;
    }
    // the most frequent kind of mistake
    const mist = {}; let all2 = 0;
    rev.forEach((m) => Object.entries(m.mist || {}).forEach(([k, n]) => { mist[k] = (mist[k] || 0) + n; all2 += n; }));
    const top = Object.entries(mist).sort((a, b) => b[1] - a[1])[0];
    const topHtml = top && all2 >= 3 ? `<p class="pg-top"><b>Most missed:</b> ${MIST_TEXT[top[0]] || top[0]} <small>${top[1]} of ${all2} marked moves</small></p>` : "";
    const need = rev.length < 2 ? `<p class="pg-top dim">Review ${2 - rev.length} more game${rev.length === 1 ? "" : "s"} to see your accuracy trend.</p>` : "";
    return `<section class="hs-prog" aria-label="${names.length > 1 ? esc(who) + "’s progress" : "Your progress"}"><div class="pg-h"><h4>${names.length > 1 ? "Progress" : "Your progress"}</h4><button type="button" class="pg-i" data-hinfo aria-expanded="${!!this._histInfo}" aria-label="What do these numbers mean?"></button></div>
      ${names.length > 1 ? `<div class="pg-who" role="radiogroup" aria-label="Progress of">${names.slice(0, 6).map((n) => `<button type="button" role="radio" aria-checked="${n === who}" class="${n === who ? "on" : ""}" data-hwho="${esc(n)}">${esc(n)}<small>${cnt[n]} game${cnt[n] === 1 ? "" : "s"}</small></button>`).join("")}</div>` : ""}
      <div class="pg-tiles">${accHtml}${winHtml}${markHtml}</div>${spark}${bars}${topHtml}${need}
      ${this._histInfo ? `<div class="pg-info" role="note"><p><b>Accuracy</b> averages the games reviewed after play (deep Monte Carlo, 1000 futures), with the same review settings; games you had checked during play are left out, and so is a review that is still provisional.</p><p><b>Marked moves</b> are the could be better, mistake and blunder moves of each reviewed game (missed chances count as could be better).</p><p><b>Most missed</b> is the kind of move behind most of them.</p><p>Trends compare your last 5 reviewed games with the 5 before.</p></div>` : ""}</section>`;
  },

  _histBanner(u) {
    const H = this.hist;
    if (H.unavailable) return H.metas.length ? this._histDown(true) : ""; // with no game to show, the empty state below carries the notice
    if (H.mode === "memory") return `<aside class="hs-ban warn" role="status">${WARN}<div><b>Private window</b><p>This browser doesn’t let Colonist save games here. Your past games last until you close this tab.</p></div></aside>`;
    if (H.full || H.queue.size) return this._histUnsaved();
    const lost = this._histLost(); if (lost) return lost;
    if (u.near) return `<aside class="hs-ban" role="status">${WARN}<div><b>Storage almost full</b><p>${H.metas.filter((m) => !m.star).length} of ${LIMITS.games} games kept · ${kb(u.bytes)} used. ${u.free != null && u.free < 0.05 ? "This device is nearly out of space. " : ""}When it is full the oldest games are removed first; star the ones to keep.</p>
      <div class="hs-meter" role="img" aria-label="${Math.round(u.share * 100)} percent used"><i style="width:${Math.min(100, Math.round(u.share * 100))}%"></i></div><button type="button" class="hs-btn" data-hfree>Delete the 10 oldest</button></div></aside>`;
    if (H.pruned) return `<aside class="hs-ban" role="status"><div><b>${H.pruned} old game${H.pruned > 1 ? "s were" : " was"} removed</b><p>Only ${LIMITS.games} games are kept; starred games stay.</p></div></aside>`;
    return "";
  },

  /** The database was empty and the list came back from the small copy: say what is gone and what is not. */
  _histLost() {
    const n = this.hist.metas.filter((m) => m.lost).length, nl = recapLang() === "nl", one = n === 1; if (!n) return "";
    try { if (localStorage.getItem(HIST_LOSTOK)) return ""; } catch (_) { /* show it */ }
    const head = nl ? (one ? "1 spel is van dit apparaat verdwenen" : `${n} spellen zijn van dit apparaat verdwenen`) : one ? "1 game is gone from this device" : `${n} games are gone from this device`;
    const what = nl ? `De uitslag${one ? "" : "en"} en statistieken zijn er nog. ${one ? "Het spel zelf kun" : "De spellen zelf kun"} je niet meer openen, terugkijken of laten beoordelen.` : `The result${one ? "" : "s"} and statistics are still here. The game${one ? " itself" : "s themselves"} can’t be opened, replayed or reviewed any more.`;
    return `<aside class="hs-ban warn" role="status" data-hlost>${WARN}<div data-i18n-skip><b>${head}</b><p>${what}</p><button type="button" class="hs-btn" data-hlostok>${nl ? "Begrepen" : "Got it"}</button></div></aside>`;
  },
  _histLostTx() { return recapLang() === "nl" ? "Dit spel zelf is verdwenen; alleen de uitslag is er nog." : "This game itself is gone; only its result is left."; },
  /** What could not be written: new games (they last until the app closes) or only the last change to a kept game. The kept games are all still there. */
  _histUnsaved() {
    const H = this.hist, nl = recapLang() === "nl", n = H.unsaved.length, one = n === 1;
    const head = !n ? (nl ? "De laatste wijziging is niet bewaard" : "The last change wasn’t saved") : nl ? `${n} ${one ? "spel is" : "spellen zijn"} nog niet bewaard` : `${n} game${one ? " isn’t" : "s aren’t"} saved yet`;
    const why = H.full ? (nl ? "Er is geen ruimte meer op dit apparaat." : "This device has no room left.") : nl ? "Opslaan lukte niet." : "Saving didn’t work.";
    const what = !n ? (nl ? "Het spel zelf is er nog." : "The game itself is still there.") : nl ? `${one ? "Het blijft" : "Ze blijven"} hier tot je de app sluit. Je andere spellen zijn er nog.` : `${one ? "It stays" : "They stay"} here until you close the app. Your other games are still there.`;
    const next = H.full ? (nl ? "Maak ruimte, dan probeert de app het opnieuw." : "Free some room and the app tries again.") : nl ? "De app probeert het vanzelf opnieuw." : "The app tries again by itself.";
    return `<aside class="hs-ban warn" role="status">${WARN}<div data-i18n-skip><b>${head}</b><p>${why} ${what} ${next}</p>${H.full ? `<button type="button" class="hs-btn" data-hfree>${nl ? "Verwijder de 10 oudste" : "Delete the 10 oldest"}</button>` : ""}</div></aside>`;
  },

  /** v1.99.5 the store could not be opened: say so (and offer Reload) instead of "No past games yet". */
  _histDown(banner) {
    const nl = recapLang() === "nl", msg = nl ? "Je spellen konden niet geladen worden. Herlaad de app." : "Your games couldn’t be loaded. Reload the app.", btn = nl ? "Herlaad" : "Reload";
    return banner ? `<aside class="hs-ban warn" role="alert">${WARN}<div><b data-i18n-skip>${msg}</b><button type="button" class="hs-btn pri" data-hreload data-i18n-skip>${btn}</button></div></aside>`
      : `<section class="hs-empty" role="alert"><h4 data-i18n-skip>${msg}</h4><button type="button" class="hs-btn pri" data-hreload data-i18n-skip>${btn}</button></section>`;
  },
  _histEmpty() {
    if (this.hist.unavailable) return this._histDown(false);
    return `<section class="hs-empty"><svg viewBox="0 0 120 96" aria-hidden="true"><rect x="22" y="16" width="76" height="64" rx="10" class="e-card"/><path d="M36 36h48M36 50h34M36 64h40" class="e-line"/><circle cx="90" cy="70" r="16" class="e-badge"/><path d="M90 61v10l7 4" class="e-hand"/></svg>
      <h4>No past games yet</h4><p>Every game you finish is kept here on this device: replay it, see the stats, or have it reviewed.</p>
      <button type="button" class="hs-btn pri" data-hplay>Start a game</button><button type="button" class="hs-btn" data-hfile>Put games back from a file</button></section>`;
  },

  /** "3x Medium" / "Trader · Shark · Builder": the bots' profiles with their mini emblems. */
  _histBots(m, long = false) {
    const g = new Map();
    m.seats.forEach((s) => { if (s.prof) { const k = `${s.prof}${s.custom ? "~" : ""}`; g.set(k, (g.get(k) || 0) + 1); } });
    return [...g].map(([k, n]) => { const c = k.endsWith("~"), key = c ? k.slice(0, -1) : k; return `<span class="hs-bot">${profileMini(key, 16)}${n > 1 ? `${n}×` : ""} ${c ? "Custom" : esc(BOT_PROFILES[key]?.label || key)}</span>`; }).join("");
  },
  _histAcc(m, name = "") {
    if (m.acc == null) return "";
    return `<span class="hs-acc${m.prov ? " prov" : ""}" title="Game review accuracy${m.prov ? ", provisional" : ""}${m.mid ? " (checked during the game)" : ""}">${m.mid ? `<i class="mid" title="Checked during the game" aria-hidden="true"></i>` : ""}<small${name ? "" : ' data-nl="Precisie"'}>${name ? esc(name) : "Accuracy"}</small>${m.prov ? "~" : ""}${m.acc}</span>`;
  },
  _histRow(m) {
    const w = m.seats[m.winner];
    const t = m.result === "won" ? `Won with ${m.seats[m.me].vp} points` : m.result === "lost" ? `Lost to ${esc(dispName(w?.name) || "a bot")}` : `${esc(dispName(w?.name) || "?")} won`;
    const res = m.result === "won" ? "won" : m.result === "lost" ? "lost" : "table"; // v1.91: the result is said once, by the title; the card's left edge carries its colour (no second tag to overlap the title)
    const kind = boardKind(m);
    return `<li><div class="hs-row ${res}" data-hrow="${m.id}" role="button" tabindex="0" aria-label="${t}, ${when(m.end)}">
      <div class="hs-main"><b>${t}</b><small>${when(m.end)} · ${kind}</small></div>
      <button type="button" class="hs-star${m.star ? " on" : ""}" data-hrstar="${m.id}" aria-pressed="${!!m.star}" aria-label="${m.star ? "Unstar" : "Keep with a star"}">${STAR(m.star)}</button>
      <div class="hs-foot"><span class="hs-sc">${m.seats.map((s, i) => `<span class="${i === m.winner ? "win" : ""}" title="${esc(dispName(s.name))}">${seatAv(m, i, i === m.winner ? "hs-av av-tap" : "hs-av", i === m.winner)}<b>${s.vp}</b></span>`).join("")}</span><span class="hs-dur">${dur(m.ms)}</span></div>
      <div class="hs-foot2"><span class="hs-bots">${this._histBots(m)}</span>${m.hot && m.hn?.length ? m.hn.map((h) => this._histAcc(h, h.name)).join("") : this._histAcc(m)}</div></div></li>`;
  },

  /** v2.0.24 "Open" on a past game goes straight to its post-game review (it starts or queues there when it has not been checked yet);
   *  a game that cannot be reviewed (pass & play without a person, no recording, no background review in this browser) opens on its end screen. */
  _histOpenGame(id) {
    const m = this.hist.metas.find((x) => x.id === id);
    if (!m) return;
    if (m.lost) { this._histToast(this._histLostTx()); return; }
    if (this._histReviewable(m)) return this.histView(id, "review", m.me == null && m.hot && m.hn?.length ? m.hn[0].pid : null);
    return this.histView(id, "stats");
  },
  _histReviewable(m) { return !!m && (m.me != null || !!(m.hot && m.hn?.length)) && !!m.rec && reviewAvailable(); },

  /** Export one game as a file (JSON; the same shape the store keeps, readable by a later import). */
  async histExport(id) {
    const m = this.hist.metas.find((x) => x.id === id), rec = await this.hist.get(id);
    if (!m || !rec) return;
    const blob = new Blob([JSON.stringify({ format: "colonist-game", v: 1, meta: m, ...rec })], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `colonist-${new Date(m.end).toISOString().slice(0, 10)}-${m.id}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },

  /** Games from a file back into Past games: "Save my data" (all games) or "Export file" (one game). A whole game that is there stays as it is; settings in the file are not used. */
  histPickFile() {
    const i = document.createElement("input"); i.type = "file"; i.accept = ".json,application/json"; i.hidden = true; i.dataset.himport = "";
    i.addEventListener("change", () => { const f = i.files?.[0]; i.remove(); if (f) this.histImport(f); }); i.addEventListener("cancel", () => i.remove());
    document.body.appendChild(i); i.click();
  },
  async histImport(file) {
    const nl = recapLang() === "nl", H = this.hist, say = async (text) => { try { (await import("./toast.js")).toast?.({ text, ms: 6000 }); } catch (_) { /* no toast */ } };
    let list;
    try { const d = JSON.parse(await file.text()); list = d?.format === "colonist-game" ? [d] : d?.app === "katan" && Array.isArray(d.games) ? d.games : null; } catch (_) { list = null; }
    list = list?.filter(importable);
    if (!list?.length) { say(nl ? "In dit bestand staan geen spellen." : "There are no games in this file."); return { added: 0, there: 0, failed: 0 }; }
    await H.open();
    const r = { added: 0, there: 0, failed: 0 }, room = H.lim.games - H.metas.filter((m) => !m.star).length;
    let free = Math.max(0, room);
    for (const g of list.sort((x, y) => y.meta.end - x.meta.end)) { // the newest first; never at the cost of a game that is there
      const m = H.metas.find((x) => x.id === g.meta.id);
      if (m && !m.lost) { r.there += 1; continue; }
      if (!m && !g.meta.star) { if (!free) { r.failed += 1; continue; } free -= 1; }
      H._unGone(g.meta.id);
      if (await H.put({ ...g.meta, ...(m?.star ? { star: true } : {}) }, { state: g.state, rv: g.rv || null }, { quiet: true, hold: false, fresh: false })) r.added += 1; else r.failed += 1;
    }
    H.onChange?.(); this._histChanged?.();
    try { document.dispatchEvent(new Event("colonist:update")); } catch (_) { /* no DOM */ }
    const n = (k, one, more) => `${k} ${k === 1 ? one : more}`;
    say([r.added || !r.there ? (nl ? `${n(r.added, "spel", "spellen")} teruggezet` : `${n(r.added, "game", "games")} put back`) : "", r.there ? (nl ? `${r.there} stond${r.there === 1 ? "" : "en"} er al` : `${r.there} already here`) : "", r.failed ? (nl ? `${r.failed} paste${r.failed === 1 ? "" : "n"} niet` : `${r.failed} didn’t fit`) : ""].filter(Boolean).join(" · "));
    return r;
  },

  /** End screen line: "Saved to Past games" + the star + a link. */
  _histEndLine(ov) {
    if (!ov || ov.querySelector(".hs-saved") || this._histView) return;
    const row = document.createElement("div");
    row.className = "hs-saved";
    ov.querySelector(".gs-rbtns")?.before(row);
    const draw = () => {
      const m = this.hist.metas.find((x) => x.id === this.stats?.id);
      const nl = recapLang() === "nl";
      const h = m && this.hist.isUnsaved(m.id) ? `<span data-i18n-skip>${WARN}${nl ? "Nog niet bewaard: blijft tot je de app sluit" : "Not saved yet: stays until you close the app"}</span><button type="button" class="hs-link" data-elist>Past games ›</button>` : m ? `<span>${CHECK}Saved to Past games</span><button type="button" class="hs-star${m.star ? " on" : ""}" data-estar aria-pressed="${!!m.star}">${STAR(m.star)}<em>${m.star ? "Kept" : "Keep"}</em></button><button type="button" class="hs-link" data-elist>All games ›</button>`
        : this.hist.mode === "memory" || this.hist.full ? `<span>${WARN}Not saved: no room on this device</span><button type="button" class="hs-link" data-elist>Past games ›</button>` : `<span class="dim">Saving…</span>`;
      if (row.__h === h) return; // v1.29 the review saves often while the others are checked: redraw only when it says something new
      row.__h = h; row.innerHTML = h;
      row.querySelector("[data-estar]")?.addEventListener("click", () => this._histStar(m.id));
      row.querySelector("[data-elist]")?.addEventListener("click", () => { this._histEndOpen = true; this.histOpen(); });
    };
    draw();
    const prev = this.hist.onChange;
    this.hist.onChange = () => { prev?.(); if (row.isConnected) draw(); };
    row._draw = draw;
  },
};

// ── helpers & icons ─────────────────────────────────────────────────────────────────────────────
const CHEV_L = `<svg viewBox="0 0 20 20" class="ic" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const STAR = (on) => `<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z" fill="${on ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>`;
const PLAY = `<svg viewBox="0 0 14 16" class="ic" aria-hidden="true"><path d="M1 1.2v13.6c0 .8.9 1.3 1.6.8l10.2-6.8c.6-.4.6-1.2 0-1.6L2.6.4C1.9-.1 1 .4 1 1.2z" fill="currentColor"/></svg>`;
const BARS = `<svg viewBox="0 0 20 20" class="ic" aria-hidden="true"><path fill="currentColor" d="M3 11h3v6H3zM8.5 4h3v13h-3zM14 8h3v9h-3z"/></svg>`;
const DOWN = `<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const TRASH = `<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const WARN = `<svg viewBox="0 0 24 24" class="ic hs-wi" aria-hidden="true"><path d="M12 3.5 22 20H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v4.5M12 17.2v.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
const CHECK = `<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
export const HISTORY_ICON = oicon("history");

function dur(ms) { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; }
export const HIST_IC = { STAR, PLAY, BARS, DOWN, TRASH };
export function kb(b) { return b < 1024 ? `${b} B` : `${num(b / 1024, b < 10240 ? 1 : 0)} KB`; }
function when(ts, long = false) {
  const d = new Date(ts), n = new Date(), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(n) - day(d)) / 864e5), hm = d.toLocaleTimeString(dateLocale(), { hour: "2-digit", minute: "2-digit", hour12: false });
  const nice = diff === 0 ? t("Today") : diff === 1 ? t("Yesterday") : diff < 7 ? d.toLocaleDateString(dateLocale(), { weekday: "short" }) : d.toLocaleDateString(dateLocale(), { day: "numeric", month: "short", ...(d.getFullYear() !== n.getFullYear() ? { year: "numeric" } : {}) });
  return long ? `${d.toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "short" })} · ${hm}` : `${nice} ${hm}`;
}

/** Wire it into the game class: no writes while a past game is open, archive at game over / review done. */
export function installHistory(Cls) {
  const P = Cls.prototype;
  const wrap = (name, fn) => { const orig = P[name]; if (!orig) return; P[name] = function (...a) { return fn.call(this, orig, ...a); }; };
  wrap("saveToStorage", function (orig, ...a) { if (this._histView) return undefined; return orig.apply(this, a); });
  wrap("clearStorage", function (orig, ...a) { if (this._histView) return undefined; return orig.apply(this, a); });
  wrap("startNewGame", function (orig, ...a) { if (this._histView) { this._histView = null; this._rv = null; } return orig.apply(this, a); });
  wrap("showGameOverOverlay", function (orig, ...a) { const r = orig.apply(this, a); this.histArchive(); return r; });
  wrap("_stShowOverlay", function (orig, ...a) {
    const r = orig.apply(this, a);
    const ov = this._stOverlay;
    if (this._histView && ov) { // a past game: the "Past games" tile is the way back to the list; a label says whose game this is
      const t = ov.querySelector("[data-pastgames]");
      if (t) { t.classList.add("hs-backchip"); const sm = t.querySelector("small"); if (sm) sm.textContent = "back to the list"; }
      const m = this.hist.metas.find((x) => x.id === this._histView.id);
      const b = ov.querySelector("[data-gsback]"); // v1.26 the top-left button goes back to the list (Back does the same)
      if (b) {
        b.className = "hs-x gs-backbtn"; b.setAttribute("aria-label", "Back to Past games"); b.innerHTML = CHEV_L;
        const lab = document.createElement("div");
        lab.className = "gs-toplab";
        lab.innerHTML = `<h3>Past game</h3>${m ? `<small>${esc(when(m.end, true))}</small>` : ""}`;
        b.after(lab);
      }
      const rs = ov.querySelector("[data-rematch] small");
      if (rs) rs.textContent = "same settings as this game";
    } else this._histEndLine(ov?.querySelector(".gs-look"));
    return r;
  });
  // the review saves itself every few results, at Stop and when done: the entry follows (provisional -> deep).
  // In a past game it goes to that entry only (the "last game" slot in localStorage is left alone).
  wrap("_rvSave", function (orig, ...a) {
    if (this._histView) { this._histSoon(); return 0; }
    const r = orig.apply(this, a);
    this._histSoon();
    return r;
  });
}
