// Pass & play (hot-seat), the game's half (moved from src/hotseat.js; the cover, the hand-off and the direct asks are the page's
// src/hotseat-ui.js): who is at the table, whose private cards may be shown, and which human must hold the phone now. A mixin on GameCore's
// subclasses (the page's game, src/sim/node.js's HeadlessGame), installed with defineProperties (the `hotseat` getter stays a getter).
export const HotseatMixin = {
  /** More than one human at the table (Classic only): pass & play is on. */
  get hotseat() {
    return !!this.players && this.players.filter((p) => p.isHuman).length > 1;
  },

  /** The human whose private cards the screen shows ("you"): the viewer in pass & play, else the only human. */
  _me() {
    const ps = this.players;
    if (!ps) return undefined;
    if (this.hotseat) {
      const v = ps[this.viewerId];
      if (v?.isHuman) return v;
    }
    return ps.find((p) => p.isHuman);
  },

  /** Seat 0 of a solo game is "You" (log grammar: "You discard" vs "Blaauw discards"). */
  _you(p) {
    return !!p?.isHuman && !this.hotseat;
  },

  /** May the screen show this player's hidden information (dev cards, secret points)? */
  _seesPrivate(p) {
    if (!p?.isHuman) return false;
    if (!this.hotseat) return true;
    return p.id === this.viewerId && !this.handHidden;
  },

  /** Which human must hold the phone right now (null: only bots act, or nobody). */
  _hsTarget() {
    if (!this.hotseat || this.winner || this.onboardingHold || !this.players?.length) return null;
    if (this.pendingDiscard?.player?.isHuman) return this.pendingDiscard.player.id;
    const pit = this.pendingIncomingTrade;
    if (pit?.to?.isHuman) return pit.to.id;
    // ⚓ Seafarers: a person picks their gold card (also on someone else's roll)
    const gold = this.sea?.gold?.find((x) => this.players[x.pid] && this._isInteractive(this.players[x.pid]));
    if (gold) return gold.pid;
    const cur = this.currentPlayer;
    if (!cur || !this._isInteractive(cur)) return null;
    if (this.setupPhase) return this.setupAction ? cur.id : null;
    return cur.id;
  },

  /** Another human answers for a moment (a trade made to them, a discard): the turn owner's buttons wait. */
  _hsAway() {
    if (!this.hotseat) return false;
    const t = this._hsTarget();
    return t != null && t !== this.currentPlayer?.id;
  },

  /** The seat the phone belongs to right now (null: only bots act): its chip is the lit one, whatever the turn owner is. */
  _hsActiveSeat() { return this.hotseat ? this._hsTarget() : null; },

// <<HotseatMixin>>
};
