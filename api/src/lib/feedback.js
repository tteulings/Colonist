// w70 FEEDBACK (reports from the app): the whole logic, without Azure (same shape as core.js: every handler takes (store, env, req) and
// returns { status, body }). Design and the admin steps: docs/feedback.md.
//   POST feedback       { text, cat?, ctx?, shot?, state?, hist? }  -> { id }     one report of this device (X-Device-Id)
//   GET  feedback/mine                                       -> { items }  this device's own reports: status, our answer, dates
// Identity: the device hash of the leaderboards (hashOf(PEPPER, device id)); the raw id and the IP are never stored.
// Tables (made on first use):
//   Feedback       PK = device hash, RK = report id: cat, text, ctx (JSON text), st (new | seen | fixed | wont), ans, ansAt, at, upd,
//                  shot (bytes of the picture, 0 = none), shotT (its mime type), state / hist (characters of the game state / history, 0 = none),
//                  aiSug, aiAt (w70 a later AI SUGGESTION, shown apart as "Suggestion (AI)"; no AI is called anywhere yet)
//   FeedbackFiles  PK = report id, RK = "shot.<n>" | "state.<n>" | "hist.<n>": the screenshot (base64), the game state and the last moments (JSON) in parts of at most
//                  PART_PROPS properties of PROP_CHARS characters each (a Table property holds 64 KiB = 32K UTF-16 characters, an entity 1 MiB)
// There is no admin route: api/scripts/feedback-admin.mjs calls adminList / adminGet / adminSet below with the storage connection string.
"use strict";
const crypto = require("node:crypto");
const { limited, out, bad, devOf } = require("./core.js");

const CATS = ["bug", "idea", "bots", "other"];
const STATUS = ["new", "seen", "fixed", "wont"];
const TEXT_MAX = 2000, CTX_MAX = 6000, ANS_MAX = 4000;
const SHOT_MAX = 300 * 1024; // bytes of the picture after the app's compression (JPEG / WebP, at most 1080 px tall)
const STATE_MAX = 600000; // characters of the serialized game (the moment the player picked)
const HIST_MAX = 1200000, HIST_N = 24; // w70 the rolling history: the last moments before the report (JSON array of { at, turn, label, state }), characters / entries
const DAY_MAX = 10, GLOBAL_DAY = 500; // reports per device per 24 hours (kept in the table, so it holds across instances); all devices per instance
const PROP_CHARS = 30000, PART_PROPS = 8; // one FeedbackFiles row: up to 8 x 30000 characters (480 KB as UTF-16, under the 1 MiB entity limit)
const MINE_MAX = 50;
/** The largest body POST feedback takes (characters): the picture as base64 + the game state + the rest. */
const BODY_MAX = Math.ceil((SHOT_MAX * 4) / 3) + 64 + STATE_MAX + HIST_MAX + 20000;
const ID = /^[0-9a-z]{9}[0-9a-f]{6}$/;
const SHOT = /^data:image\/(jpeg|webp|png);base64,([A-Za-z0-9+/]+={0,2})$/;

const newId = (now) => Math.floor(now).toString(36).padStart(9, "0").slice(-9) + crypto.randomBytes(3).toString("hex");

// ── the files: a long text in rows of parts ──
async function putFile(store, id, kind, text, extra = {}) {
  const per = PROP_CHARS * PART_PROPS, rows = Math.max(1, Math.ceil(text.length / per));
  for (let r = 0; r < rows; r++) {
    const chunk = text.slice(r * per, (r + 1) * per), e = { partitionKey: id, rowKey: kind + "." + r, rows, n: 0, ...extra };
    for (let i = 0; i * PROP_CHARS < chunk.length; i++) { e["c" + i] = chunk.slice(i * PROP_CHARS, (i + 1) * PROP_CHARS); e.n = i + 1; }
    await store.upsert("FeedbackFiles", e);
  }
}
async function getFile(store, id, kind) {
  const first = await store.get("FeedbackFiles", id, kind + ".0"); if (!first) return null;
  let s = "";
  for (let r = 0; r < (first.rows | 0 || 1); r++) {
    const e = r === 0 ? first : await store.get("FeedbackFiles", id, kind + "." + r); if (!e) return null;
    for (let i = 0; i < (e.n | 0); i++) s += e["c" + i] || "";
  }
  return { text: s, row: first };
}

/** A checked report: { row, shot?, state? } or { why }. */
function checkReport(b) {
  if (!b || typeof b !== "object") return { why: "bad_body" };
  const text = typeof b.text === "string" ? b.text.normalize("NFC").replace(/\r\n?/g, "\n").trim() : "";
  if (text.length < 2) return { why: "no_text" };
  if (text.length > TEXT_MAX) return { why: "too_long", max: TEXT_MAX };
  const cat = b.cat == null || b.cat === "" ? "other" : b.cat;
  if (!CATS.includes(cat)) return { why: "bad_cat" };
  let ctx = "";
  if (b.ctx != null) { if (typeof b.ctx !== "object" || Array.isArray(b.ctx)) return { why: "bad_ctx" }; ctx = JSON.stringify(b.ctx); if (ctx.length > CTX_MAX) return { why: "ctx_too_long" }; }
  let shot = null;
  if (b.shot != null && b.shot !== "") {
    if (typeof b.shot !== "string" || b.shot.length > Math.ceil((SHOT_MAX * 4) / 3) + 64) return { why: "shot_too_big", max: SHOT_MAX };
    const m = SHOT.exec(b.shot); if (!m) return { why: "bad_shot" };
    const bytes = Math.floor((m[2].length * 3) / 4) - (m[2].endsWith("==") ? 2 : m[2].endsWith("=") ? 1 : 0);
    if (bytes > SHOT_MAX) return { why: "shot_too_big", max: SHOT_MAX };
    shot = { t: "image/" + m[1], b64: m[2], bytes };
  }
  let state = null;
  if (b.state != null && b.state !== "") {
    if (typeof b.state !== "string") return { why: "bad_state" };
    if (b.state.length > STATE_MAX) return { why: "state_too_big", max: STATE_MAX };
    try { const o = JSON.parse(b.state); if (!o || typeof o !== "object") return { why: "bad_state" }; } catch (_) { return { why: "bad_state" }; }
    state = b.state;
  }
  let hist = null; // w70 the last moments (the player may pick an earlier one as `state`; the rest helps us replay what led there)
  if (b.hist != null && b.hist !== "") {
    if (typeof b.hist !== "string") return { why: "bad_hist" };
    if (b.hist.length > HIST_MAX) return { why: "hist_too_big", max: HIST_MAX };
    try { const a = JSON.parse(b.hist); if (!Array.isArray(a) || a.length > HIST_N) return { why: "bad_hist" }; } catch (_) { return { why: "bad_hist" }; }
    hist = b.hist;
  }
  return { row: { cat, text, ctx }, shot, state, hist };
}

// aiSug / aiAt: a SUGGESTION (from an AI, later; set only by the admin script for now). Always apart from the player's text and our answer.
const mineRow = (e) => ({ id: e.rowKey, cat: e.cat, text: e.text, at: e.at, st: e.st, ans: e.ans || "", ansAt: e.ansAt || 0, aiSug: e.aiSug || "", aiAt: e.aiAt || 0, upd: e.upd || e.at, shot: (e.shot | 0) > 0, state: (e.state | 0) > 0 });

// ── the handlers ──
async function postFeedback(store, env, req) {
  const now = env.now ?? Date.now();
  const d = await devOf(env, req.deviceId || req.body?.deviceId); if (d.err) return d.err;
  const c = checkReport(req.body); if (c.why) return bad(c.why, c.max ? { max: c.max } : {});
  if (limited("fb:" + d.h, DAY_MAX, 864e5, now) || limited("fb:all", GLOBAL_DAY, 864e5, now)) return out(429, { error: "slow_down", max: DAY_MAX });
  const mine = await store.list("Feedback", { pk: d.h });
  if (mine.filter((e) => now - (e.at || 0) < 864e5).length >= DAY_MAX) return out(429, { error: "day_cap", max: DAY_MAX });
  // the same text twice within 10 minutes (a resend after a lost answer): the first one stands
  const dup = mine.find((e) => e.text === c.row.text && now - (e.at || 0) < 600e3);
  if (dup) return out(200, { id: dup.rowKey, dup: true });
  const id = newId(now);
  if (c.shot) await putFile(store, id, "shot", c.shot.b64, { t: c.shot.t, bytes: c.shot.bytes });
  if (c.state) await putFile(store, id, "state", c.state);
  if (c.hist) await putFile(store, id, "hist", c.hist);
  await store.create("Feedback", { partitionKey: d.h, rowKey: id, ...c.row, st: "new", ans: "", ansAt: 0, at: now, upd: now, shot: c.shot ? c.shot.bytes : 0, shotT: c.shot ? c.shot.t : "", state: c.state ? c.state.length : 0, hist: c.hist ? c.hist.length : 0 });
  return out(200, { id });
}

async function getMine(store, env, req) {
  const now = env.now ?? Date.now();
  const d = await devOf(env, req.deviceId); if (d.err) return d.err;
  if (limited("fbr:" + d.h, 120, 600e3, now)) return out(429, { error: "slow_down" });
  const items = (await store.list("Feedback", { pk: d.h })).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, MINE_MAX).map(mineRow);
  return out(200, { items });
}

// ── admin (api/scripts/feedback-admin.mjs; never an HTTP route) ──
/** Every report, newest first; `st` limits to one status (default: all). Rows: { id, dev (first 8 of the hash), cat, st, at, text, ctx, shot, state, ans }. */
async function adminList(store, { st = null } = {}) {
  const rows = await store.list("Feedback", { pkFrom: "0", pkTo: "g", ...(st ? { where: { st } } : {}) });
  return rows.sort((a, b) => (b.at || 0) - (a.at || 0)).map((e) => ({ id: e.rowKey, dev: e.partitionKey.slice(0, 8), cat: e.cat, st: e.st, at: e.at, upd: e.upd, text: e.text, ctx: e.ctx ? JSON.parse(e.ctx) : null, shot: e.shot | 0, shotT: e.shotT || "", state: e.state | 0, hist: e.hist | 0, ans: e.ans || "", ansAt: e.ansAt || 0, aiSug: e.aiSug || "", aiAt: e.aiAt || 0 }));
}
async function findReport(store, id) {
  if (typeof id !== "string" || !ID.test(id)) return null;
  const hit = await store.list("Feedback", { rk: id });
  return hit[0] || null;
}
/** One report with its files: { report, shot: { t, buf } | null, state: string | null, hist: string | null } or null. */
async function adminGet(store, id) {
  const e = await findReport(store, id); if (!e) return null;
  const s = (e.shot | 0) > 0 ? await getFile(store, id, "shot") : null, g = (e.state | 0) > 0 ? await getFile(store, id, "state") : null, h = (e.hist | 0) > 0 ? await getFile(store, id, "hist") : null;
  return { report: { id, dev: e.partitionKey.slice(0, 8), cat: e.cat, st: e.st, at: e.at, upd: e.upd, text: e.text, ctx: e.ctx ? JSON.parse(e.ctx) : null, ans: e.ans || "", ansAt: e.ansAt || 0, aiSug: e.aiSug || "", aiAt: e.aiAt || 0 },
    shot: s ? { t: s.row.t || e.shotT || "image/jpeg", buf: Buffer.from(s.text, "base64") } : null, state: g ? g.text : null, hist: h ? h.text : null };
}
/** Set the status, our answer and / or the AI suggestion: { ok, report } or { why }. An answer that changes sets ansAt, a suggestion aiAt
 *  (the app shows either as new). The suggestion never touches the player's text or our answer; "" removes it. */
async function adminSet(store, id, { st, ans, sug } = {}, now = Date.now()) {
  const e = await findReport(store, id); if (!e) return { why: "not_found" };
  if (st != null && !STATUS.includes(st)) return { why: "bad_status" };
  if (ans != null && (typeof ans !== "string" || ans.length > ANS_MAX)) return { why: "bad_answer" };
  if (sug != null && (typeof sug !== "string" || sug.length > ANS_MAX)) return { why: "bad_suggestion" };
  const upd = { ...e };
  if (st != null) upd.st = st;
  if (ans != null && ans.trim() !== (e.ans || "")) { upd.ans = ans.trim(); upd.ansAt = now; }
  if (sug != null && sug.trim() !== (e.aiSug || "")) { upd.aiSug = sug.trim(); upd.aiAt = sug.trim() ? now : 0; }
  upd.upd = now;
  await store.upsert("Feedback", upd);
  return { ok: true, report: mineRow(upd) };
}

module.exports = { postFeedback, getMine, adminList, adminGet, adminSet, checkReport, putFile, getFile, newId, CATS, STATUS, TEXT_MAX, SHOT_MAX, STATE_MAX, HIST_MAX, HIST_N, DAY_MAX, BODY_MAX, PROP_CHARS, PART_PROPS };
