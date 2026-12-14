// Daily puzzle leaderboard: the whole logic, without Azure. Every handler takes (store, env, req) and returns { status, body }.
//   store  async table access (src/lib/store.js: Azure Table Storage; test/memstore.js: in memory)
//   env    { PEPPER, now? }   req  { body, deviceId (from the X-Device-Id header), ip }
// Tables: Answers (PK = day id, 5 digits; RK = device hash) and Players (PK "p", RK = device hash: the nickname; PK "n", RK = lower-case nickname:
// who owns it, so a nickname is unique). The raw device id is never stored: only SHA-256(pepper + id).
// Points per day from the grade of the FIRST answer: Best 3, Good 2, Could be better 1, Mistake / Blunder 0. Speed does not count.
"use strict";
const crypto = require("node:crypto");
const GRADES = require("../../grades.json");

const POINTS = { b: 3, g: 2, c: 1, m: 0, x: 0 };
const CLS = { b: "best", g: "good", c: "could", m: "mistake", x: "blunder" };
const TOP = 50;

// ── the Amsterdam day (the same day ids as the app: src/daily.js) ──
const EPOCH = Date.UTC(2026, 0, 1);
let FMT = null;
function amsterdam(ts) {
  FMT = FMT || new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit" });
  const o = {}; for (const p of FMT.formatToParts(new Date(ts))) o[p.type] = +p.value;
  return { y: o.year, m: o.month, d: o.day };
}
const dayIdOf = (ts) => { const a = amsterdam(ts); return Math.round((Date.UTC(a.y, a.m - 1, a.d) - EPOCH) / 864e5) + 1; };
const dateOfDay = (id) => { const t = new Date(EPOCH + (id - 1) * 864e5); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), wd: t.getUTCDay() }; };
const dayIdOfDate = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 864e5) + 1;
const indexOf = (day, n) => (n > 0 ? (((day - 1) % n) + n) % n : 0); // = src/puzzle.js indexOf
// w48 the day walks through the puzzles that are not obvious (= src/puzzle.js dayIndex): obvious = the next-best option grades Blunder (its letter x)
const WALK = GRADES.list.map((p, i) => (p.g[1] === "x" ? -1 : i)).filter((i) => i >= 0);
// w55 from day LEVELS.cut (17 Dec 2026) the BALANCED walk (= src/puzzle.js dayIndex / walkOf / srcHash, the same code): at most a third Hard, never two
// Hard days in a row. The letters are frozen in api/levels.json (= src/puzzles/levels.js); when they don't fit grades.json (size or puzzle ids) both
// sides keep the w48 walk. Days before the cut keep the w48 walk, so every past day keeps its puzzle.
const LEVELS = require("../../levels.json");
const srcHash = (list) => { let h = 0x811c9dc5; for (const ch of list.map((p) => p.src).join(",")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
function walkOf(lv, ok) {
  const E = ok.filter((i) => lv[i] === "e" || lv[i] === "m"), Hd = ok.filter((i) => lv[i] === "h").concat(ok.filter((i) => lv[i] === "z"));
  const H = Math.min(Hd.length, Math.floor(E.length / 2)), T = E.length + H, out = []; let e = 0, h = 0;
  for (let i = 0; i < T; i++) out.push(Math.floor(((i + 1) * H) / T) > Math.floor((i * H) / T) ? Hd[h++] : E[e++]);
  return out;
}
const FIT = LEVELS.n === GRADES.n && srcHash(GRADES.list) === LEVELS.h;
const BALANCED = FIT && WALK.length ? walkOf(LEVELS.lv, WALK) : [];
const dayIndex = (day) => (!WALK.length ? indexOf(day, GRADES.n) : day >= LEVELS.cut && BALANCED.length ? BALANCED[indexOf(day - LEVELS.cut + 1, BALANCED.length)] : WALK[indexOf(day, WALK.length)]);
const pk = (day) => String(day).padStart(5, "0");
/** The days of a board: today; this week (Monday to today); this month (the 1st to today). */
function range(scope, today) {
  if (scope === "week") { const wd = dateOfDay(today).wd; return [today - ((wd + 6) % 7), today]; }
  if (scope === "month") { const t = dateOfDay(today); return [dayIdOfDate(t.y, t.m, 1), today]; }
  return [today, today];
}

// ── nicknames ──
const BAD_SUB = ["fuck", "shit", "cunt", "nigger", "nigga", "bitch", "whore", "slut", "pussy", "faggot", "nazi", "hitler", "penis", "vagina", "porn", "kanker", "tering", "tyfus", "hoeren", "mongool", "klootzak", "pedofiel"];
const BAD_WORD = ["kut", "lul", "dick", "cock", "fag", "homo", "anus", "sex", "kkk", "sieg", "tits", "hoer", "slet", "neger", "rape", "pedo"];
/** A clean nickname or null: 2-16 characters, letters, digits, space, _ and -, trimmed, single spaces, no swear word (EN + NL). */
function cleanNick(raw) {
  if (typeof raw !== "string") return null;
  const n = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  if (n.length < 2 || n.length > 16 || !/^[\p{L}\p{N} _-]+$/u.test(n) || !/[\p{L}\p{N}]/u.test(n)) return null;
  const low = n.toLowerCase(), flat = low.replace(/[0134578@$]/g, (c) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", "@": "a", $: "s" }[c]));
  const joined = flat.replace(/[ _-]/g, "");
  if (BAD_SUB.some((w) => joined.includes(w.trim()))) return null;
  const words = flat.split(/[ _-]+/);
  if (BAD_WORD.some((w) => words.includes(w) || joined === w)) return null;
  return n;
}
const nickKey = (n) => n.toLowerCase();

// ── ids and limits ──
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hashOf = (pepper, id) => crypto.createHash("sha256").update(pepper + ":" + id.toLowerCase()).digest("hex").slice(0, 40);
const hits = new Map();
/** At most `max` calls per `ms` for one key (per instance: a basic guard, not a wall). */
function limited(key, max, ms, now) {
  const a = (hits.get(key) || []).filter((t) => now - t < ms);
  a.push(now); hits.set(key, a);
  if (hits.size > 20000) hits.clear();
  return a.length > max;
}

const out = (status, body) => ({ status, body });
const bad = (error, extra = {}) => out(400, { error, ...extra });

async function devOf(env, id) {
  if (!env.PEPPER) return { err: out(503, { error: "not_configured" }) };
  if (typeof id !== "string" || !UUID.test(id)) return { err: bad("bad_device") };
  return { h: hashOf(env.PEPPER, id) };
}
async function suggest(store, nick) {
  for (let k = 2; k < 100; k++) { const s = nick.slice(0, 16 - String(k).length) + k; if (!(await store.get("Players", "n", nickKey(s)))) return s; }
  return null;
}
/** Give `h` the nickname `nick`: { ok } or { taken, suggest }. The old one is freed. */
async function claim(store, h, nick, now) {
  const key = nickKey(nick), owner = await store.get("Players", "n", key);
  if (owner && owner.dev !== h) return { taken: true, suggest: await suggest(store, nick) };
  if (!owner) { try { await store.create("Players", { partitionKey: "n", rowKey: key, dev: h }); } catch (e) { if (e.code === "exists") return { taken: true, suggest: await suggest(store, nick) }; throw e; } }
  const me = await store.get("Players", "p", h);
  if (me && me.nick && nickKey(me.nick) !== key) await store.del("Players", "n", nickKey(me.nick));
  await store.upsert("Players", { partitionKey: "p", rowKey: h, nick, ts: now });
  return { ok: true };
}

/** All rows of a board: [{ h, nick, points, days }], sorted (points, then days, then nick), only players with a nickname. */
async function standings(store, scope, today) {
  const [a, b] = range(scope, today);
  const rows = await store.list("Answers", { pkFrom: pk(a), pkTo: pk(b) });
  const players = new Map((await store.list("Players", { pk: "p" })).map((p) => [p.rowKey, p.nick]));
  const by = new Map();
  for (const r of rows) { const x = by.get(r.rowKey) || { h: r.rowKey, points: 0, days: 0 }; x.points += r.points | 0; x.days += 1; by.set(r.rowKey, x); }
  const all = [...by.values()].map((x) => ({ ...x, nick: players.get(x.h) || null }));
  all.sort((x, y) => y.points - x.points || y.days - x.days || String(x.nick || "").localeCompare(String(y.nick || "")));
  const named = all.filter((x) => x.nick); // ranks count the listed (named) players; ties share a rank (1, 2, 2, 4)
  all.forEach((x) => { x.rank = 1 + named.filter((y) => y.points > x.points).length; });
  return all;
}

// ── the handlers ──
async function postAnswer(store, env, req) {
  const now = env.now ?? Date.now(), b = req.body || {};
  const d = await devOf(env, b.deviceId); if (d.err) return d.err;
  if (limited("w:" + d.h, 30, 3600e3, now)) return out(429, { error: "slow_down" });
  const today = dayIdOf(now), day = b.day;
  if (!Number.isInteger(day) || (day !== today && day !== today - 1)) return bad("bad_day", { today });
  const n = GRADES.n, idx = b.puzzleIndex;
  if (!Number.isInteger(idx) || idx !== dayIndex(day) || idx >= n) return bad("bad_puzzle");
  const g = GRADES.list[idx].g, ci = b.choice;
  if (!Number.isInteger(ci) || ci < 0 || ci >= g.length) return bad("bad_choice");
  let nick = null;
  if (b.nick != null && b.nick !== "") { nick = cleanNick(b.nick); if (!nick) return bad("bad_nick"); }
  const prev = await store.get("Answers", pk(day), d.h);
  let rec = prev, dup = !!prev;
  if (!prev) {
    rec = { partitionKey: pk(day), rowKey: d.h, choice: ci, points: POINTS[g[ci]], cls: CLS[g[ci]], idx, ts: now };
    try { await store.create("Answers", rec); } catch (e) { if (e.code !== "exists") throw e; rec = await store.get("Answers", pk(day), d.h); dup = true; } // first wins
  }
  const res = { grade: rec.cls, points: rec.points, day, dup };
  if (nick) {
    const me = await store.get("Players", "p", d.h);
    if (!me) { const c = await claim(store, d.h, nick, now); if (c.taken) { res.nickTaken = true; res.suggest = c.suggest; } }
  }
  const me = await store.get("Players", "p", d.h);
  res.nick = me?.nick || null;
  const all = await standings(store, "today", day);
  res.rank = all.find((x) => x.h === d.h)?.rank ?? null;
  return out(200, res);
}

async function getBoard(store, env, req) {
  const now = env.now ?? Date.now(), scope = ["today", "week", "month"].includes(req.query?.scope) ? req.query.scope : "today";
  let h = null;
  if (req.deviceId) { const d = await devOf(env, req.deviceId); if (d.err) return d.err; h = d.h; }
  if (limited("r:" + (h || req.ip || "?"), 240, 600e3, now)) return out(429, { error: "slow_down" });
  const today = dayIdOf(now), all = await standings(store, scope, today), named = all.filter((x) => x.nick);
  const row = (x) => ({ rank: x.rank, nick: x.nick, points: x.points, days: x.days, ...(x.h === h ? { me: true } : {}) });
  const body = { scope, from: range(scope, today)[0], to: today, count: named.length, top: named.slice(0, TOP).map(row) };
  if (h) { const m = all.find((x) => x.h === h); const p = await store.get("Players", "p", h); body.me = m ? row(m) : { rank: null, nick: p?.nick || null, points: 0, days: 0, me: true }; if (!body.me.nick) body.me.nick = p?.nick || null; }
  return out(200, body);
}

async function postNick(store, env, req) {
  const now = env.now ?? Date.now(), b = req.body || {};
  const d = await devOf(env, b.deviceId); if (d.err) return d.err;
  if (limited("w:" + d.h, 30, 3600e3, now)) return out(429, { error: "slow_down" });
  const nick = cleanNick(b.nick); if (!nick) return bad("bad_nick");
  const c = await claim(store, d.h, nick, now);
  if (c.taken) return out(409, { error: "taken", suggest: c.suggest });
  return out(200, { nick });
}

async function deleteMe(store, env, req) {
  const now = env.now ?? Date.now();
  const d = await devOf(env, req.deviceId || req.body?.deviceId); if (d.err) return d.err;
  if (limited("w:" + d.h, 30, 3600e3, now)) return out(429, { error: "slow_down" });
  const me = await store.get("Players", "p", d.h);
  if (me?.nick) { const o = await store.get("Players", "n", nickKey(me.nick)); if (o?.dev === d.h) await store.del("Players", "n", nickKey(me.nick)); }
  if (me) await store.del("Players", "p", d.h);
  const rows = await store.list("Answers", { rk: d.h });
  for (const r of rows) await store.del("Answers", r.partitionKey, r.rowKey);
  return out(200, { removed: rows.length });
}

// ── CORS: ALLOWED_ORIGIN = comma list; an entry "http://localhost:*" allows any localhost port ──
function corsOrigin(allowed, origin) {
  if (!origin) return null;
  for (const a of String(allowed || "").split(",").map((s) => s.trim()).filter(Boolean)) {
    if (a === origin) return origin;
    if (a.endsWith(":*") && origin.startsWith(a.slice(0, -1)) && /^\d{1,5}$/.test(origin.slice(a.length - 1))) return origin;
  }
  return null;
}

module.exports = { postAnswer, getBoard, postNick, deleteMe, cleanNick, corsOrigin, dayIdOf, indexOf, dayIndex, range, hashOf, POINTS, GRADES, LEVELS, BALANCED, dayIdOfDate, _hits: hits,
  // w48 shared with the games leaderboard (src/lib/games.js)
  devOf, claim, nickKey, limited, out, bad, dateOfDay };
