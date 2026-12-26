// w115 sharp on a phone that can, light on one that cannot, and no flip-flop: src/board3d/pace.js on made-up phones. node tests/board3d-pace-w115.mjs
import { makePace, capOf, recall, keep } from "../src/board3d/pace.js";
let n = 0, fails = 0; const ok = (c, m, x = "") => { n += 1; if (!c) { fails += 1; console.log("FAIL", m, JSON.stringify(x)); } else if (process.env.VERBOSE) console.log("ok  ", m, JSON.stringify(x)); };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Plays s seconds of a board on a phone. gpu(ratio, light, t): ms for a picture; drag(t): does the camera move; laid(t). */
function phone({ gpu, s = 30, stored = "", today = 21000, laid = (t) => t > 1000, drag = () => false, w = 411, h = 833, dpr = 2.63, table = false }) {
  const past = recall(stored, today), log = { set: [], light: 0, slow: 0, save: [], drawn: 0 }; let t = 0, r, at = 0;
  const p = makePace({ cap: capOf(dpr, w, h), level: past.level, past, table, set: (x) => { r = x; log.set.push([Math.round(t), x, at]); }, lighter: () => { log.light = Math.round(t); }, slow: () => { log.slow += 1; }, save: (...a) => log.save.push(keep(...a, past, today)) }); r = p.ratio; log.first = r;
  for (; t < s * 1000;) { const on = drag(t), c = gpu(r, p.lean, t), gap = on ? Math.max(16.7, c) : Math.max(33.3, Math.ceil(c / 16.7) * 16.7); at = on; t += gap; p.camera(on, t); p.seen(gap, laid(t), on && !table /* as in scene.js: grade() and tick() */); p.gap(gap, on); if (table || p.asks) p.cost(c); log.drawn += 1; }
  return { ...log, p, r, stored: log.save.at(-1) || stored, note: p.note };
}
const make = (at2, light = 0.5, noise = 0.15) => (r, lean) => at2 * (0.25 + 0.75 * (r / 2) ** 2) * (lean ? light : 1) * (1 - noise + rnd() * noise * 2);

ok(capOf(2.63, 411, 833) === 2.5 && capOf(3, 1280, 800) === 2 && capOf(1, 411, 833) === 1 && capOf(3.5, 800, 1200) === 2, "at most 2.5, on a large screen the 2 it was", [capOf(2.63, 411, 833), capOf(3, 1280, 800), capOf(3.5, 800, 1200)]);
{ // the phone of the report: fast, but busy in the first seconds; and the level an older version stored
  const f = make(9), busy = (r, l, t) => (t < 4500 ? 60 + rnd() * 80 : f(r, l)); const a = phone({ gpu: busy });
  ok(!a.p.lean && !a.light && a.r === 2.5 && a.p.drive === 2.5, "a fast phone with a slow start: full, sharp", a.note); const ends = a.set.filter(([t]) => t > 9000); ok(ends.length <= 1, "and it gets there once", a.set);
  const b = phone({ gpu: f, stored: a.stored }); ok(b.first === 2.5 && !b.set.length, "next time it is sharp at once and nothing changes", [b.first, b.set]);
  const d = phone({ gpu: f, stored: a.stored, s: 60, drag: (t) => t % 5000 < 2000 }); ok(!d.set.length, "a fast phone never switches, not while you turn the board either", d.set);
  ok(a.p.roomy && !phone({ gpu: make(30) }).p.roomy && !phone({ gpu: f, s: 3 }).p.roomy, "time to spare (for a finer ground): only when measured and fast");
  const spikes = phone({ gpu: (r, l, t) => (Math.floor(t / 1000) % 6 === 0 ? 110 : f(r, l)), stored: "", s: 60 }); ok(!spikes.p.lean && spikes.r >= 2, "a second of trouble now and then is not a slow phone", [spikes.note, spikes.set]);
}
{ // slow: 70 ms a picture at the full level
  const s = make(70), a = phone({ gpu: s, drag: (t) => t > 15000 && t % 6000 < 1500, s: 60 }); ok(a.p.lean && a.light < 8000 && a.stored.startsWith("light:"), "a slow phone still ends up light, within seconds", [a.light, a.note]); ok(a.r <= 1.5, "with no more pixels than before", a.r);
  const b = phone({ gpu: s, stored: a.stored, today: 21001 }); ok(b.p.lean && !b.light && b.first <= 1.5, "the next day it starts light", b.note);
  const days = []; let st = "", last = 0; for (let day = 21000; day < 21060; day += 1) { const q = phone({ gpu: s, stored: st, today: day, s: 25 }); if (q.light) { days.push(day - 21000); last = day; } st = q.stored; } ok(days.length <= 7 && days[1] === 2 && last - 21000 > 20, "it tries full again after 2 days, then less and less often", days);
  const worse = phone({ gpu: make(500), s: 90 }); ok(worse.p.lean && worse.slow > 0, "far too slow even then: the plainer board is offered", worse.note);
}
{ // in between: a phone that needs fewer pixels only while the board moves
  const m = make(22), a = phone({ gpu: m, s: 90, drag: (t) => t > 20000 && t % 8000 < 2000 }), late = a.set.filter(([t]) => t > 20000);
  ok(!a.p.lean && a.p.rest >= 2 && a.p.drive < a.p.rest, "in between: all pixels at rest, fewer while the camera moves", a.note); const turns = Math.ceil(70000 / 8000); ok(late.length <= turns * 2 + 1 && late.every(([, x]) => x === a.p.rest || x === a.p.drive), "one change as a movement starts, one after it", late.length);
  const gaps = late.filter((_, i) => i).map(([t], i) => t - late[i][0]); ok(Math.min(...gaps) > 1000, "never quickly after each other", Math.min(...gaps));
  const tap = phone({ gpu: m, stored: a.stored, s: 40, drag: (t) => t > 20000 && t % 3000 < 16 }); ok(tap.set.filter(([t]) => t > 20000).length === 0, "a tap is no movement", tap.set);
}
{ // borderline: round the limit of the full level, noisy
  for (const at2 of [36, 39, 41, 44]) { let st = "", runs = [], flips = 0; for (let day = 0; day < 30; day += 1) { const q = phone({ gpu: make(at2, 0.5, 0.3), stored: st, today: 21000 + day, s: 40 }); runs.push(q.p.lean ? "l" : "f"); st = q.stored; if (q.light && q.set.some(([t, x]) => t > q.light + 100 && x < 1.5)) flips += 1; ok(q.set.length <= 5 && !q.set.some(([t]) => t > 14000), `borderline ${at2} ms, day ${day}: at most a few steps in a game`, q.set); } const turns = runs.filter((x, i) => i && x !== runs[i - 1]).length; ok(turns <= 10 && !flips, `borderline ${at2} ms: the level does not go back and forth`, runs.join("")); }
}
{ // memory
  ok(recall("20900", 21000).level === "full" && recall("20999", 21000).level === "light" && recall(null).level === "full" && recall("light:20999:1:1.5", 21000).level === "light" && recall("light:20998:1:1.5", 21000).level === "full" && recall("light:20998:2:1.5", 21000).level === "light" && recall("light:20980:9:1.5", 21000).level === "full", "remembering: 2 days, then longer, never more than 14"); ok(recall("rubbish:x").level === "full" && !recall("full:1:0:99").ratio.toString().includes("99"), "nonsense is not believed");
}
{ // the table draws only when something changes, so it may take more for a picture at rest
  const a = phone({ gpu: make(16), table: true }), b = phone({ gpu: make(90), table: true, s: 60 }); ok(a.r === 2.5 && !a.p.lean, "the table on a fast phone: sharp", a.note); ok(b.p.lean, "the table on a slow phone: light", b.note);
}
{ const a = phone({ gpu: make(90), table: true, s: 30, drag: () => true }); ok(a.p.lean, "the table draws mostly while the camera moves: a slow phone is found out then too", a.note); }
{ const a = phone({ gpu: make(400), table: true, s: 60, drag: () => true }), b = phone({ gpu: make(9), s: 30, laid: () => true }); ok(a.p.lean && a.light < 14000, "far too slow: found out after fewer pictures", [a.light, a.note]); ok(!b.p.lean, "a fast one stays full", b.note); }
{ const a = phone({ gpu: make(9), laid: (t) => t > 20000, s: 23 }); ok(!a.p.done && !a.set.length, "nothing is measured before the board has been there for some seconds", a.note); ok(/^full px [\d.]+\/[\d.]+\/[\d.]+ max 2\.5 gpu \?ms measuring$/.test(a.note) && a.note.length < 80, "the note for a report", a.note); }
console.log(fails ? `${fails} of ${n} FAILED` : `board3d-pace-w115 ok (${n} checks)`); process.exit(fails ? 1 : 0);
