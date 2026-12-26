// v1.02 Post-game review, part 3: what the person sees.
//   · Missed chances in the end-of-game recap: one line each (turn · what was in reach · how much), at most
//     three per person, biggest first, nothing when nothing clear was found; a small "checking…" line while
//     the worker reads the game (a second or so, during the end-of-game transition).
//   · Show: the Replay jumps to that moment (the board just before the move), with a coaching card in the
//     replay's control panel: the hand, "Better: A · You did: B", one line of why, and the A/B score split in
//     the AI Lab's own table (same terms, colours and letters as its Choice step).
// Pass & play: each person gets their own lines under their name. Styles: themes/review.css.
import { rvMarks, rvPos } from "./review-game.js";
import { isNL } from "./i18n.js";
import { summarize, decide, totals } from "./sim/index.js";
import { tileOf } from "./sim/index.js";
const R5 = [["wood", "Lumber"], ["brick", "Brick"], ["sheep", "Wool"], ["wheat", "Grain"], ["ore", "Ore"]];
const TERM_COLOR = { vp: "#C0548A", prod: "#6E9A2A", win: "#E0A82E", eta: "#8A8F94", block: "#5B6B8C", leader: "#D9714E", own: "#8A8F94", steal: "#C99A2E", sets: "#C99A2E", build: "#3C75C6" };
export const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** v2.0.x end screen: patch a live element to match fresh HTML IN PLACE (attributes, text, deeper changes), so a progress tick that only moves a number
 *  does not rebuild the cards (no restarted animations, no re-decoded avatars, no flicker). A change that would insert or drop something with a listener
 *  (button, link, details) cannot be patched (its handlers are bound by the caller): morphKids returns false and the caller replaces the card as before. */
const BINDS = "button, a, details, input, [data-rvfs], [data-rsx], [data-rvtab], [data-rvostop], [data-rvogo], [data-rvlkstop], [data-rvlkgo], [data-rvshow], [data-rvreview]";
const OWN = "[data-rabox], .rsw-c"; // filled and redrawn by their own code (the review-again row, the win chance lines): the morph leaves their insides alone
const bindy = (n) => n.nodeType === 1 && (n.matches(BINDS) || !!n.querySelector(BINDS));
const dataSig = (e) => (e.matches(BINDS) ? [...e.attributes].map((q) => q.name).filter((q) => q.startsWith("data-")).sort().join() : ""); // which handler an element carries
function morphAttrs(a, b) {
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value && !(name === "open" && a.tagName === "DETAILS")) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === "open" && a.tagName === "DETAILS")) a.removeAttribute(name);
}
/** onNew(el): called for each element that was put in and carries listeners (the caller binds it); without it such a change returns false (replace the whole thing) */
export function morphKids(a, b, onNew = null) {
  const ac = [...a.childNodes], bc = [...b.childNodes];
  let ok = true;
  for (let i = 0; i < Math.max(ac.length, bc.length); i += 1) {
    const x = ac[i], y = bc[i];
    if (x && y && x.nodeType === y.nodeType && (x.nodeType !== 1 || (x.tagName === y.tagName && dataSig(x) === dataSig(y)))) {
      if (x.nodeType === 1) { morphAttrs(x, y); if (!x.matches(OWN) && !morphKids(x, y, onNew)) ok = false; } else if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue;
    } else {
      if ((x && bindy(x) && !onNew) || (y && bindy(y) && !onNew)) ok = false;
      if (y && onNew && bindy(y)) onNew(y);
      if (x && y) x.replaceWith(y); else if (y) a.appendChild(y); else x.remove();
    }
  }
  return ok;
}
export function morph(a, b, onNew = null) { morphAttrs(a, b); return morphKids(a, b, onNew); }
const f2 = (v) => (v == null || !Number.isFinite(v) ? "–" : (Math.abs(v) < 0.005 ? 0 : v).toFixed(2));
export const IC = {
  info: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  prev: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  next: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  back: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  step: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l10 7-10 7z" fill="currentColor"/></svg>`,
  chev: `<svg class="rv-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  review: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18l5-6 4 3 7-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9" cy="12" r="1.8" fill="currentColor"/><circle cx="13" cy="15" r="1.8" fill="currentColor"/></svg>`,
  eye: `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="10" cy="10" r="2.6" fill="currentColor"/></svg>`,
};

/** The A/B table: the AI Lab's compare block (sx-cmp), with the letters A (better) and B (what you did). */
export function cmpHtml(c) {
  if (!c) return "";
  const fv = (r, v) => (v == null ? "–" : r.div ? `÷${f2(v)}` : r.int || c.int ? String(Math.round(v)) : f2(v));
  const diff = (r) => (r.div ? (r.a < r.b ? "sooner" : r.a > r.b ? "later" : "=") : `${r.a - r.b >= 0 ? "+" : "−"}${r.int || c.int ? Math.round(Math.abs(r.a - r.b)) : f2(Math.abs(r.a - r.b))}`);
  const d = c.sa - c.sb;
  const dTot = `${d >= 0 ? "+" : "−"}${c.int ? Math.round(Math.abs(d)) : f2(Math.abs(d))}`;
  return `<div class="sx-cmp rv-cmp"><div class="sx-cmph"><span></span><b><span class="sx-win">A</span></b><b><span class="sx-win alt">B</span></b><span>A − B</span></div>
    ${c.rows.map((r) => `<div class="sx-cmpr"><span><i style="background:${TERM_COLOR[r.k] || "var(--accent)"}"></i>${esc(r.label)}</span><span>${fv(r, r.a)}</span><span>${fv(r, r.b)}</span><span class="d">${diff(r)}</span></div>`).join("")}
    <div class="sx-cmpr tot"><span>${esc(c.total || "Score")}</span><span>${c.int ? Math.round(c.sa) : f2(c.sa)}</span><span>${c.int ? Math.round(c.sb) : f2(c.sb)}</span><span class="d">${dTot}</span></div></div>`;
}
/** v1.11 the Plan under the step card: why A was stronger, from the position (src/review/why.js). Nothing when there is none. */
export function whyHtml(w) {
  if (!w?.plan) return "";
  return `<div class="rs-why"><div class="w-h"><b>Plan</b><small>likely reason, based on the position</small><button type="button" class="w-i" data-rvwhy aria-label="About the plan">${IC.info}</button></div>
    <p class="w1"><s>A</s><span>${esc(w.plan)}</span></p>${w.vs ? `<p class="w2"><s class="alt">B</s><span>${esc(w.vs)}</span></p>` : ""}
    ${w.chips?.length ? `<div class="w-chips">${w.chips.map((c) => `<span>${esc(c)}</span>`).join("")}</div>` : ""}</div>`;
}
const AIM = { s: "Settlements", c: "Cities", lr: "Longest road", la: "Largest army", dv: "Point cards", is: "New islands" };
const aimText = (a) => a?.src?.length ? a.src.slice(0, 2).map(([k, v]) => `${AIM[k]} (${v}%)`).join(" · ") : null;
/** v1.61 "Aims at": which points A's and B's futures go for, the usual next build, and the simple (Expert bot) choice. Old reviews have none: "". */
export function aimHtml(x, who, pct) {
  const A = x.aim?.A, B = x.aim?.B, S = x.simple;
  if (!A && !B && !S) return "";
  const ta = aimText(A), tb = aimText(B), ka = A?.src?.[0]?.[0], kb = B?.src?.[0]?.[0];
  const w = who === "You" ? "you" : who;
  const diff = ta && tb && ka !== kb ? `<p class="w3"><span>Better plan goes for ${esc(AIM[ka])}; ${w} went for ${esc(AIM[kb])}.</span></p>` : "";
  const nx = A?.nx ? `<p class="w2"><span>Usually next: ${esc(A.nx[0])} within 2 turns (${A.nx[1]} of ${A.nx[2]} futures that build).</span></p>` : "";
  const sm = !S ? "" : S.is === "A" ? `<p class="w2"><span>Better = also the simple choice.</span></p>` : S.is === "B" ? `<p class="w2"><span>The simple choice is what ${w === "you" ? "you" : who} played.</span></p>` : `<p class="w2"><span>Simple choice: ${esc(S.label)}${S.win != null ? ` · win chance ${pct(S.win)}` : ""}</span></p>`;
  return `<div class="rs-why rs-aim"><div class="w-h"><b>Aims at</b><small>where the points come from in the futures</small></div>${ta ? `<p class="w1"><s>A</s><span>${esc(ta)}</span></p>` : ""}${tb ? `<p class="w2"><s class="alt">B</s><span>${esc(tb)}</span></p>` : ""}${diff}${nx}${sm}</div>`;
}
const handHtml = (h) => `<div class="sx-hand rv-hand">${R5.map(([r, l]) => `<span class="sx-card r-${r}${h?.[r] ? "" : " zero"}"><b>${h?.[r] || 0}</b>${l}</span>`).join("")}</div>`;

/** "Road toward …" knows both the road and the corner it goes to: Show marks the road. */
const roadFirst = (f) => { const k = (q) => (q?.edge != null ? { edge: q.edge } : q); return { a: k(f.a), b: k(f.b) }; };

export const ReviewUiMixin = {
  /** Missed chances per person (pass & play: everyone who played; solo: you). */
  _rvGroups() {
    const res = this._rv?.res;
    if (!res?.findings) return [];
    const humans = this.players.filter((p) => p.isHuman);
    // v1.03: once the deep check is done, a person's lines are its biggest mistakes (v1.21: by the class the review shows)
    return humans.map((p) => ({ p, list: this._rvVerified?.(p.id) || res.findings.filter((f) => f.pid === p.id).sort((a, b) => b.size - a.size).slice(0, 3) })).filter((x) => x.list.length || this._rvReviewable?.());
  },

  /** The recap block (empty when there is nothing to say). v1.11: solo = ONE card, "Your game review": the button
   *  that opens the review first (with its progress ring), then the biggest chances missed; pass & play keeps the
   *  per-person "missed chances" lines. */
  _rvBlockHtml() {
    const R = this._rv;
    if (!R || !R.recs?.length || !this._rvCovered()) return "";
    const solo = !this.hotseat, me = solo ? this.players.find((p) => p.isHuman) : null;
    const head = (sm) => `<div class="rv1-h"><i class="rv-dot"></i><span class="rv1-tt">${solo ? "Your game review" : "Missed chances"}</span>${sm ? `<small>${sm}</small>` : ""}</div>`;
    const table = (this._rvScoreHtml?.() || "") + (this._rvWinCardHtml?.() || ""); // v1.48 the scorecard (points, accuracy, luck, why) and the win chance line: right under the result
    if (R.busy || (!R.res && R.recs.length)) {
      return `${table}<div class="rv1 gs-revcard rv-wait" role="status">${head(`<span class="rv-spin" aria-hidden="true"></span>checking…`)}<p class="rv1-lead">Looking for moves where another choice was clearly better. This takes a few seconds.</p>${me ? this._rvReviewRowHtml?.(me) || "" : ""}</div>`;
    }
    const groups = this._rvGroups();
    if (!groups.length) return table;
    // pass & play: "Review for [Rosa] [You]": one person at a time (the phone holder first)
    let shown = groups, seg = "";
    if (this.hotseat && groups.length > 1) {
      const sel = groups.some((g) => g.p.id === this._rvFor) ? this._rvFor : (groups.find((g) => g.p.id === this.viewerId) || groups[0]).p.id;
      this._rvFor = sel;
      shown = groups.filter((g) => g.p.id === sel);
      seg = this._rvForSeg(sel);
    }
    return table + seg + shown.map(({ p, list }) => {
      const full = this._rvReviewComplete?.(p.id) && !this._rvStale?.(p.id);
      const lead = list.length ? (solo ? (full ? "Your biggest mistakes. Tap one to see it on the board." : "Quick look while the full review runs. Tap one to see it on the board.") : "")
        : full && this._rvBadCount?.(p.id) ? `${this._rvBadCount(p.id)} of your moves could be better. Open the review to step through ${this._rvBadCount(p.id) > 1 ? "them" : "it"}.`
        : full || this.hotseat ? "No clear mistake found in this game." : "The full review checks every move of yours with a deep Monte Carlo (100 futures a move, 20 turns ahead).";
      if (solo) return `<div class="rv1 gs-revcard rv1-cta" data-rvp="${p.id}">${this._rvReviewRowHtml?.(p) || ""}${this._raBox?.() || ""}</div>`; // v1.48 just the way in: the numbers are in the scorecard above
      const sumHtml = "";
      return `<div class="rv1${solo ? " gs-revcard" : ""}" data-rvp="${p.id}"><div class="rv1-h"><i class="rv-dot"></i><span class="rv1-tt">${solo ? "Your game review" : `<span class="pc-${p.id} rv-who">${esc(p.name)}</span> · missed chances`}</span><small>${list.length ? (list[0].verified ? "deep Monte Carlo check" : "") : ""}</small></div>
      ${sumHtml}${lead ? `<p class="rv1-lead">${lead}</p>` : ""}
      ${solo ? (this._rvReviewRowHtml?.(p) || "") + (this._raBox?.() || "") : ""}
      ${list.map((f, k) => `<button type="button" class="rv1-row" data-rvshow="${p.id}:${k}" aria-label="${this._rvTW()} ${f.t}: ${esc(f.line)}, ${esc(f.gain)}. Show"><span class="t">${this._rvTW()} ${f.t}</span><span class="x">${esc(f.line)}</span><span class="g">${esc(f.gain)}</span>${IC.chev}</button>`).join("")}
      ${solo ? "" : this._rvReviewRowHtml?.(p) || ""}</div>`;
    }).join("");
  },

  /** Fill (or refresh) the block in the open recap. */
  _rvRender() {
    const ov = this._stOverlay;
    if (!ov || !ov.isConnected) return;
    let box = ov.querySelector("[data-rvbox]");
    if (!box) return;
    // v2.0.x a phase of the review ends: the cards that stay (scorecard, win chance) are patched in place, only what really changed is put in (and bound); nothing flashes
    const html = this._rvBlockHtml();
    if (box.firstElementChild) {
      const tmp = document.createElement("div"); tmp.innerHTML = html;
      const fresh = []; morphKids(box, tmp, (y) => fresh.push(y));
      ov.querySelector(".gs-rank")?.classList.toggle("rsc-off", !!box.querySelector(".rsc"));
      fresh.forEach((y) => { const par = y.parentNode, nx = y.nextSibling, w = document.createElement("div"); w.appendChild(y); this._rvBindBox(w, ov); par.insertBefore(y, nx); });
      this._rvChipSync?.();
      return;
    }
    box.innerHTML = html;
    ov.querySelector(".gs-rank")?.classList.toggle("rsc-off", !!box.querySelector(".rsc")); // v1.48 the scorecard has the ranking: the podium would say it twice
    this._rvBindBox(box, ov);
  },
  _rvBindBox(box, ov) {
    box.querySelectorAll("[data-rvshow]").forEach((b) => b.addEventListener("click", () => { const [pid, k] = b.dataset.rvshow.split(":").map(Number); this._rvShow(pid, k); }));
    this._rvBindReview?.(box);
    this._raBind?.(box);
    this._rvBindTable?.(box);
    this._rvWinBind?.(box);
    this._rvChipSync?.();
    box.querySelectorAll("[data-rvfor]").forEach((b) => b.addEventListener("click", () => {
      const pid = +b.dataset.rvfor;
      if (pid === this._rvFor) return;
      const go = () => { this._rvFor = pid; this._rvRender(); };
      if (this._rvGateOk(pid)) go(); else this._hsGate?.(pid, "Missed chances", go);
    }));
  },

  // ── Show: the replay at that moment, with the coaching card ──
  _rvShow(pid, k) { this._rvShowList(this._rvGroups().find((x) => x.p.id === pid)?.list || [], k, pid); },
  _rvShowList(list, k, pid) {
    const f = list[k];
    if (!f || !this._st) return;
    if (!this._rpUi) this._rpStart("replay");
    const ui = this._rpUi;
    if (!ui) return;
    if (this._rp) { window.clearTimeout(this._rp.timer); this._rp.playing = false; }
    ui.classList.add("rv-show");
    ui.querySelector(".gs-rp-dice")?.replaceChildren();
    const ctl = ui.querySelector(".gs-rp-ctl");
    const who = this.players[pid];
    const solo = !this.hotseat;
    const when = { seven: "end of your turn", robber: "your robber", knight: "start of your turn" }[f.kind] || "your turn";
    ctl.innerHTML = `<div class="rvs"><div class="rvs-body" tabindex="0">
      <div class="rvs-top"><i class="rv-dot"></i><div><b>${this._rvTW()} ${f.t} · ${solo ? when : esc(who.name)}</b><small>${f.verified ? "Deep Monte Carlo check · " : ""}${f.markLabel || "Missed chance"} ${k + 1} of ${list.length}${f.gainLong ? ` · ${esc(f.gainLong)}` : ""}</small></div></div>
      ${handHtml(f.hand)}
      <div class="rvs-vs"><div class="better"><span class="sx-win">A</span><small>Better</small><b>${esc(f.better)}</b></div><div><span class="sx-win alt">B</span>${solo || who.name === "You" ? "<small>You did</small>" : `<small data-i18n-skip>${esc(who.name)} ${isNL() ? "deed" : "did"}</small>`}<b>${esc(f.did)}</b></div></div>
      <p class="rvs-why">${esc(f.why)}</p>
      ${cmpHtml(f.cmp)}</div>
      <div class="rvs-nav"><button type="button" class="rv-btn" data-rvnav="-1"${k ? "" : " disabled"}>‹ Prev</button><button type="button" class="rv-btn pri" data-rvback>${this._rvBackToReview ? "Back to review" : "Back to results"}</button><button type="button" class="rv-btn" data-rvnav="1"${k < list.length - 1 ? "" : " disabled"}>Next ›</button></div>
    </div>`;
    ctl.querySelector("[data-rvback]").addEventListener("click", () => this._rpExit());
    ctl.querySelectorAll("[data-rvnav]").forEach((b) => b.addEventListener("click", () => this._rvShowList(list, k + Number(b.dataset.rvnav), pid)));
    // the board fits the room the card leaves, at the moment just before the move
    const cv = ui.querySelector(".gs-rp-board canvas"), br = cv.parentElement.getBoundingClientRect();
    this._rpOpen(cv, Math.round(br.width), Math.round(br.height));
    this._rpSeek(f.s, f.e); this._rvShowZoom(f.focus, Math.round(br.width), Math.round(br.height));
    { // the win chances of this moment: what the review measured for the move you made (B on the card), else the estimate. (They stood still at those of the start.)
      const put = (p, exact) => { if (!ui.isConnected || this._rvShowF !== f) return; ui.querySelectorAll(".gs-vpr").forEach((row) => { const el = row.querySelector(".gs-vpw"), v = p?.[+row.dataset.pid]; el.className = `gs-vpw${v == null ? " wait" : exact ? " exact" : " est"}`; el.textContent = v == null ? "…" : `${exact ? "" : "≈"}${Math.round(v * 100)}%`; el.title = exact ? "From the Game review (deep Monte Carlo)" : "Estimate"; }); };
      this._rvShowF = f; const sum = f.seats?.length === this.players.length ? f.seats.reduce((a, b) => a + b, 0) : 0, O = this._rp?.odds; if (sum) put(f.seats.map((v) => v / sum), true); else if (O && !O.na) { put(null); O.at(f.s, f.e).then((p) => put(p || O.get(f.s), false)); }
    }
    const st = this._st, maxV = Math.max(this.winPoints, ...st.vp[st.N]);
    ui.querySelectorAll(".gs-vpr").forEach((row) => { const v = st.vp[Math.min(f.s, st.N)][+row.dataset.pid]; row.querySelector("b").style.width = `${(v / maxV) * 100}%`; row.querySelector(".gs-vpv").textContent = v; });
    const glow = ui.querySelector(".gs-rp-glow");
    glow.setAttribute("viewBox", `0 0 ${Math.round(br.width)} ${Math.round(br.height)}`);
    (this._rpMarks = () => { glow.innerHTML = this._rvMarks(f.focus); })();
    this.boardRenderer?.requestDraw?.();
  },

  /** w111 Close enough to read: where the whole map would be too small in this box, the part round the marks, always as large. Both boards use the same place (g._rvNear). */
  _rvShowZoom(focus, w, h) {
    focus = focus && roadFirst(focus);
    const g = this.geometry, pts = [focus?.a, focus?.b].filter(Boolean).map((f) => rvPos(g, f)), fit = this.view, near = 38 / g.hexSize; this._rvNear = null;
    if (!pts.length || fit.scale >= near) return;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), m = g.hexSize * 1.3, X = [Math.min(...xs) - m, Math.max(...xs) + m], Y = [Math.min(...ys) - m, Math.max(...ys) + m], sc = Math.max(fit.scale, Math.min(near, w / (X[1] - X[0]), h / (Y[1] - Y[0])));
    const mid = (lo, hi, off, size) => { const a = -off / fit.scale + size / 2 / sc, b = (size - off) / fit.scale - size / 2 / sc; return Math.max(a, Math.min(b, (lo + hi) / 2)); }, x = mid(...X, fit.offsetX, w), y = mid(...Y, fit.offsetY, h); // no further than the edge of the map
    this._rvNear = { x, y, px: sc * g.hexSize }; this.view = { scale: sc, offsetX: w / 2 - x * sc, offsetY: h / 2 - y * sc };
    this.boardRenderer?.resync?.(); this.boardRenderer?.invalidateStatic?.();
  },

  /** A (better: teal ring + letter) and B (what was done: white dashed ring) on the board. */
  _rvMarks(focus) {
    if (!focus) return ""; focus = roadFirst(focus);
    return `<g class="rv-marks">${rvMarks(this, { same: true, x: {} }, focus.a, focus.b, { away: true })}</g>`; // w111 the same marks as on a step, on either board
  },
};

/** Put the block into the recap, right under the three highlights. */
export function installReviewUi(Cls) {
  const P = Cls.prototype;
  const orig = P._stShowOverlay;
  P._stShowOverlay = function (...a) {
    const r = orig.apply(this, a);
    try {
      const ov = this._stOverlay;
      this._rsOpen = null;
      const anchor = ov?.querySelector(".gs-recap") || ov?.querySelector(".gs-ov"); // v1.11: its own card under the result
      if (anchor && this._rv?.recs?.length && this._rvCovered()) {
        const box = document.createElement("div");
        box.dataset.rvbox = "";
        anchor.after(box);
        this._rvRender();
      }
    } catch (e) { console.warn("review", e); }
    return r;
  };
}
