// v2.0.41 the overview boards of the post-game review (src/post-board.js).   node tests/movesboard2041.js PORT   (server: node tests/serve.mjs ROOT PORT)
//   QUICK=1: 360x780 only, light only.   ONLY=classic,sea,...   SHOTS=dir: the top of the Moves and Start tabs (S24 360x780 and Pixel 9 412x923, deviceScaleFactor 2; classic and Seafarers)
//   Games: tests/fixtures/post199/r1 (classic 4 players) and tests/fixtures/board2010/*.json (Seafarers, 5-6 players, a Random shape). Per game, size, language and theme:
//   Moves tab ("Your moves on the board"):
//     - the whole board of THAT game is drawn (every land hex), fits the card (no sideways scroll), map text >= 11 px, card text >= 11.5 px, taps >= 40 px
//     - one verdict mark per located move of the player (the model's decisions with a Move quality and a settlement / city / road / ship spot), on its recorded spot,
//       with the quality of the same move's row in "All moves in order"; the legend counts = the marks per quality = the list rows of those moves per quality
//     - a faint better spot for every Weaker / Mistake / Blunder move whose better move has another spot
//     - the start row: the same facts as the Start tab (su.after, su.fair, su.anchor) and the Moves head (startCost); every pick chip = the Start tab's pick switch (Good pick or its cost)
//     - taps: a mark lights up and shows its row under the board; "Find it in the list" lights the list row; a pick chip lights its mark; the selection survives a redraw;
//       a move opened from the list is selected when the tab comes back; View board stays open over a redraw
//     - while the review is still computing (results cut to the first few): the card draws what is ready, no errors
//   Start tab ("Start on the board"): every set-up pick of the player on its recorded vertex (with its road or ship), the best spots of each pick = the Start tab's own shortlist (top 3, same win
//     chance text as the pick card's rows, the gold "Best" marker of the pick card's map on the same vertex), a pick that was the best spot is marked as best; drawn before the model exists too.
//   Polish: no two verdict badges closer than 24 px (collision avoidance), no badge on a better spot; the start tag only when the box's own numbers agree (a hard start below the
//     fair share, a strong one above it); every spot labelled by rank ("1a" = best), the pick's own token too, no rank missing; the pick cards have no map of their own and their rows
//     carry the board's labels and light their spot on the board (ranks 4 and 5 too).
//   Spel (v2.0.43, was the Overview): the Move quality table's Start row (first footer row): every seat's start picks cost (startCost), coloured by START_TONE; a tap opens the
//     Start tab on your own page; the table fits with no sideways scroll (5+ players compact). SHOTS also: overview-{classic,six}-{s24,pixel9}-nl-{light,dark}.png.
//   No console errors.
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8792, SHOTS = process.env.SHOTS, FX = path.join(__dirname, "fixtures");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const GAMES = [["post199/r1", "classic"]];
const extra = path.join(FX, "board2010"); if (fs.existsSync(extra)) fs.readdirSync(extra).filter((f) => f.endsWith(".json")).sort().forEach((f) => GAMES.push([`board2010/${f.replace(".json", "")}`, f.replace(".json", "")]));
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
const SHOT_GAMES = new Set(["classic", "sea"]);

const SCAN = (sel) => {
  const root = document.querySelector(sel); if (!root) return null;
  const vis = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.hidden) return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const iss = [], W = innerWidth;
  if (document.documentElement.scrollWidth > W + 1) iss.push(`page scrolls sideways ${document.documentElement.scrollWidth}>${W}`);
  document.querySelectorAll(".rv-scroll").forEach((s) => { if (s.scrollWidth > s.clientWidth + 1) iss.push(`scroller overflows ${s.scrollWidth}>${s.clientWidth}`); });
  root.querySelectorAll("*").forEach((el) => { if (!vis(el)) return; const r = el.getBoundingClientRect(); if (r.right > W + 1 || r.left < -1) iss.push(`out of view: ${el.tagName}.${String(el.className?.baseVal ?? el.className).slice(0, 24)} ${Math.round(r.left)}..${Math.round(r.right)}`); });
  root.querySelectorAll(".px-mapw").forEach((w) => { if (w.scrollWidth > w.clientWidth + 1) iss.push(`map scrolls ${w.scrollWidth}>${w.clientWidth}`); });
  const small = new Set(), tw = document.createTreeWalker(root, 4);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { const el = n.parentElement; if (!el || !n.nodeValue.trim() || el.closest("svg") || !vis(el)) continue; const fs = parseFloat(getComputedStyle(el).fontSize), chart = !!el.closest("[data-sc] .sc-cols .sc-l"); if (fs < (chart ? 9.99 : 11.49)) small.add(`${fs}px "${n.nodeValue.trim().slice(0, 20)}"`); } // w48 R1 only a column's label under it (10 px: up to ~20 columns share 290 px at 360); its number is 11.5 px (dropped under 16 px: the tip and the board's ghost repeat it at 12 px). The axis, the draft dots and every other word of the chart: 11.5 px
  root.querySelectorAll("svg text").forEach((el) => { if (!vis(el)) return; const sv = el.ownerSVGElement, k = sv.getBoundingClientRect().width / (sv.viewBox.baseVal.width || 1), fs = parseFloat(getComputedStyle(el).fontSize) * k; if (fs < 11.0) small.add(`svg ${fs.toFixed(1)}px "${el.textContent.slice(0, 8)}"`); });
  const taps = new Set(); root.querySelectorAll("button").forEach((el) => { if (!vis(el) || el.matches("[data-sc] .sc-c")) return; /* w48 only the chart's columns: narrow by design (every spot on one screen at 360); a finger slides along them (scrub) and each spot can be tapped on the board instead. The turn-order chips are 40 px */ const r = el.getBoundingClientRect(); if (r.height < 39.5 || r.width < 39.5) taps.add(`${Math.round(r.width)}x${Math.round(r.height)} ${(el.innerText || "").replace(/\s+/g, " ").slice(0, 20)}`); });
  const cl = root.cloneNode(true); cl.querySelectorAll(".mt, [hidden]").forEach((e) => e.remove()); // (the move texts are the list's own words: "Road Wool 11 \u2013 Wool 11")
  return { iss: [...new Set(iss)], small: [...small], taps: [...taps], text: root.innerText, own: cl.textContent };
};

(async () => {
  const b = await chromium.launch();
  const SIZES = process.env.QUICK ? [[360, 780]] : [[360, 780], [412, 923]], THEMES = process.env.QUICK ? ["light"] : ["light", "dark"];
  for (const [w, h] of SIZES) for (const lang of ["en", "nl"]) for (const th of THEMES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    for (const [fx, short] of GAMES) {
      if (ONLY && !ONLY.includes(short)) continue;
      const tag = `${w}x${h} ${lang} ${th} ${short}`;
      const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      await page.addInitScript(({ l, th }) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); if (th === "dark") localStorage.setItem("colonist.palette", "night"); }, { l: lang, th });
      await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      const j = JSON.parse(fs.readFileSync(path.join(FX, fx + ".json"), "utf8")); const { meta, format, v, ...rec } = j;
      await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await sleep(500);
      const opened = await page.waitForSelector(".rv .rv-tabs", { timeout: 90000 }).then(() => true, () => false); ok(opened, `${tag}: the review opens`); if (!opened) { await page.close(); continue; } await sleep(1200);
      const G = (fn, a) => page.evaluate(fn, a);
      const tab = async (t) => { await G((t) => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = t; g._rvDrawReview(); }, t); await sleep(600); };
      const shot = async (name) => { if (!SHOTS || !SHOT_GAMES.has(short)) return; fs.mkdirSync(SHOTS, { recursive: true }); await G(() => { const s = document.querySelector(".rv-scroll"); if (s) s.scrollTop = 0; }); await sleep(250); await page.screenshot({ path: path.join(SHOTS, `${name}-${short}-${w === 360 ? "s24" : "pixel9"}-${lang}-${th}.png`) }); };

      // ── what the model says (independent of the board code) ──
      const E = await G(async () => {
        const g = window.__colonistGame, I = await import("/src/post-model.js"), C = await import("/src/review/coach-rules.js"), m = I.modelOf(g, g._rvPid);
        const loc = (x) => !!x && (x.node != null || x.city != null || x.edge != null), at = (x) => (x.edge != null ? `e${x.edge}` : `n${x.city ?? x.node}`);
        const marks = m.ds.filter((d) => d.k !== "robber" && C.qualityOf(d) && loc(d.x?.focus)).map((d) => ({ i: d.i, q: C.qualityOf(d), at: at(d.x.focus) }));
        const ghosts = m.ds.filter((d) => d.k !== "robber" && ["weak", "mistake", "blunder"].includes(C.qualityOf(d)) && !d.same && loc(d.x?.best?.focus) && (!loc(d.x?.focus) || at(d.x.best.focus) !== at(d.x.focus))).map((d) => ({ i: d.i, at: at(d.x.best.focus) }));
        const picks = (m.start?.picks || []).map((p) => ({ n: p.n, i: p.i, node: p.node, good: !!(p.followed || p.shortlist?.[0]?.played), sl: (p.shortlist || []).slice(0, 3).map((c) => ({ node: c.node, played: !!c.played })), rk: (p.shortlist || []).findIndex((c) => c.played), more: (p.shortlist || []).slice(3, 5).map((c, j) => ({ k: j + 3, node: c.node, played: !!c.played })) }));
        const recs = g._rv.recs.map((r, i) => ({ i, k: r.k, pid: r.pid, n: r.a?.n, e: r.e })).filter((r) => r.k === "setup" && r.pid === g._rvPid);
        const land = g.geometry.hexes.filter((h) => h.resource !== "sea" && !h.lake).length;
        return { pid: g._rvPid, marks, ghosts, picks, recs, land, sea: !!g.sea, n: g.players.length, std: !!I.boardFor(g) };
      });
      ok(E.marks.length >= 2, `${tag}: the player has located moves`, E.marks.length);

      // ───────── Moves ─────────
      await tab("moves");
      const M = await G(() => {
        const c = document.querySelector("[data-mbcard]"); if (!c) return null;
        const sv = c.querySelector("svg.px-mapsvg");
        const marks = [...c.querySelectorAll("[data-mbk][data-q]")].map((e) => ({ i: +e.dataset.mbk, q: e.dataset.q, st: !!e.dataset.star, at: e.dataset.at }));
        const ghosts = [...c.querySelectorAll("[data-mbghost]")].map((e) => ({ i: +e.dataset.mbghost, at: e.dataset.at }));
        const lg = Object.fromEntries([...c.querySelectorAll("[data-mbq]")].map((e) => [e.dataset.mbq, +e.querySelector("[data-fact]").textContent]));
        const walk = Object.fromEntries([...document.querySelectorAll(".px-walk [data-rvj]")].map((r) => [r.dataset.rvj, (/q-(\w+)/.exec(r.querySelector(".qi")?.className || "") || [])[1] || null]));
        const facts = Object.fromEntries([...c.querySelectorAll("[data-mbstart] [data-fact]")].flatMap((e) => e.dataset.fact.split(" ").length === 1 ? [[e.dataset.fact, e.textContent.trim()]] : []));
        const ph = [...c.querySelectorAll("[data-mbstart] .px-ph")].map((e) => ({ keys: e.dataset.fact.split(" "), text: e.textContent }));
        const hits = [...c.querySelectorAll("g.mbk > circle.hit")].map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width]; });
        let near = Infinity, hitMin = Infinity; hits.forEach((a, i) => { hitMin = Math.min(hitMin, a[2]); hits.forEach((b, j) => { if (j > i) near = Math.min(near, Math.hypot(a[0] - b[0], a[1] - b[1])); }); });
        const gh = [...c.querySelectorAll("g.mbg > circle.hit")].filter((e) => !e.parentElement.querySelector("line")).map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
        let nearG = Infinity; hits.forEach((a) => gh.forEach((b) => { nearG = Math.min(nearG, Math.hypot(a[0] - b[0], a[1] - b[1])); }));
        const st = c.querySelector("[data-mbstart]"), PF = window.__postFacts, pid = +c.dataset.mbcard, v = (k) => PF.fact(`${k}:${pid}`)?.value;
        const theme = { t: st?.dataset.mbtheme || null, tag: !!st?.querySelector(".mb-vt"), after: v("su.after") ?? v("vd.after"), fair: v("su.fair") ?? v("fair") };
        const chips = [...c.querySelectorAll("[data-mbsel]")].map((b) => ({ i: +b.dataset.mbsel, n: +(/\d+/.exec(b.innerText) || [])[0], cost: b.querySelector(".px-d")?.textContent.trim() || null }));
        return { near, nearG, hitMin, theme, first: document.querySelector(".rv-scroll > section")?.hasAttribute("data-mbcard") || document.querySelector(".rv-scroll > section.px-qfc + section")?.hasAttribute("data-mbcard"), hexes: sv ? sv.querySelectorAll("g[data-hex]").length : 0, marks, ghosts, lg, walk, facts, ph, chips };
      });
      ok(!!M, `${tag}: the Moves tab has the board card`);
      if (M) {
        ok(M.first, `${tag}: the board card is at the top of the Moves tab`);
        ok(M.near >= 23.5, `${tag}: no two verdict badges closer than 24 px (each keeps its own tap target)`, M.near); ok(M.nearG >= 23.5, `${tag}: no badge on a better spot`, M.nearG); ok(M.hitMin >= 23.5, `${tag}: badge tap targets >= 24 px`, M.hitMin);
        ok(!!M.theme.t === M.theme.tag && (M.theme.t !== "start" || M.theme.after < M.theme.fair) && (M.theme.t !== "strong" || M.theme.after > M.theme.fair), `${tag}: the start tag agrees with the box's own numbers (a hard start only below the fair share, a strong one only above it)`, M.theme);
        ok(M.hexes === E.land, `${tag}: every land hex of the game is drawn`, [M.hexes, E.land]);
        const key = (l) => l.map((x) => `${x.i}:${x.q || ""}:${x.at}`).sort().join(",");
        ok(key(M.marks) === key(E.marks), `${tag}: one verdict mark per located move, its quality, on its recorded spot`, [M.marks.length, E.marks.length]);
        ok(M.marks.every((x) => M.walk[x.i] === x.q), `${tag}: every mark has the quality of the same move's row in the list`, M.marks.filter((x) => M.walk[x.i] !== x.q).slice(0, 3));
        const per = {}; M.marks.forEach((x) => { const k = x.st ? "star" : x.q; per[k] = (per[k] || 0) + 1; }); /* w42 a starred Good mark has its own legend entry (Good ★) */ const perQ = {}; M.marks.forEach((x) => { perQ[x.q] = (perQ[x.q] || 0) + 1; }); const perList = {}; M.marks.forEach((x) => { const q = M.walk[x.i]; if (q) perList[q] = (perList[q] || 0) + 1; });
        ok(JSON.stringify(per) === JSON.stringify(Object.fromEntries(Object.keys(per).map((k) => [k, M.lg[k]]))) && Object.keys(M.lg).length === Object.keys(per).length, `${tag}: the legend counts = the marks per quality`, [per, M.lg]);
        ok(JSON.stringify(perQ) === JSON.stringify(perList), `${tag}: the marks per quality = the list rows of those moves per quality`, [perQ, perList]);
        ok(key(M.ghosts) === key(E.ghosts), `${tag}: a faint better spot for every Weaker / Mistake / Blunder move with a better spot elsewhere`, [M.ghosts, E.ghosts]);
        // the start row against the store and the Start tab / Moves head
        const T = await G(() => Object.fromEntries(["su.after", "su.fair", "su.anchor", "startCost", "vd.after", "fair"].map((k) => [k, window.__postFacts.text(k + ":" + window.__colonistGame._rvPid)])));
        ok(M.ph.length >= 1 && M.ph.every((p) => p.keys.every((k) => { const id = k.replace(/:\d+$/, ""); return T[id] != null && p.text.includes(T[id]); })), `${tag}: the start row's numbers are the store's facts`, M.ph);
        const head = await G(() => [...document.querySelectorAll(".px-ms [data-fact]")].map((e) => [e.dataset.fact, e.textContent.trim()]));
        const sc = M.ph.find((p) => p.keys.some((k) => k.startsWith("startCost:"))); const hs = head.find(([k]) => k.includes("startCost:"));
        ok(!hs || (sc && sc.text.includes(hs[1].replace(/^Start picks |^Startkeuzes /, "").split(" ")[0])), `${tag}: the picks' cost = the Moves head's start picks`, [hs, sc]);
        ok(M.chips.length === E.picks.length, `${tag}: one chip per start pick`, [M.chips.length, E.picks.length]);
        // v2.0.43 the Spel tab's Move quality table: the Start row = each seat's start picks cost (startCost, the Start tab's picks added up), coloured by START_TONE
        await tab("game");
        const QT = await G(async () => {
          const g = window.__colonistGame, PF = window.__postFacts, H = await import("/src/review/home-items.js"), m = (await import("/src/post-model.js")).modelOf(g, g._rvPid);
          const row = document.querySelector(".px-qt tr[data-qstart]"), cells = row ? [...row.querySelectorAll("td[data-st]")].map((td) => { const b = td.querySelector("b.px-d"), ref = `startCost:${td.dataset.st}`, v = PF.fact(ref)?.value; return { q: td.dataset.st, t: td.innerText.replace(/[▲▼]/g, "").replace(/\s+/g, " ").trim(), want: PF.text(ref), tone: b ? (b.classList.contains("dn") ? "bad" : b.classList.contains("wn") ? "warn" : "ok") : "", wantTone: v == null ? "" : ({ bad: "bad", warn: "warn" })[H.startToneOf(v)] || "ok" }; }) : [];
          const foot = row ? row.parentElement.tagName === "TFOOT" && row === row.parentElement.firstElementChild : false;
          const btn = !!row?.querySelector("button[data-pxtab=start]"), sc = document.querySelector(".px-qt .qt-sc"), qt = document.querySelector(".px-qt");
          return { cells, foot, btn, you: m.you, pid: g._rvPid, over: qt ? qt.getBoundingClientRect().right > innerWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1 : null, stk: !!document.querySelector(".qt.p5"), scrolls: sc ? sc.scrollWidth > sc.clientWidth + 1 : null };
        });
        ok(QT.cells.length > 0 && QT.foot, `${tag}: the Move quality table has the Start row, the first row of its footer`, [QT.cells.length, QT.foot]);
        ok(QT.cells.every((c) => c.want != null && c.t === c.want), `${tag}: every Start cell = that seat's start picks cost (the startCost fact)`, QT.cells);
        ok(QT.cells.every((c) => c.tone === c.wantTone), `${tag}: the Start cells are coloured by START_TONE (grey, amber from −5, red from −15)`, QT.cells);
        ok(QT.btn === !!QT.you, `${tag}: the Start row opens the Start tab on your own page only`, [QT.btn, QT.you]);
        ok(!QT.over && !QT.scrolls, `${tag}: the table with the Start row fits, no sideways scroll (${QT.stk ? "5+ players, compact" : "all columns"})`, QT);
        if (QT.btn) { const op = await G(async () => { document.querySelector(".px-qt tr[data-qstart] button").click(); await new Promise((r) => setTimeout(r, 500)); return window.__colonistGame._rvTab; }); ok(op === "start", `${tag}: a tap on the Start row opens the Start tab`, op); }
        if (SHOTS && lang === "nl" && (short === "classic" || short === "six")) { await tab("game"); await G(() => { const s = document.querySelector(".rv-scroll"), c = document.querySelector(".px-qt"); if (s && c) s.scrollTop += c.getBoundingClientRect().top - s.getBoundingClientRect().top - 8; }); await sleep(250); await page.screenshot({ path: path.join(SHOTS, `overview-${short}-${w === 360 ? "s24" : "pixel9"}-${lang}-${th}.png`) }); }
        // one rule everywhere: the Spel tab's verdict never names a hard / strong start the start tag leaves out (and the other way round for the headline)
        await tab("game");
        const OV = await G(async (lg) => { const V = await import("/src/review/verdict.js"), t = document.querySelector(".rv-scroll")?.innerText || ""; return { hard: t.includes(V.VD_WORDS[lg].th.start.t), strong: t.includes(V.VD_WORDS[lg].th.strong.t) }; }, lang);
        ok((!OV.hard || M.theme.t === "start") && (!OV.strong || M.theme.t === "strong"), `${tag}: the Spel verdict and the start tag agree on a hard / strong start`, [OV, M.theme]);
        await tab("moves");
        await shot("moves");
        await tab("start");
        const ST = await G(() => ({ facts: Object.fromEntries([...document.querySelectorAll("[data-su] [data-fact]")].flatMap((e) => e.dataset.fact.split(" ").map((k) => [k, true]))), seg: [...document.querySelectorAll("[data-sbcard] .sb-pk")].map((r) => ({ n: +r.dataset.sbp, good: !!r.querySelector(".px-ok"), cost: r.querySelector(".sb-cost")?.textContent.trim() || null })) })); // w45 the Start board's pick rows (the Pick switch is gone)
        ok(M.chips.every((c) => { const s = ST.seg.find((x) => x.n === c.n); return s && (s.good ? c.cost == null : (c.cost || "").replace(/[▲▼%]/g, "") === s.cost); }), `${tag}: every pick chip = the Start tab's pick row (Good pick or the same cost)`, [M.chips, ST.seg]);
        ok(M.ph.flatMap((p) => p.keys).filter((k) => /^su\.(after|prior):/.test(k)).every((k) => ST.facts[k]), `${tag}: the start row's set-up numbers are the Start tab's own facts`, Object.keys(ST.facts).slice(0, 8));
        await tab("moves");
        // taps
        const tp = await G(async () => {
          const c = document.querySelector("[data-mbcard]"), mk = [...c.querySelectorAll("[data-mbk][data-q]")].find((e) => document.querySelector(`.px-walk [data-rvj="${e.dataset.mbk}"]`)); if (!mk) return null;
          const i = mk.dataset.mbk; mk.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          const row = c.querySelector(`[data-mbrow="${i}"]`), on = mk.classList.contains("on"), shown = row && !row.hidden, others = [...c.querySelectorAll("[data-mbrow]")].filter((r) => !r.hidden).length;
          const lt = document.querySelector(`.px-walk [data-rvj="${i}"] .mt`)?.innerText, rt = row?.querySelector(".mt")?.innerText;
          row?.querySelector("[data-mbfind]")?.click(); const hl = document.querySelector(`.px-walk [data-rvj="${i}"]`).classList.contains("mb-hl");
          window.__colonistGame._rvDrawReview(); await new Promise((r) => setTimeout(r, 200));
          const keep = document.querySelector(`[data-mbcard] [data-mbk="${i}"]`)?.classList.contains("on") && !document.querySelector(`[data-mbcard] [data-mbrow="${i}"]`).hidden;
          const chip = [...document.querySelectorAll("[data-mbcard] [data-mbsel]")].find((b) => b.dataset.mbsel !== i); let chipOk = true; if (chip) { chip.click(); const pi = chip.dataset.mbsel; chipOk = chip.classList.contains("on") && (!document.querySelector(`[data-mbcard] [data-mbk="${pi}"]`) || document.querySelector(`[data-mbcard] [data-mbk="${pi}"]`).classList.contains("on")); }
          return { i, on, shown, others, same: lt === rt, hl, keep, chipOk };
        });
        ok(tp && tp.on && tp.shown && tp.others === 1, `${tag}: a tap on a mark lights it and shows its row under the board`, tp);
        ok(tp && tp.same, `${tag}: the row under the board is the list's row of that move`);
        ok(tp && tp.hl, `${tag}: "Find it in the list" lights the list row`);
        ok(tp && tp.keep, `${tag}: the selection survives a redraw`);
        ok(tp && tp.chipOk, `${tag}: a pick chip lights its mark`);
        // the list -> the board: a move opened from the list is selected when the tab comes back
        const back = await G(async () => {
          const c = document.querySelector("[data-mbcard]"), ids = [...c.querySelectorAll("[data-mbk][data-q]")].map((e) => e.dataset.mbk), i = ids[ids.length - 1], row = document.querySelector(`.px-walk [data-rvj="${i}"]`); if (!row) return null;
          row.click(); await new Promise((r) => setTimeout(r, 300)); const g = window.__colonistGame, stepped = g._rvStep != null;
          g._rvStep = null; g._rvTab = "moves"; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 300));
          return { stepped, on: document.querySelector(`[data-mbcard] [data-mbk="${i}"]`)?.classList.contains("on") };
        });
        ok(back && back.stepped && back.on, `${tag}: a move opened from the list is lit on the board when the tab comes back`, back);
        const sc1 = await G(SCAN, "[data-mbcard]");
        ok(!sc1.iss.length, `${tag} moves: no overflow, the board fits the card`, sc1.iss.slice(0, 3)); ok(!sc1.small.length, `${tag} moves: text >= 11.5 px (map text >= 11 px)`, sc1.small.slice(0, 4)); ok(!sc1.taps.length, `${tag} moves: taps >= 40 px`, sc1.taps.slice(0, 3));
        ok(!/\bNaN\b|\bundefined\b|\bnull\b|\[object/.test(sc1.text), `${tag} moves: no NaN/undefined/null`);
        ok(!/[\u2013\u2014]/.test(sc1.own), `${tag} moves: no en or em dash`);
        if (lang === "nl") { const ms = await G(async () => { const I = await import("/src/i18n.js"); const a = [...I.misses]; I.misses.clear(); return a; }); const card = sc1.text; const bad = ms.filter((x) => x.length >= 3 && card.includes(x) && /[a-z]{3}/i.test(x)); ok(!bad.length, `${tag} moves: no English left in Dutch`, bad.slice(0, 4)); }
        else ok(!/\b(Zetten|Keuze|Beste|Startkeuzes|Betere)\b/.test(sc1.text), `${tag} moves: no Dutch in English`);
        // View board stays open over a redraw (classic only: the overlay needs the standard island)
        if (E.std) {
          const vb = await G(async () => { const g = window.__colonistGame; g._pxBoard?.(0); await new Promise((r) => setTimeout(r, 200)); const open1 = !!document.querySelector(".px-board"); g._rvDrawReview(); await new Promise((r) => setTimeout(r, 200)); const open2 = !!document.querySelector(".px-board"); document.querySelector("[data-pxbx]")?.click(); await new Promise((r) => setTimeout(r, 300)); return { open1, open2, card: !!document.querySelector("[data-mbcard]") }; });
          ok(vb.open1 && vb.open2 && vb.card, `${tag}: View board stays open over a redraw; the board card is back after it closes`, vb);
        }
        // still computing: only the first few results are in
        const part = await G(async () => {
          const g = window.__colonistGame, rv = g._rv.revs[g._rvPid], all = rv.results; rv.results = all.slice(0, Math.max(3, Math.floor(all.length / 4)));
          const done = g._rvReviewComplete; g._rvReviewComplete = () => false; let out = null;
          try { g._rvTab = "moves"; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 300)); const c = document.querySelector("[data-mbcard]"); out = { card: !!c, marks: c ? c.querySelectorAll("[data-mbk][data-q]").length : -1, live: !!c?.querySelector(".mb-live") };
            g._rvTab = "start"; g._rvDrawReview(); await new Promise((r) => setTimeout(r, 300)); out.sb = !!document.querySelector("[data-sbcard] [data-sbk=p1]"); }
          finally { rv.results = all; g._rvReviewComplete = done; g._rvTab = "moves"; g._rvDrawReview(); }
          return out;
        });
        ok(part && part.card && part.marks >= 0 && part.marks <= E.marks.length && part.live && part.sb, `${tag}: while the check is running the boards draw what is ready`, part);
      }

      // ───────── Start ─────────
      await tab("start");
      const S = await G(() => {
        const c = document.querySelector("[data-sbcard]"); if (!c) return null;
        const tok = [...c.querySelectorAll("g[data-sbk]")].map((e) => ({ k: e.dataset.sbk, node: +e.dataset.node, best: e.classList.contains("isbest"), xtra: e.classList.contains("xtra"), label: e.querySelector("text")?.textContent }));
        // w43 card rows: the other spots show the difference with the pick (same as the board chip); the pick itself its win chance
        const chips = Object.fromEntries([...c.querySelectorAll("button.sb-c[data-sbk]")].map((b) => [b.dataset.sbk + (b.classList.contains("me") ? "me" : ""), b.querySelector("b")?.textContent.trim()]));
        const cards = [...document.querySelectorAll("[data-pick]")].map((pc) => ({ n: +pc.dataset.pick, maps: pc.querySelectorAll(".px-map:not(.zoom)").length, rows: [...pc.querySelectorAll(".px-sl")].slice(0, 3).map((r) => (r.querySelector(":scope > b .px-sdv:not(.me)") || r.querySelector(":scope > b .px-slw") || r.querySelector(":scope > b"))?.textContent.trim()), keys: [...pc.querySelectorAll(".px-sl")].map((r) => ({ k: r.dataset.sbk, rn: r.querySelector(".px-rn")?.textContent.trim(), you: !!r.querySelector(".px-you") })), cmp: [...pc.querySelectorAll(".px-cmp .px-map.zoom [data-pmk]")].map((e) => ({ role: e.dataset.role, rank: e.dataset.rank || null, text: e.querySelector(".nm.rk text")?.textContent || null, dot: !!e.querySelector(".nm circle") })) }));
        const sv = c.querySelector("svg.px-mapsvg"), pid = +c.dataset.sbcard, roads = sv ? sv.querySelectorAll(`[data-piece="road"][data-seat="${pid}"], [data-piece="ship"][data-seat="${pid}"]`).length : 0;
        const sec = [...document.querySelectorAll(".rv-scroll > section")], i0 = sec[0]?.hasAttribute("data-svd") ? 1 : 0; /* w45: the start verdict strip sits on top */
        const rowsGood = Object.fromEntries([...c.querySelectorAll(".sb-pk")].map((r) => [r.dataset.sbp, !!r.querySelector(".px-ok")]));
        return { first: sec[i0]?.hasAttribute("data-sbcard"), tok, chips, cards, roads, rowsGood, hexes: sv ? sv.querySelectorAll("g[data-hex]").length : 0 };
      });
      ok(!!S, `${tag}: the Start tab has the board card`);
      if (S) {
        ok(S.first, `${tag}: the start board is the first card of the Start tab (after the w45 verdict strip)`);
        ok(S.hexes === E.land, `${tag}: start board: every land hex`, [S.hexes, E.land]);
        ok(E.recs.every((r, k) => S.tok.some((t) => t.k === `p${k + 1}` && t.node === r.n)), `${tag}: every set-up pick on its recorded vertex`, [E.recs.map((r) => r.n), S.tok.filter((t) => t.k[0] === "p")]);
        ok(S.roads >= E.recs.length, `${tag}: the picks' roads / ships are drawn`, [S.roads, E.recs.length]);
        const R = "abcdef";
        E.picks.forEach((p) => {
          const want = p.sl.map((c, k) => (c.played ? null : `b${p.n}${R[k]}@${c.node}`)).filter(Boolean).sort().join(","), got = S.tok.filter((t) => !t.xtra && t.k.startsWith(`b${p.n}`)).map((t) => `${t.k}@${t.node}`).sort().join(",");
          ok(want === got, `${tag} pick ${p.n}: the best spots on the board = the review's top 3 for the pick`, [want, got]);
          const pt = S.tok.find((t) => t.k === `p${p.n}`); ok(!!pt && pt.best === !!p.sl[0]?.played, `${tag} pick ${p.n}: a pick that was the best spot is marked as best`, pt);
          ok(!!pt && pt.label === (p.rk >= 0 ? `${p.n}${R[p.rk]}` : String(p.n)), `${tag} pick ${p.n}: the pick's own token carries its rank (${p.rk >= 0 ? p.n + R[p.rk] : "not listed"})`, [pt?.label, p.rk]);
          const top = S.tok.filter((t) => !t.xtra && (t.k === `p${p.n}` || t.k.startsWith(`b${p.n}`))).map((t) => t.label).sort().join(",");
          const wantTop = p.sl.filter((c) => c.played || c.node != null).map((c) => `${p.n}${R[p.sl.indexOf(c)]}`).concat(p.rk >= 3 ? [`${p.n}${R[p.rk]}`] : p.rk < 0 ? [String(p.n)] : []).sort().join(",");
          ok(top === wantTop, `${tag} pick ${p.n}: no rank is missing (the top 3 and the pick, every label once)`, [top, wantTop]);
          ok(S.tok.filter((t) => t.k.startsWith(`b${p.n}`)).every((t) => t.label === `${p.n}${t.k.slice(1 + String(p.n).length)}`), `${tag} pick ${p.n}: every gold label is its key's rank`);
          const card = S.cards.find((c) => c.n === p.n);
          if (card) {
            ok(card.maps === 0, `${tag} pick ${p.n}: the pick card has no map of its own (the board at the top shows it)`, card.maps);
            ok(card.keys.every((r, k) => r.rn === `${p.n}${R[k]}` || (r.you && r.rn === `${p.n}${R[p.rk]}`)), `${tag} pick ${p.n}: the pick card's rows use the board's rank labels`, card.keys.map((r) => r.rn));
            ok(card.keys.every((r) => r.k === (r.you ? `p${p.n}` : `b${r.rn}`)), `${tag} pick ${p.n}: the rows carry the board's keys`, card.keys);
            if (card.cmp.length) ok(card.cmp.every((x) => x.rank && x.text === x.rank && !x.dot && x.rank === (x.role === "best" ? `${p.n}a` : `${p.n}${R[p.rk]}`)), `${tag} pick ${p.n}: the Compare maps use the rank labels`, card.cmp);
            if (!p.sl[0]?.played) ok(S.tok.some((t) => t.k === `b${p.n}a` && t.node === p.sl[0]?.node), `${tag} pick ${p.n}: ${p.n}a = the pick card's own best spot`, p.sl[0]);
            { const t = S.chips[`b${p.n}a`], good = p.rk === 0 || S.rowsGood[p.n]; ok(good ? t == null : t != null && t === card.rows[0], `${tag} pick ${p.n}: w45 the row's "best ${p.n}a" chip = the best spot's difference in the pick's Top 5 (none on a good pick)`, [t, card.rows[0], good]); }
          }
        });
        // a pick card's row lights its spot on the board (ranks 4 and 5 appear only then)
        const rl = await G(async () => { const out = []; for (const pc of document.querySelectorAll("[data-pick]")) { if (pc.hidden) document.querySelector(`[data-pxpick="${pc.dataset.pick}"]`)?.click(); await new Promise((r) => setTimeout(r, 400)); const card = document.querySelector(`[data-pick="${pc.dataset.pick}"]`); for (const r of card.querySelectorAll(".px-sl[data-sbk]")) { const k = r.dataset.sbk; r.click(); const t = document.querySelector(`[data-sbcard] g[data-sbk="${k}"]`); out.push([k, r.classList.contains("on"), !t || (t.classList.contains("on") && getComputedStyle(t).display !== "none")]); r.click(); } } return out; });
        ok(rl.length > 0 && rl.every((x) => x[1] && x[2]), `${tag}: a tap on a pick card's row lights its spot on the board (ranks 4 and 5 too)`, rl.filter((x) => !(x[1] && x[2])).slice(0, 3));
        ok(rl.every((x) => x[2] !== false) && rl.filter((x) => /^b\d[de]$/.test(x[0])).every((x) => x[2]), `${tag}: ranks 4 and 5 are on the board when lit`);
        await tab("start");
        const tp2 = await G(() => { const b = document.querySelector("[data-sbcard] button.sb-c[data-sbk^='b']"); if (!b) return { skip: true }; b.click(); const k = b.dataset.sbk; return { on: b.classList.contains("on") && document.querySelector(`[data-sbcard] g[data-sbk="${k}"]`)?.classList.contains("on") }; });
        ok(tp2.skip || tp2.on, `${tag}: a tap on a best-spot chip lights it on the board`, tp2);
        const pre = await G(async () => { const B = await import("/src/post-board.js"), g = window.__colonistGame, h = B.startBoard(g, null, g._rvPid); return { tok: new Set(h.match(/data-sbk="p\d"/g) || []).size, wait: /still being checked/.test(h) }; });
        ok(pre.tok === E.recs.length && pre.wait, `${tag}: before any check the picks are drawn and the best spots are announced`, pre);
        const sc2 = await G(SCAN, "[data-sbcard]");
        ok(!sc2.iss.length, `${tag} start: no overflow`, sc2.iss.slice(0, 3)); ok(!sc2.small.length, `${tag} start: text >= 11.5 px`, sc2.small.slice(0, 4)); ok(!sc2.taps.length, `${tag} start: taps >= 40 px`, sc2.taps.slice(0, 3));
        ok(!/[\u2013\u2014]/.test(sc2.own), `${tag} start: no en or em dash`);
        if (lang === "nl") { const ms = await G(async () => { const I = await import("/src/i18n.js"); const a = [...I.misses]; I.misses.clear(); return { a, nm: window.__colonistGame.players.map((p) => p.name) }; }); const bad = ms.a.filter((x) => x.length >= 3 && sc2.text.includes(x) && /[a-z]{3}/i.test(x) && !ms.nm.includes(x)); /* w48 R4 the start summary names every seat: a player's name is no English */ ok(!bad.length, `${tag} start: no English left in Dutch`, bad.slice(0, 4)); }
        await shot("start");
      }
      ok(!errors.length, `${tag}: no console errors`, errors.slice(0, 3));
      await page.close();
    }
    await ctx.close();
  }
  await b.close();
  console.log(`${total - fails}/${total} passed`); process.exit(fails ? 1 : 0);
})();
