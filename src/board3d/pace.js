// w115 How many pixels the 3D board gets on this phone, and whether it needs the lighter level. No drawing here: only numbers in, a decision out (tests/board3d-pace-w115.mjs).
// One steady sharpness while the board lies still (the sea and the animals keep moving on it), fewer pixels only while the camera moves, and only on a phone that needs that. On a fast phone both are the same: nothing ever switches.
const STEP = 0.25, WARM = 4000 /* ms in sight, all laid, before anything counts */, BATCH = 11, HEAVY = 40 /* ms a picture: too much for the full level */, SLOW_GAP = 75;
const world = { rest: 20, fail: 25, drive: 14 } /* ms: the sea goes on all the time, so there has to be room left */, still = { rest: 40, fail: 55, drive: 22 } /* the table stops drawing once it lies still */;

/** The most pixels per CSS pixel: up to 2.5, less on a large screen for the memory it takes; never less than the 2 it always was. */
export const capOf = (device, w, h) => Math.max(1, Math.min(device || 1, Math.max(2, Math.min(2.5, Math.sqrt(2.2e6 / Math.max(1, w * h))))));

/** What a phone remembers: "light:day:n:ratio", n = how often in a row the full level was too much. Tried again after 2 days, then 4, 8 and 14; nothing of before w115 is read. */
export function recall(text, today = Date.now() / 864e5) {
  const q = String(text || "").split(":"), old = /^\d+$/.test(q[0]) ? ["light", q[0], 1] : q, day = +old[1] || 0, n = Math.max(0, Math.min(9, +old[2] || 0)), ratio = Math.min(2.5, +old[3] || 0);
  const level = old[0] === "light" && today - day < Math.min(14, 2 ** Math.max(1, n)) ? "light" : "full"; return { level, n, ratio: old[0] === level ? ratio : 0, day };
}
/** What to remember; the wait of a light phone goes on from the day it was measured, not from the last game. */
export const keep = (level, n, ratio, past, today = Date.now() / 864e5) => `${level}:${level === "light" && past?.level === "light" ? past.day : Math.floor(today)}:${n}:${ratio}`;

/** set(ratio): use so many pixels. lighter(): the lighter level. slow(): even that is too much. save(level, n, ratio): remember it. */
export function makePace({ cap, level = "full", past = {}, table = false, set, lighter, slow, save = () => {} }) {
  const lim = table ? still : world, round = (r) => Math.round(Math.min(cap, r) * 100) / 100, first = (l) => round(l === "light" ? 1.5 : 2);
  let lean = level === "light", rest = past.level === level && past.ratio >= 1 ? round(past.ratio) : first(level), drive = rest, n = past.n || 0, now = rest, top = cap, moving = false, movedAt = -1e9, quiet = 0, skip = 6, heavy = 0, done = false, ms = 0, bad = 0, good = 0, wait = 200, after = 0, hot = 0, low = 0;
  const took = [], use = () => { const r = round(Math.max(1, Math.min(moving ? drive : rest, low || 9))); if (Math.abs(r - now) > 0.01) { now = r; took.length = 0; skip = 4; set(r); } };
  const again = (pause = 4) => { took.length = 0; skip = pause; }, end = () => { done = true; save(lean ? "light" : "full", n, rest); };
  const driveOf = (mid) => { const r = now * Math.sqrt(Math.min(1, lim.drive / mid)), d = Math.max(Math.min(1.5, cap), Math.floor(r / STEP) * STEP); drive = rest - d < 0.3 ? rest : round(d); };
  function judge(mid) {
    ms = Math.round(mid * 10) / 10;
    if (!lean && mid > HEAVY) { if ((heavy += 1) < 2) return again(mid > HEAVY * 3 ? 3 : 8); lean = true; n += 1; heavy = 0; top = cap; rest = drive = first("light"); low = 0; save("light", n, rest); lighter(); use(); quiet = WARM / 2; return again(8); }
    heavy = 0; if (!lean && mid < HEAVY * 0.75) n = 0; driveOf(mid);
    if (mid > lim.fail && now > first(lean ? "light" : "full") + 0.01) { rest = round(now - STEP); top = rest; drive = Math.min(drive, rest); use(); return end(); }
    const room = Math.floor(now * Math.sqrt(lim.rest / mid) / STEP + 1e-6) * STEP, next = round(Math.min(top, Math.max(room, mid <= lim.rest ? now + STEP : 0)));
    if (mid <= lim.rest && next > now + 0.01) { rest = next; drive = Math.max(drive, Math.min(rest, 1.5)); low = 0; if (rest - drive < 0.3) drive = rest; use(); return again(); }
    if (table && lean && mid > SLOW_GAP) { if (now > 1) { rest = drive = 1; top = 1; use(); return again(); } if (mid > 150) slow(); }
    end();
  }
  return {
    /** Every picture: dt since the last one, is everything laid and nothing loading, does something of the board itself move. */
    seen(gap, ok, busy) { if (!ok) { quiet = 0; again(); return; } if (gap < 1500) quiet += gap; if (busy) skip = Math.max(skip, 2); },
    /** Should the next picture be timed? */
    get asks() { return !done && quiet >= WARM && !moving; },
    /** So long the graphics chip worked on one whole picture, at the present number of pixels. */
    cost(t) { if (done || quiet < WARM || (moving && (!table /* the table hardly draws but then */ || drive !== rest))) return; if (skip > 0) { skip -= 1; return; } took.push(t); if (took.length >= BATCH || (took.length > 4 && Math.min(...took) > HEAVY * 3) /* no doubt: five will do */) { const mid = [...took].sort((a, b) => a - b)[took.length >> 1]; took.length = 0; judge(mid); } },
    /** The camera moves (a finger, a swing, zooming) or not. */
    camera(on, t) { if (on) { hot += 1; movedAt = t; if (hot > 1 && !moving) { moving = true; use(); } } else if (t - movedAt > 350) { hot = 0; if (moving) { moving = false; use(); } } },
    /** Quiet pictures that come much too late: fewer pixels for a while; sharp again after a good while, and each time it was too much that wait doubles. */
    gap(g, busy) {
      if (busy) { after = 3; return; } if (after > 0) { after -= 1; return; } if (g > 1500) return;
      if (g > SLOW_GAP) { good = 0; bad += 1; if (bad > 25) { bad = 0; if (now > (quiet < WARM ? 1.5 : 1)) { low = Math.max(quiet < WARM ? 1.5 : 1, now - 0.35); wait = Math.min(6400, wait * 2); use(); } else if (quiet >= WARM) slow(); } return; }
      bad = Math.max(0, bad - 1); if (low && (good += 1) >= wait) { good = 0; low = low + 0.35 >= rest ? 0 : low + 0.35; use(); }
    },
    get ratio() { return now; }, get lean() { return lean; }, get done() { return done; }, get moving() { return moving; }, get rest() { return rest; }, get drive() { return drive; }, get ms() { return ms; },
    /** Measured, and there is time to spare. */
    get roomy() { return done && ms > 0 && ms <= lim.rest; },
    /** For "Report a problem": level, pixels in use now, at rest, while moving, ms a picture. */
    get note() { return `${lean ? "light" : "full"} px ${now}/${rest}/${drive} max ${round(cap)} gpu ${ms || "?"}ms${done ? "" : " measuring"}`; },
  };
}
