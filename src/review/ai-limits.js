// v2.0.43 How much text the model may write on the AI tab. One set of numbers for both sides: the prompts of the recap Function
// (azure/recap-fn/src/functions/recap.js reads them from contract.json, which scripts/sync-contract.mjs writes from this file) and the client,
// which trims what goes over them (limitPage for the composed page, limitAnswer for a chat answer). Words: a plain word counts 1,
// a number / name / turn filled in by the app (a ref or dir part) counts 1. Sentences: the plain text split at . ! ?
// Option B (product owner, v2.0.43): a card shows a one-sentence lead under a short title; "Meer" opens up to ~80 more words; a chat answer ~150 words.
export const AI_LIMITS = {
  cards: 5,          // sections (cards) on the composed page; more are dropped
  titleWords: 8,     // a card's title; a longer one moves behind "Meer" and the card's short label takes its place
  bodyWords: 25,     // the lead of a card (its text blocks, shown at once); the rest moves behind "Meer"
  bodySentences: 1,  // ... in one sentence
  expandWords: 80,   // the words behind a card's "Meer" (moved text, expand text blocks and notes); more is cut at a sentence
  chatWords: 150,    // a chat answer, cut at a sentence, unless the player asks for more
};

/** a question that asks for a longer answer ("explain in detail", "vertel meer") */
export const ASKS_MORE = /\b(more detail|in detail|explain more|tell me more|elaborate|longer|step by step|everything|uitgebreid|meer uitleg|vertel meer|in detail|stap voor stap|alles over|uitleggen)\b/i;

const wordsOfStr = (s) => (typeof s === "string" && s.trim() ? s.trim().split(/\s+/).length : 0);
/** the words of a list of parts (strings, {ref}, {dir}) */
export function partsWords(ps) { let n = 0; for (const p of Array.isArray(ps) ? ps : []) n += typeof p === "string" ? wordsOfStr(p) : p && typeof p === "object" ? 1 : 0; return n; }
/** the sentences of a list of parts: the joined text split at . ! ? (an unfinished last sentence counts) */
export function partsSentences(ps) {
  const t = (Array.isArray(ps) ? ps : []).map((p) => (typeof p === "string" ? p : " X ")).join("").trim(); if (!t) return 0;
  return t.split(/[.!?]+(?:\s+|$)/).filter((x) => x.trim()).length;
}
const leadOf = (w) => (w.blocks || []).filter((b) => b && b.p === "text").map((b) => b.parts);
/** words and sentences of a card: its title and its lead (the text blocks shown at once; notes and expand are already behind the card's "Meer") */
export function cardSize(w) { const body = leadOf(w); return { title: partsWords(w.title), words: body.reduce((n, ps) => n + partsWords(ps), 0), sentences: body.reduce((n, ps) => n + partsSentences(ps), 0) }; }
/** the words behind a card's "Meer": its expand text blocks and its notes */
export function moreWords(w) { return (w?.expand || []).filter((b) => b && b.p === "text").reduce((n, b) => n + partsWords(b.parts), 0) + (w?.notes || []).reduce((n, ps) => n + partsWords(ps), 0); }
/** all the words shown at once on a page (headline, titles, leads) */
export function pageWords(page) { return partsWords(page?.headline) + (page?.widgets || []).reduce((n, w) => { const s = cardSize(w); return n + s.title + s.words; }, 0); }

/** split a list of parts into [lead, rest]: whole sentences while they fit `words` and `sents` (a first sentence that is already too long is cut at a word) */
export function splitParts(ps, words, sents) {
  const pieces = []; for (const p of Array.isArray(ps) ? ps : []) { if (typeof p === "string") (p.match(/[^.!?]*[.!?]+\s*|[^.!?]+$/g) || [p]).forEach((x) => pieces.push(x)); else pieces.push(p); }
  const lead = [], rest = []; let w = 0, n = 0, full = false;
  for (const x of pieces) {
    const k = typeof x === "string" ? wordsOfStr(x) : 1, ends = typeof x === "string" && /[.!?]\s*$/.test(x);
    if (!full && w + k <= words && n < sents) { lead.push(x); w += k; if (ends) n++; continue; }
    if (!full && !lead.length && typeof x === "string") { const t = x.trim().split(/\s+/); lead.push(`${t.slice(0, words).join(" ")}…`); rest.push(`…${t.slice(words).join(" ")} `); full = true; continue; }
    full = true; rest.push(x);
  }
  // (a sentence is never split across lead and rest at a ref: a lead that ends mid-sentence gives that whole sentence to the rest)
  while (lead.length && typeof lead[lead.length - 1] !== "string" && rest.length) rest.unshift(lead.pop());
  const tidy = (a) => { const o = a.slice(); if (typeof o[o.length - 1] === "string") o[o.length - 1] = o[o.length - 1].replace(/\s+$/, ""); return o.filter((x) => x !== ""); };
  return [tidy(lead), tidy(rest)];
}

/**
 * Hold a validated page to AI_LIMITS by TRIMMING, never by rejecting a card for its text: at most `cards` cards (the rest are dropped); a title over
 * `titleWords` moves to the top of the card's "Meer" part and the card's own short label takes its place (its "short", else its level in `lv`'s words);
 * a lead over `bodyWords` / `bodySentences` keeps its first sentences and moves the rest (and any later text block) to the top of "Meer" (w.expand),
 * which the card opens on a tap or its "Meer" button. w.more = true marks a card whose text was moved. Behind "Meer" a card holds at most `expandWords`
 * words (text blocks of expand, then notes): whole sentences while they fit, the rest is cut (visual blocks stay).
 * Returns { page, trimmed: [ids], rejected: [{id, why}], before, after, moved, cut } (words shown at once; moved = words now behind "Meer"; cut = words
 * left out because "Meer" was full). The page is changed in place.
 */
export function limitPage(page, L = AI_LIMITS, { lv = null } = {}) {
  const out = { page, trimmed: [], rejected: [], before: pageWords(page), after: 0, moved: 0, cut: 0 };
  if (!page || !Array.isArray(page.widgets)) return out;
  const keep = [];
  for (const w of page.widgets) {
    if (keep.length >= L.cards) { out.rejected.push({ id: w.id, why: "cards" }); continue; }
    const more = [];
    if (!w.titleFallback && partsWords(w.title) > L.titleWords) {
      const sh = typeof w.short === "string" && w.short.trim() && w.short.trim().toLowerCase() !== String(w.level).toLowerCase() ? w.short.trim() : null; // the card's own 2-3 word label (validated), else its level
      more.push({ p: "text", parts: w.title }); out.moved += partsWords(w.title);
      w.title = [sh ? sh.charAt(0).toUpperCase() + sh.slice(1) : (lv && lv[w.level]) || w.level]; w.titleFallback = true; // (the card's head already names the level and the player)
    }
    let words = L.bodyWords, sents = L.bodySentences; const blocks = [];
    for (const b of w.blocks || []) {
      if (!b || b.p !== "text") { blocks.push(b); continue; }
      if (words <= 0 || sents <= 0) { more.push(b); out.moved += partsWords(b.parts); continue; }
      const [lead, rest] = splitParts(b.parts, words, sents);
      if (lead.length) { blocks.push({ ...b, parts: lead }); words -= partsWords(lead); sents -= partsSentences(lead); }
      if (rest.length) { more.push({ ...b, parts: rest }); out.moved += partsWords(rest); words = 0; }
    }
    if (!blocks.length && more.length) { const b = more.pop(); blocks.push(b); } // (a card always keeps something to show)
    w.blocks = blocks;
    if (more.length) { w.expand = [...more, ...(w.expand || [])]; w.more = true; out.trimmed.push(w.id); }
    const cut = limitMore(w, L.expandWords); if (cut) { out.cut += cut; if (!out.trimmed.includes(w.id)) out.trimmed.push(w.id); }
    keep.push(w);
  }
  page.widgets = keep;
  out.after = pageWords(page);
  return out;
}

/** Hold what a card shows behind "Meer" (its expand text blocks, then its notes) to `max` words: whole sentences while they fit (a first sentence that is
 *  already over is cut at a word with "…"); visual blocks stay. Returns the words cut. Changes w in place. */
export function limitMore(w, max) {
  if (!(max > 0) || !w) return 0;
  let left = max, cut = 0;
  const hold = (ps) => { const n = partsWords(ps); if (n <= left) { left -= n; return ps; } if (left <= 0) { cut += n; return null; } const [lead] = splitParts(ps, left, Infinity); const k = partsWords(lead); cut += n - k; left = 0; return lead.length ? lead : null; };
  w.expand = (w.expand || []).map((b) => { if (!b || b.p !== "text") return b; const ps = hold(b.parts); return ps ? { ...b, parts: ps } : null; }).filter(Boolean);
  w.notes = (w.notes || []).map((n) => hold(n)).filter(Boolean);
  return cut;
}

/** A chat answer held to `chatWords` (unless the question asks for more): whole sentences while they fit; a first sentence that is already over is cut at a word with "…". */
export function limitAnswer(text, question = "", L = AI_LIMITS) {
  const s = typeof text === "string" ? text.trim() : ""; if (!s || ASKS_MORE.test(String(question || ""))) return s;
  if (wordsOfStr(s) <= L.chatWords) return s;
  const sents = s.match(/[^.!?]+(?:[.!?]+|$)\s*/g) || [s]; let o = "", n = 0;
  for (const x of sents) { const k = wordsOfStr(x); if (n + k > L.chatWords) break; o += x; n += k; }
  return o.trim() || `${s.split(/\s+/).slice(0, L.chatWords).join(" ")}…`;
}
