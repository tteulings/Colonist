// v2.0.36 REVIEW AGAIN on a past game (live v2.0.35 feedback: "the time is per round, several deep rounds per bot", "Bots 3/3" while one was still checked,
// "Geelen is done but not updated", even after the job the bots kept their old "~37"; a bot's page read "You won 10–8").
//   node tests/again2036.js PORT        (server: node tests/serve.mjs . PORT)   env MODEL=standard|deep|quick (default standard)
// A saved game (tests/fixtures/post199/r1.json, reviewed with v1.98, no rv.pol) is opened in Past games (360x780 touch, nl), the review is closed to the Result card, and
// Review again runs. Checked:
//   1. the chip and the progress card count MOVES over all bots ("Bots 37/72", one count for the first look and the deep check), never "Bots 3/3"; the count never goes back;
//      the time left is for the whole job and never jumps up by more than a little;
//   2. when a bot's block is replaced, its Result row shows that bot's numbers from the fresh model at once (no stale cache), while the job still runs;
//   3. after the job every bot review carries the new stamp and pol "all", the Result card equals a fresh model, and a reload of the game shows the same numbers;
//   4. another player's page is about that player: no "You won", no "Your pick", no raw text key, in the result line, the verdict and the Start tab.
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8881, MODEL = process.env.MODEL || "standard", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) { fails += 1; console.log(`FAIL ${m}${x !== "" ? "  " + JSON.stringify(x).slice(0, 500) : ""}`); } };
const CARD = () => { const g = window.__colonistGame, ov = g._stOverlay; const out = {}; g.players.forEach((p) => { const row = ov?.querySelector(`.px-row[data-pid="${p.id}"]`); const b = row?.querySelector(".px-chips .px-chip b"); out[p.id] = { acc: b ? b.textContent.replace(/\s+/g, "") : null, ql: row?.querySelector(".px-ql")?.textContent.replace(/\s+/g, "") || "" }; }); return out; };
const FRESH = async () => { const g = window.__colonistGame, M = await import("/src/post-model.js"), R = g._rv, keep = R.__pm; R.__pm = Object.create(null); const me = g._rvSoloPid?.() ?? 0; const m = M.modelOf(g, me); R.__pm = keep; const X = m.F, out = {}; g.players.forEach((p) => { out[p.id] = X.has(`acc:${p.id}`) ? X.v(`acc:${p.id}`) : null; }); return out; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "nl-NL" });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript(() => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", "nl"); });
  const boot = async () => { await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 }); };
  await boot();
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "post199", "r1.json"), "utf8")); const { meta, format, v, calib, ...rec } = j;
  const open = async () => {
    await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(400);
    await page.evaluate((id) => { const g = window.__colonistGame; g._pxHopen = id; g._pxHmenu = null; return g._histDraw(); }, meta.id); await sleep(250);
    await page.evaluate((id) => document.querySelector(`[data-pxhopen="${id}"]`).click(), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 45000 }); await sleep(700);
    await page.evaluate(() => window.__colonistGame._rvCloseReview(true)); await sleep(400);
  };
  await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
  await open();
  const bots = await page.evaluate(() => window.__colonistGame.players.filter((p) => !p.isHuman).map((p) => p.id));
  const before = await page.evaluate(CARD);
  ok(bots.every((q) => before[q]?.acc), "the Result card shows every bot's Accuracy before", before);
  // ── 4. another player's page (before the job: the old review) ──
  for (const q of bots) {
    const r = await page.evaluate(async (q) => { const g = window.__colonistGame, out = [], sl = (ms) => new Promise((r) => setTimeout(r, ms)); g._rvOpenReview(q); await sl(60);
      for (const t of ["game", "start", "strategy"]) { g._rvTab = t; g._rvDrawReview(); await sl(40); const el = document.querySelector(".rv .rv-scroll"); const tx = el.innerText;
        // v2.0.43 the Spel tab's header is the game's (the end screen's); the page is the bot's: its column leads the Move quality table
        const lead = el.querySelector(".px-qt thead th.you")?.innerText || el.querySelector(".px-qt thead th.hd")?.innerText || ""; if (t === "game" && !lead.includes(g.players[q].name)) out.push(`the table does not lead with the bot: ${lead}`);
        if (/\b(You|Jij) won\b|Your pick|Jouw keuze|Je startkeuzes|What your two|Wat je twee|Compare your spot|Vergelijk jouw/.test(tx)) out.push(`${t}: ${tx.match(/.{0,30}(\b(You|Jij) won\b|Your pick|Jouw keuze|Je startkeuzes|What your two|Wat je twee|Compare your spot|Vergelijk jouw).{0,30}/)[0]}`);
        if (/\bs2\.[a-z.0-9]+\b/.test(tx)) out.push(`${t}: raw key ${tx.match(/\bs2\.[a-z.0-9]+/)[0]}`); }
      g._rvCloseReview(true); return out; }, q);
    ok(!r.length, `seat ${q}: another player's page is about that player (result line, Start tab), no raw key`, r);
  }
  // ── the job ──
  // w47 the time estimates: before the first review on this device (no record) the sheet quotes the defaults of src/review/eta.js
  const pre = await page.evaluate(async (model) => { const g = window.__colonistGame, E = await import("/src/review/eta.js"); let raw = "x"; try { raw = localStorage.getItem(E.ETA_KEY); } catch (_) { raw = "x"; }
    g._raAsk = true; g._raPick = model; g._raRedraw(); const sheet = [...document.querySelectorAll("[data-rabox] .ra-m .ra-t:not(.ra-t2)")].map((x) => x.textContent); g._raAsk = false; g._raRedraw();
    const est = g._raEstimate(model); return { raw, sheet, est, txt: g._dpBandSec(g._raEstimate("standard").sec) }; }, MODEL);
  // w72 the sheet offers the card's depths (Standard / Deep / Super deep), its times in the card's bands of the same estimate (src/review/eta.js)
  ok(pre.raw == null && pre.sheet.length === 3 && pre.sheet.some((t) => t === pre.txt), "w47 the sheet's times come from src/review/eta.js (defaults before any run), w72 in the card's bands", pre);
  const tJob = Date.now();
  await page.evaluate((model) => { const g = window.__colonistGame; g._raStart(model); }, MODEL);
  const seen = []; let applied = 0, t0 = Date.now(), lastPlan = null;
  const doneBots = new Set();
  while (Date.now() - t0 < 600000) {
    await sleep(700);
    const s = await page.evaluate(() => { const g = window.__colonistGame, A = g._rv.again; if (!A) return null; const info = g._rvChipInfo(), F = info?.F, bt = F?.steps.find((x) => x.k === "bots"), html = g._rvFlowHtml(); return { phase: A.phase, txt: info?.txt || "", eta: (F?.etaMine || 0) + (F?.etaBots || 0), bj: bt?.j ?? null, bn: bt?.n ?? null, done: (A.plan || []).filter((e) => e.bot && e.done).map((e) => e.pid), flow: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 300) }; });
    if (!s) break;
    seen.push(s);
    for (const q of s.done) if (!doneBots.has(q)) {
      doneBots.add(q); await sleep(150);
      const job = await page.evaluate(() => !!window.__colonistGame._rv.again);
      const card = await page.evaluate(CARD), fresh = await page.evaluate(FRESH);
      const want = fresh[q] == null ? null : String(Math.round(fresh[q])), got = (card[q]?.acc || "").replace(/[~≈]/g, "");
      ok(want == null || got === want, `bot ${q} done: its Result row shows the fresh Accuracy at once`, { got: card[q], want, before: before[q], job });
      if (job) applied += 1;
    }
  }
  ok(seen.length > 2, "the job ran and was observed", seen.length);
  const botTxt = seen.filter((s) => s.phase === "bots");
  ok(botTxt.length > 0 && botTxt.every((s) => /Bots \d+\/\d+/.test(s.txt) && s.bn > bots.length), "the chip counts bot MOVES over all bots (\"Bots 37/72\"), not bots", botTxt.slice(0, 3).map((s) => s.txt));
  ok(botTxt.every((s) => !/deep|diep|first look/i.test(s.flow)), "the progress card has no \"deep\" / \"first look\" jargon in Review again", botTxt.slice(-1).map((s) => s.flow));
  ok(botTxt.every((s, k) => k === 0 || s.bj >= botTxt[k - 1].bj), "the bots' move count never goes back", botTxt.map((s) => s.bj).join(","));
  ok(botTxt.length < 2 || botTxt[botTxt.length - 1].bn === botTxt[0].bn, "the bots' total stays the same over the job", [botTxt[0]?.bn, botTxt[botTxt.length - 1]?.bn]);
  const ups = seen.filter((s, k) => k > 0 && s.eta > seen[k - 1].eta + 5);
  ok(ups.length <= 1, "the time left is for the whole job: it does not jump up when the next bot starts", seen.map((s) => s.eta).join(","));
  ok(applied >= 1 || bots.length <= 1, "at least one bot's new numbers showed while the job was still running", applied);
  // w47 the run calibrated this device: one versioned key with the kinds this model ran; the next estimate of the same job is close to its real time
  const jobSec = (Date.now() - tJob) / 1000;
  const post = await page.evaluate(async (model) => { const g = window.__colonistGame, E = await import("/src/review/eta.js"); const rec = JSON.parse(localStorage.getItem(E.ETA_KEY) || "null"); return { rec, est: g._raEstimate(model).sec }; }, MODEL);
  const want = MODEL === "quick" ? ["direct", "b.direct"] : ["q", "b.q", MODEL === "deep" ? "deep" : "full", MODEL === "deep" ? "b.deep" : "b.full", "luck"];
  ok(post.rec?.v === 1 && want.every((k) => post.rec.u?.[k]?.n > 0) && post.rec.lanes >= 1, "w47 the job stored this device's rate per kind (one versioned key)", post.rec);
  console.log(`w47 ${MODEL}: estimate before the run ${pre.est.sec} s (defaults), the job ${Math.round(jobSec)} s, the estimate after it ${post.est} s`);
  ok(post.est >= jobSec / 2 && post.est <= jobSec * 2, "w47 after the run the estimate of the same job is within 2x of its real time", { est: post.est, jobSec, pre: pre.est.sec });
  // ── 3. after the job ──
  await sleep(800);
  const st = await page.evaluate(() => { const g = window.__colonistGame; return g.players.filter((p) => !p.isHuman).map((p) => { const rv = g._rv.revs[p.id]; return { pid: p.id, pol: rv?.pol, app: rv?.app, complete: g._rvReviewComplete(p.id) }; }); });
  ok(st.every((x) => x.app && x.app !== "1.98" && x.complete && (MODEL === "quick" || x.pol === "all")), "every bot review was replaced (new stamp, pol all, complete)", st);
  const after = await page.evaluate(CARD), fresh = await page.evaluate(FRESH);
  const bad = bots.filter((q) => fresh[q] != null && (after[q]?.acc || "").replace(/[~≈]/g, "") !== String(Math.round(fresh[q])));
  ok(!bad.length, "after the job the Result card equals a fresh model for every bot", { after, fresh });
  await sleep(1500); // the history entry is written (throttled)
  await boot(); await open();
  const reload = await page.evaluate(CARD);
  ok(bots.every((q) => reload[q]?.acc === after[q]?.acc && reload[q]?.ql === after[q]?.ql), "a reload of the past game shows the same bot numbers (persisted)", { reload, after });
  ok(!errors.length, "no page or console errors", errors.slice(0, 4));
  await b.close();
  console.log(`${fails ? "FAILED" : "PASS"} again2036 (${MODEL}): ${checks - fails}/${checks}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
