// v2.0.21 START TRAINER: node tests/startpz2021.js PORT [SHOTS_DIR]   (server: node tests/serve.mjs ROOT PORT; PORT+1 is a dead leaderboard address, only watched)
// The Daily puzzle tab has a Start trainer link; it serves only set-up puzzles (src/puzzles/setup-bank.json) one after the other: the best spot grades Best,
// a worse one a lower grade, Next brings the next puzzle at once, the session score and the per-spot stats follow. It never touches the days, the streak
// or the leaderboard (no request to the leaderboard address, colonist.puzzle.v1 unchanged). Every board in the set-up bank (Island, Balanced, Lake, Isthmus,
// Random shape) draws with every marker inside it. The practice filter serves the asked type. Dutch has no English, no overflow at 360 / 412, no page errors.
// SHOTS: the trainer question and reveal (412x923 EN night, 360x780 NL light).
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8971, SHOTS = process.env.SHOTS || process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0;
const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); if (!c) fails++; };
const LB = `http://localhost:${port + 1}`;
const URL = `http://localhost:${port}/index.html?lbapi=${encodeURIComponent(LB)}`;

async function open(browser, { vw = 412, vh = 923, lang = "en", pal = "night" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US", colorScheme: pal === "night" ? "dark" : "light" });
  await ctx.clock.install({ time: new Date("2026-12-01T10:00:00+01:00") });
  await ctx.addInitScript(([l, p]) => { try { if (!sessionStorage.__t) { sessionStorage.__t = 1; localStorage.clear(); localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.palette", p); localStorage.setItem("colonist.paletteAuto", "off"); localStorage.setItem("colonist_intro_seen", "1"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist.explain", "off"); } } catch (_) {} }, [lang, pal === "night" ? "night" : "light"]);
  const page = await ctx.newPage(); const errs = [], api = { on: false, hits: [] };
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("request", (r) => { if (api.on && r.url().startsWith(LB)) api.hits.push(r.url()); });
  await page.goto(URL); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 30000 }); await sleep(400);
  return { ctx, page, errs, api, G: (f, a) => page.evaluate(f, a) };
}
const baked = (page) => page.waitForSelector(".pz-board[data-baked=\"1\"]", { timeout: 15000 }).then(() => sleep(120));
const toTab = async (page) => { await page.click('[data-tab="daily"]'); await sleep(300); };
const openTrainer = async (page) => { await page.click("[data-pz=trainer]"); await page.waitForSelector(".pz-trainer .pz-task", { timeout: 15000 }); await baked(page); };
const cur = (G) => G(() => { const ui = window.__colonistGame.dailyUi.pz, p = ui.puzzle(), el = document.querySelector(".pz-screen"); return { trainer: !!ui.screen?.trainer, index: ui.screen.index, src: p.src, k: p.k, m: p.m, sn: p.sn, ws: p.c.map((c) => c.w), task: el.querySelector(".pz-task")?.textContent, order: el.querySelector(".pz-order")?.textContent, sub: el.querySelector("[data-pz-session]")?.textContent, marks: el.querySelectorAll(".pz-board .mk.cand").length, opts: el.querySelectorAll("[data-pz-o]").length }; });
const tapMarker = async (page, ci) => { const r = await page.locator(`.pz-board .mk[data-pmk="o${ci}"] .nm`).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await sleep(60); };
const check = async (page) => { await page.click("[data-pz-a=check]"); await page.waitForSelector(".pz-verdict"); await baked(page); };
const verdict = (G) => G(() => ({ cls: document.querySelector(".pz-verdict").className, t: document.querySelector(".pz-verdict").textContent, score: document.querySelector("[data-pz-score]")?.textContent, stats: document.querySelector("[data-pz-tstats]")?.textContent, why: [...document.querySelectorAll(".pz-rule, .pz-why")].map((e) => e.textContent).join(" ") /* w55 critic 3: the rule box and the Why together (a Basis start spot or trade says it in one line) */, tops: document.querySelectorAll(".pz-top").length, best: !!document.querySelector(".pz-board .mk.best"), you: !!document.querySelector(".pz-board .mk.you"), next: !!document.querySelector("[data-pz-a=next]") }));
const fit = (G) => G(() => { const el = document.querySelector(".pz-screen"), b = el.querySelector(".pz-board"), c = el.querySelector(".pz-card"), r = b.getBoundingClientRect(), rc = c.getBoundingClientRect(); const cv = b.querySelector("canvas"); let px = 0; if (cv?.width) { const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data, cols = new Set(); for (let i = 0; i < d.length; i += 4 * 37) if (d[i + 3] > 200) cols.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4)); px = cols.size; } return { in: r.left >= rc.left - 0.5 && r.right <= rc.right + 0.5, h: Math.round(r.height), px, n: el.querySelectorAll(".pz-board .mk.cand").length, marks: [...el.querySelectorAll(".pz-board .mk")].every((m) => { const q = m.querySelector(".nm")?.getBoundingClientRect() || m.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1 && q.top >= r.top - 1 && q.bottom <= r.bottom + 1; }) }; });
const overflow = (G) => G(() => { const el = document.querySelector(".pz-screen") || document.querySelector(".sh-home"); return { page: document.documentElement.scrollWidth - innerWidth, el: el ? el.scrollWidth - el.clientWidth : 0, wide: [...(el || document.body).querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 4).map((e) => e.className?.baseVal ?? e.className) }; });
const shot = async (page, f) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, f) }); };
const EN = /\b(the|The|Your|You|move|Best|Check|option|Option|Win chance|Practice|Done|Next|Stop|Lumber|Brick|Wool|Grain|Settlement|Road|Robber|turn|points|cards|played|session|Session|First|Second|spot|Spot|players|place|Island|Lake|Isthmus|Random|Balanced|Start trainer|dots|Why|Tap|Pick)\b/;
const txt = (G) => G(() => [...document.querySelectorAll(".pz-screen, .sh-home")].map((e) => e.innerText).join("\n").replace(/Blaauw|Geelen|Groen/g, ""));

(async () => {
  const browser = await chromium.launch();
  // ── 1. the bank: set-up only, every board, separate from the daily bank ──
  let sb;
  { const { G, errs, ctx } = await open(browser);
    sb = await G(async () => { const P = await import("/src/puzzle.js"); const b = await P.loadSetupBank(), d = await P.loadBank(); return { n: b.list.length, kinds: [...new Set(b.list.map((p) => p.k))], maps: [...new Set(b.list.map((p) => p.m))], keys: Object.keys(b.geos), byKey: Object.fromEntries(Object.keys(b.geos).map((k) => [k, b.list.findIndex((p) => p.g === k)])), byMap: Object.fromEntries([...new Set(b.list.map((p) => p.m))].map((m) => [m, b.list.filter((p) => p.m === m).length])), sn: [...new Set(b.list.map((p) => p.sn))], np: [...new Set(b.list.map((p) => p.vp.length))], gaps: b.list.every((p) => p.c.length >= 3 && p.c.every((c, i) => i === 0 || c.w <= p.c[i - 1].w) && p.c[0].w - p.c[1].w >= 5), daily: d.list.length, size: JSON.stringify(b).length }; });
    ok(sb.n >= 150 && sb.kinds.join() === "setup", "the set-up bank: 150+ puzzles, set-up only", { n: sb.n, kinds: sb.kinds });
    ok(["island", "balanced", "lake", "isthmus", "shape"].every((m) => sb.maps.includes(m)) && sb.sn.includes(1) && sb.sn.includes(2) && sb.np.includes(3) && sb.np.includes(4), "mixed: every board, first and second spot, 3 and 4 players", sb.byMap);
    ok(sb.gaps, "every puzzle: 3+ options, best first, a clear gap to the next");
    ok(sb.size < 400000 && sb.daily === 158, "small, and the daily bank is untouched (158)", `${Math.round(sb.size / 1024)} KB`);
    ok(!errs.length, "no page errors", errs); await ctx.close(); }

  // ── 2. EN night 412: the trainer from the tab; best -> Best, worse -> lower, Next, the score; no streak, no leaderboard ──
  { const { page, G, errs, api, ctx } = await open(browser); await toTab(page);
    const link = await G(() => document.querySelector("[data-pz=trainer]")?.textContent || "");
    ok(/Start trainer/.test(link), "the tab: a Start trainer link next to Practice puzzle", link.trim());
    const before = await G(() => localStorage.getItem("colonist.puzzle.v1"));
    api.on = true;
    await openTrainer(page);
    let s = await cur(G);
    ok(s.trainer && s.k === "setup" && s.marks === s.opts && s.marks >= 3 && /settlement/.test(s.task) && /players/.test(s.order || "") && /start spot/.test(s.sub), "the trainer: a set-up puzzle, numbered spots on the board, who places before you, the session line", s);
    await shot(page, "en-night-412-question.png");
    await tapMarker(page, 0); await check(page);
    let v = await verdict(G);
    ok(/q-best/.test(v.cls) && /Best move/.test(v.t) && /1 of 1 best/.test(v.score) && v.best && !v.you && v.tops >= 3 && v.next && v.why.length > 20, "the best spot: Best move, session 1 of 1, Best on the board, top 3, a why, Next", { t: v.t, score: v.score, why: v.why });
    ok(!v.stats && /^1 of 1 best this session$/.test(v.score), "w53 one plain session line in the header ('1 of 1 best this session'), no stats footer", { stats: v.stats, score: v.score });
    ok(await G(() => !!document.querySelector(".pz-scale")), "w53 the first start-spot reveal of the session explains the wider scale");
    await shot(page, "en-night-412-reveal-best.png");
    const seen = [s.src];
    await page.click("[data-pz-a=next]"); await page.waitForSelector(".pz-trainer [data-pz-a=check]"); await baked(page);
    s = await cur(G); seen.push(s.src);
    ok(s.k === "setup" && s.src !== seen[0] && /1 of 1 best/.test(s.sub), "Next: at once a new set-up puzzle, the score in the header", s.sub);
    const worst = s.ws.length - 1; await tapMarker(page, worst); await check(page);
    v = await verdict(G);
    const loss = Math.round(s.ws[0] - s.ws[worst]), loss1 = (Math.round((s.ws[0] - s.ws[worst]) * 10) / 10).toFixed(1); // (w53 one decimal where whole numbers would mislead)
    ok(!/q-best/.test(v.cls) && (v.t.includes(`−${loss}%`) || v.t.includes(`−${loss1}%`)) && v.you && v.best && /1 of 2 best/.test(v.score), "a worse spot: a lower grade and its cost, You and Best on the board, session 1 of 2", { t: v.t, score: v.score });
    ok(/gives|touches|harbour|robber|dots|only on|leans on|close on paper/.test(v.why) && /[Yy]our (spot )?[A-E]/.test(v.why) && /\b[A-E]\b/.test(v.why), "w53 Why (start spot): the real difference by letter (a resource, a 6/8, a harbour, the robber, then dots)", v.why);
    ok(await G(() => !document.querySelector(".pz-scale")), "w53 the scale note only once per session");
    await shot(page, "en-night-412-reveal.png");
    let o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, "412: the reveal has no sideways overflow", o);
    for (let k = 0; k < 5; k++) { await page.click("[data-pz-a=next]"); await page.waitForSelector(".pz-trainer [data-pz-a=check]"); s = await cur(G); seen.push(s.src); if (s.k !== "setup") break; await G(() => { const ui = window.__colonistGame.dailyUi.pz; ui.sel = 1; ui.check(); }); }
    ok(seen.length === 7 && new Set(seen).size === 7 && (await cur(G)).k === "setup", "7 puzzles in a row: all set-up, none twice", seen);
    const t = await G(() => ({ st: JSON.parse(localStorage.getItem("colonist.starttrainer.v1")), sub: document.querySelector("[data-pz-session]")?.textContent }));
    ok(t.st.p1.n + t.st.p2.n === 7 && t.st.last.length === 7 && /of 7 best/.test(t.sub), "7 answers counted on this device and in the session", t);
    const after = await G(() => localStorage.getItem("colonist.puzzle.v1")), st = await G(() => import("/src/puzzle.js").then((P) => P.streak()));
    ok(after === before && st.cur === 0 && st.played === 0, "the days and the streak are untouched", { before, after, st });
    ok(api.hits.length === 0, "no request to the leaderboard from the trainer", api.hits.slice(0, 3));
    await page.click("[data-pz-a=done]"); await sleep(300);
    const line = await G(() => document.querySelector("[data-pz=trainer] small")?.textContent || "");
    ok(/7 played · \d+% best/.test(line), "back on the tab: the link shows the stats", line);
    // the practice filter: Start serves set-up puzzles
    await page.click("[data-pz=practice]"); await page.waitForSelector("[data-pz-fs]"); await baked(page);
    ok(await G(() => { window.__pzEl = document.querySelector(".pz-screen"); return !document.querySelector(".pz-fic .pz-dq") && !!document.querySelector('.pz-fsel select[data-pz-fs="d"]') && document.querySelector('[data-pz-fs="d"]').value === "0"; }), "w53 'Any level': a neutral icon (no level's bars)");
    for (const [f, k] of [["setup", "setup"], ["trade", "trade"], ["robber", "robber"]]) { await page.selectOption('[data-pz-fs="f"]', f); await page.waitForFunction((f) => document.querySelector('[data-pz-fs="f"]')?.value === f && document.querySelector(".pz-task"), f); await baked(page); /* (w53 two compact selects: a choice applies at once) */ const q = await cur(G), t = await G(() => document.querySelector(".pz-toast")?.textContent || ""); const same = await G(() => window.__pzEl === document.querySelector(".pz-screen") && document.querySelectorAll(".pz-screen").length === 1), inBar = await G(() => !!document.querySelector(".pz-bar-t .pz-toast"));
      ok(q.k === k && !q.trainer && /^(New|No)\b/.test(t) && inBar && same, `the practice filter ${f}: a ${k} puzzle from the daily bank in the same screen (no new entry), said for a moment in the bar`, [q.k, t, inBar, same]); }
    { await page.selectOption('[data-pz-fs="d"]', "3"); await page.waitForFunction(() => document.querySelector('[data-pz-fs="d"]')?.value === "3" && document.querySelector(".pz-task")); await baked(page); const q1 = await cur(G), t1 = await G(() => document.querySelector(".pz-bar-t .pz-toast")?.textContent || "");
      await page.selectOption('[data-pz-fs="d"]', "0"); await page.waitForFunction(() => document.querySelector('[data-pz-fs="d"]')?.value === "0"); await new Promise((r) => setTimeout(r, 300)); const q2 = await cur(G), t2 = await G(() => document.querySelector(".pz-bar-t .pz-toast")?.textContent || ""), lines = await G(() => { const e = document.querySelector(".pz-bar-t .pz-toast"); return e ? Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)) : 0; });
      ok(/^New: (hard · )?Robber|^No /.test(t1) && q1.src === q2.src && t2 === "This puzzle fits" && lines === 1, "w53 r5 the bar note is short ('New: hard · Robber'); 'Any level' keeps the puzzle on screen, which fits ('This puzzle fits')", { t1, t2, same: q1.src === q2.src, lines }); }
    ok(!errs.length, "no page errors", errs); await ctx.close(); }

  // ── 3. every board in the set-up bank draws, every marker inside it (412 and 360) ──
  for (const [vw, vh] of [[412, 923], [360, 780]]) {
    const { page, G, errs, ctx } = await open(browser, { vw, vh }); await toTab(page);
    const bad = [];
    for (const [key, i] of Object.entries(sb.byKey)) {
      await G((ix) => window.__colonistGame.dailyUi.pz.open({ trainer: true, index: ix }), i); await page.waitForSelector(".pz-trainer [data-pz-a=check]"); await baked(page);
      const f = await fit(G), s = await cur(G);
      if (!(f.in && f.marks && f.px > 40 && f.n === s.opts && f.h > 150)) bad.push([key, f]);
    }
    ok(!bad.length, `${vw}: all ${Object.keys(sb.byKey).length} boards (every map) draw, every marker inside the board`, bad.slice(0, 4));
    if (vw === 412) {
    const w = await G(async () => { const ui = window.__colonistGame.dailyUi.pz, P = await import("/src/puzzle.js"), out = { eq: [], caps: [], and: [], solo: [], vague: [], conj: [], n: 0 }, N = Math.min(40, (await P.loadSetupBank()).list.length), keep = ui.puzzle();
        for (let i = 0; i < N; i++) { await ui.open({ trainer: true, index: i }); const p = ui.puzzle();
          for (let k = 0; k < p.c.length; k++) { let y = "", b = ""; try { y = ui.spotWhy(p, k); b = ui.spotBut(p, k); } catch (_) { continue; } out.n++;
            if (/\((\d+) vs \1 /.test(y)) out.eq.push(y); if (/\b(Lumber|Brick|Wool|Grain|Ore)\b/.test(y + " " + b)) out.caps.push(y + " | " + b); if (/^but no \w+ and /.test(b)) out.and.push(b); if (k && !/[Yy]our spot [A-E]/.test(y)) out.solo.push(y); if (/mix|\ba 8\b|\ba 11\b/.test(y + " " + b)) out.vague.push(y + " | " + b); if (/spot [A-E] no 6/.test(y)) out.vague.push(y); if (b) { const dk = ui.spotFacts(p, k).dots, d0 = ui.spotFacts(p, 0).dots; if (/^but /.test(b) !== dk >= d0 || /^and /.test(b)) out.conj.push(`${b} (${dk} vs best ${d0})`); } } }
        void keep; return out; });
      ok(w.n > 20 && !w.eq.length && !w.caps.length && !w.and.length && !w.solo.length && !w.vague.length && !w.conj.length, "w53 r5-r7 Why / but ('but' only with as many dots as the best, else no conjunction (w55 r3: no dangling 'and' on its own line); 'touches no 6 or 8'): always comparing the best spot with yours, no vague mix, no 'a 8', no '10 vs 10 dots', resource names lower case mid-sentence, 'but no ore or grain'", { n: w.n, eq: w.eq.slice(0, 2), caps: w.caps.slice(0, 2), and: w.and.slice(0, 2), solo: w.solo.slice(0, 2), vague: w.vague.slice(0, 2), conj: w.conj.slice(0, 2) });
    }
    ok(!errs.length, `${vw}: no page errors`, errs); await ctx.close();
  }

  // ── 4. NL 360 light (and NL 412 night): no English, no overflow ──
  for (const [vw, vh, pal] of [[360, 780, "light"], [412, 923, "night"]]) {
    const { page, G, errs, ctx } = await open(browser, { vw, vh, lang: "nl", pal }); await toTab(page);
    let m = (await txt(G)).split("\n").filter((l) => EN.test(l)); ok(!m.length, `nl ${vw}: the tab has no English`, m.slice(0, 4));
    await openTrainer(page);
    m = (await txt(G)).split("\n").filter((l) => EN.test(l)); ok(!m.length, `nl ${vw}: the question has no English`, m.slice(0, 4));
    let o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, `nl ${vw}: the question has no sideways overflow`, o);
    if (vw === 360) await shot(page, "nl-light-360-question.png");
    const s = await cur(G); await tapMarker(page, s.ws.length - 1); await check(page);
    m = (await txt(G)).split("\n").filter((l) => EN.test(l)); ok(!m.length, `nl ${vw}: the reveal has no English`, m.slice(0, 4));
    o = await overflow(G); ok(o.page <= 0 && o.el <= 0 && !o.wide.length, `nl ${vw}: the reveal has no sideways overflow`, o);
    const v = await verdict(G); ok(/^0 van 1 beste deze sessie$/.test(v.score) && !v.stats, `nl ${vw}: the session line in Dutch`, v.score);
    if (vw === 360) { await shot(page, "nl-light-360-reveal.png"); await G(() => { document.querySelector(".pz-screen").scrollTop = 99999; }); await sleep(100); await shot(page, "nl-light-360-reveal-2.png"); }
    await page.click("[data-pz-a=next]"); await page.waitForSelector(".pz-trainer [data-pz-a=check]"); await baked(page);
    o = await overflow(G); ok(o.page <= 0 && !o.wide.length, `nl ${vw}: the next puzzle has no overflow`, o);
    ok(!errs.length, `nl ${vw}: no page errors`, errs); await ctx.close();
  }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
