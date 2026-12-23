// w83 the start screen's map cards in the board's style (src/map-thumbs.js, src/map-spots.js, src/map-pics.js) and the Board row (Flat / 3D).
//   node tests/start-w83.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT)
const { chromium } = require("playwright"); const path = require("path"), fs = require("fs");
const port = +process.argv[2] || 9610, OUT = process.argv[3] || "", ROOT = path.join(__dirname, "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" && !c ? "  " + JSON.stringify(x) : ""}`); };
const IDS = ["island", "fog", "double", "seafarers", "lake", "isthmus", "shape", "randsea"];
const LOOK = () => {
  const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const home = document.querySelector(".sh-home"), cards = [...home.querySelectorAll(".hm-map")].filter(vis), on = home.querySelector(".hm-map.on"), row = home.querySelector(".hm-maps");
  const cut = []; for (const c of cards) { const k = R(c); for (const e of c.querySelectorAll(".hm-map-n b, .hm-map-f .ft, .hm-map-f.why")) { const r = R(e); if (r.l < k.l + 2 || r.r > k.r - 2 || r.b > k.b - 2 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") cut.push([c.dataset.q, e.className || e.tagName, Math.round(r.l - k.l), Math.round(k.r - r.r), Math.round(k.b - r.b)]); } }
  const tabs = document.querySelector(".sh-tabs"), tr = tabs && vis(tabs) ? R(tabs) : null, st = R(home.querySelector(".hm-start"));
  return { n: cards.length, svg: [...home.querySelectorAll(".hm-map")].every((c) => c.querySelector(".hm-map-2d")?.naturalWidth > 0), pics: [...home.querySelectorAll(".hm-map-3d.in")].length, on: on?.dataset.q, onR: on && R(on), ok: !!on?.querySelector(".hm-map-th .hm-map-ok"), ring: on && getComputedStyle(on, "::after").boxShadow, rowR: R(row), cut,
    small: [...home.querySelectorAll(".hm-quick button, .hm-start, .sh-continue")].filter(vis).filter((b) => b.offsetHeight < 44 || b.offsetWidth < 43).map((b) => b.dataset.q || b.className), op: on && getComputedStyle(on, "::after").opacity, wide: document.documentElement.scrollWidth > innerWidth + 1 || home.scrollWidth > home.clientWidth + 1,
    lift: [...home.querySelectorAll("button")].filter((b) => b.matches(".sh-seg button, .hm-map") && getComputedStyle(b).transform !== "none").map((b) => [b.dataset.q, getComputedStyle(b).transform, b.matches(":active"), b.matches(":hover")].join(" ")), gap: Math.round((st.t - (() => { const g = document.createRange(); g.selectNodeContents(home.querySelector(".hm-sum")); return g.getBoundingClientRect().bottom; })()) * 10) / 10,
    start: Math.round(st.b), limit: Math.round(tr && tr.t > innerHeight / 2 ? tr.t : innerHeight), th: Math.round(R(cards[0].querySelector(".hm-map-th")).h), card: Math.round(R(cards[0]).w), segCut: [...home.querySelectorAll(".sh-seg button")].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.dataset.q), board: [...home.querySelectorAll('[data-q^="b3d:"]')].map((b) => [b.dataset.q, b.getAttribute("role"), b.getAttribute("aria-checked"), b.textContent.trim()].join(" ")), group: home.querySelector('[data-q^="b3d:"]')?.parentElement.getAttribute("aria-label") };
};
(async () => {
  const b = await chromium.launch(); const errors = [];
  const open = async ({ w = 360, h = 780, lang = "nl", pal = "light", mobile = true, ls = {}, block3d = false, dpr = 2 } = {}) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, { colonist_sound: "off", colonist_lang: lang, "colonist.palette": pal, "colonist.intro": "done", "colonist.welcomed": "1", ...ls });
    const page = await ctx.newPage(), got = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("request", (r) => { if (/start3d/.test(r.url())) got.push(r.url().split("/").pop()); });
    if (block3d) await page.route(/start3d/, (r) => (page.__open ? r.continue() : r.abort()));
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(350);
    return { ctx, page, got, G: (f, a) => page.evaluate(f, a), look: () => page.evaluate(LOOK), shot: async (n) => { if (OUT) await page.screenshot({ path: path.join(OUT, n + ".png") }); } };
  };
  const fits = (r, t, o = {}) => { ok(r.svg && r.cut.length === 0, `${t}: every card has its picture and its words inside`, r.cut); ok(!r.lift.length, `${t}: no pick stays lifted after a tap`, r.lift); ok(r.gap >= 6, `${t}: air between the settings line and Start`, r.gap); ok(!r.wide && !r.segCut.length, `${t}: nothing runs off the screen`, [r.wide, r.segCut]); ok(!r.small.length, `${t}: targets of 44 px`, r.small); ok(r.onR.l >= r.rowR.l - 1 && r.onR.r <= r.rowR.r + 1, `${t}: the chosen card is whole in view`, [r.onR, r.rowR]); if (o.start !== false) ok(r.start <= r.limit, `${t}: Start is in view`, [r.start, r.limit]); console.log(`     ${t}: gap ${r.gap}, Start ends at ${r.start} of ${r.limit}, cards ${r.card} px, picture ${r.th} px`); };

  // 0. the data: the drawing never builds a board, and the file is what the game's own boards give
  ok(!/sim\/index|makeBoard/.test(fs.readFileSync(path.join(ROOT, "src/map-thumbs.js"), "utf8")), "the drawing imports no board maker");
  for (const id of IDS) for (const n of ["", "-night"]) ok(fs.existsSync(path.join(ROOT, `assets/start3d/${id}${n}.webp`)), `the 3D picture ${id}${n} is there`);

  // 1. 360x780 Dutch: cards, ring, Board row, 3D and back, Settings in step
  let p = await open(); let r = await p.look();
  ok(r.n === 8, "eight map cards", r.n); fits(r, "360x780 nl light"); ok(r.board.join() === "b3d:flat radio true Plat,b3d:3d radio false 3D" && r.group === "Bord", "the row Bord: Plat | 3D", [r.board, r.group]); ok(p.got.length === 0, "no 3D picture is fetched while the board is flat", p.got); await p.shot("ok-start-flat-360-nl");
  ok(r.ok && r.op === "1" && /inset/.test(r.ring) && /3px/.test(r.ring), "the chosen card: a check on the picture and a ring of 3 px all round", r.ring);
  const flat0 = await p.G(() => document.querySelector(".hm-map-island .hm-map-pic").innerHTML);
  await p.G(() => { window.__card = document.querySelector(".hm-map-island"); }); await p.page.locator('[data-q="b3d:3d"]').tap(); await p.page.waitForFunction(() => document.querySelectorAll(".hm-map-3d.in").length >= 3, null, { timeout: 8000 }).catch(() => {}); await sleep(300); r = await p.look();
  ok(r.pics >= 3 && r.svg && r.board[1].includes("true"), "3D: the pictures come, the drawings stay under them", r); ok(await p.G(() => localStorage.getItem("colonist_board3d")) === "3d", "3D is the same setting as in Settings"); ok(await p.G(() => window.__card.isConnected), "the cards themselves stay"); ok(p.got.every((u) => !/night/.test(u)), "by day only the day pictures", p.got); fits(r, "360x780 nl light 3D"); await p.shot("ok-start-3d-360-nl");
  const settings = async () => { await p.page.locator(".sh-gear").first().tap(); await sleep(500); return p.G(() => [...document.querySelectorAll("[data-b3d]")].map((x) => x.getAttribute("aria-checked")).join()); }, close = async () => { await p.page.locator(".sh-settings .st-close").tap(); await sleep(400); };
  ok(await settings() === "false,true", "Settings shows 3D too"); await p.page.locator('[data-b3d="flat"]').tap(); await sleep(150); r = await p.look(); ok(r.board[0].includes("true") && r.pics === 0, "Flat picked in Settings: the start screen follows at once", r.board); await p.page.locator('[data-b3d="3d"]').tap(); await sleep(200); await close(); r = await p.look(); ok(r.board[1].includes("true") && r.pics >= 3, "3D picked in Settings: the start screen follows", r.board);
  await p.G(() => { const v = window.__colonistGame._b3d; v.gaveUp = true; v.dead = "x"; document.dispatchEvent(new CustomEvent("colonist:board3d")); }); r = await p.look(); ok(r.board[0].includes("true") && r.pics === 0, "3D gave up on this device: Flat is on and the drawings show", r.board); ok(await settings() === "true,false", "as Settings says"); await close();
  await p.page.locator('[data-q="b3d:flat"]').tap(); await sleep(150); ok(await p.G(() => document.querySelector(".hm-map-island .hm-map-pic").innerHTML) === flat0, "back on Flat: the same drawing");
  // another card, by tap and by keyboard
  await p.page.locator('[data-q="board:fog"]').tap(); await sleep(250); r = await p.look(); ok(r.on === "board:fog" && r.ok && await p.G(() => document.querySelectorAll(".sh-home .hm-map-ok").length) === 1, "another card: ring and check move", r.on); fits(r, "Fog picked");
  await p.G(() => document.querySelector('[data-q="board:lake"]').focus()); await p.page.keyboard.press("Enter"); await sleep(300); r = await p.look(); ok(r.on === "board:lake" && await p.G(() => document.activeElement.dataset.q) === "board:lake", "the keyboard picks a card and keeps its place", r.on); fits(r, "Lake picked with the keyboard");
  await p.G(() => document.querySelector('[data-q="b3d:3d"]').focus()); await p.page.keyboard.press("Space"); await sleep(200); ok(await p.G(() => document.activeElement.dataset.q + document.activeElement.getAttribute("aria-checked")) === "b3d:3dtrue", "the keyboard picks 3D and keeps its place"); await p.page.locator('[data-q="b3d:flat"]').tap();
  await p.page.locator('[data-q="mode:rush"]').tap(); await sleep(200); r = await p.look(); fits(r, "Rush"); await p.page.locator('[data-q="mode:classic"]').tap();
  await p.page.locator('[data-q="board:island"]').tap(); for (const n of [5, 6]) { await p.page.locator(`[data-q="players:${n}"]`).tap(); await sleep(500); r = await p.look(); fits(r, `${n} players`); ok(r.n === 2 && await p.G(() => !document.querySelector(".hm-map-more").hidden), `${n} players: the maps that seat them and the "+6" tile`, r.n); } await p.shot("ok-start-6-players-360-nl"); await p.page.locator('[data-q="players:4"]').tap();
  // the five styles, day and night, at once
  const seen = new Set();
  for (const st of ["A", "paper", "B", "C", "classic"]) for (const pal of ["light", "night"]) {
    const a = await p.G(async ([st, pal]) => { const M = await import("./src/themes/manager.js"), g = window.__colonistGame; g.setTheme(st); M.setPalette(pal); await Promise.resolve(); const t = [...document.querySelectorAll(".sh-home .hm-map-pic")]; const txt = (x) => decodeURIComponent(x.querySelector(".hm-map-2d").src).replace(/mt\d+/g, "mt"); return { one: txt(t[0]), keys: new Set(t.map((x) => x.dataset.key)).size, key: t[0].dataset.key, day: !!t[0].querySelector(".mt-day"), dim: getComputedStyle(t[0].firstElementChild).filter, bad: t.some((x) => /undefined|NaN/.test(txt(x))) }; }, [st, pal]);
    ok(a.keys === 1 && a.key.startsWith(st + ":") && !a.bad, `${st} ${pal}: every card is drawn again in one go`, a.key); const two = st === "A" || st === "paper"; ok(two || pal === "light" || (a.day && /brightness/.test(a.dim)), `${st} ${pal}: a daylight board is dimmed on a dark screen`, a.dim); if (two || pal === "light") { ok(!seen.has(a.one), `${st} ${pal}: a look of its own`); seen.add(a.one); }
    await sleep(500); await p.G(() => { document.querySelector(".sh-home").scrollTop = 0; }); if (OUT) await p.shot(`ok-start-style-${st}-${pal}-360-nl`);
  }
  await p.ctx.close();

  // 2. offline without the pictures: the drawings; back online they come
  p = await open({ ls: { colonist_board3d: "3d" }, block3d: true }); await sleep(500); r = await p.look(); ok(r.pics === 0 && r.svg && r.board[1].includes("true") && await p.G(() => ![...document.querySelectorAll(".hm-map-3d")].some((i) => i.complete && !i.naturalWidth && i.classList.contains("in"))), "3D without internet: the drawings show, no broken picture", r.pics);
  p.page.__open = true; await p.G(() => window.dispatchEvent(new Event("online"))); await p.page.waitForFunction(() => document.querySelectorAll(".hm-map-3d.in").length >= 3, null, { timeout: 8000 }).catch(() => {}); ok((await p.look()).pics >= 3, "back online: the pictures come"); await p.ctx.close();

  // 3. a game to resume
  for (const [w, h, lang, pal] of [[360, 780, "nl", "light"], [412, 923, "en", "night"]]) {
    p = await open({ w, h, lang, pal, ls: pal === "night" ? { colonist_board3d: "3d" } : {} }); await p.page.locator(".hm-start").tap(); await p.page.waitForFunction(() => { const g = window.__colonistGame; return !document.querySelector(".sh-home") && g.setupPhase && !g.onboardingHold; }, null, { timeout: 20000 }); await sleep(800); await p.G(() => window.__colonistGame.goHome()); await sleep(600);
    r = await p.look(); ok(await p.G(() => !!document.querySelector(".sh-continue")), `${w}x${h}: the resume row is there`); fits(r, `${w}x${h} ${lang} with a game to resume`); ok(/^b3d/.test(await p.G(() => [...document.querySelectorAll(".sh-home [data-q]")].map((x) => x.dataset.q)[2])), "Board follows Type in the reading order"); await p.shot(`ok-start-resume-${w}-${lang}`); await p.ctx.close();
  }

  // 4. other sizes
  for (const [w, h, lang, pal, mobile, ls, start] of [[320, 640, "nl", "light", true, {}, false], [360, 640, "nl", "night", true, {}, false], [412, 923, "en", "night", true, {}], [780, 360, "nl", "light", true, {}, false], [1280, 800, "nl", "light", false, {}], [1280, 800, "en", "night", false, { colonist_board3d: "3d" }]]) {
    p = await open({ w, h, lang, pal, mobile, ls, dpr: mobile ? 2 : 1 }); await sleep(500); r = await p.look(); fits(r, `${w}x${h} ${lang} ${pal}`, { start }); if (lang === "en") ok(r.board.join().includes("Flat") && r.group === "Board", "English: Board, Flat, 3D", r.board); await p.shot(`ok-start-${w}x${h}-${lang}-${pal}${ls.colonist_board3d ? "-3d" : ""}`); await p.ctx.close();
  }

  // 5. the New game sheet and the lab use the same pictures
  p = await open(); await p.page.locator('[data-home="adjust"]').tap(); await sleep(500);
  const sh = () => p.G(() => { const s = document.querySelector(".sh-sheet"), c = [...s.querySelectorAll(".hm-map")]; return { n: c.length, svg: c.every((x) => x.querySelector(".hm-map-2d")?.src.startsWith("data:image/svg")), on: s.querySelector(".hm-map.on")?.dataset.board, ok: s.querySelectorAll(".hm-map-ok").length, h: Math.round(c[0].getBoundingClientRect().height), in: c.filter((x) => x.querySelector(".hm-map-3d.in")).length, cut: c.filter((x) => x.offsetParent && [...x.querySelectorAll("b, .ft")].some((e) => e.getBoundingClientRect().right > x.getBoundingClientRect().right - 2)).map((x) => x.dataset.board) }; });
  r = await sh(); ok(r.n === 8 && r.svg && r.on === "island" && r.ok === 1 && !r.cut.length, "New game sheet: the same cards", r);
  await p.G(() => document.querySelector(".sh-sheet .hm-more summary").click()); await p.G(() => document.querySelector('.sh-sheet [data-board="fog"]').click()); await sleep(300); r = await sh(); ok(r.on === "fog" && r.ok === 1 && r.svg, "New game sheet: another card", r);
  await p.G(() => document.querySelector('.sh-sheet .hm-map').scrollIntoView({ block: "start" })); await sleep(200); await p.shot("ok-start-sheet-360-nl"); await p.G(async () => (await import("./src/board3d-view.js")).setBoard3d(true)); await sleep(900); ok((await sh()).in >= 2, "New game sheet: 3D pictures when Board is on 3D", await sh()); await p.ctx.close();
  p = await open(); await p.page.goto(`http://localhost:${port}/lab.html?lbapi=http://localhost:1`); await p.page.waitForSelector(".lb-thumb svg", { timeout: 25000, state: "attached" }).then(() => ok(true, "the lab: the island"), () => ok(false, "the lab: the island")); const lab = await p.G(() => { const s = document.querySelector(".lb-thumb svg"); if (!s) return null; s.scrollIntoView({ block: "center" }); const r = s.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }); ok(lab && lab[0] > 60 && lab[1] > 50, "the lab: its size", lab); await sleep(300); await p.shot("ok-start-lab-360-nl"); await p.ctx.close();

  ok(!errors.length, "no page errors", errors.slice(0, 5)); await b.close();
  console.log(fails ? `${fails} of ${total} FAILED` : `ALL ${total} PASS`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
