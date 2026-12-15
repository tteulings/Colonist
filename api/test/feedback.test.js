// w70 feedback (reports from the app): cd api && node --test test/*.test.js   (no Azure: the in-memory table fake)
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const path = require("node:path"), fs = require("node:fs"), os = require("node:os");
const core = require("../src/lib/core.js"), FB = require("../src/lib/feedback.js"), { handle, maxBody, ROUTES } = require("../src/lib/http.js"), { memStore } = require("../src/lib/memstore.js");

const NOW = Date.parse("2026-12-15T10:00:00+01:00");
const env = (o = {}) => ({ PEPPER: "test-pepper", ALLOWED_ORIGIN: "https://tteulings.github.io,http://localhost:*", now: NOW, ...o });
const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, "0")}`;
const H = (k) => core.hashOf("test-pepper", uuid(k));
const post = (s, k, body, o = {}) => FB.postFeedback(s, o.env || env(), { deviceId: k == null ? undefined : uuid(k), body, ip: "9.9.9.9" });
const mine = (s, k, o = {}) => FB.getMine(s, o.env || env(), { deviceId: uuid(k), ip: "9.9.9.9" });
const jpeg = (bytes) => "data:image/jpeg;base64," + Buffer.alloc(bytes, 7).toString("base64");
const dump = (s) => JSON.stringify([...s.tables.entries()].map(([t, m]) => [t, [...m.entries()]]));
test.beforeEach(() => core._hits.clear());

test("a report: text, category, context, screenshot, game state and history are stored; the device id and the IP are not", async () => {
  const s = memStore(), state = JSON.stringify({ turn: 12, players: [{ name: "Anna" }] }), hist = JSON.stringify([{ at: NOW - 6e4, turn: 11, label: "-1", state }]);
  const r = await post(s, 1, { text: "  The robber did not move\r\nafter a 7  ", cat: "bug", ctx: { v: "2.0.74", route: "game", board: "island" }, shot: jpeg(1000), state, hist });
  assert.equal(r.status, 200); assert.match(r.body.id, /^[0-9a-z]{9}[0-9a-f]{6}$/);
  const e = await s.get("Feedback", H(1), r.body.id);
  assert.equal(e.text, "The robber did not move\nafter a 7"); assert.equal(e.cat, "bug"); assert.equal(e.st, "new"); assert.equal(e.shot, 1000); assert.equal(e.shotT, "image/jpeg");
  assert.equal(e.state, state.length); assert.equal(e.hist, hist.length); assert.deepEqual(JSON.parse(e.ctx), { v: "2.0.74", route: "game", board: "island" });
  const d = dump(s); assert.ok(!d.includes(uuid(1)), "no raw device id"); assert.ok(!d.includes("9.9.9.9"), "no IP");
  const g = await FB.adminGet(s, r.body.id);
  assert.equal(g.shot.buf.length, 1000); assert.equal(g.state, state); assert.equal(g.hist, hist); assert.equal(g.report.text, e.text);
});

test("checks: text 2-2000, the four categories, screenshot type and 300 KB, game state JSON", async () => {
  const s = memStore();
  for (const [body, why] of [[{ text: "x" }, "no_text"], [{ text: "x".repeat(2001) }, "too_long"], [{ text: "ok ok", cat: "rant" }, "bad_cat"], [{ text: "ok ok", ctx: [1] }, "bad_ctx"],
    [{ text: "ok ok", shot: "data:image/gif;base64,AAAA" }, "bad_shot"], [{ text: "ok ok", shot: "https://x/y.jpg" }, "bad_shot"], [{ text: "ok ok", shot: jpeg(FB.SHOT_MAX + 3) }, "shot_too_big"],
    [{ text: "ok ok", state: "{nope" }, "bad_state"], [{ text: "ok ok", state: "x".repeat(FB.STATE_MAX + 1) }, "state_too_big"], [{ text: "ok ok", hist: "{}" }, "bad_hist"], [{ text: "ok ok", ctx: { a: "x".repeat(7000) } }, "ctx_too_long"]]) {
    const r = await post(s, 2, body); assert.equal(r.status, 400, why); assert.equal(r.body.error, why);
  }
  assert.equal((await post(s, 2, { text: "x".repeat(2000) })).status, 200, "2000 characters is fine");
  assert.equal((await post(s, 2, { text: "a picture at the cap", shot: jpeg(FB.SHOT_MAX) })).status, 200);
  assert.equal((await post(s, 2, { text: "no category" })).status, 200);
  assert.equal((await post(s, null, { text: "no device" })).body.error, "bad_device");
  assert.equal((await post(s, 2, { text: "no pepper" }, { env: env({ PEPPER: "" }) })).status, 503);
});

test("a big screenshot and a long game state are split over several rows and come back whole", async () => {
  const s = memStore(), state = JSON.stringify({ log: "y".repeat(FB.STATE_MAX - 100) });
  const shot = Buffer.from(Array.from({ length: FB.SHOT_MAX }, (_, i) => (i * 31) & 255));
  const r = await post(s, 3, { text: "long one", shot: "data:image/webp;base64," + shot.toString("base64"), state });
  assert.equal(r.status, 200);
  const rows = [...s.tables.get("FeedbackFiles").values()];
  assert.ok(rows.length >= 4, "several rows"); for (const e of rows) for (const [k, v] of Object.entries(e)) if (/^c\d+$/.test(k)) assert.ok(v.length <= FB.PROP_CHARS && +k.slice(1) < FB.PART_PROPS, "a property under 64 KiB");
  const g = await FB.adminGet(s, r.body.id); assert.ok(g.shot.buf.equals(shot)); assert.equal(g.shot.t, "image/webp"); assert.equal(g.state, state);
});

test("rate limit: 10 per device per 24 hours (kept in the table), a resend of the same text is one report", async () => {
  const s = memStore();
  for (let i = 0; i < 10; i++) assert.equal((await post(s, 4, { text: "report number " + i })).status, 200);
  core._hits.clear(); // another instance: the table still knows
  const r = await post(s, 4, { text: "the eleventh" }); assert.equal(r.status, 429); assert.equal(r.body.error, "day_cap");
  assert.equal((await post(s, 5, { text: "another phone" })).status, 200, "per device");
  core._hits.clear();
  assert.equal((await post(s, 4, { text: "a day later" }, { env: env({ now: NOW + 864e5 + 1 }) })).status, 200);
  const a = await post(s, 6, { text: "same twice" }), b = await post(s, 6, { text: "same twice" });
  assert.equal(b.body.id, a.body.id); assert.equal(b.body.dup, true); assert.equal((await mine(s, 6)).body.items.length, 1);
});

test("mine: only this device's reports, newest first, with status, our answer and the AI suggestion apart", async () => {
  const s = memStore();
  const a = (await post(s, 7, { text: "first", cat: "idea" }, { env: env({ now: NOW - 1000 }) })).body.id;
  const b = (await post(s, 7, { text: "second", cat: "bots", shot: jpeg(10) })).body.id;
  await post(s, 8, { text: "someone else's" });
  let m = (await mine(s, 7)).body.items;
  assert.deepEqual(m.map((x) => x.id), [b, a]); assert.equal(m[0].shot, true); assert.equal(m[0].st, "new"); assert.equal(m[0].ans, ""); assert.equal(m[0].aiSug, "");
  assert.ok(!JSON.stringify(m).includes("someone else"));
  assert.equal((await FB.adminSet(s, a, { st: "fixed", ans: "Fixed in 2.0.75: the robber moves now." }, NOW + 5000)).ok, true);
  assert.equal((await FB.adminSet(s, b, { sug: "Maybe the Hard bots trade too often (AI)." }, NOW + 6000)).ok, true);
  m = (await mine(s, 7)).body.items;
  const A = m.find((x) => x.id === a), B = m.find((x) => x.id === b);
  assert.equal(A.st, "fixed"); assert.equal(A.ans, "Fixed in 2.0.75: the robber moves now."); assert.equal(A.ansAt, NOW + 5000); assert.equal(A.text, "first");
  assert.equal(B.aiSug, "Maybe the Hard bots trade too often (AI)."); assert.equal(B.aiAt, NOW + 6000); assert.equal(B.ans, "", "a suggestion never becomes our answer"); assert.equal(B.text, "second", "nor the player's text"); assert.equal(B.st, "new");
  // the same answer again does not move ansAt (no new badge); removing the suggestion clears aiAt
  await FB.adminSet(s, a, { ans: "Fixed in 2.0.75: the robber moves now." }, NOW + 9000); assert.equal((await mine(s, 7)).body.items.find((x) => x.id === a).ansAt, NOW + 5000);
  await FB.adminSet(s, b, { sug: "" }, NOW + 9000); const B2 = (await mine(s, 7)).body.items.find((x) => x.id === b); assert.equal(B2.aiSug, ""); assert.equal(B2.aiAt, 0);
  assert.equal((await FB.adminSet(s, a, { st: "done" })).why, "bad_status");
  assert.equal((await FB.adminSet(s, "zzzzzzzzz000000", { st: "seen" })).why, "not_found");
  assert.equal((await mine(s, 9)).body.items.length, 0);
});

test("routes: POST feedback and GET feedback/mine through the HTTP plumbing (CORS, X-Device-Id); no admin route; body limits", async () => {
  const s = memStore(), e = env();
  assert.ok(!ROUTES.some(([, p]) => /admin/.test(p)), "no admin route");
  assert.ok(maxBody("feedback") >= FB.BODY_MAX && maxBody("answer") === 4000 && maxBody("games/backfill") === 40000, "the other routes keep their limits");
  const p = await handle(s, e, { method: "POST", route: "feedback", origin: "http://localhost:8900", body: { text: "from the app" }, deviceId: uuid(10) });
  assert.equal(p.status, 200); assert.equal(p.headers["Access-Control-Allow-Origin"], "http://localhost:8900");
  const g = await handle(s, e, { method: "GET", route: "feedback/mine", origin: "https://tteulings.github.io", query: {}, body: null, deviceId: uuid(10) });
  assert.equal(g.status, 200); assert.equal(g.body.items[0].text, "from the app");
  assert.equal((await handle(s, e, { method: "GET", route: "feedback/mine", origin: "https://evil.example", body: null, deviceId: uuid(10) })).status, 403);
  assert.equal((await handle(s, e, { method: "OPTIONS", route: "feedback", origin: "http://localhost:8900", body: null })).status, 204);
});

test("admin script: list, get (files to a folder, new becomes seen), answer with status, text and --suggest", async () => {
  const { main } = await import("../scripts/feedback-admin.mjs");
  const s = memStore(), state = JSON.stringify({ turn: 3 }), hist = JSON.stringify([{ turn: 2, state }]);
  const id = (await post(s, 11, { text: "Board froze\nafter trading", cat: "bug", ctx: { v: "2.0.74", route: "game" }, shot: jpeg(50), state, hist })).body.id;
  await post(s, 12, { text: "An idea" });
  let lines = []; const log = (x) => lines.push(String(x));
  assert.equal(await main(["list"], { store: s, log }), 0);
  assert.ok(lines.some((l) => l.startsWith(id) && l.includes("[shot]") && l.includes("[state]") && l.includes("[history]"))); assert.ok(lines.at(-1).startsWith("2 report"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fb-"));
  lines = []; assert.equal(await main(["get", id, "--out", dir], { store: s, log }), 0);
  assert.equal(fs.readFileSync(path.join(dir, id, "screenshot.jpg")).length, 50);
  assert.equal(fs.readFileSync(path.join(dir, id, "state.json"), "utf8"), state);
  assert.equal(fs.readFileSync(path.join(dir, id, "history.json"), "utf8"), hist);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, id, "report.json"), "utf8")).text, "Board froze\nafter trading");
  assert.equal((await FB.adminGet(s, id)).report.st, "seen", "opened: seen");
  lines = []; await main(["list"], { store: s, log }); assert.ok(!lines.some((l) => l.startsWith(id)), "no longer new");
  assert.equal(await main(["answer", id, "--status", "fixed", "--text", "Fixed in 2.0.75.", "--suggest", "Check the trade lock (AI)."], { store: s, log }), 0);
  const r = (await FB.adminGet(s, id)).report; assert.equal(r.st, "fixed"); assert.equal(r.ans, "Fixed in 2.0.75."); assert.equal(r.aiSug, "Check the trade lock (AI).");
  assert.equal(await main(["answer", id, "--status", "nope"], { store: s, log }), 1);
  assert.equal(await main(["answer", id], { store: s, log }), 2);
  assert.equal(await main(["get", "zzzzzzzzz000000", "--out", dir], { store: s, log }), 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
