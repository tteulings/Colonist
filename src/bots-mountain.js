// w74 THE MOUNTAIN: the Bots page's Classic strength view. The bots as a climb, strongest on top, each with its honest win rate against
// 3 Hard bots (public information only, 2.0.74, Dec 2026) and its 95% range, your own score against that bot level next to it, and the
// hard numbers (n, range, rating ±, the duels) behind one fold. Bots that are statistically level share the summit.
// Numbers: src/bot-stats.js (VS_EXPERTS, DUELS, RATING, level()). Every number on the page is a tagged fact (post-facts.js), so the
// facts audit can read it back. Your score: review/analysis-facts.js youVsLevels (games where every bot at the table was that level).
import { VS_EXPERTS, DUELS, RATING, HONEST, level } from "./bot-stats.js";
import { BOT_PROFILES as P, profileMini } from "./bot-profiles.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const MAXV = 80; // the bar runs 0..80 wins out of 100
const sc = (v) => Math.max(0, Math.min(100, (v / MAXV) * 100));
const duelOf = (a, b) => DUELS[`${a}-${b}`] || DUELS[`${b}-${a}`];
import { YOU_MIN } from "./bots-page.js";
const CHEV = `<svg viewBox="0 0 20 20" class="px-mt-chev" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const FLAG = `<svg class="px-mt-art" viewBox="0 0 120 44" aria-hidden="true"><path class="m2" d="M0 44 L30 22 L44 30 L70 6 L96 26 L120 14 V44Z"/><path class="m1" d="M0 44 L38 18 L56 28 L70 6 L84 20 L120 44Z"/><path class="sn" d="M62 13 L70 6 L78 14 L73 12 L70 15 L66 12Z"/><path class="fl" d="M70 6 V-4 M70 -4 L80 -1 L70 2"/></svg>`;

/** The keys: the climb (honest figure against 3 Hard bots, strongest first), the base camp (the Hard bot, 25 by construction) and the
 *  foothills (every other bot with a rating, by rating). groups: the summit and the camps, a group = bots that are level with its first. */
export function mountain(keys) {
  const climb = keys.filter((k) => VS_EXPERTS[k]?.honest).sort((a, b) => VS_EXPERTS[b].v - VS_EXPERTS[a].v);
  const groups = [];
  climb.forEach((k) => { const g = groups[groups.length - 1]; if (g && level(g[0], k)) g.push(k); else groups.push([k]); });
  // a shared rank: the winner of their duel stands first (Grandmaster 75, Super Expert+ 73)
  groups.forEach((g) => { if (g.length === 2) { const d = duelOf(g[0], g[1]); if (d && d.kx !== d.ky) g.sort((a, b) => (b === (d.kx > d.ky ? d.x : d.y)) - (a === (d.kx > d.ky ? d.x : d.y))); } });
  const base = keys.includes("expert") && VS_EXPERTS.expert ? "expert" : null;
  const foot = keys.filter((k) => !climb.includes(k) && k !== base && RATING[k]).sort((a, b) => RATING[b].v - RATING[a].v);
  return { climb, groups, base, foot };
}

/** Register the mountain's numbers in the bots fact store X (botsFacts). */
export function mountainFacts(X, M) {
  M.climb.forEach((k) => { const e = VS_EXPERTS[k]; X.put(`mt.v.${k}`, "-", "wc", e.v, "fact.botVsHard", "bots", 1); X.put(`mt.lo.${k}`, "-", "wc", Math.round(e.lo), "fact.botVsHard", "bots"); X.put(`mt.hi.${k}`, "-", "wc", Math.round(e.hi), "fact.botVsHard", "bots");
    X.put(`mt.lo1.${k}`, "-", "wc", e.lo, "fact.botVsHard", "bots", 1); X.put(`mt.hi1.${k}`, "-", "wc", e.hi, "fact.botVsHard", "bots", 1); X.put(`mt.n.${k}`, "-", "count", e.n, "fact.botVsHard", "bots"); X.put(`mt.k.${k}`, "-", "count", e.k, "fact.botVsHard", "bots"); });
  X.put("mt.conf", "-", "wc", 95, "fact.source", "constant"); X.put("mt.anchor", "-", "count", 1000, "fact.source", "constant"); X.put("mt.elo", "-", "count", 400, "fact.source", "constant"); X.put("mt.odds", "-", "count", 10, "fact.source", "constant");
  X.put("mt.fair", "-", "wc", 25, "fact.fair", "constant"); X.put("mt.per", "-", "count", 100, "fact.source", "constant"); X.put("mt.ymin", "-", "count", YOU_MIN, "fact.lim", "constant");
  X.put("mt.year", "-", "count", +HONEST.date.slice(0, 4), "fact.source", "constant");
  if (M.base) X.put(`mt.v.${M.base}`, "-", "wc", VS_EXPERTS[M.base].v, "fact.botVsHard", "bots");
  [...M.climb, M.base, ...M.foot].filter((k) => k && RATING[k]).forEach((k) => { X.put(`mt.rt.${k}`, "-", "count", RATING[k].v, "fact.botRating", "bots"); X.put(`mt.rtci.${k}`, "-", "count", RATING[k].ci, "fact.botRating", "bots"); });
  Object.entries(DUELS).forEach(([id, d]) => { X.put(`du.kx.${id}`, "-", "count", d.kx, "fact.duel", "bots"); X.put(`du.ky.${id}`, "-", "count", d.ky, "fact.duel", "bots"); X.put(`du.n.${id}`, "-", "count", d.n, "fact.duel", "bots"); X.put(`du.r.${id}`, "-", "count", d.n - d.kx - d.ky, "fact.duel", "bots");
    X.put(`du.xv.${id}`, "-", "wc", d.xv, "fact.duel", "bots", 1); X.put(`du.yv.${id}`, "-", "wc", d.yv, "fact.duel", "bots", 1); X.put(`du.d.${id}`, "-", "pp", d.diff, "fact.duel", "bots", 1); X.put(`du.dci.${id}`, "-", "count", d.diffci, "fact.duel", "bots", 1); });
  return X;
}

/** Your score against one bot level: "You vs this bot: won 1 of 3 (even share 25%)", and under YOU_MIN games "too few games to tell". */
const you = (X, lv, k) => {
  const r = lv[k];
  if (!r || !r.n) return `<span class="px-mt-you none">You vs this bot: no games yet</span>`;
  return `<span class="px-mt-you">${X.ph("You vs this bot: won {n} of {n2} (even share {x})", { n: [`vs.${k}.won`], n2: [`vs.${k}.n`], x: ["mt.fair"] })}${r.n < YOU_MIN ? `<span class="px-mt-few">too few games to tell</span>` : ""}</span>`;
};
const name = (k) => esc(P[k]?.label || k);
const em = (k) => `<span class="bpg-em">${profileMini(k, 28)}</span>`;
const range = (X, k) => X.ph("likely {n}–{x}", { n: [`mt.lo.${k}`, { bare: true }], x: [`mt.hi.${k}`] });

/** One bot on the climb: name, value, the bar (fair share tick, 95% range, the point) and your score. The first bar carries the legend:
 *  "25% = chance" under the tick and "likely 54–68%" by the line. */
function climbRow(X, lv, k, rk, first) {
  const e = VS_EXPERTS[k];
  const leg = first ? `<span class="px-mt-leg"><span class="px-mt-tk" style="margin-left:calc(${sc(25)}% - 1px)">${X.ph("{x} = chance", { x: ["mt.fair"] })}</span><span class="px-mt-ci">${range(X, k)}</span></span>` : "";
  return `<button type="button" class="px-mt-row${first ? " first" : ""}" data-open="${k}"><span class="rk" aria-hidden="true">${rk}</span>${em(k)}
    <span class="nm"><b>${name(k)}</b></span><b class="v">${X.n(`mt.v.${k}`)}</b>
    <span class="wh"><i class="fair" style="left:${sc(25)}%"></i><i class="ci" style="left:${sc(e.lo)}%;width:${sc(e.hi) - sc(e.lo)}%"></i><i class="pt" style="left:${sc(e.v)}%"></i></span>${leg}
    <span class="px-mt-sub">${first ? "" : `<span class="px-mt-ci">${range(X, k)}</span>`}${you(X, lv, k)}</span></button>`;
}

/** The whole Classic strength view. X: the bots fact store; levels: youVsLevels(...); keys: the page's bot keys. */
export function mountainHtml(X, levels, keys) {
  const M = mountain(keys);
  mountainFacts(X, M);
  const lv = Object.fromEntries((levels || []).map((r) => [r.level, r]));
  let rk = 0, first = true;
  const camps = M.groups.map((g, gi) => {
    const r0 = rk + 1; rk += g.length;
    const rows = g.map((k) => { const h = climbRow(X, lv, k, g.length > 1 ? `${r0}=` : r0, first); first = false; return h; }).join("");
    if (g.length < 2) return `<div class="px-mt-camp${gi === 0 ? " top" : ""}">${rows}</div>`;
    const d = duelOf(g[0], g[1]), id = d ? `${d.x}-${d.y}` : "", wx = d && d.kx >= d.ky;
    const why = d ? `<p class="px-mt-lv">${X.ph("{x} and {y} are statistically level. {z} stands first: it won their duel {n} to {n2}. The two Hard bots won the other {n4} of {n3} games.", { x: name(g[0]), y: name(g[1]), z: name(g[0]), n: [`du.${wx ? "kx" : "ky"}.${id}`], n2: [`du.${wx ? "ky" : "kx"}.${id}`], n3: [`du.n.${id}`], n4: [`du.r.${id}`] })}</p>` : "";
    return `<div class="px-mt-camp${gi === 0 ? " top" : ""} level"><span class="px-mt-pill">${gi === 0 ? "Shared summit: statistically level" : "Statistically level"}</span>${rows}${why}</div>`;
  }).join("");
  const base = M.base ? `<div class="px-mt-camp base"><button type="button" class="px-mt-row" data-open="${M.base}"><span class="rk" aria-hidden="true">${++rk}</span>${em(M.base)}
    <span class="nm"><b>${name(M.base)}</b></span><b class="v">${X.n(`mt.v.${M.base}`)}</b>
    <span class="wh"><i class="fair" style="left:${sc(25)}%"></i><i class="pt" style="left:${sc(25)}%"></i></span>
    <span class="px-mt-sub"><span class="px-mt-ci">Base camp: an even share</span>${you(X, lv, M.base)}</span></button></div>` : "";
  const foot = M.foot.length ? `<div class="px-mt-foot"><p class="px-mt-fh">Below the base camp: by rating</p>${M.foot.map((k) => `<button type="button" class="px-mt-low" data-open="${k}">${em(k)}<span class="nm"><b>${name(k)}</b>${you(X, lv, k)}</span></button>`).join("")}</div>` : "";
  return `<section class="px-card rv-card px-mt"><div class="px-mt-hd">${FLAG}<div class="rv-gt"><b>The mountain</b><small>${X.ph("wins per {n} games against three Hard bots", { n: ["mt.per"] })}</small></div></div>
    <p class="px-mt-hon">Honestly measured: the bots see only what you see.</p>
    <div class="px-mt-climb">${camps}${base}</div>${foot}
    ${numbersHtml(X, M)}</section>`;
}

/** The hard numbers, folded: per bot (win rate, 95% range, games, rating ±) and the duels (wins, games, the gap per swapped pair ±). */
function numbersHtml(X, M) {
  const all = [...M.groups.flat(), ...(M.base ? [M.base] : []), ...M.foot]; // the cards' order: a shared rank by its duel
  const rt = (k) => (!RATING[k] ? "–" : k === "intermediate" ? X.ph("{n} (anchor)", { n: [`mt.rt.${k}`] }) : X.ph("{n} ±{n2}", { n: [`mt.rt.${k}`], n2: [`mt.rtci.${k}`] }));
  const row = (k) => { const e = VS_EXPERTS[k], h = e?.honest;
    return `<tr><th scope="row">${name(k)}</th><td>${h || k === M.base ? X.n(`mt.v.${k}`) : "–"}</td><td>${h ? X.ph("{n}–{n2}", { n: [`mt.lo1.${k}`, { bare: true }], n2: [`mt.hi1.${k}`, { bare: true }] }) : "–"}</td><td${k === "intermediate" ? ' class="px-mt-anc"' : ""}>${rt(k)}</td></tr>`; };
  const duels = Object.entries(DUELS).map(([id, d]) => `<tr><th scope="row"><span>${name(d.x)}</span><span class="sep" aria-hidden="true"> / </span><span>${name(d.y)}</span></th><td>${X.ph("{n} / {n2}", { n: [`du.kx.${id}`], n2: [`du.ky.${id}`] })}</td><td>${X.n(`du.n.${id}`)}</td><td>${X.ph("{d} ±{n}", { d: [`du.d.${id}`], n: [`du.dci.${id}`] })}</td></tr>`).join("");
  return `<details class="bpg-nums px-mt-nums"><summary><span>The hard numbers</span>${CHEV}</summary>
    <p class="bpg-foot">${X.ph("Measured on v2.0.74, December {n}; {n2} games per bot against three Hard bots, {n3} per duel.", { n: ["mt.year"], n2: [`mt.n.${M.climb[0]}`], n3: [`du.n.${Object.keys(DUELS)[0]}`] })}</p>
    <div class="bpg-tw" tabindex="0"><table><caption class="sr">Win rate against three Hard bots and rating per bot</caption><thead><tr><th scope="col">Bot</th><th scope="col">vs Hard</th><th scope="col">Range</th><th scope="col">Rating</th></tr></thead><tbody>${all.map(row).join("")}</tbody></table></div>
    <div class="bpg-tw" tabindex="0"><table><caption class="sr">Duels: two bots and two Hard bots at one table</caption><thead><tr><th scope="col">Duel</th><th scope="col">Wins</th><th scope="col">Games</th><th scope="col">Gap</th></tr></thead><tbody>${duels}</tbody></table></div>
    <p class="bpg-foot"><b>vs Hard:</b> one bot against three Hard bots, Classic, four players, ten points, seat rotated, the app's thinking time. ${X.ph("Range: the {x} interval (Wilson).", { x: ["mt.conf"] })}</p>
    <p class="bpg-foot"><b>Duels:</b> two bots with two Hard bots at one table; every deal played twice, the second time with the two bots swapped. Gap: first minus second, in percentage points, per swapped pair.</p>
    <p class="bpg-foot"><b>Rating:</b> ${X.ph("one number from every valid Classic table (Medium = {n}, the anchor; +{n2} = {n3} times the odds).", { n: ["mt.anchor"], n2: ["mt.elo"], n3: ["mt.odds"] })}</p>
    <p class="bpg-foot"><b>±:</b> ${X.ph("after a rating or a gap, the {x} margin of error.", { x: ["mt.conf"] })}</p>
    <p class="bpg-foot"><b>Older figures:</b> before v2.0.73 the searching bots could see hidden cards; those runs are left out here.</p></details>`;
}
