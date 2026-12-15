// w51 Roar Special (board id "double", leaderboard mode "big": two base sets, 38 land hexes, 3-6 players, 13 points).
//   node tests/big-w51.js PORT [SHOTS=dir]     (server: node tests/serve.mjs ROOT PORT)     ONLY=headless | ONLY=browser
// 1. the board, 200 seeds x random / balanced / beginner (makeBoard "classic-double"): 38 hexes in rows 3-4-5-6-5-6-5-4, 2 x the base terrain (2 deserts,
//    never side by side), 2 x the base 18 tokens (6/8 never touch; balanced: no equal or 2/12 neighbours), 15 harbours on the coast (5 x 3:1, 2 x each 2:1),
//    no two harbours on one corner, the robber on a desert, the land connected;
// 2. the variant: 3-6 players (2 refused), Rush too (w66; was Classic only), 13 points fixed, 38 cards per resource, 50 development cards (2 x 25), 7 / 5 / 20 pieces; the
//    other variants keep their answers (Island: 2 players, Rush, 10 points);
// 3. headless bot games, 3 / 4 / 6 players, the legacy loop and the bot host (every action through the engine's legality check): all finish at 13+,
//    no errors, never more pieces than the limits, the cards add up (bank + hands = 5 x 38);
// 4. the save: serializeState -> loadFromStorage gives the same board, bank size and variant;
// 5. the browser, 360x780 nl light and 412x923 en dark: the Home map card ("Roar Special", nl and en), Rush on (w66), 3-6 players, the sheet keeps
//    at least 2 bots; a game: the whole board on screen at Fit, no sideways scroll, the new texts >= 11.5 px, a corner spacing >= 40 px at full zoom; at 360:
//    a game with a person at the table to the end, the Past games entry (board "double", "Roar Special"), the review and each of its tabs; no page errors.
const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 9611, SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails += 1; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const BASE_NUMS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];

async function headless() {
  const M = await import("../src/sim/index.js");
  const C = await import("../src/sim/core/constants.js");
  // ── 1. the boards ──
  const bad = {}; const note = (why) => { bad[why] = (bad[why] || 0) + 1; };
  const numsWant = [...BASE_NUMS, ...BASE_NUMS].sort((a, b) => a - b).join();
  for (let seed = 1; seed <= 200; seed += 1) for (const map of ["random", "balanced", "beginner"]) {
    const B = M.makeBoard({ kind: "double", seed, players: 3 + (seed % 4), map });
    const G = B.geometry, H = G.hexes, nb = H.map(() => new Set());
    G.edges.forEach((e) => { if (e.hexIds.length === 2) { nb[e.hexIds[0]].add(e.hexIds[1]); nb[e.hexIds[1]].add(e.hexIds[0]); } });
    if (H.length !== 38) note("not 38 hexes");
    const rows = [...new Set(H.map((h) => h.r))].sort((a, b) => a - b).map((r) => H.filter((h) => h.r === r).length).join("-");
    if (rows !== "3-4-5-6-5-6-5-4") note("rows " + rows);
    const cnt = {}; H.forEach((h) => { cnt[h.resource] = (cnt[h.resource] || 0) + 1; });
    if (!same(cnt, { ...cnt, wood: 8, brick: 6, sheep: 8, wheat: 8, ore: 6, desert: 2 }) || Object.keys(cnt).length !== 6) note("terrain counts");
    if (H.filter((h) => h.number).map((h) => h.number).sort((a, b) => a - b).join() !== numsWant) note("tokens");
    if (H.some((h) => (h.resource === "desert") !== (h.number == null))) note("a desert with a token / land without");
    const des = H.filter((h) => h.resource === "desert"); if (nb[des[0].id].has(des[1].id)) note("deserts side by side");
    H.forEach((h) => nb[h.id].forEach((j) => {
      const a = h.number, b = H[j].number; if (!a || !b) return;
      if ([6, 8].includes(a) && [6, 8].includes(b)) note("6/8 side by side");
      if (map !== "random" && (a === b || ([2, 12].includes(a) && [2, 12].includes(b)))) note("balanced: equal or 2/12 neighbours");
    }));
    if (H[B.robber].resource !== "desert") note("robber not on a desert");
    const types = B.ports.map((p) => p.type).sort().join();
    if (B.ports.length !== 15 || types !== ["any", "any", "any", "any", "any", "brick", "brick", "ore", "ore", "sheep", "sheep", "wheat", "wheat", "wood", "wood"].join()) note("harbours " + types);
    const tip = new Set(H.filter((h) => H.filter((k) => k.r === h.r).length === 6 && !H.some((k) => k.r === h.r && Math.abs(k.center.x - G.centerX) > Math.abs(h.center.x - G.centerX) + 1)).map((h) => h.id));
    if (tip.size !== 4 || B.ports.some((p) => tip.has(G.edges[p.edgeId].hexIds[0]))) note("a harbour on a tip hex of a 6-wide row");
    const used = new Set(); B.ports.forEach((p) => { if (G.edges[p.edgeId].hexIds.length !== 1) note("harbour off the coast"); p.nodes.forEach((n) => { if (used.has(n)) note("two harbours on a corner"); used.add(n); }); });
    const seen = new Set([0]), st = [0]; while (st.length) { const i = st.pop(); nb[i].forEach((j) => { if (!seen.has(j)) { seen.add(j); st.push(j); } }); }
    if (seen.size !== 38) note("land not connected");
  }
  ok(!Object.keys(bad).length, "boards: 200 seeds x random / balanced / beginner: rows, terrain, tokens, deserts apart, 6/8 apart, 15 harbours (none on the 4 row tips), robber, connected", bad);
  { const a = M.makeBoard({ kind: "double", seed: 9, players: 4 }), b = M.makeBoard({ kind: "double", seed: 9, players: 4 });
    ok(same(a.hexes.map((h) => [h.resource, h.number]), b.hexes.map((h) => [h.resource, h.number])) && same(a.ports.map((p) => [p.edgeId, p.type]), b.ports.map((p) => [p.edgeId, p.type])), "boards: a seed deals the same board"); }
  let refused = false; try { M.makeBoard({ kind: "double", seed: 1, players: 2 }); } catch (_) { refused = true; }
  ok(refused, "boards: 2 players are refused");
  { // v2.0.51 a phone-sized fit once split a corner over a 0.1 px rounding boundary (no shared side, a harbour on an inland side)
    const split = []; for (let w = 300; w <= 1400; w += 1) for (const kind of ["classic-double", "classic"]) { const gg = M.makeBoard({ kind, seed: 1, players: 4, width: w, height: Math.round(w * 1.6) }).geometry; const n = gg.edges.filter((e) => e.hexIds.length === 2).length; if (n !== (kind === "classic" ? 42 : 92)) split.push([kind, w, n]); }
    ok(!split.length, "boards: every canvas width 300-1400 px joins all corners (92 shared sides on the Big board, 42 on the Island)", split.slice(0, 5)); }
  // ── 2. the variant ──
  const V = M.VARIANTS.double;
  ok(V && V.players[0] === 3 && V.players[1] === 6 && M.winPointsOf(V, { winPoints: 8 }) === 13 && V.bank === 2 * C.BANK_SIZE && M.rushOf(V), "variant: 3-6 players, 13 points whatever the setting, 38 cards a resource, Rush too (w66)");
  ok(same(V.devDeck, Object.fromEntries(Object.entries(C.DEV_DECK).map(([k, n]) => [k, 2 * n]))) && same(M.limitsOf(V), { road: 20, settlement: 7, city: 5 }), "variant: 2 x the development deck, 7 settlements / 5 cities / 20 roads", [V.devDeck, M.limitsOf(V)]);
  ok(!M.checkVariant("double", 2).ok && M.checkVariant("double", 3).ok && M.checkVariant("double", 6).ok && M.checkVariant("island", 2).ok, "variant: checkVariant (Big board 3-6, Island still 2)");
  ok(M.rushOf("island") && M.winPointsOf("island", { winPoints: 8 }) === 8 && same(M.limitsOf("island"), C.PIECE_LIMITS) && M.minPlayersOf("island") === 2, "variant: the Island keeps Rush, its own target and the base pieces");
  ok(M.variantLabel({ board: "double", mode: "classic" }, "nl") === "Roar Special" && M.variantLabel({ board: "double" }) === "Roar Special", "variant: the Past games label is the name Roar Special (nl and en)");

  // ── 3. bot games ──
  const { g, playGame, hostMode } = await import("./golden/lib.mjs");
  const H = g.constructor.labHelpers;
  const s = H.normalizeSettings({ board: "double", numBots: 1, mode: "rush", winPoints: 7 });
  ok(s.numBots === 2 && s.mode === "rush" && s.board === "double", "settings: the Big board seats 3 at least and keeps Rush (w66)", s);
  ok(H.normalizeSettings({ board: "island", numBots: 1, mode: "rush" }).numBots === 1 && H.normalizeSettings({ board: "island", numBots: 1, mode: "rush" }).mode === "rush", "settings: the Island keeps 2 players and Rush");
  const SEATS = { 3: ["expert", "superplus", "intermediate"], 4: ["master", "expert", "shark", "builder"], 6: ["expert", "intermediate", "simple", "trader", "grandmaster", "beginner"] };
  const out = {};
  for (const host of [false, true]) for (const n of [3, 4, 6]) for (let i = 0; i < 3; i += 1) {
    hostMode.on = host;
    let r = null, err = null;
    try { r = playGame({ id: "big", seed: 900 + n * 10 + i, seats: SEATS[n], board: "double", map: i === 1 ? "balanced" : "random", stopTurn: 400 }); } catch (e) { err = String(e.stack || e).split("\n").slice(0, 2).join(" | "); }
    const P = g.players, lim = P.every((p) => p.settlements.size <= 7 && p.cities.size <= 5 && p.roads.size <= 20);
    const cards = C.RESOURCES.every((k) => g.bank[k] + P.reduce((a, p) => a + p.resources[k], 0) === 38);
    const key = `${host ? "host" : "loop"} ${n}p`; (out[key] ||= []).push(r ? `${r.turns}r ${r.vp[r.winner]}vp` : "ERR");
    ok(!err && r && r.winner != null && r.vp[r.winner] >= 13 && lim && cards && g.geometry.hexes.length === 38, `bots: ${key} game ${i + 1} finishes at 13+, pieces within limits, the cards add up`, err || { vp: r?.vp, turns: r?.turns, lim, cards });
  }
  hostMode.on = false;
  console.log("BOT GAMES " + JSON.stringify(out));
  // ── 4. the save ──
  g.settings = H.normalizeSettings({ ...H.DEFAULT_SETTINGS, board: "double", numBots: 4 }); g.resetGame();
  const a = g.serializeState(), bankSize = g.bankSize, deck = g.devDeck.length;
  g.settings = H.normalizeSettings({ ...H.DEFAULT_SETTINGS, board: "island", numBots: 3 }); g.resetGame();
  const loaded = g.loadFromStorage(JSON.parse(JSON.stringify(a)));
  const b = g.serializeState();
  ok(loaded !== false && same(a.hexes, b.hexes) && same(a.ports, b.ports) && g.bankSize === 38 && bankSize === 38 && deck === 50 && g.variant?.id === "double" && g.winPoints === 13, "save: the Big board comes back (tiles, harbours, bank 38, 13 points)", { loaded, bankSize: g.bankSize, deck, v: g.variant?.id });
}

async function browser() {
  const { chromium } = require("playwright");
  const T = require("./tlib-human.js");
  const b = await chromium.launch();
  for (const [w, h, lang, pal] of [[360, 780, "nl", "light"], [412, 923, "en", "night"]]) {
    const tag = `${w} ${lang}`;
    const page0 = await T.newPage(b, { seed: 51, speed: 25, palette: pal, viewport: { width: w, height: h }, port });
    const { page } = page0;
    const G = (f, a) => page.evaluate(f, a);
    const shot = async (f) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); } };
    if (lang === "nl") { await G(() => { localStorage.setItem("colonist_lang", "nl"); sessionStorage.setItem("keep", "1"); }); await page.reload(); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(400); }
    const BIG = "Roar Special"; // a name, the same in both languages
    // ── Home ──
    const card = page.locator('.hm-quick [data-q="board:double"]');
    ok(await card.count() === 1 && (await card.innerText()).includes(BIG), `${tag} Home: the "${BIG}" card`, await card.innerText().catch(() => ""));
    await card.tap(); await sleep(200);
    const st = await G(() => JSON.parse(localStorage.getItem("colonist_last_settings") || "null"));
    ok(st?.board === "double" && st.mode === "classic", `${tag} Home: Big board saved, Classic`, st && { board: st.board, mode: st.mode });
    const q = await G(() => ({ rush: document.querySelector('[data-q="mode:rush"]')?.disabled, players: ["3", "4", "5", "6"].map((n) => document.querySelector(`[data-q="players:${n}"]`)?.disabled), note: document.querySelector('[data-q="mode:rush"] .hm-rwhy:not([hidden])')?.textContent || "", oneLine: (() => { const b = document.querySelector(".hm-qmap .hm-map-double b"); return b ? Math.round(b.getBoundingClientRect().height / parseFloat(getComputedStyle(b).lineHeight || "14")) : 0; })(), sub: document.querySelector(".hm-qmap .hm-map-double small")?.textContent || "" }));
    ok(q.rush === false && q.players.every((d) => !d) && q.note === "" && q.oneLine === 1 && /38/.test(q.sub), `${tag} Home: Rush on (w66, no "Classic only" note), 3-6 players on, the name on one line, 38 tiles · 13 pt`, q);
    const fonts = await G(() => [...document.querySelectorAll(".hm-map-double b, .hm-map-double small, .hm-rwhy:not([hidden])")].map((e) => parseFloat(getComputedStyle(e).fontSize)));
    ok(fonts.length >= 2 && fonts.every((f) => f >= 11.5), `${tag} Home: the new texts are 11.5 px or more`, fonts);
    ok(await G(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag} Home: no sideways scroll`);
    await page.locator('[data-q="players:6"]').tap(); await sleep(150);
    ok(await G(() => !document.querySelector('[data-q="board:double"]').disabled && document.querySelector('[data-q="board:lake"]').disabled), `${tag} Home: at 6 players the Big board stays on (Lake off)`);
    await page.locator('[data-q="players:4"]').tap(); await sleep(150);
    await shot(`picker-${w}-${lang}.png`);
    // ── the sheet ──
    await page.locator("[data-home=adjust]").tap(); await sleep(500);
    const sh = await G(() => { const vis = (() => { const c = document.querySelector(".sh-sheet")?.cloneNode(true); c?.querySelectorAll(".sr-only").forEach((e) => e.remove()); return c?.textContent || ""; })(); /* w51 maps: the map card spells its facts out for screen readers only; count what is on screen */ return { help: document.querySelector(".sh-sheet .sh-chips")?.textContent || "", rush: document.querySelector('.sh-sheet [data-set="mode:rush"]')?.disabled, why: document.querySelector('.sh-sheet [data-set="mode:rush"] small')?.textContent || "", n13: (vis.match(/13 (points|punten)/g) || []).length, n38: (vis.match(/38 (tiles|tegels)/g) || []).length }; });
    ok(sh.rush === false && /Build window|Bouwvenster/.test(sh.help) && sh.n13 === 1 && sh.n38 <= 1 && /^(Everyone at once|Iedereen tegelijk)$/.test(sh.why), `${tag} Sheet: Rush on (w66, "Everyone at once" as on the Island), the build-window chip, 13 points and 38 tiles said at most once (the card shows them as icons)`, sh);
    await page.locator('.sh-bots [data-bot="2"]').tap(); await sleep(300); // opens its picker: "play without this bot" is not offered at 3 players
    await page.locator('.sh-bots [data-bot="3"]').tap().catch(() => {}); await sleep(200);
    await G(() => { const s = JSON.parse(localStorage.getItem("colonist_last_settings")); return s.numBots; });
    await page.keyboard.press("Escape"); await sleep(200); await page.keyboard.press("Escape"); await sleep(400);
    await G(() => { const g = window.__colonistGame; const s = g.constructor.loadLastSettings(); s.numBots = 3; g.constructor.saveLastSettings(s); });
    // ── a game ──
    await G(() => window.__colonistGame.home?.render?.());
    await page.locator("[data-home=start]").tap();
    await page.waitForFunction(() => { const g = window.__colonistGame; return !g.onboardingHold && g.setupPhase; }, null, { timeout: 15000 });
    await sleep(900);
    const info = await G(() => { const g = window.__colonistGame; return { board: g.settings.board, n: g.geometry.hexes.length, ports: g.ports.length, wp: g.winPoints, bank: g.bankSize, deck: g.devDeck.length, players: g.players.length }; });
    ok(info.board === "double" && info.n === 38 && info.ports === 15 && info.wp === 13 && info.bank === 38 && info.deck === 50 && info.players === 4, `${tag} game: the Big board is dealt`, info);
    // w51 r3: on a phone the first set-up pick opens ~1.2x onto the ten richest corners (the end of the set-up refits); then Fit shows the whole land
    await page.waitForFunction(() => { const g = window.__colonistGame; return g.setupPhase && g.currentPlayer?.isHuman && g.setupAction === "settlement"; }, null, { timeout: 30000 }).catch(() => {}); await sleep(1000);
    const nudge = await G(() => { const g = window.__colonistGame, G2 = g.geometry, v = g.view, nodes = g._legalPlacementSpots().nodes, pip = (n) => (n ? 6 - Math.abs(7 - n) : 0);
      const sc = nodes.map((id) => G2.nodes[id].adjacentHexes.reduce((a, h) => a + pip(G2.hexes[h]?.number), 0)), cut = [...sc].sort((a, b) => b - a)[Math.min(9, sc.length - 1)];
      const F = g._freeVp(), off = nodes.filter((_, i) => sc[i] >= cut).map((id) => G2.nodes[id]).filter((n) => { const x = v.offsetX + n.x * v.scale, y = v.offsetY + n.y * v.scale; return x < F.l || x > F.l + F.W || y < F.t || y > F.t + F.H; }).length;
      return { k: +(v.scale / g._fitScale).toFixed(3), off, hint: !!document.getElementById("chipHint") }; });
    ok(nudge.k >= 0.99 && nudge.k <= 1.26 && (nudge.off === 0 || nudge.k < 1.01) && !nudge.hint, /* w66 at Fit the land is no longer pushed out from under the see-through tools: only a framed view keeps the lit corners clear */ `${tag} game: the set-up frames the lit corners (at most 1.25x, none off screen or under the tools), no chip hint`, nudge);
    await G(() => window.__colonistGame.fitView()); await sleep(200);
    const fit = await G(() => { const g = window.__colonistGame, v = g.view, cv = g.canvas.getBoundingClientRect(), k = cv.width / g.boardWidth;
      const hs = g.geometry.hexes.map((x) => ({ x: (x.center.x * v.scale + v.offsetX) * k, y: (x.center.y * v.scale + v.offsetY) * k })), r = g.geometry.hexSize * v.scale * k;
      return { l: Math.min(...hs.map((p) => p.x)) - r, r: Math.max(...hs.map((p) => p.x)) + r, t: Math.min(...hs.map((p) => p.y)) - r, b: Math.max(...hs.map((p) => p.y)) + r, w: cv.width, h: cv.height,
        corner: r, cornerMax: g.geometry.hexSize * g._maxScale() * k, sx: document.documentElement.scrollWidth - innerWidth }; });
    ok(fit.l >= -2 && fit.r <= fit.w + 2 && fit.t >= -2 && fit.b <= fit.h + 2 && fit.sx <= 1, `${tag} game: the whole land is on screen at Fit, no sideways scroll`, fit);
    ok(fit.cornerMax >= 40, `${tag} game: corners at least 40 px apart at full zoom (${fit.corner.toFixed(1)} px at Fit, ${fit.cornerMax.toFixed(1)} px zoomed)`, fit);
    await shot(`setup-${w}-${lang}.png`);
    if (w === 360) {
      await G(T.humanStepFn);
      let t0 = Date.now(), tags = {}, mid = false;
      for (let i = 0; i < 8000 && Date.now() - t0 < 420000; i += 1) {
        const r = await G(() => window.__humanStep()); tags[r] = (tags[r] || 0) + 1;
        if (!mid && await G(() => !window.__colonistGame.setupPhase && window.__colonistGame.turn >= 8)) { mid = true; await shot(`mid-${w}-${lang}.png`); }
        if (r === "over") break;
        await sleep(r === "wait" ? 40 : 15);
      }
      const fin = await G(() => { const g = window.__colonistGame; return { over: !!g.winner, turn: g.turn, vp: g.players.map((p) => p.victoryPoints) }; });
      ok(fin.over && Math.max(...fin.vp) >= 13, `${tag} game: a game with a person at the table plays to 13 (${JSON.stringify(fin.vp)} after ${fin.turn} rounds)`, tags);
      await sleep(7000); await shot(`end-${w}-${lang}.png`);
      const meta = await G(async () => { const g = window.__colonistGame; await g.histArchive(); await g.hist.open(); const m = g.hist.metas.find((x) => x.id === g.stats.id); return m ? { id: m.id, board: m.board, pts: m.pts } : null; });
      ok(meta?.board === "double" && meta.pts === 13, `${tag} Past games: the entry keeps the Big board`, meta);
      const rev = await G(async () => { const g = window.__colonistGame; try { g._rvOpenReview(g.players.findIndex((p) => p.isHuman)); } catch (e) { return "ERR " + e.message; } await new Promise((r) => setTimeout(r, 1500)); return { open: !!document.querySelector(".rv"), recs: g._rv?.recs?.length || 0 }; });
      ok(rev && rev.open && rev.recs > 0, `${tag} review: opens`, rev);
      const tabs = await G(() => [...document.querySelectorAll(".rv [data-rvt]")].map((b) => b.dataset.rvt).filter((k, i, a) => a.indexOf(k) === i));
      for (const t of tabs) {
        await G((k) => document.querySelector(`.rv [data-rvt="${k}"]`)?.click(), t); await sleep(1200);
        const r = await G(() => ({ err: !!document.querySelector(".rv .rv-err"), sx: document.documentElement.scrollWidth - innerWidth, txt: (document.querySelector(".rv .rv-scroll")?.innerText || "").length }));
        ok(!r.err && r.sx <= 1 && r.txt > 20, `${tag} review: the "${t}" tab shows, no sideways scroll`, r);
        await shot(`review-${t}-${w}-${lang}.png`);
      }
      await G(() => window.__colonistGame._rvCloseReview?.(true));
      const hl = await G(async () => { const g = window.__colonistGame; g.histOpen?.(); await new Promise((r) => setTimeout(r, 900)); return document.querySelector(".hs-list")?.innerText || ""; });
      ok(hl.includes(BIG), `${tag} Past games: the row says "${BIG}"`, hl.slice(0, 160));
      await shot(`history-${w}-${lang}.png`);
    }
    const errs = page0.errors.filter((e) => !/azurewebsites\.net|net::ERR_FAILED/.test(e)); // the AI recap's server is outside this sandbox (CORS / no network): not a page error
    ok(!errs.length, `${tag}: no page errors`, errs.slice(0, 3));
    await page0.ctx.close();
  }
  await b.close();
}

(async () => {
  if (process.env.ONLY !== "browser") await headless();
  if (process.env.ONLY !== "headless") await browser();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
