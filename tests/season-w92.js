// w92 the seasonal look (src/themes/season.js): Christmas from 1 December to 6 January by the phone's clock (w98 New Year's Eve over it on 31 December and 1 January), the setting
// "Seizoenssfeer" / "Seasonal look" switches it off at once; the land kinds stay apart; nothing moves in the layout.
//   node tests/season-w92.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs . PORT)
const { chromium } = require("playwright"); const path = require("path");
const port = +process.argv[2] || 9620, OUT = process.argv[3] || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" && !c ? "  " + JSON.stringify(x) : ""}`); };

// where every visible button and card on the page is (rounded), to compare with and without the season
const RECTS = () => [...document.querySelectorAll("button, .sh-card, .sh-sheet, .hm-brand, h1, .hm-map")].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [e.className.toString().slice(0, 24), Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(":"); });
// the baked board: the mean colour of each land kind (a ring between the number token and the tile edge)
const LAND = () => {
  const g = window.__colonistGame, R = g.boardRenderer, L = R?.layer; if (!L) return null;
  const x = L.canvas.getContext("2d"), out = {};
  g.geometry.hexes.forEach((h) => {
    if (!["wood", "sheep", "wheat", "brick", "ore", "desert"].includes(h.resource) || out[h.resource]) return;
    const c = R.hexArt(h); let s = [0, 0, 0], n = 0;
    for (let a = 0; a < 24; a += 1) for (const rr of [48, 62, 74]) {
      const px = Math.round((c.x + Math.cos(a / 3.82) * rr - L.minX) * L.k), py = Math.round((c.y + Math.sin(a / 3.82) * rr - L.minY) * L.k);
      const d = x.getImageData(px, py, 1, 1).data; s = s.map((v, i) => v + d[i]); n += 1;
    }
    out[h.resource] = s.map((v) => Math.round(v / n));
  });
  return { land: out, key: L.key };
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

(async () => {
  const b = await chromium.launch(); const errors = [];
  const open = async ({ w = 360, h = 780, lang = "nl", pal = "light", force = "xmas", season = "on", sw = false } = {}) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: sw ? "allow" : "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    await ctx.addInitScript(() => { const mo = new MutationObserver(() => { if (document.body) { window.__atBody = document.documentElement.classList.contains("season-xmas"); mo.disconnect(); } }); mo.observe(document, { childList: true, subtree: true }); });
    await ctx.addInitScript((o) => { if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); },
      { colonist_sound: "off", colonist_lang: lang, "colonist.palette": pal, colonist_review_auto: "off", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.autoDarkToast": "1", "colonist.seasonForce": force, "colonist.season": season });
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`);
    await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(900);
    return { ctx, page, G: (f, a) => page.evaluate(f, a), shot: async (n) => { if (OUT) await page.screenshot({ path: path.join(OUT, n + ".png") }); } };
  };
  const game = async (p) => {
    await p.G(() => { const g = window.__colonistGame; g.home?.close?.(); g.startNewGame({ mode: "classic", board: "classic", numBots: 3, seed: 4242 }); });
    await p.page.waitForFunction(() => window.__colonistGame.boardRenderer?.layer, null, { timeout: 15000 }); await sleep(900);
  };
  try {
    // 1. the dates (the phone's own clock): 1 December to 6 January, nothing else
    let p = await open();
    const dates = await p.G(async () => { const m = await import("./src/themes/season.js"); const f = (y, mo, d) => m.seasonFor(new Date(y, mo - 1, d))?.id || "";
      return [f(2026, 11, 30), f(2026, 12, 1), f(2026, 12, 24), f(2026, 12, 31), f(2027, 1, 1), f(2027, 1, 2), f(2027, 1, 6), f(2027, 1, 7), f(2027, 6, 21)]; });
    ok(dates.join(",") === ",xmas,xmas,newyear,newyear,xmas,xmas,,", "Christmas from 1 December to 6 January, New Year's Eve over it on 31 December and 1 January, Christmas again on 2 January; not on 30 November, 7 January or in June", dates);
    const stillDefault = await p.G(async () => { const m = await import("./src/themes/season.js"); localStorage.removeItem("colonist.seasonForce"); const a = m.look(); localStorage.setItem("colonist.seasonForce", "xmas"); return { driven: a, forced: m.look()?.id }; });
    ok(stillDefault.driven === null && stillDefault.forced === "xmas", "a test-driven browser shows no season unless the test fixes one (no test depends on the date)", stillDefault);

    // 2. the start screen, Dutch, light: the season's class, and the same layout as without it
    const home = await p.G((f) => ({ cls: document.documentElement.classList.contains("season-xmas"), rects: (0, eval)(`(${f})`)() }), RECTS.toString());
    ok(home.cls, "start screen: the Christmas look is on");
    const LOGO = () => { const e = document.querySelector(".hm-logo"), r = e?.getBoundingClientRect(); return { atBody: window.__atBody, hat: e ? getComputedStyle(e).getPropertyValue("--kt-xmas").trim() : "?", icon: document.querySelector('link[rel="icon"]')?.getAttribute("href"), rect: r ? [r.x, r.y, r.width, r.height].map(Math.round).join() : "" }; };
    const logo = await p.G(LOGO);
    ok(logo.atBody === true && logo.hat === "inline" && /favicon-xmas\.svg$/.test(logo.icon), "logo: the Christmas hat and the tab icon are there before the page body (no flash on the splash)", logo);
    const drawn = await p.G(async () => { const im = new Image(); im.src = document.querySelector('link[rel="icon"]').href; try { await im.decode(); } catch (e) { return { bad: String(e) }; } const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); x.drawImage(im, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 40).data; let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 70 && d[i + 2] < 70) red++; return { red }; });
    ok(drawn.red > 20, "logo: the Christmas tab icon is a picture the browser can draw, with the red hat", drawn);
    await p.shot("season-home-360-nl-light");
    const off0 = await p.G((f) => { localStorage.setItem("colonist.season", "off"); window.dispatchEvent(new Event("colonist-season")); return { cls: document.documentElement.classList.contains("season-xmas"), rects: (0, eval)(`(${f})`)() }; }, RECTS.toString());
    ok(!off0.cls, "setting off: the look goes at once");
    const logo0 = await p.G(LOGO);
    ok(logo0.hat === "" && /favicon\.svg$/.test(logo0.icon) && logo0.rect === logo.rect, "logo: setting off, the plain logo and tab icon, in the same place", { on: logo, off: logo0 });
    ok(JSON.stringify(off0.rects) === JSON.stringify(home.rects) && home.rects.length > 5, `start screen: every button and card in the same place with and without it (${home.rects.length})`, home.rects.filter((r, i) => r !== off0.rects[i]).slice(0, 4));
    await p.G(() => { localStorage.setItem("colonist.season", "on"); window.dispatchEvent(new Event("colonist-season")); });

    // 3. the board: the land kinds stay apart (pasture is not white, not like the mountains), and the setting switches it off at once
    await game(p); let on = await p.G(LAND);
    ok(on && /xmas/.test(on.key), "board: baked with the Christmas look", on?.key);
    const L = on.land, white = [250, 252, 255];
    ok(dist(L.sheep, white) > 150 && dist(L.sheep, L.ore) > 60, `board: the pasture stays green, apart from the mountains (${Math.round(dist(L.sheep, L.ore))})`, L);
    const kinds = Object.keys(L); let minD = 1e9; kinds.forEach((a) => kinds.forEach((c) => { if (a < c) minD = Math.min(minD, dist(L[a], L[c])); }));
    ok(kinds.length === 6 && minD > 30, `board: the six land kinds told apart (closest pair ${Math.round(minD)})`, L);
    await p.shot("season-board-360-nl-light");
    await p.G(() => { localStorage.setItem("colonist.season", "off"); window.dispatchEvent(new Event("colonist-season")); window.__colonistGame.requestBoardDraw(); });
    await p.page.waitForFunction(() => !/xmas/.test(window.__colonistGame.boardRenderer.layer?.key || "xmas"), null, { timeout: 8000 }).catch(() => {});
    const off = await p.G(LAND);
    ok(off && !/xmas/.test(off.key), "board: setting off, baked without it", off?.key);
    ok(dist(off.land.sheep, L.sheep) < 25 && dist(off.land.wheat, L.wheat) < 25, "board: the land colours stay as they are (pasture and wheat move less than 25)", { on: L, off: off.land });
    // the setting row in Dutch
    const nl = await p.G(() => { const g = window.__colonistGame; g.settingsUI.open("look"); return new Promise((r) => setTimeout(() => r(!!document.querySelector("[data-season]") && /Seizoenssfeer/.test(document.querySelector("#shSeT")?.textContent || "")), 700)); });
    ok(nl, "Settings: the row reads \"Seizoenssfeer\" in Dutch");
    await p.ctx.close();

    // 4. English, dark, 412: the row, the board in the dark
    p = await open({ w: 412, h: 923, lang: "en", pal: "night" });
    await game(p); on = await p.G(LAND);
    ok(on && /xmas/.test(on.key) && dist(on.land.sheep, on.land.ore) > 40, `dark board: Christmas, pasture apart from the mountains (${Math.round(dist(on.land.sheep, on.land.ore))})`, on?.land);
    await p.shot("season-board-412-en-dark");
    const en = await p.G(() => { const g = window.__colonistGame; g.settingsUI.open("look"); return new Promise((r) => setTimeout(() => r(/Seasonal look/.test(document.querySelector("#shSeT")?.textContent || "")), 700)); });
    ok(en, "Settings: the row reads \"Seasonal look\" in English");
    await p.ctx.close();

    // 5. outside the season (forced none): nothing of it
    p = await open({ force: "none" });
    const none = await p.G(() => ({ cls: document.documentElement.className, style: !!document.getElementById("season-style") }));
    ok(!/season-/.test(none.cls) && !none.style, "outside the season: no class, no style", none);
    const ic = await p.G(() => ({ icon: document.querySelector('link[rel="icon"]')?.getAttribute("href"), hat: getComputedStyle(document.querySelector(".hm-logo") || document.body).getPropertyValue("--kt-xmas").trim(), atBody: window.__atBody }));
    ok(/\/favicon\.svg$/.test(ic.icon) && ic.hat === "" && ic.atBody === false, "outside the season: the normal logo and tab icon from the start", ic);
    await p.ctx.close();
    // 5b. w98 New Year's Eve: on over Christmas; two whole bursts in the header band and no tiled specks; the setting off = nothing;
    //     on the board the bursts stay whole on the screen and never over a number or a harbour sign, also with 6 players and a turned phone
    p = await open({ force: "newyear" });
    const ny = await p.G(() => { const H = document.documentElement, b = document.querySelector(".home .hm-brand"), br = b?.getBoundingClientRect(), a = b && getComputedStyle(b, "::after"), bg = getComputedStyle(document.querySelector(".home.sh-home"), "::before").backgroundImage;
      const l = a ? parseFloat(a.left) : NaN, t = a ? parseFloat(a.top) : NaN, w = a ? parseFloat(a.width) : 0, h = a ? parseFloat(a.height) : 0, title = document.querySelector(".home .hm-brand h1")?.getBoundingClientRect();
      const titleW = (() => { const r = document.createRange(), e = document.querySelector(".home .hm-brand h1"); if (!e) return null; r.selectNodeContents(e.firstChild || e); const q = r.getBoundingClientRect(); return [q.left, q.right]; })();
      return { cls: H.className, img: a?.backgroundImage.slice(0, 30), box: br ? [Math.round(br.left + l), Math.round(br.top + t), Math.round(w), Math.round(h)] : null, vw: innerWidth, bg, brandH: br ? Math.round(br.height) : 0, titleW };
    });
    ok(/season-xmas/.test(ny.cls) && /season-newyear/.test(ny.cls), "New Year's Eve: on, over the Christmas look", ny.cls);
    const nh = await p.G(LOGO); ok(nh.hat === "" && /\/favicon\.svg$/.test(nh.icon), "New Year's Eve: no Christmas hat on the logo, the normal tab icon", nh);
    ok(ny.bg === "none", "New Year's Eve start screen: no tiled bursts or specks over the background", ny.bg);
    ok(/^url\(/.test(ny.img || "") && ny.box && ny.box[0] >= 0 && ny.box[0] + ny.box[2] <= ny.vw && ny.box[1] >= 0 && ny.box[3] > 20, "New Year's Eve start screen: two whole bursts in the header band, inside the screen", ny);
    ok(!ny.titleW || ny.box[0] >= ny.titleW[1] - 1, "New Year's Eve start screen: the bursts are clear of the title", ny);
    await p.shot("ny-home-360-nl-light");
    const CHECK = async (p) => p.G(async () => {
      const g = window.__colonistGame, R = g.boardRenderer, A = await import("./src/themes/art-util.js"); R._fwPicks = null; g.requestBoardDraw?.();
      await new Promise((r) => { const t0 = performance.now(); (function w() { if (R._fwPicks || performance.now() - t0 > 5000) r(); else requestAnimationFrame(w); })(); });
      const picks = R._fwPicks || [], box = R._fwBox, nums = g.geometry.hexes.filter((h) => h.resource !== "sea" && h.number).map((h) => R.hexArt(h)), labels = []; try { A.harbourBadges(g, A.harbourScale(g)).forEach((q) => { labels.push(q); if (q.ship) labels.push(q.ship); }); } catch (_) { /* */ }
      const bad = []; picks.forEach((p) => { const e = p.r * 1.1;
        nums.forEach((c) => { if (Math.hypot(c.x - p.x, c.y - p.y) < e + 40) bad.push(["number", Math.round(c.x), Math.round(c.y)]); });
        labels.forEach((q) => { if (Math.hypot(Math.max(Math.abs(q.x - p.x) - q.w / 2, 0), Math.max(Math.abs(q.y - p.y) - q.h / 2, 0)) < e) bad.push(["sign", Math.round(q.x), Math.round(q.y)]); });
        if (box && (p.x - e < box.x0 || p.x + e > box.x1 || p.y - e < box.y0 || p.y + e > box.y1)) bad.push(["edge", Math.round(p.x), Math.round(p.y)]); });
      return { n: picks.length, big: picks.some((p) => p.r >= 50 && p.y > 0), bad, picks: picks.map((p) => [p.x, p.y, p.r].map(Math.round)), sig: box?.sig };
    });
    await game(p); let fw = await CHECK(p);
    ok(fw.n >= 1 && fw.big && !fw.bad.length, `New Year's Eve board (classic, 360): ${fw.n} bursts, one bigger one in the sea under the island; none over a number or a sign, none cut by the screen`, fw);
    await p.shot("ny-board-360-nl-light");
    await p.page.setViewportSize({ width: 780, height: 360 }); await sleep(1200); const fwT = await CHECK(p);
    ok(fwT.sig !== fw.sig && !fwT.bad.length, `New Year's Eve board, phone turned: the area is worked out again (${fw.sig} → ${fwT.sig}), no burst over a number or a sign or cut off`, fwT);
    await p.page.setViewportSize({ width: 360, height: 780 }); await sleep(1200);
    await p.G(() => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: "classic", numBots: 5, seed: 99 }); }); await sleep(1500); const fw6 = await CHECK(p);
    ok(fw6.n >= 1 && !fw6.bad.length, `New Year's Eve board, 6 players: ${fw6.n} bursts, none over a number or a sign, none cut off`, fw6);
    const nyOff = await p.G(() => { localStorage.setItem("colonist.season", "off"); window.dispatchEvent(new Event("colonist-season")); return { cls: document.documentElement.className, style: !!document.getElementById("season-style") }; });
    ok(!/season-/.test(nyOff.cls) && !nyOff.style, "New Year's Eve, setting off: nothing of it", nyOff);
    await p.ctx.close();
    // 6. the app icon: one manifest address; through the worker it has the Christmas icons only in the season with the setting on
    // (the page leaves the setting in a small cache entry); the worker's dates equal season.js on every day; a broken entry gives
    // the normal manifest; it works offline; an update still cleans up old caches and keeps the entry
    p = await open({ force: "xmas", sw: true });
    await p.page.evaluate(() => navigator.serviceWorker.ready.then(() => 0)).catch(() => 0);
    await p.page.reload(); await p.page.waitForFunction(() => window.__colonistGame && navigator.serviceWorker.controller, null, { timeout: 30000 }).catch(() => 0); await sleep(600);
    const MF = () => p.G(async () => { const r = await fetch("./manifest.webmanifest"), t = await r.text(); try { return JSON.parse(t); } catch (e) { return { bad: t.slice(0, 80) }; } });
    const link = await p.G(() => ({ mf: document.querySelector('link[rel="manifest"]')?.getAttribute("href"), touch: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href"), ctl: !!navigator.serviceWorker.controller }));
    ok(link.ctl && link.mf === "./manifest.webmanifest" && /apple-touch-icon-xmas\.png$/.test(link.touch), "app icon: one manifest address; the home-screen icon of the page is the Christmas one", link);
    const raw = JSON.parse(require("fs").readFileSync(path.join(__dirname, "..", "manifest.webmanifest"), "utf8"));
    const strip = (m) => JSON.stringify({ ...m, icons: null }), xm = await MF();
    const sizes = await p.G(async (icons) => Promise.all(icons.map((i) => new Promise((r) => { const im = new Image(); im.onload = () => r(`${im.naturalWidth}x${im.naturalHeight}` === i.sizes); im.onerror = () => r(false); im.src = i.src; }))), xm.icons || []);
    ok(strip(xm) === strip(raw) && xm.icons?.length === raw.icons.length && xm.icons.every((i, k) => i.src === raw.icons[k].src.replace(/\.png$/, "-xmas.png") && i.sizes === raw.icons[k].sizes && (i.purpose || "") === (raw.icons[k].purpose || "")) && sizes.every(Boolean), "app icon: in the season, setting on: the same manifest with only the three icon paths changed, all there at their size", { xm, sizes });
    const set = (o) => p.G(async (o) => { const c = await caches.open("colonist-season"); await c.put("./__season.json", new Response(typeof o === "string" ? o : JSON.stringify(o))); }, o);
    const isPlain = (m) => JSON.stringify(m) === JSON.stringify(raw);
    await p.G(() => { localStorage.setItem("colonist.season", "off"); window.dispatchEvent(new Event("colonist-season")); }); await sleep(300);
    ok(isPlain(await MF()), "app icon: setting off: the normal manifest");
    await p.G(() => { localStorage.setItem("colonist.season", "on"); localStorage.setItem("colonist.seasonForce", "none"); window.dispatchEvent(new Event("colonist-season")); }); await sleep(300);
    ok(isPlain(await MF()), "app icon: outside the season: the normal manifest");
    await set("{not json"); ok(isPlain(await MF()), "app icon: a broken entry: the normal manifest");
    await set({ on: true, force: null, wd: false }); const today = await MF();
    const days = await p.G(async () => { const m = await import("./src/themes/season.js"), src = await (await fetch("./sw.js")).text(), f = new Function(`${src.match(/function xmasDay\(d\) \{[^\n]*\}/)[0]}; return xmasDay;`)(); const bad = [];
      for (let t = new Date(2026, 0, 1); t < new Date(2028, 0, 1); t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1)) if (f(t) !== m.hatFor(t) || (f(t) && m.seasonFor(t)?.id !== "xmas")) bad.push(t.toDateString()); // (the hat: 1 to 26 December)
      return { bad, d27: f(new Date(2026, 11, 27)), d26: f(new Date(2026, 11, 26)), now: f(new Date()) }; });
    ok(!days.bad.length && days.d26 && !days.d27, "app icon: the worker's hat days equal season.js on every day of 2026 and 2027 (26 December yes, 27 December no)", days);
    ok(days.now ? !isPlain(today) : isPlain(today), "app icon: by today's date (no test switch) the worker follows the calendar", { now: days.now });
    await set({ on: true, force: "xmas", wd: true });
    const cleanup = await p.G(async () => { await caches.open("colonist-v0001").then((c) => c.put("./x", new Response("old"))); const reg = await navigator.serviceWorker.register("./sw.js?update=" + Date.now());
      await new Promise((r) => { const w = reg.installing || reg.waiting; if (!w) return r(); w.addEventListener("statechange", () => w.state === "activated" && r()); setTimeout(r, 40000); });
      await new Promise((r) => setTimeout(r, 800)); const k = await caches.keys(); return { keys: k, entry: !!(await (await caches.open("colonist-season")).match("./__season.json")) }; });
    ok(!cleanup.keys.includes("colonist-v0001") && cleanup.keys.includes("colonist-season") && cleanup.entry && cleanup.keys.some((k) => /^colonist-v\d/.test(k)), "app icon: an update still removes an old cache and keeps the season entry", cleanup);
    await p.page.close(); await p.ctx.setOffline(true);
    const q = await p.ctx.newPage(), failed = []; q.on("requestfailed", (r) => failed.push(r.url()));
    await q.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`).catch(() => 0);
    const offStart = await q.waitForFunction(() => window.__colonistGame && !document.getElementById("splash"), null, { timeout: 25000 }).then(() => true, () => false);
    const offMf = await q.evaluate(async () => { try { return (await (await fetch("./manifest.webmanifest")).json()).icons.map((i) => i.src); } catch (e) { return String(e); } }).catch((e) => String(e));
    ok(offStart && Array.isArray(offMf) && offMf.every((s) => /-xmas\.png$/.test(s)) && !failed.some((u) => /xmas|manifest|\/src\//.test(u)), "app icon: offline after one visit the game starts, and the manifest still has the Christmas icons", { offStart, offMf, failed: failed.slice(0, 4) });
    await p.ctx.close();
    ok(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await b.close(); }
  console.log(fails ? `FAILED: ${total - fails}/${total}` : `ALL OK: ${total}/${total}`); process.exit(fails ? 1 : 0);
})();
