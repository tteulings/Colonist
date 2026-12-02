// v2.0.24 "Why is the win chance so dippy?"  node tests/wcsmooth2025.js PORT   (server: node tests/serve.mjs ROOT PORT)   env SHOTS=dir: the Overview chart (412x923 EN night, dsf 2)
// The look (the ledger's values: before each roll, right after it, at the end of each player-turn) has 4-6 values per TURN (a turn is a round: every player rolls once).
// The Overview's "Your win chance" drew every player-turn value at the turn's x, so each round was a vertical tick, and the end screen's "Win chance through the game"
// drew before / after the roll / end of every player-turn in 304 px. Both now draw ONE value per turn: the end of the round.
// SPIKE (the measure): three consecutive drawn vertices a, b, c of one player's line with |b - a| > 10 points, c back at least half way (|c - a| < |b - a| / 2), and a and c
// inside ONE turn (the up-and-down never lasted a whole turn on the chart). After the fix there are none: consecutive vertices are a whole turn apart, so whatever goes up and
// comes back is drawn over two turns, which is a real change that lasted a turn (a 7, a steal, a build answered by the next roll) and is reported, not failed.
// Also checked: every pin under the chart is the drawn line's change over that turn (its number = line(T) - line(T - 1), whole percent), and the pin sits on the line.
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const port = +process.argv[2] || 8971, FX = path.join(__dirname, "fixtures"), SHOTS = process.env.SHOTS, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + JSON.stringify(x) : ""}`); if (!c) fails += 1; };
const files = ["post199/r1.json", "post199/r2.json", ...fs.readdirSync(path.join(FX, "board2010")).filter((f) => f.endsWith(".json")).sort().map((f) => `board2010/${f}`)];

// in the page: spikes of a list of [turn (fractional ok), value] vertices
const SPIKES = (pts) => { const out = []; for (let i = 1; i < pts.length - 1; i++) { const [ta, a] = pts[i - 1], [, b] = pts[i], [tc, c] = pts[i + 1], u = b - a; if (Math.abs(u) > 0.1 && Math.sign(u) !== Math.sign(c - b) && Math.abs(c - a) < Math.abs(u) / 2) out.push({ i, a: Math.round(a * 100), b: Math.round(b * 100), c: Math.round(c * 100), t: [ta, tc], same: Math.round(ta) === Math.round(tc) }); } return out; };

(async () => {
  const b = await chromium.launch(), tot = { before: 0, beforeEnd: 0, after: 0, afterEnd: 0, cross: 0 };
  for (const f of files) {
    const ctx = await b.newContext({ viewport: { width: 412, height: 923 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "en-US" });
    const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
    await page.addInitScript(() => { try { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", "en"); localStorage.setItem("colonist.palette", "night"); localStorage.setItem("colonist.intro", "done"); } catch (_) {} });
    await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    const { meta, format, v, calib, ...rec } = JSON.parse(fs.readFileSync(path.join(FX, f), "utf8")), tag = f.replace(".json", "");
    await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
    await page.evaluate(() => window.__colonistGame.histOpen()); await sleep(500); await page.evaluate((id) => window.__colonistGame._histSheet(id), meta.id); await sleep(400);
    await page.evaluate(() => document.querySelector("[data-sact=review]").click()); await page.waitForSelector(".rv .rv-tabs", { timeout: 45000 });
    let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await page.evaluate(() => !!window.__colonistGame._ldReady?.()); if (!ready) await sleep(300); }
    await page.evaluate(() => { const g = window.__colonistGame; g._rvTab = "overview"; g._rvDrawReview(); }); await page.waitForSelector(".rv .px-time svg", { timeout: 30000 }); await sleep(600);
    const r = await page.evaluate((src) => {
      const SP = new Function(`return (${src})`)(), g = window.__colonistGame, st = g._st, L = g._rvLook(), me = g._rvPid, PF = window.__postFacts, out = { me, n: g.players.length, turns: st.turnOf[st.N] };
      // BEFORE (the old drawing, rebuilt from the same look): Overview = every player-turn's end at x = its turn; end screen = before / after the roll / end of every player-turn at x = step
      out.before = []; out.beforeEnd = []; out.ticks = 0; out.tvB = 0; out.tvA = 0;
      g.players.forEach((p) => {
        // vertical ticks of the old Overview: a player's values inside one turn spanning more than 10 points; and the line's total up-and-down (points), old and new
        const byT = new Map(); L.steps.forEach((x) => { const t = st.turnOf[x.S]; (byT.get(t) || byT.set(t, []).get(t)).push(x.e[p.id]); }); byT.forEach((l) => { if (Math.max(...l) - Math.min(...l) > 0.1) out.ticks += 1; });
        L.steps.forEach((x, k) => { out.tvB += Math.abs(x.e[p.id] - (k ? L.steps[k - 1].e[p.id] : L.steps[0].b[p.id])) * 100; });
        out.before.push(...SP([[0, L.steps[0].b[p.id]], ...L.steps.map((x) => [st.turnOf[x.S], x.e[p.id]])]).filter((s) => s.same).map((s) => ({ p: p.id, ...s })));
        const fine = [[0, L.steps[0].b[p.id], 0]]; L.steps.forEach((x) => { fine.push([x.S - 0.45, x.a[p.id], st.turnOf[x.S]]); fine.push([x.S, x.e[p.id], st.turnOf[x.S]]); });
        out.beforeEnd.push(...SP(fine.map(([, v2, t]) => [t, v2])).filter((s) => s.same).map((s) => ({ p: p.id, ...s })));
      });
      // AFTER: the drawn Overview chart (viewBox 336x150, x0 40, x1 324, top 10, bot 142; x = turn / T)
      const sv = document.querySelector(".rv .px-time svg");
      const path = (q) => [...(sv.querySelector(`path.pc-${q}.ln`)?.getAttribute("d") || "").matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
      const mine = path(me), x0 = 40, x1 = 324, top = 10, bot = 142;
      const Tmax = (() => { const caps = [...document.querySelectorAll(".rv .px-time .px-bcap small")].map((e) => +((e.textContent.match(/(\d+)\D*$/) || [])[1] || 0)); return Math.max(2, ...caps); })();
      const tOf = (x) => ((x - x0) / (x1 - x0)) * Tmax, vOf = (y) => 1 - (y - top) / (bot - top);
      out.after = []; out.cross = []; out.vtx = 0; out.vert = 0;
      g.players.forEach((p) => { const pts = path(p.id).map(([x, y]) => [tOf(x), vOf(y)]); out.vtx += pts.length; for (let i = 1; i < pts.length; i++) out.tvA += Math.abs(pts[i][1] - pts[i - 1][1]) * 100; for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i][0] - pts[i - 1][0]) < 1e-6) out.vert += 1; SP(pts).forEach((s) => (s.same ? out.after : out.cross).push({ p: p.id, ...s })); });
      // the pins: number = the line's change over that turn; the pin sits on the line
      out.pins = [...sv.querySelectorAll("g.pin[data-pxstop]")].filter((e) => !e.classList.contains("s")).map((e) => +e.dataset.pxstop);
      out.pinBad = []; const rows = [...document.querySelectorAll(".rv .px-time .px-km[data-pxstop]")];
      rows.forEach((row) => { const Tp = +row.dataset.pxstop, fid = row.querySelector(":scope > [data-fact]")?.dataset.fact || [...row.querySelectorAll("[data-fact]")].pop()?.dataset.fact, fv = fid ? PF.fact(fid.split(/\s+/)[0])?.value : null;
        const vAt = (t) => { let v2 = null; mine.forEach(([x, y]) => { if (Math.round(tOf(x)) <= t) v2 = vOf(y); }); return v2; }, want = Math.round(vAt(Tp) * 100) - Math.round(vAt(Tp - 1) * 100);
        if (fv == null || Math.abs(fv - want) > 1) out.pinBad.push({ T: Tp, fid, fv, want }); });
      out.rows = rows.length;
      return out;
    }, SPIKES.toString());
    // the end screen ("Win chance through the game"): the stats sheet of the same game
    await page.evaluate(() => { const g = window.__colonistGame; g._rvClose?.(); });
    await page.evaluate((id) => window.__colonistGame._histSheet(id), meta.id); await sleep(400);
    await page.locator("[data-sact=stats]").tap().catch(() => {}); await page.waitForSelector("[data-rvwin] svg path", { timeout: 30000 }).catch(() => {}); await sleep(800);
    const e2 = await page.evaluate((src) => {
      const SP = new Function(`return (${src})`)(), g = window.__colonistGame, st = g._st, card = document.querySelector("[data-rvwin]"); if (!card) return null;
      const O = g._rvOdds(), su = O.setup(), M = su.length - 1, W = 304, x0 = 30, x1 = W - 12, top = 6, bot = 98, N = Math.max(1, st.N), f = M >= 1 ? 0.14 : 0, gap = M >= 1 ? 6 : 0, w = x1 - x0 - gap, xs0 = x0 + f * w + gap;
      const sOf = (x) => ((x - xs0) / ((1 - f) * w)) * N, tOf = (x) => { const s = sOf(x); const k = Math.min(st.N, Math.max(0, Math.round(s))); return st.turnOf[k] ?? 0; };
      const out = { after: [], cross: [], vtx: 0 };
      g.players.forEach((p) => { const d = card.querySelector(`path.pc-${p.id}`)?.getAttribute("d") || ""; const pts = [...d.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => [+m[1], +m[2]]).filter(([x]) => x >= xs0 - 0.2).map(([x, y]) => [tOf(x), 1 - (y - top) / (bot - top)]); out.vtx += pts.length; SP(pts).forEach((s) => (s.same ? out.after : out.cross).push({ p: p.id, ...s })); });
      return out;
    }, SPIKES.toString());
    console.log(`\n${tag}: ${r.n} players, ${r.turns} turns`);
    console.log(`  BEFORE  Overview: ${r.before.length} spikes inside one turn · end screen: ${r.beforeEnd.length}`, r.before.slice(0, 4).map((s) => `p${s.p} T${s.t[0]} ${s.a}→${s.b}→${s.c}`).join(", "));
    console.log(`  Overview: player-turns drawn as a vertical tick of more than 10 points: ${r.ticks} -> 0 · total up-and-down of the lines: ${Math.round(r.tvB)} -> ${Math.round(r.tvA)} points`);
    tot.ticks = (tot.ticks || 0) + r.ticks; tot.tvB = (tot.tvB || 0) + r.tvB; tot.tvA = (tot.tvA || 0) + r.tvA;
    ok(r.vert === 0, `${tag}: the Overview chart has no vertical segment (one value per turn)`, r.vert);
    ok(r.after.length === 0, `${tag}: Overview: no excursion > 10 points that returns within one turn (was ${r.before.length})`, r.after.slice(0, 3));
    ok(e2 && e2.vtx > 10 && e2.after.length === 0, `${tag}: end screen chart: no excursion > 10 points that returns within one turn (was ${r.beforeEnd.length})`, e2 ? e2.after.slice(0, 3) : "no card");
    console.log(`  AFTER   up-and-down over two turns (kept: real changes that lasted a turn): Overview ${r.cross.length}, end screen ${e2 ? e2.cross.length : "-"}`, r.cross.slice(0, 4).map((s) => `p${s.p} T${Math.round(s.t[0])}-${Math.round(s.t[1])} ${s.a}→${s.b}→${s.c}`).join(", "));
    ok(r.rows >= 1 && r.pinBad.length === 0, `${tag}: every key-moment row's number is the drawn line's change over that turn (${r.rows} rows)`, r.pinBad.slice(0, 3));
    ok(!errs.length, `${tag}: no page errors`, errs.slice(0, 2));
    tot.before += r.before.length; tot.beforeEnd += r.beforeEnd.length; tot.after += r.after.length; tot.afterEnd += e2 ? e2.after.length : 0; tot.cross += r.cross.length;
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.evaluate((id) => { const g = window.__colonistGame; g._histSheet(id); }, meta.id).catch(() => {}); }
    if (SHOTS) {
      await page.evaluate(() => document.querySelector("[data-sact=review]")?.click()); await page.waitForSelector(".rv .px-time svg", { timeout: 30000 }).catch(() => {}); await sleep(800);
      const el = page.locator(".rv .px-time").first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await sleep(300); await el.screenshot({ path: path.join(SHOTS, `${tag.replace("/", "-")}-overview.png`) }).catch((e) => console.log("shot", e.message));
    }
    await ctx.close();
  }
  console.log(`\nTOTAL spikes inside one turn: Overview ${tot.before} -> ${tot.after}, end screen ${tot.beforeEnd} -> ${tot.afterEnd}; up-and-down over two turns kept: ${tot.cross}; vertical ticks > 10 points ${tot.ticks} -> 0; total up-and-down ${Math.round(tot.tvB)} -> ${Math.round(tot.tvA)} points`);
  await b.close(); console.log(fails ? `${fails} FAILED` : "ALL OK"); process.exit(fails ? 1 : 0);
})();
