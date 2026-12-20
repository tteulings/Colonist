// w77 Roar Special (board "double") on a phone: "the board is still cut off at the bottom and top on the S24, and the harbours are not placed right".
//   node tests/roarfit-w77.js PORT      (server: node tests/serve.mjs ROOT PORT)     ONLY=headless | ONLY=browser
// 1. headless, 300 seeds: the 15 harbours are spread along the 44-side coast like the base island's (consecutive harbours 2-4 sides apart along the
//    coast; they were every 2nd side at both ends and 9 sides apart down both long flanks), never on a tip hex of a 6-wide row, never two on one
//    corner, a seed deals the same; the drawn harbour (art-util harbourBadges) sits on the rules' harbour edge: its piers end on that edge's two
//    corners, both corners carry the harbour's rate in the rules (node.ports), the edge is coast, and the pill lies out at sea (outward of the edge);
// 2. the browser, 360 x 780 / 740 / 700 (a S24: 780 screen, ~700-740 visible in Chrome) and 412 x 915 (Pixel 9), a Roar Special game at the
//    first set-up pick (after the set-up opening has settled) and at Fit: every land hex corner and every harbour pill lies inside the board's
//    visible area (below the HUD, at least 8 px of sea above the hand's cards, inside the screen sides); the Classic island at 360 x 700 too.
const port = +process.argv[2] || 9172, ONLY = process.env.ONLY || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };

async function headless() {
  const { makeBoard } = await import("../src/sim/rules/boards.js");
  const { harbourBadges } = await import("../src/themes/art-util.js");
  const bad = {}; const note = (k, s) => { (bad[k] ||= []).length < 4 && bad[k].push(s); };
  const gapsSeen = new Set();
  for (let seed = 1; seed <= 300; seed += 1) {
    const B = makeBoard({ kind: "classic-double", seed, players: 4 }), G = B.geometry;
    // the coast as a ring of sides (each coast corner has two coast sides)
    const coast = G.edges.filter((e) => e.hexIds.length === 1), at = new Map();
    coast.forEach((e) => e.nodes.forEach((n) => { if (!at.has(n)) at.set(n, []); at.get(n).push(e); }));
    const ring = [coast[0]], seen = new Set([coast[0].id]); let node = coast[0].nodes[1];
    while (ring.length < coast.length) { const nx = at.get(node).find((e) => !seen.has(e.id)); if (!nx) break; ring.push(nx); seen.add(nx.id); node = nx.nodes[0] === node ? nx.nodes[1] : nx.nodes[0]; }
    if (ring.length !== 44) note("coast", `seed ${seed}: ${ring.length} sides`);
    const pos = new Map(ring.map((e, i) => [e.id, i]));
    const idx = B.ports.map((p) => pos.get(p.edgeId)).sort((a, b) => a - b);
    const gaps = idx.map((v, i) => (idx[(i + 1) % idx.length] - v + ring.length) % ring.length);
    gaps.forEach((g) => gapsSeen.add(g));
    if (Math.max(...gaps) > 4 || Math.min(...gaps) < 2) note("spread", `seed ${seed}: gaps ${gaps.join(",")}`);
    // the tips of the 6-wide rows
    let cx = 0; G.hexes.forEach((h) => { cx += h.center.x; }); cx /= G.hexes.length;
    const far = Math.max(...G.hexes.map((h) => Math.abs(h.center.x - cx))) - G.hexSize * 0.5;
    const used = new Set();
    B.ports.forEach((p) => {
      const e = G.edges[p.edgeId];
      if (e.hexIds.length !== 1) note("coast", `seed ${seed}: harbour on an inland side`);
      if (Math.abs(G.hexes[e.hexIds[0]].center.x - cx) >= far) note("tip", `seed ${seed}: harbour on a row tip`);
      p.nodes.forEach((n) => { if (used.has(n)) note("corner", `seed ${seed}: two harbours on corner ${n}`); used.add(n); });
      if (p.nodes.join() !== e.nodes.join()) note("rules", `seed ${seed}: port nodes ${p.nodes} != edge nodes ${e.nodes}`);
    });
    // every corner's harbour rate in the rules comes from exactly the harbours dealt
    G.nodes.forEach((n) => { const want = B.ports.filter((p) => p.nodes.includes(n.id)).map((p) => p.type).sort().join(); if (n.ports.slice().sort().join() !== want) note("rules", `seed ${seed}: corner ${n.id} rates ${n.ports} != ${want}`); });
    // the drawn pills: on the rules' edge, out at sea
    const q = harbourBadges({ geometry: G, ports: B.ports, isMobileLayout: true }, 1.38);
    if (q.length !== B.ports.length) note("draw", `seed ${seed}: ${q.length} pills for ${B.ports.length} harbours`);
    q.forEach((b, i) => {
      const e = G.edges[B.ports[i].edgeId];
      if ([b.a.id, b.b.id].sort().join() !== [...e.nodes].sort().join()) note("draw", `seed ${seed}: pill ${i} drawn on corners ${b.a.id},${b.b.id}, rules edge ${e.nodes}`);
      const u = G.hexSize / 100, hc = G.hexes[e.hexIds[0]].center, m = { x: (G.nodes[e.nodes[0]].x + G.nodes[e.nodes[1]].x) / 2, y: (G.nodes[e.nodes[0]].y + G.nodes[e.nodes[1]].y) / 2 };
      const px = G.centerX + b.x * u, py = G.centerY + b.y * u, out = (px - m.x) * (m.x - hc.x) + (py - m.y) * (m.y - hc.y);
      if (!(out > 0)) note("draw", `seed ${seed}: pill ${i} not out at sea`);
      if (G.hexes.some((h) => h.resource !== "sea" && Math.hypot(h.center.x - px, h.center.y - py) < G.hexSize * 0.86)) note("draw", `seed ${seed}: pill ${i} over land`);
    });
    const B2 = makeBoard({ kind: "classic-double", seed, players: 4 });
    if (JSON.stringify(B2.ports.map((p) => [p.edgeId, p.type])) !== JSON.stringify(B.ports.map((p) => [p.edgeId, p.type]))) note("seed", `seed ${seed}: dealt differently twice`);
  }
  ok(!bad.spread && !bad.coast, `harbours: 300 seeds, consecutive harbours 2-4 coast sides apart (seen ${[...gapsSeen].sort((a, b) => a - b).join(",")}), on the 44-side coast`, bad.spread || bad.coast || "");
  ok(!bad.tip && !bad.corner, "harbours: none on a tip hex of a 6-wide row, never two on one corner", [bad.tip, bad.corner].filter(Boolean));
  ok(!bad.rules && !bad.draw, "harbours: drawn on the rules' harbour edge (piers on its two corners, both corners carry the rate), the pill out at sea", [bad.rules, bad.draw].filter(Boolean));
  ok(!bad.seed, "harbours: a seed deals the same", bad.seed || "");
}

async function browser() {
  const path = require("path"), fs = require("fs");
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const b = await chromium.launch();
  const runs = [["double", 360, 780, "nl", "light", 51], ["double", 360, 740, "nl", "light", 1], ["double", 360, 700, "nl", "light", 1], ["double", 360, 700, "en", "light", 4], ["double", 412, 915, "en", "night", 51], ["island", 360, 700, "nl", "light", 1]];
  for (const [board, w, h, lang, pal, seed] of runs) {
    const tag = `${board} ${w}x${h} ${lang} seed ${seed}`;
    const { page, errors, ctx } = await T.newPage(b, { seed, speed: 25, palette: pal, viewport: { width: w, height: h }, port });
    const G = (f, a) => page.evaluate(f, a);
    if (lang === "nl") { await G(() => { localStorage.setItem("colonist_lang", "nl"); sessionStorage.setItem("keep", "1"); }); await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(300); }
    await page.locator(`.hm-quick [data-q="board:${board}"]`).tap(); await sleep(200);
    await page.locator("[data-home=start]").tap();
    await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
    await page.waitForFunction(() => { const g = window.__colonistGame; return g.setupPhase && g.currentPlayer?.isHuman && g.setupAction === "settlement"; }, null, { timeout: 30000 }).catch(() => {});
    await sleep(2500); // (the set-up opening, if any, has settled)
    const measure = () => G(() => {
      const g = window.__colonistGame, v = g.view, cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth, G2 = g.geometry, hs = G2.hexSize;
      const S = (x, y) => ({ x: cv.left + (x * v.scale + v.offsetX) * k, y: cv.top + (y * v.scale + v.offsetY) * k });
      const pts = [];
      G2.hexes.filter((x) => x.resource !== "sea").forEach((x) => { for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; pts.push(S(x.center.x + hs * Math.cos(a), x.center.y + hs * Math.sin(a))); } });
      g._labelRects(v).forEach((r) => { pts.push({ x: cv.left + r.l * k, y: cv.top + r.t * k }); pts.push({ x: cv.left + r.r * k, y: cv.top + r.b * k }); });
      const cards = [...document.querySelectorAll("#resourceCardStrip .card")].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 8);
      const area = { t: cv.top, b: Math.min(cv.bottom, ...cards.map((r) => r.top)), l: 0, r: innerWidth };
      const box = { t: Math.min(...pts.map((p) => p.y)), b: Math.max(...pts.map((p) => p.y)), l: Math.min(...pts.map((p) => p.x)), r: Math.max(...pts.map((p) => p.x)) };
      const r1 = (o) => Object.fromEntries(Object.entries(o).map(([a, x]) => [a, Math.round(x)]));
      return { box: r1(box), area: r1(area), k: +(v.scale / g._fitScale).toFixed(3), inside: box.t >= area.t - 0.5 && box.b <= area.b - 8 && box.l >= area.l - 0.5 && box.r <= area.r + 0.5 };
    });
    const s = await measure();
    ok(s.inside, `${tag}: at the first set-up pick the whole island (land and harbour pills) is inside the visible board area`, s);
    await G(() => window.__colonistGame.fitView()); await sleep(300);
    const f = await measure();
    ok(f.inside, `${tag}: at Fit the whole island (land and harbour pills) is inside the visible board area`, f);
    ok(!errors.length, `${tag}: no page errors`, errors.slice(0, 3));
    await ctx.close();
  }
  await b.close();
}

(async () => {
  if (ONLY !== "browser") await headless();
  if (ONLY !== "headless") await browser();
  console.log(fails ? `${fails} FAILED` : "ALL OK");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
