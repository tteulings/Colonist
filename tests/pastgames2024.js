// v2.0.24 Past games without the game sheet.  node tests/pastgames2024.js PORT   (server: node tests/serve.mjs ROOT PORT; env SHOTS=dir for the ⋯ menu screenshots)
//   Open on an unfolded row lands on the post-game review in one tap (a game without a recording: its end screen); the ⋯ menu has Replay, Stats,
//   star (persists), Export file (downloads, with its size) and Delete (asks, then removes); keyboard (arrows, Escape) works; no overflow at 360 and 412; NL; no page errors.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8931, FIX = path.join(__dirname, "fixtures", "post199"), SHOTS = process.env.SHOTS, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); if (!c) fails += 1; };
const j = JSON.parse(fs.readFileSync(path.join(FIX, "r1.json"), "utf8")), { meta, format, v, calib, ...rec } = j;
const meta2 = { ...meta, id: `${meta.id}x`, rec: false, acc: null, end: meta.end - 86400000 }; // a game without a recording (no review possible)
(async () => {
  const b = await chromium.launch();
  for (const [w, h, lang, pal] of [[412, 923, "en", "night"], [360, 780, "nl", "light"]]) {
    const tag = `${lang} ${w}x${h} ${pal}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", acceptDownloads: true });
    const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(({ lang, pal }) => { try { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", lang); localStorage.setItem("colonist_recap_lang", lang); localStorage.setItem("colonist.palette", pal); localStorage.setItem("colonist.intro", "done"); } catch (_) {} }, { lang, pal });
    const G = (f, a) => page.evaluate(f, a);
    const boot = async () => { await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); await sleep(500); };
    const list = async (id) => { await G(() => { const g = window.__colonistGame; g._rvCloseReview?.(true); g._rpExit?.(true); g.removeGameOverOverlay?.(); g._histView = null; g._pxHopen = null; g._pxHmenu = null; g.histOpen(); }); await page.waitForSelector(".hs [data-pxhg]"); await sleep(300); if (id) { await page.locator(`[data-pxhg="${id}"]`).tap(); await page.waitForSelector(`[data-pxhopen="${id}"]`); await sleep(150); } };
    const overflow = () => G(() => { const de = document.documentElement, hs = document.querySelector(".hs .hs-scroll"); const wide = [...document.querySelectorAll(".hs .px-hg.open *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5); }).map((e) => e.className?.baseVal ?? e.className).slice(0, 4); return { page: de.scrollWidth > de.clientWidth, list: hs ? hs.scrollWidth > hs.clientWidth + 1 : null, wide }; });
    await boot();
    await G(async ({ meta, meta2, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); await H.put({ ...meta2 }, { state: rec.state }, { quiet: true }); }, { meta, meta2, rec });

    // 1. Open: one tap from the unfolded row to the review
    await list(meta.id);
    const btn = await G((id) => { const o = document.querySelector(`[data-pxhopen="${id}"]`), m = document.querySelector(`[data-pxhmore="${id}"]`), r = (e) => e.getBoundingClientRect(); return { open: o.textContent.trim(), oh: r(o).height, mw: r(m).width, mh: r(m).height, pop: m.getAttribute("aria-haspopup"), exp: m.getAttribute("aria-expanded"), lbl: m.getAttribute("aria-label") }; }, meta.id);
    ok(btn.oh >= 44 && btn.mw >= 44 && btn.mh >= 44, `${tag}: Open and ⋯ are 44px targets`, btn);
    ok(btn.pop === "menu" && btn.exp === "false" && (lang === "nl" ? /Meer voor dit spel/.test(btn.lbl) : /More for this game/.test(btn.lbl)), `${tag}: ⋯ has aria-haspopup=menu, aria-expanded, a ${lang} label`, btn);
    await page.locator(`[data-pxhopen="${meta.id}"]`).tap();
    const t0 = Date.now(); const rv = await page.waitForSelector(".rv .rv-tabs", { timeout: 30000 }).then(() => true).catch(() => false);
    ok(rv && !(await G(() => !!document.querySelector(".hs-sheet"))), `${tag}: Open lands on the post-game review in one tap (no game sheet)`, Date.now() - t0);
    await sleep(900);
    const res = await G(() => { const c = document.querySelector(".rv .px-verdict .px-stand"); return c ? { rows: c.querySelectorAll("li").length, pts: [...c.querySelectorAll(".pt")].map((e) => e.textContent.trim()), lv: c.querySelectorAll(".nm small").length, txt: c.innerText.replace(/\s+/g, " ").slice(0, 160) } : null; });
    ok(res && res.rows === meta.seats.length && res.pts.every((t) => /^\d+$/.test(t)) && res.lv >= 1, `${tag}: the review Overview shows the final standings (${meta.seats.length} seats, points, bot levels)`, res);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `pastgames-review-${lang}-${w}x${h}-${pal}.png`) });

    // 2. a game without a recording: Open goes to its end screen
    await list(meta2.id);
    await page.locator(`[data-pxhopen="${meta2.id}"]`).tap();
    const end = await page.waitForSelector(".game-over-overlay", { timeout: 15000 }).then(() => true).catch(() => false);
    ok(end, `${tag}: a game without a recording opens on its end screen`);
    await sleep(600);

    // 3. the ⋯ menu
    await list(meta.id);
    await page.locator(`[data-pxhmore="${meta.id}"]`).tap(); await sleep(250);
    const mn = await G((id) => { const m = document.querySelector(".px-hmenu"), b = document.querySelector(`[data-pxhmore="${id}"]`); if (!m) return null; return { role: m.getAttribute("role"), ctl: b.getAttribute("aria-controls") === m.id, exp: b.getAttribute("aria-expanded"), items: [...m.querySelectorAll("[role=menuitem]")].map((e) => ({ k: e.dataset.pxhm, t: e.innerText.replace(/\s+/g, " ").trim(), h: e.getBoundingClientRect().height })), focus: document.activeElement?.dataset?.pxhm || null }; }, meta.id);
    ok(mn && mn.role === "menu" && mn.ctl && mn.exp === "true", `${tag}: ⋯ opens a role=menu that the button controls`, mn && { role: mn.role, exp: mn.exp });
    ok(mn && mn.items.map((x) => x.k).join() === "replay,stats,star,export,delete", `${tag}: menu items Replay, Stats, Star, Export, Delete`, mn?.items.map((x) => x.t));
    ok(mn && mn.items.every((x) => x.h >= 44), `${tag}: menu items are 44px tall`, mn?.items.map((x) => x.h));
    ok(mn && mn.focus === "replay", `${tag}: focus moves to the first item`, mn?.focus);
    const words = lang === "nl" ? [/Terugkijken/, /Cijfers/, /Bewaar met een ster/, /Exporteer bestand\s*[\d,.]+ (KB|B)/, /Verwijder/] : [/Replay/, /Stats/, /Keep with a star/, /Export file\s*[\d,.]+ (KB|B)/, /Delete/];
    ok(mn && words.every((re, i) => re.test(mn.items[i].t)), `${tag}: menu texts in ${lang} (export shows the size)`, mn?.items.map((x) => x.t));
    const ov = await overflow(); ok(!ov.page && !ov.list && !ov.wide.length, `${tag}: no overflow with the menu open`, ov);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.locator(".px-hg.open").scrollIntoViewIfNeeded(); await sleep(200); await page.screenshot({ path: path.join(SHOTS, `pastgames-menu-${lang}-${w}x${h}-${pal}.png`) }); }
    // keyboard
    await page.keyboard.press("ArrowDown"); const k1 = await G(() => document.activeElement?.dataset?.pxhm);
    await page.keyboard.press("End"); const k2 = await G(() => document.activeElement?.dataset?.pxhm);
    await page.keyboard.press("ArrowDown"); const k3 = await G(() => document.activeElement?.dataset?.pxhm);
    ok(k1 === "stats" && k2 === "delete" && k3 === "replay", `${tag}: arrow keys / End move through the menu (wraps)`, [k1, k2, k3]);
    await page.keyboard.press("Escape"); await sleep(250);
    const esc1 = await G((id) => ({ menu: !!document.querySelector(".px-hmenu"), list: !!document.querySelector(".hs"), focus: document.activeElement?.dataset?.pxhmore === id }), meta.id);
    ok(!esc1.menu && esc1.list && esc1.focus, `${tag}: Escape closes only the menu and gives focus back to ⋯`, esc1);
    // Star toggles and persists
    await page.locator(`[data-pxhmore="${meta.id}"]`).tap(); await sleep(200);
    await page.locator(`[data-pxhm="star"]`).tap(); await sleep(500);
    const st1 = await G((id) => ({ m: window.__colonistGame.hist.metas.find((x) => x.id === id)?.star, menu: !!document.querySelector(".px-hmenu"), pressed: document.querySelector('[data-pxhm="star"]')?.getAttribute("aria-pressed"), t: document.querySelector('[data-pxhm="star"]')?.innerText.trim(), rowStar: !!document.querySelector(`[data-pxhg="${id}"] .px-hstar`) }), meta.id);
    ok(st1.m === true && st1.menu && st1.pressed === "true" && /Unstar|Ster weg/.test(st1.t) && st1.rowStar, `${tag}: Star stars the game (menu stays, item says Unstar, the row shows a star)`, st1);
    await boot();
    const st2 = await G(async (id) => { const H = window.__colonistGame.hist; await H.open(); return H.metas.find((x) => x.id === id)?.star; }, meta.id);
    ok(st2 === true, `${tag}: the star persists after a reload`, st2);
    await list(meta.id); await page.locator(`[data-pxhmore="${meta.id}"]`).tap(); await sleep(200);
    await page.locator(`[data-pxhm="star"]`).tap(); await sleep(400);
    ok(await G((id) => !window.__colonistGame.hist.metas.find((x) => x.id === id)?.star, meta.id), `${tag}: Unstar removes the star`);
    // Export downloads
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 10000 }).catch(() => null), page.locator(`[data-pxhm="export"]`).tap()]);
    let dj = null; if (dl) { try { dj = JSON.parse(fs.readFileSync(await dl.path(), "utf8")); } catch (_) {} }
    ok(dl && /^colonist-\d{4}-\d\d-\d\d-.+\.json$/.test(dl.suggestedFilename()) && dj?.format === "colonist-game" && dj?.meta?.id === meta.id, `${tag}: Export file downloads the game as JSON`, dl?.suggestedFilename());
    // Replay
    await page.locator(`[data-pxhm="replay"]`).tap();
    const rp = await page.waitForFunction(() => !!window.__colonistGame._rpUi, null, { timeout: 15000 }).then(() => true).catch(() => false);
    ok(rp, `${tag}: Replay opens the replay`);
    await sleep(500);
    // Stats
    await list(meta.id); await page.locator(`[data-pxhmore="${meta.id}"]`).tap(); await sleep(200);
    await page.locator(`[data-pxhm="stats"]`).tap();
    ok(await page.waitForSelector("[data-rvtable]", { timeout: 20000 }).then(() => true).catch(() => false), `${tag}: Stats opens the end screen`);
    await sleep(500);
    // Delete asks, then removes
    await list(meta.id); await page.locator(`[data-pxhmore="${meta.id}"]`).tap(); await sleep(200);
    await page.locator(`[data-pxhm="delete"]`).tap(); await sleep(300);
    const d1 = await G((id) => ({ there: window.__colonistGame.hist.metas.some((x) => x.id === id), t: document.querySelector('[data-pxhm="delete"]')?.innerText.trim() }), meta.id);
    ok(d1.there && /Delete for good\?|Definitief verwijderen\?/.test(d1.t), `${tag}: Delete asks first`, d1);
    await page.locator(`[data-pxhm="delete"]`).tap(); await sleep(600);
    const d2 = await G((id) => ({ there: window.__colonistGame.hist.metas.some((x) => x.id === id), row: !!document.querySelector(`[data-pxhg="${id}"]`), menu: !!document.querySelector(".px-hmenu") }), meta.id);
    ok(!d2.there && !d2.row && !d2.menu, `${tag}: the second tap removes the game`, d2);
    if (lang === "nl") { const en = await G(() => document.querySelector(".hs")?.innerText.match(/\b(Open the|More for|Keep with|Export file|Delete)\b/)?.[0] || ""); ok(!en, `${tag}: no English left on the list`, en); }
    ok(!errs.length, `${tag}: no page errors`, errs.slice(0, 3));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
