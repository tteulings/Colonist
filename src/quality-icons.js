// w48 THE QUALITY ICONS of the review's move classes (Great, Good, Weaker, Mistake, Blunder; Good with a star = clearly the best): a round badge in the class
// colour (--q-* in themes/post.css) with a glyph, so the colour is never the only signal. Moved out of src/post-ui.js (which re-exports both) so the Daily puzzle
// (src/puzzle-ui.js) can show the same chips without loading the review's modules.
export const QGLYPH = {
  star: `<path d="M12 5.4l1.9 4.1 4.5.6-3.3 3.1.9 4.4L12 15.3 8 17.6l.9-4.4-3.3-3.1 4.5-.6z" fill="currentColor"/>`, // (a Good move that was clearly the best: the star in Good's colour)
  great: `<path d="M7.2 12.2l4.8-4.3 4.8 4.3M7.2 16.8l4.8-4.3 4.8 4.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  good: `<path d="M7.4 12.6l3.1 3.1 6.2-6.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  weak: `<path d="M7.6 10.2l4.4 4.4 4.4-4.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  mistake: `<path d="M12 6.8v6M12 16.7v.1" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>`,
  blunder: `<path d="M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>`,
};
/** w42 star: a Good move that was clearly the best (coach-rules starOf) shows the star glyph on Good's badge */
export const qiIcon = (k, s = 22, star = false) => (QGLYPH[k] ? `<i class="qi q-${k}${star && k === "good" ? " star" : ""}" style="--s:${s}px"><svg viewBox="0 0 24 24" aria-hidden="true">${QGLYPH[star && k === "good" ? "star" : k]}</svg></i>` : "");
/** w50 the DIFFICULTY badge of a puzzle (1 easy, 2 medium, 3 hard): the same round badge as the classes, in green / amber / red (--q-good, --q-weak, --q-mistake),
 *  with signal bars inside (one, two or three filled), so the level reads without the colour too. */
export const diffIcon = (d, s = 18) => { const n = Math.max(1, Math.min(3, d | 0 || 2)); return `<i class="qi pz-dq d${n}" style="--s:${s}px" aria-hidden="true"><svg viewBox="0 0 24 24">${[0, 1, 2].map((k) => `<rect x="${6.2 + k * 4.6}" y="${15.8 - k * 3.6}" width="2.9" height="${2.8 + k * 3.6}" rx="1" fill="currentColor"${k < n ? "" : ' opacity=".38"'}/>`).join("")}</svg></i>`; };
