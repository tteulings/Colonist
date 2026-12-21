// v1.86 One outline icon set for the UI chrome (Home, Menu, Lessons, build card, Bots): 24 x 24 grid, 2 px stroke,
// round caps and joins, currentColor, no fills (a dot is a filled circle of r 1.2 at most). Game pieces on the board
// and the player-coloured seat art keep their own colours; this set is for UI only. Styles: themes/base.css (.oi).
const P = {
  home: `<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>`,
  dice: `<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="8.6" cy="8.6" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.4" cy="15.4" r="1.2" fill="currentColor" stroke="none"/>`,
  clock: `<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4.2l2.6 1.6"/><path d="M9.5 3h5M12 3v3"/>`,
  history: `<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4.5v4.2h4.2"/><path d="M12 8v4.4l3 1.8"/>`,
  lessons: `<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5M22 9v6"/>`,
  book: `<path d="M3.5 5.5c3-1.4 5.8-1.2 8.5.8v13c-2.7-2-5.5-2.2-8.5-.8zM20.5 5.5c-3-1.4-5.8-1.2-8.5.8v13c2.7-2 5.5-2.2 8.5-.8z"/>`,
  info: `<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r="1.2" fill="currentColor" stroke="none"/>`,
  settings: `<circle cx="12" cy="12" r="3"/><path d="M12 2.5l1.6 2.6 3-.7.7 3 2.9 1.2-1 2.9 1 2.9-2.9 1.2-.7 3-3-.7L12 21.5l-1.6-2.6-3 .7-.7-3-2.9-1.2 1-2.9-1-2.9 2.9-1.2.7-3 3 .7z"/>`,
  sliders: `<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>`,
  bars: `<path d="M5 20V11M12 20V4M19 20v-6"/>`,
  lab: `<path d="M9.5 3.5h5M10.5 3.5v5.2L5 18.2a1.6 1.6 0 0 0 1.4 2.3h11.2a1.6 1.6 0 0 0 1.4-2.3l-5.5-9.5V3.5"/>`,
  trade: `<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>`,
  build: `<path d="M5 19.5 13 11.5"/><path d="M10.5 6.5l3-3 7 7-3 3z"/><path d="M12.5 5 9 8.5"/>`,
  devcard: `<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M12 8l1.3 2.6 2.9.4-2.1 2 .5 2.9L12 14.6l-2.6 1.3.5-2.9-2.1-2 2.9-.4z"/>`,
  robber: `<circle cx="12" cy="6.8" r="2.8"/><path d="M9.2 20c0-4.5 1-7.5 2.8-7.5s2.8 3 2.8 7.5"/><path d="M7.5 20h9"/>`,
  target: `<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>`,
  trophy: `<path d="M8 4h8v5.5a4 4 0 0 1-8 0z"/><path d="M8 5.5H5v1.2a3.2 3.2 0 0 0 3.2 3.2M16 5.5h3v1.2a3.2 3.2 0 0 1-3.2 3.2"/><path d="M12 13.5V17M8.5 20h7M9.5 17h5"/>`,
  star: `<path d="M12 3.5l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.9l6-.9z"/>`,
  road: `<path d="M8 21 10.5 3M16 21 13.5 3"/><path d="M12 5v3M12 11v3M12 17v3"/>`,
  settlement: `<path d="M4 11.5 12 4.5l8 7"/><path d="M6 10v10h12V10"/>`,
  city: `<path d="M3 21V11h6v10M9 21V4l7 3v14M16 21v-8h5v8M2 21h20"/><path d="M12 10v.01M12 14v.01"/>`,
  ship: `<path d="M3.5 15h17l-2.5 5h-12z"/><path d="M12 3v12M12 4l6 8h-6M12 7 7 12h5"/>`,
  harbor: `<circle cx="12" cy="5" r="2"/><path d="M12 7v13M7 12h10M5 15c0 3 3 5 7 5s7-2 7-5"/>`,
  scale: `<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-2.5 6a3 3 0 0 0 5 0zM19 7l-2.5 6a3 3 0 0 0 5 0z"/>`,
  close: `<path d="M6 6l12 12M18 6 6 18"/>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5"/>`,
  explore: `<path d="M6 12.5l4 4 8-9"/>`,
};
/** 24-grid outline icon markup (the inner shapes). */
export const OI = P;
/** An outline icon as an inline SVG string; `cls` adds classes next to `oi`. */
let OI_SKIN = null;
export const setOiSkin = (s) => { OI_SKIN = s || null; };
export const oicon = (name, cls = "") => `<svg class="ic oi ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${OI_SKIN?.[name] || P[name] || P.info}</svg>`;

// v2.0.31 ONE flat glyph set for the player chips and the top area; v2.0.32 the same set everywhere in the game (trade sheet, dock, log,
// dialogs, the result card) and DUOTONE: 24 x 24 grid, solid fills with cut-outs (even-odd), no strokes except the trophy's handles (1.8).
// Each glyph has a body in currentColor (the text colour of where it sits) and ONE accent part in a fixed colour token (--ci-*, light and
// night values in themes/post.css; the fallbacks here are the light ones). The accents are seat-neutral (gold, amber, brown, slate): no accent
// may look like a seat colour (red, blue, orange, green, ivory, purple), or the icon would read as a player. The die and the development
// card are an ink body with gold marks (pips, star) in cut-outs; the road is a brown body with a light centre line. In a .ci-mono context (a solid coloured surface such as
// a seat-colour tile or a result bar segment) every accent turns into currentColor and every light mark into a cut-out.
// Drawn for 11-14 px: no detail finer than ~1.5 units. Styles: themes/post.css (.ci).
const A = (k, fb) => `style="fill:var(--ci-${k},${fb})"`;
const C = {
  // two resource cards: the front card (amber, a card back) and the edge of the one behind it (ink)
  cards: `<path d="M6 6.5h1.5V19H15v.5a2 2 0 0 1-2 2H6a2.5 2.5 0 0 1-2.5-2.5V9A2.5 2.5 0 0 1 6 6.5z"/><rect x="9" y="2.5" width="11.5" height="15" rx="2.4" ${A("cards", "#B9862A")}/>`,
  // a development card: a purple card with a gold star
  devcard: `<path fill-rule="evenodd" d="M7.5 2h9A2.5 2.5 0 0 1 19 4.5v15a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 19.5v-15A2.5 2.5 0 0 1 7.5 2zM12 6.8l1.38 3.7 3.95.17-3.1 2.46 1.06 3.8L12 14.75l-3.29 2.18 1.06-3.8-3.1-2.46 3.95-.17z"/><path ${A("dev-star", "#F2B33D")} d="M12 6.8l1.38 3.7 3.95.17-3.1 2.46 1.06 3.8L12 14.75l-3.29 2.18 1.06-3.8-3.1-2.46 3.95-.17z"/>`,
  // knights played / Largest army: a shield (ink rim, gold face) over two crossed swords (ink blades, tips out at the top corners; gold
  // pommels at the bottom corners). w69: a great helm read as a little house at chip size, bare crossed swords as an "x"; the shield keeps it a crest
  knight: `${[45, -45].map((a) => `<g transform="rotate(${a} 12 12)"><path d="M12 .4l1.8 2.4V15h-3.6V2.8z"/><rect x="10.8" y="15" width="2.4" height="5"/><circle cx="12" cy="21.4" r="1.9" ${A("knight", "#C98C0A")}/></g>`).join("")}<path fill-rule="evenodd" d="M6.6 6.4Q12 4.8 17.4 6.4V12c0 3.9-2.4 6.5-5.4 8.1C9 18.5 6.6 15.9 6.6 12zM8.3 7.7Q12 6.6 15.7 7.7V12c0 2.9-1.6 4.9-3.7 6.2-2.1-1.3-3.7-3.3-3.7-6.2z"/><path ${A("knight", "#C98C0A")} d="M8.3 7.7Q12 6.6 15.7 7.7V12c0 2.9-1.6 4.9-3.7 6.2-2.1-1.3-3.7-3.3-3.7-6.2z"/>`,
  // road length / Longest road: a road in perspective (asphalt brown) with a light centre line
  road: `<path fill-rule="evenodd" ${A("road", "#6B5440")} d="M9.5 3h5l6 18h-17zM11.3 5v3h1.4V5zm-.2 5v3.5h1.8V10zm-.2 6v3.5h2.2V16z"/><path ${A("road-line", "#F6E7C1")} d="M11.3 5v3h1.4V5zm-.2 5v3.5h1.8V10zm-.2 6v3.5h2.2V16z"/>`,
  // points (where a tile needs a mark): a gold cup on an ink stem and base
  trophy: `<path ${A("gold", "#C98C0A")} d="M6.5 3h11v5.5a5.5 5.5 0 0 1-11 0z"/><rect x="10.8" y="13" width="2.4" height="4.5"/><rect x="7.5" y="17.5" width="9" height="3.2" rx="1"/><path d="M6.5 5H4.3v1.4a3.6 3.6 0 0 0 3.2 3.6M17.5 5h2.2v1.4a3.6 3.6 0 0 1-3.2 3.6" fill="none" stroke-width="1.8" stroke-linecap="round" style="stroke:var(--ci-gold,#C98C0A)"/>`,
  // the points leader (every leader on a tie): a gold crown on an ink band
  crown: `<path ${A("gold", "#C98C0A")} d="M3 7.5l4.6 4L12 4.5l4.4 7 4.6-4-1.8 10.3H4.8z"/><rect x="4.8" y="19" width="14.4" height="2.4" rx="1"/>`,
  // Rush: moves the robber on the next 7; the dice everywhere: a red die with white pips
  die: `<path fill-rule="evenodd" d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zm1 3.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zm4 4a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zm4 4a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z"/><g ${A("die-pip", "#F2B33D")}><circle cx="8" cy="8" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="16" cy="16" r="1.8"/></g>`,
  // the bank: a muted-gold pediment over an ink beam, three columns and a base
  bank: `<path ${A("bank", "#A8832E")} d="M12 2.2l9.8 6.2H2.2z"/><rect x="3" y="9.4" width="18" height="2" rx=".6"/><rect x="4.6" y="12.4" width="2.8" height="5.6"/><rect x="10.6" y="12.4" width="2.8" height="5.6"/><rect x="16.6" y="12.4" width="2.8" height="5.6"/><rect x="2.5" y="19" width="19" height="2.8" rx="1"/>`,
  // trade (with players or the bank): a teal arrow out, an ink arrow back
  trade: `<path ${A("trade", "#C98C0A")} d="M3 6.3h11.2V2.8L21 8l-6.8 5.2V9.7H3z"/><path d="M21 14.3H9.8v-3.5L3 16l6.8 5.2v-3.5H21z"/>`,
  // a settlement: a brick-red roof over an ink house with its door cut out
  settlement: `<path ${A("build", "#8C5A3A")} d="M12 2.8l9.6 8.2H2.4z"/><path fill-rule="evenodd" d="M4.5 12.2h15V20a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 20zm5.7 3v6.3h3.6v-6.3z"/>`,
  // a city: a house and a tower (ink, door and windows cut out) under brick-red roofs
  city: `<path ${A("build", "#8C5A3A")} d="M2.5 11 8 6l5.5 5zM14.5 5l3.25-3.2L21 5z"/><path fill-rule="evenodd" d="M3.5 12h9v9.5h-9zm3.3 4.5v5h2.4v-5zM14.5 6H21v15.5h-6.5zm2.1 3v2.3h2.3V9zm0 4.5v2.3h2.3v-2.3z"/>`,
  // a ship (Seafarers): an ink hull and mast with a blue sail
  ship: `<path d="M3 15.2h18l-2.4 5a1.6 1.6 0 0 1-1.45.9H6.85a1.6 1.6 0 0 1-1.45-.9z"/><rect x="11" y="2.5" width="1.8" height="11.5"/><path ${A("sea", "#4F7A8A")} d="M13.8 4.2l6.2 9h-6.2z"/><path d="M10 6.5l-5.5 6.7H10z"/>`,
  // the robber: an ink hooded figure (eyes cut out) holding a gold coin
  robber: `<path fill-rule="evenodd" d="M12 2c2.6 0 4.4 2 4.4 4.6 0 1.6-.7 3-1.8 3.8 2.6 1.3 4.1 4.4 4.1 8.6v1.5a1.5 1.5 0 0 1-1.5 1.5H6.8a1.5 1.5 0 0 1-1.5-1.5V19c0-4.2 1.5-7.3 4.1-8.6-1.1-.8-1.8-2.2-1.8-3.8C7.6 4 9.4 2 12 2zM9.6 6.3v1.5h1.6V6.3zm3.2 0v1.5h1.6V6.3z"/><circle cx="17.6" cy="17.6" r="3.6" ${A("gold", "#C98C0A")}/>`,
  // an island (Seafarers points): an ink hill above a blue sea
  island: `<path d="M3 16c1.6-4.8 5-7.5 9-7.5s7.4 2.7 9 7.5z"/><rect x="2" y="18" width="20" height="3" rx="1.5" ${A("sea", "#4F7A8A")}/>`,
};
/** The flat glyphs (24-grid inner shapes, duotone). */
export const CI = C;
/** A flat glyph as an inline SVG string (body in currentColor, accent from --ci-*); `cls` adds classes next to `ci`. */
let SKIN = null;
/** A theme may draw some glyphs its own way (theme.ci: 24-grid shapes by name); null = the flat set. Called by manager.js installSprite. */
export const setCiSkin = (s) => { SKIN = s || null; };
const glyph = (name) => SKIN?.[name] || C[name] || "";
export const cicon = (name, cls = "") => `<svg class="ic ci ci-${name}${cls ? " " + cls : ""}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${glyph(name)}</svg>`;
/** v2.0.32 the outline set's names that are concepts of the flat set (the same idea drawn twice): uicon() draws these flat, the rest
 *  (chrome: home, settings, clock, target, build hammer ...) as outline. For icon rows that mix concepts and chrome (lessons tiles, the
 *  bot profile, the build card). */
const OI_TO_CI = { trade: "trade", devcard: "devcard", road: "road", settlement: "settlement", city: "city", ship: "ship", robber: "robber", trophy: "trophy", bank: "bank", harbor: "bank" };
export const uicon = (name, cls = "") => (OI_TO_CI[name] ? cicon(OI_TO_CI[name], cls) : oicon(name, cls));
/** The sprite (#ic-*) names drawn with this set instead of the theme's art (src/themes/manager.js buildSprite): one icon language for the
 *  same concept everywhere. Game pieces (settlement, city, road and ship as a piece to build), the robber, the resources and the
 *  development card kinds keep the theme's art. */
export const CI_SPRITE = { cards: "cards", devcard: "devcard", knight: "knight", largestArmy: "knight", longestRoad: "road", tradeRoute: "road", vp: "trophy", dice: "die", bank: "bank", trade: "trade" };
/** The same glyph as the body of a sprite symbol (viewBox -50 -50 100 100). */
export const ciSymbol = (name) => `<g class="ci-sym" fill="currentColor" stroke="none" transform="translate(-50 -50) scale(4.1667)">${glyph(name)}</g>`;
