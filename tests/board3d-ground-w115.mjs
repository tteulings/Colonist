// w115 the ground of the realistic world without a browser: node tests/board3d-ground-w115.mjs   (the real renderer on a WebGL that only counts; whether it looks right: board3d-ground-w115.js)
// It fails when the fine ground is never painted, when the finest one does not come once the phone has time to spare, or when a slow phone gets it too.
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./board3d-draws-w81.mjs", import.meta.url), "utf8"), head = src.slice(src.indexOf("const set ="), src.indexOf("for (const [name, full, most, change]")).replaceAll('import("../', `import("${new URL("..", import.meta.url).href}`);
const { createBoard3D, board, canvas, ok, gl, end } = await (new (Object.getPrototypeOf(async () => {}).constructor)(`${head}; return { createBoard3D, board, canvas, ok, gl, end: () => { console.log(fails ? fails + " of " + n + " FAILED" : "board3d-ground-w115 (no browser) ok (" + n + " checks)"); process.exit(fails ? 1 : 0); } };`))();
const errs = [], stop = (e) => { console.log("CRASH", e?.stack?.slice(0, 400) || e); process.exit(1); }; process.on("uncaughtException", stop); process.on("unhandledRejection", stop); globalThis.document.readyState = "complete"; globalThis.document.hidden = false; globalThis.innerWidth = 360; globalThis.innerHeight = 780;
let tick = null, ts = performance.now(); globalThis.requestAnimationFrame = (f) => { tick = f; return 1; }; const nap = (ms) => new Promise((r) => setTimeout(r, ms)), go = () => { ts += 33.4; const f = tick; f?.(ts); };
const until = async (f, ms) => { const end_ = Date.now() + ms; while (!f() && Date.now() < end_ && !errs.length) { go(); await nap(4); } return !!f(); };
for (const [name, level, cost, want] of [["fast", "full", 8, 2048], ["light, with time to spare", "light", 8, 2048], ["slow", "light", 32, 0]]) {
  const b = createBoard3D(canvas(), { style: "world", level, calm: () => false, pad: () => ({ x: 4, top: 96, bottom: 150 }) }), w = b._.world, P = board(false); b.set(P);
  // every piece that goes into a ground: how much of it has been covered
  const cover = new Map(), real = b._.renderer.setRenderTarget.bind(b._.renderer); b._.renderer.setRenderTarget = (t) => { if (t?.scissorTest && t.width >= 512) cover.set(t, (cover.get(t) || 0) + t.scissor.z * t.scissor.w); return real(t); };
  for (let i = 0; i < 2000 && !b.ready; i += 1) await nap(5); ok(b.ready, `${name}: the land is there`); b.finish(); b.start();
  ok(await until(() => w.sharp, 20000), `${name}: the fine ground is painted`, errs); const first = b.groundPx; ok(first >= 512 && w.maps.every((t) => (cover.get(t) || 0) >= t.width * t.width), `${name}: both its maps, all of them`, [first, w.maps.map((t) => cover.get(t))]);
  const s = b.speed, was = s.cost; const feed = () => { for (let i = 0; i < 6; i += 1) s.seen(1000, true); for (let i = 0; i < 90 && !s.done; i += 1) was(cost); };
  feed(); ok(s.done, `${name}: measured`, s.note);
  const bigger = await until(() => w.finely, 1500); ok((want && first === 2048) || bigger === (want > 0), `${name}: ${want ? "the finest ground starts by itself" : "it keeps the ground it has"}`, [first, bigger, s.note]);
  // the finest one also from a small one, whatever this machine chose at first
  if (want) { if (!bigger) w.finer(true); const o = w.maps, moved = P.hexes.filter((h) => h.id !== P.robber && !["sea", "desert"].includes(h.resource)).slice(0, 2); ok(w.finely, `${name}: under way`); for (const h of moved) { await until(() => false, 60); b.set({ ...P, robber: h.id }); b.finish(); } const half = w.finely; ok(await until(() => !w.finely, 40000) && w.ground === want && w.maps[0] !== o[0], `${name}: the finest ground is there`, [w.ground, errs]); const [A] = w.maps; ok((cover.get(A) || 0) >= want * want, `${name}: all of it`, cover.get(A)); if (half) ok((cover.get(A) || 0) > want * want * 1.001, `${name}: and the tiles the robber visited meanwhile once more`, cover.get(A) / want / want); }
  ok(typeof b.ground === "function", `${name}: a tap still finds its place on the ground`); b.dispose();
}
// a graphics chip that takes its time: one queue, 20 ms for a picture of the board (30 a second, the board keeps moving), so many ms for a piece of ground
const chip = { until: 0, off: true, add(ms) { this.until = Math.max(this.until, performance.now()) + ms; } }; gl.fenceSync = () => ({ at: chip.off ? 0 : chip.until }); gl.clientWaitSync = (f) => (performance.now() >= f.at ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED); gl.getExtension = ((was) => (...q) => was(...q))(gl.getExtension);
async function moving(P, change = {}) {
  chip.off = true; const b = createBoard3D(canvas(), { style: "world", level: "light", calm: () => false, pad: () => ({ x: 4, top: 96, bottom: 150 }) }), w = b._.world, m = { b, w, pieces: 0, ms: 10, freed: 0, made: 0, frames: [], here: 0 }; b.set(P); for (let i = 0; i < 2000 && !(b.ready && w.sharp); i += 1) await nap(5); b.finish(); b.start();
  const R = b._.renderer, real = R.setRenderTarget.bind(R), seen = new Set(); R.setRenderTarget = (t) => { if (t?.scissorTest && t.width === 2048) { if (!seen.has(t)) { seen.add(t); m.made += 1; t.addEventListener("dispose", () => { m.freed += 1; }); } m.pieces += 1; m.here += 1; chip.add(m.ms); } return real(t); };
  m.run = async (stop, most) => { chip.off = false; chip.until = performance.now(); const t0 = performance.now(); let next = t0; while (!stop() && performance.now() - t0 < most) { if (performance.now() >= next) { m.frames.push(m.here); m.here = 0; go(); chip.add(20); next += 33.3; } await nap(2); } return performance.now() - t0; }; return m;
}
{ // a phone that just passes the limit
  const m = await moving(board(false)); m.w.finer(); const n0 = m.pieces, took = await m.run(() => m.pieces - n0 >= 60, 12000), each = took / (m.pieces - n0), per = Math.max(...m.frames); console.log(`   just fast enough (20 ms a picture), 10 ms a piece: ${each.toFixed(0)} ms from piece to piece, at most ${per} in a frame: 288 pieces ${(each * 0.288).toFixed(0)} s, 1152 pieces ${(each * 1.152).toFixed(0)} s`);
  ok(m.w.finely && each * 0.288 < 40 && each * 1.152 < 90, "a phone that just passes: it ends well within its time, in the most pieces too", each); ok(per <= 1, "never more than one piece between two pictures", per); m.b.dispose();
}
{ // so slow that it would take minutes
  const m = await moving(board(false)); m.ms = 400; const old = m.w.maps; m.w.finer(); const took = await m.run(() => !m.w.finely, 25000); ok(!m.w.finely && took < 20000 && m.pieces < 40, "far too slow: it stops after the first pieces", [Math.round(took), m.pieces]); ok(m.w.ground === 1024 && m.w.maps.every((t, i) => t === old[i]) && m.w.sharp && m.w.laid, "the ground it had stays", m.w.ground); ok(m.made === m.freed && m.made > 0, "the memory is given back", [m.made, m.freed]); m.w.finer(); ok(!m.w.finely, "and it is not tried again this game"); m.b.dispose();
}
{ // not so slow that it takes for ever, but you would see it: 45 ms for every piece
  const m = await moving(board(false)); m.ms = 45; m.w.finer(); await m.run(() => !m.w.finely, 9000); ok(!m.w.finely && m.pieces < 60 && m.w.ground === 1024 && m.made === m.freed, "pieces that make the pictures stutter: it stops too", [m.pieces, m.w.ground]); m.b.dispose();
}
{ // the mist: every tile that is found starts it again, but not for ever
  const P0 = board(false), hide = P0.hexes.filter((h) => !["sea", "desert"].includes(h.resource)).slice(-6), Q = (k) => ({ ...P0, mist: true, hexes: P0.hexes.map((h) => (hide.slice(k).some((q) => q.id === h.id) ? { ...h, resource: "fog", number: null } : h)) }), m = await moving(Q(0)); let started = 0;
  for (let k = 1; k <= 5; k += 1) { m.w.finer(); if (m.w.finely) started += 1; await m.run(() => false, 400); chip.off = true; m.b.set(Q(k)); m.b.finish(); for (let i = 0; i < 1500 && !(m.w.laid && !m.w.finely); i += 1) await nap(5); }
  ok(started === 3 && m.w.ground === 1024 && m.w.laid, "five tiles found in the mist: started three times, then the ground it has stays", [started, m.w.ground, m.w.laid]); ok(m.made === m.freed, "nothing of the unfinished ones is left in memory", [m.made, m.freed]); m.b.dispose();
}
ok(!errs.length, "no errors", errs); end();
