// w45 THE SPOTS CHART under the Start board (src/post-board.js spotChart / spotChartModel / bindStartBoard).
//   node tests/spotchart-w45.js PORT        (server: node tests/serve.mjs ROOT PORT)     env CALIB=n: the first n calibration games too (default 3) · VERBOSE=1 · SHOTS=dir: screenshots
// w48 views: the Start (the opening), every own pick and the other seats' picks (see tests/boardlink-w48.js for scrub / board tap / summary tap).
// w48 R4 (the user: the global picture) no turn-order row: ONE chart by default (the opening, or your pick 1 when you picked first), each chosen spot marked with its
// seat's colour and which of that seat's picks it was (1 / 2), and under it a summary: the best spot, then per seat (draft order) its spots (rank on the chart · win chance).
// w47 a COLUMN chart per own pick (x = spots, best on the left; y = win chance), one pick at a time, with the turn order (one chip per draft pick) above it.
// Checks, per seat view (EN 360 and NL 360 for r1 / r2, EN 360 for calib):
//   1. ranking: the columns of a pick go down by win chance; each column's number is the fact of that spot, its height follows it (zero baseline, the axis top = --top)
//   2. one group per own pick, every spot once, the own pick once; the count line = the facts; with estimates every free spot (distance rule) is a column
//   3. labels: a raced spot its board label (1a..1l), an estimate its rank (and ~ before its value); markers: "taken at pick g" = the g-th set-up decision
//   4. default view: the top 15 + every spot taken in the draft + the own pick, a ⋯ where ranks are skipped; "Show all" shows every column, still no sideways scroll
//   5. (w48 R4) the summary under the main chart: the best spot = its first column; one row per seat in draft order, its spots = its draft picks, each with its rank and
//      the column's fact; your own spot opens what was still free at that pick (and "‹ Start" back); markers = that seat's 1st / 2nd pick. The line in an own view ("Before your pick 2, 2 of your top 5 were gone") = recomputed from the columns
//   6. the links: a tap on a column lights its token on the board; a tap on a token lights its column; a tap on a spot in the summary lights its column and token
//   7. the (i) strip: one best free spot per draft pick, the picker's fact; every number a fact or a label; NL words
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
  const facts = (el) => (el?.dataset.fact ? el.dataset.fact.trim().split(/\s+/).map((k) => X.fact(k)?.value) : []);
  const views = [...sc.querySelectorAll("[data-scg]")].map((gh) => {
    const list = gh.querySelector("[data-sclist]"), seq = [...list.children].map((e) => (e.classList.contains("sc-gap") ? "gap" : e.classList.contains("sc-hid") ? "hid" : "col"));
    const og = gh.querySelector("[data-scog]");
    return { n: +gh.dataset.scg, id: gh.dataset.scg, kind: gh.dataset.sckind, src: gh.dataset.scsrc || null, hidden: gh.hidden, note: gh.querySelector(".sc-nt")?.textContent || "", text: (gh.querySelector(".sc-sub .sc-cn0") || gh.querySelector(".sc-sub")).textContent.replace(/\s+/g, " ").trim(), nums: facts(gh.querySelector(".sc-sub .sc-cn0 [data-fact], .sc-sub [data-fact]")), top: +list.style.getPropertyValue("--top"), seq,
      og: og ? { text: og.textContent, nums: facts(og.querySelector("[data-fact]") || (og.dataset.fact ? og : null)) } : null,
      cols: [...list.querySelectorAll(".sc-c")].map((b) => { const v = b.querySelector(".sc-v"), fk = v?.dataset.fact, fw = b.querySelector(".sc-f"), br = b.querySelector(".sc-bar");
        return { key: b.dataset.sbk, v: +b.dataset.scv, est: b.classList.contains("est"), hid: b.classList.contains("sc-hid"), node: b.dataset.scnode === "" ? null : +b.dataset.scnode, took: b.dataset.sctook, own: b.classList.contains("own"), label: b.querySelector(".sc-l")?.textContent, shown: v?.textContent, fact: fk ? X.fact(fk)?.value : null, factTxt: fk ? X.text(fk, { bare: true }) : null, h: fw.getBoundingClientRect().height, ph: br.getBoundingClientRect().height, mk: b.querySelector(".sc-tk:not(.free)")?.textContent || null, token: !!card.querySelector(`g[data-sbk="${b.dataset.sbk}"]`) }; }) };
  });
  const groups = views.filter((G) => G.kind === "own"), others = views.filter((G) => G.kind !== "own");
  const ownDraft = draft.map((d, i) => ({ ...d, g: i + 1 })).filter((d) => d.pid === pid);
  const sum = [...sc.querySelectorAll("[data-scsum]")].map((u) => ({ view: u.closest("[data-scg]")?.dataset.scg, best: (() => { const b = u.querySelector(".sc-sb [data-scto]"); return b ? { key: b.dataset.scto, rk: b.querySelector(".sc-rk")?.textContent, fact: X.fact(b.querySelector("[data-fact]")?.dataset.fact)?.value } : null; })(),
    rows: [...u.querySelectorAll(".sc-sr")].map((r) => ({ seat: +/--p(\d+)/.exec(r.querySelector(".sc-sd").getAttribute("style"))[1], me: r.classList.contains("me"), name: r.querySelector(".sc-sn").textContent,
      spots: [...r.querySelectorAll(".sc-sp")].map((b) => ({ to: b.dataset.scto || null, scp: b.dataset.scp || null, rk: b.querySelector(".sc-rk")?.textContent, fact: X.fact(b.querySelector("[data-fact]")?.dataset.fact)?.value, box: [Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)] })) })) }));
  const strip = [...sc.querySelectorAll("[data-scbfg]")].map((c) => { const f = c.querySelector("[data-fact]"); return { g: +c.dataset.scbfg, pk: c.querySelector(".px-rn")?.textContent, key: f?.dataset.fact, shown: f?.textContent }; });
  const sr = sc.getBoundingClientRect(), over = [...sc.querySelectorAll(".sc-c, .sc-sp, .sc-sr")].filter((x) => x.offsetWidth && x.getBoundingClientRect().right > sr.right + 4).length;
  // numbers: every digit in the chart inside a fact or a label (.px-rn), the axis (.px-scale), or a closed (i)
  const loose = []; const w = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) { if (!/\d/.test(t.nodeValue)) continue; const el = t.parentElement; if (el.closest("[data-fact], .px-rn, .px-scale, details:not([open]) > p")) continue; const rest = t.nodeValue.replace(/\b(?:pick|keuze)\s+\d+/gi, " "); if (/\d/.test(rest)) loose.push(t.nodeValue.trim().slice(0, 40)); }
  const open = g._rv?.revs?.[pid]?.open || null, back = [...sc.querySelectorAll(".sc-back")].map((b) => ({ view: b.closest("[data-scg]").dataset.scg, scp: b.dataset.scp })), order = !!sc.querySelector(".sc-ord, .sc-oc, .sc-st");
  return { pid, nSeats: g.players.length, draft, freeAt: draft.map((_, i) => free(i)), ownDraft, groups, others, open, sum, back, order, strip, over, sw: document.documentElement.scrollWidth, iw: innerWidth, loose, text: sc.innerText, all: sc.classList.contains("all") };
};

// taps (the tab is drawn again about every second while a check runs: every read re-queries the card; the selection survives the redraw)
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const lit = (key) => { const card = document.querySelector("[data-sbcard]"), b = card.querySelector(`.sc-c[data-sbk="${key}"]`), tk = card.querySelector(`g[data-sbk="${key}"]`), gp = b?.closest("[data-scg]");
  return { colOn: !!b?.classList.contains("on"), pressed: b?.getAttribute("aria-pressed") ?? null, colShown: !!b && b.offsetWidth > 0, group: gp ? gp.dataset.scg : null, tokOn: !!tk?.classList.contains("on"), tokShown: !!tk && getComputedStyle(tk).display !== "none" && tk.getBoundingClientRect().width > 0, view: [...card.querySelectorAll("[data-scg]")].find((x) => !x.hidden)?.dataset.scg }; };
const TAPCOL = async (key) => { window.__colonistGame._sbSel = {}; document.querySelector(`[data-sbcard] .sc-c[data-sbk="${key}"]`).click(); await window.__scW(400); return window.__scLit(key); };
const TAPTOKEN = async (key) => { window.__colonistGame._sbSel = {}; document.querySelector(`[data-sbcard] g[data-sbk="${key}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true })); await window.__scW(700); return window.__scLit(key); };
const TAPSUM = async (sel) => { window.__colonistGame._sbSel = {}; const e = document.querySelector(`[data-sbcard] [data-scsum] ${sel}`); if (!e) return { missing: sel }; e.click(); await window.__scW(500); const S = window.__colonistGame._sbSel?.key || null, gh = document.querySelector("[data-sbcard] svg.px-mapsvg .bl-g.on:not(.alt)")?.getAttribute("data-blid") || null; return { key: S, gh, ...(S ? window.__scLit(S) : { view: [...document.querySelectorAll("[data-sbcard] [data-scg]")].find((x) => !x.hidden)?.dataset.scg }) }; };
const TAPBACK = async () => { const e = document.querySelector("[data-sbcard] [data-scg]:not([hidden]) .sc-back"); if (!e) return { missing: true }; e.click(); await window.__scW(400); return { view: [...document.querySelectorAll("[data-sbcard] [data-scg]")].find((x) => !x.hidden)?.dataset.scg, sel: window.__colonistGame._sbSel?.key || null }; };
const SHOWALL = async () => { const b = [...document.querySelectorAll("[data-sbcard] [data-scg]:not([hidden]) [data-scall]")][0]; if (!b) return { skip: true }; b.click(); await window.__scW(400); const sc = document.querySelector("[data-sc]"), G = sc.querySelector("[data-scg]:not([hidden])"), cols = [...G.querySelectorAll(".sc-c")]; const r = { all: sc.classList.contains("all"), shown: cols.filter((c) => c.offsetWidth > 0).length, n: cols.length, sw: document.documentElement.scrollWidth, iw: innerWidth, over: cols.filter((c) => c.getBoundingClientRect().right > sc.getBoundingClientRect().right + 1).length }; sc.querySelector("[data-scg]:not([hidden]) [data-scall]").click(); await window.__scW(300); return r; };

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
      await page.evaluate(`window.__scW = ${W.toString()}; window.__scLit = ${lit.toString()};`);
      const n = await page.evaluate(() => window.__colonistGame.players.length);
      for (let q = 0; q < n; q++) {
        await page.evaluate((s) => { const g = window.__colonistGame; g._sbSel = {}; g._scAll = {}; g._scPick = {}; g._rvOpenReview(s, { tab: "start" }); }, q); await sleep(700);
        await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "start"; g._rvDrawReview(); }); await sleep(900);
        const S = await page.evaluate(STATE), tag = `${name} ${lang} seat ${q}`;
        if (S.none) { ok(!S.card || true, `${tag}: no chart (no checked pick)`); continue; }
        views += 1;
        // 1 + 2 + 3: ranking, facts, heights, labels, groups and counts, markers
        ok(S.groups.length >= 1 && S.groups.length === S.ownDraft.length, `${tag}: one group per own pick`, { groups: S.groups.length, own: S.ownDraft.length });
        ok([...S.groups, ...S.others].filter((G) => !G.hidden).length === 1, `${tag}: one view at a time`);
        S.groups.forEach((G, gi) => {
          const C = G.cols;
          ok(C.every((x, i) => i === 0 || C[i - 1].v >= x.v), `${tag} pick ${G.n}: columns ranked by win chance`, C.map((x) => x.v));
          ok(new Set(C.map((x) => x.key)).size === C.length && C.filter((x) => x.own).length === 1, `${tag} pick ${G.n}: every spot once, the own pick once`);
          ok(C.every((x) => x.fact === x.v && x.shown === x.factTxt), `${tag} pick ${G.n}: each column's number = its fact`, C.filter((x) => !(x.fact === x.v && x.shown === x.factTxt)).map((x) => [x.v, x.fact, x.shown]).slice(0, 4));
          if (!G.hidden) ok(C.filter((x) => !x.hid).every((x) => Math.abs(x.h - x.ph * x.v / G.top) <= 1.5) && G.top >= 40 && G.top >= Math.max(...C.map((x) => x.v)), `${tag} pick ${G.n}: column height from zero (axis top ${G.top})`, C.filter((x) => !x.hid).map((x) => [Math.round(x.h), Math.round(x.ph * x.v / G.top)]).slice(0, 6));
          ok(C.every((x) => x.token), `${tag} pick ${G.n}: every column has its token on the board`);
          ok(C.every((x, i) => (new RegExp(`^${G.n}[a-l]$`).test(x.label) ? !x.est && x.token : x.label === String(i + 1))), `${tag} pick ${G.n}: labels = the board's names (${G.n}a, ${G.n}b, ...: every raced spot with a token), else the rank`, C.map((x) => x.label).slice(0, 20));
          const od = S.ownDraft[gi], fr = od ? S.freeAt[od.g - 1] : null, nEx = C.filter((x) => !x.est).length, nEst = C.length - nEx, nShown = C.filter((x) => !x.hid).length;
          ok(nShown < C.length ? G.nums.join() === `15,${nShown},${C.length}` : G.nums.join() === String(C.length), `${tag} pick ${G.n}: count line = top 15 + the columns shown, of all`, { nums: G.nums, shown: nShown, cols: C.length, text: G.text });
          if (nEst || nEx > 12) ok(fr == null || C.length === fr, `${tag} pick ${G.n}: every free spot on the chart (${nEx} exact + ${nEst} estimated, distance rule)`, { cols: C.length, free: fr });
          C.forEach((x) => { const at = S.draft.findIndex((d) => d.node === x.node), want = at < 0 ? "" : `${S.draft[at].pid}:${at + 1}`, k = at < 0 ? 0 : S.draft.slice(0, at + 1).filter((d) => d.pid === S.draft[at].pid).length;
            if (!(x.took === want && (at < 0 ? x.mk == null : x.mk === String(k)))) ok(false, `${tag} pick ${G.n} ${x.label}: marker = who took the spot, which of that seat's picks`, { took: x.took, want, mk: x.mk, k }); });
          ok(true, `${tag} pick ${G.n}: markers checked`);
          const own = C.find((x) => x.own); ok(!!own && own.took === `${S.pid}:${od?.g}`, `${tag} pick ${G.n}: the own pick's marker = the own draft pick`, { took: own?.took, od });
          // 4: the default view: top 15 + taken + own; a ⋯ before every skipped run that has a shown column after it
          const want = C.map((x, i) => i < 15 || x.own || !!x.took); ok(C.every((x, i) => x.hid === !want[i]), `${tag} pick ${G.n}: default view = top 15 + every taken spot + the own pick`);
          let gaps = 0; for (let i = 1; i < want.length; i++) if (want[i] && !want[i - 1]) gaps += 1;
          ok(G.seq.filter((t) => t === "gap").length === gaps && G.seq.every((t, i) => t !== "gap" || G.seq[i + 1] === "col"), `${tag} pick ${G.n}: a ⋯ where ranks are skipped (${gaps})`, G.seq.join(" ").slice(0, 120));
          // 5b: the turn-order line: pick 1 = the draft picks before it; a later pick = how many of the previous pick's top 5 (not own) another seat had taken by then
          if (G.og && od) {
            if (gi === 0) ok(od.g === 1 ? /first|eerste/.test(G.og.text) : G.og.nums[0] === od.g - 1, `${tag} pick ${G.n}: "spots gone" = the draft picks before it`, { og: G.og, g: od.g });
            else { const pv = S.groups[gi - 1].cols.filter((x) => !x.own).slice(0, 5), n = pv.filter((x) => x.took && +x.took.split(":")[0] !== S.pid && +x.took.split(":")[1] < od.g).length;
              ok(G.og.nums[0] === n && G.og.nums[1] === pv.length, `${tag} pick ${G.n}: "${n} of your top ${pv.length} were gone"`, { og: G.og, n }); }
          }
        });
        // 5 (w48 R4): no turn-order row; the main view (the opening, or your pick 1 when you picked first, else your first pick) on view; the summary under it only
        const firstMe = S.draft[0]?.pid === S.pid, mainId = S.others.some((G) => G.kind === "start") ? "s" : firstMe ? "1" : S.groups[0]?.id, MV = [...S.groups, ...S.others].find((G) => G.id === mainId);
        ok(!S.order, `${tag}: no turn-order row (w48 R4)`);
        ok(!!MV && !MV.hidden, `${tag}: the main view on view by default (the opening, or your pick 1 when you picked first)`, { mainId, open: !!S.open, firstMe });
        ok(S.others.every((G) => G.kind !== "bot"), `${tag}: no per-pick views of the other seats (w48 R4)`, S.others.map((G) => G.id));
        ok(S.sum.length === 1 && S.sum[0].view === mainId, `${tag}: one summary, under the main chart`, S.sum.map((u) => u.view));
        if (S.sum.length === 1 && MV) {
          const U = S.sum[0], rank = new Map(MV.cols.map((x, i) => [x.node, { rk: String(i + 1), x }])), seats = [...new Set(S.draft.map((d) => d.pid))];
          ok(U.best && U.best.key === MV.cols[0].key && U.best.rk === "1" && U.best.fact === MV.cols[0].v, `${tag}: summary: the best spot = the chart's first column, its fact`, U.best);
          ok(U.rows.map((r) => r.seat).join() === seats.join() && U.rows.every((r) => r.me === (r.seat === S.pid)), `${tag}: summary: one row per seat, in draft order`, U.rows.map((r) => r.seat));
          U.rows.forEach((r) => { const ds = S.draft.map((d, i) => ({ ...d, g: i + 1 })).filter((d) => d.pid === r.seat);
            // each draft pick of the seat: on the main chart its rank there and the column's fact; your own spot not on it: its rank and fact at that pick; else no number
            const want = ds.map((d) => { const og = r.seat === S.pid ? S.groups.find((G) => +G.id === S.ownDraft.findIndex((o) => o.node === d.node) + 1) : null, m0 = rank.get(d.node);
              const via = og && og.id !== mainId ? og : null, at = m0 ? m0 : og ? (() => { const i = og.cols.findIndex((x) => x.node === d.node); return i >= 0 ? { rk: String(i + 1), x: og.cols[i] } : null; })() : null;
              return { rk: at?.rk, v: at?.x.v, scp: via ? via.id : null, to: via ? null : at ? at.x.key : `d${d.g}` }; });
            ok(r.spots.length === want.length && r.spots.every((p, i) => p.rk === want[i].rk && p.fact === want[i].v && p.scp === want[i].scp && p.to === want[i].to), `${tag}: summary seat ${r.seat}: one spot per draft pick (rank and fact from the chart, or your pick's own; a link to its view or column)`, { got: r.spots.map((p) => [p.rk, p.fact, p.scp, p.to]), want: want.map((w) => [w.rk, w.v, w.scp, w.to]) });
            ok(r.spots.every((p) => p.box[1] >= 40), `${tag}: summary seat ${r.seat}: 40 px taps`, r.spots.map((p) => p.box)); });
          ok(S.back.every((b) => b.scp === mainId) && S.back.length === [...S.groups, ...S.others].length - 1, `${tag}: every other view has "‹ Start" back to the main view`, S.back);
        }
        // w48 the other views: the opening (exact, every spot) and the other seats' picks (the opening ranking of the free spots: estimates; or their own quick check)
        S.others.forEach((G) => {
          const C = G.cols, d = G.kind === "bot" ? S.draft[+G.id.slice(1) - 1] : null, chosen = G.kind === "start" ? S.open?.node : d?.node;
          ok(C.every((x, i) => i === 0 || C[i - 1].v >= x.v) && C.every((x) => x.fact === x.v && x.shown === x.factTxt), `${tag} ${G.id}: ranked by win chance, each number its fact`);
          ok(C.filter((x) => x.own).length === 1 && C.find((x) => x.own).node === chosen && C.every((x, i) => x.label === String(i + 1)), `${tag} ${G.id}: the spot chosen there marked once; labels = ranks`, { chosen, own: C.filter((x) => x.own).map((x) => x.node) });
          if (G.kind === "start") ok(C.every((x) => !x.est) && C.length === S.open.spots.length, `${tag} ${G.id}: the opening: every spot raced, exact`, { n: C.length });
          if (G.kind === "bot" && G.src === "open") { const fr = S.freeAt[+G.id.slice(1) - 1]; ok(C.every((x) => x.est) && (fr == null || C.length <= fr) && /start ranking|ranglijst van de start|startranglijst/.test(G.text + (G.note || "")), `${tag} ${G.id}: the opening ranking of the spots still free, all estimates`, { n: C.length, fr }); }
          if (G.kind === "bot") ok(G.src === "check" ? C.some((x) => !x.est) : true, `${tag} ${G.id}: the seat's own check (when there is one) gives the columns: measured, exact`, { src: G.src });
          if (G.kind === "bot") ok(!/\d/.test(G.note || ""), `${tag} ${G.id}: one number per spot (w48 R1): no second set of numbers in the note`, G.note);
        });
        // 7: the strip in the (i)
        ok(S.strip.length === 0 || (S.strip.length === S.draft.length && S.strip.every((c, i) => c.g === i + 1 && c.pk === String(i + 1) && c.key && c.key.endsWith(`:${S.draft[i].pid}`))), `${tag}: strip = one best free spot per draft pick, in draft order, the picker's fact`, S.strip.map((c) => c.key));
        const stripOk = await page.evaluate(async () => { const g = window.__colonistGame, PM = await import("/src/post-model.js"), q = +document.querySelector("[data-sbcard]").dataset.sbcard, m = PM.modelOf(g, q); if (!m?.suAll) return null; const out = []; document.querySelectorAll("[data-scbfg]").forEach((c) => { const gi = +c.dataset.scbfg - 1, pk = m.suAll.map((L) => L?.picks?.[gi]).find(Boolean), v = m.suAll[pk.pid].picks[gi].b; out.push(window.__postFacts.fact(c.querySelector("[data-fact]").dataset.fact).value === v); }); return out.every(Boolean); });
        ok(stripOk !== false, `${tag}: each strip value = the picker's best option (su.p.<j>.b of the picker)`);
        // fits, numbers, NL
        ok(S.sw <= S.iw + 1 && S.over === 0, `${tag}: fits at 360 (no sideways scroll, no column or chip past the card)`, { sw: S.sw, iw: S.iw, over: S.over });
        ok(S.loose.length === 0, `${tag}: every number in the chart a fact or a label`, S.loose);
        if (lang === "nl") ok(/Plekken op winkans/.test(S.text) && /alles wat gekozen is|elke plek/.test(S.text) && /Beste plek/.test(S.text) && /goud = exact|licht = schatting/.test(S.text) && !/spots checked|win chance|Best free|Show all|Order\b|were gone|picked first|every spot|Best spot|gold =|light =|chosen at/i.test(S.text), `${tag}: NL words`, S.text.slice(0, 200));
        const sa = await page.evaluate(SHOWALL);
        if (!sa.skip) ok(sa.all && sa.shown === sa.n && sa.sw <= sa.iw + 1 && sa.over === 0, `${tag}: Show all: every column shown, still fits`, sa);
        // 6: the links. The last pick: its own chip switches the chart to it
        const GL = S.groups[S.groups.length - 1], odL = S.ownDraft[S.ownDraft.length - 1];
        const c1 = GL.id === mainId ? await page.evaluate(TAPSUM, `.sc-sr.me .sc-sp:last-child`) : await page.evaluate(TAPSUM, `.sc-sp[data-scp="${GL.id}"]`);
        ok(c1.view === String(GL.n) && c1.colOn && c1.tokOn && c1.key === `p${GL.n}`, `${tag}: tap your spot ${odL.g} in the summary -> pick ${GL.n} on view, its column and spot lit`, c1);
        if (GL.id !== mainId) { const bk = await page.evaluate(TAPBACK); ok(bk.view === mainId && !bk.sel, `${tag}: "‹ Start" -> the main chart back, nothing lit`, bk); await page.evaluate((id) => { document.querySelector(`[data-sbcard] [data-scsum] [data-scp="${id}"]`)?.click(); }, GL.id); await sleep(400); }
        const deep = GL.cols.find((x) => !x.own && !x.est && /[d-l]$/.test(x.label)) || GL.cols.find((x) => !x.own && x.est) || GL.cols[GL.cols.length - 1];
        const t1 = await page.evaluate(TAPCOL, deep.key);
        ok(t1.colOn && t1.pressed === "true" && t1.colShown && t1.tokOn && t1.tokShown, `${tag}: tap column ${deep.label} -> its spot lit and shown on the board`, t1);
        const tk = GL.cols.find((x) => x.took && !x.own && !x.est && new RegExp(`^${GL.n}[a-c]$`).test(x.label)); // (ranks a to c: the tokens always on the board; the rest show only while lit)
        if (tk) { const t2 = await page.evaluate(TAPTOKEN, tk.key); ok(t2.colOn && t2.colShown && t2.tokOn, `${tag}: tap spot ${tk.label} on the board -> its column lit`, t2); }
        // (w48 R4) a spot of another seat in the summary: the main chart on view, that spot's column and its place on the board lit
        if (S.sum.length === 1 && MV) await page.evaluate(TAPBACK); // (the summary sits under the main chart: back to it first)
        if (S.sum.length === 1 && MV) for (const r of S.sum[0].rows.filter((r) => !r.me)) for (const p of r.spots) {
          const c2 = await page.evaluate(TAPSUM, `.sc-sp[data-scto="${p.to}"]`), col = MV.cols.find((x) => x.key === p.to);
          if (col) ok(c2.view === mainId && c2.key === p.to && c2.colOn && (c2.tokOn || c2.gh === String(col.node)), `${tag}: tap seat ${r.seat}'s spot ${col.label} in the summary -> column lit on the main chart, its place on the board`, { c2, want: p.to });
          else { const rg = await page.evaluate(() => !!document.querySelector("[data-sbcard] svg.px-mapsvg .bl-ring, [data-sbcard] svg.px-mapsvg [data-bl]")); ok(c2.key === p.to && c2.view === mainId && c2.tokOn && c2.tokShown, `${tag}: tap seat ${r.seat}'s spot (not on the chart) -> its place on the board`, { c2, rg }); } }
        if (SHOTS && q === 0 && shots < 4) {
          shots += 1; const base = path.join(SHOTS, `chart-${name.replace(/\W+/g, "-")}-${lang}-360x780`);
          await page.evaluate(() => { document.querySelector("[data-sc]").scrollIntoView({ block: "end" }); }); await sleep(300);
          await page.evaluate(async (k) => { const b = document.querySelector(`.sc-c[data-sbk="${k}"]`); b.click(); }, deep.key); await sleep(900);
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
