// w48 the games leaderboard: cd api && node --test test/*.test.js   (no Azure: the in-memory table fake)
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const core = require("../src/lib/core.js"), G = require("../src/lib/games.js"), { handle, maxBody } = require("../src/lib/http.js"), { memStore } = require("../src/lib/memstore.js");

const NOW = Date.parse("2026-12-02T10:00:00+01:00"); // Wednesday 2 Dec 2026, Amsterdam
const TODAY = core.dayIdOf(NOW);
const env = (o = {}) => ({ PEPPER: "test-pepper", ALLOWED_ORIGIN: "https://tteulings.github.io,http://localhost:*", now: NOW, ...o });
const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
const H = (k) => core.hashOf("test-pepper", uuid(k));
const call = (fn, s, k, body, o = {}) => fn(s, o.env || env(), { deviceId: k == null ? undefined : uuid(k), body, query: o.query, ip: o.ip || "1.2.3.4" });
let gid = 0;
const game = (o = {}) => ({ id: "g" + (++gid).toString(36).padStart(7, "0"), end: NOW - 3600e3, mode: "classic", n: 4, bots: ["expert", "expert", "master"], pts: 10, vp: 10, won: true, acc: 82.34, ms: 40 * 60e3, turns: 60, ...o });
const join = async (s, k, nick = "Anna") => (await call(G.postJoin, s, k, { nick })).body;
const board = async (s, k, query) => (await call(G.getGamesBoard, s, k, null, { query })).body;
const dump = (s) => JSON.stringify([...s.tables.entries()].map(([t, m]) => [t, [...m.entries()]]));
test.beforeEach(() => { core._hits.clear(); G._fails.clear(); });

test("recovery code: 80 bits, Crockford base 32, typed loosely", () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) { const c = G.newCode(); assert.match(c, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/); seen.add(c); }
  assert.equal(seen.size, 500);
  assert.equal(G.normCode(" 7kq2 m9xd-4hrt-b0wn "), "7KQ2M9XD4HRTB0WN");
  assert.equal(G.normCode("7KQ2-M9XD-4HRT-BOWN"), "7KQ2M9XD4HRTB0WN"); // O → 0
  assert.equal(G.normCode("IIII-LLLL-0000-0000"), "1111111100000000");
  for (const no of ["", "7KQ2-M9XD-4HRT", "7KQ2-M9XD-4HRT-B0WU", null, 5, "x".repeat(50)]) assert.equal(G.normCode(no), null, String(no));
});

test("join: reuses the puzzle nickname, issues a code shown once and stored only as a peppered hash", async () => {
  const s = memStore();
  await core.postNick(s, env(), { body: { deviceId: uuid(1), nick: "Anna" } });
  const r = await call(G.postJoin, s, 1, {}); assert.equal(r.status, 200); assert.equal(r.body.nick, "Anna");
  const code = r.body.code, d = dump(s);
  assert.ok(!d.includes(code) && !d.includes(code.replace(/-/g, "")), "the plain code is never stored");
  assert.ok(!d.includes(uuid(1)), "the raw device id is never stored");
  assert.equal((await s.get("GIds", "a", H(1))).rc, core.hashOf("test-pepper", "rc:" + code.replace(/-/g, "")));
  assert.equal((await call(G.postJoin, s, 1, {})).status, 409, "joined once");
  assert.equal((await call(G.postJoin, s, 2, {})).body.error, "need_nick");
  assert.equal((await call(G.postJoin, s, 2, { nick: "anna" })).body.error, "taken");
  assert.equal((await call(G.getMe, s, 1)).body.joined, true);
  assert.deepEqual((await call(G.getMe, s, 3)).body, { joined: false, nick: null });
});

test("result: plausibility checks", async () => {
  const s = memStore(); await join(s, 1);
  const bad = async (o, why) => { const r = await call(G.postResult, s, 1, { game: game(o) }); assert.equal(r.status, 400, why); assert.equal(r.body.error, why); };
  await bad({ id: "UPPER123" }, "bad_id"); await bad({ mode: "duel" }, "bad_mode"); await bad({ n: 7 }, "bad_players");
  await bad({ mode: "seafarers", n: 5, bots: ["expert", "expert", "expert", "expert"] }, "bad_players"); await bad({ bots: ["expert"] }, "bad_bots");
  await bad({ pts: 30 }, "bad_target"); await bad({ vp: 14 }, "bad_points"); await bad({ won: "yes" }, "bad_result");
  await bad({ vp: 8 }, "won_below_target"); await bad({ won: false, vp: 12 }, "lost_above_target");
  await bad({ acc: 101 }, "bad_accuracy"); await bad({ acc: -1 }, "bad_accuracy"); await bad({ ms: 30e3 }, "bad_duration");
  await bad({ turns: 2 }, "bad_turns"); await bad({ ms: 150e3, turns: 200 }, "too_fast");
  await bad({ end: NOW + 3600e3 }, "bad_end"); await bad({ end: NOW - 5 * 864e5 }, "too_old");
  assert.equal((await call(G.postResult, s, 9, { game: game() })).status, 403, "not joined");
  const ok = await call(G.postResult, s, 1, { game: game({ bots: ["expert", "zzz", "master"] }) }); assert.equal(ok.status, 200);
  assert.equal((await s.list("Games", { pk: H(1) }))[0].bots, "expert,custom,master", "an unknown level is kept as custom");
});

test("result: dedupe by game id; a later report may only add a missing accuracy", async () => {
  const s = memStore(); await join(s, 1);
  const g = game({ acc: null });
  assert.equal((await call(G.postResult, s, 1, { game: g })).body.dup, false);
  const again = await call(G.postResult, s, 1, { game: { ...g, won: false, vp: 3 } }); assert.equal(again.body.dup, true); assert.equal(again.body.accSet, false);
  const acc = await call(G.postResult, s, 1, { game: { ...g, acc: 77 } }); assert.equal(acc.body.accSet, true);
  const acc2 = await call(G.postResult, s, 1, { game: { ...g, acc: 99 } }); assert.equal(acc2.body.accSet, false, "accuracy set once");
  const rows = await s.list("Games", { pk: H(1) }); assert.equal(rows.length, 1); assert.equal(rows[0].won, true); assert.equal(rows[0].acc, 77);
  const b = await board(s, 1, { scope: "today", sort: "games" }); assert.equal(b.me.games, 1); assert.equal(b.me.acc, 77);
});

test("result: at most 40 live games per identity per Amsterdam day", async () => {
  const s = memStore(); await join(s, 1);
  for (let i = 0; i < G.DAY_CAP; i++) assert.equal((await call(G.postResult, s, 1, { game: game() }, { env: env({ now: NOW + i * 60e3 }) })).status, 200, "game " + i);
  core._hits.clear();
  const r = await call(G.postResult, s, 1, { game: game() }, { env: env({ now: NOW + 3600e3 }) }); assert.equal(r.status, 429); assert.equal(r.body.error, "day_cap");
});

test("boards: most games, win % and accuracy with a minimum, per mode and period, labelled self-reported", async () => {
  const s = memStore();
  await join(s, 1, "Anna"); await join(s, 2, "Bram"); await join(s, 3, "Cor");
  const put = async (k, n, o) => { for (let i = 0; i < n; i++) { core._hits.clear(); assert.equal((await call(G.postResult, s, k, { game: game(o(i)) })).status, 200); } };
  await put(1, 6, (i) => ({ won: i < 3, vp: i < 3 ? 10 : 7, acc: 80 })); // 6 games, 50 %, acc 80
  await put(2, 3, () => ({ mode: "rush", acc: 95 })); // 3 games, 100 %, acc 95: below the week minimum of 5
  await put(3, 5, (i) => ({ won: i === 0, vp: i === 0 ? 10 : 6, acc: null, end: NOW - 864e5 * 2 })); // Monday: this week, not today
  let b = await board(s, 1, { scope: "week", sort: "games" });
  assert.equal(b.selfReported, true); assert.deepEqual(b.top.map((x) => [x.rank, x.nick, x.games]), [[1, "Anna", 6], [2, "Cor", 5], [3, "Bram", 3]]);
  assert.equal(b.me.me, true); assert.equal(b.me.nick, "Anna");
  b = await board(s, 1, { scope: "week", sort: "win" }); assert.equal(b.min, 5);
  assert.deepEqual(b.top.map((x) => [x.nick, x.win]), [["Anna", 50], ["Cor", 20]], "Bram has too few games for Win %");
  b = await board(s, 2, { scope: "week", sort: "win" }); assert.equal(b.me.ok, false); assert.equal(b.me.rank, null);
  b = await board(s, 1, { scope: "week", sort: "acc" }); assert.deepEqual(b.top.map((x) => [x.nick, x.acc]), [["Anna", 80]], "Cor has no reviewed games");
  b = await board(s, 1, { scope: "today", sort: "acc" }); assert.deepEqual(b.top.map((x) => x.nick), ["Bram", "Anna"]);
  b = await board(s, 1, { scope: "week", mode: "rush" }); assert.deepEqual(b.top.map((x) => x.nick), ["Bram"]);
  b = await board(s, null, { scope: "today", mode: "classic" }); assert.deepEqual(b.top.map((x) => x.nick), ["Anna"]); assert.equal(b.me, undefined);
  b = await board(s, null, { scope: "all" }); assert.equal(b.count, 3); assert.equal(b.from, null);
  // a board read is one partition: the GStats key of the period
  assert.ok(await s.get("GStats", "A|all", H(1))); assert.ok(await s.get("GStats", "D" + TODAY + "|classic", H(1)));
});

test("w53 time played: summed per period and mode, sort=time, the minimum does not apply", async () => {
  const s = memStore();
  await join(s, 1, "Anna"); await join(s, 2, "Bram"); await join(s, 3, "Cor");
  const put = async (k, list) => { for (const o of list) { core._hits.clear(); assert.equal((await call(G.postResult, s, k, { game: game(o) })).status, 200); } };
  await put(1, [{ ms: 30 * 60e3 }, { ms: 45 * 60e3 }]); // 75 min, 2 games
  await put(2, [{ ms: 200 * 60e3, mode: "rush" }]); // 200 min, 1 game
  await put(3, [{ ms: 50 * 60e3, end: NOW - 864e5 * 2 }]); // Monday: this week, not today
  let b = await board(s, 1, { scope: "week", sort: "time" });
  assert.equal(b.sort, "time"); assert.equal(b.min, 0);
  assert.deepEqual(b.top.map((x) => [x.rank, x.nick, x.time, x.games]), [[1, "Bram", 200 * 60e3, 1], [2, "Anna", 75 * 60e3, 2], [3, "Cor", 50 * 60e3, 1]]);
  assert.equal(b.me.time, 75 * 60e3);
  b = await board(s, 1, { scope: "today", sort: "time", mode: "classic" }); assert.deepEqual(b.top.map((x) => [x.nick, x.time]), [["Anna", 75 * 60e3]]);
  b = await board(s, 1, { scope: "week", sort: "games" }); assert.ok(b.top.every((x) => typeof x.time === "number"), "every row carries its time");
  assert.equal((await s.get("GStats", "A|all", H(2))).t, 200 * 60e3);
  // an accuracy added later does not count the time twice
  const g = game({ ms: 10 * 60e3, acc: null }); core._hits.clear(); await call(G.postResult, s, 3, { game: g }); core._hits.clear(); await call(G.postResult, s, 3, { game: { ...g, acc: 70 } });
  assert.equal((await s.get("GStats", "A|all", H(3))).t, 60 * 60e3);
});

test("w53 time played: rows from before the time sum read as unknown (not 0) and heal on the next game or GET games/me", async () => {
  const s = memStore();
  await join(s, 1, "Anna"); await join(s, 2, "Bram");
  core._hits.clear(); await call(G.postResult, s, 1, { game: game({ ms: 30 * 60e3 }) });
  core._hits.clear(); await call(G.postResult, s, 1, { game: game({ ms: 20 * 60e3, mode: "rush" }) });
  core._hits.clear(); await call(G.postResult, s, 2, { game: game({ ms: 40 * 60e3 }) });
  // simulate rows written by the old server: no `t`
  const strip = async (aid) => { for (const [k, v] of s.tables.get("GStats")) if (v.rowKey === aid) { const { t, ...old } = v; s.tables.get("GStats").set(k, old); } };
  await strip(H(1)); await strip(H(2));
  let b = await board(s, 1, { scope: "week", sort: "games" });
  assert.deepEqual(b.top.map((x) => [x.nick, x.time]), [["Anna", null], ["Bram", null]], "unknown, never 0");
  b = await board(s, 1, { scope: "week", sort: "time" }); assert.deepEqual(b.top, [], "unknown times are not ranked"); assert.equal(b.me.ok, false);
  // Anna plays a classic game: every current row of hers is rebuilt, the rush rows too
  core._hits.clear(); await call(G.postResult, s, 1, { game: game({ ms: 5 * 60e3 }) });
  b = await board(s, 1, { scope: "week", sort: "time" }); assert.deepEqual(b.top.map((x) => [x.nick, x.time]), [["Anna", 55 * 60e3]]);
  b = await board(s, 1, { scope: "week", sort: "time", mode: "rush" }); assert.deepEqual(b.top.map((x) => [x.nick, x.time]), [["Anna", 20 * 60e3]]);
  // Bram only opens the app (GET games/me): healed too
  core._hits.clear(); assert.equal((await call(G.getMe, s, 2)).body.games, 1);
  b = await board(s, 1, { scope: "all", sort: "time" }); assert.deepEqual(b.top.map((x) => [x.nick, x.time]), [["Anna", 55 * 60e3], ["Bram", 40 * 60e3]]);
  // remove me still removes every row (the rebuilt ones included)
  core._hits.clear(); await call(G.deleteGamesMe, s, 1);
  assert.ok(![...s.tables.get("GStats").values()].some((v) => v.rowKey === H(1)));
});

test("recovery: another device claims the identity; wrong codes are rate limited; rotate revokes; sign out others", async () => {
  const s = memStore(); const { code } = await join(s, 1);
  await call(G.postResult, s, 1, { game: game() });
  const c = await call(G.postClaim, s, 2, { code: code.toLowerCase() }); assert.equal(c.status, 200); assert.equal(c.body.nick, "Anna"); assert.equal(c.body.games, 1);
  core._hits.clear();
  assert.equal((await call(G.postResult, s, 2, { game: game() })).status, 200, "device 2 reports into the identity");
  assert.equal((await board(s, 1, { scope: "today" })).me.games, 2);
  // wrong codes: 5 per device per hour, 20 per IP per hour
  for (let i = 0; i < 5; i++) assert.equal((await call(G.postClaim, s, 3, { code: G.newCode() })).status, 404);
  assert.equal((await call(G.postClaim, s, 3, { code })).status, 429, "locked even with the right code");
  for (let k = 10; k < 13; k++) for (let i = 0; i < 5; i++) await call(G.postClaim, s, k, { code: "nope" }, { ip: "9.9.9.9" });
  for (let i = 0; i < 5; i++) assert.equal((await call(G.postClaim, s, 20, { code: "nope" }, { ip: "9.9.9.9" })).status, 404); // misses 16-20
  assert.equal((await call(G.postClaim, s, 21, { code }, { ip: "9.9.9.9" })).status, 429, "the IP is locked after 20 misses");
  G._fails.clear();
  // rotate: the old code stops working at once; sign out the other devices
  const r = await call(G.postCode, s, 1, { signOut: true }); assert.equal(r.status, 200); assert.notEqual(r.body.code, code); assert.equal(r.body.signedOut, 1);
  assert.equal((await call(G.postClaim, s, 4, { code })).status, 404);
  assert.equal((await call(G.getMe, s, 2)).body.joined, false, "device 2 signed out");
  assert.equal((await call(G.postClaim, s, 4, { code: r.body.code })).status, 200);
});

test("claim: a device that has its own games is asked first", async () => {
  const s = memStore(); const a = await join(s, 1, "Anna"); await join(s, 2, "Bram");
  await call(G.postResult, s, 2, { game: game() });
  const c = await call(G.postClaim, s, 2, { code: a.code }); assert.equal(c.status, 409); assert.equal(c.body.error, "linked"); assert.equal(c.body.games, 1);
  assert.equal((await call(G.postClaim, s, 2, { code: a.code, replace: true })).status, 200);
  assert.equal((await call(G.getMe, s, 2)).body.nick, "Anna");
});

test("backfill: once, opt-in, only games from before joining, with per-game reasons", async () => {
  const s = memStore(); await join(s, 1);
  const old = [game({ end: NOW - 30 * 864e5 }), game({ end: NOW - 10 * 864e5, won: false, vp: 6 }), game({ end: NOW - 500 * 864e5 }), game({ end: NOW + 864e5 }), { id: "bad id" }];
  const r = await call(G.postBackfill, s, 1, { games: [...old, old[0]] }); assert.equal(r.status, 200);
  assert.equal(r.body.added, 2); assert.equal(r.body.dup, 1); assert.deepEqual(r.body.rejected.map((x) => x.why), ["too_old", "bad_end", "bad_id"]);
  assert.equal((await call(G.postBackfill, s, 1, { games: [game({ end: NOW - 864e5 })] })).body.error, "backfill_done");
  assert.equal((await s.list("Games", { pk: H(1) })).every((g) => g.src === "backfill"), true);
  const b = await board(s, 1, { scope: "all" }); assert.equal(b.me.games, 2);
  assert.equal((await board(s, 1, { scope: "today" })).me.games, 0, "counted on the days they were played");
  const s2 = memStore(); await join(s2, 1);
  assert.equal((await call(G.postBackfill, s2, 1, { games: Array.from({ length: 101 }, () => game()) })).body.error, "bad_games");
  assert.equal(maxBody("games/backfill"), 40000); assert.equal(maxBody("games/result"), 4000);
});

test("remove me: every game row, the board rows, the links, the code and the identity", async () => {
  const s = memStore(); const { code } = await join(s, 1); await call(G.postClaim, s, 2, { code });
  for (let i = 0; i < 3; i++) { core._hits.clear(); await call(G.postResult, s, 1, { game: game({ mode: i ? "classic" : "rush" }) }); }
  await join(s, 3, "Bram"); await call(G.postResult, s, 3, { game: game() });
  const r = await call(G.deleteGamesMe, s, 2); assert.equal(r.status, 200); assert.equal(r.body.removed, 3);
  const left = dump(s);
  assert.ok(!left.includes(H(1)) || (await s.get("Players", "p", H(1))), "only the Daily-puzzle nickname row of device 1 may remain");
  assert.equal((await s.list("Games", { pk: H(1) })).length, 0);
  for (const [, m] of [["GStats", s.tables.get("GStats")]]) for (const e of m.values()) assert.notEqual(e.rowKey, H(1));
  assert.equal((await s.list("GIds", { pk: "d", where: { aid: H(1) } })).length, 0);
  assert.equal(await s.get("GIds", "a", H(1)), null);
  assert.equal((await call(G.postClaim, s, 4, { code })).status, 404, "the code is gone");
  assert.equal((await board(s, null, { scope: "all" })).count, 1, "Bram stays");
  // the device can join again afterwards
  assert.equal((await call(G.postJoin, s, 1, {})).status, 200);
});

test("a device signed out of its own identity joins a new one with a new, games-only nickname (removed with it)", async () => {
  const s = memStore(); const { code } = await join(s, 1, "Anna");
  await call(G.postClaim, s, 2, { code }); await call(G.postCode, s, 2, { signOut: true }); // device 2 keeps "Anna", device 1 is out
  assert.equal((await call(G.postJoin, s, 1, {})).status, 400);
  assert.equal((await call(G.postJoin, s, 1, { nick: "Anna" })).body.error, "taken");
  const j = await call(G.postJoin, s, 1, { nick: "Anna2" }); assert.equal(j.status, 200);
  const me = await call(G.getMe, s, 1); assert.equal(me.body.nick, "Anna2");
  await call(G.deleteGamesMe, s, 1);
  assert.equal(await s.get("Players", "n", "anna2"), null, "the games-only nickname is freed");
  assert.ok(await s.get("Players", "n", "anna"), "Anna (the identity of device 2) stays");
});

test("the nickname is one name on both boards", async () => {
  const s = memStore(); await join(s, 1, "Anna");
  const n = await call(G.postGamesNick, s, 1, { nick: "Annie" }); assert.equal(n.status, 200);
  assert.equal((await s.get("Players", "p", H(1))).nick, "Annie", "the Daily puzzle nickname follows");
  assert.equal(await s.get("Players", "n", "anna"), null);
  await join(s, 2, "Bram");
  assert.equal((await call(G.postGamesNick, s, 2, { nick: "annie" })).status, 409);
  assert.equal((await call(G.postGamesNick, s, 2, { nick: "kut" })).status, 400);
});

test("http: the games routes are served with CORS; GET and DELETE on games/me", async () => {
  const s = memStore(), e = env();
  const r = await handle(s, e, { method: "GET", route: "games/board", origin: "https://tteulings.github.io", query: { scope: "all" }, body: null });
  assert.equal(r.status, 200); assert.equal(r.headers["Access-Control-Allow-Origin"], "https://tteulings.github.io"); assert.equal(r.body.selfReported, true);
  assert.equal((await handle(s, e, { method: "GET", route: "games/me", body: null, deviceId: uuid(1) })).status, 200);
  assert.equal((await handle(s, e, { method: "DELETE", route: "games/me", body: null, deviceId: uuid(1) })).status, 200);
  assert.equal((await handle(s, e, { method: "PUT", route: "games/me", body: null })).status, 404);
});
