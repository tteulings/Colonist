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
ok(!errs.length, "no errors", errs); end();
