// v2.0.3 live win chance: Off / Bar / On players.   node tests/live2003.js PORT   (server: node tests/serve.mjs ROOT PORT)   env SHOTS=dir for screenshots (dsf 2)
const { chromium } = require("playwright"); const path = require("path");
const { open, start, metrics, ok, sleep } = require("./live1999.js");
const port = +process.argv[2] || 9301, SHOTS = process.env.SHOTS;
const setMode = async (G, m) => { await G((m) => { localStorage.setItem("colonist_live_win", m); window.dispatchEvent(new CustomEvent("livewin-change", { detail: m })); }, m); await sleep(500); };
(async () => {
  const b = await chromium.launch(); const H = {};
  for (const [w, h] of [[360, 780], [412, 923]]) for (const n of [4, 6]) {
    const nl = w === 360, tag = `${w}x${h} ${n}p`;
    const A = await open(b, w, h, { lang: nl ? "nl" : "en", pal: nl ? "day" : "night", live: "bar" }); const { G, page } = A;
    await start(A, n); await page.waitForFunction(() => !!document.querySelector("#liveBar") && !document.querySelector("#liveBar").hidden, null, { timeout: 15000 }); await sleep(300);
    await G(() => document.querySelector(".chip-hint-x")?.click()); await sleep(200);
    const read = async () => { const m = await metrics(G); const bar = await G(() => { const e = document.querySelector("#liveBar"); if (!e) return null; const r = e.getBoundingClientRect(); return { h: r.height, hid: e.hidden || !r.height, segs: e.querySelectorAll(".lb-seg").length, txt: [...e.querySelectorAll(".lb-seg b")].map((x) => x.textContent), label: e.querySelector(".lb-depth").textContent, aria: e.getAttribute("aria-label"), over: e.scrollWidth > e.clientWidth + 1 || r.right > innerWidth + .5 }; }); return { ...m, bar }; };
    const bar = await read();
    ok(bar.bar && !bar.bar.hid && bar.bar.segs === n && bar.bar.h <= 15, `${tag} Bar: bar shown, ${n} segments, height <= 15 (v2.0.31: 14 px, was 10)`, { h: bar.bar?.h, segs: bar.bar?.segs });
    ok(bar.pct.length === 0 && bar.over === 0 && !bar.docOver && !bar.bar.over, `${tag} Bar: no pills, no overflow`);
    ok(bar.bar.label === (nl ? "snel" : "quick") || /×$/.test(bar.bar.label), `${tag} Bar: model label`, bar.bar.label);
    const wide = bar.bar.txt.filter(Boolean); ok(wide.every((x) => /^\d+%$/.test(x)), `${tag} Bar: % only where shown`, bar.bar.txt);
    // segments with % are wide enough (>= 13%): check with a skewed model
    await G(() => { const g = window.__colonistGame; const k = g.players.length; const w = g.players.map((_, i) => (i === 0 ? 0.6 : 0.4 / (k - 1))); g._lbDraw(w, 0); }); await sleep(800);
    const sk = await G(() => [...document.querySelectorAll("#liveBar .lb-seg")].map((s) => ({ t: s.textContent, w: Math.round(s.getBoundingClientRect().width), sw: s.scrollWidth, cw: s.clientWidth })));
    ok(sk.every((s) => !s.t || s.sw <= s.cw + 1), `${tag} Bar: the % fits inside its segment`, sk.map((s) => s.t + "/" + s.w).join(" "));
    await G(() => { const g = window.__colonistGame; g._lbDraw(g.players.map(() => 1 / g.players.length), 0); }); await sleep(700);
    if (SHOTS && n === 4 && w === 412) { await page.screenshot({ path: path.join(SHOTS, "bar-412x923-en-night-game.png") }); }
    H[`${w} ${n}p bar`] = bar.board.h;
    // switch to On players: applied synchronously in the same task as the event (no render() call, no wait)
    const sync = await G(() => { const g = window.__colonistGame; let rn = 0; const r = g.render; g.render = function (...a) { rn++; return r.apply(this, a); };
      localStorage.setItem("colonist_live_win", "chips"); window.dispatchEvent(new CustomEvent("livewin-change", { detail: "chips" }));
      const o = { rn, pills: document.querySelectorAll(".pstrip .pchip .lb-pct").length, barHidden: document.querySelector("#liveBar").hidden }; g.render = r; return o; });
    ok(sync.rn === 0 && sync.pills === n && sync.barHidden, `${tag}: Bar -> On players applies at once, without render()`, sync);
    await sleep(500);
    const chips = await read();
    ok(chips.pct.length === n && chips.pctOver === 0 && chips.over === 0 && !chips.docOver && (!chips.bar || chips.bar.hid), `${tag} On players: pills, no bar, no overflow`, chips.pct);
    H[`${w} ${n}p chips`] = chips.board.h;
    await setMode(G, "off"); await sleep(200);
    const off = await read();
    ok(off.pct.length === 0 && (!off.bar || off.bar.hid) && off.over === 0, `${tag} Off: neither pills nor bar`);
    H[`${w} ${n}p off`] = off.board.h;
    ok(off.board.h >= chips.board.h && chips.board.h >= bar.board.h, `${tag}: board heights Off >= On players >= Bar`, { off: off.board.h, chips: chips.board.h, bar: bar.board.h });
    ok(off.board.h - bar.board.h <= 15, `${tag}: the bar costs <= 15 px of board (v2.0.31: a 14 px bar, was 10)`, off.board.h - bar.board.h);
    await setMode(G, "bar"); await sleep(500);
    const back = await read(); ok(back.bar && !back.bar.hid && back.pct.length === 0 && back.board.h === bar.board.h, `${tag}: Off -> Bar returns the bar at the same board height`, back.board.h);
    // Settings row
    if (n === 4) {
      await G(() => window.__colonistGame.settingsUI.open("review")); await sleep(600);
      const row = await G(() => { const r = [...document.querySelectorAll(".sh-set-row")].find((e) => /Live win|Live winkans/.test(e.textContent)); if (!r) return null; r.scrollIntoView({ block: "center" }); const bs = [...r.querySelectorAll(".sh-seg button")]; return { t: r.querySelector("b").textContent, btn: bs.map((x) => x.textContent), on: bs.find((x) => x.classList.contains("on"))?.textContent }; });
      if (row) {
        ok(JSON.stringify(row.btn) === JSON.stringify(nl ? ["Uit", "Balk", "Bij spelers"] : ["Off", "Bar", "On players"]) && row.t === (nl ? "Live winkans" : "Live win chance") && row.on === (nl ? "Balk" : "Bar"), `${tag}: Settings row text and selection`, row);
        await page.locator(".sh-set-row", { hasText: nl ? "Live winkans" : "Live win chance" }).locator(".sh-seg button").nth(2).tap(); await sleep(500);
        ok((await G(() => localStorage.getItem("colonist_live_win"))) === "chips", `${tag}: tapping On players stores chips`);
        await page.locator(".sh-set-row", { hasText: nl ? "Live winkans" : "Live win chance" }).locator(".sh-seg button").nth(1).tap(); await sleep(500);
        if (SHOTS && w === 412) await page.screenshot({ path: path.join(SHOTS, "settings-row-412x923-en-night.png") });
      } else ok(false, `${tag}: Settings row found`);
    }
    // migration
    const mig = await G(async () => { const m = await import("/src/live-bar.js"); const o = {}; for (const v of ["on", "off", "bar", "chips", null, "junk"]) { if (v === null) localStorage.removeItem("colonist_live_win"); else localStorage.setItem("colonist_live_win", v); o[String(v)] = m.liveWinMode(); } return o; });
    ok(mig.on === "bar" && mig.off === "off" && mig.bar === "bar" && mig.chips === "chips" && mig.null === "off" && mig.junk === "off", `${tag}: migration on->Bar, off->Off, unset->Off`, mig);
    ok(!A.errs.length, `${tag}: no page errors`, A.errs.slice(0, 2));
    await A.ctx.close();
  }
  console.log("board heights", JSON.stringify(H)); await b.close(); process.exit(require("./live1999.js").fails() ? 1 : 0);
})();
