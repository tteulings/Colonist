// w69 Seafarers: a tap on one of your own ships that can't move says why (the official rule stays: only a ship at an open end moves, once a turn,
// not the turn it was built, not next to the pirate).   node tests/shipwhy-w69.js PORT     (server: node tests/serve.mjs ROOT PORT)
// 360x780 Dutch, touch. A Seafarers game, the set-up played; on the human's turn after the roll a ring of 6 ships round an open-sea hex (every
// ship touches its own ships at both ends). Real taps on a ship's middle:
//   - the ring: "Dit schip zit vast: beide kanten raken je eigen schepen of gebouwen. Alleen een schip aan een open eind mag je verleggen."
//   - a ship built this turn (an open end): "Pas deze beurt gebouwd…"; the pirate on the ring's hex: "De piraat ligt ernaast…";
//   - a ship already moved this turn: "Al een schip verlegd deze beurt."; before the roll: "Schepen verleg je in je eigen beurt, na het gooien."
//   - an open-end ship that may move still lifts (pendingAction "moveShip"), no message;
// the engine's shipStuckWhy agrees (closed / built / pirate / moved / notNow / null). No page errors.
const port = +process.argv[2] || 8851;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0;
const ok = (c, m, x = "") => { checks += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };

(async () => {
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const b = await chromium.launch();
  try {
    const { page, errors } = await T.newPage(b, { seed: 69, speed: 25, viewport: { width: 360, height: 780 }, port });
    const G = (f, a) => page.evaluate(f, a);
    await G(() => { localStorage.setItem("colonist_lang", "nl"); sessionStorage.setItem("keep", "1"); });
    await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await G(() => { const g = window.__colonistGame; g.constructor.saveLastSettings({ ...(g.constructor.loadLastSettings() || g.settings), board: "seafarers", mode: "classic", numBots: 2 }); g.home?.render?.(); });
    await page.locator("[data-home=start]").tap();
    await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
    ok(await G(() => !!window.__colonistGame.sea), "a Seafarers game");
    await G(T.humanStepFn);
    const toMain = async () => {
      const t0 = Date.now();
      while (Date.now() - t0 < 90000) {
        const st = await G(() => { const g = window.__colonistGame; return !g.setupPhase && g.currentPlayer?.isHuman && g.phase === "main" && !g.pendingAction && !g.pendingDiscard && !g.robberVictimOptions?.length && !g._robberInProgress?.() && !g.devPick; });
        if (st) return true;
        const r = await G(() => window.__humanStep({ sloppy: 0 }));
        await sleep(r === "wait" ? 80 : 40);
      }
      return false;
    };
    ok(await toMain(), "the set-up is played, the human's turn after the roll");
    // the ring: an open-sea hex (its 6 edges free, every neighbour corner empty), 6 ships of the human
    const ring = await G(() => {
      const g = window.__colonistGame, me = g.players[0], geo = g.geometry;
      const edgesOf = (h) => geo.edges.filter((e) => e.hexIds.includes(h.id));
      const hex = geo.hexes.find((h) => h.resource === "sea" && h.id !== g.sea.pirateHexId && edgesOf(h).length === 6 && edgesOf(h).every((e) => e.owner == null && e.hexIds.every((x) => geo.hexes[x].resource === "sea") && e.nodes.every((n) => geo.nodes[n].owner == null)));
      if (!hex) return null;
      const ids = edgesOf(hex).map((e) => e.id);
      ids.forEach((id) => { geo.edges[id].owner = me.id; geo.edges[id].ship = true; me.ships.add(id); });
      g.sea.builtThisTurn.clear(); g.sea.moved.delete(me.id); g._seaMovKey = null; g.render();
      return { hex: hex.id, ids };
    });
    ok(!!ring, "a ring of 6 ships round an open-sea hex", ring);
    if (!ring) throw new Error("no open-sea hex for the ring");
    // a real tap on the middle of edge id
    const tapEdge = async (id) => {
      const p = await G((id) => { const g = window.__colonistGame; g.fitView?.(); const [a, c] = g.geometry.edges[id].nodes.map((n) => g.geometry.nodes[n]), v = g.view, cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth;
        return { x: cv.left + (((a.x + c.x) / 2) * v.scale + v.offsetX) * k, y: cv.top + (((a.y + c.y) / 2) * v.scale + v.offsetY) * k }; }, id);
      await G(() => { const g = window.__colonistGame; g._flash = null; g.pendingAction = null; g.confirmBuild = null; g.trayMode = null; g.render(); });
      await sleep(250);
      await page.touchscreen.tap(p.x, p.y); await sleep(350);
      return G(() => { const g = window.__colonistGame; return { flash: g._flash?.text || "", ticker: (document.querySelector("#ticker")?.innerText || "").replace(/\s+/g, " "), pa: g.pendingAction || null }; });
    };
    const why = (id) => G((id) => { const g = window.__colonistGame; return g.sea.shipStuckWhy(g.players[0], id); }, id);

    // 1. the ring: closed
    ok(await why(ring.ids[0]) === "closed", "engine: a ring ship is closed", await why(ring.ids[0]));
    let r = await tapEdge(ring.ids[0]);
    ok(/^This ship is stuck: both ends touch your own ships or buildings\. Only a ship at an open end may be moved\.$/.test(r.flash), "tap on a ring ship: the reason (en source)", r);
    ok(/Dit schip zit vast: beide kanten raken je eigen schepen of gebouwen\. Alleen een schip aan een open eind mag je verleggen\./.test(r.ticker), "tap on a ring ship: the Dutch line in the ticker", r.ticker);
    ok(r.pa === null, "tap on a ring ship: nothing lifted, nothing chosen", r);
    // 2. open the ring (one ship off): the ships next to the gap have an open end and may move; a tap lifts one
    const gap = ring.ids[0];
    await G((id) => { const g = window.__colonistGame, me = g.players[0], e = g.geometry.edges[id]; e.owner = null; e.ship = false; me.ships.delete(id); g._seaMovKey = null; g.render(); }, gap);
    const open = await G(({ gap, ids }) => { const g = window.__colonistGame, geo = g.geometry; return ids.find((id) => id !== gap && geo.edges[id].nodes.some((n) => geo.edges[gap].nodes.includes(n))); }, { gap, ids: ring.ids });
    ok(await why(open) === null, "engine: a ship at the open end may move", await why(open));
    r = await tapEdge(open);
    ok(r.pa === "moveShip" && !/zit vast|stuck/.test(r.flash), "tap on an open-end ship: it lifts (no message)", r);
    await G(() => { const g = window.__colonistGame; g._seaCancelMove?.(); g.pendingAction = null; g.render(); });
    // 3. built this turn
    await G((id) => { window.__colonistGame.sea.builtThisTurn.add(id); window.__colonistGame._seaMovKey = null; }, open);
    ok(await why(open) === "built", "engine: built this turn", await why(open));
    r = await tapEdge(open);
    ok(/^Built this turn/.test(r.flash) && /Pas deze beurt gebouwd/.test(r.ticker) && r.pa === null, "tap on a ship built this turn: \"Pas deze beurt gebouwd…\"", r);
    await G((id) => { window.__colonistGame.sea.builtThisTurn.delete(id); window.__colonistGame._seaMovKey = null; }, open);
    // 4. the pirate next to it
    const pir = await G((h) => { const g = window.__colonistGame, was = g.sea.pirateHexId; g.sea.pirateHexId = h; g._seaMovKey = null; return was; }, ring.hex);
    ok(await why(open) === "pirate", "engine: the pirate next to it", await why(open));
    r = await tapEdge(open);
    ok(/^The pirate is next to it/.test(r.flash) && /De piraat ligt ernaast/.test(r.ticker) && r.pa === null, "tap next to the pirate: \"De piraat ligt ernaast…\"", r);
    await G((h) => { const g = window.__colonistGame; g.sea.pirateHexId = h; g._seaMovKey = null; }, pir);
    // 5. already moved a ship this turn
    await G(() => { const g = window.__colonistGame; g.sea.moved.add(g.players[0].id); g._seaMovKey = null; });
    ok(await why(open) === "moved", "engine: already moved this turn", await why(open));
    r = await tapEdge(open);
    ok(/^You already moved a ship this turn\.$/.test(r.flash) && /Al een schip verlegd deze beurt\./.test(r.ticker) && r.pa === null, "tap after a move: \"Al een schip verlegd deze beurt.\"", r);
    await G(() => { const g = window.__colonistGame; g.sea.moved.delete(g.players[0].id); g._seaMovKey = null; });
    // 6. before the roll
    await G(() => { const g = window.__colonistGame; g.phase = "pre_roll"; g.render(); });
    ok(await why(open) === "notNow", "engine: not before the roll", await why(open));
    r = await tapEdge(open);
    ok(/^Ships move on your own turn, after the roll\.$/.test(r.flash) && /Schepen verleg je in je eigen beurt, na het gooien\./.test(r.ticker), "tap before the roll: \"Schepen verleg je in je eigen beurt, na het gooien.\"", r);
    await G(() => { const g = window.__colonistGame; g.phase = "main"; g.render(); });
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(`${fails ? "FAIL" : "PASS"} shipwhy-w69: ${checks - fails}/${checks} checks`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
