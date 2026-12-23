// w85 Settings: a short main page and its layers (src/themes/settings-ui.js).   node tests/settings-w85.js PORT   (server: node tests/serve.mjs . PORT)
// 1 every setting is there, in the layer it belongs to, and writes the key and value it always wrote; 2 Flat / 3D and the start screen's Board row in step both ways,
// the line when 3D gave up, the drawing when the picture is missing, no 3D picture before Settings opens; 3 layers, Back, Escape, the back gesture, scroll and focus;
// deep links; 4 nothing cut off, 44 px targets, contrast >= 4.5 at 320 / 360 / 412 / desktop, three text sizes, light and dark, both languages; no Dutch page with English on it.
const { chromium } = require("playwright");
const port = +process.argv[2] || 9742, sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" && !c ? "  " + JSON.stringify(x).slice(0, 900) : ""}`); };
const VIEWS = ["main", "theme", "play", "review", "motion", "bots", "boards", "about"];
const LOOK = () => {
  const body = document.querySelector(".st-body"), z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, B = body.getBoundingClientRect();
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; }, name = (e) => `${e.id || e.className || e.tagName}: ${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 40)}`;
  const all = [...body.querySelectorAll("*")].filter((e) => !e.closest("svg") && vis(e));
  const cut = all.filter((e) => (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== "inline" && !e.closest(".sh-profile-av, .avatar, .bt-av, .bp-dots, .sh-meter")) || e.getBoundingClientRect().right > B.right + 1 || e.getBoundingClientRect().left < B.left - 1).map(name);
  const small = [...body.querySelectorAll("button, a, summary, input[type=range]")].filter(vis).filter((b) => b.getBoundingClientRect().height / (b.currentCSSZoom ? 1 : 1) < 43.5 || b.getBoundingClientRect().width < 43.5).map((b) => `${name(b)} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`);
  const checks = [...body.querySelectorAll("input[type=checkbox]")].filter(vis).filter((b) => b.closest("label").getBoundingClientRect().height < 43.5).map((b) => b.id);
  const kids = [...body.children].filter(vis).map((e) => e.getBoundingClientRect()), gaps = kids.slice(1).map((r, i) => Math.round((r.top - kids[i].bottom) / z));
  const hit = []; const rows = [...body.querySelectorAll(".sh-group-card > *")].filter(vis).map((e) => e.getBoundingClientRect()); rows.forEach((r, i) => { const n = rows[i + 1]; if (n && n.top < r.bottom - 1) hit.push(i); });
  // contrast of every text on the nearest painted background
  const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = (c) => { const [r, g, b] = c.map((x) => x / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const over = (a, b) => a.slice(0, 3).map((x, i) => x * a[3] + b[i] * (1 - a[3]));
  const bg = (e) => { const st = []; for (let p = e; p; p = p.parentElement) { const c = rgba(getComputedStyle(p).backgroundColor); if (c[3] > 0) st.push(c); if (c[3] > 0.99) break; } let o = [255, 255, 255]; st.reverse().forEach((c) => { o = over(c, o); }); return o; };
  const low = []; for (const e of all) { if (![...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) continue; if (e.closest(":disabled, .st-volume.off, .sh-profile-av, .off")) continue; const b = bg(e), f = over(rgba(getComputedStyle(e).color), b), a = lum(f), c = lum(b), r = (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05); if (r < 4.5) low.push(`${name(e)} ${r.toFixed(2)}`); }
  return { cut: cut.slice(0, 6), small, checks, gaps, hit, low: low.slice(0, 8), screens: +(body.scrollHeight * z / innerHeight).toFixed(2), dash: /—/.test(body.innerText), text: body.innerText };
};
(async () => {
  const b = await chromium.launch(), errors = [];
  const open = async ({ w = 360, h = 780, lang = "en", pal = "light", ts = "compact", mobile = true, ls = {}, block = false } = {}) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    await ctx.addInitScript((o) => { Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, value: () => true }); if (sessionStorage.__t) return; sessionStorage.__t = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); }, { colonist_sound: "on", colonist_lang: lang, "colonist.palette": pal, "colonist.intro": "done", "colonist.welcomed": "1", "colonist.autoDarkToast": "1", colonist_textsize: ts, ...ls });
    const page = await ctx.newPage(), got = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("request", (r) => { if (/start3d|src\/board3d\/|three-board3d/.test(r.url())) got.push(r.url().split("/").pop()); });
    if (block) await page.route(/start3d/, (r) => r.abort());
    await page.goto(`http://localhost:${port}/index.html?lbapi=http://localhost:1`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 60000 }); await sleep(300);
    const G = (f, a) => page.evaluate(f, a), set = async (v) => { await G((v) => window.__colonistGame.settingsUI.open(v), v); await sleep(420); }, get = (k) => G((k) => localStorage.getItem(k), k);
    return { ctx, page, G, got, set, get, view: () => G(() => window.__colonistGame.settingsUI.el && window.__colonistGame.settingsUI.view) };
  };

  // 1. every setting: [where, what to press, key, what is stored]
  let p = await open(); const press = (sel) => p.G((s) => document.querySelector(`.sh-settings ${s}`).click(), sel);
  const SET = [
    ["main", '[data-b3d="3d"]', "colonist_board3d", "3d"], ["main", '[data-b3d="flat"]', "colonist_board3d", "flat"], ["main", "[data-life]", "colonist.boardLife", "off"],
    ["main", '[data-pal="night"]', "colonist.palette", "night"], ["main", '[data-pal="auto"]', "colonist.paletteAuto", "on"], ["main", '[data-pal="light"]', "colonist.paletteAuto", "off"],
    ["main", '[data-ts="large"]', "colonist_textsize", "large"], ["main", '[data-ts="compact"]', "colonist_textsize", "compact"], ["main", '[data-lang="nl"]', "colonist_lang", "nl"], ["main", '[data-lang="en"]', "colonist_lang", "en"],
    ["main", "#soundToggle", "colonist_sound", "off"], ["main", "[data-haptics]", "colonist_haptics", "off"],
    ["theme", '[data-theme-id="B"]', "colonist.theme", "B"], ["theme", '[data-theme-id="A"]', "colonist.theme", "A"], ["theme", '[data-palette="vivid"]', "colonist.palette", "vivid"], ["theme", '[data-palette="auto"]', "colonist.paletteAuto", "time"], ["theme", '[data-pal-auto="system"]', "colonist.paletteAuto", "on"], ["theme", '[data-palette="light"]', "colonist.palette", "light"],
    ["play", '[data-cm="always"]', "colonist.confirmMode", "always"], ["play", '[data-um="always"]', "colonist.undoMode", "always"], ["play", '[data-um="timed"]', "colonist.undoMode", null], ["play", "#aiAnalysisToggle", "colonist.aiAnalysis", "on"], ["play", "#aiAnalysisToggle", "colonist.aiAnalysis", "off"], ["play", "[data-explain]", "colonist.explain", "off"],
    ["review", '[data-live="chips"]', "colonist_live_win", "chips"], ["review", "[data-refine]", "colonist_live_refine", "off"], ["review", "[data-rvauto]", "colonist_review_auto", "off"], ["review", '[data-rvlevel="deep"]', "colonist_review_depth", "deep"], ["review", '[data-rvspots="fast"]', "colonist_review_spots", "fast"], ["review", '[data-pts="4"]', "colonist_recap_points", "4"],
    ["motion", '[data-motion="reduced"]', "colonist.motion", "reduced"], ["motion", '[data-motion="full"]', "colonist.motion", "full"], ["motion", "[data-avanim]", "colonist.avatarAnim", "off"], ["motion", '[data-shake-lv="firm"]', "colonist_shake", "firm"], ["motion", "[data-flip-end]", "colonist_flip_end", "on"]];
  const before = await p.G(() => Object.keys(localStorage)); // the defaults, seen on the page before anything is pressed
  await p.set("main"); const d0 = await p.G(() => [document.querySelector('[data-b3d="flat"]').ariaChecked, document.querySelector("[data-life]").ariaChecked, document.querySelector("#soundToggle").checked, document.querySelector("[data-haptics]").ariaChecked, document.querySelector("#speedRange").value]); ok(d0.join() === "true,true,true,true,93", "defaults of the main page", d0);
  await p.set("review"); const d1 = await p.G(() => [...document.querySelectorAll(".st-body [aria-checked=true]")].map((x) => Object.values(x.dataset)[0] || Object.keys(x.dataset)[0])); ok(d1.join() === "off,refine,rvauto,std,all,2" || d1.join() === "off,refine,rvauto,std,all,3", "defaults of Review and win chance", d1);
  await p.set("play"); const d2 = await p.G(() => [...document.querySelectorAll(".st-body [aria-checked=true]")].map((x) => Object.values(x.dataset)[0] || Object.keys(x.dataset)[0])); ok(d2.join() === "unsure,timed,explain", "defaults of During the game", d2);
  let cur = "play"; for (const [v, sel, key, want] of SET) { if (cur !== v) { await p.set(v); cur = v; } const there = await p.G((s) => !!document.querySelector(`.sh-settings ${s}`), sel); if (!there) { ok(false, `${v}: ${sel} is there`); continue; } await press(sel); await sleep(sel.includes("lang") ? 900 : 120); const s = await p.get(key); ok(s === want, `${v}: ${sel} writes ${key} = ${want}`, s); }
  await p.set("main"); await p.G(() => { const s = document.querySelector("#speedRange"); s.value = "20"; s.dispatchEvent(new Event("change")); document.querySelector("#soundToggle").click(); const v = document.querySelector("#volumeRange"); v.value = "30"; v.dispatchEvent(new Event("input")); }); ok(await p.get("colonist.botSpeed") === "20", "Bot speed is stored"); ok(Math.abs(+(await p.get("colonist_volume")) - 0.3) < 0.001 || await p.get("colonist_volume") === "30", "Volume is stored", await p.get("colonist_volume"));
  const values = await p.G(() => Object.fromEntries([...document.querySelectorAll("#shMoreH ~ .sh-group-card [data-go]")].map((x) => [x.dataset.go, x.querySelector("small")?.innerText])));
  ok(/^Confirming: always · Undo: 8 seconds$/.test(values.play) && /^Win chance: on players · Review: deep$/.test(values.review) && /^Motion: full · Shake: firm$/.test(values.motion) && /^Version \d/.test(values.about) && Object.values(values).every(Boolean), "the link rows show the current values", values);
  for (const [v, sel] of [["main", '[data-go="character"]'], ["main", '[data-go="intro"]'], ["bots", '[data-go="profiles"]'], ["bots", "#aiStrategyPanel .bs-card"], ["boards", '[data-go="export"]'], ["boards", ".glb-set [data-glb-set=open]"], ["boards", ".plb-set [data-lb-set=nick]"], ["about", "[data-upd-check]"], ["about", 'a[href="./lab.html"]'], ["about", "#nextTurnBtn"], ["about", "#autoplayBtn"], ["about", ".st-vpinfo"]]) { await p.set(v); ok(await p.G((s) => !!document.querySelector(`.sh-settings ${s}`), sel), `${v}: ${sel} is there`); }
  ok(before.length > 0 && !(await p.G(() => Object.keys(localStorage).some((k) => /w85|settings/i.test(k)))), "no new key"); await p.ctx.close();

  // 2. Board
  p = await open({ lang: "nl" }); ok(p.got.length === 0, "Flat: no 3D picture or code before Settings opens", p.got);
  await p.page.locator(".sh-gear").first().tap(); await sleep(900); const pics = await p.G(() => [...document.querySelectorAll(".st-b3d-pic img")].map((i) => i.naturalWidth > 0)); ok(pics.join() === "true,true,true" && p.got.join() === "island.webp", "Settings: the drawing, and one 3D picture", [pics, p.got]);
  const st = () => p.G(() => [[...document.querySelectorAll(".st-b3d [data-b3d]")].map((x) => x.getAttribute("aria-checked")).join(), document.querySelector("#shB3T")?.innerText, document.querySelector("#shLbT small")?.innerText, document.querySelector('[data-go="theme"]')?.innerText]), home = () => p.G(() => [...document.querySelectorAll('.sh-home [data-q^="b3d:"]')].map((x) => x.getAttribute("aria-checked")).join());
  let s = await st(); ok(s[0] === "true,false" && /3D kun je/.test(s[1]) && /Bootjes/.test(s[2]), "Flat is on", s);
  await p.page.locator('.st-b3d [data-b3d="3d"]').tap(); await sleep(400); s = await st(); ok(s[0] === "false,true" && /Kies je een plek/.test(s[1]) && /Alleen op het platte bord/.test(s[2]) && /In 3D is het land altijd hetzelfde/.test(s[3]), "3D picked: the lines say what applies", s); ok(await home() === "false,true", "the start screen follows");
  await p.page.locator(".sh-settings .st-close").tap(); await sleep(400); await p.page.locator('.sh-home [data-q="b3d:flat"]').tap(); await sleep(200); await p.page.locator(".sh-gear").first().tap(); await sleep(500); s = await st(); ok(s[0] === "true,false" && /Bootjes/.test(s[2]), "Flat picked on the start screen: Settings follows", s);
  await p.page.locator('.st-b3d [data-b3d="3d"]').tap(); await sleep(200); await p.G(() => { const v = window.__colonistGame._b3d; v.gaveUp = true; v.dead = "x"; document.dispatchEvent(new CustomEvent("colonist:board3d")); }); await sleep(200); s = await st(); ok(s[0] === "true,false" && /werkte hier niet/.test(s[1]), "3D gave up: Flat is on and the page says why", s);
  await p.page.locator('.st-b3d [data-b3d="3d"]').tap(); await sleep(300); s = await st(); ok(s[0] === "false,true", "a tap on 3D tries again", s); await p.ctx.close();
  p = await open({ block: true }); await p.set("main"); await sleep(300); ok(await p.G(() => !document.querySelector(".st-b3d-3d") && [...document.querySelectorAll(".st-b3d-2d")].every((i) => i.naturalWidth > 0)), "no 3D picture: the drawing stays"); await p.ctx.close();
  p = await open({ pal: "night" }); await p.set("main"); await sleep(300); ok(p.got.join() === "island-night.webp", "dark: the night picture", p.got); await p.ctx.close();

  // 3. layers, back, deep links
  p = await open(); await p.page.locator(".sh-gear").first().tap(); await sleep(450);
  for (const v of VIEWS.slice(1)) { await p.page.locator(`.sh-settings [data-go=${v}]`).tap(); await sleep(250); const t = await p.G(() => [document.querySelector(".sh-appbar h1").textContent, document.querySelector(".st-close").getAttribute("aria-label"), document.querySelector(".st-body").scrollTop]); ok(await p.view() === v && t[1] === "Back to Settings" && t[2] === 0, `${v} opens at its top`, t); const top = v === "about"; if (v === "play") await p.page.keyboard.press("Escape"); else if (v === "review") await p.page.goBack(); else await p.page.locator(".sh-settings .st-close").tap(); await sleep(350); const a = await p.G(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return [e.dataset.go, r.top >= 0 && r.bottom <= innerHeight]; }); ok(await p.view() === "main" && a[0] === v && a[1], `Back from ${v}: the page, on the row you came from`, [a, top]); }
  await p.page.keyboard.press("Escape"); await sleep(300); ok(!(await p.view()), "Escape on the page closes Settings");
  for (const v of ["bots", "about"]) { await p.set(v); ok(await p.view() === v, `open("${v}") lands in ${v}`); } await p.set("game"); ok(await p.view() === "main" && await p.G(() => { const r = document.querySelector("#shGameH").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }), 'open("game") shows the Game group'); await p.set("look"); ok(await p.G(() => document.querySelector(".st-body").scrollTop === 0), 'open("look") is the top');
  await p.G(() => { const g = window.__colonistGame; g.settingsUI.close(); g.settingsUI.open("look", { from: "pause" }); }); await sleep(300); await p.G(() => window.__colonistGame.settingsUI.go("review")); await p.G(() => window.__colonistGame.settingsUI.backStep()); ok(await p.view() === "main", "from Pause: a layer goes back to the page first");
  await p.set("main"); await p.G(() => document.querySelector('[data-pal="night"]').focus()); await p.page.keyboard.press("Enter"); await sleep(200); ok(await p.G(() => document.activeElement.dataset.pal === "night"), "the keyboard stays on the choice after it redraws the page"); await p.ctx.close();

  // 4. sizes
  const EN = /\b(the|your|Off|Always|Settings|Board|Review|Undo|Version|Shake|Motion|Leaderboard)\b/;
  for (const o of [{ w: 360, lang: "nl" }, { w: 360, lang: "nl", pal: "night", ts: "large" }, { w: 320, h: 640, lang: "nl", ts: "large" }, { w: 320, h: 640, lang: "nl" }, { w: 412, h: 923, pal: "night" }, { w: 412, h: 923, ts: "normal" }, { w: 360, lang: "nl", ts: "normal" }, { w: 1280, h: 800, mobile: false }, { w: 1280, h: 800, mobile: false, pal: "night", lang: "nl", ts: "large" }]) {
    const tag = `${o.w} ${o.lang || "en"} ${o.pal || "light"} ${o.ts || "compact"}`; p = await open({ ...o, ls: { colonist_board3d: o.w === 412 ? "3d" : "flat" } });
    for (const v of VIEWS) {
      await p.set(v); const r = await p.G(LOOK);
      ok(!r.cut.length, `[${tag}] ${v}: nothing cut off`, r.cut); ok(!r.small.length && !r.checks.length, `[${tag}] ${v}: targets of 44 px`, [r.small, r.checks]); ok(!r.hit.length, `[${tag}] ${v}: rows do not overlap`, r.hit); ok(new Set(r.gaps).size <= 1, `[${tag}] ${v}: equal gaps`, r.gaps); ok(!r.low.length, `[${tag}] ${v}: contrast >= 4.5`, r.low); ok(!r.dash, `[${tag}] ${v}: no em dash`);
      if (v === "main") { console.log(`     ${tag}: ${r.screens} screens`); if (o.w === 360 && !o.ts) ok(r.screens <= 2.25, "360x780: about two screens (with the leaderboard and report rows on)", r.screens); }
      if (o.lang === "nl" && !["bots", "about"].includes(v)) { const bad = r.text.split("\n").filter((l) => EN.test(l)); ok(!bad.length, `[${tag}] ${v}: all Dutch`, bad); }
    }
    await p.ctx.close();
  }
  ok(!errors.length, "no page errors", errors); await b.close(); console.log(`${total - fails}/${total} ok`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
