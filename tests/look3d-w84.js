// w84 the look follows the board (src/look3d.js): Board = Flat: every avatar and icon drawn, in every style, and nothing fetched; Board = 3D: pictures of 3D
// models for the avatars, the hand cards and the large icons; the log, the bank line, the chips and the bottom tabs keep the drawn signs.
//   node tests/look3d-w84.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT)   ONLY=rule|shots
const { chromium } = require("playwright"); const path = require("path"), fs = require("fs");
const port = +process.argv[2] || 9614, OUT = process.argv[3] || "", ONLY = process.env.ONLY || "", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, total = 0; const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" && !c ? "  " + JSON.stringify(x).slice(0, 500) : ""}`); };
// what a place shows: "3d" (the picture), "2d" (the drawing), "" (nothing there)
const SHOWS = () => {
  const shown = (svg) => { if (!svg) return ""; const live = svg.querySelector(".av3"); if (live) return getComputedStyle(live).display !== "none" ? "3d" : "2d"; const u = svg.querySelector("use"), s = u && document.querySelector(u.getAttribute("href")); return s?.querySelector(":scope > .l3")?.childNodes.length && getComputedStyle(svg).getPropertyValue("--i3") === "inline" ? "3d" : "2d"; };
  const all = (q) => [...new Set([...document.querySelectorAll(q)].map((e) => shown(e.tagName === "svg" ? e : e.querySelector("svg"))))].join("+");
  return { avatars: all(".app .avatar"), cards: all(".hand .card:not(.slot)"), build: all("#mBuildBtn > svg.ic, .bbtn > svg.ic"), chip: all(".ht-dev > svg.ic"), buy: all("#mBuyBtn > svg.ic"), trade: all("#tradeBankBtn > svg.ic"), roll: all("#rollDiceBtn > svg.ic"), mini: all(".mini-card"), log: all(".jrow > svg.ic"), bank: all(".r > svg.ic, .dv > svg.ic"), html: document.documentElement.dataset.look3d || "" };
};
const BOXES = () => [...document.querySelectorAll(".app .avatar, .app svg.ic, .hand .card, .bbtn, .mbtn, .btn, .pchip")].filter((e) => e.getClientRects().length && !e.closest("#b3dBtn")).map((e) => { const r = e.getBoundingClientRect(); return (e.id || e.className.baseVal || e.className) + ":" + [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(); }).join("|");
const LARGE = ["avatars", "cards", "build", "buy", "trade", "roll"], SMALL = ["mini", "log", "bank"];
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), errors = [];
  const open = async ({ w = 360, h = 780, lang = "nl", pal = "light", board = "flat", theme = "A", block = false } = {}) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, { colonist_sound: "off", colonist_lang: lang, "colonist.palette": pal, "colonist.paletteAuto": "off", "colonist.theme": theme, "colonist.autoDarkToast": "1", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.explain": "off", colonist_review_auto: "off", colonist_board3d_note: "1", colonist_board3d: board === "3d" ? "3d" : "flat" });
    const page = await ctx.newPage(), got = [], p = { ctx, page, got, G: (f, a) => page.evaluate(f, a), wait: (f, a, ms = 30000) => page.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false), block };
    page.on("pageerror", (e) => errors.push(e.message + " " + String(e.stack).split("\n").slice(1, 5).map((l) => l.trim().replace(/http\S*?\/src\//, "")).join(" < "))); page.on("response", async (r) => { if (/look3d\/.*webp/.test(r.url())) got.push([r.url().split("/").pop(), (await r.body().catch(() => "")).length]); });
    await page.route(/assets\/look3d/, (r) => (p.block ? r.abort() : r.continue()));
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await p.wait(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash")); await sleep(300);
    p.pick = (v) => p.G(async (v) => (await import("./src/board3d-view.js")).setBoard3d(v), v);
    p.shot = async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, n + ".png") }); } };
    return p;
  };
  const on = (p, v = "on") => p.wait((v) => (document.documentElement.dataset.look3d || "") === v, v, 15000);
  /** A game of the bots to turn 5 and then the person's own turn, dice thrown, cards of every kind in hand. */
  const play = async (p) => {
    await p.G(() => { const g = window.__colonistGame; g.startNewGame({ ...g.settings, mode: "classic", board: "island", players: 4, numBots: 3 }); if (g._b3d) g._b3d.told = true; setTimeout(() => g.startAutoplay(), 200); });
    ok(await p.wait(() => { const g = window.__colonistGame; if (g.setupPhase || (g.turn | 0) < 5) return false; const h = g.players[g.currentPlayer?.id ?? g.currentPlayerIndex]; if (h?.isHuman && !g.hasRolled) { g.stopAutoplay(); return true; } return false; }, null, 90000), "a game to turn 5");
    await sleep(700); await p.G(() => { const g = window.__colonistGame, h = g.players.find((q) => q.isHuman); if (g._b3d) g._b3d.told = true; Object.assign(h.resources, { wood: 2, brick: 1, sheep: 1, wheat: 3, ore: 3 }); h.devCards.knight = 1; g.render(); }); await sleep(500);
  };
  try {
    if (ONLY !== "shots") {
      const p = await open(); ok((await p.G(SHOWS)).html === "" && !p.got.length, "Flat, on Home: nothing fetched"); await play(p);
      let s = await p.G(SHOWS); ok(LARGE.every((k) => s[k] === "2d" || (k === "roll" && !s[k])), "Flat: all drawn", s); ok(!p.got.length, "Flat, in a game: nothing fetched", p.got);
      await p.G(() => { document.documentElement.dataset.motion = "reduced"; }); await sleep(300); const still = async () => { let a = "", n = 0; for (let i = 0; i < 40 && n < 4; i++) { const z = await p.G(BOXES); n = z === a ? n + 1 : 0; a = z; await sleep(150); } return a; }, b0 = await still(); /* measured when every small movement is over */
      await p.G(() => { window.__flips = []; new MutationObserver(() => window.__flips.push(document.documentElement.dataset.look3d || "")).observe(document.documentElement, { attributes: true, attributeFilter: ["data-look3d"] }); });
      await p.pick(true); ok(await on(p), "3D: the look turns"); s = await p.G(SHOWS); ok(LARGE.every((k) => s[k] === "3d" || (k === "roll" && !s[k])), "3D: avatars, hand cards and large icons are 3D, without a reload", s); ok(SMALL.every((k) => s[k] === "2d" || s[k] === ""), "3D: log, bank line and small cards stay drawn", s);
      ok(s.mini === "2d" && s.bank === "2d" && s.chip === "2d", "(both small places were on screen)", s); { const a = b0.split("|"), z = (await still()).split("|"); ok(a.length === z.length && a.every((v, i) => v === z[i]), "nothing moves or changes size", [a.length, z.length, a.filter((v) => !z.includes(v)).slice(0, 6), z.filter((v) => !a.includes(v)).slice(0, 6)]); }
      { const cut = await p.G(() => [...document.querySelectorAll(".hand .card:not(.slot)")].map((c) => { const svg = c.querySelector("svg"), rib = c.querySelector(".rib"), g = document.querySelector(`${svg.querySelector("use")?.getAttribute("href") || "#none"} > .l3 > g`), m = new DOMMatrix(getComputedStyle(svg).getPropertyValue("--l3c").trim() || "none"); return [c.dataset.card || c.dataset.dev, !!g && g.style.transform.includes("--l3c"), Math.round(m.a * 234 + m.f), Math.round((rib.offsetTop / c.offsetHeight) * 350)]; })); /* 234: the lowest edge of any picture */ ok(cut.length > 4 && cut.every((x) => x[1] && x[2] <= x[3]), "hand cards: the whole picture stands above the count", cut); }
      ok(await p.G(() => [...document.querySelectorAll(".sh-tab svg, .pchip .ci")].every((e) => !e.querySelector("image"))), "tabs and chips: drawn"); ok(p.got.length === new Set(p.got.map((x) => x[0])).size && p.got.length < 30, "each picture once", p.got.length);
      console.log(`     download with Board on 3D: ${p.got.length} pictures, ${p.got.reduce((a, x) => a + x[1], 0)} bytes`);
      // the 3D board steps aside: the look does not
      const up = () => window.__colonistGame._b3d?.shown; ok(await p.wait(up), "the 3D board shows");
      for (const act of ["road", "robber"]) { await p.G((a) => { const g = window.__colonistGame; g.pendingAction = a; g.render(); g.drawCanvasScene(); }, act); ok(await p.wait(() => !window.__colonistGame._b3d.shown, null, 6000), `${act}: the flat board comes up`); s = await p.G(SHOWS); ok(s.html === "on" && s.avatars === "3d" && s.cards === "3d", `${act}: the look stays 3D`, s); await p.G(() => { const g = window.__colonistGame; g.pendingAction = null; g.render(); g.drawCanvasScene(); }); await p.wait(up, null, 8000); }
      ok((await p.G(() => window.__flips.join())) === "on", "no flicker back and forth", await p.G(() => window.__flips));
      // styles and night
      for (const [t, pal] of [["B", "light"], ["C", "light"], ["classic", "light"], ["paper", "night"], ["A", "night"], ["A", "light"]]) { await p.G(async ([t, pal]) => { const g = window.__colonistGame, m = await import("./src/themes/manager.js"); m.setPalette(pal); await g.setTheme(t); }, [t, pal]); await sleep(900); s = await p.G(SHOWS); const th = await p.G(() => document.documentElement.dataset.board); ok(th === t && s.html === "on" && s.avatars === "3d" && s.cards === "3d" && s.build === "3d", `3D in style ${t} ${pal}`, [th, s]); }
      // 3D gave up on this device
      await p.G(() => { const v = window.__colonistGame._b3d; v.gaveUp = true; document.dispatchEvent(new CustomEvent("colonist:board3d")); }); s = await p.G(SHOWS); ok(s.html === "" && LARGE.every((k) => s[k] !== "3d"), "3D gave up: drawn", s); await p.G(() => { window.__colonistGame._b3d.gaveUp = false; document.dispatchEvent(new CustomEvent("colonist:board3d")); }); ok((await p.G(SHOWS)).avatars === "3d", "3D back: 3D again, at once");
      const n = p.got.length; await p.pick(false); s = await p.G(SHOWS); ok(s.html === "" && LARGE.every((k) => s[k] !== "3d"), "Flat again: drawn, at once", s); ok(p.got.length === n, "nothing fetched for it"); ok(await p.G(() => !document.querySelector(".av3") || getComputedStyle(document.querySelector(".av3")).display === "none"), "no picture left in an avatar");
      await p.ctx.close();
      // without the pictures (offline): drawn, and they come with the network
      const q = await open({ board: "3d", block: true }); await sleep(600); s = await q.G(SHOWS); ok(s.html === "" && await q.G(() => !document.querySelector("#themeSprite .l3")), "3D without the pictures: drawn", s); q.block = false; await q.G(() => window.dispatchEvent(new Event("online"))); ok(await on(q), "they come with the network");
      const r = await q.G(async () => { const { captureScreen } = await import("./src/feedback-shot.js"); window.__colonistGame.goHome?.(); const c = await captureScreen(); return c && { b: c.bytes }; }); ok(r?.b > 5000, "the picture for a report is made in 3D", r); await q.ctx.close();
    }
    if (ONLY !== "rule") for (const [w, h, lang, pal] of [[360, 780, "nl", "light"], [412, 923, "en", "night"]]) for (const board of ["3d", "flat"]) {
      const p = await open({ w, h, lang, pal, board }), tag = `${board}-${w}-${lang}`; if (board === "3d") ok(await on(p), `${tag}: the look is 3D from the start`);
      await play(p); if (board === "3d") ok(await p.wait(() => window.__colonistGame._b3d?.shown), `${tag}: the 3D board shows`); await sleep(1500); await p.shot(`ok-look-${tag}`);
      const rep = await p.G(async () => { // what the picture for a report is made of: each large icon in it brings its 3D picture (3D) or none (Flat)
        const P = XMLSerializer.prototype, f = P.serializeToString; let x = ""; P.serializeToString = function (n) { const s = f.call(this, n); if (s.length > x.length) x = s; return s; }; try { await (await import("./src/feedback-shot.js")).captureScreen(); } finally { P.serializeToString = f; }
        const d = new DOMParser().parseFromString(x, "text/xml"), big = [...d.querySelectorAll("symbol")].filter((q) => /^(ic-(build|trade|dice|devcard)|cardm-(wood|brick|sheep|wheat|ore)|av3-\d)$/.test(q.id)); return { n: big.length, pics: big.filter((q) => q.querySelector("image")).length, on: /--i3: ?inline/.test(x) }; });
      ok(board === "3d" ? rep.n >= 6 && rep.pics === rep.n && rep.on : !rep.on, `${tag}: the picture for a report shows what the screen shows`, rep);
      if (OUT) { const u = await p.G(async () => (await (await import("./src/feedback-shot.js")).captureScreen())?.url); if (u) fs.writeFileSync(path.join(OUT, `report-${tag}.jpg`), Buffer.from(u.split(",")[1], "base64")); }
      await p.G(() => { window.__colonistGame.rollDice = () => ({ total: 8, d1: 3, d2: 5 }); }); /* never a 7: that opens the discard screen */ await p.page.click("#rollDiceBtn", { timeout: 4000 }).catch(() => {}); await sleep(4500); await p.G(() => { const g = window.__colonistGame, m = g.players.find((q) => q.isHuman); Object.assign(m.resources, { wood: 2, brick: 1, sheep: 1, wheat: 3, ore: 3 }); g.render(); }); await sleep(400);
      if (board === "3d") ok(await p.wait(() => window.__colonistGame._b3d?.shown, null, 9000), `${tag}: 3D is back after the dice`); await sleep(900); await p.shot(`ok-look-${tag}-turn`);
      await p.page.click("#tradeBankBtn", { timeout: 4000 }).catch(() => {}); await sleep(1100); await p.shot(`ok-look-${tag}-trade`); await p.page.keyboard.press("Escape"); await sleep(700);
      const hit = await p.page.click("#mBuildBtn", { timeout: 15000 }).then(() => "", (e) => String(e).slice(0, 400)); ok(!hit, `${tag}: Build can be tapped after the trade sheet`, hit); await p.wait(() => document.querySelector(".bc-top"), null, 8000); await sleep(900); const s = await p.G(SHOWS), pn = await p.G(() => { const e = [...document.querySelectorAll(".bc-top > svg")].filter((x) => x.getClientRects().length); return [e.length, e.filter((x) => x.classList.contains("l3x")).length, document.querySelectorAll(".bc-top").length]; });
      ok(pn[2] > 0 && pn[0] === pn[2] && pn[1] === (board === "3d" ? pn[2] : 0), `${tag}: the build panel: one icon per piece, ${board === "3d" ? "3D" : "drawn"}`, [pn, s]); await p.shot(`x-build-${tag}`); await p.ctx.close();
    }
  } catch (e) { fails++; console.log("CRASH", String(e.stack || e).slice(0, 600)); } finally { await b.close(); }
  ok(!errors.length, "no page errors", errors.slice(0, 4)); console.log(fails ? `${fails} of ${total} failed` : `ALL OK (${total})`); process.exit(fails ? 1 : 0);
})();
