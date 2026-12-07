// Moved into the package (single-version plan, lane R): src/sim/core/events.js (the emitter and the English sentence per event). This old path
// re-exports it from the package index and keeps the page-only translation: eventToText(event, lang, game) passes the English sentence through
// the app's tr() when lang is not English.
export { createEmitter, eventResourceString } from "../sim/index.js";
import { eventText } from "../sim/index.js";
import { tr } from "../i18n.js";
/** The log sentence of an event in `lang` (English, or the app's translation of it), or null when the event has no line. */
export function eventToText(ev, lang, g) { const t = eventText(ev, g); if (t == null) return null; return lang && lang !== "en" ? tr(t) : t; }
