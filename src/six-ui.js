// 5–6 players: the six-up player strip and the Special Building Phase controls (window ticker, Skip).
// A mixin on ColonistFullGame (installed by game.js). Styles: themes/six.css, all scoped to
// .six-up / [data-seats] / .sbp-* so the 2–4 player chrome is untouched.
import { icon, avatarSvg, awardStat } from "./themes/manager.js";
import { framedAvatar, profileLabel } from "./bot-profile-ui.js"; // v1.04 bot profile frame
import { SBP_WINDOW_MS, RESOURCES as RES, DEV_CARD_TYPES as DEV } from "./sim/index.js";
const sum = (o) => RES.reduce((a, r) => a + (o[r] || 0), 0);
const CROWN = `<svg class="sx-crown" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="#FFD25A" stroke="#7A4B12" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

export const SixUiMixin = {
  /** The new-game dialog is open: the Special Building window's countdown waits (src/sim/rules/six-sbp.js _sbpBusy). */
  _uiModalOpen() {
    return !!document.querySelector(".newgame-modal");
  },

  /** 5–6 players: the strip shows six compact chips in one row. */
  _sixUp() {
    return (this.players?.length || 0) >= 5;
  },

  /** v2.0.31 The points leaders (public points, at least 3): every seat on the highest score wears the crown, so a tie
   *  still shows who is ahead (it used to vanish on a tie). Returns the seat indexes (empty before anyone has 3). */
  _sixLeader() {
    const vps = this.players.map((p) => this.displayVictoryPoints(p));
    const max = Math.max(...vps);
    return max >= 3 ? vps.flatMap((v, i) => (v === max ? [i] : [])) : [];
  },

  /** Seats that build between turns right now (or just did, until the next roll): a small hammer mark. */
  _sbpMarkedSeats() {
    if (this.sbp) return this.sbp.human ? [this.currentPlayerIndex] : [];
    if (this.sbpRecent && this.phase === "pre_roll") return this.sbpRecent.seats;
    return [];
  },

  /** Key of everything the six-up chips show beyond the 4-player key (turn owner, marks, leader). */
  _sixKey() {
    return `${this._turnOwnerIndex()}:${this._sbpMarkedSeats().join(",")}:${this.sbp ? "sbp" : ""}`;
  },

  /** One six-up chip (design option A): avatar with a points badge, full name, cards + development cards. */
  _sixChip(player, { active, ready, vp, cards, dev, leader, building, awards, over, feats }) {
    if (this.settings?.board === "double") { dev = 0; feats = ""; awards = ""; } // w51 Roar Special at 5-6: points and hand only on the chip (the rest is in its tap sheet)
    const cls = `pchip six pc-${player.id}${active ? " active" : ""}${ready ? " ready" : ""}${leader ? " leader" : ""}${building ? " building" : ""}`;
    return `<div class="${cls}" data-seat="${player.id}" role="button" tabindex="0" aria-label="${player.name}: ${vp} points, ${cards} cards, ${dev} development cards${leader ? ", in the lead" : ""}${building ? ", building" : ""}${profileLabel(this, player)}"${player.fullName && !player.isHuman ? ` title="${player.fullName}"` : ""}>
      <div class="sx-av">${framedAvatar(this, player)}<b class="sx-vp">${vp}</b>${leader ? CROWN : ""}${building ? `<span class="sx-sbp">${icon("build")}</span>` : ""}</div>
      <div class="pn">${player.short || player.name}</div>
      <div class="mini"><span data-stat="cards"${over ? ` class="warn" title="more than ${this._discardLimit()}: hands back half on a 7"` : ""}>${icon("cards")}${cards}</span>${dev ? `<span>${icon("devcard")}${dev}</span>` : ""}</div>
      ${feats ? `<div class="mini feats">${feats}</div>` : ""}
      ${awards ? `<div class="bdg">${awards}</div>` : ""}</div>`;
  },

  /** Six-up chips for the whole table (called from renderScoreboard). */
  _sixChips() {
    const readyIds = this.rush && !this.setupPhase ? this.rush.ready : null;
    const owner = this._turnOwnerIndex();
    const marks = this._sbpMarkedSeats();
    const leaders = this._sixLeader();
    return this.players.map((p, idx) => {
      // v0.75: knights played (> 0) and road length (3+) on their own line, only when there is something to show;
      // a held award is that number on a gold "+2" pill, so the separate monochrome award marks are no longer needed
      const lr = this.longestRoadHolder === p.id, la = this.largestArmyHolder === p.id;
      const feats = awardStat("knights", p.knightsPlayed, la, `${p.knightsPlayed} knight${p.knightsPlayed === 1 ? "" : "s"} played${la ? " · Largest army (+2 points)" : ""}`, "knight")
        + awardStat("road", p.longestRoadLength, lr, `Longest road ${p.longestRoadLength}${lr ? " · Longest road (+2 points)" : ""}`, this.sea ? "tradeRoute" : "road");
      const awards = "";
      return this._sixChip(p, {
        active: idx === owner && !this.winner && !(this.isRush() && !this.setupPhase),
        ready: !!readyIds?.includes(p.id),
        vp: this.displayVictoryPoints(p),
        cards: sum(p.resources),
        over: sum(p.resources) > this._discardLimit(),
        dev: DEV.reduce((s, t) => s + p.devCards[t] + p.newDevCards[t], 0) + p.devVictoryPoints, // public count, VP cards included
        leader: leaders.includes(idx),
        building: marks.includes(idx),
        awards,
        feats,
      });
    }).join("");
  },

  /** Strip attributes: data-seats on the strip and the app (CSS hooks for 5–6 seats). */
  _sixStripAttrs() {
    const n = String(this.players?.length || 0);
    if (this.playerStrip) {
      this.playerStrip.dataset.seats = n;
      this.playerStrip.classList.toggle("six-up", this._sixUp());
    }
    if (this.app && this.app.dataset.seats !== n) this.app.dataset.seats = n;
  },

  // ── Special Building Phase: your window ──
  _sbpWindowOpen() {
    return !!(this.sbp?.human && this.currentPlayer?.isHuman && !this.winner);
  },

  /** Whose turn starts after the build window: { short: "Van Geelen next", long: "Van Geelen is next" }. */
  _sbpNext() {
    const s = this.sbp;
    if (!s) return { short: "", long: "" };
    const p = this.players[(s.after + 1) % this.players.length];
    return this._you(p) ? { short: "your turn next", long: "Your turn is next", then: "Then you" } : { short: `${p.name} next`, long: `${p.name} is next`, then: `Then ${p.name}` };
  },

  /** The ticker line while your window is open (plain text for the desktop prompt). */
  _sbpStatus() {
    const next = this._sbpNext();
    const before = /^your/.test(next.short) ? "before your turn" : `before ${next.short.replace(/ next$/, "")}'s turn`;
    return this.sbp?.human?.built ? `Build more or tap Done · ${next.short}` : `Build or buy ${before} · no trading or cards`;
  },

  _sbpTickerHtml() {
    const s = this.sbp;
    const next = this._sbpNext().short;
    const head = s?.human?.built ? "Build more or tap Done" : "Your build window";
    return `<span class="tk-main"><b>${head}</b> <span class="sbp-sub"><span aria-hidden="true">· </span>${next}</span></span><span class="sbp-time" aria-hidden="true"></span>`;
  },

  /** The countdown (seconds + a thin bar under the ticker); paused while you pick or place something. */
  _sbpPaintTimer() {
    const t = document.querySelector("#ticker");
    const h = this.sbp?.human;
    if (!t) return;
    const on = !!h && this._sbpWindowOpen();
    t.classList.toggle("sbp-ticker", on);
    if (!on) return;
    const left = Math.max(0, Math.min(1, h.leftMs / SBP_WINDOW_MS));
    t.style.setProperty("--sbp-left", left.toFixed(3));
    document.querySelector("#sbpSkipBtn")?.style.setProperty("--sbp-left", left.toFixed(3)); // w51 the Skip button drains with the window too
    t.classList.toggle("sbp-held", this._sbpBusy());
    const el = t.querySelector(".sbp-time");
    if (el) el.textContent = `${Math.ceil(h.leftMs / 1000)}s`;
  },

  /** Main button: Skip (Done after a build) instead of Roll / End turn while your window is open. */
  _renderSbpControls() {
    const open = this._sbpWindowOpen();
    const slot = document.querySelector(".primary-slot");
    let btn = document.querySelector("#sbpSkipBtn");
    if (!btn && slot && open) {
      slot.insertAdjacentHTML("beforeend", `<button id="sbpSkipBtn" class="btn mainbtn sbp-skip" type="button" title="Skip (S)" hidden><span class="sx-l"></span><small class="sx-s"></small></button>`);
      btn = slot.querySelector("#sbpSkipBtn");
      btn.addEventListener("click", () => this.sbpSkip());
    }
    this.app?.classList.toggle("sbp-open", open);
    document.querySelector("#dock")?.classList.toggle("sbp-open", open);
    if (btn) {
      btn.hidden = !open;
      if (open) {
        const label = this.sbp.human.built ? "Done" : "Skip";
        const sub = this._sbpNext().then; // w51 "Then you" / "Then Blaauw": short enough for a 360 px button in Dutch too
        if (btn.__k !== label + sub) {
          btn.__k = label + sub;
          btn.querySelector(".sx-l").textContent = label;
          btn.querySelector(".sx-s").textContent = sub;
          btn.setAttribute("aria-label", `${label}: ${sub}`);
        }
        btn.disabled = !!this.devPick;
        if (this.rollDiceBtn) this.rollDiceBtn.style.display = "none";
        if (this.endTurnBtn) this.endTurnBtn.style.display = "none";
        if (this.waitingBar) this.waitingBar.hidden = true;
      }
    }
    // Build lit, Trade and Cards quiet: only building and buying are allowed in the window
    document.querySelector("#mBuildBtn")?.classList.toggle("sbp-lit", open);
    document.querySelector("#tradeBankBtn")?.classList.toggle("sbp-off", open);
    document.querySelector("#mCardsBtn")?.classList.toggle("sbp-off", open);
    this._sbpPaintTimer();
  },
};
