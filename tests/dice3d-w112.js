// w112 real dice on the living island and the realistic world (src/board3d/raft.js): a strip of 5 moments of a roll, the flat dice as before (FLAT=1) or the real ones.
//   node tests/dice3d-w112.js PORT SHOTS_DIR   (server: node tests/serve.mjs . PORT)   FLAT=1: the dice as they were; PAL=night; MAP=island
const { chromium } = require("playwright"); const path = require("path");
const port = +process.argv[2] || 9620, OUT = process.argv[3] || "", FLAT = !!process.env.FLAT, PAL = process.env.PAL || "light", MAP = process.env.MAP || "island";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); };
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const errors = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); },
      { colonist_board3d: "3d", colonist_board3d_island: process.env.ISLAND || "world", colonist_lang: "nl", "colonist.palette": PAL, "colonist.paletteAuto": "off", "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.botSpeed": "0", colonist_board3d_swing: "always", colonist_sound: "off", colonist_review_auto: "off", "colonist.seasonForce": "none" });
    await ctx.addInitScript(() => { window.__colonistCloudQuiet = true; window.__colonistFireworksQuiet = true; });
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") console.log("console", m.text().slice(0, 200)); });
    const G = (f, a) => page.evaluate(f, a);
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 60000 });
    await G((o) => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: o.map, numBots: 3, seed: 4242, botStyleMode: "all", allPreset: "intermediate" }); g.home?.hide?.(); g.resolveRobber = async () => {}; }, { map: MAP });
    for (let i = 0; i < 300; i += 1) { if (await G(() => { const g = window.__colonistGame; if (!g.setupPhase) return true; const q = g.players[g.setupQueue[g.setupStep]]; if (q?.isHuman && g.setupAction) { const l = [...g.api.spots(q.id)[g.setupAction]]; if (l.length) g._applyPiece(q, { type: g.setupAction, id: l[l.length >> 1] }, true); } return false; })) break; await sleep(200); }
    const up = await page.waitForFunction(() => { const v = window.__colonistGame._b3d, g = window.__colonistGame; return v.shown && v.board?.ready !== false && !v.board.swinging && g.phase === "pre_roll" && g.currentPlayer?.isHuman; }, null, { timeout: 120000 }).then(() => true, () => false); await sleep(1500);
    await G(() => document.querySelectorAll("[data-decline]").forEach((x) => x.click()));
    const prep = await G((flat) => { window.__colonistFlatDice = flat; const t = window.__colonistGame._b3d.board.toss; return flat ? null : t?.finish?.(0); }, FLAT);
    // the roll, held at once: the flat dice by their animations, the real ones by the moment of the throw
    const r = await G((flat) => { document.querySelector("#rollDiceBtn").click(); const raft = window.__colonistGame._b3d.board._?.raft;
      if (flat) { document.getAnimations().forEach((a) => a.pause()); document.querySelectorAll(".fx-die").forEach((e) => { e.remove = () => {}; }); return { flat: document.querySelectorAll(".fx-die").length }; }
      window.__colonistDiceAt = 0.02; return { busy: !!raft?.busy, end: raft?.endT, room: raft?.room }; }, FLAT);
    console.log("rolled", JSON.stringify({ up, prep, r }));
    const name = FLAT ? "before" : "after";
    for (let i = 0; i < 5; i += 1) {
      const k = [0.12, 0.3, 0.5, 0.72, 1][i];
      await G(({ flat, k, end }) => { if (flat) document.getAnimations().forEach((a) => { const d = a.effect?.getTiming?.(); a.currentTime = k * ((d?.delay || 0) + (d?.duration || 760)); }); else window.__colonistDiceAt = k * end; }, { flat: FLAT, k, end: r.end || 0.6 });
      await sleep(FLAT ? 150 : 1200); if (OUT) await page.screenshot({ path: path.join(OUT, `raw-${name}-${PAL}-${i + 1}.png`), timeout: 90000 }); console.log("frame", i + 1);
    }
    ok(up && (FLAT ? r.flat >= 2 : r.busy), `${name}: the roll in 3D (${FLAT ? "flat dice over the board" : "real dice on a raft"})`, r);
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
