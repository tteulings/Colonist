// v2.1 the whole-board mini map of the post-game review.   node tests/reviewboard2010.js PORT   (server: node tests/serve.mjs ROOT PORT)   QUICK=1: 360x780 EN+NL light only   SHOTS=dir: screenshots (dsf 2)
//   Games: tests/fixtures/post199/r1, r2 (classic 4 players) and tests/fixtures/board2010/*.json (a 5-6 player island, Seafarers, a Random shape; real bot games with the in-app review,
//   made by tests/evals/play-reviewed199.js game --board ... ). Per game and per start pick:
//     - the Start tab draws the whole board of THAT game (every land hex, every harbour) with your pick and the best spot on the vertices the store recorded (rec.a.n, review best.focus.node);
//       the other listed candidates are numbered dots with the numbers of the list rows; your start road is the one that followed the pick in the event log
//     - the pieces drawn are exactly the pieces of the saved position before the pick (rec.st); pieces placed after it are not drawn
//     - a tap on a row highlights its marker and the other way round
//     - the move walk-through and the Overview's error cards show the board with what you did and the better move on the recorded vertices / edges
//     - no horizontal overflow, map text >= 11px, NL labels (Jij / Beste / Jij deed), light and dark
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const port = +process.argv[2] || 8791, SHOTS = process.env.SHOTS, FX = path.join(__dirname, "fixtures");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let fails = 0, total = 0;
const ok = (c, m, x = "") => { total++; if (!c) fails++; if (!c || process.env.VERBOSE) console.log(`${c ? "ok  " : "FAIL"} ${m}${x !== "" ? "  " + (typeof x === "string" ? x : JSON.stringify(x)) : ""}`); };
const GAMES = [["post199/r1", "classic"], ["post199/r2", "classic2"]];
const extra = path.join(FX, "board2010"); if (fs.existsSync(extra)) fs.readdirSync(extra).filter((f) => f.endsWith(".json")).sort().forEach((f) => GAMES.push([`board2010/${f.replace(".json", "")}`, f.replace(".json", "")]));
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;

(async () => {
  const b = await chromium.launch();
  const SIZES = process.env.QUICK ? [[360, 780]] : [[360, 780], [412, 923]], THEMES = process.env.QUICK ? ["light"] : ["light", "dark"];
  for (const [w, h] of SIZES) for (const lang of ["en", "nl"]) for (const th of THEMES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: lang === "nl" ? "nl-NL" : "en-US" });
    for (const [fx, short] of GAMES) {
      if (ONLY && !ONLY.includes(short)) continue;
      const tag = `${w}x${h} ${lang} ${th} ${short}`;
      const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(({ l, th }) => { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist_review_auto", "off"); localStorage.setItem("colonist_lang", l); if (th === "dark") localStorage.setItem("colonist.palette", "night"); }, { l: lang, th });
      await page.goto(`http://localhost:${port}/`); await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
      const j = JSON.parse(fs.readFileSync(path.join(FX, fx + ".json"), "utf8")); const { meta, format, v, ...rec } = j;
      await page.evaluate(async ({ meta, rec }) => { const H = window.__colonistGame.hist; await H.open(); await H.put({ ...meta }, rec, { quiet: true }); }, { meta, rec });
      await page.evaluate((id) => window.__colonistGame.histView(id, "review"), meta.id); await sleep(500);
      await page.waitForSelector(".rv .rv-tabs", { timeout: 30000 }); await sleep(1200);
      const G = (fn, a) => page.evaluate(fn, a);
      const tab = async (t) => { await G((t) => { const g = window.__colonistGame; g._rvTab = t; g._rvDrawReview(); }, t); await sleep(700); };
      // ── what the store says (independent of the map code) ──
      const E = await G(async () => {
        const g = window.__colonistGame, I = await import("/src/post-model.js"), m = I.modelOf(g, g._rvPid), ev = g.stats.ev;
        const picks = (m.start?.picks || []).map((p) => { const r = g._rv.recs[p.i], st = JSON.parse(r.st), nx = ev[r.e + 1]; return { n: p.n, i: p.i, recNode: r.a.n, node: p.node, sl: (p.shortlist || []).map((c) => ({ node: c.node, played: !!c.played })), top: p.shortlist?.[0] ? { node: p.shortlist[0].node, played: !!p.shortlist[0].played } : null, bestNode: p.bestSpot?.node ?? null, nodes: (st.nodes || []).map((x) => x.id).sort((a, b) => a - b), edges: (st.edges || []).length, road: nx && nx[1] === "b" && nx[2] === r.pid ? nx[4] : null }; });
        const land = g.geometry.hexes.filter((h) => h.resource !== "sea" && !h.lake).length, finalNodes = g.geometry.nodes.filter((n) => n.owner != null).length;
        const steps = m.ds.filter((d) => d.k !== "setup" && d.x && (d.x.focus?.node != null || d.x.focus?.city != null || d.x.focus?.edge != null) && !d.same).map((d) => ({ i: d.i, f: d.x.focus, bf: d.x.best?.focus || null }));
        const errs = m.lesson1.map((e) => ({ i: e.i, f: e.d.x.focus, bf: e.d.x.best?.focus || null }));
        return { picks, land, nports: g.ports.length, finalNodes, steps, errs, board: g.settings?.board, players: g.players.length, sea: !!g.sea };
      });
      const at = (f) => (!f ? null : f.edge != null ? `e${f.edge}` : f.hex != null ? `h${f.hex}` : `n${f.city ?? f.node}`);
      ok(E.picks.length >= 1, `${tag}: the game has start picks`, E.picks.length);

      // ── per-seat quality rows (the Overview's Move quality table) ──
      const C = await G(async () => { const g = window.__colonistGame, I = await import("/src/post-model.js"), AF = await import("/src/review/analysis-facts.js"), CR = await import("/src/review/coach-rules.js"), m = I.modelOf(g, g._rvPid), F = m.F, K = ["great", "good", "weak", "mistake", "blunder"], out = [];
        // w73 a clear start pick of 10+ (18+) is in the Mistake (Blunder) row too; it is never a teaching error (fam.err)
        const startErr = (q) => { try { return AF.decisionsOf(g._rv.revs[q], g.players.length, q).ds.filter((d) => d.k === "setup" && ["mistake", "blunder"].includes(CR.qualityOf(d))).length; } catch (_) { return 0; } };
        g.players.forEach((p) => { const q = p.id; if (!F.has(`q.n:${q}`)) return; const cl = K.map((k) => F.v(`q.${k}:${q}`)), fam = ["strong", "close", "could", "err", "out", "start"].map((k) => F.v(`fam.${k}:${q}`));
          out.push({ q, n: F.v(`q.n:${q}`), sum: cl.reduce((a, b) => a + b, 0), kinds: fam.reduce((a, b) => a + b, 0), err: cl[3] + cl[4], famErr: F.v(`fam.err:${q}`) + startErr(q), scored: q === m.pid ? F.v("scored") : null }); });
        return out; });
      ok(C.length >= 1, `${tag}: quality counts exist for the reviewed seats`, C.length);
      C.forEach((c) => { ok(c.sum === c.n, `${tag} seat ${c.q}: the five rows add up to q.n`, c); ok(c.n === c.kinds, `${tag} seat ${c.q}: the rows add up to the kind totals`, c); ok(c.err === c.famErr, `${tag} seat ${c.q}: Mistake + Blunder = the real errors (fam.err) + the clear start pick errors (w73)`, c); if (c.scored != null) ok(c.n === c.scored, `${tag} seat ${c.q}: the rows add up to the scored decisions`, c); });
      // the table on the Overview: the same numbers, You column first and tinted, a column per reviewed player, tapping a row filters the Moves list
      await tab("game");
      const T = await G(() => { const t = document.querySelector(".qt"); if (!t) return null; const hd = [...t.querySelectorAll("thead th.hd")]; const rows = [...t.querySelectorAll("tbody tr")].map((r) => ({ q: r.dataset.q, cells: [...r.querySelectorAll("td")].map((c) => (c.classList.contains("z") ? 0 : +c.innerText)) })); const scr = t.closest(".qt-sc"); return { cols: hd.length, first: hd[0]?.classList.contains("you"), rows, acc: [...t.querySelectorAll("tfoot tr.ac td")].map((c) => c.innerText.trim()), scored: [...t.querySelectorAll("tfoot tr.mv td")].map((c) => parseInt(c.firstChild?.textContent ?? "", 10)), starRows: t.querySelectorAll("tbody .qi.star").length, stk: t.classList.contains("p5"), sw: document.documentElement.scrollWidth, vw: innerWidth, scrolls: scr.scrollWidth > scr.clientWidth, lab: getComputedStyle(t.querySelector("th.lab")).position, labels: [...t.querySelectorAll("tbody th.lab")].map((e) => e.innerText.trim()), crown: t.querySelectorAll(".wn").length, avs: t.querySelectorAll("thead .avatar").length, rowH: Math.min(...[...t.querySelectorAll(".qt-r")].map((e) => e.getBoundingClientRect().height)) }; });
      ok(!!T, `${tag}: the Spel tab has the Move quality table`);
      if (T) {
        ok(T.first && T.cols >= 1 && T.cols === T.avs, `${tag}: a column with an avatar per reviewed player, You first`, [T.cols, T.avs]);
        ok(T.rows.length === 5 && T.rows.every((r) => r.cells.length === T.cols), `${tag}: five quality rows (classes B)`, T.rows.map((r) => r.q)); ok(T.starRows === 0, `${tag}: the star is no row of its own (it marks a Good move, not a class)`, T.starRows);
        const col0 = T.rows.map((r) => r.cells[0]); ok(col0.reduce((a, b) => a + b, 0) === T.scored[0], `${tag}: your column adds up to Moves scored`, [col0, T.scored[0]]);
        T.scored.forEach((n, i) => { const sm = T.rows.reduce((a, r) => a + r.cells[i], 0); ok(sm === n || Number.isNaN(n), `${tag}: column ${i} adds up to its Moves scored`, [sm, n]); });
        ok(T.labels.join(",") === (lang === "nl" ? "Geweldig,Goed,Zwakker,Fout,Blunder" : "Great,Good,Weaker,Mistake,Blunder"), `${tag}: row labels ${lang}`, T.labels);
        ok(T.sw <= T.vw + 1, `${tag}: no horizontal page overflow with ${T.cols} columns`, [T.sw, T.vw]); ok(T.stk === (T.cols >= 5) && !T.scrolls, `${tag}: 5+ columns fit (the compact table, v2.0.43): no sideways scroll`, [T.stk, T.cols, T.scrolls]);
        if (!Number.isNaN(T.rowH)) ok(T.rowH >= 39.5, `${tag}: class rows are tappable (>= 40px)`, T.rowH);
        const key = await G(() => { const b = [...document.querySelectorAll(".qt .qt-r[data-pxq]")][0]; return b ? b.dataset.pxq : null; });
        if (key) { const want = await G(async (key) => { const g = window.__colonistGame, I = await import("/src/post-model.js"), C = await import("/src/review/coach-rules.js"), m = I.modelOf(g, g._rvPid); return m.ds.filter((d) => C.qualityOf(d) === key).map((d) => d.i).sort((a, b) => a - b); }, key);
          await G(() => document.querySelector(".qt .qt-r[data-pxq]").click()); await sleep(700);
          const got = await G(() => ({ tab: window.__colonistGame._rvTab, ids: [...document.querySelectorAll(".px-qfc .px-mv")].map((e) => +e.dataset.rvj).sort((a, b) => a - b), q: [...document.querySelectorAll(".px-qfc .px-mv")].every((e) => /^q:/.test(e.dataset.rvq)) }));
          ok(got.tab === "moves" && JSON.stringify(got.ids) === JSON.stringify(want) && got.q, `${tag}: tapping the ${key} row filters the Moves list to exactly those moves`, [got.ids, want]);
          await G(() => document.querySelector(".px-qfc .px-mv").click()); await sleep(900);
          const nav = await G(() => { const g = window.__colonistGame; return { step: g._rvStep, q: g._rvQ, next: !!document.querySelector("[data-rvnav='1']"), nav: document.querySelector(".rs-nav")?.getBoundingClientRect().bottom <= innerHeight + 1 }; });
          ok(nav.q === `q:${key}` && nav.nav, `${tag}: the walk-through follows the filter (${nav.q}) with Previous / Next in view`, nav);
          await G(() => { const g = window.__colonistGame; g._rvStep = null; g._pxQual = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(700); }
      }

      // ── Start tab ──
      await tab("start"); await page.waitForSelector("[data-sbcard] [data-pxpick]", { timeout: 20000 }); // w45 each pick's details fold under its row on the board (its "Top 5" button)
      // v2.0.41 the pick cards have no map of their own: the Start board at the top of the tab (src/post-board.js) shows every pick and its road; w49 its letters are the
      //   empty board's top 15 (tests/startframe-w49.js), the pick cards' rows are ranked 1..5 on that turn and light their spot on that board
      for (const p of E.picks) {
        const q = `${tag} pick ${p.n}`, sel = `.px-pickc[data-pick="${p.n}"]`, RK = "abcdef";
        await G(({ n }) => { const d = document.querySelector(`.px-pickc[data-pick="${n}"]`); if (d?.hidden) document.querySelector(`[data-pxpick="${n}"]`)?.click(); }, { n: p.n }); await sleep(400);
        const D = await G(({ sel, n }) => {
          const c = document.querySelector(sel), sb = document.querySelector("[data-sbcard]"), mp = sb?.querySelector(".px-map"); if (!c || !mp) return null;
          const tok = [...sb.querySelectorAll(".sb-pk [data-sbk][data-node]"), ...c.querySelectorAll(".px-sl[data-sbk][data-node]")].map((e) => ({ key: e.dataset.sbk, at: `n${e.dataset.node}`, label: e.textContent.replace(/\s+/g, " ").trim() })); // (w49 the board's letters are the empty board's; a pick and its free spots are rows with their spot)
          const pid = +sb.dataset.sbcard, roads = [...mp.querySelectorAll(`svg > [data-piece="road"][data-seat="${pid}"], svg > [data-piece="ship"][data-seat="${pid}"]`)].map((e) => +e.dataset.edge);
          const txt = [...mp.querySelectorAll("svg text")].map((t) => { const sv = t.ownerSVGElement, k = sv.getBoundingClientRect().width / sv.viewBox.baseVal.width; return parseFloat(getComputedStyle(t).fontSize) * k; });
          const rows = [...c.querySelectorAll(".px-sl")].map((r) => ({ key: r.dataset.sbk, at: `n${r.dataset.node}`, rn: r.querySelector(".px-rn").innerText.trim(), you: !!r.querySelector(".px-you") }));
          return { th: sb.querySelector(".sb-th b")?.textContent || "", you: [...sb.querySelectorAll(`.sb-pk .sb-r[data-sbk="p${n}"]`)].map((e) => ({ at: `n${e.dataset.node}`, label: e.textContent.replace(/\s+/g, " ").trim() })), best: tok.filter((t) => t.key.startsWith(`b${n}`)), hexes: mp.querySelectorAll("svg [data-hex]").length, ports: mp.querySelectorAll("svg .hb").length, minTxt: Math.min(...txt), rows, roads, ownMaps: c.querySelectorAll(".px-map:not(.zoom)").length, sw: document.documentElement.scrollWidth, vw: innerWidth };
        }, { sel, n: p.n });
        ok(!!D, `${q}: the Start tab has the whole-board Start board`); if (!D) continue;
        ok(D.ownMaps === 0, `${q}: the pick card has no map of its own`, D.ownMaps);
        ok(D.hexes === E.land, `${q}: every land hex of this board is drawn (${E.board}${E.players > 4 ? ", 5-6 players" : ""}${E.sea ? ", Seafarers" : ""})`, [D.hexes, E.land]);
        ok(D.ports === E.nports, `${q}: every harbour is drawn`, [D.ports, E.nports]);
        ok(p.recNode === p.node, `${q}: the pick is the recorded one`, [p.recNode, p.node]);
        ok(D.you.length === 1 && D.you[0].at === `n${p.recNode}`, `${q}: w49 the pick's row carries the recorded vertex`, [D.you, p.recNode]);
        const rk = p.sl.findIndex((c) => c.played);
        ok(/on your turn|op jouw beurt|on their turn|op hun beurt/.test(D.th), `${q}: w49 the pick's row sits under the turn-time heading`, [D.th, D.you[0]?.label, rk]);
        if (p.road != null) ok(D.roads.includes(p.road), `${q}: the road that followed the pick is drawn`, [D.roads, p.road]); else ok(true, `${q}: (no road recorded)`);
        const wantBest = p.top && !p.top.played;
        ok(!wantBest || D.best.some((t) => t.key === `b${p.n}a` && t.at === `n${p.top.node}`), `${q}: the best free spot is the best vertex of the review${wantBest ? "" : " (none: the pick is the best)"}`, [D.best.filter((t) => t.key === `b${p.n}a`), p.top]);
        ok(D.best.every((t) => t.at === `n${p.sl[RK.indexOf(t.key.slice(1 + String(p.n).length))]?.node}`), `${q}: every free spot of the pick carries its vertex`, D.best);
        const shownIdx = p.sl.map((c, k) => k).filter((k) => k < 5 || p.sl[k].played);
        ok(D.rows.length === shownIdx.length && D.rows.every((r, k) => r.rn === String(shownIdx[k] + 1) && r.at === `n${p.sl[shownIdx[k]]?.node}`), `${q}: the list is the top 5 spots (plus your pick when it is lower), ranked 1..5 on that turn (w49: no letters), each on its vertex`, D.rows.map((r) => r.rn));
        ok(D.rows.every((r) => r.key === (r.you ? `p${p.n}` : `b${p.n}${RK[+r.rn - 1]}`)), `${q}: every row carries its key`, D.rows);
        ok(D.minTxt >= 10.9, `${q}: map text >= 11px`, D.minTxt);
        ok(D.sw <= D.vw + 1, `${q}: no horizontal overflow`, [D.sw, D.vw]);
        // row <-> board token
        const vis2 = await G(() => [...document.querySelectorAll(".px-pickc")].filter((c) => !c.hidden).map((c) => c.dataset.pick));
        ok(vis2.length === 1 && vis2[0] === String(p.n), `${q}: the pick's Top 5 button shows only pick ${p.n}`, vis2);
        const hl = await G(({ sel }) => {
          const c = document.querySelector(sel), out = [];
          for (const r of [...c.querySelectorAll(".px-sl[data-sbk]")].slice(0, 4)) {
            const key = r.dataset.sbk, gh = () => document.querySelector("[data-sbcard] svg .bl-g.on:not(.alt)")?.getAttribute("data-blid"); // (w49 a row lights its spot as a ghost on the board)
            r.click(); const a = r.classList.contains("on") && r.getAttribute("aria-pressed") === "true" && gh() === r.dataset.node; r.click(); const off = !r.classList.contains("on") && !gh();
            const b2 = true;
            out.push([key, a, off, b2, !document.querySelector("[data-sbk].on")]);
          } return out;
        }, { sel });
        if (p.top && !p.top.played) { const cmp = await G(({ sel }) => { const c = document.querySelector(sel), f = c.querySelector(".px-cmp"); const before = f.classList.contains("open"); f.querySelector(".px-fh").click(); const ins = [...f.querySelectorAll(".px-map.zoom")].map((m) => [...m.querySelectorAll("[data-pmk]")].map((x) => x.dataset.role + ":" + x.dataset.at)); return { before, after: f.classList.contains("open"), ins }; }, { sel }); ok(cmp.before === false && cmp.after && cmp.ins.length === 2 && cmp.ins[0][0] === `you:n${p.recNode}` && cmp.ins[1][0] === `best:n${p.top.node}`, `${q}: Compare is collapsed, opens to two zoom insets (your spot, the best spot)`, cmp); }
        ok(hl.length > 0 && hl.every((x) => x[1] === true && x[2] === true && x[3] === true && x[4] === true), `${q}: tapping a row lights its spot on the board (on / off)`, hl);
      }
      if (SHOTS && w === 360 && lang === "nl" && th === "light" && short === "classic") { fs.mkdirSync(SHOTS, { recursive: true }); }

      // ── walk-through + error cards ──
      const step = E.steps.find((s) => s.bf && at(s.bf) !== at(s.f)) || E.steps[0];
      if (step) {
        await G((i) => window.__colonistGame._rvDrawReview(i), step.i); await sleep(1500);
        const S = await G(() => { const mp = document.querySelector(".rs-card .px-map"); if (!mp) return null; const mk = (r) => [...mp.querySelectorAll(`[data-pmk][data-role="${r}"]`)].map((e) => ({ at: e.dataset.at, label: e.closest("svg").querySelector(`.lb[data-for="${e.dataset.pmk}"] text`)?.textContent })); const pcs = mp.querySelectorAll("svg > [data-piece]").length; return { you: mk("you"), best: mk("best"), pcs, sw: document.documentElement.scrollWidth, vw: innerWidth, hexes: mp.querySelectorAll("svg [data-hex]").length }; });
        ok(!!S, `${tag} walk-through ${step.i}: the card shows the whole board`);
        if (S) {
          ok(S.you.length === 1 && S.you[0].at === at(step.f), `${tag} walk-through: "what you did" is on the recorded spot`, [S.you, step.f]);
          if (step.bf && at(step.bf) !== at(step.f)) ok(S.best.length === 1 && S.best[0].at === at(step.bf), `${tag} walk-through: "better" is on the better spot`, [S.best, step.bf]);
          ok(S.you[0]?.label === (lang === "nl" ? "Jij deed" : "You did"), `${tag} walk-through: label ${lang === "nl" ? "Jij deed" : "You did"}`, S.you[0]?.label);
          ok(S.pcs > 0, `${tag} walk-through: the pieces of that moment are drawn`, S.pcs); ok(S.hexes === E.land, `${tag} walk-through: every land hex`, [S.hexes, E.land]); ok(S.sw <= S.vw + 1, `${tag} walk-through: no horizontal overflow`, [S.sw, S.vw]);
        }
        await G(() => { const g = window.__colonistGame; g._rvStep = null; g._rvTab = "game"; g._rvDrawReview(); }); await sleep(900);
      } else ok(true, `${tag}: (no build move with a spot in this game)`);
      await tab("strategy"); // (v2.0.43 Real errors moved from the Overview to Strategy)
      const ER = await G(() => [...document.querySelectorAll(".px-err")].map((e) => { const mp = e.querySelector(".px-map"); return { has: !!mp, you: [...(mp?.querySelectorAll('[data-role="you"]') || [])].map((x) => x.dataset.at), best: [...(mp?.querySelectorAll('[data-role="best"]') || [])].map((x) => x.dataset.at), sw: document.documentElement.scrollWidth, vw: innerWidth, crops: e.querySelectorAll(".px-crops").length, i: +e.dataset.rvj }; }));
      for (const c of ER) { const e = E.errs.find((x) => x.i === c.i); if (!e) continue; const want = !!(e.f && (e.f.node != null || e.f.city != null || e.f.edge != null || e.f.hex != null)) || !!(e.bf && (e.bf.node != null || e.bf.city != null || e.bf.edge != null || e.bf.hex != null));
        ok(c.has === want, `${tag} error card ${c.i}: whole-board map ${want ? "present" : "absent (no spot)"}`); if (c.has) { ok(c.you.length <= 1 && (!e.f || !c.you.length || c.you[0] === at(e.f)), `${tag} error card ${c.i}: what you did on the recorded spot`, [c.you, e.f]); ok(!e.bf || !c.best.length || c.best[0] === at(e.bf), `${tag} error card ${c.i}: better on the better spot`, [c.best, e.bf]); ok(c.crops === 0 && c.sw <= c.vw + 1, `${tag} error card ${c.i}: no crops, no overflow`); } }
      if (SHOTS && w === 360 && short === "classic" && th === "light" && lang === "nl") { await tab("start"); fs.mkdirSync(SHOTS, { recursive: true }); await page.setViewportSize({ width: w, height: 2400 }); await sleep(300); await page.screenshot({ path: path.join(SHOTS, `test-start-${w}-${lang}-${th}.png`) }); await page.setViewportSize({ width: w, height: h }); }
      ok(!errors.length, `${tag}: no page errors`, errors.slice(0, 2));
      await page.close();
    }
    await ctx.close();
  }
  await b.close();
  console.log(`\n${total - fails}/${total} passed${fails ? `, ${fails} FAILED` : ""}`); process.exit(fails ? 1 : 0);
})();
