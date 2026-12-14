// w48 GAMES LEADERBOARD: the whole logic, without Azure (same shape as core.js: every handler takes (store, env, req) and returns { status, body }).
// Design: docs/games-leaderboard.md. Per finished game a SUMMARY only (date, mode, players, bot levels, points, won/lost, accuracy); no move log.
// Results are CLIENT-REPORTED: the server checks plausibility, caps and dedupes, and every board says "self-reported".
// Identity: a games identity `aid` owns the rows; devices link to it (GIds d/<device hash>); a RECOVERY CODE (80 bits, shown once, stored only as
// hashOf(PEPPER, "rc:" + code)) links another device. aid = the hash of the first device when that is free, so its puzzle nickname row
// (Players p/<aid>) is the identity's nickname: one name on both boards.
// Tables: GIds (a/<aid>: identity; d/<device hash>: link; r/<code hash>: recovery code), Games (PK aid, RK game id), GStats (PK "<period>|<mode>",
// RK aid: games, wins, accuracy sum + count, w53 time played `t` (sum of ms); derived from Games, rebuilt per identity on every accepted game).
// w53 TIME: rows written before v53 have no `t`: read as unknown (null, never 0; not on the Time board) until they are rebuilt. Every accepted game
// (and GET games/me of a joined phone whose all-time row lacks `t`) rebuilds all the rows a board can show today (4 current periods × 4 modes),
// so an identity heals the first time it plays or opens the board after the deploy. No one-off migration is needed.
"use strict";
const crypto = require("node:crypto");
const core = require("./core.js");
const { hashOf, cleanNick, dayIdOf, range, claim, nickKey, limited, out, bad, devOf } = core;

const MODES = ["classic", "rush", "seafarers", "big"]; // w51 "big": Roar Special, board "double" (two base sets, 13 points); needs a deploy before the app sends it (src/leaderboard-config.js GAMES_BIG)
const LEVELS = ["beginner", "simple", "intermediate", "expert", "trader", "builder", "shark", "master", "super", "grandmaster", "superplus", "custom"];
const SCOPES = ["today", "week", "month", "all"];
const SORTS = ["games", "win", "acc", "time"];
const MIN = { today: 3, week: 5, month: 10, all: 10 }; // games needed in the period for Win % (and reviewed games for accuracy)
const DAY_CAP = 40, HOUR_CAP = 60, BACKFILL_MAX = 100, ACC_WINDOW = 3 * 864e5, LIVE_AGE = 3 * 864e5, BACKFILL_AGE = 400 * 864e5, SKEW = 5 * 60e3;
const TOP = 50;
const GID = /^[0-9a-z]{6,24}$/;

// ── the recovery code: 80 random bits as 16 Crockford base-32 characters, XXXX-XXXX-XXXX-XXXX ──
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function newCode() {
  const b = crypto.randomBytes(10); let bits = 0, v = 0, s = "";
  for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { s += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } v &= (1 << bits) - 1; }
  return s.match(/.{4}/g).join("-");
}
/** The canonical form of a typed code (case, dashes, spaces, O→0, I/L→1) or null. */
function normCode(raw) {
  if (typeof raw !== "string" || raw.length > 40) return null;
  const s = raw.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(s) ? s : null;
}
const codeKey = (env, code) => hashOf(env.PEPPER, "rc:" + code);

// ── failed recovery-code tries (per instance, in memory only; the IP is never stored) ──
const fails = new Map();
const failCount = (k, now) => (fails.get(k) || []).filter((t) => now - t < 3600e3).length;
const failAdd = (k, now) => { const a = (fails.get(k) || []).filter((t) => now - t < 3600e3); a.push(now); fails.set(k, a); if (fails.size > 20000) fails.clear(); };

// ── periods: D<day> / W<monday> / M<first of month> / A ──
function periodsOf(day) { return ["D" + day, "W" + range("week", day)[0], "M" + range("month", day)[0], "A"]; }
function periodKey(scope, today) { return scope === "all" ? "A" : scope === "today" ? "D" + today : (scope === "week" ? "W" : "M") + range(scope, today)[0]; }
const keysOf = (g) => periodsOf(g.day).flatMap((p) => [p + "|" + g.mode, p + "|all"]);
/** w53 every row a board can show today (the four current periods × all modes): rebuilt along with a game's own rows, so old rows get their `t`. */
const nowKeys = (now) => periodsOf(dayIdOf(now)).flatMap((p) => ["all", ...MODES].map((m) => p + "|" + m));
const withNow = (keys, now) => [...new Set([...keys, ...nowKeys(now)])];

async function who(store, env, req) {
  const d = await devOf(env, req.deviceId || req.body?.deviceId); if (d.err) return d;
  const link = await store.get("GIds", "d", d.h);
  return { h: d.h, aid: link?.aid || null };
}
const nickOf = async (store, aid) => (await store.get("Players", "p", aid))?.nick || null;

/** A reported game, checked: { row } or { why }. */
function checkGame(g, now, { backfill = false, before = Infinity } = {}) {
  if (!g || typeof g !== "object") return { why: "bad_game" };
  const id = g.id;
  if (typeof id !== "string" || !GID.test(id)) return { why: "bad_id" };
  if (!MODES.includes(g.mode)) return { why: "bad_mode" };
  const n = g.n, sea = g.mode === "seafarers";
  if (!Number.isInteger(n) || n < 3 || n > (sea ? 4 : 6)) return { why: "bad_players" };
  if (!Array.isArray(g.bots) || g.bots.length !== n - 1 || !g.bots.every((b) => typeof b === "string" && b.length <= 16)) return { why: "bad_bots" };
  const bots = g.bots.map((b) => (LEVELS.includes(b) ? b : "custom"));
  const pts = g.pts, vp = g.vp;
  if (!Number.isInteger(pts) || pts < 5 || pts > 20) return { why: "bad_target" };
  if (!Number.isInteger(vp) || vp < 0 || vp > pts + 3) return { why: "bad_points" };
  if (typeof g.won !== "boolean") return { why: "bad_result" };
  if (g.won && vp < pts) return { why: "won_below_target" };
  if (!g.won && vp > pts + 1) return { why: "lost_above_target" };
  let acc = null;
  if (g.acc != null) { if (typeof g.acc !== "number" || !Number.isFinite(g.acc) || g.acc < 0 || g.acc > 100) return { why: "bad_accuracy" }; acc = Math.round(g.acc * 10) / 10; }
  const ms = g.ms, turns = g.turns;
  if (!Number.isFinite(ms) || ms < 120e3 || ms > 24 * 3600e3) return { why: "bad_duration" };
  if (!Number.isInteger(turns) || turns < 4 || turns > 1000) return { why: "bad_turns" };
  if (ms / turns < 1500) return { why: "too_fast" };
  const end = g.end;
  if (!Number.isFinite(end) || end > now + SKEW) return { why: "bad_end" };
  if (end < now - (backfill ? BACKFILL_AGE : LIVE_AGE)) return { why: "too_old" };
  if (backfill && end > before + SKEW) return { why: "not_before_join" };
  const row = { rowKey: id, day: dayIdOf(end), end: Math.round(end), mode: g.mode, n, bots: bots.join(","), pts, vp, won: g.won, ms: Math.round(ms), turns, src: backfill ? "backfill" : "live", rep: now, rday: dayIdOf(now) };
  if (acc != null) row.acc = acc;
  return { row };
}

/** Rebuild the GStats rows `keys` of one identity from its games (idempotent: a lost concurrent update heals on the next game). */
async function refresh(store, aid, games, keys) {
  const want = new Set(keys), agg = new Map();
  for (const g of games) for (const k of keysOf(g)) {
    if (!want.has(k)) continue;
    const a = agg.get(k) || { g: 0, w: 0, an: 0, as: 0, t: 0 }; a.g += 1; if (g.won) a.w += 1; if (g.acc != null) { a.an += 1; a.as += g.acc; } a.t += Math.max(0, +g.ms || 0); agg.set(k, a);
  }
  for (const k of want) {
    const a = agg.get(k);
    if (a) await store.upsert("GStats", { partitionKey: k, rowKey: aid, g: a.g, w: a.w, an: a.an, as: Math.round(a.as * 10) / 10, t: Math.round(a.t) }); else await store.del("GStats", k, aid);
  }
}

// ── the handlers ──
async function getMe(store, env, req) {
  const now = env.now ?? Date.now(), w = await who(store, env, req); if (w.err) return w.err;
  if (limited("r:" + w.h, 240, 600e3, now)) return out(429, { error: "slow_down" });
  if (!w.aid) return out(200, { joined: false, nick: await nickOf(store, w.h) });
  const a = await store.get("GIds", "a", w.aid);
  const games = await store.list("Games", { pk: w.aid }), devs = await store.list("GIds", { pk: "d", where: { aid: w.aid } });
  if (games.length) { const r = await store.get("GStats", "A|all", w.aid); if (!r || r.t == null) await refresh(store, w.aid, games, nowKeys(now)); } // w53 heal rows from before the time sum
  return out(200, { joined: true, nick: await nickOf(store, w.aid), games: games.length, wins: games.filter((g) => g.won).length, devices: devs.length, codeTs: a?.rcTs || null, backfill: !a?.bf });
}

async function issueCode(store, env, aid, a, now) {
  const code = newCode(), key = codeKey(env, code.replace(/-/g, ""));
  if (a?.rc) await store.del("GIds", "r", a.rc);
  await store.upsert("GIds", { partitionKey: "r", rowKey: key, aid, ts: now });
  await store.upsert("GIds", { ...(a || { partitionKey: "a", rowKey: aid, ts: now }), partitionKey: "a", rowKey: aid, rc: key, rcTs: now });
  return code;
}

async function postJoin(store, env, req) {
  const now = env.now ?? Date.now(), b = req.body || {}, w = await who(store, env, req); if (w.err) return w.err;
  if (limited("w:" + w.h, 30, 3600e3, now)) return out(429, { error: "slow_down" });
  if (w.aid) return out(409, { error: "joined" });
  let nick = null;
  if (b.nick != null && b.nick !== "") { nick = cleanNick(b.nick); if (!nick) return bad("bad_nick"); }
  const free = !(await store.get("GIds", "a", w.h));
  const aid = free ? w.h : crypto.randomBytes(20).toString("hex"); // not free: this device was signed out of an older identity that still exists
  const cur = free ? await nickOf(store, w.h) : null;
  if (!nick && !cur) return bad("need_nick");
  if (nick && cur !== nick) { const c = await claim(store, aid, nick, now); if (c.taken) return out(409, { error: "taken", suggest: c.suggest }); }
  const a = { partitionKey: "a", rowKey: aid, ts: now, bf: 0, own: free ? 0 : 1 };
  try { await store.create("GIds", a); } catch (e) { if (e.code === "exists") return out(409, { error: "joined" }); throw e; }
  await store.upsert("GIds", { partitionKey: "d", rowKey: w.h, aid, ts: now });
  const code = await issueCode(store, env, aid, a, now);
  return out(200, { nick: await nickOf(store, aid), code });
}

async function postResult(store, env, req) {
  const now = env.now ?? Date.now(), w = await who(store, env, req); if (w.err) return w.err;
  if (!w.aid) return out(403, { error: "not_joined" });
  if (limited("g:" + w.aid, HOUR_CAP, 3600e3, now)) return out(429, { error: "slow_down" });
  const c = checkGame(req.body?.game, now); if (c.why) return bad(c.why);
  const games = await store.list("Games", { pk: w.aid }), prev = games.find((g) => g.rowKey === c.row.rowKey);
  if (prev) { // the first report wins; a later one may only add a missing accuracy, within 3 days
    if (prev.acc == null && c.row.acc != null && now - prev.rep <= ACC_WINDOW) {
      const upd = { ...prev, partitionKey: w.aid, acc: c.row.acc }; await store.upsert("Games", upd);
      await refresh(store, w.aid, games.map((g) => (g.rowKey === upd.rowKey ? upd : g)), withNow(keysOf(upd), now));
      return out(200, { ok: true, dup: true, accSet: true });
    }
    return out(200, { ok: true, dup: true, accSet: false });
  }
  if (games.filter((g) => g.src === "live" && g.rday === c.row.rday).length >= DAY_CAP) return out(429, { error: "day_cap", cap: DAY_CAP });
  const row = { partitionKey: w.aid, ...c.row };
  try { await store.create("Games", row); } catch (e) { if (e.code === "exists") return out(200, { ok: true, dup: true, accSet: false }); throw e; }
  await refresh(store, w.aid, [...games, row], withNow(keysOf(row), now));
  return out(200, { ok: true, dup: false, accSet: false });
}

async function postBackfill(store, env, req) {
  const now = env.now ?? Date.now(), b = req.body || {}, w = await who(store, env, req); if (w.err) return w.err;
  if (!w.aid) return out(403, { error: "not_joined" });
  if (limited("g:" + w.aid, HOUR_CAP, 3600e3, now)) return out(429, { error: "slow_down" });
  const a = await store.get("GIds", "a", w.aid);
  if (!a || a.bf) return out(409, { error: "backfill_done" });
  if (!Array.isArray(b.games) || b.games.length > BACKFILL_MAX) return bad("bad_games", { max: BACKFILL_MAX });
  const games = await store.list("Games", { pk: w.aid }), have = new Set(games.map((g) => g.rowKey)), rejected = [], keys = new Set();
  let added = 0, dup = 0;
  for (const g of b.games) {
    const c = checkGame(g, now, { backfill: true, before: a.ts });
    if (c.why) { rejected.push({ id: typeof g?.id === "string" ? g.id.slice(0, 24) : null, why: c.why }); continue; }
    if (have.has(c.row.rowKey)) { dup += 1; continue; }
    const row = { partitionKey: w.aid, ...c.row };
    try { await store.create("Games", row); } catch (e) { if (e.code === "exists") { dup += 1; continue; } throw e; }
    have.add(row.rowKey); games.push(row); keysOf(row).forEach((k) => keys.add(k)); added += 1;
  }
  await store.upsert("GIds", { ...a, partitionKey: "a", rowKey: w.aid, bf: 1 });
  if (keys.size) await refresh(store, w.aid, games, withNow([...keys], now));
  return out(200, { added, dup, rejected });
}

async function postClaim(store, env, req) {
  const now = env.now ?? Date.now(), b = req.body || {}, w = await who(store, env, req); if (w.err) return w.err;
  const ipKey = "ip:" + (req.ip || "?"), devKey = "dv:" + w.h;
  if (failCount(devKey, now) >= 5 || failCount(ipKey, now) >= 20) return out(429, { error: "slow_down" });
  const code = normCode(b.code);
  const r = code ? await store.get("GIds", "r", codeKey(env, code)) : null;
  if (!r) { failAdd(devKey, now); failAdd(ipKey, now); return out(404, { error: "bad_code" }); }
  const aid = r.aid;
  if (w.aid === aid) return out(200, { nick: await nickOf(store, aid), games: (await store.list("Games", { pk: aid })).length, already: true });
  if (w.aid && b.replace !== true) {
    const mine = (await store.list("Games", { pk: w.aid })).length;
    if (mine > 0) return out(409, { error: "linked", games: mine });
  }
  await store.upsert("GIds", { partitionKey: "d", rowKey: w.h, aid, ts: now });
  return out(200, { nick: await nickOf(store, aid), games: (await store.list("Games", { pk: aid })).length });
}

async function postCode(store, env, req) {
  const now = env.now ?? Date.now(), b = req.body || {}, w = await who(store, env, req); if (w.err) return w.err;
  if (!w.aid) return out(403, { error: "not_joined" });
  if (limited("w:" + w.h, 30, 3600e3, now)) return out(429, { error: "slow_down" });
  const a = await store.get("GIds", "a", w.aid);
  const code = await issueCode(store, env, w.aid, a, now);
  let signedOut = 0;
  if (b.signOut === true) for (const d of await store.list("GIds", { pk: "d", where: { aid: w.aid } })) if (d.rowKey !== w.h) { await store.del("GIds", "d", d.rowKey); signedOut += 1; }
  return out(200, { code, signedOut });
}

async function postGamesNick(store, env, req) {
  const now = env.now ?? Date.now(), b = req.body || {}, w = await who(store, env, req); if (w.err) return w.err;
  if (!w.aid) return out(403, { error: "not_joined" });
  if (limited("w:" + w.h, 30, 3600e3, now)) return out(429, { error: "slow_down" });
  const nick = cleanNick(b.nick); if (!nick) return bad("bad_nick");
  const c = await claim(store, w.aid, nick, now);
  if (c.taken) return out(409, { error: "taken", suggest: c.suggest });
  return out(200, { nick });
}

async function deleteGamesMe(store, env, req) {
  const now = env.now ?? Date.now(), w = await who(store, env, req); if (w.err) return w.err;
  if (limited("w:" + w.h, 30, 3600e3, now)) return out(429, { error: "slow_down" });
  if (!w.aid) return out(200, { removed: 0 });
  const aid = w.aid, games = await store.list("Games", { pk: aid }), keys = new Set(games.flatMap(keysOf));
  for (const k of keys) await store.del("GStats", k, aid);
  for (const g of games) await store.del("Games", aid, g.rowKey);
  for (const d of await store.list("GIds", { pk: "d", where: { aid } })) await store.del("GIds", "d", d.rowKey);
  const a = await store.get("GIds", "a", aid);
  if (a?.rc) await store.del("GIds", "r", a.rc);
  if (a?.own) { // a games-only nickname goes with the identity (a shared one stays: it is the Daily puzzle nickname of that device)
    const p = await store.get("Players", "p", aid);
    if (p?.nick) { const o = await store.get("Players", "n", nickKey(p.nick)); if (o?.dev === aid) await store.del("Players", "n", nickKey(p.nick)); }
    if (p) await store.del("Players", "p", aid);
  }
  await store.del("GIds", "a", aid);
  return out(200, { removed: games.length });
}

async function getGamesBoard(store, env, req) {
  const now = env.now ?? Date.now(), q = req.query || {};
  const scope = SCOPES.includes(q.scope) ? q.scope : "week", mode = ["all", ...MODES].includes(q.mode) ? q.mode : "all", sort = SORTS.includes(q.sort) ? q.sort : "games";
  let aid = null, h = null;
  if (req.deviceId) { const w = await who(store, env, req); if (w.err) return w.err; aid = w.aid; h = w.h; }
  if (limited("r:" + (h || req.ip || "?"), 240, 600e3, now)) return out(429, { error: "slow_down" });
  const today = dayIdOf(now), min = MIN[scope];
  const rows = await store.list("GStats", { pk: periodKey(scope, today) + "|" + mode });
  const nicks = new Map((await store.list("Players", { pk: "p" })).map((p) => [p.rowKey, p.nick]));
  const all = rows.map((r) => ({ aid: r.rowKey, nick: nicks.get(r.rowKey) || null, games: r.g | 0, wins: r.w | 0, win: r.g ? Math.round((100 * r.w) / r.g) : 0, accN: r.an | 0, acc: r.an ? Math.round((10 * r.as) / r.an) / 10 : null, time: r.t == null ? null : +r.t }));
  const ok = (x) => (sort === "games" ? x.games > 0 : sort === "time" ? x.games > 0 && x.time != null : sort === "win" ? x.games >= min : x.accN >= min); // w53 an unknown time (an old row) is not on the Time board
  const val = (x) => (sort === "games" ? x.games : sort === "time" ? x.time : sort === "win" ? x.win : x.acc);
  const tie = (x) => (sort === "acc" ? x.accN : x.games);
  const named = all.filter((x) => x.nick && ok(x)).sort((x, y) => val(y) - val(x) || tie(y) - tie(x) || x.nick.localeCompare(y.nick));
  named.forEach((x) => { x.rank = 1 + named.filter((y) => val(y) > val(x)).length; });
  const row = (x) => ({ rank: x.rank ?? null, nick: x.nick, games: x.games, wins: x.wins, win: x.win, acc: x.acc, accN: x.accN, time: x.time, ...(x.aid === aid ? { me: true } : {}) });
  const from = scope === "all" ? null : range(scope, today)[0];
  const body = { scope, mode, sort, min: sort === "games" || sort === "time" ? 0 : min, from, to: today, count: named.length, selfReported: true, top: named.slice(0, TOP).map(row) };
  if (aid) { const m = all.find((x) => x.aid === aid); body.me = m ? { ...row(m), ok: ok(m) } : { rank: null, nick: await nickOf(store, aid), games: 0, wins: 0, win: 0, acc: null, accN: 0, time: 0, me: true, ok: false }; }
  return out(200, body);
}

module.exports = { getMe, postJoin, postResult, postBackfill, postClaim, postCode, postGamesNick, deleteGamesMe, getGamesBoard, checkGame, newCode, normCode, periodsOf, MIN, DAY_CAP, _fails: fails };
