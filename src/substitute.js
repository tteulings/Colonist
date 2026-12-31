// After the game: which bots had choices made by a simpler bot, because their search gave no answer. One line per seat, only when it happened.
//   stats.fell [turn, seat, kind, why] and stats.asked [per seat] (src/master.js: Master to Grandmaster); the new engine keeps its own list of choices (src/engine-seat.js).
import { BOT_PROFILES } from "./bot-profiles.js";
import { isNL, t } from "./i18n.js";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const label = (k) => t(BOT_PROFILES[k]?.label || k);
/** [{ seat, n, of, load, off }]: n of its `of` choices; load: every one because the search had not loaded; off: from then on the simpler bot played the whole game */
export function substitutes(g) {
  const S = g.stats, E = g._eng, out = [];
  for (const p of g.players || []) {
    if (p.isHuman) continue;
    const own = (E?.done || []).filter((x) => x.seat === p.id);
    if (own.length) { const f = own.filter((x) => x.hard); if (f.length) out.push({ seat: p.id, n: f.length, of: own.length, load: f.every((x) => x.hard === "load"), off: !!E.off }); continue; }
    const f = (S?.fell || []).filter((x) => x[1] === p.id);
    if (f.length) out.push({ seat: p.id, n: f.length, of: Math.max(f.length, S.asked?.[p.id] || 0), load: f.every((x) => x[3] === "load"), off: false });
  }
  return out;
}
export function substituteHtml(g) {
  let l = []; try { l = substitutes(g); } catch (_) { return ""; }
  if (!l.length) return "";
  const nl = isNL(), hard = label("expert");
  return `<div class="gs-subst" data-subst data-i18n-skip>${l.map((x) => {
    const p = g.players[x.seat], who = `${p.name} (${label(p.strategy?.policy)})`;
    const why = x.load ? (nl ? "omdat het rekenprogramma niet laadde" : "because its calculation didn’t load") : nl ? "omdat het rekenen geen antwoord gaf" : "because its calculation gave no answer";
    const rest = x.off ? (nl ? ` Daarna speelde ${hard} de rest.` : ` After that ${hard} played the rest.`) : "";
    return `<p>${esc(nl ? `${who}: ${x.n} van ${x.of} keuzes door ${hard} gespeeld, ${why}.${rest}` : `${who}: ${x.n} of ${x.of} choices played by ${hard}, ${why}.${rest}`)}</p>`;
  }).join("")}</div>`;
}
