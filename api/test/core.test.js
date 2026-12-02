// cd api && node --test test/*.test.js   (no Azure: an in-memory table fake)
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process"), path = require("node:path");
const core = require("../src/lib/core.js"), { handle } = require("../src/lib/http.js"), { memStore } = require("../src/lib/memstore.js");

const NOW = Date.parse("2026-12-02T10:00:00+01:00"); // Wednesday 2 Dec 2026, Amsterdam
const TODAY = core.dayIdOf(NOW), N = core.GRADES.n, IDX = core.indexOf(TODAY, N), G = core.GRADES.list[IDX].g;
const env = (o = {}) => ({ PEPPER: "test-pepper", ALLOWED_ORIGIN: "https://tteulings.github.io,http://localhost:*", now: NOW, ...o });
const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
const ans = (s, k, o = {}, e = env()) => core.postAnswer(s, e, { body: { deviceId: uuid(k), day: TODAY, puzzleIndex: IDX, choice: 0, ...o } });
test.beforeEach(() => core._hits.clear());

test("grades.json matches the bank", () => {
  execFileSync(process.execPath, [path.join(__dirname, "../scripts/build-grades.mjs"), "--check"], { stdio: "pipe" });
  assert.ok(N >= 100 && core.GRADES.list.every((p) => p.g[0] === "b"));
});

test("the server grades the choice itself (Best 3, Good 2, Could 1, Mistake/Blunder 0)", async () => {
  const s = memStore();
  for (let ci = 0; ci < G.length; ci++) {
    const r = await ans(s, 10 + ci, { choice: ci });
    assert.equal(r.status, 200); assert.equal(r.body.points, core.POINTS[G[ci]]);
    assert.equal(r.body.grade, { b: "best", g: "good", c: "could", m: "mistake", x: "blunder" }[G[ci]]);
  }
  const r = await ans(s, 99, { choice: G.length }); assert.equal(r.body.error, "bad_choice");
});

test("the first answer of a day counts; a second one is idempotent", async () => {
  const s = memStore();
  const a = await ans(s, 1, { choice: 0, nick: "Anna" }); assert.equal(a.body.points, 3); assert.equal(a.body.dup, false); assert.equal(a.body.rank, 1);
  const b = await ans(s, 1, { choice: G.length - 1 }); assert.equal(b.status, 200); assert.equal(b.body.dup, true); assert.equal(b.body.points, 3); assert.equal(b.body.grade, "best");
  assert.equal((await s.list("Answers", { rk: a && core.hashOf("test-pepper", uuid(1)) })).length, 1);
});

test("only today or yesterday (Amsterdam), and only that day's puzzle", async () => {
  const s = memStore();
  assert.equal((await ans(s, 1, { day: TODAY + 1 })).body.error, "bad_day");
  assert.equal((await ans(s, 1, { day: TODAY - 2, puzzleIndex: core.indexOf(TODAY - 2, N) })).body.error, "bad_day");
  assert.equal((await ans(s, 1, { puzzleIndex: (IDX + 1) % N })).body.error, "bad_puzzle");
  const y = await ans(s, 1, { day: TODAY - 1, puzzleIndex: core.indexOf(TODAY - 1, N) }); assert.equal(y.status, 200);
  // 23:30 in Amsterdam is still the same day, though UTC is already past 22:00
  assert.equal(core.dayIdOf(Date.parse("2026-12-02T23:30:00+01:00")), TODAY);
  assert.equal(core.dayIdOf(Date.parse("2026-12-03T00:10:00+01:00")), TODAY + 1);
});

test("the raw device id is never stored, only its peppered hash", async () => {
  const s = memStore(); await ans(s, 7, { nick: "Bob" });
  const dump = JSON.stringify([...s.tables.values()].map((m) => [...m.entries()]));
  assert.ok(!dump.includes(uuid(7))); assert.ok(dump.includes(core.hashOf("test-pepper", uuid(7))));
  assert.equal((await core.postAnswer(s, env({ PEPPER: "" }), { body: { deviceId: uuid(7) } })).status, 503);
  assert.equal((await ans(s, "x", { deviceId: "not-a-uuid" })).body.error, "bad_device");
});

test("nickname rules: length, characters, swear words, unique case-insensitively with a suggestion", async () => {
  for (const ok of ["Anna", "  Jan  de Boer ", "Kees_99", "Zoë", "ab", "x-y"]) assert.ok(core.cleanNick(ok), ok);
  for (const no of ["a", "abcdefghijklmnopq", "<b>", "a@b", "fuck", "Kanker123", "kut", "Sh1t head", "   ", "__", null, 5]) assert.equal(core.cleanNick(no), null, String(no));
  assert.equal(core.cleanNick("  Jan  de Boer "), "Jan de Boer");
  const s = memStore();
  assert.equal((await core.postNick(s, env(), { body: { deviceId: uuid(1), nick: "Anna" } })).status, 200);
  const c = await core.postNick(s, env(), { body: { deviceId: uuid(2), nick: "ANNA" } });
  assert.equal(c.status, 409); assert.equal(c.body.suggest, "ANNA2");
  assert.equal((await core.postNick(s, env(), { body: { deviceId: uuid(2), nick: "kut" } })).body.error, "bad_nick");
  // a rename frees the old name; the owner may change the case of its own name
  assert.equal((await core.postNick(s, env(), { body: { deviceId: uuid(1), nick: "anna" } })).status, 200);
  assert.equal((await core.postNick(s, env(), { body: { deviceId: uuid(1), nick: "Annabel" } })).status, 200);
  assert.equal((await core.postNick(s, env(), { body: { deviceId: uuid(2), nick: "Anna" } })).status, 200);
  assert.equal((await ans(s, 3, { nick: "f u c k" })).body.error, "bad_nick");
  const t = await ans(s, 3, { nick: "anna" }); assert.equal(t.status, 200); assert.equal(t.body.nickTaken, true); assert.equal(t.body.nick, null);
});

test("boards: today, this week (from Monday), this month; ties share a rank; only named players; own row", async () => {
  const s = memStore(), e = (now) => env({ now });
  const day = (d) => Date.parse(`2026-12-0${d}T12:00:00+01:00`);
  const play = async (k, d, ci, nick) => { core._hits.clear(); const t = core.dayIdOf(day(d)); return core.postAnswer(s, e(day(d)), { body: { deviceId: uuid(k), day: t, puzzleIndex: core.indexOf(t, N), choice: ci, nick } }); };
  const best = 0, worst = (d) => core.GRADES.list[core.indexOf(core.dayIdOf(day(d)), N)].g.length - 1;
  await play(1, 1, best, "Anna"); await play(2, 1, best, "Bram"); // Tue 1 Dec
  await play(1, 2, best); await play(2, 2, worst(2)); await play(3, 2, best, "Cor"); await play(4, 2, best); // Wed 2 Dec; device 4 has no nickname
  const today = await core.getBoard(s, e(day(2)), { query: { scope: "today" }, deviceId: uuid(4) });
  assert.deepEqual(today.body.top.map((r) => [r.rank, r.nick, r.points]), [[1, "Anna", 3], [1, "Cor", 3], [3, "Bram", 0]]);
  assert.equal(today.body.count, 3); assert.equal(today.body.me.nick, null); assert.equal(today.body.me.points, 3);
  const week = await core.getBoard(s, e(day(2)), { query: { scope: "week" }, deviceId: uuid(2) });
  assert.deepEqual(week.body.top.map((r) => [r.nick, r.points, r.days]), [["Anna", 6, 2], ["Bram", 3, 2], ["Cor", 3, 1]]);
  assert.equal(week.body.top[1].rank, 2); assert.equal(week.body.top[2].rank, 2); assert.ok(week.body.top[1].me); assert.equal(week.body.me.rank, 2);
  const [a, b] = core.range("week", core.dayIdOf(day(2))); assert.equal(b - a, 2); // Monday 30 Nov .. Wednesday
  const [m] = core.range("month", core.dayIdOf(day(2))); assert.equal(m, core.dayIdOf(day(1)));
  const month = await core.getBoard(s, e(Date.parse("2026-12-31T12:00:00+01:00")), { query: { scope: "month" } });
  assert.equal(month.body.top[0].nick, "Anna"); assert.equal(month.body.me, undefined);
});

test("DELETE /api/me removes the player, the nickname and every answer", async () => {
  const s = memStore();
  await ans(s, 1, { nick: "Anna" }); await ans(s, 2, { nick: "Bram" });
  const r = await core.deleteMe(s, env(), { deviceId: uuid(1) }); assert.equal(r.status, 200); assert.equal(r.body.removed, 1);
  const b = await core.getBoard(s, env(), { query: { scope: "today" } });
  assert.deepEqual(b.body.top.map((x) => x.nick), ["Bram"]);
  assert.equal((await core.postNick(s, env(), { body: { deviceId: uuid(3), nick: "anna" } })).status, 200); // the name is free again
});

test("rate limit per device", async () => {
  const s = memStore(); let last;
  for (let k = 0; k < 32; k++) last = await core.postNick(s, env(), { body: { deviceId: uuid(1), nick: "Name" + k } });
  assert.equal(last.status, 429);
});

test("http: CORS only for the app's origin and localhost; JSON errors", async () => {
  const s = memStore(), e = env();
  const pre = await handle(s, e, { method: "OPTIONS", route: "answer", origin: "https://tteulings.github.io" });
  assert.equal(pre.status, 204); assert.equal(pre.headers["Access-Control-Allow-Origin"], "https://tteulings.github.io");
  assert.equal((await handle(s, e, { method: "OPTIONS", route: "board", origin: "http://localhost:8931" })).headers["Access-Control-Allow-Origin"], "http://localhost:8931");
  assert.equal((await handle(s, e, { method: "GET", route: "board", origin: "https://evil.example", query: {} })).status, 403);
  assert.equal((await handle(s, e, { method: "GET", route: "board", origin: "http://localhost.evil.example:80", query: {} })).status, 403);
  assert.equal((await handle(s, e, { method: "POST", route: "answer", body: undefined })).status, 400);
  assert.equal((await handle(s, e, { method: "GET", route: "nope", query: {} })).status, 404);
  const ok = await handle(s, e, { method: "GET", route: "board", query: { scope: "week" }, body: null });
  assert.equal(ok.status, 200); assert.equal(ok.headers["Cache-Control"], "no-store");
});
