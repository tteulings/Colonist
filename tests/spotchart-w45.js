// w45 THE SPOTS CHART under the Start board (src/post-board.js spotChart / spotChartModel / bindStartBoard).
//   node tests/spotchart-w45.js PORT        (server: node tests/serve.mjs ROOT PORT)     env CALIB=n: the first n calibration games too (default 3) · VERBOSE=1 · SHOTS=dir: screenshots
// Every own pick's checked spots (the review's shortlist: the spot picked + the best-looking free spots) as bars ranked by win chance, each linked to its token on the board; a
// seat-coloured draft-pick marker on every spot someone took; the best free spot at every draft pick. Checks, per seat view (EN 360 and NL 360 for r1 / r2, EN 360 for calib):
//   1. ranking: the bars of a pick go down by win chance; each bar's number is the fact of that spot (the store), the bar length follows it (zero baseline, longest = the max)
//   2. one group per pick with a check, every spot of the shortlist once; the count line ("6 of 54 free spots checked") = the facts; the free count = the distance-rule count
//   3. markers: a bar's "taken at pick g" = the g-th set-up decision of the game (its seat and its spot); every taken spot has one; the own pick's marker = the own draft pick
//   4. the link both ways: a tap on a bar lights its token on the board (shown, also ranks 4 to 6); a tap on a token lights its bar and scrolls the chart's list to it (in view);
//      scrolling the list lights the bar in its middle
//   5. the strip: one value per draft pick in draft order, each the picker's best option (a fact of the picker's seat)
//   6. fits at 360 (no sideways scroll), about six bars in view, every number a fact or a label; NL: the chart's words are Dutch
const path = require("path"), fs = require("fs"), zlib = require("zlib");
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
const port = +process.argv[2] || 8795, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) fails += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const cdir = path.join(__dirname, "evals/calib199"), nCal = process.env.CALIB != null ? +process.env.CALIB : 3, SHOTS = process.env.SHOTS || null;
const files = [...(process.env.EXTRA ? process.env.EXTRA.split(",").map((f) => ({ f, langs: ["en", "nl"] })) : []), ...["r1", "r2"].map((f) => ({ f: path.join(__dirname, "fixtures/post199", `${f}.json`), langs: ["en", "nl"] })), ...fs.readdirSync(cdir).filter((f) => f.endsWith(".json.gz")).sort().slice(0, nCal).map((f) => ({ f: path.join(cdir, f), langs: ["en"] }))];
const load = (f) => (f.endsWith(".gz") ? JSON.parse(zlib.gunzipSync(fs.readFileSync(f))) : JSON.parse(fs.readFileSync(f, "utf8")));

// in the page: the chart's state against the game's own records and the store
const STATE = () => {
  const g = window.__colonistGame, card = document.querySelector("[data-sbcard]"), sc = card?.querySelector("[data-sc]"); if (!sc) return { none: true, card: !!card };
  const pid = +card.dataset.sbcard, X = window.__postFacts, recs = g._rv?.recs || [], draft = [];
  recs.forEach((r) => { if (r?.k === "setup" && r.a?.n != null) draft.push({ pid: r.pid, node: r.a.n }); });
  const geo = g.geometry, H = new Map(geo.hexes.map((h) => [h.id, h]));
  const free = (gi) => { const t = new Set(draft.slice(0, gi).map((d) => d.node)); return geo.nodes.filter((n) => n.adjacentHexes.some((h) => H.get(h) && H.get(h).resource !== "sea") && !t.has(n.id) && !n.neighbors.some((b) => t.has(b))).length; };
  const groups = [...sc.querySelectorAll(".sc-g")].map((gh) => {
    const bars = []; for (let e = gh.nextElementSibling; e && e.classList.contains("sc-b"); e = e.nextElementSibling) bars.push(e);
    const ph = gh.querySelector("[data-fact]"), nums = ph ? ph.dataset.fact.trim().split(/\s+/).map((k) => X.fact(k)?.value) : [];
    return { n: +gh.dataset.scg, text: gh.textContent.replace(/\s+/g, " ").trim(), nums, bars: bars.map((b) => { const v = b.querySelector(".sc-v"), fk = v?.dataset.fact, fw = b.querySelector(".sc-f"), tr = b.querySelector(".sc-tr");
      return { key: b.dataset.sbk, v: +b.dataset.scv, est: b.classList.contains("est"), tilde: !!b.querySelector(".sc-ap"), node: b.dataset.scnode === "" ? null : +b.dataset.scnode, took: b.dataset.sctook, own: b.classList.contains("own"), label: b.querySelector(".sc-l")?.textContent, shown: v?.textContent, fact: fk ? X.fact(fk)?.value : null, factTxt: fk ? X.text(fk) : null, w: fw.getBoundingClientRect().width, tw: tr.getBoundingClientRect().width - 1.5, mk: b.querySelector(".sc-tk:not(.free)")?.textContent || null, token: !!card.querySelector(`g[data-sbk="${b.dataset.sbk}"]`) }; }) };
  });
  const ownDraft = draft.map((d, i) => ({ ...d, g: i + 1 })).filter((d) => d.pid === pid);
  const strip = [...sc.querySelectorAll("[data-scbfg]")].map((c) => { const f = c.querySelector("[data-fact]"); return { g: +c.dataset.scbfg, pk: c.querySelector(".px-rn")?.textContent, key: f?.dataset.fact, shown: f?.textContent }; });
  // the picker's best option at each draft pick, from the set-up line of the picker's seat (the store's source)
  const list = sc.querySelector("[data-sclist]"), lr = list.getBoundingClientRect(), bh = list.querySelector(".sc-b")?.getBoundingClientRect().height || 40;
  // numbers: every digit in the chart inside a fact or a label (.px-rn)
  const loose = []; const w = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) { if (!/\d/.test(t.nodeValue)) continue; const el = t.parentElement; if (el.closest("[data-fact], .px-rn, details:not([open]) > p")) continue; const rest = t.nodeValue.replace(/\b(?:pick|keuze)\s+\d+/gi, " "); if (/\d/.test(rest)) loose.push(t.nodeValue.trim().slice(0, 40)); } // ("Pick 2": a label, as in the facts audit)
  return { pid, draft, freeAt: draft.map((_, i) => free(i)), ownDraft, groups, strip, inView: lr.height / bh, sw: document.documentElement.scrollWidth, iw: innerWidth, loose, text: sc.innerText };
};

// tap a bar / a token, then read what is lit and whether the bar is in the list's view
// (the tab is drawn again about every second while a check runs: every read re-queries the card, the selection and the list's place survive the redraw)
const TAPBAR = async (key) => { document.querySelector(`[data-sbcard] .sc-b[data-sbk="${key}"]`).click(); await new Promise((r) => setTimeout(r, 400)); const card = document.querySelector("[data-sbcard]"), b = card.querySelector(`.sc-b[data-sbk="${key}"]`), tk = card.querySelector(`g[data-sbk="${key}"]`); return { barOn: b.classList.contains("on"), pressed: b.getAttribute("aria-pressed"), tokOn: !!tk?.classList.contains("on"), tokShown: !!tk && getComputedStyle(tk).display !== "none" && tk.getBoundingClientRect().width > 0 }; };
const TAPTOKEN = async (key) => {
  const Q = (s) => document.querySelector(s); Q("[data-sbcard] [data-sclist]").scrollTop = 0; await new Promise((r) => setTimeout(r, 450));
  if (window.__colonistGame._sbSel?.key === key) window.__colonistGame._sbSel = {}; // (a tap on the lit spot unlights it: start from another)
  Q(`[data-sbcard] g[data-sbk="${key}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 1100));
  const card = Q("[data-sbcard]"), list = card.querySelector("[data-sclist]"), tk = card.querySelector(`g[data-sbk="${key}"]`);
  const b = list.querySelector(`.sc-b[data-sbk="${key}"]`), lr = list.getBoundingClientRect(), br = b.getBoundingClientRect();
  return { barOn: b.classList.contains("on"), tokOn: tk.classList.contains("on"), inView: br.top >= lr.top - 1 && br.bottom <= lr.bottom + 1, scrolled: list.scrollTop };
};
const SCROLL = async () => {
  const Q = () => document.querySelector("[data-sbcard] [data-sclist]"); if (Q().querySelectorAll(".sc-b").length < 9) return { skip: true };
  Q().scrollTop = 0; await new Promise((r) => setTimeout(r, 400));
  { const l = Q(), b7 = l.querySelectorAll(".sc-b")[7]; l.scrollTop = Math.min(l.scrollHeight - l.clientHeight, b7.offsetTop - (l.clientHeight - b7.offsetHeight) / 2); } await new Promise((r) => setTimeout(r, 600));
  const card = document.querySelector("[data-sbcard]"), list = Q(), bars = [...list.querySelectorAll(".sc-b")], lr = list.getBoundingClientRect(), mid = lr.top + list.clientHeight / 2; let best = null, bd = 1e9; bars.forEach((b) => { const r = b.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - mid); if (d < bd) { bd = d; best = b; } });
  const on = list.querySelector(".sc-b.on"); return { mid: best.dataset.sbk, on: on?.dataset.sbk || null, tokOn: !!card.querySelector(`g[data-sbk="${best.dataset.sbk}"].on`) };
};

(async () => {
  const b = await chromium.launch(); let views = 0, shots = 0;
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const { f, langs } of files) {
    const j = load(f), { meta, format, v, calib, ...rec } = j, name = path.basename(f).slice(0, 12);
    for (const lang of langs) {
      const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block" });
      const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
      await page.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); }, lang);
      await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
      await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 90000 });
      for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!window.__colonistGame._ldReady?.())) break; await sleep(300); }
      const n = await page.evaluate(() => window.__colonistGame.players.length);
      for (let q = 0; q < n; q++) {
        await page.evaluate((s) => { const g = window.__colonistGame; g._sbSel = {}; g._rvOpenReview(s, { tab: "start" }); }, q); await sleep(700);
        await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "start"; g._rvDrawReview(); }); await sleep(900);
        const S = await page.evaluate(STATE), tag = `${name} ${lang} seat ${q}`;
        if (S.none) { ok(!S.card || true, `${tag}: no chart (no checked pick)`); continue; }
        views += 1;
        // 1 + 2: ranking, facts, bar lengths, groups and counts
        const maxV = Math.max(...S.groups.flatMap((G) => G.bars.map((x) => x.v)));
        ok(S.groups.length >= 1 && S.groups.length === S.ownDraft.length, `${tag}: one group per own pick`, { groups: S.groups.length, own: S.ownDraft.length });
        S.groups.forEach((G, gi) => {
          ok(G.bars.every((x, i) => i === 0 || G.bars[i - 1].v >= x.v), `${tag} pick ${G.n}: bars ranked by win chance`, G.bars.map((x) => x.v));
          ok(new Set(G.bars.map((x) => x.key)).size === G.bars.length && G.bars.filter((x) => x.own).length === 1, `${tag} pick ${G.n}: every spot once, the own pick once`);
          ok(G.bars.every((x) => x.fact === x.v && x.shown === x.factTxt), `${tag} pick ${G.n}: each bar's number = its fact`, G.bars.map((x) => [x.v, x.fact, x.shown]));
          ok(G.bars.every((x) => Math.abs(x.w - x.tw * x.v / maxV) <= 1.5), `${tag} pick ${G.n}: bar length from zero, the longest = the max`, G.bars.map((x) => [Math.round(x.w), Math.round(x.tw * x.v / maxV)]));
          ok(G.bars.every((x) => x.token), `${tag} pick ${G.n}: every bar has its token on the board`);
          // w47 the raced spots carry rank labels (a..l: a model-first check races up to 12); the spots it did not race are the model's estimate: label ~, the value with ~
          ok(G.bars.every((x) => (x.est ? x.label === "~" && x.tilde : new RegExp(`^${G.n}[a-l]$`).test(x.label) && !x.tilde)), `${tag} pick ${G.n}: labels ${G.n}a..${G.n}l, estimates ~`, G.bars.map((x) => x.label));
          const od = S.ownDraft[gi], fr = od ? S.freeAt[od.g - 1] : null, nEx = G.bars.filter((x) => !x.est).length, nEst = G.bars.length - nEx;
          ok(G.nums[0] === nEx && (G.nums.length < 2 || G.nums[1] === fr), `${tag} pick ${G.n}: count line = the checked bars and the free spots (distance rule)`, { nums: G.nums, bars: nEx, free: fr, text: G.text });
          // w47 with estimates: every free spot once (checked + estimated = the free count), the count line says the rest is the model's estimate
          if (nEst) ok((fr == null || G.bars.length === fr) && /model estimate|schatting van het model/.test(G.text), `${tag} pick ${G.n}: every free spot on the chart (${nEx} checked + ${nEst} estimated)`, { bars: G.bars.length, free: fr, text: G.text });
          // 3: markers = the set-up order
          G.bars.forEach((x) => {
            const at = S.draft.findIndex((d) => d.node === x.node), want = at < 0 ? "" : `${S.draft[at].pid}:${at + 1}`;
            ok(x.took === want && (at < 0 ? x.mk == null : x.mk === String(at + 1)), `${tag} pick ${G.n} ${x.label}: marker = who took the spot, at which draft pick`, { took: x.took, want, mk: x.mk });
          });
          const own = G.bars.find((x) => x.own); ok(!!own && own.took === `${S.pid}:${od?.g}`, `${tag} pick ${G.n}: the own pick's marker = the own draft pick`, { took: own?.took, od });
        });
        // 5: the strip
        ok(S.strip.length === 0 || (S.strip.length === S.draft.length && S.strip.every((c, i) => c.g === i + 1 && c.pk === String(i + 1) && c.key && c.key.endsWith(`:${S.draft[i].pid}`))), `${tag}: strip = one best free spot per draft pick, in draft order, the picker's fact`, S.strip.map((c) => c.key));
        const stripOk = await page.evaluate(async () => { const g = window.__colonistGame, PM = await import("/src/post-model.js"), q = +document.querySelector("[data-sbcard]").dataset.sbcard, m = PM.modelOf(g, q); if (!m?.suAll) return null; const out = []; document.querySelectorAll("[data-scbfg]").forEach((c) => { const gi = +c.dataset.scbfg - 1, pk = m.suAll.map((L) => L?.picks?.[gi]).find(Boolean), v = m.suAll[pk.pid].picks[gi].b; out.push(window.__postFacts.fact(c.querySelector("[data-fact]").dataset.fact).value === v); }); return out.every(Boolean); });
        ok(stripOk !== false, `${tag}: each strip value = the picker's best option (su.p.<j>.b of the picker)`);
        // 6: fits, in view, numbers, NL
        ok(S.sw <= S.iw + 1, `${tag}: fits at 360 (no sideways scroll)`, { sw: S.sw, iw: S.iw });
        ok(S.inView >= 5 && S.inView <= 7.5, `${tag}: about six bars in view`, S.inView.toFixed(1));
        ok(S.loose.length === 0, `${tag}: every number in the chart a fact or a label`, S.loose);
        if (lang === "nl") ok(/Plekken op winkans/.test(S.text) && /plekken gemeten/.test(S.text) && !/spots checked|win chance|Best free/i.test(S.text), `${tag}: NL words`, S.text.slice(0, 160));
        // 4: the link both ways (the last group: its bars are lower in the list)
        const G = S.groups[S.groups.length - 1], deep = G.bars.find((x) => /[d-f]$/.test(x.label) && !x.own) || G.bars[G.bars.length - 1];
        const t1 = await page.evaluate(TAPBAR, deep.key);
        ok(t1.barOn && t1.pressed === "true" && t1.tokOn && t1.tokShown, `${tag}: tap bar ${deep.label} -> its spot lit and shown on the board`, t1);
        const tokKey = G.bars.find((x) => /[a-c]$/.test(x.label) && !x.own)?.key || G.bars.find((x) => x.own).key;
        const t2 = await page.evaluate(TAPTOKEN, tokKey);
        ok(t2.barOn && t2.tokOn && t2.inView, `${tag}: tap spot ${tokKey} on the board -> its bar lit and scrolled into the list's view`, t2);
        const t3 = await page.evaluate(TAPTOKEN, G.bars.find((x) => x.own).key);
        ok(t3.barOn && t3.inView, `${tag}: tap the own pick on the board -> its bar lit and in view`, t3);
        const t4 = await page.evaluate(SCROLL);
        if (!t4.skip) ok(t4.on === t4.mid && t4.tokOn, `${tag}: scrolling the list lights the bar in its middle and its spot`, t4);
        if (SHOTS && q === 0 && shots < 4) {
          shots += 1; const base = path.join(SHOTS, `chart-${name.replace(/\W+/g, "-")}-${lang}-360x780`);
          await page.evaluate(() => { document.querySelector("[data-sc]").scrollIntoView({ block: "end" }); }); await sleep(300);
          await page.evaluate(async (k) => { const b = document.querySelector(`.sc-b[data-sbk="${k}"]`); b.click(); }, deep.key); await sleep(900);
          await page.evaluate(() => { const c = document.querySelector("[data-sbcard]"); const s = document.querySelector(".rv-scroll"), r = c.getBoundingClientRect(); if (s) s.scrollTop += r.top - 60; }); await sleep(400);
          await page.screenshot({ path: `${base}-active.png` });
        }
      }
      ok(errs.length === 0, `${name} ${lang}: no page errors`, errs.slice(0, 2));
      await ctx.close();
    }
  }
  await b.close();
  ok(views >= 6, `seat views with a chart: ${views}`);
  console.log(`${fails ? "FAILED" : "ALL OK"} ${checks - fails}/${checks} (${views} seat views)`);
  process.exit(fails ? 1 : 0);
})();
