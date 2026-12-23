// v1.87 Dutch tables. Each file lists [English, Dutch] pairs; a pair whose English has {name} variables is a pattern ({n} a number, {x} text).
import { NL_199 } from "./i18n-nl-199.js"; // v1.99 shell strings first: an older table wins on a shared key
import { NL_UI } from "./i18n-nl-ui.js";
import { NL_SET } from "./i18n-nl-set.js";
import { NL_GAME } from "./i18n-nl-game.js";
import { NL_REVIEW } from "./i18n-nl-review.js";
import { NL_MISC } from "./i18n-nl-misc.js";
import { NL_BOTSLONG } from "./i18n-nl-botslong.js";
import { NL_REASON } from "./i18n-nl-reason.js";
import { NL_MODES } from "./i18n-nl-modes.js";
import { NL_FIX } from "./i18n-nl-fix.js";
import { NL_HTML } from "./i18n-nl-html.js";
import { NL_MORE } from "./i18n-nl-more.js";
import { NL_R2 } from "./i18n-nl-r2.js";
import { NL_STEP } from "./i18n-nl-step.js";
import { NL_198 } from "./i18n-nl-198.js";
import { NL_199R } from "./i18n-nl-199r.js"; // v1.99 round 2 texts, after the post table
import { NL_199P } from "./i18n-nl-199p.js"; // v1.99 post-game screens, loaded LAST: its entries win
import { NL_199L } from "./i18n-nl-199l.js"; // v1.99 r1 luck rows
import { NL_201 } from "./i18n-nl-201.js"; // v2.0.1 Random Seafarers
import { NL_W51 } from "./i18n-nl-w51.js"; // w51 the Big board
import { NL_W81 } from "./i18n-nl-w81.js"; // w81 Fog
import { NL_W81B } from "./i18n-nl-w81b.js"; // w81 the 3D board
import { NL_W67 } from "./i18n-nl-w67.js"; // w67 the review depth
import { NL_W43S } from "./i18n-nl-w43s.js"; // w43 the Start tab on one scale
import { NL_W49 } from "./i18n-nl-w49.js"; // w49 the Start tab on one frame
import { NL_W70 } from "./i18n-nl-w70.js"; // w70 Report a problem (the Pause row; the form itself has its own words)
import { NL_W71 } from "./i18n-nl-w71.js"; // w71 motion and vibration settings
import { NL_W72 } from "./i18n-nl-w72.js"; // w72 the Review again sheet: one depth choice
import { NL_W74 } from "./i18n-nl-w74.js"; // w74 the Bots page mountain, the search bots' honest figures
import { NL_LAB } from "./i18n-nl-lab.js"; // v2.0.18 AI Lab (first: an entry of an older table wins)
const ALL = [...NL_LAB, ...NL_199, ...NL_UI, ...NL_SET, ...NL_GAME, ...NL_REVIEW, ...NL_MISC, ...NL_BOTSLONG, ...NL_MORE, ...NL_REASON, ...NL_MODES, ...NL_FIX, ...NL_HTML, ...NL_R2, ...NL_STEP, ...NL_198, ...NL_199P, ...NL_199R, ...NL_199L, ...NL_201, ...NL_W43S, ...NL_W49, ...NL_W51, ...NL_W70, ...NL_W71, ...NL_W67, ...NL_W72, ...NL_W74, ...NL_W81, ...NL_W81B];
export const NL = Object.create(null); export const NLP = []; export const NLT = Object.create(null); // NLT: the template of every entry, for t("… {n} …", vars)
// patterns that would match almost any sentence are not allowed
const TOO_WIDE = new Set(["{x}: {y}", "{x}: {n}", "{x} · {y} · {z}", "{n} × {x}", "{n}× {x}", "{x} points", "{x} {n} points", "{x}, {n} points", "{x} on {y}", "{x} · Rush", ", {x}.", "{x} bot", "{x} played {y}", "{x} played {y}.", "{x} {y} {z}", "{x} won", "{x} thick", "{x} {n} points", "Open {x}, {y}", "{x} profile", "Bots: {x}", "{x} · moves"]);
for (const [en, nl] of ALL) { NLT[en] = nl; if (TOO_WIDE.has(en)) continue; if (/\{\w+\}/.test(en)) NLP.push([en, nl]); else NL[en] = nl; }
NLP.sort((a, b) => b[0].length - a[0].length); // the most specific pattern first
