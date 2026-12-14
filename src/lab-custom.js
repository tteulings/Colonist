// v2.0.18 AI Lab: custom bots (pure parts: no DOM, no game, so node can test them).
// A custom bot starts from a scoring preset (Basic, Advanced, Expert, Trader, Builder, Shark) and changes a handful of
// knobs. Every knob is a REAL parameter the game's bot reads (src/game.js):
//   dials   player.strategy.{expansion, trading, devCards, awareness} (the same levels the presets use)
//   weights player.strategy.w.{margin, card, leader, patience, road, prod, port} (the AI Lab "Calculation"
//           multipliers, AI_WEIGHT_KEYS; 1 = exactly the preset's own play)
// Nothing here touches the built-in bots: a custom bot is only a strategy object handed to its own seat.
// Versions: every saved change makes a new version (v1, v2, …); a tournament records each game under the version
// that played it ("cb:<id>@<v>"), so results before and after a change stay apart.

export const CB_KEY = "colonist.lab.custom";
export const CB_BASES = ["expert", "builder", "shark", "intermediate", "trader", "beginner"];
export const CB_ICONS = ["intermediate", "expert", "builder", "trader", "shark", "beginner", "master"];
export const CB_COLORS = ["#C8553D", "#2F6FE6", "#1E9E8E", "#8E5BD0", "#D9A21B", "#5D7C8E"];
const tx = (nl, en, dutch) => (nl ? dutch : en);

/** The knobs. kind "dial": a strategy level; kind "w": a weight multiplier, one value per slider step (left to right). */
export const KNOBS = [
  { k: "expansion", kind: "dial", levels: ["simple", "medium", "complex"], en: "Planning", nl: "Plannen",
    say: { simple: ["Builds whatever it can afford, roads to the nearest spot", "Bouwt wat het kan betalen, wegen naar de dichtstbijzijnde plek"],
      medium: ["Picks the build that pays off soonest and saves for it", "Kiest de bouw die het snelst loont en spaart ervoor"],
      complex: ["Plans like Advanced and races for Longest road and harbours", "Plant als Gevorderd en racet om de Langste handelsroute en havens"] } },
  { k: "trading", kind: "dial", levels: ["none", "conservative", "balanced", "expert", "aggressive"], en: "Trading", nl: "Handelen",
    say: { none: ["Never trades", "Handelt nooit"], conservative: ["Only with the bank and its harbours", "Alleen met de bank en eigen havens"],
      balanced: ["Also fair deals with players (2 offers a turn)", "Ook eerlijke ruil met spelers (2 aanbiedingen per beurt)"],
      expert: ["Fair deals, 2-for-1 to win a race, never feeds a rival (3 offers a turn)", "Eerlijke ruil, 2-voor-1 om een race te winnen, helpt nooit een rivaal (3 aanbiedingen per beurt)"],
      aggressive: ["Offers every turn, pays 2-for-1 to finish a build", "Biedt elke beurt aan, betaalt 2-voor-1 om af te bouwen"] } },
  { k: "margin", kind: "w", steps: [0.25, 0.6, 1, 1.5, 2], en: "Deal pickiness", nl: "Kieskeurig bij ruil", needs: (s) => s.trading === "balanced" || s.trading === "expert" || s.trading === "aggressive",
    say: (m, s, nl) => { const base = s.trading === "aggressive" ? 3 : 8; return tx(nl, `Says yes to a deal from ${fmt1(base * m)}% gain`, `Zegt ja vanaf ${fmt1(base * m)}% winst`); },
    off: ["no effect while it does not deal with players", "geen effect zolang het niet met spelers ruilt"] },
  { k: "devCards", kind: "dial", levels: ["none", "reactive", "strategic"], en: "Development cards", nl: "Ontwikkelingskaarten",
    say: { none: ["Never buys development cards", "Koopt nooit ontwikkelingskaarten"], reactive: ["Buys with spare cards, plays them when the use is obvious", "Koopt met overgebleven kaarten, speelt ze als het duidelijk helpt"],
      strategic: ["Chases Largest army, saves Monopoly for a big haul", "Jaagt op de Grootste riddermacht, bewaart Monopolie voor een grote vangst"] } },
  { k: "card", kind: "w", steps: [0.25, 0.6, 1, 1.5, 2], en: "Card value", nl: "Waarde van een kaart", needs: (s) => s.devCards !== "none",
    say: (m, s, nl) => tx(nl, `Counts a card as ${fmt2(0.85 * m)} points when it plans`, `Telt een kaart als ${fmt2(0.85 * m)} punten bij het plannen`),
    off: ["no effect while it never buys cards", "geen effect zolang het geen kaarten koopt"] },
  { k: "awareness", kind: "dial", levels: ["none", "basic", "advanced"], en: "Reads the table", nl: "Leest de tafel",
    say: { none: ["Ignores who is winning; the robber blocks the busiest tile", "Let niet op wie wint; de rover blokkeert de drukste tegel"],
      basic: ["Robs the richest player, won't trade with a leader", "Berooft de rijkste, ruilt niet met een leider"],
      advanced: ["Targets the leader, reads public card counts", "Pakt de leider aan, telt open kaarten"] } },
  { k: "leader", kind: "w", steps: [0, 0.5, 1, 1.5, 2], en: "Robber on the leader", nl: "Rover op de leider", needs: (s) => s.awareness !== "none",
    say: (m, s, nl) => (m === 0 ? tx(nl, "Robber ignores the score", "Rover let niet op de stand") : m < 1 ? tx(nl, "Robber leans a little on the leader", "Rover leunt een beetje op de leider") : m === 1 ? tx(nl, "Robber leans on the leader as the preset does", "Rover leunt op de leider zoals de basis") : tx(nl, `Robber hunts the leader ×${fmt1(m)}`, `Rover jaagt ×${fmt1(m)} op de leider`)),
    off: ["no effect while it ignores who is winning", "geen effect zolang het niet op de stand let"] },
  { k: "patience", kind: "w", steps: [0.25, 0.5, 1, 1.6, 2], en: "Patience", nl: "Geduld", needs: (s) => s.expansion !== "simple",
    say: (m, s, nl) => (m < 1 ? tx(nl, "Builds now rather than saving up", "Bouwt liever nu dan te sparen") : m === 1 ? tx(nl, "Saves up as the preset does", "Spaart zoals de basis") : tx(nl, "Saves up for the bigger build", "Spaart voor de grotere bouw")),
    off: ["no effect with Planning: Basic", "geen effect bij Plannen: Basis"] },
  { k: "road", kind: "w", steps: [2, 1.5, 1, 0.6, 0.25], en: "Road reach", nl: "Bereik van wegen", needs: (s) => s.expansion !== "simple",
    say: (m, s, nl) => (m > 1 ? tx(nl, "Settles close by, few roads", "Bouwt dichtbij, weinig wegen") : m === 1 ? tx(nl, "Road reach as the preset", "Bereik zoals de basis") : tx(nl, "Builds long roads to far spots", "Bouwt lange wegen naar verre plekken")),
    off: ["no effect with Planning: Basic", "geen effect bij Plannen: Basis"] },
  { k: "prod", kind: "w", steps: [0.25, 0.5, 1, 1.5, 2], en: "Income vs points", nl: "Inkomen of punten", needs: (s) => s.expansion !== "simple",
    say: (m, s, nl) => (m < 1 ? tx(nl, "Takes a point now over more income", "Liever nu een punt dan meer inkomen") : m === 1 ? tx(nl, "Income and points as the preset", "Inkomen en punten zoals de basis") : tx(nl, "Builds income first (cities, rich spots)", "Eerst inkomen (steden, rijke plekken)")),
    off: ["no effect with Planning: Basic", "geen effect bij Plannen: Basis"] },
  { k: "port", kind: "w", steps: [0, 0.5, 1, 1.5, 2], en: "Harbours", nl: "Havens",
    say: (m, s, nl) => (m === 0 ? tx(nl, "Ignores harbours", "Negeert havens") : m === 1 ? tx(nl, "Values harbours as the preset", "Waardeert havens zoals de basis") : m < 1 ? tx(nl, "Cares little for harbours", "Geeft weinig om havens") : tx(nl, "Goes out of its way for harbours", "Doet moeite voor havens")) },
];
const fmt1 = (x) => (Math.round(x * 10) / 10).toString();
const fmt2 = (x) => x.toFixed(2);
export const knob = (k) => KNOBS.find((x) => x.k === k);

/** The bot's current strategy: the base preset's dials, the custom dials, and the changed weights only (none: no `w`). */
export function strategyOf(bot, presets) {
  const base = presets[bot.base] || presets.intermediate;
  const s = { placement: base.placement, expansion: base.expansion, trading: base.trading, devCards: base.devCards, awareness: base.awareness };
  const w = {};
  KNOBS.forEach((x) => {
    const v = bot.knobs?.[x.k];
    if (v == null) return;
    if (x.kind === "dial" && x.levels.includes(v)) s[x.k] = v;
    if (x.kind === "w" && Number.isFinite(v) && v >= 0 && v <= 2 && v !== 1) w[x.k] = v;
  });
  if (Object.keys(w).length) s.w = w;
  return s;
}
/** Slider position of a knob for a bot (dial: level index; weight: the nearest step). */
export function knobPos(x, bot, presets) {
  const s = strategyOf(bot, presets);
  if (x.kind === "dial") return Math.max(0, x.levels.indexOf(s[x.k]));
  const m = s.w?.[x.k] ?? 1;
  let best = 0; x.steps.forEach((v, i) => { if (Math.abs(v - m) < Math.abs(x.steps[best] - m)) best = i; });
  return best;
}
/** Plain words for a knob's current setting ({ text, off }: off = it does nothing with the other settings). */
export function knobSay(x, s, nl = false) {
  const off = x.needs && !x.needs(s);
  const text = x.kind === "dial" ? (x.say[s[x.k]] || ["", ""])[nl ? 1 : 0] : x.say(s.w?.[x.k] ?? 1, s, nl);
  return { text: nl ? text.replace(/(\d)\.(\d)/g, "$1,$2") : text, off: off ? x.off[nl ? 1 : 0] : "" };
}
export const sameStrat = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Load the saved custom bots (bad entries dropped). */
export function loadBots(storage) {
  let raw = null;
  try { raw = JSON.parse(storage.getItem(CB_KEY) || "null"); } catch (_) { raw = null; }
  if (!Array.isArray(raw)) return [];
  return raw.filter((b) => b && typeof b.id === "string" && /^[a-z0-9]{1,16}$/.test(b.id) && typeof b.name === "string").map((b) => ({
    id: b.id, name: b.name.slice(0, 24) || "My bot", base: CB_BASES.includes(b.base) ? b.base : "expert", icon: CB_ICONS.includes(b.icon) ? b.icon : "expert",
    color: CB_COLORS.includes(b.color) ? b.color : CB_COLORS[0], knobs: b.knobs && typeof b.knobs === "object" ? b.knobs : {}, v: Math.max(1, Number(b.v) || 1),
    vers: b.vers && typeof b.vers === "object" ? b.vers : {},
  }));
}
export function saveBots(storage, bots) { try { storage.setItem(CB_KEY, JSON.stringify(bots)); return true; } catch (_) { return false; } }
export const newId = () => Math.random().toString(36).slice(2, 10);
/** Key helpers: "cb:<id>" in a seat, "cb:<id>@<v>" in a result. */
export const isCb = (k) => typeof k === "string" && k.startsWith("cb:");
export const cbId = (k) => String(k).slice(3).split("@")[0];
export const cbVer = (k) => { const m = /@(\d+)$/.exec(String(k)); return m ? Number(m[1]) : null; };
