// w49 THE START TAB ON ONE FRAME (src/post-board.js emptyTop / codeOverlay / topChart / startBoard).
//   node tests/startframe-w49.js PORT        (server: node tests/serve.mjs ROOT PORT)     VERBOSE=1
// The opening race (every spot of the empty board played out, rv.open) is read from tests/fixtures/open-w49.json (made with the app's engine, direct, setupAll).
// Checks, fixtures r1 (the person picks first) and r2 (another seat first), EN and NL at 360x780:
//   1. the chart: 15 columns, codes A..O in order, win chance going down, each column's number its fact
//   2. the board: the same 15 codes as letters, each on the same spot (node) as its column
//   3. "Where everyone started": every draft pick once, in its seat's row; a pick in the top 15 shows its code and the column's number, any other "outside top 15"
//      (NL "buiten top 15"), and at least one such chip in r2
//   4. no two letters on the board overlap (their drawn discs), after the automatic push-apart
//   5. the pick rows say "on your turn" (NL "op jouw beurt"); a tap on a column lights its letter on the board; a tap on an "outside top 15" chip lights its spot
//   6. 44 px tap targets for chips and pick rows, no sideways scroll, no em-dash, no English left in NL
//   R3: every chip carries a %; under each pick its spot and the best free spot in both frames ("on the empty board", "on your turn"); a dashed mark on every house outside
//       the top 15; no letter on a harbour badge; the summary chips name their moment and the picks are in pp; seat names level with their first chip; the (i) 44 px
//   R4: ONE grey empty-board line per pick; no letter or 15+ badge within 2 px of a number token, a harbour badge or a road (360); chips "15+ · 26%" (the words in the
//       aria-label), each seat's chips on one line; an outside chip pulses its house's own badge (no grey ghost)
const path = require("path"), fs = require("fs");
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node22/lib/node_modules/playwright"); } })();
const port = +process.argv[2] || 8795, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0, checks = 0; const ok = (c, m, x = "") => { checks += 1; if (!c) fails += 1; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const OPEN = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/open-w49.json"), "utf8"));
const STATE = () => {
  const g = window.__colonistGame, X = window.__postFacts, card = document.querySelector("[data-sbcard]"), sc = card?.querySelector("[data-sc]"); if (!sc) return { none: true };
  const draft = []; (g._rv?.recs || []).forEach((r) => { if (r?.k === "setup" && r.a?.n != null) draft.push({ pid: r.pid, node: r.a.n }); });
  const cols = [...sc.querySelectorAll(".sc-c")].map((b) => { const v = b.querySelector(".sc-v"); return { code: b.dataset.sccode, lab: b.querySelector(".sc-l")?.textContent, node: +b.dataset.scnode, v: +b.dataset.scv, shown: v?.textContent, fact: v?.dataset.fact ? X.fact(v.dataset.fact)?.value : null, key: b.dataset.sbk }; });
  const toks = [...card.querySelectorAll("svg g.sbk.code")].map((t) => { const cs = t.querySelectorAll("circle"), r = cs[cs.length - 1].getBoundingClientRect(); return { code: t.dataset.code, text: t.querySelector("text")?.textContent, node: +t.dataset.node, key: t.dataset.sbk, r: { x: r.left + r.width / 2, y: r.top + r.height / 2, rad: r.width / 2 } }; });
  const rows = [...sc.querySelectorAll(".sc-sr")].map((r) => ({ chips: [...r.querySelectorAll(".sc-sp")].map((c) => ({ code: c.dataset.sccode || null, out: !!c.dataset.scout, node: c.dataset.scnode != null ? +c.dataset.scnode : null, text: c.textContent.replace(/\s+/g, " ").trim(), aria: c.getAttribute("aria-label") || "", h: c.getBoundingClientRect().height, top: c.getBoundingClientRect().top })) }));
  const seats = []; draft.forEach((d) => { if (!seats.includes(d.pid)) seats.push(d.pid); });
  const picks = [...card.querySelectorAll(".sb-pk .sb-r")].map((b) => ({ text: b.textContent.replace(/\s+/g, " ").trim(), h: b.getBoundingClientRect().height, coin: b.querySelector(".sc-cd")?.textContent ?? null, out: !!b.querySelector(".sc-cd.out"), node: +b.dataset.node }));
  const head = card.querySelector(".sb-th b")?.textContent || "";
  // w49 R3: both frames under each pick, the outside houses marked, letters clear of the harbour badges, the summary chips name their moment, seat rows top-aligned, (i) 44 px
  const ws = [...card.querySelectorAll(".sb-pk")].map((k) => ({ lines: [...k.querySelectorAll(".sb-eb")].map((e) => e.textContent.replace(/\s+/g, " ").trim()), best: !!k.querySelector(".sb-bst"), coin: k.querySelector(".sb-r .sc-cd")?.textContent || "", bcoin: k.querySelector(".sb-bst .sc-cd")?.textContent || "" }));
  // R4 the badges against the fixed marks, on screen: letters (their dark edge disc), "15+" badges (their box), number tokens, harbour badges, roads (not the badge's own house's)
  const geo = g.geometry, svg = card.querySelector("svg"), M = svg.getScreenCTM(), P = (x, y) => { const q = svg.createSVGPoint(); q.x = x; q.y = y; const r = q.matrixTransform(M); return [r.x, r.y]; };
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const dBox = (x, y, b) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
  const dSeg = (x, y, a, c) => { const vx = c[0] - a[0], vy = c[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t); };
  const badges = [...card.querySelectorAll("svg g.sbk.code")].map((t) => { const cs = t.querySelectorAll("circle"), r = cs[cs.length - 2].getBoundingClientRect(); return { id: t.dataset.code, node: +t.dataset.node, own: t.classList.contains("tk"), disc: [r.left + r.width / 2, r.top + r.height / 2, r.width / 2] }; })
    .concat([...card.querySelectorAll("svg g.sbo")].map((t) => { const r = t.querySelector("circle.out").getBoundingClientRect(); return { id: `15+@${t.dataset.sbout}`, node: +t.dataset.sbout, own: true, disc: [r.left + r.width / 2, r.top + r.height / 2, r.width / 2] }; }));
  const ntk = [...card.querySelectorAll("svg circle.px-nt")].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width / 2]; });
  const hbs = [...card.querySelectorAll("svg g.hb > rect")].map(box);
  const roads = [...card.querySelectorAll('svg [data-piece="road"]')].map((e) => { const ed = geo.edges[+e.dataset.edge], l = e.querySelector("line"); const a = P(+l.getAttribute("x1"), +l.getAttribute("y1")), c = P(+l.getAttribute("x2"), +l.getAttribute("y2")); return { a, c, w: (+l.getAttribute("stroke-width") || 8.4) * M.a / 2, ns: ed?.nodes || [] }; });
  const gap = (b) => { const pts = b.disc ? [[b.disc[0], b.disc[1], b.disc[2]]] : (() => { const [x0, y0, x1, y1] = b.box; const o = []; for (let i = 0; i <= 6; i++) for (let j = 0; j <= 2; j++) o.push([x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * j / 2, 0]); return o; })();
    const out = []; const mn = (f) => Math.min(...pts.map(([x, y, r]) => f(x, y) - r));
    ntk.forEach((t, i) => { const d = b.disc ? Math.hypot(t[0] - b.disc[0], t[1] - b.disc[1]) - t[2] - b.disc[2] : dBox(t[0], t[1], b.box) - t[2]; if (d < 1.5) out.push(`token${i} ${d.toFixed(1)}`); });
    hbs.forEach((h, i) => { const d = mn((x, y) => dBox(x, y, h)); if (d < 1.5) out.push(`harbour${i} ${d.toFixed(1)}`); });
    roads.forEach((r, i) => { if (b.own && r.ns.includes(b.node)) return; const d = mn((x, y) => dSeg(x, y, r.a, r.c)) - r.w; if (d < 1.5) out.push(`road${i} ${d.toFixed(1)}`); });
    return out.length ? `${b.id}: ${out.join(", ")}` : null; };
  const hits = badges.map(gap).filter(Boolean);
  const sbo = [...card.querySelectorAll("svg g.sbo")].map((e) => +e.dataset.sbout);
  const pills = [...card.querySelectorAll("svg g.hb > rect")].map((e) => e.getBoundingClientRect());
  const onPill = toks.filter((t) => pills.some((r) => t.r.x + t.r.rad > r.left + 1 && t.r.x - t.r.rad < r.right - 1 && t.r.y + t.r.rad > r.top + 1 && t.r.y - t.r.rad < r.bottom - 1)).map((t) => t.code);
  const svd = [...document.querySelectorAll("[data-svd] .svd-c")].map((c) => ({ k: c.dataset.svk, text: c.textContent.replace(/\s+/g, " ").trim() }));
  const align = [...sc.querySelectorAll(".sc-sr")].map((r) => { const rg = document.createRange(); rg.selectNodeContents(r.querySelector(".sc-sn")); const n = rg.getBoundingClientRect(), c = r.querySelector(".sc-sp")?.getBoundingClientRect(); return c ? Math.abs((n.top + n.height / 2) - (c.top + c.height / 2)) : 0; });
  const inf = [...card.querySelectorAll(".su-inf > summary"), ...document.querySelectorAll("[data-svd] .su-inf > summary")].map((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
  // R5: the chips add up, a verdict pill on every pick (the loss, never a "+"), the reason once, the legend on one line
  const num = (e) => { const t = (e?.querySelector(".px-n, [data-fact]")?.textContent || "").replace(/[−–]/g, "-").replace(/[^\d+-]/g, ""); return t === "" ? null : +t; };
  const chain = [...document.querySelectorAll("[data-svd] .svd-c")].map((c) => [c.dataset.svk, num(c)]);
  const vpl = [...card.querySelectorAll(".sb-pk")].map((k) => ({ vp: k.querySelector(".sb-vp")?.textContent.replace(/\s+/g, " ").trim() || null, best: k.querySelector(".sb-bst")?.textContent.replace(/\s+/g, " ").trim() || "" }));
  const reasons = card.querySelectorAll(".sb-ebr").length, legEl = sc.querySelector(".sc-leg"), legLines = legEl ? Math.round(legEl.getBoundingClientRect().height / parseFloat(getComputedStyle(legEl).lineHeight || "18")) : 0;
  // R6: the row numbers tagged with their moment, the pill on the pick line, why the best free spot was not A, the ledger
  const r6 = [...card.querySelectorAll(".sb-pk")].map((k) => { const h = k.querySelector(".sb-r"), b = k.querySelector(".sb-bst"), fr = k.querySelector(".sb-fr");
    return { tag: !!h?.querySelector(".sb-ot") && (!b || !!b.querySelector(".sb-ot")), pill: !!h?.querySelector(".sb-vp"), bcode: b?.querySelector(".sc-cd")?.textContent || null, free: fr ? fr.dataset.sbfree : null, frText: fr?.textContent.replace(/\s+/g, " ").trim() || "" }; });
  const led = [...document.querySelectorAll("[data-svd] .svd-c")].map((c) => Math.round(c.getBoundingClientRect().width));
  return { r6, led, chain, vpl, reasons, legLines, hits, ws, sbo, onPill, svd, align, inf, draft, seats, cols, toks, rows, picks, head, ranked: (sc.dataset.scall || "").split(";").filter(Boolean).map((t) => +t.split(":")[0]), text: card.innerText, sw: document.documentElement.scrollWidth, iw: innerWidth, title: sc.querySelector(".sc-ti")?.textContent };
};
(async () => {
  const b = await chromium.launch();
  for (const fx of ["r1", "r2"]) for (const lang of ["en", "nl"]) {
    const tag = `${fx} ${lang}`, j = JSON.parse(fs.readFileSync(path.join(__dirname, `fixtures/post199/${fx}.json`), "utf8")), { meta, format, v, calib, ...rec } = j;
    const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
    const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript((l) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); localStorage.setItem("colonist.intro", "done"); }, lang);
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 60000 });
    await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
    await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await page.waitForSelector(".rv .rv-tabs", { timeout: 90000 });
    for (let i = 0; i < 300; i++) { if (await page.evaluate(() => !!window.__colonistGame._ldReady?.())) break; await sleep(300); }
    const me = await page.evaluate((O) => { const g = window.__colonistGame, me = g.players.findIndex((p) => p.isHuman); g._rv.revs[me].open = O; g._sbSel = {}; g._rvOpenReview(me, { tab: "start" }); return me; }, OPEN[fx]); await sleep(600);
    await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "start"; g._rvDrawReview(); }); await sleep(1500);
    const S = await page.evaluate(STATE);
    if (S.none) { ok(false, `${tag}: the chart is there`); await ctx.close(); continue; }
    // 1
    ok(S.cols.length === 15, `${tag}: 15 columns`, S.cols.length);
    ok(S.cols.map((c) => c.code).join("") === "ABCDEFGHIJKLMNO" && S.cols.every((c) => c.lab === c.code), `${tag}: codes A..O in order, under each column`, S.cols.map((c) => c.lab).join(""));
    ok(S.cols.every((c, i) => !i || c.v <= S.cols[i - 1].v), `${tag}: win chance goes down`);
    ok(S.cols.every((c) => c.fact != null && Math.round(c.fact) === +c.shown), `${tag}: each column's number is its fact`);
    const opTop = [...OPEN[fx].spots].sort((a, b2) => b2[1] - a[1] || a[0] - b2[0]).slice(0, 15).map(([n]) => n);
    ok(fx === "r2" ? S.cols.every((c, i) => c.node === opTop[i]) : S.cols.filter((c) => opTop.includes(c.node)).length >= 13, `${tag}: the columns are the opening race's top 15`, { cols: S.cols.map((c) => c.node), opTop });
    // 2
    const tk = new Map(S.toks.map((t) => [t.code, t]));
    ok(S.toks.length === 15 && S.cols.every((c) => tk.get(c.code)?.node === c.node && tk.get(c.code)?.text === c.code && tk.get(c.code)?.key === c.key), `${tag}: the board has the same 15 letters on the same spots`, S.toks.map((t) => `${t.code}${t.node}`).join(" "));
    // 3
    const byNode = new Map(S.cols.map((c) => [c.node, c])), chips = S.rows.flatMap((r, i) => r.chips.map((c) => ({ ...c, seat: S.seats[i] })));
    ok(chips.length === S.draft.length && S.draft.every((d) => S.rows[S.seats.indexOf(d.pid)].chips.length === S.draft.filter((x) => x.pid === d.pid).length), `${tag}: every draft pick once, in its seat's row`, { chips: chips.length, draft: S.draft.length });
    const outWord = lang === "nl" ? "buiten top 15" : "outside top 15";
    const chipOk = S.draft.every((d) => { const row = S.rows[S.seats.indexOf(d.pid)].chips, c = byNode.get(d.node); return c ? row.some((x) => x.code === c.code && x.text.startsWith(c.code) && x.text.endsWith(`${c.shown}%`)) : row.some((x) => x.out && x.node === d.node && (S.ranked.includes(d.node) ? x.text.startsWith("15+") && /\d+%$/.test(x.text) && x.aria.startsWith(outWord) : false)); }); // (w49 R3 every spot of the empty board has a number: the race's quick read for a spot it dropped)
    ok(chipOk, `${tag}: a pick in the top 15 shows its code and number, any other "${outWord}" with its number (every chip a %)`, chips.map((c) => c.text));
    if (fx === "r2") ok(chips.some((c) => c.out), `${tag}: at least one "${outWord}" chip`);
    // 4
    let over = []; for (let i = 0; i < S.toks.length; i++) for (let k = i + 1; k < S.toks.length; k++) { const a = S.toks[i].r, c = S.toks[k].r; if (Math.hypot(a.x - c.x, a.y - c.y) < a.rad + c.rad - 0.5) over.push(`${S.toks[i].code}/${S.toks[k].code}`); }
    ok(!over.length, `${tag}: no two board letters overlap`, over);
    // 5
    const turn = lang === "nl" ? "op jouw beurt" : "on your turn";
    ok(S.picks.length === 2 && S.head.includes(turn), `${tag}: the pick rows sit under "${turn}"`, S.head);
    ok(S.picks.every((p) => { const c = byNode.get(p.node); return c ? p.coin === c.code : p.out; }), `${tag}: w49 R2 each pick row carries its letter coin (a dashed coin outside the top 15)`, S.picks);
    const lit = await page.evaluate(() => { const c = document.querySelectorAll("[data-sc] .sc-c")[2]; c.click(); const k = c.dataset.sbk; return { col: c.classList.contains("on"), tok: !!document.querySelector(`svg g.sbk.code.on[data-sbk="${k}"]`), ghost: document.querySelector(".bl-g.on")?.getAttribute("data-blid"), node: c.dataset.scnode }; });
    ok(lit.col && lit.tok && lit.ghost === lit.node, `${tag}: a tap on a column lights its letter and its spot on the board`, lit);
    if (chips.some((c) => c.out)) { const o = await page.evaluate((R) => { const c = [...document.querySelectorAll("[data-sc] [data-scout]")].find((x) => R.includes(+x.dataset.scnode)) || document.querySelector("[data-sc] [data-scout]"); c.click(); const p = document.querySelector(".bl-g.on"), h = document.querySelector("svg g.sbo.on"); return { on: c.classList.contains("on"), id: h?.dataset.sbout ?? p?.getAttribute("data-blid"), ghost: !!p, node: c.dataset.scnode, label: p?.querySelector(".bl-t")?.textContent, cap: document.querySelector("[data-sbcap]")?.textContent || "" }; }, S.ranked);
      ok(o.on && o.id === o.node && !o.ghost && o.cap.includes(outWord) && /\d+%$/.test(o.cap), `${tag}: an "${outWord}" chip lights its house's own 15+ badge (no grey ghost), its words under the board`, o); }
    // w49 R3
    const eb = lang === "nl" ? "op het lege bord" : "on the empty board";
    const ebw = lang === "nl" ? "Leeg bord:" : "Empty board:";
    ok(S.ws.length === 2 && S.ws.every((w) => w.lines.length === 1 && w.lines[0].startsWith(`${ebw} ${w.coin}`) && (!w.best || w.lines[0].includes(`, ${w.bcoin} `)) && /\d+%/.test(w.lines[0])), `${tag}: R4 under each pick ONE grey line with the empty-board numbers ("${ebw} O 33%, G 37%. ...")`, S.ws);
    ok(!S.hits.length, `${tag}: R4 no letter or 15+ badge within 2 px of a number token, a harbour badge or a road`, S.hits);
    ok(S.rows.every((r) => r.chips.every((c) => Math.abs(c.top - r.chips[0].top) < 2)), `${tag}: R4 each seat's chips on one line`, S.rows.map((r) => r.chips.map((c) => c.text)));
    const outD = S.draft.filter((d) => !byNode.get(d.node)).map((d) => d.node).sort((a, c) => a - c);
    ok(JSON.stringify([...S.sbo].sort((a, c) => a - c)) === JSON.stringify(outD), `${tag}: R3 every house outside the top 15 has its dashed mark on the board`, { sbo: S.sbo, outD });
    ok(!S.onPill.length, `${tag}: R3 no letter on a harbour badge`, S.onPill);
    const fr = lang === "nl" ? "op jouw beurt" : "on your turn";
    ok(S.svd.find((c) => c.k === "seat")?.text.includes(fr) && S.svd.filter((c) => /^pick/.test(c.k)).every((c) => /pp$/.test(c.text)), `${tag}: R3 the summary chips name their moment ("${fr}") and the picks are in pp`, S.svd);
    ok(S.align.every((d) => d <= 4), `${tag}: R3 a seat's name sits level with its first chip`, S.align);
    ok(S.inf.length >= 3 && S.inf.every(([w, h]) => w >= 43.5 && h >= 43.5), `${tag}: R3 the (i) buttons are 44 px`, S.inf);
    // R5
    const cv = Object.fromEntries(S.chain), parts = S.chain.filter(([k]) => k !== "after").map(([, v]) => v);
    ok(cv.after != null && cv.rest != null && parts.reduce((a, b) => a + b, 0) === cv.after, `${tag}: R5 the chips add up (start + picks + rest of set-up = after set-up)`, S.chain);
    ok(S.vpl.every((p) => p.vp && !/\+/.test(p.vp) && !/pp/.test(p.best)), `${tag}: R5 every pick has a verdict pill with its loss (no "+"), the best free spot shows its win chance only`, S.vpl);
    ok(S.reasons === 1, `${tag}: R5 the reason line once`, S.reasons);
    ok(S.legLines === 1, `${tag}: R5 the chart legend on one line`, S.legLines);
    // R6
    ok(S.r6.every((r) => r.tag && r.pill), `${tag}: R6 every pick line: its numbers tagged "${turn}", its verdict pill on the line`, S.r6);
    ok(S.r6.every((r) => !r.bcode || r.bcode === "A" || (r.frText && [...(r.free || "")].every((c) => c < r.bcode))), `${tag}: R6 a best free spot that is not A says which better letters were taken (or still free but worth less)`, S.r6);
    ok(S.led.length >= 4 && S.led.every((w) => Math.abs(w - S.led[0]) < 2), `${tag}: R6 the chips are a ledger (one full-width line each)`, S.led);
    // 6
    ok(chips.every((c) => c.h >= 43.5) && S.picks.every((p) => p.h >= 43.5), `${tag}: chips and pick rows are 44 px taps`, { chips: chips.map((c) => c.h), picks: S.picks.map((p) => p.h) });
    ok(S.sw <= S.iw, `${tag}: no sideways scroll`, { sw: S.sw, iw: S.iw });
    ok(!/—/.test(S.text), `${tag}: no em-dash`);
    if (lang === "nl") ok(!/outside top|on your turn|Where everyone|empty board|Letters A to O|best free spot|nobody took|points of win|Others had|Start position|Empty board|Higher on|settlements changed|Rest of set-up|Close to best|Best 5 spots|Already taken|Still free/i.test(S.text + S.svd.map((c) => c.text).join(" ")), `${tag}: no English left`, S.text.match(/outside top|on your turn|Where everyone|empty board|Letters A to O|best free spot|nobody took/gi));
    ok(!errs.length, `${tag}: no page errors`, errs);
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `FAIL ${fails} of ${checks}` : `startframe-w49: ${checks}/${checks} OK`); process.exit(fails ? 1 : 0);
})();
