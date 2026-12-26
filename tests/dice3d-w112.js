// w112 real dice on the living island and the realistic world (src/board3d/raft.js), and one quiet sequence at a roll.
//   node tests/dice3d-w112.js PORT SHOTS_DIR   (server: node tests/serve.mjs . PORT)
//   PART=strip (default): one roll on a VIRTUAL clock (performance.now, Date.now, setTimeout and the page's animations all stand still between two frames), 5 moments,
//     and the time in ms of every step: first landing, dice at rest, chip, message line, tile light, cards, sound, vibration, raft gone.  PAL=night, MAP=island, FLAT=1 (no raft)
//   PART=maps: every map at 360: raft or the drawn dice for the whole game, the raft clear of signs, buttons and bars, the dice size in px.  MAPS=island,seafarers,...
//   PART=calm: reduced motion (the result at once, no throw) and Fast (short).
const { chromium } = require("playwright"); const path = require("path");
const port = +process.argv[2] || 9620, OUT = process.argv[3] || "", FLAT = !!process.env.FLAT, PAL = process.env.PAL || "light", MAP = process.env.MAP || "island", PART = process.env.PART || "strip";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
// a new game on a fixed board: Math.random is a seeded stream while the board is made (as the daily game does), and the page's own after that
const newGame = (o) => { const g = window.__colonistGame, keep = Math.random; let a = o.board >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { g.startNewGame({ mode: "classic", board: o.map, numBots: 3, seed: 4242, botStyleMode: "all", allPreset: "intermediate" }); } finally { Math.random = keep; } g.home?.hide?.(); };
const ok = (c, m, x = "") => { total++; if (!c) fails++; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); };

// the virtual clock, installed before the page's own scripts: off until __vt.start()
function clockKit() {
  const rn = performance.now.bind(performance), dn = Date.now, st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window), an = Element.prototype.animate;
  const vt = (window.__vt = { on: false, t: 0, base: 0, dbase: 0, q: [], seq: 1e9, anims: [], log: {} });
  performance.now = () => (vt.on ? vt.base + vt.t : rn()); Date.now = () => (vt.on ? vt.dbase + vt.t : dn());
  window.setTimeout = (f, ms = 0, ...a) => { if (!vt.on) return st(f, ms, ...a); const id = ++vt.seq; vt.q.push({ id, due: vt.t + Math.max(0, +ms || 0), f, a }); return id; };
  window.clearTimeout = (id) => { if (id > 1e9) vt.q = vt.q.filter((x) => x.id !== id); else ct(id); };
  Element.prototype.animate = function (...a) { const x = an.apply(this, a); if (vt.on) { x.pause(); x.currentTime = 0; vt.anims.push({ x, b: vt.t }); } return x; };
  vt.mark = (k) => { if (vt.on && vt.log[k] == null) vt.log[k] = Math.round(vt.t); };
  vt.start = () => { vt.base = rn(); vt.dbase = dn(); vt.t = 0; vt.q = []; vt.anims = []; vt.log = {}; vt.on = true; };
  vt.adv = (ms) => { const end = vt.t + ms; for (;;) { vt.q.sort((a, b) => a.due - b.due); const n = vt.q[0]; if (!n || n.due > end) break; vt.q.shift(); vt.t = Math.max(vt.t, n.due); try { typeof n.f === "function" ? n.f(...n.a) : 0; } catch (e) { console.error(e); } } vt.t = end; vt.anims.forEach(({ x, b }) => { try { x.currentTime = vt.t - b; } catch (_) {} }); };
  vt.stop = () => { vt.on = false; const q = vt.q; vt.q = []; q.forEach((n) => st(() => n.f(...n.a), 0)); vt.anims.forEach(({ x }) => { try { x.play(); } catch (_) {} }); };
}

(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const errors = [];
  const open = async ({ map = MAP, pal = PAL, reduced = false, fast = false, w = 360, h = 780, board = +(process.env.BOARD || 1) } = {}) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: reduced ? "reduce" : "no-preference" });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); },
      { colonist_board3d: process.env.D2 ? "off" : "3d", colonist_board3d_island: process.env.ISLAND || "world", colonist_lang: "nl", "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.botSpeed": fast ? "2" : "0", colonist_board3d_swing: "always", colonist_sound: "off", colonist_review_auto: "off", "colonist.seasonForce": "none" });
    await ctx.addInitScript(() => { window.__colonistCloudQuiet = true; window.__colonistFireworksQuiet = true; });
    await ctx.addInitScript(clockKit);
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") console.log("console", m.text().slice(0, 200)); });
    const G = (f, a) => page.evaluate(f, a);
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 60000 });
    await G(newGame, { map, board }); /* the same board every run: the board comes from Math.random */
    for (let i = 0; i < 300; i += 1) { if (await G(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; const q = g.players[g.setupQueue[g.setupStep]]; if (q?.isHuman && g.setupAction) { const l = [...g.api.spots(q.id)[g.setupAction]]; if (l.length) g._applyPiece(q, { type: g.setupAction, id: l[l.length >> 1] }, true); } return false; })) break; await sleep(200); }
    const up = await page.waitForFunction((d2) => { const v = window.__colonistGame._b3d, g = window.__colonistGame; if (d2) return g.phase === "pre_roll" && g.currentPlayer?.isHuman; return v.shown && v.board?.ready !== false && !v.board.swinging && g.phase === "pre_roll" && g.currentPlayer?.isHuman; }, !!process.env.D2, { timeout: 120000 }).then(() => true, () => false); await sleep(1200);
    await G(() => document.querySelectorAll("[data-decline]").forEach((x) => x.click()));
    return { ctx, page, G, up };
  };
  // the steps of a roll, written down on the virtual clock as they happen
  const watch = (G) => G(() => { const g = window.__colonistGame, vt = window.__vt, chip = document.getElementById("lastDiceDisplay"), ban = document.querySelector("#turnBanner, .tkrow");
    const was = ban?.textContent; new MutationObserver(() => { if (chip.classList.contains("fx-hold")) vt.mark("chipHidden"); else if (vt.log.chipHidden != null) vt.mark("chip"); }).observe(chip, { attributes: true, attributeFilter: ["class"] });
    if (ban) new MutationObserver(() => { if (ban.textContent !== was) vt.mark("message"); }).observe(ban, { subtree: true, childList: true, characterData: true });
    const sp = g.sound.play.bind(g.sound); g.sound.play = (n, ...a) => { vt.mark(`sound:${n}`); return sp(n, ...a); };
    const sf = g.sfx; ["diceResult", "resourceGain"].forEach((k) => { const f = sf[k]?.bind(sf); if (f) sf[k] = (...a) => { vt.mark(`sound:${k}`); return f(...a); }; });
    try { const v = navigator.vibrate?.bind(navigator); navigator.vibrate = (p) => { vt.mark("vibrate"); return v ? v(p) : true; }; } catch (_) {}
    g.events.on("fx", (e) => { if (e.type === "payout") vt.mark("cards"); }); g.events.on("sfx", (e) => { if (e.type === "rolled") vt.mark("result"); });
    const b3 = g._b3d.board || {}, L = b3.light; if (L) b3.light = (...a) => { if (a[0]?.length) vt.mark("tileLight"); return L.apply(b3, a); };
    window.__poll = () => { if (g.highlightRoll && g.highlightRoll.startTime >= vt.dbase) vt.mark("highlight"); /* only a glow of this roll, not the one of the bot before */ const r = b3._?.raft; if (r) { if (r.shown) vt.mark("raftUp"); if (r.restAt) vt.mark("diceRest"); if (vt.log.diceRest != null && !r.shown) vt.mark("raftGone"); } if (document.querySelector(".fx-die")) vt.mark("drawnDice"); if (document.querySelector(".fx-card, .fx-res, [class*=fly]")) vt.mark("cardInAir"); };
  });

  try {
    if (PART === "strip") {
      const { page, G, up } = await open();
      const prep = await G((flat) => { window.__colonistFlatDice = flat; const t = window.__colonistGame._b3d.board?.toss; return t?.finish?.(0); }, FLAT);
      await watch(G);
      await G(() => { const g = window.__colonistGame; window.__vt.start(); const sl = g._b3d.snd; document.querySelector("#rollDiceBtn").click(); const r = g._b3d.board?._?.raft; window.__roll = { busy: !!r?.busy, end: r?.endT, drawn: document.querySelectorAll(".fx-die").length, total: g.diceResult?.total }; });
      const name = process.env.D2 ? "drawn2d" : FLAT ? "flat" : "raft", at = [250, 600, 950, 1450, 2350]; let now = 0;
      for (let i = 0; i < 5; i += 1) {
        while (now < at[i]) { const s = Math.min(20, at[i] - now); await G((s) => { window.__vt.adv(s); window.__poll(); }, s); now += s; await G(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => 0); }
        await G(() => { window.__poll(); }); await sleep(900); if (OUT) await page.screenshot({ path: path.join(OUT, `raw-${name}-${PAL}-${i + 1}.png`), timeout: 90000 }); console.log("frame", i + 1, at[i], "ms");
      }
      while (now < 3200) { await G(() => { window.__vt.adv(50); window.__poll(); }); now += 50; await G(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => 0); }
      const R = await G(() => ({ roll: window.__roll, log: window.__vt.log, total: window.__colonistGame.lastRoll })); await G(() => window.__vt.stop());
      console.log("rolled", JSON.stringify({ up, prep, roll: R.roll, total: R.total })); console.log("steps (ms after the tap):", JSON.stringify(Object.entries(R.log).sort((a, b) => a[1] - b[1])));
      const L = R.log, after = (k) => L[k] == null || L.diceRest == null || L[k] >= L.diceRest;
      const DR = FLAT || !!process.env.D2; ok(up && (DR ? R.roll.drawn >= 2 : R.roll.busy), `${name}: the roll (${DR ? "drawn dice" : "real dice on a raft"})`, R.roll);
      if (DR) ok(["result", "cards", "chip", "highlight"].every((k) => L[k] == null || L[k] >= 800), "drawn dice: nothing of the result before they land", L);
      if (!DR) ok(L.diceRest != null && ["chip", "message", "tileLight", "cards", "result", "sound:diceResult", "vibrate"].every(after), "nothing of the result before the dice lie still: chip, message line, tile light, cards, sound, vibration", L);
      if (!DR) ok(L.raftUp != null && L.raftUp <= 60, "the raft comes up with the dice, not on its own", L.raftUp);
      if (!DR) ok(L.raftGone != null && L.raftGone - L.diceRest <= 2000, "the dice and the raft are gone a moment after the result", [L.diceRest, L.raftGone]);
    }
    /* the least each map must give on board 1 (thrown > laid on the raft > drawn dice in the chip); EXPECT=map:what,... for other boards */
    const EXPECT = { island: "thrown", lake: "thrown", randsea: "drawn", fog: "laid", double: "drawn", /* board 1: no room on randsea and double at 360 */ ...Object.fromEntries((process.env.EXPECT || "").split(",").filter(Boolean).map((x) => x.split(":"))) };
    if (PART === "maps") {
      for (const map of (process.env.MAPS || "island,classic,seafarers,randsea,double,fog,lake").split(",")) for (let attempt = 1; attempt <= 3; attempt += 1) { /* the search for a throw has a chance of its own (seeded by the clock): up to three tries on the same board before a map counts as doing less */
        const { ctx, page, G, up } = await open({ map });
        const m = await G(() => { const g = window.__colonistGame, v = g._b3d, t = v.board?.toss, raft = v.board?._?.raft; if (!t) return { none: true }; t.finish(0); const room = t.room, boxes = v.avoid();
          return { style: v.style, room: room ? { box: room.box.map(Math.round) } : null, boxes: boxes.map((q) => q.map(Math.round)), ready: t.ready };
        });
        const r = await G(() => { const g = window.__colonistGame; window.__vt.start(); document.querySelector("#rollDiceBtn").click(); const v = g._b3d, raft = v.board._?.raft, thrown = !!raft?.busy; let seen = null;
          if (thrown) { const c = document.getElementById("board3d").getBoundingClientRect(), cam = v.board._.cam, f = raft.firstT, n = 12; let k = 0; for (let i = 0; i < n; i += 1) { raft.seek(f * i / (n - 1)); const inside = raft.dice.every((d) => { const p = d.e.position.clone().project(cam), x = (p.x + 1) / 2 * c.width, y = (1 - p.y) / 2 * c.height; return x > 0 && x < c.width && y > 0 && y < c.height; }); if (inside) k += 1; } raft.seek(0); seen = +(k / n).toFixed(2); } /* the share of the flight (until the first landing) in which both dice are in the picture */
          window.__vt.adv(220); return { thrown, seen, raft: !!raft?.shown || !!raft?.restAt || v.raftFor?.ok, drawn: document.querySelectorAll(".fx-die").length, mode: v.raftFor }; });
        const frames = async () => { for (let i = 0; i < 3; i += 1) await G(() => new Promise((r) => requestAnimationFrame(() => r()))); await sleep(800); }; await frames(); if (OUT && r.thrown) await page.screenshot({ path: path.join(OUT, `raw-map-${map}-mid.png`), timeout: 90000 }); const mid = await G(() => { const v = window.__colonistGame._b3d, raft = v.board._?.raft, c = document.getElementById("board3d").getBoundingClientRect(), cam = v.board._.cam; return raft ? { now: Math.round(performance.now() - window.__vt.base), busy: raft.busy, vis: raft.dice.map((d) => d.e.visible), a: raft.dice.map((d) => +d.u.uA.value.toFixed(2)), at: raft.dice.map((d) => { const p = d.e.position.clone().project(cam); return [Math.round((p.x + 1) / 2 * c.width), Math.round((1 - p.y) / 2 * c.height), +d.e.position.y.toFixed(2)]; }), canvasTop: Math.round(c.top) } : null; }); console.log(map, "in the air", JSON.stringify(mid)); /* in the air (220 ms) */ await G(() => window.__vt.adv(980)); await frames(); if (OUT) await page.screenshot({ path: path.join(OUT, `raw-map-${map}.png`), timeout: 90000 }); /* the dice at rest on the raft, the result shown (virtual clock: 1200 ms after the tap) */ const dice = await G(() => { const v = window.__colonistGame._b3d, raft = v.board._?.raft; if (!raft) return null; /* measured where the dice lay, also once they are gone */ const c = document.getElementById("board3d").getBoundingClientRect(), cam = v.board._.cam; const out = raft.dice.map((d) => { const p = d.e.position.clone().project(cam); return [(p.x + 1) / 2 * c.width, (1 - p.y) / 2 * c.height]; }); const e = raft.dice[0].e.position.clone(); const a = e.clone().project(cam), q = e.clone().add({ x: 0.62 * raft.S, y: 0, z: 0 }).project(cam); return { at: out.map((p) => p.map(Math.round)), px: Math.round(Math.abs(q.x - a.x) / 2 * c.width) }; });
        await G(() => { window.__vt.adv(4000); window.__vt.stop(); });
        const clear = m.room ? !m.boxes.some((k) => m.room.box[2] > k[0] && m.room.box[0] < k[2] && m.room.box[3] > k[1] && m.room.box[1] < k[3]) : true;
        console.log(map, JSON.stringify({ up, m: { style: m.style, room: m.room, ready: m.ready }, r, dice }));
        const got = !m.room ? "drawn" : r.thrown ? "thrown" : "laid", want = EXPECT[map] || "drawn", RANK = { drawn: 0, laid: 1, thrown: 2 };
        if (up && RANK[got] < RANK[want] && attempt < 3) { console.log(map, `try ${attempt}: "${got}", less than "${want}": once more`); await ctx.close(); continue; }
        ok(up && RANK[got] >= RANK[want], `${map} (board ${process.env.BOARD || 1}): at least "${want}" (got "${got}", try ${attempt} of 3)`);
        ok(up && (m.room ? r.raft && clear && (!r.thrown || r.seen >= 0.5) : r.drawn >= 2), `${map}: ${m.room ? `a raft, clear of the page's buttons and bars; dice about ${dice?.px} px wide; ${r.thrown ? `thrown, in the picture for ${Math.round(r.seen * 100)}% of the flight` : "laid down"}` : "no room for a raft at 360: the drawn dice land in the chip (for the whole game)"}`, { room: m.room?.box, drawn: r.drawn });
        await ctx.close(); break;
      }
    }
    if (PART === "calm") {
      for (const o of [{ reduced: true }, { fast: true }]) {
        const { ctx, G, up } = await open(o); await watch(G); if (o.fast) await G(() => { const r = window.__colonistGame.speedRange; if (r) r.value = r.max; });
        const r = await G(() => { const g = window.__colonistGame, vt = window.__vt; vt.start(); document.querySelector("#rollDiceBtn").click(); const raft = g._b3d.board._?.raft, busy = !!raft?.busy; vt.adv(200); const tipWait = g._b3d.tipWait(); vt.adv(2800); window.__poll(); const L = vt.log; vt.stop(); return { busy, tipWait, log: L }; });
        console.log(JSON.stringify(o), JSON.stringify(r));
        if (o.reduced) ok(up && !r.busy && (r.log.result ?? 999) <= 150 && r.tipWait === 0, "reduced motion: no throw, the result at once (within 150 ms); tips do not wait", r);
        else ok(up && (r.log.result ?? 9999) <= 900 && r.tipWait === 0, "Fast: the roll is short; tips do not wait", r);
        await ctx.close();
      }
    }
    if (PART === "replay") { // the replay borrows the same 3D board: no raft and no thrown dice in it (a stored game: tests/fixtures/post199/r1.json, as tests/review3d-w111.js)
      const fs = require("fs"), { meta, format, v: _v, ...rec } = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "post199/r1.json"), "utf8"));
      const { page, G, up } = await open();
      await G(() => { window.__colonistGame._b3d.board.toss.finish(0); document.querySelector("#rollDiceBtn").click(); });
      const r0 = await page.waitForFunction(() => { const q = window.__colonistGame._b3d.board?._?.raft; return !!(q?.shown || q?.busy); }, null, { timeout: 8000 }).then(() => true, () => false);
      await G(() => { const g = window.__colonistGame, v = g._b3d; window.__seen = []; window.__tw = setInterval(() => { const q = v.board?._?.raft; if (g._replay || v.lent) window.__seen.push(!!(q?.shown || q?.busy)); }, 100); });
      await G(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec }); await G((id) => window.__colonistGame.histView(id, "review"), meta.id);
      const rv = await page.waitForSelector(".rv .rv-tabs", { timeout: 30000 }).then(() => true, () => false); await sleep(2500);
      await G(() => { const g = window.__colonistGame; g._rvPbp = null; g._gmPlay("replay"); }); await sleep(5000); await G(() => document.querySelector(".gs-rp-play:not(.paused)")?.click()); await sleep(6000);
      if (OUT) await page.screenshot({ path: path.join(OUT, "raw-replay.png"), timeout: 90000 });
      const r = await G(() => { const g = window.__colonistGame, v = g._b3d, q = v.board?._?.raft; clearInterval(window.__tw); return { inReplay: !!g._replay, lent: !!v.lent, shownNow: !!(q?.shown || q?.busy), polls: window.__seen.length, withRaft: window.__seen.filter(Boolean).length }; });
      console.log("replay", JSON.stringify({ up, r0, rv, r }));
      ok(up && r0 && r.inReplay && r.polls > 10 && r.withRaft === 0 && !r.shownNow, "review and replay: the borrowed 3D board shows no raft and no thrown dice", { r0, rv, ...r });
    }
    if (PART === "survey") { // per fixed board, without throwing: a real throw on the raft, dice laid on it, or no room (drawn dice)? The search for a throw has a chance of its own, so TRIES per board
      const map = process.env.MAPS || "fog", seeds = (process.env.SEEDS || "1,2,3,4,5,6").split(",").map(Number), tries = +(process.env.TRIES || 2), tally = {};
      const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
      await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); },
        { colonist_board3d: "3d", colonist_board3d_island: "world", colonist_lang: "nl", "colonist.palette": PAL, "colonist.paletteAuto": "off", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.botSpeed": "0", colonist_sound: "off", colonist_review_auto: "off", "colonist.seasonForce": "none" });
      await ctx.addInitScript(() => { window.__colonistCloudQuiet = true; window.__colonistFireworksQuiet = true; });
      const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message)); const G = (f, a) => page.evaluate(f, a);
      await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 60000 });
      let prev = "", n = 0;
      for (const board of seeds) {
        await G(newGame, { map, board });
        const up = await page.waitForFunction((prev) => { const v = window.__colonistGame._b3d, b = v.board, k = v.shown && b?._?.home?.()?.key; return !!k && k !== prev && !b.swinging && b.ready !== false; }, prev, { timeout: 60000 }).then(() => true, () => false); await sleep(1500);
        const r = await G(async (tries) => { const T = await import("/src/board3d/toss.js"), v = window.__colonistGame._b3d, b = v.board, raft = b._.raft; b.steep?.(false); /* (the view of the game, not of the set-up) */ const key = b._.home().key;
          const run = () => { const t = T.makeToss({ table: raft, view: () => raft.view(b._.home()), avoid: () => v.avoid(), idle: () => true }), ready = t.finish(0), out = { got: !t.room ? "none" : ready.some(Boolean) ? "thrown" : "laid", ready: ready.filter(Boolean).length, room: t.room?.box.map(Math.round) || null }; t.free(); return out; };
          return { key, runs: Array.from({ length: tries }, run) }; }, tries);
        prev = r.key; n += 1; const got = r.runs.map((x) => x.got).join("/"); tally[got] = (tally[got] || 0) + 1;
        console.log(map, "board", board, up, JSON.stringify(r.runs));
      }
      console.log(map, "TALLY", JSON.stringify(tally)); await ctx.close();
      ok(n === seeds.length, `${map}: ${n} boards surveyed, ${tries} tries each`, tally);
    }
    if (PART === "tip") { // a game tip waits while the dice are on the raft, then comes; a prompt does not wait
      const { G, up } = await open({ map: "island" }) /* the Island throws on board 1; the chip hint goes through the same _tipLater as the fog hint */;
      const r = await G(() => { const g = window.__colonistGame, vt = window.__vt, raft = g._b3d.board._.raft; g._b3d.board.toss.finish(0); localStorage.removeItem("colonist.chipHint"); document.getElementById("chipHint")?.remove();
        vt.start(); document.querySelector("#rollDiceBtn").click(); vt.adv(300); const busy = !!raft.busy; g._showChipHint(); const during = !!document.getElementById("chipHint"); let at = null, gone = null;
        for (let t = 300; t < 4000; t += 50) { vt.adv(50); if (gone == null && raft.restAt && raft.goneIn(performance.now()) === 0) gone = t; if (at == null && document.getElementById("chipHint")) at = t; }
        vt.stop(); return { busy, during, at, gone, wait: g._b3d.tipWait() }; });
      console.log("tip", JSON.stringify({ up, r }));
      ok(up && r.busy && !r.during && r.at != null && r.at <= 2900, "a game tip waits while the dice are on the raft, then comes (at most about 2.5 s)", r);
    }
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
