// w65 the live worker path in the browser: a Classic game, three Super Expert+ bots (one Grandmaster), autoplay. Every request the page posts to
// the search workers (decide / sprep) is captured before it leaves the page and checked: it carries the seat's view (state.view.seat, the
// tracker always present, the log empty, the dev deck sorted = an unordered multiset) and NOT the game's own hidden cards: at the moment it is
// posted, the request equals redact(game, seat) and, wherever an opponent's dev cards or deck order differ from the canonical deal, differs from
// the true state. The searches answer (a record comes back) and no page error happens. Then a reload: the tracker comes back with the save.
//   node tests/leak-w65-browser.js PORT        (server: node tests/serve.mjs ROOT PORT)
const { chromium } = (() => { try { return require("playwright"); } catch (_) { return require("/opt/node-tools/node_modules/playwright"); } })();
const PORT = +process.argv[2] || 8711;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (ok, m, x = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${m}${x !== "" ? "  (" + JSON.stringify(x) + ")" : ""}`); if (!ok) fails++; };
const SETTINGS = { mode: "classic", numBots: 3, botStyleMode: "each", perBot: ["superplus", "grandmaster", "superplus"] };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 923 }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      try { localStorage.setItem("colonist_sound", "off"); localStorage.setItem("colonist.intro", "done"); localStorage.setItem("colonist.welcomed", "1"); localStorage.setItem("colonist_review_auto", "off"); } catch (_) {}
      window.__w65 = { sent: [], replies: 0 };
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (m, ...rest) {
        if (m && (m.type === "decide" || m.type === "sprep")) {
          const g = window.__colonistGame, seat = m.seat, R = ["wood", "brick", "sheep", "wheat", "ore"], D = ["knight", "roadBuilding", "yearOfPlenty", "monopoly"];
          const truth = g ? JSON.stringify(g.players.map((p, q) => (q === seat ? null : [p.resources, p.devCards, p.newDevCards, p.devVictoryPoints]))) + JSON.stringify(g.devDeck) : null;
          const sent = JSON.stringify(m.state.players.map((p, q) => (q === seat ? null : [Object.fromEntries(R.map((r) => [r, p.resources[r]])), p.devCards, p.newDevCards, p.devVictoryPoints]))) + JSON.stringify(m.state.devDeck);
          const sorted = m.state.devDeck.every((c, i, a) => i === 0 || [...D, "victoryPoint"].indexOf(a[i - 1]) <= [...D, "victoryPoint"].indexOf(c));
          window.__w65.sent.push({ type: m.type, kind: m.kind, seat, view: m.state.view?.seat, trk: Array.isArray(m.trk), log: (m.state.logEntries || []).length, sorted, same: sent === truth,
            redacted: !!window.__w65redact && JSON.stringify(window.__w65redact(g, seat).state.players) === JSON.stringify(m.state.players) });
          this.addEventListener("message", (e) => { if (e.data?.record || e.data?.K != null) window.__w65.replies++; }, { once: true });
        }
        return post.call(this, m, ...rest);
      };
    });
    await page.goto(`http://localhost:${PORT}/`);
    await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await page.evaluate(async () => { const M = await import("/src/sim/index.js"); window.__w65redact = M.redact; });
    await page.evaluate((s) => { const g = window.__colonistGame; g.startNewGame(s); setTimeout(() => g.startAutoplay(), 300); }, SETTINGS);
    await page.waitForFunction(() => { const g = window.__colonistGame; return g.turn >= 7 && !g.setupPhase && window.__w65.sent.length >= 12; }, null, { timeout: 240000, polling: 500 });
    await page.evaluate(() => window.__colonistGame.stopAutoplay());
    await sleep(1500);
    const W = await page.evaluate(() => window.__w65);
    const S = W.sent;
    check(S.length >= 12, "the page asked the search workers", { requests: S.length, kinds: [...new Set(S.map((x) => x.kind))], types: [...new Set(S.map((x) => x.type))] });
    check(W.replies >= 1, "the workers answered", { replies: W.replies });
    check(S.every((x) => x.view === x.seat), "every request is the asking seat's view (state.view.seat)");
    check(S.every((x) => x.trk), "every request carries the tracker");
    check(S.every((x) => x.log === 0), "no game log in a request");
    check(S.every((x) => x.sorted), "the dev deck goes as a sorted multiset");
    check(S.every((x) => x.redacted), "every request equals redact(game, seat) at the moment it is posted");
    check(S.some((x) => !x.same), "the opponents' hidden cards / deck order that go out are not the game's own (at least once they differ)", { differ: S.filter((x) => !x.same).length, of: S.length });
    // a reload: the tracker comes back with the save
    const before = await page.evaluate(() => { const g = window.__colonistGame; g.saveToStorage(); return JSON.stringify(g._aiTrkOut()); });
    await page.reload();
    await page.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady, null, { timeout: 30000 });
    await sleep(800);
    const cont = page.locator("[data-home='continue']");
    if (await cont.count()) { await cont.first().click(); await sleep(800); }
    const after = await page.evaluate(() => JSON.stringify(window.__colonistGame._aiTrkOut()));
    check(before !== "null" && after === before, "after a reload the card tracker is the one saved", { before: before.slice(0, 80), after: after.slice(0, 80) });
    check(!errors.length, "no page errors", errors.slice(0, 3));
  } finally { await browser.close(); }
  console.log(fails ? `${fails} FAILED` : "ALL PASS");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
