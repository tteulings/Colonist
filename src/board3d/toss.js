// w90 3D board, the TABLE look: when and where the two dice are thrown. A throw does not depend on the numbers (./dice.js), so it is worked out before the roll, in
// slices of a few ms while the phone has nothing else to do, one for each side of the table. Is none ready when the game rolls, then the dice are simply laid
// down: nobody ever waits for them. Nothing here touches the game or its chance.
import { apart, seenDie, findThrow } from "./dice.js";
import { TOP } from "./terrain.js";

const SLICE = 3 /* ms of work at a time */, PAUSE = 30 /* ms between two slices */, SIZES = [[2.6, 1.7], [2.4, 1.4], [2.1, 1.15], [1.7, 0.9]];
/** table: ./table.js. view(): the starting view, { key, W, H, edge (half the screen in board units), project([x, y, z]) -> px }. avoid(): boxes of the page [x0, y0, x1, y1] in px where
 *  no die may lie. idle(): the phone has time now. changed(): something else lies on the table, draw it. */
export function makeToss({ table, view, avoid = () => [], idle = () => true, changed = () => {} }) {
  let key = null, room = null /* undefined: being looked for, null: no room beside the board */, job = null, timer = 0, serial = Math.floor(performance.now() * 16) % 1e6 /* a chance of its own */, two = null, next = [0, 1, 2, 3], dead = false; const ready = [null, null, null, null], given = [0, 0, 0, 0];
  /** Where the dice may come to lie: on the table beside the board, in sight in the starting view, clear of everything of the page. */
  function* find(V, no) {
    for (const [w, d] of SIZES) {
      let best = null, low = 1e9;
      for (let z = -10; z <= 10; z += 0.2) { yield; for (let x = -10; x <= 10; x += 0.2) {
        const c = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([a, b]) => [x + a * w / 2, z + b * d / 2]), gap = Math.min(...c.map(([a, b]) => Math.hypot(a, b) - table.reach(a, b))), s = gap + Math.abs(x - 1) * 0.15 + (z > 0 ? 0.6 : 0); if (gap < 0.06 || s >= low) continue;
        const p = c.map(([a, b]) => V.project([a, TOP, b])), xs = p.map((k) => k[0]), ys = p.map((k) => k[1]), box = [Math.min(...xs), Math.min(...ys) - 8, Math.max(...xs), Math.max(...ys)];
        if (box[0] < 8 || box[2] > V.W - 8 || box[1] < 8 || box[3] > V.H - 8 || hits(box, no)) continue; low = s; best = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, box };
      } }
      if (best) return best;
    }
    return null;
  }
  const hits = (b, no) => no.some((k) => b[2] > k[0] - 6 && b[0] < k[2] + 6 && b[3] > k[1] - 6 && b[1] < k[3] + 6), corners = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]];
  function* work() {
    for (;;) {
      const V = view(), no = avoid(); if (!V) return;
      if (key !== V.key || (room && hits(room.box, no))) { // another screen or another board: a new place, and what lies there moves along. Something of the page came over the place: only the next throw goes elsewhere
        const moved = key !== V.key; key = V.key; room = undefined; ready.fill(null); given.fill(0); room = yield* find(V, [...(moved || !table.keep ? no : [...no, ...table.keep(V)]), ...(table.fixed?.(V) || [])]); /* w112 fixed: what the raft of the island may never cover (harbour signs, boats) */ if (moved && table.adorn && view()?.key === key) { yield* table.adorn(V, room ? [...no, room.box] : no); changed(); } /* w107 the season lies where the dice do not */ if (room && table.photo) table.photo.grow(Math.max(table.photo.R, Math.hypot(Math.max(-room.x0, room.x1), Math.max(-room.z0, room.z1)) + 0.5)); if (moved && two) { if (room) lay(two); else clear(false); } if (view()?.key !== key) continue;
      }
      if (!room) return; const side = next.find((s) => !ready[s] && given[s] < 3); if (side == null) return;
      const r = room, k0 = key, seed = (serial += 7919), e = V.edge + 0.7, from = table.from?.(r, side, V) || [[e, r.z1 + 2.2, 1.9], [-e, (r.z0 + r.z1) / 2 + 0.6, 1.1], [r.x0 + 0.6, r.z0 - 3.4, 1.1], [e, (r.z0 + r.z1) / 2 - 0.4, 1.1]][side], cards = [...table.signs.map((s) => s.map(V.project)), ...no.map(corners)];
      // at rest both dice are seen whole: room between them, and between them and the harbour cards, buttons and bars
      const seen = (ends) => { const [A, C] = ends.map((d) => seenDie(d, V.project)); return Math.max(0, 3 - apart(A, C)) * 4 + cards.reduce((s, n) => s + Math.max(0, 2 - apart(A, n)) + Math.max(0, 2 - apart(C, n)), 0) + [...A, ...C].reduce((s, p) => s + Math.max(0, 6 - p[0], p[0] - V.W + 6), 0); };
      const t = yield* findThrow({ seed, from, fly: table.fly ?? 1, sight: table.inSight ? (p) => { const q = V.project(p); return q[0] > 10 && q[0] < V.W - 10 && q[1] > 10 && q[1] < V.H - 10; } : null, room: r, floor: table.floor, tries: 60, hits: table.inWay, view: seen }); if (key !== k0 || room !== r) continue; if (t) ready[side] = t; else given[side] += 1;
    }
  }
  function step() { timer = 0; if (dead || !job) return; if (idle() && !table.busy) { const t0 = performance.now(); do { if (job.next().done) { job = null; return; } } while (performance.now() - t0 < SLICE); } timer = setTimeout(step, PAUSE); }
  /** Works on what is missing, the throw of side `first` before the others. Cheap to call often. */
  function prepare(first = 0) { next = [first, ...[0, 1, 2, 3].filter((s) => s !== first)]; if (dead || job) return; const V = view(); if (!V || (key === V.key && (!room || (next.every((s) => ready[s] || given[s] > 2) && !hits(room.box, avoid()))))) return; job = work(); timer ||= setTimeout(step, PAUSE); }
  const sound = () => room && key === view()?.key;
  function lay(n) { if (!sound()) return false; two = [...n]; table.roll(table.rest((serial += 7919), room), two, 0, { still: true }); changed(); return true; }
  function clear(all = true) { if (all) two = null; table.clearDice(); changed(); }
  return {
    prepare, lay, clear, get two() { return two; }, get room() { return room; }, get ready() { return ready.map(Boolean); }, get given() { return [...given]; }, get working() { return !!job; }, get busy() { return table.busy; },
    /** The game rolled n = [d1, d2]. side: whose throw (null: any that is ready), ms: when the game goes on. { land } ms until the first die lands, 0 when they lie there at once; null: no room for them here. */
    roll(n, side, ms, still = false) {
      if (!sound()) return null; let s = side ?? ready.findIndex(Boolean); if (!ready[s] && table.fixed) s = ready.findIndex(Boolean); /* w112 the raft at sea: any throw that is ready, rather than none */ const t = still || s < 0 ? null : ready[s]; if (!t) return lay(n) ? { land: 0 } : null; ready[s] = null; two = [...n]; const k = Math.max(1, t.end * 1000 / (ms * 0.96)); table.roll(t, two, ms * 0.96); changed(); return { land: t.first * 1000 / k };
    },
    /** All the work at once (tests, pictures). */
    finish(first = 0) { prepare(first); while (job && !job.next().done); job = null; return ready.map(Boolean); }, free() { dead = true; job = null; clearTimeout(timer); },
  };
}
