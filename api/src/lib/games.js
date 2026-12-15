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
// w62 POINTS (pointsOf, docs/games-leaderboard.md §12): every game earns points from its result and the strength of the bots at the table; the
// GStats rows hold their sum `p`. Rows from before w62 have no `p`: a board read rebuilds those identities in full from their Games rows (healPts,
// at most HEAL_MAX per read; GET games/me and every accepted game do the same for their own identity; api/scripts/rebuild-points.js does them all).
// Rolling scopes "7d" / "30d" sum the day rows (D<day>); movement since yesterday is computed from the same rows (no snapshot table). The WEEKLY
// CHAMPION (GChamp w/<monday>) is the top of the points board of a finished Mon-Sun week, kept once that week can no longer change (3 days after).
"use strict";
const crypto = require("node:crypto");
const core = require("./core.js");
const { hashOf, cleanNick, dayIdOf, range, claim, nickKey, limited, out, bad, devOf } = core;

const MODES = ["classic", "rush", "seafarers", "big"]; // w51 "big": Roar Special, board "double" (two base sets, 13 points); needs a deploy before the app sends it (src/leaderboard-config.js GAMES_BIG)
const LEVELS = ["beginner", "simple", "intermediate", "expert", "trader", "builder", "shark", "master", "super", "grandmaster", "superplus", "custom"];
const SCOPES = ["today", "week", "month", "all", "7d", "30d"]; // w62 + rolling 7 / 30 days (the old four stay for clients up to 2.0.68)
const SORTS = ["games", "win", "acc", "time", "points"];
const MIN = { today: 3, week: 5, month: 10, all: 10, "7d": 5, "30d": 10 }; // games needed in the period for Win % (and reviewed games for accuracy)
const ROLL = { "7d": 7, "30d": 30 };
// w62 POINTS per game. Strength of a bot seat (from the measured ratings in src/bot-stats.js RATING, in plain steps):
const LV_W = { simple: 2, beginner: 2, intermediate: 4, trader: 4, shark: 4, builder: 4, custom: 4, expert: 6, master: 8, super: 10, superplus: 12, grandmaster: 14 };
/** Points of one game: a win 10 + the strength of every bot at the table; a loss 2 + 2 per player you finished ahead of (when the place is
 *  known); + 1 per full 20% accuracy (0-5) once the review is final. 3 Hard bots: win 28, 2nd of 4 = 6. Rebuildable from any stored row. */
function pointsOf(g) {
  const bots = String(g.bots || "").split(",").filter(Boolean);
  let p;
  if (g.won) p = 10 + bots.reduce((s, b) => s + (LV_W[b] ?? 4), 0);
  else { p = 2; const n = g.n | 0, pl = g.place | 0; if (pl >= 2 && pl <= n) p += 2 * (n - pl); }
  if (g.acc != null && Number.isFinite(+g.acc)) p += Math.min(5, Math.max(0, Math.floor(+g.acc / 20)));
  return p;
}
const HEAL_MAX = 25, FIRST_MON = 348, FINAL_AFTER = 3; // FIRST_MON: Monday 14 Dec 2026, the deploy week of the points: the first week with a champion
// (no trophies for weeks before the points existed). App setting CHAMP_FROM (a date, YYYY-MM-DD) moves it: the week of that date is the first.
// A week is final 3 days after its Sunday (live reports take up to 3 days).
const firstMon = (env) => { const v = env && env.CHAMP_FROM, t = v ? Date.parse(v + "T12:00:00Z") : NaN; return Number.isFinite(t) ? range("week", dayIdOf(t))[0] : FIRST_MON; };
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
  let place = null; // w62 optional (clients from 2.0.69): your place at the end, 1 = the winner
  if (g.place != null) { if (!Number.isInteger(g.place) || g.place < 1 || g.place > n || (g.won ? g.place !== 1 : g.place < 2)) return { why: "bad_place" }; place = g.place; }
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
  if (place != null) row.place = place;
  return { row };
}

/** Rebuild the GStats rows `keys` of one identity from its games (idempotent: a lost concurrent update heals on the next game). */
async function refresh(store, aid, games, keys) {
  const want = new Set(keys), agg = new Map();
  for (const g of games) for (const k of keysOf(g)) {
    if (!want.has(k)) continue;
    const a = agg.get(k) || { g: 0, w: 0, an: 0, as: 0, t: 0, p: 0 }; a.g += 1; if (g.won) a.w += 1; if (g.acc != null) { a.an += 1; a.as += g.acc; } a.t += Math.max(0, +g.ms || 0); a.p += pointsOf(g); agg.set(k, a);
  }
  for (const k of want) {
    const a = agg.get(k);
    if (a) await store.upsert("GStats", { partitionKey: k, rowKey: aid, g: a.g, w: a.w, an: a.an, as: Math.round(a.as * 10) / 10, t: Math.round(a.t), p: a.p }); else await store.del("GStats", k, aid);
  }
}
/** w62 every GStats row of one identity, rebuilt from its games (all periods it ever played in + today's): the points rebuild of old rows. */
async function rebuild(store, aid, now, games = null) {
  games = games || (await store.list("Games", { pk: aid }));
  await refresh(store, aid, games, withNow(games.flatMap(keysOf), now));
  return games.length;
}
/** w62 board rows without points (written before w62): rebuild those identities (at most HEAL_MAX per call). True when any was rebuilt. */
async function healPts(store, rows, now) {
  const aids = [...new Set(rows.filter((r) => r.p == null && (r.g | 0) > 0).map((r) => r.rowKey))].slice(0, HEAL_MAX);
  for (const aid of aids) await rebuild(store, aid, now);
  return aids.length > 0;
}
/** w62 the one-off rebuild of every identity (api/scripts/rebuild-points.js; also safe to run again). */
async function rebuildAll(store, now = Date.now()) {
  let ids = 0, games = 0;
  for (const a of await store.list("GIds", { pk: "a" })) { games += await rebuild(store, a.rowKey, now); ids += 1; }
  return { ids, games };
}

// ── the handlers ──
async function getMe(store, env, req) {
  const now = env.now ?? Date.now(), w = await who(store, env, req); if (w.err) return w.err;
  if (limited("r:" + w.h, 240, 600e3, now)) return out(429, { error: "slow_down" });
  if (!w.aid) return out(200, { joined: false, nick: await nickOf(store, w.h) });
  const a = await store.get("GIds", "a", w.aid);
  const games = await store.list("Games", { pk: w.aid }), devs = await store.list("GIds", { pk: "d", where: { aid: w.aid } });
  if (games.length) { const r = await store.get("GStats", "A|all", w.aid); if (!r || r.t == null || r.p == null) await rebuild(store, w.aid, now, games); } // w53 heal rows from before the time sum; w62 and the points (all rows)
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
      return out(200, { ok: true, dup: true, accSet: true, gp: pointsOf(upd), gpAdd: pointsOf(upd) - pointsOf(prev) });
    }
    return out(200, { ok: true, dup: true, accSet: false });
  }
  if (games.filter((g) => g.src === "live" && g.rday === c.row.rday).length >= DAY_CAP) return out(429, { error: "day_cap", cap: DAY_CAP });
  const row = { partitionKey: w.aid, ...c.row };
  try { await store.create("Games", row); } catch (e) { if (e.code === "exists") return out(200, { ok: true, dup: true, accSet: false }); throw e; }
  const all = [...games, row];
  const old = (await store.get("GStats", "A|all", w.aid));
  if (old && old.p == null) await rebuild(store, w.aid, now, all); else await refresh(store, w.aid, all, withNow(keysOf(row), now)); // w62 an identity from before the points: all its rows at once
  return out(200, { ok: true, dup: false, accSet: false, gp: pointsOf(row) }); // w62 gp: this game's points (the app's "+24 points" moment)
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
  if (keys.size) { const old = await store.get("GStats", "A|all", w.aid); if (old && old.p == null) await rebuild(store, w.aid, now, games); else await refresh(store, w.aid, games, withNow([...keys], now)); }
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
  for (const c of await store.list("GChamp", { pk: "w", where: { aid } })) await store.upsert("GChamp", { ...c, aid: "", p: 0 }); // w62 a removed champion's weeks keep no trace of them
  await store.del("GIds", "a", aid);
  return out(200, { removed: games.length });
}

const pad5 = (d) => String(d).padStart(5, "0");
/** w62 the weekly champions: GChamp w/<monday> = { aid, p, fin }. Weeks since the first (FIRST_MON or CHAMP_FROM) that ended are worked out once (at most 6 per call); the
 *  last one again on every read until it is final (FINAL_AFTER days after its Sunday). Ties: more points, more wins, more games, then the name. */
async function champions(store, now, nicks, first = FIRST_MON) {
  const today = dayIdOf(now), mon = range("week", today)[0], have = new Map((await store.list("GChamp", { pk: "w" })).map((r) => [+r.rowKey, r]));
  let n = 0;
  for (let w = mon - 7; w >= first && n < 6; w -= 7) {
    if (have.get(w)?.fin) continue;
    n += 1;
    let rows = await store.list("GStats", { pk: "W" + w + "|all" });
    if (await healPts(store, rows, now)) rows = await store.list("GStats", { pk: "W" + w + "|all" });
    const best = rows.filter((r) => r.p > 0 && nicks.get(r.rowKey)).sort((x, y) => y.p - x.p || (y.w | 0) - (x.w | 0) || (y.g | 0) - (x.g | 0) || nicks.get(x.rowKey).localeCompare(nicks.get(y.rowKey)))[0];
    const row = { partitionKey: "w", rowKey: pad5(w), aid: best ? best.rowKey : "", p: best ? best.p : 0, fin: today >= w + 7 + FINAL_AFTER ? 1 : 0 };
    await store.upsert("GChamp", row); have.set(w, row);
  }
  return have;
}

async function getGamesBoard(store, env, req) {
  const now = env.now ?? Date.now(), q = req.query || {};
  const scope = SCOPES.includes(q.scope) ? q.scope : "week", mode = ["all", ...MODES].includes(q.mode) ? q.mode : "all", sort = SORTS.includes(q.sort) ? q.sort : "points"; // w62 the default sort is points
  let aid = null, h = null;
  if (req.deviceId) { const w = await who(store, env, req); if (w.err) return w.err; aid = w.aid; h = w.h; }
  if (limited("r:" + (h || req.ip || "?"), 240, 600e3, now)) return out(429, { error: "slow_down" });
  const today = dayIdOf(now), min = MIN[scope], roll = ROLL[scope];
  // rolling: the day rows of the last N days (today included); + the day before them, for the movement since yesterday
  const dayKeys = roll ? Array.from({ length: roll + 1 }, (_, i) => "D" + (today - i) + "|" + mode) : null;
  const moving = sort === "points" && (roll || scope === "all");
  const load = async () => {
    if (roll) { const parts = await Promise.all(dayKeys.map((k) => store.list("GStats", { pk: k }))); return parts; }
    const main = await store.list("GStats", { pk: periodKey(scope, today) + "|" + mode });
    return moving ? [main, await store.list("GStats", { pk: "D" + today + "|" + mode })] : [main];
  };
  let parts = await load();
  if (await healPts(store, parts.flat(), now)) parts = await load(); // w62 rows from before the points: rebuilt once
  const sum = (lists) => { const m = new Map(); for (const rows of lists) for (const r of rows) { const a = m.get(r.rowKey) || { rowKey: r.rowKey, g: 0, w: 0, an: 0, as: 0, t: 0, p: 0 }; a.g += r.g | 0; a.w += r.w | 0; a.an += r.an | 0; a.as += +r.as || 0; a.t = a.t == null || r.t == null ? null : a.t + +r.t; a.p = a.p == null || r.p == null ? null : a.p + +r.p; m.set(r.rowKey, a); } return [...m.values()]; };
  const rows = roll ? sum(parts.slice(0, roll)) : parts[0];
  const nicks = new Map((await store.list("Players", { pk: "p" })).map((p) => [p.rowKey, p.nick]));
  const conv = (r) => ({ aid: r.rowKey, nick: nicks.get(r.rowKey) || null, games: r.g | 0, wins: r.w | 0, win: r.g ? Math.round((100 * r.w) / r.g) : 0, accN: r.an | 0, acc: r.an ? Math.round((10 * r.as) / r.an) / 10 : null, time: r.t == null ? null : +r.t, pts: r.p == null ? null : +r.p });
  const ok = (x) => (sort === "games" ? x.games > 0 : sort === "time" ? x.games > 0 && x.time != null : sort === "points" ? x.games > 0 && x.pts != null : sort === "win" ? x.games >= min : x.accN >= min); // w53 an unknown time (an old row) is not on the Time board
  const val = (x) => (sort === "games" ? x.games : sort === "time" ? x.time : sort === "points" ? x.pts : sort === "win" ? x.win : x.acc);
  const tie = (x) => (sort === "acc" ? x.accN : sort === "points" ? x.wins * 1e4 + x.games : x.games);
  const rank = (list) => { const named = list.filter((x) => x.nick && ok(x)).sort((x, y) => val(y) - val(x) || tie(y) - tie(x) || x.nick.localeCompare(y.nick)); named.forEach((x) => { x.rank = 1 + named.filter((y) => val(y) > val(x)).length; }); return named; };
  const all = rows.map(conv), named = rank(all);
  // w62 movement since yesterday (points boards): yesterday's board from the same rows (rolling: the window one day earlier; all time: minus today)
  let before = null;
  if (moving) {
    let yRows;
    if (roll) yRows = sum(parts.slice(1, roll + 1));
    else { const td = new Map(parts[1].map((r) => [r.rowKey, r])); yRows = parts[0].map((r) => { const d = td.get(r.rowKey); return d ? { ...r, g: (r.g | 0) - (d.g | 0), w: (r.w | 0) - (d.w | 0), an: (r.an | 0) - (d.an | 0), as: (+r.as || 0) - (+d.as || 0), t: r.t == null || d.t == null ? null : r.t - d.t, p: r.p == null || d.p == null ? null : r.p - d.p } : r; }).filter((r) => r.g > 0); }
    before = new Map(rank(yRows.map(conv)).map((x) => [x.aid, x.rank]));
  }
  // w62 weekly champions: trophies per identity (points, all modes)
  const ch = await champions(store, now, nicks, firstMon(env)), cups = new Map();
  for (const r of ch.values()) if (r.aid) cups.set(r.aid, (cups.get(r.aid) || 0) + 1);
  const row = (x) => ({ rank: x.rank ?? null, nick: x.nick, games: x.games, wins: x.wins, win: x.win, acc: x.acc, accN: x.accN, time: x.time, pts: x.pts, ...(cups.get(x.aid) ? { cups: cups.get(x.aid) } : {}), ...(before && x.rank ? (before.has(x.aid) ? { mv: before.get(x.aid) - x.rank } : { nw: true }) : {}), ...(x.aid === aid ? { me: true } : {}) });
  const from = scope === "all" ? null : roll ? today - roll + 1 : range(scope, today)[0];
  const body = { scope, mode, sort, min: sort === "games" || sort === "time" || sort === "points" ? 0 : min, from, to: today, count: named.length, selfReported: true, top: named.slice(0, TOP).map(row) };
  const lw = ch.get(range("week", today)[0] - 7); // last week's champion
  if (lw?.aid && nicks.get(lw.aid)) body.champ = { nick: nicks.get(lw.aid), pts: lw.p, week: lw.rowKey ? +lw.rowKey : null, fin: !!lw.fin, ...(lw.aid === aid ? { me: true } : {}) };
  if (aid) {
    const m = all.find((x) => x.aid === aid);
    body.me = m ? { ...row(m), ok: ok(m) } : { rank: null, nick: await nickOf(store, aid), games: 0, wins: 0, win: 0, acc: null, accN: 0, time: 0, pts: 0, ...(cups.get(aid) ? { cups: cups.get(aid) } : {}), me: true, ok: false };
    // w62 the one just above you (the progress hint "6 points to pass Rosa"), when you are ranked and not first
    if (m && ok(m) && m.rank > 1) { const up = named.filter((y) => val(y) > val(m)).pop(); if (up) body.me.next = { nick: up.nick, gap: val(up) - val(m), rank: up.rank }; }
    // w62 r2 at #1 alone: the lead over the next one (the hint "12 points ahead of Bram")
    if (m && ok(m) && m.rank === 1) { const dn = named.find((y) => y.aid !== aid && val(y) < val(m)); if (dn) body.me.lead = { nick: dn.nick, gap: val(m) - val(dn), of: val(m) }; }
  }
  return out(200, body);
}

module.exports = { pointsOf, rebuild, rebuildAll, LV_W, getMe, postJoin, postResult, postBackfill, postClaim, postCode, postGamesNick, deleteGamesMe, getGamesBoard, checkGame, newCode, normCode, periodsOf, MIN, DAY_CAP, _fails: fails };
