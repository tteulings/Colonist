// w87 the bar at the bottom and the hint bar at the top at every text size: nothing is cut. node tests/dock-w87.js PORT [en,nl]
//  Every state of the main button (Roll dice, End turn, Move robber, Set-up, Skip / Done with "Then ...", Rush "Roll now" / "Rolling...", New game) x
//  320, 360 and 412 px x Small, Normal and Large x the three styles of buttons (themes A, B, C): the text lies inside the button, nothing is cut, every button in the row is at least 44 px
//  on the screen, has a name, and shows a label that fits or none. nl198.js runs the same check (one language).
//  And the hint bar at the top right after building: the hint is whole beside Undo, Undo is clearly there and 44 px or more to the touch.
//  SHOTS=dir saves the bar's images. MEASURE=1 prints the free room.
const path = require("path"); const { chromium } = require("playwright");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STATES = ["roll", "end", "robber", "pirate", "setup", "setup-road", "skip", "done", "rush", "rush-ready", "over"];

/** In the page: put the real button into a state (the texts come from the game's own code), then measure the row. */
const PUT = (state) => {
  const g = window.__colonistGame, me = g.players[0], sea = g.sea;
  g.stopAutoplay?.(); window.clearTimeout(g.botTimer); g.uiPaused = true;
  Object.assign(g, { currentPlayerIndex: 0, winner: null, pendingAction: null, confirmBuild: null, setupPhase: false, setupAction: null, sbp: null, phase: "main", pendingDiscard: null, devPick: null, trayMode: null, freeRoadsRemaining: 0, robberVictimOptions: [] });
  if (state === "roll") g.phase = "pre_roll";
  if (state === "robber" || state === "pirate") g.pendingAction = "robber";
  if (sea) sea.thief = state === "pirate" ? "pirate" : state === "robber" ? "robber" : null;
  if (state === "setup" || state === "setup-road") { g.setupPhase = true; g.setupStep = state === "setup" ? 0 : g.players.length; g.setupAction = state === "setup" ? "settlement" : "road"; }
  if (state === "skip" || state === "done") { g.phase = "sbp"; g.sbp = { after: 1, queue: [], human: { leftMs: 9000, built: state === "done" } }; }
  if (state === "over") g.winner = me;
  g.render();
};
const RUSH = (state) => { // the Rush clock owns this button: its two texts as the game writes them
  const g = window.__colonistGame, b = g.rushReadyBtn, ic = document.querySelector("#rollDiceBtn .ic").outerHTML;
  document.querySelectorAll(".primary-slot > *").forEach((e) => { if (e !== b) { e.hidden = true; e.style.display = "none"; } });
  b.hidden = false; b.classList.toggle("is-ready", state === "rush-ready");
  b.innerHTML = ic + (state === "rush" ? '<span class="rr">Roll now<small>Done · 1/4</small></span>' : '<span class="rr">Rolling…<small>you\'re done</small></span>');
};
const LOOK = () => {
  const shown = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return !e.hidden && c.display !== "none" && c.visibility !== "hidden" && r.width > 0; };
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, bad = [], row = document.querySelector("#dock .actions"), main = [...row.querySelectorAll(".primary-slot > *")].filter(shown);
  const words = (el) => { const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const n = w.currentNode; if (!n.nodeValue.trim() || !shown(n.parentElement) || parseFloat(getComputedStyle(n.parentElement).fontSize) < 1) continue; const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); if (q.width) out.push({ t: n.nodeValue.trim(), q, fs: parseFloat(getComputedStyle(n.parentElement).fontSize) * z, p: n.parentElement }); } return out; };
  if (document.querySelector(".app.opp-turn")) bad.push("a bot is playing: the state did not hold");
  if (main.length !== 1) bad.push(`${main.length} main buttons`);
  if (!main.length) return { bad, t: "", room: 0, w: 0, widths: [], fs: [] };
  const b = main[0], R = b.getBoundingClientRect(), T = words(b); let room = 99;
  if (!T.length) bad.push("the main button has no text");
  for (const x of T) {
    room = Math.min(room, x.q.left - R.left, R.right - x.q.right); if (x.q.left < R.left + 1 || x.q.right > R.right - 1 || x.q.top < R.top || x.q.bottom > R.bottom) bad.push(`"${x.t}" lies outside the button`);
    for (let e = x.p; e && e !== b; e = e.parentElement) if (getComputedStyle(e).overflowX !== "visible" && e.scrollWidth > e.clientWidth + 1) { bad.push(`"${x.t}" is cut ${e.scrollWidth}>${e.clientWidth}`); break; }
    if (x.fs < 11) bad.push(`"${x.t}" is ${x.fs.toFixed(1)} px`);
  }
  const btns = [...row.querySelectorAll(":scope > .mbtn, .side-actions > .btn")].filter(shown), widths = [];
  for (const e of btns) {
    const r = e.getBoundingClientRect(); widths.push(Math.round(r.width)); if (r.width < 43.9 || r.height < 43.9) bad.push(`#${e.id} is ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
    if (r.right > R.left + 1 && r.left < R.left) bad.push(`#${e.id} lies over the main button`);
    for (const c of e.querySelectorAll(".mini-card")) { const q = c.getBoundingClientRect(); if (q.width && (q.left < r.left + 1 || q.right > r.right - 1)) { bad.push(`#${e.id}: its cost cards stick out`); break; } }
    if (!(e.getAttribute("aria-label") || e.textContent).trim()) bad.push(`#${e.id} has no name`);
    for (const x of words(e)) if (x.q.left < r.left - .5 || x.q.right > r.right + .5) bad.push(`#${e.id} "${x.t}" is wider than its button`);
  }
  if (btns.length && R.width < Math.max(...widths)) bad.push(`the main button (${Math.round(R.width)}) is not the widest (${widths})`);
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("the page scrolls sideways");
  return { bad, t: T.map((x) => x.t).join(" / "), room: +room.toFixed(1), w: Math.round(R.width), widths, fs: T.map((x) => +x.fs.toFixed(1)) };
};

// the hint bar at the top right after building: Undo beside every hint that can be there
const HINTS = ["road", "ship", "settlement", "city", "build", "tray", "setup"];
const HINT = (s) => {
  const g = window.__colonistGame; g.uiPaused = true;
  Object.assign(g, { currentPlayerIndex: 0, winner: null, confirmBuild: null, setupPhase: s === "setup", setupAction: s === "setup" ? "road" : null, setupStep: 0, sbp: null, phase: "main", pendingDiscard: null, devPick: null, freeRoadsRemaining: 0, robberVictimOptions: [], trayMode: s === "tray" ? "build" : null, pendingAction: s === "setup" ? null : s === "tray" ? "build" : s });
  if (g.sea) g.sea.thief = null; g._isAutoGlow = () => false; g._flash = null;
  if (s === "build") { g._isAutoGlow = () => true; g.logEntries.push({ ...g.logEntries[g.logEntries.length - 1], text: "You built a settlement (+1 point)." }); g._lastLogKey = null; } // the board lights up what you can pay: the bar then holds the last line of the journal
  g.undoState = { pid: 0, kind: "build", type: "settlement", id: -1, icon: "settlement", label: "Settlement built", noun: "settlement", ms: 8000 }; g._renderUndo(); g.render();
};
const HINTLOOK = () => {
  const bad = [], tk = document.querySelector("#mtop .ticker"), t = tk.querySelector(".tk-main") || tk.querySelector(".txt"), u = document.querySelector("#undoToast .ut-btn"), z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  if (!u || !u.getBoundingClientRect().width) return { bad: ["no Undo"], t: t.textContent };
  const r = document.createRange(); r.selectNodeContents(t); const q = r.getBoundingClientRect(), b = t.getBoundingClientRect(), R = u.getBoundingClientRect(), K = tk.getBoundingClientRect(), text = t.textContent.trim();
  if (!text) bad.push("no hint"); if (t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 2) bad.push(`the hint "${text}" is cut ${t.scrollWidth}x${t.scrollHeight} in ${t.clientWidth}x${t.clientHeight}`);
  if (q.right > R.left - 2) bad.push(`the hint "${text}" runs under Undo`); if (b.top < K.top - 1 || b.bottom > K.bottom + 1) bad.push("the hint is taller than its bar");
  const cx = (R.left + R.right) / 2, cy = (R.top + R.bottom) / 2; for (const [x, y] of [[0, -21.5], [0, 21.5], [-21.5, 0], [21.5, 0]]) if (!u.contains(document.elementFromPoint(cx + x, cy + y))) bad.push(`Undo cannot be tapped at ${x},${y}`);
  if (u.scrollWidth > u.clientWidth + 5 || !/Undo|Herstel/.test(u.innerText)) bad.push(`Undo says "${u.innerText}"`); if (R.right > innerWidth - 8) bad.push("Undo runs off the screen");
  const cancel = document.querySelector("#tickerCancel").getBoundingClientRect(); if (cancel.width && cancel.right > R.left && cancel.left < R.right) bad.push("Cancel lies under Undo");
  return { bad, t: text, w: Math.round(b.width), lines: Math.round(q.height / (parseFloat(getComputedStyle(t).fontSize) * z * 1.15)), undo: [Math.round(R.width), Math.round(R.height), u.innerText.trim()] };
};

async function dockCheck(browser, port, lang, ok, { themes = ["A", "B", "C"], sizes = ["compact", "normal", "large"], widths = [320, 360, 412], states = STATES, hints = HINTS, shots = "", tag = "" } = {}) {
  for (const w of widths) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 320 ? 640 : 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await ctx.addInitScript((lang) => { for (const [k, v] of Object.entries({ colonist_sound: "off", colonist_lang: lang, "colonist.palette": "light", "colonist.intro": "done", "colonist.welcomed": "1", "colonist.chipHint": "1" })) localStorage.setItem(k, v); }, lang);
    const p = await ctx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(`http://localhost:${port}/index.html`); await p.waitForFunction(() => window.__colonistGame && document.body.dataset.gameReady && !document.getElementById("splash"), null, { timeout: 60000 });
    await p.evaluate(() => { const g = window.__colonistGame; g.startNewGame({ mode: "classic", board: "seafarers", map: "beginner", numBots: 3, botStyleMode: "all", allPreset: "intermediate" }); g.home?.close?.(); });
    await p.waitForFunction(() => { const g = window.__colonistGame; return g.setupPhase && g.currentPlayer?.isHuman && g.setupAction; }, null, { timeout: 60000 }); await sleep(900); // your own step: no bot is moving
    if (shots) await p.addStyleTag({ content: "#boardWrap { visibility: hidden !important; } #boardWrap * { visibility: hidden !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" }); // still water: images can be compared
    for (const ts of sizes) for (const th of themes) {
      const got = await p.evaluate(([ts, th]) => { document.documentElement.dataset.textsize = ts; const el = document.querySelector("[data-theme]"); el.dataset.theme = th; window.dispatchEvent(new Event("resize")); return el.dataset.theme; }, [ts, th]);
      const fail = [], seen = [];
      for (const s of states) {
        const put = async () => { await p.evaluate(PUT, s.startsWith("rush") ? "end" : s); if (s.startsWith("rush")) await p.evaluate(RUSH, s); await sleep(120); };
        await put(); for (let i = 0; i < 20 && await p.evaluate(() => { const g = window.__colonistGame; return g.currentPlayerIndex !== 0 || !!document.querySelector(".app.opp-turn"); }); i++) await put(); // a bot's step of the set-up came in between
        const r = await p.evaluate(LOOK); seen.push(`${s}: ${r.t} [${r.w}, room ${r.room}, ${r.fs}]`);
        r.bad.forEach((x) => fail.push(`${s}: ${x}`));
        if (process.env.MEASURE) console.log(`   ${lang} ${w} ${ts} ${th} ${s}: ${r.t} | main ${r.w}, others ${r.widths}, room ${r.room}, text ${r.fs}${r.bad.length ? "  BAD " + r.bad.join("; ") : ""}`);
        if (shots && th === themes[0]) { const b = await p.evaluate(() => { const r = document.getElementById("dock").getBoundingClientRect(); return { x: 0, y: Math.max(0, r.top), width: innerWidth, height: Math.min(r.height, innerHeight - Math.max(0, r.top)) }; }); await p.screenshot({ path: path.join(shots, `dock${tag}-${lang}-${w}-${ts}-${s}.png`), clip: b }); }
        await p.evaluate(() => document.querySelectorAll(".primary-slot > *").forEach((e) => { if (e.id === "rushReadyBtn") return void (e.hidden = true); e.style.display = "none"; if (/^(rollDice|endTurn)Btn$/.test(e.id)) e.hidden = false; else e.style.display = ""; }));
      }
      ok(fail.length === 0, `${lang} ${w} px ${ts}, theme ${got}: the main button's text is whole in ${states.length} states, the other buttons fit`, fail);
      const hf = [];
      for (const s of hints) {
        await p.evaluate(HINT, s); await sleep(260); const r = await p.evaluate(HINTLOOK); r.bad.forEach((x) => hf.push(`${s}: ${x}`));
        if (process.env.MEASURE) console.log(`   ${lang} ${w} ${ts} ${th} hint ${s}: ${JSON.stringify(r)}`);
        if (shots && th === themes[0]) { const b = await p.evaluate(() => { const r = document.querySelector("#mtop .tkrow").getBoundingClientRect(); return { x: 0, y: r.top - 8, width: innerWidth, height: r.height + 16 }; }); await p.screenshot({ path: path.join(shots, `hint${tag}-${lang}-${w}-${ts}-${s}.png`), clip: b }); }
      }
      await p.evaluate(() => { const g = window.__colonistGame; g.undoState = null; g._renderUndo(); });
      ok(hf.length === 0, `${lang} ${w} px ${ts}, theme ${got}: right after building the hint is whole beside Undo (${hints.length} hints)`, hf);
    }
    ok(!errs.length, `${lang} ${w} px: no page errors`, errs.slice(0, 2)); await ctx.close();
  }
}
module.exports = { dockCheck };
if (require.main === module) (async () => {
  let fails = 0; const ok = (c, m, x = "") => { console.log(`${c ? "ok  " : "FAIL"} ${m}${!c ? "  " + JSON.stringify(x) : ""}`); if (!c) fails++; };
  const list = (k) => process.env[k] ? process.env[k].split(",") : undefined, o = { shots: process.env.SHOTS || "", tag: process.env.TAG || "" };
  for (const [k, e] of [["themes", "THEMES"], ["sizes", "SIZES"], ["states", "STATES"], ["hints", "HINTS"]]) if (list(e)) o[k] = list(e); if (list("WIDTHS")) o.widths = list("WIDTHS").map(Number);
  const b = await chromium.launch(); try { for (const lang of (process.argv[3] || "en,nl").split(",")) await dockCheck(b, +process.argv[2] || 9021, lang, ok, o); } finally { await b.close(); }
  console.log(fails ? `\n${fails} FAILED` : "\nall ok"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
