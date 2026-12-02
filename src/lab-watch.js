// v2.0.23 AI Lab "Watch bots play": a spectator theatre for one bot game, phone first.
//  The game is played AHEAD into a timeline of beats (the sim frame turn by turn: a roll beat and a build beat per turn; a game with a
//  searching bot comes from the lab worker's position stream), and the timeline is played back on the normal game screen
//  (index.html?lab=watch: board, player chips with avatar, points, cards, road / army badges, the ticker). Around it: a live win-chance
//  bar (the Quick review model, src/master/leaf-gbm.js, on every beat), dice, play / pause / step / next turn / speed / to the end,
//  short floating labels (trades, steals, builds), a running commentary (EN + NL), Follow a bot (tap its chip: its hand face up and what
//  it is aiming for), and an end card (winner, final scores, the win-chance graph, Rematch / New line-up / Watch again).
//  Nothing here changes how a bot plays: the sim frame runs the same calls as _labSimStep(1), only paused between the roll and the builds.
import { gbmProbs } from "./master/leaf-gbm.js";
import { RESOURCES as RESTAB, RES_ICON_URL } from "./resources.js";

const RKEYS = ["wood", "brick", "sheep", "wheat", "ore"];
const SPEEDS = [[0.5, "½×"], [1, "1×"], [2, "2×"], [4, "4×"]];
const BEAT_MS = { 0.5: 1800, 1: 950, 2: 480, 4: 200 };
const DEV = [["knight", "Knight", "Ridder"], ["roadBuilding", "Road Building", "Stratenbouw"], ["yearOfPlenty", "Year of Plenty", "Uitvinding"], ["monopoly", "Monopoly", "Monopolie"], ["victoryPoint", "Victory point", "Overwinningspunt"]];
const GOAL_NL = { City: "Stad", "Development card": "Ontwikkelingskaart", "Longest road": "Langste handelsroute", Settlement: "Dorp" };
const EN_RES = Object.fromEntries(Object.entries(RESTAB).map(([k, v]) => [v.en, k]));
const ICON = {
  play: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="6.5" y="5.5" width="4" height="13" rx="1.2" fill="currentColor"/><rect x="13.5" y="5.5" width="4" height="13" rx="1.2" fill="currentColor"/></svg>`,
  step: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 6v12l8-6z" fill="currentColor"/><rect x="16" y="6" width="2.6" height="12" rx="1" fill="currentColor"/></svg>`,
  turn: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 6v12l7-6zM12 6v12l7-6z" fill="currentColor"/><rect x="19.2" y="6" width="2.2" height="12" rx="1" fill="currentColor"/></svg>`,
  end: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6l6 6-6 6M12 6l6 6-6 6"/></svg>`,
  close: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  full: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>`,
  chev: `<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/></svg>`,
};
const PIPS = { 1: [[12, 12]], 2: [[7, 7], [17, 17]], 3: [[7, 7], [12, 12], [17, 17]], 4: [[7, 7], [17, 7], [7, 17], [17, 17]], 5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]], 6: [[7, 6.5], [17, 6.5], [7, 12], [17, 12], [7, 17.5], [17, 17.5]] };
const die = (n) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="5" class="wt-dface"/>${(PIPS[n] || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.1" class="wt-dpip"/>`).join("")}</svg>`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (o) => (typeof structuredClone === "function" ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

/** The theatre. `D`: the lab's helpers (see lab.js renderWatchPage). */
export function createWatch(D) {
  const { $, tx, esc, isNl } = D;
  const W = { gen: 0, frames: [], cur: -1, playing: false, done: false, keys: [], names: [], shape: "island", follow: null, feed: [], feedOpen: false,
    timer: null, g: null, colors: [], winner: null, err: null, toEnd: false, thinking: null, swingAt: {}, open: false, endHidden: false, seed: 0 };
  const TT = { on: false, info: null, skip: false, hi: [], hiOpen: false };
  const speed = () => (SPEEDS.some(([v]) => v === D.st.wspeed) ? D.st.wspeed : 1);
  const resNm = (k) => (isNl() ? RESTAB[k]?.nl : RESTAB[k]?.en)?.toLowerCase() || k;
  const hand = (h) => RKEYS.filter((r) => h?.[r] > 0).map((r) => `${h[r]} ${resNm(r)}`).join(", ");
  const nm = (s) => W.names[s] ?? "?";
  const col = (s) => W.colors[s] || D.seatColor(s);
  const pc = (x) => `${Math.round(x * 100)}%`;

  // ── the line-up (the setup card on the Watch page) ──
  const PRESETS = () => {
    const cbs = D.CB();
    const gm = D.H().AI_PRESETS.grandmaster ? "grandmaster" : "superplus";
    return [
      ["four", tx("Four styles", "Vier stijlen"), ["expert", "builder", "trader", "shark"]],
      ["gm", tx(`${D.nmOf(gm)} vs 3 Hard`, `${D.nmOf(gm)} tegen 3 Moeilijk`), [gm, "expert", "expert", "expert"]],
      ["chaos", tx("Chaos: 4 random", "Chaos: 4 willekeurig"), ["random", "random", "random", "random"]],
      ...(cbs.length ? [["mine", tx("Your bot vs the world", "Jouw bot tegen de wereld"), [`cb:${cbs[0].id}`, "expert", "builder", "shark"]]] : []),
    ];
  };
  const quickPool = () => D.poolKeys().filter((k) => !D.slowKey(k));
  function randomLineup() {
    const pool = quickPool().slice();
    const out = [];
    while (out.length < 4 && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    while (out.length < 4) out.push("intermediate");
    return out;
  }
  function renderSetup() {
    const el = $("#labWatchSet");
    if (!el) return;
    const st = D.st;
    if (!st.wseats || st.wseats.length !== 4) st.wseats = ["expert", "builder", "trader", "shark"];
    st.wseats = st.wseats.map((k) => (k === "random" || (D.isCb(k) && D.cbOf(k)) || D.H().AI_PRESETS[k] ? k : "intermediate"));
    const shapes = D.SHAPES.map(([k]) => k);
    if (!shapes.includes(st.wshape)) st.wshape = "island";
    const on = W.open;
    const blocked = D.sim.running && !D.sim.watchOnly;
    const slow = st.wseats.some(D.slowKey);
    el.innerHTML = `<div class="lt-head"><h2>${tx("Quick line-ups", "Snelle opstellingen")}</h2></div>
      <div class="wt-presets" data-i18n-skip>${PRESETS().map(([id, label, keys]) => `<button type="button" class="wt-pre${keys.every((k, i) => k === st.wseats[i]) ? " on" : ""}" data-pre="${id}">${esc(label)}</button>`).join("")}</div>
      <div class="lt-head"><h2>${tx("At the table", "Aan tafel")}</h2><small>${tx("tap a seat to change", "tik op een stoel om te wisselen")}</small></div>
      <div class="lb-wseats" data-i18n-skip>${st.wseats.map((k, i) => `<button type="button" class="lb-bchip" data-wseat="${i}" style="--seat:${D.seatColor(i)}"><i class="sd"></i>${D.emblem(k, 24)}<span${D.isCb(k) ? " data-nm" : ""}>${esc(D.nmOf(k))}</span></button>`).join("")}</div>
      <div class="lb-row"><span>${tx("Map", "Kaart")}</span><div class="lb-seg lb-wrap" id="labWShape" role="radiogroup" aria-label="${tx("Map", "Kaart")}"></div></div>
      <div class="lx-btns"><button type="button" class="lb-btn primary" id="labWatchGo"${blocked ? " disabled" : ""}>${blocked ? tx("A tournament is running", "Er loopt een toernooi") : on ? tx("Back to the game", "Terug naar het potje") : tx("Start a game", "Start een potje")}</button></div>
      <p class="lb-fine">${slow ? tx("A searching bot thinks a few seconds a move: the game waits for it.", "Een zoekende bot denkt een paar seconden per zet: het potje wacht op hem.") + " " : ""}${tx("Full screen, with play / pause, speed, a running commentary and the win chance. Tap a player to follow its hand. Leaving this page ends the game.", "Volledig scherm, met afspelen / pauze, snelheid, commentaar en de winkans. Tik op een speler om zijn hand te volgen. Deze pagina verlaten stopt het potje.")}</p>`;
    D.seg($("#labWShape"), D.SHAPES.map(([k]) => [k, D.nmShape(k)]), st.wshape, "ws", (v) => { st.wshape = v; D.save(); renderSetup(); });
    el.querySelectorAll("[data-wseat]").forEach((b) => b.addEventListener("click", () => D.openPick(-2 - Number(b.dataset.wseat))));
    el.querySelectorAll("[data-pre]").forEach((b) => b.addEventListener("click", () => { const p = PRESETS().find((x) => x[0] === b.dataset.pre); if (!p) return; st.wseats = p[2].slice(); D.save(); renderSetup(); }));
    $("#labWatchGo").addEventListener("click", () => { if (W.open) showTheatre(true); else start(); });
  }

  // ── the theatre's DOM ──
  function build() {
    let T = $("#wtTheatre");
    if (T) return T;
    T = document.createElement("div");
    T.className = "wt"; T.id = "wtTheatre"; T.hidden = true; T.setAttribute("role", "dialog"); T.setAttribute("aria-label", "Watch bots play"); T.dataset.i18nSkip = "";
    T.innerHTML = `<div class="wt-top"><button type="button" class="wt-ib" id="wtClose">${ICON.close}</button><div class="wt-info"><b id="wtHead"></b><span id="wtSub"></span></div>
        <div class="wt-dice" id="wtDice" aria-live="off"></div><button type="button" class="wt-ib" id="wtFull">${ICON.full}</button></div>
      <div class="wt-tour" id="wtTour" hidden><span id="wtTourT"></span><button type="button" class="wt-tb" id="wtHiBtn"></button><button type="button" class="wt-tb" id="wtNextG"></button></div>
      <div class="wt-win" id="wtWin" aria-hidden="true"></div>
      <div class="wt-stage"><iframe id="wtFrame" title="The game" tabindex="-1"></iframe><div class="wt-float" id="wtFloat" aria-live="polite"></div><div class="wt-wait" id="wtWait" hidden></div><div class="wt-endc" id="wtEnd" hidden></div><div class="wt-endc" id="wtInter" hidden></div><div class="wt-endc wt-hi" id="wtHi" hidden></div></div>
      <div class="wt-dock">
        <div class="wt-follow" id="wtFollow" hidden></div>
        <div class="wt-feed" id="wtFeed"><button type="button" class="wt-fh" id="wtFeedT" aria-expanded="false"><span class="wt-fl" id="wtFeedLast"></span><span class="wt-fc">${ICON.chev}</span></button><ol class="wt-fl2" id="wtFeedList"></ol></div>
        <div class="wt-ctl"><button type="button" class="wt-ib wt-play" id="wtPlay"></button><button type="button" class="wt-ib" id="wtStep">${ICON.step}</button><button type="button" class="wt-ib" id="wtTurn">${ICON.turn}</button>
          <div class="lb-seg wt-speed" id="wtSpeed" role="radiogroup"></div><button type="button" class="wt-ib" id="wtToEnd">${ICON.end}</button></div>
      </div>`;
    document.body.appendChild(T);
    $("#wtClose").addEventListener("click", () => close());
    $("#wtFull").addEventListener("click", toggleFull);
    $("#wtPlay").addEventListener("click", () => (W.playing ? pause() : play()));
    $("#wtStep").addEventListener("click", () => { pause(); step(); });
    $("#wtTurn").addEventListener("click", () => { pause(); nextTurn(); });
    $("#wtToEnd").addEventListener("click", toEnd);
    $("#wtFeedT").addEventListener("click", () => { W.feedOpen = !W.feedOpen; renderFeed(); });
    $("#wtNextG").addEventListener("click", skipGame);
    $("#wtHiBtn").addEventListener("click", () => { TT.hiOpen = !TT.hiOpen; renderHi(); });
    document.addEventListener("fullscreenchange", () => T.classList.toggle("wt-fs", document.fullscreenElement === T));
    return T;
  }
  function labels() {
    $("#wtClose").setAttribute("aria-label", tx("Close: back to the line-up", "Sluiten: terug naar de opstelling"));
    $("#wtFull").setAttribute("aria-label", tx("Full screen", "Volledig scherm"));
    $("#wtFull").hidden = !document.fullscreenEnabled;
    $("#wtStep").setAttribute("aria-label", tx("Step one move", "Eén zet verder"));
    $("#wtTurn").setAttribute("aria-label", tx("Skip to the next turn", "Naar de volgende beurt"));
    $("#wtToEnd").setAttribute("aria-label", tx("Instant: to the end", "Direct naar het einde"));
    $("#wtSpeed").setAttribute("aria-label", tx("Speed", "Snelheid"));
  }
  function toggleFull() {
    const T = $("#wtTheatre");
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else T.requestFullscreen?.().catch(() => {});
  }
  function showTheatre(on) {
    const T = build();
    T.hidden = !on;
    document.body.classList.toggle("wt-on", on);
    if (on) { labels(); renderCtl(); try { W.g?.fitView?.(); W.g?.render(); } catch (_) { /* gone */ } }
  }
  const frameEl = () => $("#wtFrame");
  async function spectator() {
    build();
    const f = frameEl();
    if (!f.src) f.src = "./index.html?lab=watch";
    const g = await D.waitEngine(f);
    if (!g.__wt) {
      g.__wt = true;
      const doc = f.contentDocument;
      const css = doc.createElement("style"); css.id = "wtStyle"; doc.head.appendChild(css);
      // a tap on a player chip follows that bot (instead of the chip's own tooltip)
      const tap = (e) => { const c = e.target.closest?.(".pchip[data-seat]"); if (!c) return; e.stopImmediatePropagation(); e.preventDefault(); if (e.type === "click") follow(Number(c.dataset.seat)); };
      ["click", "pointerdown"].forEach((t) => doc.addEventListener(t, tap, true));
    }
    W.g = g;
    styleFrame();
    return g;
  }
  function styleFrame() {
    const css = frameEl()?.contentDocument?.getElementById("wtStyle");
    if (!css) return;
    css.textContent = `#dock{display:none!important}.toast-stack,#toastStack,.toasts{display:none!important}.pchip{cursor:pointer}${W.follow != null ? `.pchip.pc-${W.follow}{outline:3px solid var(--accent,#2d6888);outline-offset:-1px}` : ""}`;
  }

  // ── the game, played ahead into beats ──
  const WANT = new Set(["rolled", "produced", "discarded", "robberMoved", "stole", "bankTraded", "traded", "built", "devPlayed", "award", "won", "islandReached"]);
  const keep = (e) => WANT.has(e.type) && !(e.type === "built" && e.how === "setup");
  function rename(state) {
    const old = (state.players || []).map((p) => p.name);
    (state.players || []).forEach((p, i) => { p.name = W.names[i] || p.name; p.isHuman = false; });
    state.logEntries = (state.logEntries || []).filter((e) => !D.LOG_NOISE.test(e?.text || "")).map((e) => ({ ...e, text: old.reduce((x, o, i) => (o && o !== W.names[i] ? x.split(o).join(W.names[i]) : x), String(e.text || "")) }));
    state.winnerId = null;
    return state;
  }
  function addFrame(gen, g, kind, seat, ev, extra = {}) {
    if (gen !== W.gen) return;
    let wp = null;
    try { wp = gbmProbs(g); if (!wp || wp.some((x) => !Number.isFinite(x))) wp = null; } catch (_) { wp = null; }
    W.frames.push({ state: rename(g.serializeState()), kind, seat, turn: g.turn, ev, wp, vp: g.players.map((p) => p.victoryPoints), winner: g.winner ? g.winner.id : null, ...extra });
    if (W.cur < 0) { show(0, true); if (W.playing && !W.timer) W.timer = setTimeout(tick, beatMs(W.frames[0])); }
    renderCtl();
  }
  async function produceSim(gen, strategies, seed) {
    const g = await D.waitEngine(D.simFrame());
    if (gen !== W.gen) return;
    g._labSimStart(strategies, { players: 4, map: "random", mode: "classic", board: W.shape, dice: "random", seed, host: await D.labHost() });
    await driveSim(gen, g, () => gen === W.gen);
  }
  /** Play the started game `g` to its end: exactly the calls of _labSimStep(1), turn after turn (the game is the same as an Instant one),
   *  only paused after the roll for a beat. Beats are kept while `gen` is the shown game; `alive()` false stops it ({ done: false }). */
  async function driveSim(gen, g, alive) {
    let evs = [];
    const sub = `wt${gen}`, live = () => gen === W.gen;
    g.events.on(sub, (e) => { if (live() && keep(e)) evs.push({ ...e }); });
    const take = () => { const x = evs; evs = []; return x; };
    try {
      take();
      addFrame(gen, g, g.turn > 1 ? "join" : "setup", null, []);
      const s = g._labSim;
      let n = 0;
      while (!g.winner && alive()) {
        if (g._labHost) { const seat = g.currentPlayerIndex; const r = g._labSimStep(1); addFrame(gen, g, "act", seat, take()); if (r.done) break; }
        else {
          if (s.guard++ > 2500 || g.turn > 250) break;
          if (g.phase === "sbp") { g._sbpRun(); continue; }
          const p = g.currentPlayer;
          if (g.phase === "pre_roll") { g.maybePlayKnightBeforeRoll(p); g.executeRollPhase(p); addFrame(gen, g, "roll", p.id, take()); }
          if (g.winner) break;
          if (g.phase === "main") g.executeAiMainPhase(p);
          if (g.winner) break;
          addFrame(gen, g, "act", p.id, take());
          g.endTurn();
        }
        if (++n % (live() ? 2 : 40) === 0) await sleep(0);
      }
      if (!g.winner && !alive()) return { done: false, winner: null, turns: g.turn };
      addFrame(gen, g, "end", g.winner ? g.winner.id : null, take());
      return { done: true, winner: g.winner ? g.winner.id : null, turns: g.turn };
    } finally { g.events.off(sub); }
  }
  /** A game with a searching bot: the lab worker plays it and streams its position after every turn (and before each search); the log tells what happened. */
  async function produceWorker(gen, strategies, seed) {
    const g = await D.waitEngine(D.simFrame());
    if (gen !== W.gen) return;
    const S = streamer(gen, g);
    const m = await D.labGameRequest({ type: "game", seed, strategies, map: "random", mode: "classic", board: W.shape, dice: "random", opts: { ...D.MASTER_BUDGET }, watch: true, everyTurn: true,
      budgets: strategies.map((x) => (D.isSlow(x) ? D.budgetFor(x.policy) : null)) }, S.progress);
    if (gen !== W.gen) return;
    S.finish(m);
  }
  /** Beats from the worker's stream of positions (p.state after every turn, p.think = the seat searching); finish(m) adds the end. */
  function streamer(gen, g) {
    let lastKey = "", lastLog = null, lastState = null;
    const freshOf = (state) => {
      const names = state.players.map((p) => p.name), L = state.logEntries || [];
      const i = lastLog ? L.findIndex((e) => e.time === lastLog.time && e.text === lastLog.text) : -1;
      const fresh = lastLog && i < 0 ? L : L.slice(i + 1);
      if (L.length) lastLog = L[L.length - 1];
      return fresh.map((e) => parseLog(e.text, names)).filter(Boolean);
    };
    const onState = (state, think) => {
      W.thinking = think;
      const key = `${state.turn}|${state.currentPlayerIndex}|${state.phase}|${state.nodes.length}|${state.edges.length}|${state.players.map((p) => p.victoryPoints).join(",")}|${state.robberHexId}`;
      if (key === lastKey) { renderCtl(); return; }
      lastKey = key; lastState = state;
      const ev = W.frames.length ? freshOf(state) : (freshOf(state), []);
      try { g.loadFromStorage(clone(state)); } catch (e) { console.warn("watch load", e); return; }
      addFrame(gen, g, W.frames.length ? (state.phase === "main" && ev.some((e) => e.type === "rolled") && !ev.some((e) => e.type === "built") ? "roll" : "act") : state.turn > 1 ? "join" : "setup", state.currentPlayerIndex, ev);
    };
    return {
      progress: (p) => { if (gen !== W.gen) return; if (p.state) onState(p.state, p.think); else { W.thinking = p.think; renderCtl(); } },
      finish(m) {
        if (gen !== W.gen) return;
        W.thinking = null;
        if (!m || m.type !== "game") { W.err = tx("The game could not be played.", "Het potje kon niet gespeeld worden."); return; }
        if (!lastState && !m.state) return;
        const s = clone(lastState || m.state);
        if (Array.isArray(m.vp)) s.players.forEach((p, i) => { p.victoryPoints = m.vp[i] ?? p.victoryPoints; });
        try { g.loadFromStorage(s); } catch (_) { /* keep the last */ }
        let ev = [];
        if (m.state) { try { g.loadFromStorage(clone(m.state)); ev = freshOf(m.state); } catch (_) { /* keep the last */ } }
        if (m.winner != null && g.players[m.winner]) g.winner = g.players[m.winner];
        if (m.winner != null && !ev.some((e) => e.type === "won")) ev.push({ type: "won", seat: m.winner, points: m.vp?.[m.winner] });
        addFrame(gen, g, "end", m.winner ?? null, ev);
      },
    };
  }
  /** The worker's English log line as an event (the subset the commentary uses). */
  function parseLog(t, names) {
    if (!t) return null;
    const seat = (s) => names.indexOf(s);
    const res = (s) => EN_RES[s] || null;
    const hand = (s) => { const h = {}; String(s).split(/,\s*/).forEach((x) => { const m = /^(\d+) (\w+)$/.exec(x.trim()); if (m && res(m[2])) h[res(m[2])] = Number(m[1]); }); return h; };
    let m;
    if ((m = /^Turn \d+: (.+) rolled (\d+)\.$/.exec(t))) return { type: "rolled", seat: seat(m[1]), total: Number(m[2]) };
    if ((m = /^(.+?) collects? (.+)\.$/.exec(t))) return { type: "produced", seat: seat(m[1]), gain: hand(m[2]) };
    if ((m = /^(.+?) discards? (\d+) cards/.exec(t))) return { type: "discarded", seat: seat(m[1]), n: Number(m[2]) };
    if ((m = /^(.+?) moved (robber|the pirate)/.exec(t))) return { type: "robberMoved", seat: seat(m[1]), pirate: m[2] !== "robber" };
    if ((m = /^(.+?) stole 1 (\w+) from (.+)\.$/.exec(t))) return { type: "stole", seat: seat(m[1]), victim: seat(m[3]), res: res(m[2]) };
    if ((m = /^(.+?) traded (\d) (\w+) for 1 (\w+)\.$/.exec(t))) return { type: "bankTraded", seat: seat(m[1]), rate: Number(m[2]), give: res(m[3]), get: res(m[4]) };
    if ((m = /^(.+?) traded (.+) with (.+?) for (.+)\.$/.exec(t))) return { type: "traded", seat: seat(m[1]), partner: seat(m[3]), gave: hand(m[2]), got: hand(m[4]) };
    if ((m = /^(.+?) upgraded to a city\.$/.exec(t))) return { type: "built", seat: seat(m[1]), piece: "city", how: "paid" };
    if ((m = /^(.+?) built a (settlement|road|ship)\.$/.exec(t))) return { type: "built", seat: seat(m[1]), piece: m[2], how: "paid" };
    if ((m = /^(.+?) played Monopoly: \+(\d+) (\w+)\.$/.exec(t))) return { type: "devPlayed", seat: seat(m[1]), card: "monopoly", collected: Number(m[2]), res: res(m[3]) };
    if ((m = /^(.+?) played (Knight|Year of Plenty|Road Building)/.exec(t))) return { type: "devPlayed", seat: seat(m[1]), card: { Knight: "knight", "Year of Plenty": "yearOfPlenty", "Road Building": "roadBuilding" }[m[2]] };
    if ((m = /^(.+?) takes? (Longest road|Longest route|Largest army) \(\+2(?: from (.+))?\)\.$/.exec(t))) return { type: "award", award: /army/.test(m[2]) ? "largestArmy" : "longestRoad", seat: seat(m[1]), prev: m[3] ? seat(m[3]) : null };
    if ((m = /^(.+?) wins? with (\d+) points/.exec(t))) return { type: "won", seat: seat(m[1]), points: Number(m[2]) };
    return null;
  }

  // ── start / stop ──
  /** A new game in the theatre: its seats (keys), map, mode ("one": Watch bots play, "tourney": a tournament's game). */
  function fresh(keys, shape, mode) {
    W.keys = keys.slice();
    const seen = {};
    W.names = W.keys.map((k) => { const l = D.nmOf(String(k).split("@")[0]); seen[l] = (seen[l] || 0) + 1; return seen[l] > 1 ? `${l} ${seen[l]}` : l; });
    W.shape = shape || "island";
    Object.assign(W, { mode, frames: [], cur: -1, done: false, feed: [], winner: null, err: null, toEnd: false, thinking: null, swingAt: {}, endHidden: false, open: true });
    if (W.follow != null && W.follow >= W.keys.length) W.follow = null;
    W.playing = true;
    showTheatre(true);
    renderFeed(); renderFollow(); renderTour();
    $("#wtEnd").hidden = true; $("#wtInter").hidden = true; $("#wtFloat").innerHTML = ""; $("#wtDice").innerHTML = ""; $("#wtWin").innerHTML = "";
  }
  async function start(keys = null) {
    const st = D.st;
    stopRun();
    const gen = ++W.gen;
    const pick = (keys || st.wseats).slice(0, 4);
    const pool = quickPool();
    const used = new Set(pick.filter((k) => k !== "random"));
    const resolved = pick.map((k) => { if (k !== "random") return k; const free = pool.filter((x) => !used.has(x)); const c = (free.length ? free : pool)[Math.floor(Math.random() * (free.length ? free : pool).length)] || "intermediate"; used.add(c); return c; });
    TT.on = false;
    fresh(resolved.map((k) => (D.isCb(k) ? `${k}@${D.cbOf(k)?.v || 1}` : k)), st.wshape || "island", "one");
    W.follow = null;
    W.seed = Date.now() % 100000;
    renderSetup();
    D.onWatch?.(true);
    await spectator();
    if (gen !== W.gen) return;
    styleFrame();
    const strategies = W.keys.map(D.stratOf);
    try {
      if (strategies.some(D.isSlow) && D.masterAvailable()) await produceWorker(gen, strategies, W.seed);
      else await produceSim(gen, strategies, W.seed);
    } catch (e) { console.error("watch game failed", e); W.err = String(e?.message || e); }
    if (gen !== W.gen) return;
    W.done = true;
    renderCtl();
    if (W.playing && !W.timer) tick();
    if (W.toEnd) jump(W.frames.length - 1);
  }
  function stopRun() {
    W.gen += 1;
    clearTimeout(W.timer); W.timer = null;
    if (W.open && !W.done) { try { D.labGameCancel(); } catch (_) { /* none */ } }
    W.playing = false;
  }
  function close() {
    if (W.mode === "tourney") { tHide(); D.onTourHide?.(); return; }
    stopRun();
    W.open = false;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    showTheatre(false);
    D.onWatch?.(false);
    renderSetup();
  }

  // ── playback ──
  const beatMs = (f) => { const b = BEAT_MS[speed()] || 950; if (!f) return b; const quiet = !f.ev.some((e) => e.type !== "produced" && e.type !== "rolled" && !(e.type === "built" && e.piece === "road")); return f.kind === "setup" ? b * 1.6 : f.kind === "roll" ? b * 0.75 : quiet ? b * 0.55 : b; };
  function tick() {
    clearTimeout(W.timer); W.timer = null;
    if (!W.playing || !W.open) return;
    if (W.cur < W.frames.length - 1) { show(W.cur + 1); W.timer = setTimeout(tick, beatMs(W.frames[W.cur])); }
    else if (!W.done) W.timer = setTimeout(tick, 150);
    else { W.playing = false; renderCtl(); }
  }
  function play() {
    if (!W.open) return;
    if (W.done && W.cur >= W.frames.length - 1) { replay(); return; }
    W.playing = true; renderCtl(); tick();
  }
  function pause() { W.playing = false; clearTimeout(W.timer); W.timer = null; renderCtl(); }
  function step() { if (W.cur < W.frames.length - 1) show(W.cur + 1); renderCtl(); }
  function nextTurn() {
    const f0 = W.frames[W.cur];
    let i = W.cur + 1;
    while (i < W.frames.length - 1 && !(W.frames[i].kind === "roll" || W.frames[i].kind === "end" || (f0 && W.frames[i].turn !== f0.turn && W.frames[i].seat !== f0.seat))) i += 1;
    if (i < W.frames.length) jump(i);
  }
  function toEnd() {
    pause();
    if (W.done) jump(W.frames.length - 1); else { W.toEnd = true; renderCtl(); }
  }
  function jump(i) { if (i <= W.cur) return; show(i, true); renderCtl(); }
  function replay() {
    pause();
    W.feed = []; W.swingAt = {}; W.cur = -1; W.endHidden = false; $("#wtEnd").hidden = true;
    show(0, true); renderFeed();
    W.playing = true; renderCtl(); W.timer = setTimeout(tick, beatMs(W.frames[0]));
  }
  function setSpeed(v) { D.st.wspeed = Number(v); D.save(); renderCtl(); if (W.playing) { clearTimeout(W.timer); W.timer = setTimeout(tick, Math.min(beatMs(W.frames[W.cur]), 300)); } }

  /** Show beat `i` (jump: no floating labels or piece pops for what was skipped). */
  function show(i, jumped = false) {
    const prev = W.cur, f = W.frames[i];
    if (!f) return;
    for (let k = Math.max(0, prev + 1); k <= i; k += 1) notesOf(k).forEach((n) => W.feed.push(n));
    W.cur = i;
    const g = W.g;
    if (g) {
      try {
        g._watchShow(clone(f.state));
        W.colors = g.players.map((p) => p.color);
        if (!jumped && prev >= 0 && W.frames[prev]) pops(g, W.frames[prev].state, f.state);
      } catch (e) { console.warn("watch show", e); }
    }
    renderTop(f); renderWin(f); renderFeed(); renderFollow();
    if (!jumped) floats(f);
    if (f.kind === "end") endCard();
  }
  function pops(g, a, b) {
    const was = new Map(a.nodes.map((n) => [n.id, n.structure])), roads = new Set(a.edges.map((e) => e.id));
    const geo = g.geometry, now = Date.now();
    b.nodes.forEach((n) => { if (was.get(n.id) !== n.structure && geo.nodes[n.id]) g.placementAnims.push({ x: geo.nodes[n.id].x, y: geo.nodes[n.id].y, type: n.structure, startTime: now, color: g.players[n.owner]?.color }); });
    b.edges.forEach((e) => { if (!roads.has(e.id) && geo.edges[e.id]) { const [p, q] = geo.edges[e.id].nodes.map((x) => geo.nodes[x]); g.placementAnims.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, type: "road", startTime: now, color: g.players[e.owner]?.color }); } });
    if (g.placementAnims.length) g.requestBoardDraw?.();
  }

  // ── words ──
  function sayEvent(e) {
    const a = nm(e.seat);
    switch (e.type) {
      case "rolled": return e.total === 7 ? tx(`${a} rolls a 7! The robber is coming.`, `${a} gooit 7! De rover komt eraan.`) : e.total === 2 || e.total === 12 ? tx(`${a} rolls a rare ${e.total}.`, `${a} gooit een zeldzame ${e.total}.`) : null;
      case "produced": { const n = RKEYS.reduce((s, r) => s + (e.gain?.[r] || 0), 0); return n >= 4 ? tx(`Big roll for ${a}: +${n} cards (${hand(e.gain)}).`, `Grote worp voor ${a}: +${n} kaarten (${hand(e.gain)}).`) : null; }
      case "discarded": return tx(`${a} has to discard ${e.n} cards.`, `${a} moet ${e.n} kaarten afleggen.`);
      case "stole": return e.res ? tx(`${a} steals a ${resNm(e.res)} from ${nm(e.victim)}.`, `${a} steelt een ${resNm(e.res)} van ${nm(e.victim)}.`) : tx(`${a} steals from ${nm(e.victim)}.`, `${a} steelt van ${nm(e.victim)}.`);
      case "traded": return tx(`${a} trades ${hand(e.gave)} to ${nm(e.partner)} for ${hand(e.got)}.`, `${a} ruilt ${hand(e.gave)} met ${nm(e.partner)} voor ${hand(e.got)}.`);
      case "built": return e.piece === "city" ? tx(`${a} builds a city.`, `${a} bouwt een stad.`) : e.piece === "settlement" ? tx(`${a} builds a settlement.`, `${a} bouwt een dorp.`) : null;
      case "devPlayed": return e.card === "monopoly" ? tx(`${a} plays Monopoly and grabs ${e.collected} ${resNm(e.res)}!`, `${a} speelt Monopolie en pakt ${e.collected} ${resNm(e.res)}!`)
        : e.card === "yearOfPlenty" ? tx(`${a} plays Year of Plenty.`, `${a} speelt Uitvinding.`) : e.card === "roadBuilding" ? tx(`${a} plays Road Building.`, `${a} speelt Stratenbouw.`) : e.card === "knight" ? tx(`${a} plays a Knight.`, `${a} speelt een Ridder.`) : null;
      case "award": { if (e.seat == null || e.seat < 0) return null; const road = e.award === "longestRoad"; const t = road ? tx("Longest Road", "de Langste handelsroute") : tx("Largest Army", "de Grootste riddermacht");
        return e.prev != null && e.prev >= 0 ? tx(`${a} takes ${t} from ${nm(e.prev)}!`, `${a} pakt ${t} af van ${nm(e.prev)}!`) : tx(`${a} takes ${t}.`, `${a} pakt ${t}.`); }
      case "islandReached": return tx(`${a} reaches a new island: +2 points.`, `${a} bereikt een nieuw eiland: +2 punten.`);
      case "won": return tx(`${a} wins with ${e.points} points!`, `${a} wint met ${e.points} punten!`);
      default: return null;
    }
  }
  /** The commentary lines of beat k: its events, a new leader, a swing of the win chance of 20 points or more. */
  function notesOf(k, swingAt = W.swingAt) {
    const f = W.frames[k], out = [];
    if (!f) return out;
    const add = (seat, text, cls = "") => { if (text) out.push({ seat, text, turn: f.turn, cls, k }); };
    if (f.kind === "join") add(null, tx(`Joining game ${TT.info?.game ?? ""} at turn ${f.turn}.`, `We kijken mee met potje ${TT.info?.game ?? ""} vanaf beurt ${f.turn}.`));
    if (f.kind === "setup") add(null, tx(`The bots have placed their first pieces on ${D.nmShape(W.shape)}. Here we go!`, `De bots hebben hun eerste stukken gezet op ${D.nmShape(W.shape)}. Daar gaan we!`));
    f.ev.forEach((e) => add(e.seat, sayEvent(e), e.type === "won" ? "win" : e.type === "award" || (e.type === "devPlayed" && e.card === "monopoly") || (e.type === "rolled" && e.total === 7) ? "hot" : ""));
    const p = W.frames[k - 1];
    if (p && f.kind !== "end") {
      const lead = (vp) => { const m = Math.max(...vp); return vp.filter((x) => x === m).length === 1 ? vp.indexOf(m) : -1; };
      const a = lead(p.vp), b = lead(f.vp);
      if (b >= 0 && b !== a && f.vp[b] >= 4) add(b, tx(`${nm(b)} takes the lead with ${f.vp[b]} points.`, `${nm(b)} neemt de leiding met ${f.vp[b]} punten.`));
    }
    if (f.wp && f.kind !== "end") {
      const back = W.frames[Math.max(0, k - 8)];
      if (back?.wp) f.wp.forEach((x, s) => {
        const d = x - back.wp[s];
        if (Math.abs(d) < 0.2 || (swingAt[s] != null && k - swingAt[s] < 8)) return;
        swingAt[s] = k;
        add(s, d > 0 ? tx(`Comeback! ${nm(s)}'s win chance jumps from ${pc(back.wp[s])} to ${pc(x)}.`, `Comeback! De winkans van ${nm(s)} springt van ${pc(back.wp[s])} naar ${pc(x)}.`)
          : tx(`${nm(s)}'s win chance drops from ${pc(back.wp[s])} to ${pc(x)}.`, `De winkans van ${nm(s)} zakt van ${pc(back.wp[s])} naar ${pc(x)}.`), "swing");
      });
    }
    return out;
  }
  function floatOf(e) {
    const a = nm(e.seat);
    const one = (h) => RKEYS.filter((r) => h?.[r]).map((r) => `${h[r]} ${resNm(r)}`).join(" + ");
    switch (e.type) {
      case "bankTraded": return tx(`${a} trades ${e.rate} ${resNm(e.give)} → 1 ${resNm(e.get)} ${e.rate < 4 ? "at a harbour" : "with the bank"}`, `${a} ruilt ${e.rate} ${resNm(e.give)} → 1 ${resNm(e.get)} ${e.rate < 4 ? "via een haven" : "met de bank"}`);
      case "traded": return tx(`${a} trades ${one(e.gave)} → ${one(e.got)} with ${nm(e.partner)}`, `${a} ruilt ${one(e.gave)} → ${one(e.got)} met ${nm(e.partner)}`);
      case "stole": return tx(`${a} steals from ${nm(e.victim)}`, `${a} steelt van ${nm(e.victim)}`);
      case "built": return e.piece === "city" ? tx(`${a}: + city`, `${a}: + stad`) : e.piece === "settlement" ? tx(`${a}: + settlement`, `${a}: + dorp`) : null;
      case "devPlayed": return e.card === "monopoly" ? tx(`${a}: Monopoly! +${e.collected} ${resNm(e.res)}`, `${a}: Monopolie! +${e.collected} ${resNm(e.res)}`) : null;
      case "discarded": return tx(`${a} discards ${e.n}`, `${a} legt ${e.n} af`);
      default: return null;
    }
  }
  function floats(f) {
    const box = $("#wtFloat");
    if (!box) return;
    const items = f.ev.map((e) => [e.seat, floatOf(e)]).filter((x) => x[1]).slice(0, 3);
    const life = Math.max(1100, Math.min(2600, beatMs(f) * 1.6));
    items.forEach(([s, t], i) => {
      const el = document.createElement("div");
      el.className = "wt-fx"; el.style.setProperty("--seat", col(s)); el.style.animationDuration = `${life}ms`; el.style.animationDelay = `${i * 140}ms`;
      el.textContent = t;
      box.appendChild(el);
      setTimeout(() => el.remove(), life + i * 140 + 60);
    });
    while (box.children.length > 5) box.firstChild.remove();
  }

  // ── the parts of the screen ──
  function renderTop(f) {
    const who = f.kind === "join" ? `${tx("Turn", "Beurt")} ${f.turn}` : f.kind === "end" ? (f.winner != null ? tx(`${nm(f.winner)} wins!`, `${nm(f.winner)} wint!`) : tx("Game over", "Einde")) : f.kind === "setup" ? tx("Set-up done", "Opbouw klaar") : `${tx("Turn", "Beurt")} ${f.turn} · ${nm(f.seat)}`;
    $("#wtHead").textContent = who;
    $("#wtHead").style.setProperty("--seat", f.seat != null ? col(f.seat) : "transparent");
    const roll = f.ev.find((e) => e.type === "rolled");
    const dz = $("#wtDice");
    if (roll && f.kind !== "end") {
      const d1 = roll.d1 || Math.min(6, Math.max(1, Math.ceil(roll.total / 2))), d2 = roll.d2 || roll.total - d1;
      dz.innerHTML = `<span class="wt-d">${die(d1)}</span><span class="wt-d">${die(d2)}</span><b class="${roll.total === 7 ? "seven" : ""}">${roll.total}</b>`;
      dz.classList.remove("roll"); void dz.offsetWidth; dz.classList.add("roll");
      dz.setAttribute("aria-label", tx(`rolled ${roll.total}`, `gooide ${roll.total}`));
    }
  }
  function renderSub() {
    const sub = $("#wtSub");
    if (!sub) return;
    const sp = SPEEDS.find(([v]) => v === speed())?.[1] || "1×";
    const t = W.err ? W.err : W.thinking != null && !W.done && W.cur >= W.frames.length - 1 ? tx(`${nm(W.thinking)} is thinking…`, `${nm(W.thinking)} denkt na…`)
      : W.toEnd && !W.done ? tx("Playing to the end…", "Speelt door tot het einde…") : `${D.nmShape(W.shape)} · ${sp}${W.playing ? "" : ` · ${tx("paused", "gepauzeerd")}`}`;
    sub.textContent = t;
  }
  function renderWin(f) {
    const el = $("#wtWin");
    if (!f.wp) { el.innerHTML = ""; el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = f.wp.map((x, s) => `<span style="--seat:${col(s)};flex-grow:${Math.max(0.0001, x)}" title="${esc(nm(s))} ${pc(x)}">${x >= 0.11 ? `<b>${pc(x)}</b>` : ""}</span>`).join("");
    el.setAttribute("aria-label", f.wp.map((x, s) => `${nm(s)} ${pc(x)}`).join(", "));
  }
  function renderCtl() {
    if (!$("#wtPlay")) return;
    const end = W.done && W.cur >= W.frames.length - 1;
    $("#wtPlay").innerHTML = W.playing ? ICON.pause : ICON.play;
    $("#wtPlay").setAttribute("aria-label", W.playing ? tx("Pause", "Pauze") : end ? tx("Watch again", "Opnieuw kijken") : tx("Play", "Afspelen"));
    $("#wtPlay").setAttribute("aria-pressed", String(W.playing));
    $("#wtStep").disabled = W.cur >= W.frames.length - 1;
    $("#wtTurn").disabled = W.cur >= W.frames.length - 1;
    $("#wtToEnd").disabled = end;
    D.seg($("#wtSpeed"), SPEEDS.map(([v, l]) => [String(v), l]), String(speed()), "sp", setSpeed);
    const wait = $("#wtWait");
    const waiting = !W.done && W.cur >= W.frames.length - 1 && (W.playing || W.toEnd) && W.frames.length > 0 && W.thinking != null;
    wait.hidden = !(W.cur < 0 || waiting);
    wait.textContent = W.cur < 0 ? tx("Setting up the board…", "Het bord wordt klaargezet…") : W.thinking != null ? tx(`${nm(W.thinking)} is thinking…`, `${nm(W.thinking)} denkt na…`) : "";
    renderSub();
  }
  function renderFeed() {
    const list = $("#wtFeedList"), last = $("#wtFeedLast"), T = $("#wtFeedT");
    if (!list) return;
    const F = W.feed;
    const item = (n) => `<li class="wt-it ${n.cls}" style="--seat:${n.seat != null && n.seat >= 0 ? col(n.seat) : "var(--ink-soft)"}"><i></i><span>${esc(n.text)}</span><small>${n.turn ? `${tx("T", "B")}${n.turn}` : ""}</small></li>`;
    const top = F[F.length - 1];
    last.innerHTML = top ? `<i style="background:${top.seat != null && top.seat >= 0 ? col(top.seat) : "var(--ink-soft)"}"></i>${esc(top.text)}` : `<span class="wt-mut">${tx("Commentary", "Commentaar")}</span>`;
    T.setAttribute("aria-expanded", String(W.feedOpen));
    T.setAttribute("aria-label", W.feedOpen ? tx("Hide the commentary", "Commentaar verbergen") : tx("Show the commentary", "Commentaar tonen"));
    $("#wtFeed").classList.toggle("open", W.feedOpen);
    list.innerHTML = W.feedOpen ? F.slice(-40).reverse().map(item).join("") : "";
  }
  function follow(s) {
    W.follow = W.follow === s || s == null || s < 0 ? null : s;
    styleFrame(); renderFollow();
  }
  function renderFollow() {
    const el = $("#wtFollow");
    if (!el) return;
    const f = W.frames[W.cur];
    if (W.follow == null || !f) { el.hidden = true; el.innerHTML = ""; return; }
    const s = W.follow, P = f.state.players[s];
    if (!P) { el.hidden = true; return; }
    let aim = "";
    try {
      const g = W.g, plan = g && g.players[s] && !g.winner ? g._aiPlan(g.players[s]) : null, goal = plan?.goals?.[0];
      if (goal && f.kind !== "end") { const lab = goal.label || ""; const base = lab.replace(/ \(.*$/, ""); const t = isNl() ? (GOAL_NL[base] || base) + lab.slice(base.length).replace("road", "weg").replace("roads", "wegen") : lab;
        aim = `${tx("aiming for", "mikt op")} <b>${esc(t)}</b>${goal.eta != null && Number.isFinite(goal.eta) ? ` · ${goal.eta <= 0 ? tx("now", "nu") : `~${Math.round(goal.eta)} ${tx(Math.round(goal.eta) === 1 ? "turn" : "turns", Math.round(goal.eta) === 1 ? "beurt" : "beurten")}`}` : ""}`; }
    } catch (_) { aim = ""; }
    const cards = RKEYS.map((r) => `<span class="wt-rc" title="${esc(resNm(r))}"><img src="${RES_ICON_URL[r]}" alt="${esc(resNm(r))}" width="18" height="18"><b>${P.resources?.[r] || 0}</b></span>`).join("");
    const dev = DEV.map(([k, en, nl]) => [k, (P.devCards?.[k] || 0) + (P.newDevCards?.[k] || 0), tx(en, nl)]).filter((x) => x[1] > 0).map(([, n, l]) => `<span class="wt-dc">${n}× ${esc(l)}</span>`).join("");
    el.hidden = false;
    el.style.setProperty("--seat", col(s));
    el.innerHTML = `<div class="wt-fhd">${ICON.eye}<b>${esc(nm(s))}</b><span class="wt-mut">${P.victoryPoints} ${tx("points", "punten")}</span><span class="wt-aim">${aim}</span><button type="button" class="wt-x" id="wtUnfollow" aria-label="${tx("Stop following", "Niet meer volgen")}">${ICON.close}</button></div>
      <div class="wt-hand">${cards}${dev || `<span class="wt-mut">${tx("no development cards", "geen ontwikkelingskaarten")}</span>`}</div>`;
    $("#wtUnfollow").addEventListener("click", () => follow(null));
  }
  function graph() {
    const F = W.frames.filter((f) => f.wp);
    if (F.length < 2) return "";
    const w = 320, h = 92, n = F.length - 1;
    const lines = F[0].wp.map((_, s) => `<polyline fill="none" stroke="${col(s)}" stroke-width="${s === W.winner ? 2.6 : 1.6}" stroke-linejoin="round" points="${F.map((f, i) => `${((i / n) * w).toFixed(1)},${(h - 4 - f.wp[s] * (h - 8)).toFixed(1)}`).join(" ")}"/>`).join("");
    return `<figure class="wt-graph"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${tx("Win chance over the game", "Winkans tijdens het potje")}"><line x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}" class="wt-g50"/>${lines}</svg><figcaption>${tx("Win chance over the game", "Winkans tijdens het potje")}</figcaption></figure>`;
  }
  function endCard() {
    const f = W.frames[W.frames.length - 1];
    if (!f || !W.done || W.cur < W.frames.length - 1) return;
    W.winner = f.winner;
    if (W.mode === "tourney") { pause(); return; } // a tournament's game ends in the interstitial (tAfter)
    pause();
    const el = $("#wtEnd");
    const P = f.state.players;
    const rows = P.map((p, s) => ({ s, vp: f.vp[s] ?? p.victoryPoints, c: p.cities.length, t: p.settlements.length, lr: f.state.longestRoadHolder === s, la: f.state.largestArmyHolder === s })).sort((a, b) => b.vp - a.vp);
    const lr = W.g?.longestRoadHolder, la = W.g?.largestArmyHolder;
    const turns = f.turn;
    const conf = Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 5) * 0.12}s;--c:${col(i % 4)}"></i>`).join("");
    el.innerHTML = `<div class="wt-conf" aria-hidden="true">${f.winner != null ? conf : ""}</div><div class="wt-ecard" role="status">
      <div class="wt-ewin" style="--seat:${f.winner != null ? col(f.winner) : "var(--ink-soft)"}">${f.winner != null ? D.emblem(W.keys[f.winner].split("@")[0], 46) : ""}<div><b>${f.winner != null ? esc(tx(`${nm(f.winner)} wins!`, `${nm(f.winner)} wint!`)) : tx("No winner", "Geen winnaar")}</b><span class="wt-mut">${tx(`after ${turns} turns`, `na ${turns} beurten`)}</span></div><button type="button" class="wt-x" id="wtEndHide" aria-label="${tx("Show the board", "Toon het bord")}">${ICON.chev}</button></div>
      <ol class="wt-scores">${rows.map((r) => `<li style="--seat:${col(r.s)}"${r.s === f.winner ? ` class="won"` : ""}><i></i><span class="nm">${esc(nm(r.s))}</span><span class="wt-mut">${r.t}× ${tx("settl.", "dorp")} · ${r.c}× ${tx("city", "stad")}${lr === r.s ? ` · ${tx("Road", "Route")}` : ""}${la === r.s ? ` · ${tx("Army", "Leger")}` : ""}</span><b>${r.vp}</b></li>`).join("")}</ol>
      ${graph()}
      <div class="wt-ebtns"><button type="button" class="lb-btn primary" id="wtRematch">${tx("Rematch", "Revanche")}</button><button type="button" class="lb-btn" id="wtNewLine">${tx("New random line-up", "Nieuwe willekeurige opstelling")}</button><button type="button" class="lb-btn" id="wtAgain">${tx("Watch again", "Opnieuw kijken")}</button></div></div>`;
    el.hidden = W.endHidden;
    el.classList.remove("hide");
    $("#wtEndHide").addEventListener("click", () => { W.endHidden = true; el.hidden = true; });
    $("#wtRematch").addEventListener("click", () => start(W.keys.map((k) => k.split("@")[0])));
    $("#wtNewLine").addEventListener("click", () => { D.st.wseats = randomLineup(); D.save(); start(); });
    $("#wtAgain").addEventListener("click", replay);
    renderCtl();
  }

  // ── following a tournament live: each game of the run in the theatre, the standings strip, an interstitial between games, highlights ──
  const stLine = () => TT.info?.standLine?.() || "";
  function renderTour() {
    const el = $("#wtTour");
    if (!el) return;
    el.hidden = W.mode !== "tourney";
    if (el.hidden) { $("#wtHi").hidden = true; return; }
    $("#wtTourT").textContent = stLine();
    $("#wtHiBtn").textContent = tx("Highlights", "Hoogtepunten");
    $("#wtNextG").textContent = tx("Next game", "Volgend potje");
    renderHi();
  }
  function renderHi() {
    const el = $("#wtHi");
    if (!el) return;
    el.hidden = !(TT.hiOpen && W.mode === "tourney");
    $("#wtHiBtn")?.setAttribute("aria-pressed", String(!el.hidden));
    if (el.hidden) return;
    const L = TT.hi.slice().reverse();
    el.innerHTML = `<div class="wt-ecard"><div class="wt-ewin"><div><b>${tx("Highlights", "Hoogtepunten")}</b><span class="wt-mut">${tx("the notable moments of each game", "de opvallende momenten van elk potje")}</span></div><button type="button" class="wt-x" id="wtHiX" aria-label="${tx("Close", "Sluiten")}">${ICON.close}</button></div>
      ${L.length ? L.map((h) => `<section class="wt-hg"><h3>${esc(h.title)}</h3><ol class="wt-fl2 wt-open">${h.notes.map((n) => `<li class="wt-it ${n.cls}" style="--seat:${n.col}"><i></i><span>${esc(n.text)}</span><small>${n.turn ? `${tx("T", "B")}${n.turn}` : ""}</small></li>`).join("")}</ol></section>`).join("")
        : `<p class="wt-mut">${tx("The highlights of each game show here when it ends.", "De hoogtepunten van elk potje staan hier zodra het klaar is.")}</p>`}</div>`;
    $("#wtHiX").addEventListener("click", () => { TT.hiOpen = false; renderHi(); });
  }
  /** Open the theatre on the running tournament (its next game, or the current one from where it is). */
  async function tOpen() {
    TT.on = true;
    W.mode = "tourney";
    W.open = true;
    showTheatre(true);
    renderTour();
    if (!W.frames.length) { $("#wtWait").hidden = false; $("#wtWait").textContent = tx("The next game starts in a moment…", "Het volgende potje begint zo…"); }
    await spectator();
  }
  /** Stop watching (the run goes on, Instant). */
  function tHide() {
    TT.on = false; TT.hiOpen = false;
    W.gen += 1; clearTimeout(W.timer); W.timer = null; W.playing = false; W.open = false;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    showTheatre(false);
  }
  /** A tournament game starts in the theatre: info { keys, game, n, shape, standLine(), standRows(), alive() }. */
  async function tBegin(info) {
    TT.info = info; TT.skip = false;
    const gen = ++W.gen;
    clearTimeout(W.timer); W.timer = null;
    fresh(info.keys, info.shape, "tourney");
    await spectator();
    return gen;
  }
  /** One fast tournament game, played to its end in `g` (started by the run) and shown. Same result as Instant. */
  async function tGame(g, info) {
    const gen = await tBegin(info);
    const r = await driveSim(gen, g, info.alive);
    return { ...r, tgen: gen }; // the run counts it, then calls tAfter (the standings include this game)
  }
  /** Wait until the game was shown to its end (or skipped / hidden / stopped), keep its highlights, then the result and the standings for ~3 s. */
  async function tAfter(gen, winner) {
    const alive = () => TT.on && TT.info?.alive?.() !== false;
    if (gen === W.gen) { W.done = true; renderCtl(); if (W.toEnd) jump(W.frames.length - 1); else if (W.playing && !W.timer) tick(); }
    while (gen === W.gen && alive() && !TT.skip && !(W.done && W.cur >= W.frames.length - 1)) await sleep(100);
    if (gen === W.gen && W.frames.length) {
      const sw = {}, notes = [];
      W.frames.forEach((_, k) => notesOf(k, sw).forEach((n) => { if (n.cls) notes.push({ ...n, col: n.seat != null && n.seat >= 0 ? col(n.seat) : "var(--ink-soft)" }); }));
      const f = W.frames[W.frames.length - 1];
      TT.hi.push({ title: `${tx("Game", "Potje")} ${TT.info.game} · ${winner != null ? tx(`${nm(winner)} wins`, `${nm(winner)} wint`) : tx("no winner", "geen winnaar")} (${f.vp.join("–")})`, notes: notes.slice(0, 12) });
      if (TT.hi.length > 30) TT.hi.shift();
    }
    renderTour();
    if (!alive() || gen !== W.gen) { TT.skip = false; return; }
    pause();
    const el = $("#wtInter");
    const rows = TT.info.standRows?.() || [];
    const f = W.frames[W.frames.length - 1];
    let left = 3;
    const last = TT.info.game >= TT.info.n;
    const draw = () => {
      el.innerHTML = `<div class="wt-ecard"><div class="wt-ewin" style="--seat:${winner != null ? col(winner) : "var(--ink-soft)"}">${winner != null ? D.emblem(String(W.keys[winner]).split("@")[0], 40) : ""}<div><b>${tx(`Game ${TT.info.game}`, `Potje ${TT.info.game}`)}: ${esc(winner != null ? tx(`${nm(winner)} wins`, `${nm(winner)} wint`) : tx("no winner", "geen winnaar"))}</b><span class="wt-mut">${f ? f.vp.map((v, s) => `${esc(nm(s))} ${v}`).join(" · ") : ""}</span></div></div>
        <ol class="wt-scores">${rows.slice(0, 6).map((r, i) => `<li${i === 0 && r.wins ? ` class="won" style="--seat:var(--accent)"` : ""}><span class="nm">${i + 1}. ${esc(r.name)}</span><span class="wt-mut">${tx(`${r.wins} of ${r.games} ${r.games === 1 ? "game" : "games"}`, `${r.wins} van ${r.games} ${r.games === 1 ? "potje" : "potjes"}`)}</span><b>${r.wins}</b></li>`).join("")}</ol>
        <p class="wt-mut wt-c">${esc(stLine())}</p>
        <div class="wt-ebtns"><button type="button" class="lb-btn primary" id="wtInterGo">${last ? tx("See the result", "Bekijk de uitslag") : tx(`Next game in ${left} s · Skip`, `Volgend potje over ${left} s · Overslaan`)}</button></div></div>`;
      $("#wtInterGo").addEventListener("click", () => { TT.skip = true; });
    };
    TT.skip = false;
    draw(); el.hidden = false;
    const t0 = performance.now();
    while (alive() && gen === W.gen && !TT.skip && performance.now() - t0 < 3000) { await sleep(100); const l = Math.max(1, 3 - Math.floor((performance.now() - t0) / 1000)); if (l !== left) { left = l; draw(); } }
    el.hidden = true; TT.skip = false;
    if (last && alive()) { tHide(); D.onTourHide?.(true); }
  }
  /** Skip the rest of this game (it is played to its end anyway: the run needs its result). */
  function skipGame() { TT.skip = true; pause(); }

  return {
    tOpen, tHide, tBegin, tGame, tAfter, streamer, skipGame, T: TT, tOn: () => TT.on,
    W, renderSetup, start, close, play, pause, step, nextTurn, toEnd, setSpeed, follow, replay, stop: () => { if (W.open) close(); },
    busy: () => W.open && !W.done,
  };
}
