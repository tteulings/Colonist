// v2.0.27 DYNAMIC THEMES: the why-verdict's catalogue (src/review/verdict.js) is the offline base; online, the recap Function (azure/recap-fn, mode "themes") may add up to
// two themes of its own for THIS game: [{ about, title, line, refs, tone }]. Nothing it says is trusted: every theme goes through validAiThemes against the post-game facts
// store, and only what passes is drawn (as extra lines with an "AI" marker under the deterministic headline, which never changes). Pure: no DOM, no fetch.
//   themeFactsFor  the facts the model may cite: { "ref": { v, unit, about } } (the store's own refs and values, rounded as the app shows them)
//   validAiThemes  the strict check (see VALIDATION below); returns the themes that pass, each with its text cut into parts { s } / { ref }
//   aiThemeHtml    the parts as HTML: every number is the store's own fact element (data-fact)
import { textOk } from "./ai-page.js";
import { CONCRETE, START_MARGIN } from "./verdict.js";

export const AI_MAX = 2;          // at most this many AI themes are drawn
export const TITLE_MAX = 40;      // characters of a title
export const LINE_MAX = 90;       // characters of a line (one or two lines at 360 px)
export const TONES = ["good", "bad", "mid"];
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const PCT_UNITS = new Set(["wc", "wcDelta", "rate", "margin", "lead"]);

/** The value of a fact as the app shows it (its decimals), for the model and for matching a number the model wrote. */
export const shown = (f) => { const d = f.dec ?? 0, k = 10 ** d; return Math.round(f.value * k) / k; };

/** The facts the model may cite for the themes: the verdict's base numbers and every number of the themes that fired (vd.refs), with what each one is.
 *  S: the post-game store (Facts), vd: S.data.vd, names: seat -> name. Only facts the store has. */
export function themeFactsFor(S, vd, names = []) {
  if (!S || !vd) return null;
  const me = S.seat, w = vd.winner, out = {};
  const add = (ref, about) => { const f = ref && S.get(ref); if (f && fin(f.value) && !out[S.keyOf(ref)]) out[S.keyOf(ref)] = { v: shown(f), unit: f.unit, about }; };
  add(`luck:${me}`, "your luck total in win chance (dice, steals, drawn cards, seat order)");
  // v2.0.32 both costs are counterfactual (regret against the best moves found), never a drop from the fair share: a live recap read a large startCost as "Setup left you behind"
  add(`moveCost:${me}`, "win chance your moves after the set-up gave up against the best moves found (a comparison with best play, NOT a drop you suffered)");
  add(`startCost:${me}`, "win chance your set-up picks gave up against the best picks found (a comparison with best play, NOT a drop from the fair share; compare vd.after with fair for how the start went)");
  add(`vd.after:${me}`, "your win chance right after the set-up (compare with fair: below it the start was behind, at or above it the start was not)");
  add(`vd.peak:${me}`, "your highest win chance after the set-up");
  add(`fair:${me}`, "a fair share of win chance (100 / players)");
  add(`su.anchor:${me}`, "your win chance right before your first set-up pick (the best spot you had then, by that pick's own check); when present, compare vd.after with THIS, not with fair");
  add(`su.mine:${me}`, "what your own set-up picks moved your win chance (= minus startCost: each pick against the best pick of its own check)");
  add(`pts:${me}`, "your points at the end");
  add("target:-", "points needed to win");
  add(`acc:${me}`, "your Accuracy");
  if (w != null && w !== me) { add(`acc:${w}`, `the winner's Accuracy (${names[w] || "winner"})`); add(`pts:${w}`, `the winner's points (${names[w] || "winner"})`); }
  Object.entries(vd.refs || {}).forEach(([id, R]) => Object.entries(R || {}).forEach(([k, ref]) => add(ref, `theme ${id}: ${k}`)));
  return out;
}

const EN_W = /\b(the|your|you|was|were|with|and|of|to|in|on|too|turn|turns|times|cards?|luck|moves?|win|chance|points?|never|hardly|cost|most|while|after|before|a|an|is|it|from|than|more|less)\b/gi;
const NL_W = /\b(de|het|een|je|jij|jouw|was|waren|met|en|van|naar|in|op|te|beurt|beurten|keer|kaarten?|geluk|zetten?|winkans|punten?|nooit|bijna|kostte|meest|terwijl|na|voor|is|uit|dan|meer|minder|niet|geen|ook|bij|nog)\b/gi;
/** The text is in the asked language: it holds no more words typical of the other language than of its own (a short title with neither passes). */
// the app's glossary words of the other language never pass, however few (live run v2.0.27: "luck {luck:0}, after the start ..." in a Dutch line)
const NOT_NL = /\b(the|your|you|luck|lucky|moves?|win chance|fair share|after|before|acc|accuracy|points?|turns?|cards?|with|and|of|start picks|set-up picks)\b/i;
const NOT_EN = /\b(je|jij|jouw|winkans|geluk|zetten|eerlijk deel|punten|beurt|beurten|kaarten|het|een|niet|met|na)\b/i;
export function langOk(s, lang) {
  s = String(s).replace(/\{[^{}]*\}/g, " "); // (a placeholder's ref is no word: {luck:0})
  const en = (String(s).match(EN_W) || []).length, nl = (String(s).match(NL_W) || []).length;
  return lang === "nl" ? !(en > nl) && !NOT_NL.test(s) : !(nl > en) && !NOT_EN.test(s);
}
const NUMWORD = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twice|dozens?|twee|drie|vier|vijf|zes|zeven|acht|negen|tien|elf|twaalf|tweemaal|driemaal)\b/i;

// v2.0.41 a ref written OUTSIDE its braces (live v2.0.40, en: "vd.after:0 was above fair:0, and startCost:0 was 0"): its seat digit was read as a written number, matched to the
// one cited fact shown as 0 (startCost) and drawn as "vd.after:±0% was above fair:±0%". A bare "id:seat" (or "id:-"), or a fact id of the store that no prose word looks like
// (dotted or camelCase: vd.after, startCost, su.anchor) written as a word, drops the text: never a raw id, never a fact filled in where another was meant.
const BARE_REF = /[A-Za-z_][\w.]*:\s?(?:\d+|-)(?![\w.])/;
const ID_LIKE = /^[a-z][\w]*(?:\.[\w]+)+$|^[a-z]+[A-Z]\w*$/;
const idsOf = (S) => { const c = S.__vdaiIds; if (c && c.n === S.map?.size) return c.ids; const ids = new Set((S.all?.() || []).map((f) => String(f.id)).filter((id) => ID_LIKE.test(id))); try { Object.defineProperty(S, "__vdaiIds", { value: { n: S.map?.size, ids }, configurable: true, writable: true }); } catch (_) { /* frozen: no memo */ } return ids; };
/** the text (placeholders taken out) names a ref or a fact id as a word: "fair:0", "vd.after:", "startCost" */
export function rawRef(s, S) {
  const t = String(s ?? "").replace(/\{[^{}]*\}/g, " ");
  if (BARE_REF.test(t)) return true;
  if (/[A-Za-z_]\w*\.[A-Za-z_][\w.]*:/.test(t)) return true; // a dotted id with its colon ("vd.after:"), whatever follows
  const ids = S ? idsOf(S) : null; if (!ids?.size) return false;
  return (t.match(/[A-Za-z_][\w.]*[A-Za-z_\d]/g) || []).some((w) => ids.has(w) || ids.has(w.replace(/:$/, "")));
}

/** One text (a title or a line) cut into parts, or null when it fails. refs: the theme's cited refs (already checked). S: the store.
 *  {ref} placeholders become that fact; a written number must equal a cited fact as the app shows it (a % only for a percentage fact), else the text fails.
 *  A ref or fact id written as a word (outside braces) fails the text (rawRef). */
export function textParts(s, refs, S, max) {
  if (typeof s !== "string") return null;
  s = s.replace(/\s+/g, " ").trim();
  if (!s || s.length > max || /[—–]/.test(s) || /[<>*_#`\\[\]]/.test(s) || NUMWORD.test(s)) return null;
  if (rawRef(s, S)) return null;
  const parts = []; let rest = "", i = 0, bad = false;
  const push = (txt) => { if (txt) { parts.push({ s: txt }); rest += txt; } };
  const re = /\{([^{}]{1,60})\}|[+\-−±]?\d+(?:[.,]\d+)?(?:\s?%)?/g; let m;
  while ((m = re.exec(s))) {
    push(s.slice(i, m.index)); i = m.index + m[0].length;
    if (m[1] != null) { const r = m[1].trim(); if (!refs.includes(r) || !S.has(r)) { bad = true; break; } parts.push({ ref: r }); rest += " "; continue; }
    const tok = m[0], pct = /%$/.test(tok), num = Math.abs(parseFloat(tok.replace(/[+\-−±%\s]/g, "").replace(",", ".")));
    const hit = refs.find((r) => { const f = S.get(r); return f && fin(f.value) && Math.abs(shown(f)) === num && (!pct || PCT_UNITS.has(f.unit)); });
    if (!hit) { bad = true; break; }
    parts.push({ ref: hit }); rest += " ";
  }
  if (bad) return null;
  push(s.slice(i));
  if (/[{}]/.test(rest)) return null;
  return textOk(rest, max) ? parts : null;
}

/** VALIDATION (every rule drops the whole theme): an object; title 3..TITLE_MAX characters, line at most LINE_MAX; no em or en dash, no markup, no number words; every number written
 *  or placeheld is a CITED fact the store has and equals it as shown (a % only on a percentage fact); refs only from `allowed` (the facts the model was given), at most 4; no causal
 *  claim and no other digit (textOk of src/review/ai-page.js); in the asked language; not the title of a theme already shown, not two with the same title; tone one of TONES
 *  (else "mid"); about = a theme of the catalogue or "new"; no claim of a bad or behind start when vd.after >= fair - START_MARGIN (claimsBadStart). At most AI_MAX survive, in the model's order.
 *  list: the model's themes, S: the store, o: { lang, allowed: Set of refs (default: every store ref), shownTitles: titles drawn already (any language) } -> [{ about, tone, title: parts, line: parts, refs }] */
export { START_MARGIN }; // a start within this many points of the fair share is not "behind" (src/review/verdict.js, one rule for the verdict and the start tag)
const START_IDS = new Set(["start", "hopeless", "despiteStart"]);
const START_RE = /\b(start|set-?up|opening|starting|begin|beginopstelling|opzet|startplek(ken)?|startkeuzes?|startpositie)\b/i;
const BEHIND_RE = /\b(behind|weak|poor|bad|hard|tough|cost|costs|hurt|left you|achter|achterstand|zwak(ke)?|slecht(e)?|lastig(e)?|moeilijk(e)?|kostte|kost)\b/i;
/** v2.0.32 the theme claims a bad or behind start: about the start (its about, its words, or it cites startCost) and said badly (tone bad or words like "behind", "weak", "cost"). */
export function claimsBadStart(t, S) {
  const me = S.seat, text = `${t.title ?? ""} ${t.line ?? ""}`.replace(/\{[^{}]*\}/g, " ");
  const cites = (Array.isArray(t.refs) ? t.refs : []).some((r) => typeof r === "string" && S.has(r.trim()) && S.keyOf(r.trim()) === S.keyOf(`startCost:${me}`)) || /\{\s*startCost[:}]/.test(`${t.title ?? ""} ${t.line ?? ""}`);
  const title = String(t.title ?? "").replace(/\{[^{}]*\}/g, " "), near = new RegExp(`${START_RE.source}\\W+(?:\\w+\\W+){0,3}?${BEHIND_RE.source}|${BEHIND_RE.source}\\W+(?:\\w+\\W+){0,3}?${START_RE.source}`, "i");
  const about = START_IDS.has(t.about) || cites || START_RE.test(title) || near.test(text);
  return about && (t.tone === "bad" || BEHIND_RE.test(text));
}
/** v2.0.43 the theme goes against the verdict's direction: a good start claimed under a hard-start verdict (start / hopeless / despiteStart, or a start part
 *  above it) or a bad one under "strong"; good luck claimed under a bad-luck verdict (badluck / despiteLuck) or bad luck under "lucky". Words, about and tone count;
 *  the numbers are checked elsewhere (textParts, rawRef). */
const GOODSTART_RE = /\b(strong|good|great|solid|excellent|ahead|sterk(e)?|goed(e)?|prima|uitstekend(e)?|voorsprong)\b/i;
const LUCK_RE = /\b(luck|lucky|unlucky|dice|rolls?|rolled|geluk|pech|dobbel\w*|worp(en)?|gooide|stenen)\b/i;
const GOODLUCK_RE = /\b(lucky|good luck|helped|went your way|in your favou?r|geluk mee|meezat|zat mee|hielp(en)?|gunstig(e)?)\b/i;
const BADLUCK_RE = /\b(unlucky|bad luck|against you|went against|pech|tegen(zat)?|ongunstig(e)?)\b/i;
const HARD_START = new Set(["start", "hopeless", "despiteStart"]), BAD_LUCK = new Set(["badluck", "despiteLuck"]);
export function contradictsVerdict(t, S) {
  const vd = S?.data?.vd; if (!vd || !t) return false;
  const ids = new Set([vd.kind, vd.base, ...(vd.sec || []).map((x) => x?.id)].filter(Boolean));
  const raw = `${t.title ?? ""} ${t.line ?? ""}`.replace(/\{[^{}]*\}/g, " "), title = String(t.title ?? "").replace(/\{[^{}]*\}/g, " ");
  const aboutStart = START_IDS.has(t.about) || t.about === "strong" || START_RE.test(title) || START_RE.test(raw);
  if (aboutStart && [...ids].some((id) => HARD_START.has(id)) && (t.about === "strong" || t.tone === "good" || GOODSTART_RE.test(raw)) && !BEHIND_RE.test(raw)) return true;
  if (aboutStart && ids.has("strong") && !ids.has("despiteStart") && claimsBadStart(t, S)) return true;
  const aboutLuck = t.about === "lucky" || t.about === "badluck" || t.about === "despiteLuck" || LUCK_RE.test(raw);
  if (aboutLuck && [...ids].some((id) => BAD_LUCK.has(id)) && !ids.has("lucky") && (t.about === "lucky" || GOODLUCK_RE.test(raw)) && !BADLUCK_RE.test(raw)) return true;
  if (aboutLuck && ids.has("lucky") && ![...ids].some((id) => BAD_LUCK.has(id)) && (t.about === "badluck" || BADLUCK_RE.test(raw)) && !GOODLUCK_RE.test(raw)) return true;
  return false;
}
/** the start was NOT behind: the measured win chance after the set-up is at least the fair share minus START_MARGIN (false when a number is missing) */
const startFine = (S) => { const a = S.v?.(`vd.after:${S.seat}`), p = S.v?.(`su.anchor:${S.seat}`), f = fin(p) ? p : S.v?.(`fair:${S.seat}`); return fin(a) && fin(f) && a >= f - START_MARGIN; }; // v2.0.39 against the measured prior when there is one
export function validAiThemes(list, S, o = {}) {
  const out = [], lang = o.lang === "nl" ? "nl" : "en", seen = new Set((o.shownTitles || []).map((t) => String(t).toLowerCase().trim()));
  if (!Array.isArray(list) || !S) return out;
  const fineStart = startFine(S);
  for (const t of list) {
    if (out.length >= AI_MAX) break;
    if (!t || typeof t !== "object") continue;
    if (fineStart && claimsBadStart(t, S)) continue; // (a start at the fair share is no bad start, whatever the picks gave up against the best ones)
    if (contradictsVerdict(t, S)) continue; // v2.0.43 not against the verdict's direction (a "strong start" under "won despite a weak start")
    const refs = Array.isArray(t.refs) ? [...new Set(t.refs.filter((r) => typeof r === "string").map((r) => r.trim()))] : [];
    if (refs.length > 4 || refs.some((r) => !S.has(r) || (o.allowed && !o.allowed.has(S.keyOf(r))))) continue;
    const title = String(t.title ?? "").replace(/\s+/g, " ").trim(), line = String(t.line ?? "").replace(/\s+/g, " ").trim();
    if (title.length < 3 || title.length > TITLE_MAX || line.length > LINE_MAX) continue;
    const tp = textParts(title, refs, S, TITLE_MAX), lp = line ? textParts(line, refs, S, LINE_MAX) : [];
    if (!tp || !lp) continue;
    if (!langOk(`${title} ${line}`, lang)) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    const about = typeof t.about === "string" && (t.about === "new" || CONCRETE.includes(t.about) || /^[a-zA-Z]{2,16}$/.test(t.about)) ? t.about : "new";
    seen.add(key);
    out.push({ about, tone: TONES.includes(t.tone) ? t.tone : "mid", title: tp, line: lp, refs });
  }
  return out;
}

/** parts -> HTML: text escaped, every number the store's own element (S.n: data-fact). cap: upper-case the first letter. */
/** w44 "No city finish for You": the player's own seat is named "You" / "Jij", and the model copied the name mid-sentence. You / Your / Jij / Je / Jouw after a word
 *  (not at the start, not after a full stop) are written lower-case, as the app's own sentences do. */
export const youCase = (s) => String(s).replace(/([\p{L}\p{N},;)%]\s+)(You|Your|Yours|Jij|Je|Jou|Jouw)\b/gu, (m0, a, w) => a + w.toLowerCase());
export function aiPartsHtml(parts, S, cap = false) {
  let first = cap;
  return parts.map((p, i) => { if (p.ref) { first = false; return S.n(p.ref); } let s = esc(i > 0 && parts[i - 1].ref ? youCase(`x ${p.s}`).slice(2) : youCase(p.s)); if (first && /\p{L}/u.test(s)) { s = s.replace(/^(\s*)(\p{L})/u, (m0, a, b) => a + b.toUpperCase()); first = false; } return s; }).join("");
}
/** The AI theme lines (the inside of the verdict block's AI list): marker + title + line. */
export function aiThemeHtml(themes, S, label = "AI") {
  if (!themes?.length) return "";
  return themes.map((t) => `<li class="px-vdai t-${t.tone}" data-vdai="${esc(t.about)}"><i class="px-aim" aria-label="${esc(label)}">AI</i><span><b>${aiPartsHtml(t.title, S, true)}</b>${t.line.length ? ` · <span>${aiPartsHtml(t.line, S)}</span>` : ""}</span></li>`).join("");
}
