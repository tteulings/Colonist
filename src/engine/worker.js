// The new engine's Web Worker (src/engine-seat.js starts it, only when a seat at the table plays with it).
//   → { type: "choose", id, ...m }    ← { type: "choice", id, acts, fallback, per, futures, ms } | { type: "error", id, message }      (m: see core.js)
//   ← { type: "ready", ms } once loaded
const t0 = performance.now();
const { bootCore } = await import("../sim/node.js");
const { makeSeatEngine } = await import("./core.js");
const choose = makeSeatEngine(bootCore());
self.onmessage = (e) => {
  const m = e.data;
  try { self.postMessage({ type: "choice", id: m.id, ...choose(m) }); } catch (err) { self.postMessage({ type: "error", id: m.id, message: String((err && err.stack) || err) }); }
};
self.postMessage({ type: "ready", ms: Math.round(performance.now() - t0) });
