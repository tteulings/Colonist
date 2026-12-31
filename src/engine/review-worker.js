// The Web Worker of the review by the new engine (src/review-engine.js starts it when the person asks for it, and ends it to stop).
//   → { type: "review", id, pid, base, recs }    ← { type: "plan", todo: [i], none: { reason: count } }, then { type: "row", i, ...makeReviewer's answer } each, then { type: "done" }
//   → { type: "pause" } / { type: "resume" }: it waits after the choice it is on (the app is hidden)
// The records hold every hand; the engine gets a position only through redact(): what the seat saw (review.js messageOf).
const { bootCore } = await import("../sim/node.js");
const { makeSeatEngine } = await import("./core.js");
const { makeReviewer, asks } = await import("./review.js");
const one = makeReviewer(bootCore(), makeSeatEngine(bootCore({ fresh: true })));
let held = false;
self.onmessage = async ({ data: m }) => {
  if (m.type !== "review") { held = m.type === "pause"; return; }
  const none = {}, todo = [], mine = m.recs.map((r, i) => [r, i]).filter(([r]) => r.pid === m.pid);
  for (const [r, i] of mine) { let w; try { w = asks(r); } catch (_) { w = "error"; } if (w) none[w] = (none[w] || 0) + 1; else todo.push(i); }
  self.postMessage({ type: "plan", todo, none });
  for (const i of todo) {
    if (m.have?.includes(i)) continue;
    while (held) await new Promise((f) => setTimeout(f, 250));
    try { self.postMessage({ type: "row", i, t: m.recs[i].t, k: m.recs[i].k, ...one(m.base, m.recs[i], `${m.id}-${i}`) }); } catch (e) { console.warn("review engine", i, e); self.postMessage({ type: "row", i, t: m.recs[i].t, k: m.recs[i].k, failed: true }); }
    await new Promise((f) => setTimeout(f, 40)); // a short rest: the phone stays calm
  }
  self.postMessage({ type: "done" });
};
self.postMessage({ type: "ready" });
