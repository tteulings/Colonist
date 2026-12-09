// v2.0.27 DYNAMIC THEMES, client side: once a finished game's review is final, ask the recap Function (mode "themes") in the background for up to two themes of its own,
// keep the answer in the saved review (R.vdAi, like R.recap: reopening the game does not ask again) and draw the ones that pass the strict check (src/review/verdict-ai.js)
// as extra "AI" lines in the why-verdict block (Overview and AI tab). The headline and the catalogue's lines never wait for this and never change: the AI lines are added
// when they arrive. Online only; never in a mid-game check. An older Function answers without "themes": the app then draws none (and asks again a day later).
import { RECAP_URL, recapLang } from "./review-recap.js";
import { recapFacts } from "./review/recap-facts.js";
import { vdThemesFor } from "./post-model.js";
import { ready } from "./post-ui.js";
import { themeFactsFor, validAiThemes, aiThemeHtml } from "./review/verdict-ai.js";
import { VD_WORDS, themeTitle } from "./review/verdict.js";

const tryv = (f, d = null) => { try { return f(); } catch (_) { return d; } };
const online = () => typeof navigator === "undefined" || navigator.onLine !== false;
const DAY = 864e5, BACKOFF = 120000, WAIT = 45000;
const norm = (s) => String(s ?? "").toLowerCase().replace(/\{[^}]*\}|\d+/g, "#").replace(/\s+/g, " ").trim();
/** the raw themes as kept in the saved review (bounded; validated again at every draw, never trusted) */
const keep = (list) => (Array.isArray(list) ? list.slice(0, 4).map((t) => ({ about: String(t?.about ?? "new").slice(0, 24), title: String(t?.title ?? "").slice(0, 80), line: String(t?.line ?? "").slice(0, 160), refs: (Array.isArray(t?.refs) ? t.refs : []).slice(0, 4).map((r) => String(r).slice(0, 60)), tone: String(t?.tone ?? "mid").slice(0, 8) })) : []);

export const VdAiMixin = {
  /** on unless localStorage katan_vd_ai = "0"; automated browsers (navigator.webdriver: the test runs) only with katan_vd_ai = "1", so a test never calls the live model by accident */
  _vdAiOn() {
    const v = tryv(() => localStorage.getItem("katan_vd_ai"), null);
    if (v === "0") return false; if (v === "1") return true;
    return !(typeof navigator !== "undefined" && navigator.webdriver);
  },
  _vdAiRec() { const a = this._rv?.vdAi; return a && a.pid === this._rvPid && a.lang === recapLang() ? a : null; },
  /** the AI themes that pass the check for the post-game model m (memoised on the record and the store) */
  _vdAiThemes(m) {
    const rec = this._vdAiRec(), S = m?.F, vd = S?.data?.vd; if (!rec?.themes?.length || !vd || !m.you) return [];
    const c = this._vdAiMemo; if (c && c.rec === rec && c.S === S && c.at === rec.at) return c.out;
    const lang = recapLang(), names = this.players.map((p) => tryv(() => this._rvNm?.(p.id), null) || p.name), facts = themeFactsFor(S, vd, names) || {};
    const ids = [vd.kind, ...(vd.sec || []).map((t) => t.id)], shownTitles = [];
    ids.forEach((id) => ["en", "nl"].forEach((lg) => { shownTitles.push(themeTitle(id, lg, {}), VD_WORDS[lg].head[id] || ""); }));
    // (a title is "already shown" when it equals a shown one up to its numbers)
    const out = validAiThemes(rec.themes, S, { lang, allowed: new Set(Object.keys(facts)) }).filter((t) => { const tt = norm(t.title.map((p) => (p.ref ? "#" : p.s)).join("")); return !shownTitles.some((x) => x && norm(x) === tt); });
    this._vdAiMemo = { rec, S, at: rec.at, out };
    return out;
  },
  /** the AI lines of the verdict block ("" when there are none) */
  _vdAiHtml(m, cls = "", skip = null) { // (skip: the themes the Spel tab's key points already carry, each on its item)
    const th = (tryv(() => this._vdAiThemes(m), []) || []).filter((t) => !skip?.has?.(`${t.about}|${t.title}`)); if (!th.length) return "";
    return `<ul class="px-vds px-vdas${cls}" data-vda data-i18n-skip aria-label="${recapLang() === "nl" ? "Door AI gevonden" : "Found by AI"}">${aiThemeHtml(th, m.F)}</ul>`;
  },
  /** the AI lines arrived: add them to every verdict block on screen that has none yet (no redraw, nothing else moves) */
  _vdAiPaint() {
    const el = this._rvEl; if (!el) return;
    const m = tryv(() => ready(this, this._rvPid).m); if (!m) return;
    if (this._rvTab === "game" && this._rvStep == null && el.querySelector("[data-kp-page]")) { tryv(() => this._rvDrawReview()); return; } // w44 the Spel tab merges the lines into its key points (src/post-home.js aiKeyLines) (a redraw; an open board is kept by _rvDrawReview)
    el.querySelectorAll(".px-vd:not(.kp-vd):not(.gm-vd1)").forEach((b) => { if (b.querySelector("[data-vda]")) return; const h = this._vdAiHtml(m, " in"); if (h) b.insertAdjacentHTML("beforeend", h); });
  },
  /** ask once per review, seat and language, in the background, when the numbers are final (the review complete, the luck run settled) */
  _vdAiKick() {
    try {
      const R = this._rv, pid = this._rvPid, lang = recapLang();
      if (!R || !this.winner || this._rvMid || !this._vdAiOn() || !online()) return;
      const rec = R.vdAi; if (rec && rec.pid === pid && rec.lang === lang && (rec.ok || Date.now() - rec.at < DAY)) return;
      // the numbers must be final: the review complete and the luck run done (or not running: stopped, paused, not available); else look again in a few seconds
      const LK = tryv(() => this._lkState()), luckBusy = !!LK && !LK.na && !LK.done && LK.run && !LK.paused && !LK.stopped;
      if (luckBusy || !tryv(() => this._rvReviewComplete?.(pid), false)) { if (!this._vdAiT) this._vdAiT = setTimeout(() => { this._vdAiT = null; if (this._rv === R) this._vdAiKick(); }, 5000); return; }
      const m = tryv(() => ready(this, pid).m), S = m?.F, vd = S?.data?.vd; if (!m?.you || !vd) return;
      const key = `${R.id || ""}|${pid}|${lang}`, J = this._vdAiJob; if (J && J.key === key && (J.busy || Date.now() - J.at < BACKOFF)) return;
      const names = this.players.map((p) => tryv(() => this._rvNm?.(p.id), null) || p.name), themeFacts = themeFactsFor(S, vd, names);
      const f = tryv(() => recapFacts(this, { themes: vdThemesFor(this) })); if (!f?.json || !themeFacts) return;
      const job = (this._vdAiJob = { key, at: Date.now(), busy: true }), ctl = typeof AbortController !== "undefined" ? new AbortController() : null, to = setTimeout(() => ctl?.abort(), WAIT);
      fetch(RECAP_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "themes", lang, facts: f.json, themeFacts }), signal: ctl?.signal })
        .then(async (r) => { let j = null; try { j = await r.json(); } catch (_) { j = null; } return r.ok ? j : null; })
        .then((j) => {
          clearTimeout(to); job.busy = false; job.at = Date.now();
          if (!j || this._rv !== R) return;                         // failed (rate, model, network): not kept, asked again after the back-off
          const has = Array.isArray(j.themes);                      // (an older Function answers a plain recap: no themes field)
          R.vdAi = { pid, lang, at: Date.now(), ok: has ? 1 : 0, themes: has ? keep(j.themes) : [] };
          try { this._rvSave?.(); } catch (_) { /* best effort */ }
          try { this._histSoon?.(); } catch (_) { /* best effort */ }
          if (this._rvPid === pid && recapLang() === lang) this._vdAiPaint();
        })
        .catch(() => { clearTimeout(to); job.busy = false; job.at = Date.now(); });
    } catch (e) { console.warn("vd ai", e); }
  },
};
