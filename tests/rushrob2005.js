// v2.00.6 Rush robber / steal flow on a phone: placing the robber and choosing whom to rob must work every time.
//   node tests/rushrob2005.js [ROOT] [PORT]     (serves ROOT itself; defaults: the repo, 9871)   SHOTS=dir for screenshots, N=20 forced 7s per table size
//  Causes covered (1, 3 and 4 reproduced on v2.00.5; 2 is hardening: headless Chromium still delivered that click, an Android phone may not):
//   1. a queued bot offer card sat on the lower third of the victim buttons (and its tick / cross could take the tap)
//   2. a click needs the same node at finger-down and finger-up: a picker redrawn in between could lose the tap (victims now act on pointerup, matched by player)
//   3. the 7's robber clock (30 s from the 7) kept running under the picker: picking a tile at 3 s left meant auto-robbing the first victim about 2 s later (1.8 s measured)
//   4. no clock where the choice is made (only in the banner far above); the picker was rebuilt whenever a victim's hand changed; a stale victim tap did nothing at all
//  Checks, at 412x923 touch (dsf 2.6), Rush, 4 and 6 players, Medium bots:
//   - N forced 7s with 1 / 2 / 3 victims: tap the tile, the picker is there, every victim button is >= 44 px and nothing covers it (also with 2 offer cards queued), a tap on a victim robs exactly that player once
//   - redraws + a victim's hand changing while the picker is open: the buttons stay the same DOM nodes, nothing is rebuilt for a clock tick; a redraw between down and up still robs
//   - the clock: topped up to 20 s by the tile tap, held under a finger, shown in the picker, and when it really runs out the robber is placed and a victim is robbed
//   - 1 victim: Rob now (>= 44 px) and the 2.8 s settle; Confirm builds "Always": tap victim, Place; a victim whose cards are gone says so and the list updates
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..")), PORT = +process.argv[3] || 9871;
const SH = process.env.SHOTS || "", N = +(process.env.N || 20);
const mime = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".mjs": "application/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const server = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; fs.readFile(path.join(ROOT, u), (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": mime[path.extname(u)] || "application/octet-stream", "Cache-Control": "no-store" }); r.end(d); }); });

async function open(browser, { six, confirm, lang = "en", palette = "light", dsf = 2.6 }) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 923 }, deviceScaleFactor: dsf, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
  await page.addInitScript(({ lang, palette, confirm }) => {
    if (!sessionStorage.getItem("i")) { sessionStorage.setItem("i", "1"); localStorage.clear(); }
    localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1");
    localStorage.setItem("colonist.theme", "A"); localStorage.setItem("colonist.palette", palette); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_lang", lang); localStorage.setItem("colonist.chipHint", "1");
    if (confirm) localStorage.setItem("colonist.confirmMode", confirm);
    let a = 4242; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, { lang, palette, confirm });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(500);
  await page.evaluate(({ six }) => window.__colonistGame.startNewGame({ mode: "rush", numBots: six ? 5 : 3, botStyleMode: "all", allPreset: "intermediate", rushInterval: 15 }), { six }); await sleep(800);
  await page.evaluate(async () => { const g = window.__colonistGame; const t0 = Date.now(); while (g.setupPhase && Date.now() - t0 < 90000) { const p = g.players[g.setupQueue[g.setupStep]];
    if (p && p.isHuman) { if (g.setupAction === "settlement") g._commitSetup(p, { type: "settlement", id: g.getBestInitialSettlementNode(p) }); else if (g.setupAction === "road") g._commitSetup(p, { type: "road", id: g.geometry.edges.find((e) => e.owner == null && e.nodes.includes(g.lastSetupNodeId)).id }); }
    await new Promise((r) => setTimeout(r, 100)); } });
  await sleep(800); await page.evaluate(() => { const g = window.__colonistGame; g.onboarding?.closeTips?.(); g._hideTip?.(); });
  await page.evaluate(() => { window.__mut = 0; new MutationObserver((m) => { window.__mut += m.filter((x) => !x.target.classList?.contains("steal-t")).length; }).observe(document.querySelector("#dockPicker"), { childList: true, subtree: true });
    window.__steals = []; const g = window.__colonistGame, o = g._doSteal.bind(g); g._doSteal = (thief, v) => { if (thief.isHuman) window.__steals.push(v); return o(thief, v); }; });
  return { ctx, page, errors };
}

/** In-page: a 7 for the human (mover), the robber stage open, a tile touching exactly k robbable bots. */
const STAGE = ({ k, skip }) => {
  const g = window.__colonistGame, me = g._me(), r = g.rush;
  if (r.seven) g._rushEndSeven();
  g.rush.offers = []; g._lastOffersKey = null;
  const bots = g.players.filter((p) => p !== me), R = ["wood", "brick", "sheep", "wheat", "ore"];
  bots.forEach((p, i) => R.forEach((x, j) => { p.resources[x] = (i + j) % 3 === 0 ? 0 : 1; })); bots.forEach((p) => { if (!R.some((x) => p.resources[x])) p.resources.wood = 2; });
  R.forEach((x) => { me.resources[x] = 0; }); me.resources.wood = 1; me.resources.brick = 1; me.resources.ore = 1;
  let pick = null;
  const owners = (hx) => [...new Set(hx.nodes.map((n) => g.geometry.nodes[n].owner).filter((o) => o != null && o !== me.id))];
  for (const hx of g.geometry.hexes) { if (hx.id === g.robberHexId || (skip || []).includes(hx.id) || hx.resource === "sea" || hx.nodes.some((n) => g.geometry.nodes[n].owner === me.id)) continue; if (owners(hx).length === k) { pick = hx; break; } }
  if (!pick) for (const hx of g.geometry.hexes) {
    if (hx.id === g.robberHexId || (skip || []).includes(hx.id) || hx.resource === "sea" || hx.resource === "desert" || hx.nodes.some((n) => g.geometry.nodes[n].owner === me.id)) continue;
    pick = hx; hx.nodes.forEach((n) => { g.geometry.nodes[n].owner = null; g.geometry.nodes[n].structure = null; });
    bots.slice(0, k).forEach((b, i) => { const nd = g.geometry.nodes[hx.nodes[(i * 2) % 6]]; nd.owner = b.id; nd.structure = "settlement"; });
    break;
  }
  r.robberIdx = Math.max(0, r.robberOrder.indexOf(me.id));
  g._rushBeginSeven();
  return { hexId: pick.id, victims: g._stealVictims(pick.id, me), stage: r.seven?.stage, pa: g.pendingAction, left: r.seven?.leftMs };
};
const TILEXY = (hexId) => { const g = window.__colonistGame, h = g.geometry.hexes[hexId], s = g.worldToScreen(h.center.x, h.center.y), rect = g.canvas.getBoundingClientRect(); return { x: rect.left + s.x * rect.width / g.boardWidth, y: rect.top + s.y * rect.height / g.boardHeight }; };
const SNAP = () => { const g = window.__colonistGame, t = document.querySelector("#dockPicker"); const tr = t?.getBoundingClientRect();
  const bs = t ? [...t.querySelectorAll("button")].map((b) => { const r = b.getBoundingClientRect(), id = b.dataset.victim ?? b.dataset.steal;
    // nothing but the button itself (or inside it) is at its centre and at its bottom edge (an offer card used to sit there)
    const probe = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && b.contains(e); };
    return { id: id != null ? +id : null, kind: b.dataset.victim != null ? "victim" : b.dataset.steal != null ? "steal" : Object.keys(b.dataset)[0], x: r.left, y: r.top, w: r.width, h: r.height,
      clear: probe(r.left + r.width / 2, r.top + r.height / 2) && probe(r.left + r.width / 2, r.bottom - 5) && probe(r.left + 6, r.bottom - 5) && probe(r.right - 6, r.bottom - 5) }; }) : [];
  const q = document.querySelector("#dockPicker .steal-t");
  return { mode: t && !t.hidden ? t.dataset.mode : null, bs, trayTop: tr?.top ?? null, left: g.rush.seven?.leftMs ?? null, pa: g.pendingAction, vo: g.robberVictimOptions || [], cb: g.confirmBuild && { ...g.confirmBuild }, robber: g.robberHexId, seven: !!g.rush.seven,
    countdown: q && !q.hidden ? q.textContent : null, offersHidden: getComputedStyle(document.querySelector("#rushOffers")).visibility === "hidden", mut: window.__mut,
    hand: g.players.map((p) => Object.values(p.resources).reduce((a, b) => a + b, 0)) }; };
const tapAt = (page, x, y) => page.touchscreen.tap(x, y);
const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
const waitEnd = async (page, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(() => !window.__colonistGame.rush.seven && !window.__colonistGame.robberVictimOptions?.length)) return true; await sleep(100); } return false; };
const OFFERS = () => { const g = window.__colonistGame, me = g._me(); me.resources.brick = 2; me.resources.ore = 2; g.players[1].resources.wood = 3; g.players[2].resources.wood = 3;
  g.rush.offers.push({ id: 901, fromId: 1, give: { wood: 1 }, want: { brick: 1 }, armed: true, expiresAt: g.rush.clockMs + 9000 }, { id: 902, fromId: 2, give: { wood: 1 }, want: { ore: 1 }, armed: true, expiresAt: g.rush.clockMs + 9000 }); g._lastOffersKey = null; g.render(); };

async function suite(browser, six, confirm) {
  const tag = `${six ? 6 : 4}p${confirm ? " confirm=" + confirm : ""}`;
  const { ctx, page, errors } = await open(browser, { six, confirm });
  const G = (f, a) => page.evaluate(f, a);
  // ── A: N forced 7s, 1 / 2 / 3 victims, picker every time, every victim button usable
  const shown = { 1: 0, 2: 0, 3: 0 }, tot = { 1: 0, 2: 0, 3: 0 }; let sizeBad = [], coverBad = [], wrong = [], tileCovered = [];
  const skip = [];
  for (let i = 0; i < N; i++) {
    const want = [2, 3, 1][i % 3];
    const st = await G(STAGE, { k: want, skip });
    const k = st.victims.length; tot[k] = (tot[k] || 0) + 1;
    if (st.stage !== "robber" || st.pa !== "robber") { wrong.push(`#${i}: stage ${st.stage}`); await G(() => { const g = window.__colonistGame; try { g._rushAutoFinishHumanRobber(g._me()); g._rushEndSeven?.(); } catch (_) {} }); continue; }
    await sleep(500);
    if (i % 4 === 3) await G(OFFERS); // queued bot offers: they used to sit on the victim buttons
    const p = await G(TILEXY, st.hexId); await tapAt(page, p.x, p.y); await sleep(750);
    let s = await G(SNAP);
    const victimBtns = s.bs.filter((b) => b.kind === "victim");
    if (k >= 2) {
      if (s.mode === "robber" && victimBtns.length === k) shown[k]++; else wrong.push(`#${i} k=${k}: mode ${s.mode}, ${victimBtns.length} buttons`);
      victimBtns.forEach((b) => { if (b.w < 44 || b.h < 44) sizeBad.push(`#${i} ${b.w}x${b.h}`); if (!b.clear) coverBad.push(`#${i} victim ${b.id}`); });
      const t2 = await G(TILEXY, st.hexId); if (t2.y > s.trayTop - 4) tileCovered.push(`#${i}`);
      if (i % 4 === 3 && !s.offersHidden) coverBad.push(`#${i} offers not hidden`);
      // pick the one that is not first, to prove it is that one that is robbed
      const pickB = victimBtns[victimBtns.length - 1];
      await G(() => { window.__steals = []; });
      await tapAt(page, ...mid(pickB));
      if (confirm === "always") { await sleep(300); const pl = (await G(SNAP)).bs.find((b) => b.kind === "robNow"); if (pl) await tapAt(page, ...mid(pl)); }
      const ended = await waitEnd(page);
      const z = await G(SNAP), stl = await G(() => window.__steals);
      if (!(ended && z.robber === st.hexId && stl.length === 1 && stl[0] === pickB.id && !z.offersHidden)) wrong.push(`#${i} k=${k}: ended ${ended}, robber ${z.robber}/${st.hexId}, steals ${JSON.stringify(stl)} want ${pickB.id}, offers back ${!z.offersHidden}`);
    } else if (k === 1) {
      const rob = s.bs.find((b) => b.kind === "robNow");
      if (s.mode === "robber" && rob && rob.w >= 44 && rob.h >= 44 && rob.clear) shown[1]++; else wrong.push(`#${i} k=1: ${s.mode} ${JSON.stringify(rob)}`);
      await G(() => { window.__steals = []; }); await tapAt(page, ...mid(rob)); const ended = await waitEnd(page); const z = await G(SNAP), stl = await G(() => window.__steals);
      if (!(ended && z.robber === st.hexId && stl.length === 1 && stl[0] === st.victims[0])) wrong.push(`#${i} k=1: Rob now did not rob (ended ${ended}, steals ${JSON.stringify(stl)})`);
    }
    skip.push(st.hexId); if (skip.length > 3) skip.shift();
  }
  ok(wrong.length === 0, `${tag}: ${N} forced 7s: picker shows every time and a tap on a victim robs that player once`, wrong.slice(0, 4).join(" | ") || `1 victim ${shown[1]}/${tot[1]}, 2 ${shown[2]}/${tot[2]}, 3 ${shown[3]}/${tot[3]}`);
  ok(tot[1] > 0 && tot[2] > 0 && tot[3] > 0, `${tag}: 1, 2 and 3 victims were all covered`, JSON.stringify(tot));
  ok(sizeBad.length === 0, `${tag}: every victim button is at least 44 x 44 px`, sizeBad.slice(0, 3).join(" "));
  ok(coverBad.length === 0, `${tag}: nothing covers a victim button (centre and bottom edge hit the button), offers wait while the picker is open`, coverBad.slice(0, 3).join(" | "));
  ok(tileCovered.length === 0, `${tag}: the tapped tile stays above the picker`, tileCovered.join(","));

  // ── B: redraws and a changing victim hand while the picker is open; a redraw between finger-down and finger-up
  {
    const st = await G(STAGE, { k: 3, skip }); await sleep(500);
    const p = await G(TILEXY, st.hexId); await tapAt(page, p.x, p.y); await sleep(750);
    await G(() => { const t = document.querySelector("#dockPicker"); window.__nodes = [...t.querySelectorAll("button")]; window.__mut = 0; });
    // 2.5 s: render() every 50 ms, bots' cards change twice (a public gain: the "known" chips change)
    await G(() => { const g = window.__colonistGame; window.__iv = setInterval(() => g.render(), 50); setTimeout(() => { g.takeFromBank?.(g.players[1], "ore", 1); g.players[2].resources.sheep += 1; g.render(); }, 600); setTimeout(() => { g.players[3].resources.wood += 1; g.render(); }, 1300); });
    await sleep(2500); await G(() => clearInterval(window.__iv));
    const same = await G(() => { const t = document.querySelector("#dockPicker"); const now = [...t.querySelectorAll("button")]; return now.length === window.__nodes.length && now.every((b, i) => b === window.__nodes[i]); });
    const z = await G(SNAP);
    ok(same, `${tag}: renders and changing victim hands update the picker in place (the same button nodes)`, same ? "" : "buttons were replaced");
    ok(z.mode === "robber" && z.bs.filter((b) => b.kind === "victim").length === 3 && !(await G(() => window.__colonistGame.rush.seven?.leftMs === undefined)), `${tag}: the picker is still open with 3 victims`, z.mode);
    // finger down, a redraw (the hand of the victim changes) while it is down, finger up: the tap still counts
    const cdp = await ctx.newCDPSession(page); const b2 = (await G(SNAP)).bs.filter((b) => b.kind === "victim")[1]; if (!b2) { ok(false, `${tag}: a victim button is there to press`); await cdp.detach(); await ctx.close(); return errors; } const [bx, by] = mid(b2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: bx, y: by }] }); await sleep(120);
    await G((id) => { const g = window.__colonistGame; g.players[id].resources.brick += 1; g.render(); const t = document.querySelector("#dockPicker"); t.__key = null; g.render(); }, b2.id);
    await sleep(80);
    await G(() => { window.__steals = []; });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    if (confirm === "always") { await sleep(300); const pl = (await G(SNAP)).bs.find((b) => b.kind === "robNow"); if (pl) await tapAt(page, ...mid(pl)); }
    const ended = await waitEnd(page, 2500); const z2 = await G(SNAP), stl2 = await G(() => window.__steals);
    ok(ended && z2.robber === st.hexId && stl2.length === 1 && stl2[0] === b2.id, `${tag}: a redraw between finger-down and finger-up does not lose the tap (robbed exactly the pressed player once)`, `ended ${ended}, robber ${z2.robber}/${st.hexId}, steals ${JSON.stringify(stl2)} want ${b2.id}`);
    await cdp.detach();
  }

  // ── C: the clock
  {
    const st = await G(STAGE, { k: 2, skip }); await sleep(500);
    await G(() => { window.__colonistGame.rush.seven.leftMs = 3000; }); // the 7 started long ago: 3 s left
    const p = await G(TILEXY, st.hexId); await tapAt(page, p.x, p.y); await sleep(700);
    const s = await G(SNAP);
    ok(s.left >= 18000 && s.mode === "robber", `${tag}: picking a tile tops the robber clock up (3 s -> about 20 s)`, Math.round(s.left));
    ok(/^0:(1\d|20)$/.test(s.countdown || ""), `${tag}: the picker shows the time left, 0:xx`, s.countdown);
    await G(() => { window.__mut = 0; }); await sleep(2600);
    const s2 = await G(SNAP);
    ok(s2.mode === "robber" && s2.mut === 0 && s2.countdown !== s.countdown, `${tag}: the countdown ticks inside the picker without a redraw of it`, `${s.countdown} -> ${s2.countdown}, mutations ${s2.mut}`);
    // held under a finger: the clock stands still
    const cdp = await ctx.newCDPSession(page); const b = s2.bs.find((x) => x.kind === "victim"); const [bx, by] = mid(b);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: bx, y: by }] }); const l0 = (await G(SNAP)).left; await sleep(2200); const l1 = (await G(SNAP)).left;
    ok(Math.abs(l1 - l0) < 400, `${tag}: a finger on a victim button holds the clock`, `${Math.round(l0)} -> ${Math.round(l1)}`);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await waitEnd(page, 2500); await cdp.detach();
    // really up: robber placed, a victim robbed (once), the game goes on
    const st2 = await G(STAGE, { k: 3, skip }); await sleep(400);
    const p2 = await G(TILEXY, st2.hexId); await tapAt(page, p2.x, p2.y); await sleep(600);
    const pre = (await G(SNAP)).hand;
    // the bots play on in the same moment: the table is held as soon as the 7 is over, or a bot's new road counts as cards lost to the robber
    await G(() => { const g = window.__colonistGame, t = setInterval(() => { if (!g.rush?.seven) { g.uiPaused = true; clearInterval(t); } }, 4); window.__steals = []; g.rush.seven.leftMs = 700; });
    const ended = await waitEnd(page, 3500); const z = await G(SNAP); await G(() => { window.__colonistGame.uiPaused = false; });
    const lost = st2.victims.reduce((n, v) => n + (pre[v] - z.hand[v]), 0);
    const steals = await G(() => window.__steals.length);
    ok(ended && z.robber === st2.hexId && lost === 1 && steals === 1, `${tag}: when the clock really runs out the chosen tile gets the robber and one victim is robbed`, `ended ${ended}, robber ${z.robber}/${st2.hexId}, cards lost ${lost}, steals ${steals}`);
    // a seven with no tile chosen at all: time up places it for the player
    const st3 = await G(STAGE, { k: 2, skip }); await G(() => { window.__colonistGame.rush.seven.leftMs = 600; });
    const e3 = await waitEnd(page, 3500); const z3 = await G(SNAP);
    ok(e3 && z3.robber !== st3.hexId + 9999 && z3.pa !== "robber", `${tag}: no tile chosen and time up: the robber is placed for the player and the table goes on`, `ended ${e3}`);
  }

  // ── D: the victim list changes under the finger (cards gone)
  {
    const st = await G(STAGE, { k: 3, skip }); await sleep(500);
    const p = await G(TILEXY, st.hexId); await tapAt(page, p.x, p.y); await sleep(700);
    const s = await G(SNAP); const vb = s.bs.filter((b) => b.kind === "victim"); const gone = vb[0];
    await G((id) => { const g = window.__colonistGame; Object.keys(g.players[id].resources).forEach((r) => { g.players[id].resources[r] = 0; }); }, gone.id); // silently: no render yet
    await tapAt(page, ...mid(gone)); await sleep(500);
    const z = await G(SNAP);
    ok(z.mode === "robber" && z.seven && z.robber !== st.hexId && !(confirm === "always" && false) && z.bs.filter((b) => b.kind === "victim").length === 2, `${tag}: a victim with no cards left: the tap says so and the list shows the 2 that remain (nothing is robbed by mistake)`, `mode ${z.mode}, buttons ${z.bs.filter((b) => b.kind === "victim").length}`);
    const nb = z.bs.filter((b) => b.kind === "victim")[0]; await tapAt(page, ...mid(nb));
    if (confirm === "always") { await sleep(300); const pl = (await G(SNAP)).bs.find((b) => b.kind === "robNow"); if (pl) await tapAt(page, ...mid(pl)); }
    const ended = await waitEnd(page, 2500);
    ok(ended, `${tag}: and the next tap finishes the move`);
  }

  // ── E: Confirm builds "Always": tile, victim, Place
  if (confirm === "always") {
    const st = await G(STAGE, { k: 3, skip }); await sleep(500);
    const p = await G(TILEXY, st.hexId); await tapAt(page, p.x, p.y); await sleep(700);
    let s = await G(SNAP); const place = s.bs.find((b) => b.kind === "robNow"); const vb = s.bs.filter((b) => b.kind === "victim");
    ok(!!place && vb.length === 3 && s.seven, `${tag}: Always: the picker has Place and the 3 victims; the 7 waits`, `${!!place} ${vb.length}`);
    await tapAt(page, ...mid(vb[2])); await sleep(400); s = await G(SNAP);
    ok(s.cb?.victim === vb[2].id && s.seven, `${tag}: Always: a tap on a victim only selects it`, JSON.stringify(s.cb));
    const pre = s.hand; await tapAt(page, ...mid(s.bs.find((b) => b.kind === "robNow"))); const ended = await waitEnd(page, 2500); const z = await G(SNAP);
    ok(ended && pre[vb[2].id] - z.hand[vb[2].id] === 1, `${tag}: Always: Place robs the selected player`, `ended ${ended}`);
  } else {
    const st = await G(STAGE, { k: 2, skip }); await sleep(500);
    const p = await G(TILEXY, st.hexId); await tapAt(page, p.x, p.y); await sleep(700);
    const s = await G(SNAP);
    ok(!s.bs.some((b) => b.kind === "robNow"), `${tag}: Rush, not "Always": no extra Place / confirm step: tile -> victims -> tap = done`);
    await G(() => { const g = window.__colonistGame; g.rush.seven && g._rushAutoFinishHumanRobber(g._me()); });
    await waitEnd(page, 2500);
  }

  // ── F: the 1-victim settle (2.8 s) still resolves by itself, with its clock
  if (!confirm) {
    const st = await G(STAGE, { k: 1, skip }); await sleep(400);
    const p = await G(TILEXY, st.hexId); await tapAt(page, p.x, p.y); await sleep(500);
    const s = await G(SNAP); const ended = await waitEnd(page, 4500);
    ok(s.mode === "robber" && ended, `${tag}: one victim: Rob now / Undo, and it resolves by itself after the settle time`, `mode ${s.mode}, ended ${ended}`);
  }
  ok(errors.length === 0, `${tag}: no page errors`, errors.slice(0, 2).join(" | "));
  await ctx.close(); return errors;
}

async function shots(browser) {
  for (const [six, pal, lang, dsf] of [[false, "night", "nl", 2], [true, "light", "en", 2]]) {
    const { ctx, page, errors } = await open(browser, { six, palette: pal, lang, dsf });
    const st = await page.evaluate(STAGE, { k: 3 }); await sleep(600);
    await page.evaluate(OFFERS); await sleep(300);
    const p = await page.evaluate(TILEXY, st.hexId); await page.touchscreen.tap(p.x, p.y); await sleep(900);
    await page.screenshot({ path: `${SH}/rush-victims-${six ? 6 : 4}p-${lang}-${pal}.png` });
    ok(errors.length === 0, `shots ${six ? 6 : 4}p: no page errors`, errors.slice(0, 2).join(" | ")); await ctx.close();
  }
}

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const browser = await chromium.launch();
  try {
    if (!process.env.SHOTS_ONLY) { await suite(browser, false, null);
    await suite(browser, true, null);
    await suite(browser, false, "always"); }
    if (SH) await shots(browser);
  } finally { await browser.close(); server.close(); }
  console.log(fails ? `\n${fails} FAILED` : "\nALL OK"); process.exit(fails ? 1 : 0);
})();
