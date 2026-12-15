// w62 games leaderboard: points, rolling 7 days, movement since yesterday, weekly champions, the rebuild of old rows, old-client compatibility.
// cd api && node --test test/*.test.js
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const core = require("../src/lib/core.js"), G = require("../src/lib/games.js"), { memStore } = require("../src/lib/memstore.js");

const NOW = Date.parse("2026-12-02T10:00:00+01:00"); // Wednesday 2 Dec 2026, Amsterdam
const DAY = 864e5;
const env = (o = {}) => ({ PEPPER: "test-pepper", now: NOW, ...o });
const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
const H = (k) => core.hashOf("test-pepper", uuid(k));
const call = (fn, s, k, body, o = {}) => { core._hits.clear(); return fn(s, o.env || env(), { deviceId: k == null ? undefined : uuid(k), body, query: o.query, ip: "1.2.3.4" }); };
let gid = 0;
const game = (o = {}) => ({ id: "p" + (++gid).toString(36).padStart(7, "0"), end: NOW - 3600e3, mode: "classic", n: 4, bots: ["expert", "expert", "expert"], pts: 10, vp: 10, won: true, ms: 40 * 60e3, turns: 60, ...o });
const loss = (o = {}) => game({ won: false, vp: 7, ...o });
const join = (s, k, nick) => call(G.postJoin, s, k, { nick });
const res = (s, k, g, o) => call(G.postResult, s, k, { game: g }, o);
const board = async (s, k, query, o) => (await call(G.getGamesBoard, s, k, null, { query, ...o })).body;
test.beforeEach(() => { core._hits.clear(); G._fails.clear(); });

test("points formula: a win 10 + bot strength, a loss 2 + place, accuracy bonus", () => {
  const P = (o) => G.pointsOf({ n: 4, bots: "expert,expert,expert", won: true, ...o });
  assert.equal(P({}), 28, "win vs 3 Hard: 10 + 3 × 6");
  assert.equal(P({ bots: "grandmaster,grandmaster,grandmaster" }), 52);
  assert.equal(P({ bots: "simple,beginner,simple" }), 16);
  assert.equal(P({ n: 3, bots: "expert,expert" }), 22, "fewer opponents, fewer points");
  assert.equal(P({ n: 6, bots: "expert,expert,expert,expert,expert" }), 40);
  assert.equal(P({ bots: "expert,zzz,master" }), 10 + 6 + 4 + 8, "an unknown level counts as custom (4)");
  assert.equal(P({ acc: 80 }), 32, "+1 per full 20%"); assert.equal(P({ acc: 100 }), 33); assert.equal(P({ acc: 19.9 }), 28);
  assert.equal(P({ won: false }), 2, "a loss without a known place");
  assert.equal(P({ won: false, place: 2 }), 6, "2nd of 4"); assert.equal(P({ won: false, place: 3 }), 4); assert.equal(P({ won: false, place: 4 }), 2);
  assert.equal(P({ won: false, place: 2, acc: 60 }), 9);
  assert.ok(P({ won: false, place: 2 }) > P({ won: false, place: 4 }));
});

test("result: the optional place is checked and stored; the reply carries this game's points", async () => {
  const s = memStore(); await join(s, 1, "Anna");
  assert.equal((await res(s, 1, game({ place: 2 }))).body.error, "bad_place", "a win is 1st");
  assert.equal((await res(s, 1, loss({ place: 1 }))).body.error, "bad_place");
  assert.equal((await res(s, 1, loss({ place: 5 }))).body.error, "bad_place");
  assert.equal((await res(s, 1, loss({ place: 2.5 }))).body.error, "bad_place");
  const r = await res(s, 1, loss({ place: 2, id: "placed01" })); assert.equal(r.status, 200); assert.equal(r.body.gp, 6);
  assert.equal((await s.get("Games", H(1), "placed01")).place, 2);
  const w = await res(s, 1, game({ id: "won00001" })); assert.equal(w.body.gp, 28);
  const a = await res(s, 1, game({ id: "won00001", acc: 85 })); assert.equal(a.body.accSet, true); assert.equal(a.body.gp, 32); assert.equal(a.body.gpAdd, 4);
  const b = await board(s, 1, { scope: "7d", sort: "points" }); assert.equal(b.me.pts, 38);
});

test("rolling 7 days: never empty on a Monday; points are the default sort; old periods still answer", async () => {
  const s = memStore(); await join(s, 1, "Anna"); await join(s, 2, "Bram");
  const MON = Date.parse("2026-12-07T09:00:00+01:00");
  await res(s, 1, game({ end: NOW - 3600e3 }), { env: env() }); // Wed
  await res(s, 2, game({ end: NOW - 3600e3, bots: ["master", "master", "master"] })); // Wed: 34
  const e = env({ now: MON });
  let b = await board(s, 1, { scope: "week", sort: "points" }, { env: e }); assert.equal(b.top.length, 0, "the calendar week is empty on Monday");
  b = await board(s, 1, { scope: "7d" }, { env: e }); assert.equal(b.sort, "points");
  assert.deepEqual(b.top.map((x) => [x.rank, x.nick, x.pts]), [[1, "Bram", 34], [2, "Anna", 28]]);
  assert.equal(b.from, core.dayIdOf(MON) - 6); assert.equal(b.me.next.nick, "Bram"); assert.equal(b.me.next.gap, 6);
  b = await board(s, 1, { scope: "7d" }, { env: env({ now: NOW + 8 * DAY }) }); assert.equal(b.top.length, 0, "out of the window after 7 days");
  b = await board(s, 1, { scope: "30d" }, { env: env({ now: NOW + 8 * DAY }) }); assert.equal(b.top.length, 2);
  b = await board(s, 1, { scope: "7d", mode: "rush" }, { env: e }); assert.equal(b.top.length, 0);
});

test("movement since yesterday: rolling and all time; new entries are marked", async () => {
  const s = memStore(); for (const [k, n] of [[1, "Anna"], [2, "Bram"], [3, "Cor"]]) await join(s, k, n);
  const yest = NOW - DAY;
  await res(s, 1, game({ end: yest - 3600e3 })); // Anna 28 yesterday
  await res(s, 2, loss({ end: yest - 3600e3, place: 2 })); // Bram 6 yesterday
  await res(s, 2, game({ end: NOW - 1800e3, bots: ["master", "master", "master"] })); // Bram +34 today = 40
  await res(s, 3, loss({ end: NOW - 1800e3 })); // Cor new today: 2
  for (const scope of ["7d", "all"]) {
    const b = await board(s, 1, { scope, sort: "points" });
    assert.deepEqual(b.top.map((x) => [x.nick, x.rank, x.mv ?? (x.nw ? "new" : null)]), [["Bram", 1, 1], ["Anna", 2, -1], ["Cor", 3, "new"]], scope);
    assert.equal(b.me.mv, -1);
  }
  const g = await board(s, 1, { scope: "7d", sort: "games" }); assert.ok(g.top.every((x) => x.mv == null && !x.nw), "only the points boards move");
});

test("weekly champion: the top of a finished Mon-Sun week, a trophy per week won, kept once final", async () => {
  const ce = (o = {}) => env({ CHAMP_FROM: "2026-11-02", ...o }); // the champion weeks start where the app setting says
  const s = memStore(); for (const [k, n] of [[1, "Anna"], [2, "Bram"]]) await join(s, k, n);
  // week of Mon 23 Nov: Bram wins it; week of Mon 30 Nov (this week, at NOW): not finished
  const wk1 = Date.parse("2026-11-25T12:00:00+01:00");
  await call(G.postBackfill, s, 1, { games: [] }); // (backfill is for before the join: use live results with an old "now")
  const e1 = env({ now: wk1 + 3600e3 });
  await res(s, 1, game({ end: wk1 }), { env: e1 }); // 28
  await res(s, 2, game({ end: wk1, bots: ["master", "master", "master"] }), { env: e1 }); // 34
  await res(s, 1, game({ end: NOW - 3600e3, bots: ["grandmaster", "grandmaster", "grandmaster"] })); // this week: Anna 52
  let b = await board(s, 1, { scope: "all" });
  assert.equal(b.champ, undefined, "by default no trophies for weeks before the deploy week (14 Dec 2026)");
  b = await board(s, 1, { scope: "all" }, { env: ce() });
  assert.deepEqual(b.champ && [b.champ.nick, b.champ.pts, b.champ.fin], ["Bram", 34, false], "Wednesday: not final yet");
  assert.equal(b.top.find((x) => x.nick === "Bram").cups, 1); assert.equal(b.top.find((x) => x.nick === "Anna").cups, undefined);
  assert.deepEqual(b.me.lead, { nick: "Bram", gap: 52 + 28 - 34, of: 80 }, "at #1: the lead over #2");
  const e2 = ce({ now: Date.parse("2026-12-03T12:00:00+01:00") }); // Thursday: final
  b = await board(s, 1, { scope: "7d" }, { env: e2 }); assert.equal(b.champ.fin, true);
  const row = await s.get("GChamp", "w", "00327"); assert.equal(row.aid, H(2)); assert.equal(row.fin, 1);
  // next week: Anna wins the week of 30 Nov; Bram keeps his trophy; the final week is not recomputed
  await s.upsert("GChamp", { ...row, p: 999 });
  const e3 = ce({ now: Date.parse("2026-12-10T12:00:00+01:00") });
  b = await board(s, 2, { scope: "all" }, { env: e3 });
  assert.equal(b.champ.nick, "Anna"); assert.equal(b.top.find((x) => x.nick === "Anna").cups, 1); assert.equal(b.me.cups, 1);
  assert.equal((await s.get("GChamp", "w", "00327")).p, 999, "a final week stays as it was");
});

test("rebuild: rows written before w62 (no points) are rebuilt on a board read, by games/me, by the next game, and all at once", async () => {
  const s = memStore(); for (const [k, n] of [[1, "Anna"], [2, "Bram"], [3, "Cor"]]) await join(s, k, n);
  await res(s, 1, game({ acc: 80 })); await res(s, 1, loss({ end: NOW - 3 * DAY + 3600e3 + 60e3, id: "oldloss1" }), { env: env({ now: NOW - 3 * DAY + 2 * 3600e3 }) });
  await res(s, 2, game()); await res(s, 3, game());
  const strip = () => { for (const [k, v] of s.tables.get("GStats")) { const { p, ...old } = v; s.tables.get("GStats").set(k, old); } };
  strip();
  let b = await board(s, 1, { scope: "7d" });
  assert.deepEqual(b.top.map((x) => [x.nick, x.pts]), [["Anna", 34], ["Bram", 28], ["Cor", 28]], "healed on read");
  assert.ok([...s.tables.get("GStats").values()].every((v) => v.p != null), "every row of the healed identities, old periods included");
  strip(); await call(G.getMe, s, 2); assert.equal((await s.get("GStats", "A|all", H(2))).p, 28, "games/me heals");
  strip(); await res(s, 3, loss({ place: 3 })); assert.equal((await s.get("GStats", "A|all", H(3))).p, 32, "the next game heals all rows");
  assert.ok([...s.tables.get("GStats").values()].filter((v) => v.rowKey === H(3)).every((v) => v.p != null));
  strip(); const r = await G.rebuildAll(s, NOW); assert.deepEqual(r, { ids: 3, games: 5 });
  assert.ok([...s.tables.get("GStats").values()].every((v) => v.p != null));
  const before = JSON.stringify([...s.tables.get("GStats").entries()]); await G.rebuildAll(s, NOW);
  assert.equal(JSON.stringify([...s.tables.get("GStats").entries()]), before, "idempotent");
});

test("old clients (2.0.68): the same queries answer with every field they read; no place sent is fine", async () => {
  const s = memStore(); await join(s, 1, "Anna"); await join(s, 2, "Bram");
  const r = await res(s, 1, { ...game(), place: undefined }); assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.equal(r.body.dup, false);
  await res(s, 2, loss());
  const KEYS = ["rank", "nick", "games", "wins", "win", "acc", "accN", "time"];
  for (const scope of ["today", "week", "month", "all"]) for (const sort of ["games", "time", "win", "acc"]) for (const mode of ["all", "classic"]) {
    const b = await board(s, 1, { scope, sort, mode });
    assert.equal(b.scope, scope); assert.equal(b.sort, sort); assert.equal(b.mode, mode); assert.equal(b.selfReported, true);
    for (const k of ["min", "from", "to", "count", "top"]) assert.ok(k in b, k);
    for (const x of [...b.top, b.me]) for (const k of KEYS) assert.ok(k in x, `${scope}/${sort}: ${k}`);
    assert.ok("ok" in b.me);
  }
  const b = await board(s, 1, { scope: "week", sort: "games" }); assert.deepEqual(b.top.map((x) => [x.nick, x.games]), [["Anna", 1], ["Bram", 1]]);
  assert.equal(b.min, 0); assert.equal((await board(s, 1, { scope: "week", sort: "win" })).min, 5);
  const me = await call(G.getMe, s, 1); for (const k of ["joined", "nick", "games", "wins", "devices", "codeTs", "backfill"]) assert.ok(k in me.body, k);
});
