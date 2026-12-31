// DOM motion effects (Web Animations API) — dice, card flights, steal flip, development-card reveal,
// badge transfer, confetti, turn spotlight. Durations/easings come from the active theme's motion
// personality (theme.motion, see SPEC §2). With reduced motion every effect becomes a short
// cross-fade to its end state; the information (who got what) stays visible in the Journal.
// Effects never block input: game flow is driven by the game's own timers, not by these animations.
import { look as seasonLook } from "./season.js"; // w92 the seasonal look
const FLAKE_SVG = `<svg viewBox="-10 -10 20 20" width="14" height="14" aria-hidden="true" style="display:block"><g stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" fill="none" style="filter:drop-shadow(0 0 1px rgba(40,70,100,.6))">${[0, 60, 120].map((a) => `<g transform="rotate(${a})"><path d="M0,-8.5 V8.5 M-2.6,-6.2 L0,-4 L2.6,-6.2 M-2.6,6.2 L0,4 L2.6,6.2"/></g>`).join("")}</g></svg>`;
import { motionReduced, dieSvg, cardSvg, cardBackSvg, icon } from "./manager.js";
import { DEV_NAME } from "./art-util.js";
import { RESOURCES } from "../sim/index.js";

const rect = (el) => el?.getBoundingClientRect?.();
const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

export class Fx {
  constructor(game) {
    this.game = game;
    this.layer = document.getElementById("fxLayer");
    if (!this.layer) {
      this.layer = document.createElement("div");
      this.layer.id = "fxLayer";
      document.body.appendChild(this.layer);
    }
  }

  get M() { return this.game.theme.motion; }
  get reduced() { return motionReduced(); }
  /** v1.99: bots on Fast ("Snel"): the dice are quicker and a bot's gain is a pulse on its portrait, not five cards in the air (the card art is the costly part
   *  of a roll: each flying card is an SVG with the whole card drawing in it). Your own cards still fly. */
  get fast() { return !!this.game.botStepMs && this.game.botStepMs() <= 450; }

  /** WAAPI with the theme's tempo; reduced motion → 220 ms cross-fade to the end state. */
  A(el, frames, o) {
    if (this.reduced) {
      const last = frames[frames.length - 1];
      const end = Object.fromEntries(Object.entries(last).filter(([k]) => k !== "offset" && k !== "easing"));
      frames = [{ ...end, opacity: o.from0 ? 0 : last.opacity ?? 1 }, { ...end }];
      o = { ...o, duration: 220, delay: Math.min(o.delay || 0, 200), iterations: 1, easing: "linear" };
    } else {
      o = { ...o, duration: o.duration * this.M.k, delay: (o.delay || 0) * this.M.k };
    }
    delete o.from0;
    return el.animate(frames, { fill: "both", ...o });
  }

  actor(html, x, y, w, cls = "") {
    const el = document.createElement("div");
    el.className = `fx-actor ${cls}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    if (w) el.style.width = `${w}px`;
    el.innerHTML = html;
    this.layer.appendChild(el);
    return el;
  }

  /** Remove `els` once `ms` (theme tempo) has passed. */
  later(els, ms) {
    const k = this.reduced ? 0.4 : this.M.k;
    window.setTimeout(() => els.forEach((e) => e.remove()), ms * k + 60);
  }

  boardRect() { return rect(this.game.canvas) || { left: 0, top: 0, width: innerWidth, height: innerHeight }; }

  /** v0.96: where the dice come to rest — the dice chip's two die slots (or the room it takes before the first roll):
   *  { x, y (first die, top left), d (die size), step (die pitch / d), sx, sy (sum) }, or null (no chip). */
  diceTarget() {
    let chip = document.getElementById("lastDiceDisplay");
    // v1.04: the chip is hidden before the first roll of a turn; measure an invisible stand-in in its place
    // (same markup) instead of guessing its size, so the dice land exactly where the chip will show them
    if (chip && chip.style.display === "none") {
      const ghost = chip.cloneNode(false);
      ghost.removeAttribute("id");
      ghost.style.cssText = "display:flex;visibility:hidden";
      ghost.innerHTML = `${dieSvg(1, "die-svg")}${dieSvg(1, "die-svg")}<span class="sum">8</span><span class="dl"></span><button class="stats-btn" type="button"></button>`;
      chip.after(ghost);
      const t = this.diceTargetOf(ghost);
      ghost.remove();
      return t;
    }
    return this.diceTargetOf(chip);
  }

  diceTargetOf(chip) {
    let r = chip && chip.style.display !== "none" ? rect(chip) : null;
    const dies = r ? chip.querySelectorAll(".die-svg") : [];
    if (r && dies.length === 2) {
      const a = rect(dies[0]), b = rect(dies[1]), sm = chip.querySelector(".sum"), sr = sm ? rect(sm) : null;
      return { x: a.left, y: a.top, d: a.width, step: (b.left - a.left) / a.width, sx: sr ? sr.left : b.right + 6, sy: sr ? sr.top + (sr.height - a.width) / 2 : a.top };
    }
    const lt = document.querySelector("#boardWrap .lefttop");
    r = r || (lt ? rect(lt) : null);
    if (!r || (!r.width && !r.right)) return null; // (an empty .lefttop has no width: its right edge is where the chip goes)
    const h = 44, d = 30, atLeft = lt && getComputedStyle(lt).alignItems === "flex-start", left = atLeft ? r.left : r.right - 132, top = r.top + (h - d) / 2;
    return { x: left + 8, y: top, d, step: 1.2, sx: left + 8 + d * 2.5, sy: top };
  }

  // ── dice tumble + bounce ────────────────────────────────────────────────
  /** Plays the dice landing on (d1, d2). Returns the time (ms) after which the result should apply. */
  diceRoll(d1, d2) {
    // v1.04: one copy of the result. The tumbling dice land exactly
    // on the chip's dice slots and are swapped for them in the same frame; there is no separate floating sum badge
    // (it used to land 2–4 px off the chip's own sum, so "66" / "88" showed for ~0.5 s). The chip's contents stay
    // hidden (.fx-hold) until the dice land — also in Rush, where the chip is re-rendered at the moment of the roll.
    // v1.99: every read (board, chip, dice slots) first, the writes (.fx-hold, the tumbling dice) after: one layout for the whole roll instead of a forced one per step
    const br = this.boardRect();
    const sp = this.fast && !this.reduced ? 0.7 : 1; // v1.99: on Fast the dice come to rest in 0.7 of the time
    const chipEl = document.getElementById("lastDiceDisplay");
    const chip = this.diceTarget();
    chipEl?.classList.add("fx-hold");
    chipEl?.classList.remove("land");
    const tumble = chip ? Math.max(chip.d, 28) : Math.max(34, Math.min(50, br.width * 0.05));
    const size = chip ? chip.d : tumble, k = size / tumble;
    const ex = chip ? chip.x : br.left + br.width / 2 - size, ey = chip ? chip.y : br.top + Math.min(br.height * 0.14, 90);
    const land = this.reduced ? 60 : 880 * this.M.k * sp, /* w112 reduced motion: the result at once */ thrown = !!this.game?._b3d?.throwDice?.(d1, d2, land, this.reduced); // w90 two real dice on the 3D table: then none fly over the page
    const dice = thrown ? [] : [d1, d2].map((fin, i) => {
      const el = this.actor(`<div class="die3">${[1, 2, 3, 4, 5, 6].map((n) => `<div class="face" data-n="${n}">${dieSvg(n)}</div>`).join("")}</div>`, 0, 0, tumble, "fx-die");
      el.style.height = `${tumble}px`;
      // the actor is `tumble` wide and scales about its centre: shift so its scaled box lands on the slot
      const off = (tumble - size) / 2;
      const tx = ex + i * size * (chip ? chip.step : 1.15) - off, ty = ey + (chip ? 0 : i * 6) - off;
      // w112 calm: one short throw from just beside the chip, one landing and a small settle; no long flight over the board, no rows of bounces
      const sx = Math.max(br.left + 4, tx - size * 3.4), sy = ty - size * (chip ? 0.9 : 1.4);
      const kf = [
        { transform: `translate(${sx}px,${sy - i * 6}px) rotate(${-150 + i * 30}deg) scale(${k * 0.92})`, offset: 0, easing: "cubic-bezier(.3,.6,.5,1)" },
        { transform: `translate(${tx - size * 0.22}px,${ty}px) rotate(${-14 + i * 6}deg) scale(${k})`, offset: 0.62, easing: "ease-out" },
        { transform: `translate(${tx - size * 0.06}px,${ty - size * 0.08}px) rotate(-3deg) scale(${k})`, offset: 0.82, easing: "ease-in-out" },
        { transform: `translate(${tx}px,${ty}px) rotate(0deg) scale(${k})`, offset: 1 },
      ];
      this.A(el, kf, { duration: 760 * sp, delay: i * 60 * sp });
      el.querySelectorAll(".face").forEach((fc, n) => {
        if (this.reduced) { fc.style.opacity = n + 1 === fin ? 1 : 0; return; }
        this.A(fc, [0, 1, 2, 3].map((s) => ({ opacity: s === 3 ? +(n + 1 === fin) : +((n + s * (i + 2)) % 6 === 0), offset: [0, 0.2, 0.42, 0.62][s], easing: "steps(1,end)" })).concat([{ opacity: +(n + 1 === fin), offset: 1 }]), { duration: 760 * sp, delay: i * 60 * sp }); // three faces in the air, the rolled one from the landing on
      });
      return el;
    });
    // hand-over: one frame after the game has rendered the chip (it does so at the returned time), swap the tumbling
    // dice for the chip's own — same place, same size, so nothing moves — and pop the total in
    window.setTimeout(() => requestAnimationFrame(() => {
      dice.forEach((e) => e.remove());
      const c = document.getElementById("lastDiceDisplay");
      if (c) { c.classList.remove("fx-hold"); void c.offsetWidth; c.classList.add("land"); }
    }), land + 20);
    this.later(dice, 1500);
    return land;
  }

  // ── resources fly tile → hand (+n) ──────────────────────────────────────
  /** gainByPlayer: [{wood:1,...}, …] for the roll `number`. */
  flyResources(gainByPlayer, number) {
    const g = this.game;
    const br = this.boardRect();
    const cw = Math.max(30, Math.min(46, br.width * 0.04));
    let stagger = 0;
    gainByPlayer.forEach((gain, pid) => {
      Object.entries(gain).forEach(([res, n]) => {
        if (!n) return;
        // source: a producing hex of that resource next to this player
        const hex = g.geometry.hexes.find((h) => h.number === number && h.resource === res && h.id !== g.robberHexId && h.nodes.some((nid) => g.geometry.nodes[nid].owner === pid)) ||
          g.geometry.hexes.find((h) => h.number === number && h.resource === res);
        const cr = br; // the canvas rect read once above (v1.99: not once per card)
        const sp = hex ? g.worldToScreen(hex.center.x, hex.center.y) : { x: br.width / 2, y: br.height / 2 };
        const scaleX = cr.width / g.boardWidth, scaleY = cr.height / g.boardHeight;
        const src = { x: cr.left + sp.x * scaleX, y: cr.top + sp.y * scaleY };
        for (let i = 0; i < n; i += 1) {
          const delay = 250 + stagger * 160;
          stagger += 1;
          window.setTimeout(() => this.flyOne(res, src, pid, cw, i === n - 1 ? n : 0), delay * (this.reduced ? 0.2 : this.M.k));
        }
      });
    });
  }

  targetFor(pid, res) {
    const g = this.game;
    if (g.players[pid]?.isHuman && (g._seesPrivate?.(g.players[pid]) ?? true)) {
      const card = document.querySelector(`#resourceCardStrip .card[data-card="${res}"]`);
      if (card && card.offsetParent) return card;
    }
    return g.playerAnchor(pid);
  }

  flyOne(res, src, pid, cw, plusN) {
    const target = this.targetFor(pid, res);
    const humanHand = this.game.players[pid]?.isHuman && (this.game._seesPrivate?.(this.game.players[pid]) ?? true);
    if (this.fast && !humanHand && !this.reduced) { // v1.99: no card in the air for a bot's gain on Fast: its portrait pulses (and says +n) as the card would have arrived
      window.setTimeout(() => this.pulse(pid, res, plusN), 300 * this.M.k);
      return;
    }
    const tr = rect(target);
    if (!tr) return;
    const dst = center(tr);
    const el = this.actor(cardSvg(res), src.x - cw / 2, src.y - cw * 0.7, cw, "fx-card");
    const dx = dst.x - src.x, dy = dst.y - src.y;
    const human = this.game.players[pid]?.isHuman && (this.game._seesPrivate?.(this.game.players[pid]) ?? true);
    const endScale = human ? Math.min(1.2, tr.width / cw) : 0.55;
    this.A(el, [
      { transform: "translate(0,0) scale(.2) rotate(0deg)", opacity: 0, offset: 0 },
      { transform: `translate(${dx * 0.06}px,${-cw * 1.1}px) scale(1.15) rotate(-8deg)`, opacity: 1, offset: 0.3, easing: this.M.inOut },
      { transform: `translate(${dx * 0.55}px,${dy * 0.35 - cw}px) scale(1) rotate(8deg)`, offset: 0.6, easing: this.M.inOut },
      { transform: `translate(${dx}px,${dy}px) scale(${endScale}) rotate(0deg)`, opacity: 1, offset: 0.95 },
      { transform: `translate(${dx}px,${dy}px) scale(${endScale}) rotate(0deg)`, opacity: 0, offset: 1 },
    ], { duration: 1000 });
    this.later([el], 1050);
    window.setTimeout(() => this.pulse(pid, res, plusN), 1000 * (this.reduced ? 0.25 : this.M.k));
  }

  /** The arrival of a card: the target pulses, and says +n after the last one. */
  pulse(pid, res, plusN) {
    const t = this.targetFor(pid, res);
    if (!t) return;
    const tr2 = plusN ? rect(t) : null; // read before the pulse starts (v1.99: no forced layout between the animation and the +n)
    this.A(t, [{ transform: "scale(1)" }, { transform: "scale(1.16) rotate(-4deg)", offset: 0.5 }, { transform: "scale(1)" }], { duration: 400, easing: this.M.pop, fill: "none" });
    if (plusN) this.plus(t, plusN, tr2);
  }

  plus(target, n, r = rect(target)) {
    if (!r) return;
    const el = this.actor(`+${n}`, r.left + r.width / 2, Math.max(28, r.top - 6), 0, "fx-plus");
    this.A(el, [{ opacity: 0, transform: "translate(-50%,10px) scale(.6)" }, { opacity: 1, transform: "translate(-50%,-6px) scale(1.1)", offset: 0.4 }, { opacity: 1, transform: "translate(-50%,-14px) scale(1)", offset: 0.8 }, { opacity: 0, transform: "translate(-50%,-24px) scale(1)" }], { duration: 900, easing: this.M.out });
    this.later([el], 950);
  }

  // ── steal: card flips to the thief ──────────────────────────────────────
  steal(thiefId, victimId, res, showFace) {
    const g = this.game;
    const from = rect(g.playerAnchor(victimId)), to = rect(g.playerAnchor(thiefId));
    if (!from || !to) return;
    const cw = 52;
    const a = center(from), b = center(to);
    const el = this.actor(`<div class="flip"><div class="back">${cardBackSvg()}</div><div class="front">${cardSvg(res)}</div></div>`, a.x - cw / 2, a.y - cw * 0.7, cw, "fx-card fx-steal");
    const midX = (a.x + b.x) / 2 - a.x, midY = Math.min(a.y, b.y) - a.y + 90;
    this.A(el, [
      { transform: "translate(0,0) scale(.5) rotate(-10deg)", opacity: 0 },
      { transform: `translate(${midX}px,${midY}px) scale(1.2) rotate(0)`, opacity: 1, offset: 0.3, easing: this.M.pop },
      { transform: `translate(${midX}px,${midY}px) scale(1.25)`, offset: 0.7 },
      { transform: `translate(${b.x - a.x}px,${b.y - a.y}px) scale(.55) rotate(6deg)`, opacity: 0.9 },
    ], { duration: 1300, easing: this.M.inOut });
    if (showFace && !this.reduced) {
      this.A(el.querySelector(".back"), [{ transform: "rotateY(0)" }, { transform: "rotateY(0)", offset: 0.3 }, { transform: "rotateY(90deg)", offset: 0.45 }, { transform: "rotateY(90deg)" }], { duration: 1300 });
      this.A(el.querySelector(".front"), [{ transform: "rotateY(-90deg)" }, { transform: "rotateY(-90deg)", offset: 0.45 }, { transform: "rotateY(0)", offset: 0.6, easing: this.M.pop }, { transform: "rotateY(0)" }], { duration: 1300 });
    } else if (showFace) {
      el.querySelector(".back").style.opacity = 0;
    } else {
      el.querySelector(".front").style.opacity = 0;
    }
    this.later([el], 1350);
  }

  // ── development card reveal ─────────────────────────────────────────────
  devReveal(type) {
    const br = this.boardRect();
    const cw = Math.max(110, Math.min(170, br.width * 0.16));
    const cx = br.left + br.width / 2, cy = br.top + br.height * 0.45;
    const rays = this.actor("", cx, cy, 0, "fx-rays");
    const el = this.actor(`<div class="flip"><div class="back">${cardBackSvg()}</div><div class="front">${cardSvg(type, true)}</div></div>`, cx - cw / 2, cy - cw * 0.7, cw, "fx-card fx-dev");
    const lbl = this.actor(`${DEV_NAME[type] || "Card"}!`, cx, cy + cw * 0.78, 0, "fx-devlbl");
    this.A(el, [{ transform: "translateY(160px) scale(.6)", opacity: 0 }, { transform: "translateY(0) scale(1)", opacity: 1, offset: 0.35, easing: this.M.pop }, { transform: "translateY(-4px) scale(1.08)", offset: 0.7 }, { transform: "translateY(0) scale(1.05)" }], { duration: 1300, easing: this.M.out });
    if (!this.reduced) {
      this.A(el.querySelector(".back"), [{ transform: "rotateY(0)" }, { transform: "rotateY(0)", offset: 0.35 }, { transform: "rotateY(90deg)", offset: 0.5 }, { transform: "rotateY(90deg)" }], { duration: 1300 });
      this.A(el.querySelector(".front"), [{ transform: "rotateY(-90deg)" }, { transform: "rotateY(-90deg)", offset: 0.5 }, { transform: "rotateY(0)", offset: 0.68, easing: this.M.pop }, { transform: "rotateY(0)" }], { duration: 1300 });
      this.A(rays, [{ opacity: 0, transform: "translate(-50%,-50%) rotate(0) scale(.4)" }, { opacity: 0, offset: 0.45 }, { opacity: 1, transform: "translate(-50%,-50%) rotate(40deg) scale(1)", offset: 0.7 }, { opacity: 0.8, transform: "translate(-50%,-50%) rotate(80deg) scale(1.05)" }], { duration: 1500, easing: this.M.out });
    } else {
      el.querySelector(".back").style.opacity = 0;
      rays.style.display = "none";
    }
    this.A(lbl, [{ opacity: 0, transform: "translate(-50%,8px)" }, { opacity: 1, transform: "translate(-50%,0)" }], { duration: 400, delay: 950, easing: this.M.pop });
    const all = [rays, el, lbl];
    window.setTimeout(() => all.forEach((e) => this.A(e, [{ opacity: 1 }, { opacity: 0 }], { duration: 350 })), 2300 * (this.reduced ? 0.6 : this.M.k));
    this.later(all, 2750);
  }

  /** A bought development card: face-up, it glides from the Buy button into your hand (no splash). */
  devToHand(type, fromRect) {
    const target = document.querySelector(`#resourceCardStrip .card[data-dev="${type}"]`) || document.querySelector("#resourceCardStrip");
    const tr = rect(target);
    if (!tr) return;
    const cw = Math.max(40, Math.min(64, tr.width || 56));
    const src = fromRect ? center(fromRect) : { x: innerWidth / 2, y: tr.top - 80 };
    const dst = center(tr);
    const el = this.actor(cardSvg(type), src.x - cw / 2, src.y - cw * 0.7, cw, "fx-card fx-devfly");
    const dx = dst.x - src.x, dy = dst.y - src.y;
    this.A(el, [
      { transform: "translate(0,0) scale(.5)", opacity: 0 },
      { transform: `translate(${dx * 0.4}px,${dy * 0.4 - 40}px) scale(1.1)`, opacity: 1, offset: 0.45, easing: this.M.inOut },
      { transform: `translate(${dx}px,${dy}px) scale(1)`, opacity: 1, offset: 0.92 },
      { transform: `translate(${dx}px,${dy}px) scale(1)`, opacity: 0 },
    ], { duration: 750, easing: this.M.out });
    this.later([el], 800);
  }

  // ── badge transfer (Longest road / Largest army) ────────────────────────
  badge(kind, fromId, toId) {
    const g = this.game;
    const to = rect(g.playerAnchor(toId));
    if (!to) return;
    const br = this.boardRect();
    const from = fromId != null ? rect(g.playerAnchor(fromId)) : { left: br.left + br.width / 2 - 20, top: br.top + br.height / 2 - 20, width: 40, height: 40 };
    const a = center(from), b = center(to);
    const s = 48;
    const el = this.actor(icon(kind), a.x - s / 2, a.y - s / 2, s, "fx-badge");
    el.style.height = `${s}px`;
    const dx = b.x - a.x, dy = b.y - a.y;
    this.A(el, [
      { transform: "translate(0,0) scale(1) rotate(0)", opacity: fromId != null ? 1 : 0 },
      { transform: "translate(0,-10px) scale(1.3) rotate(-10deg)", opacity: 1, offset: 0.2, easing: this.M.inOut },
      { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 60}px) scale(1.5) rotate(10deg)`, offset: 0.55, easing: this.M.inOut },
      { transform: `translate(${dx}px,${dy}px) scale(1.1) rotate(0)`, offset: 0.85, easing: this.M.out },
      { transform: `translate(${dx}px,${dy}px) scale(.8) rotate(0)`, opacity: 0 },
    ], { duration: 1300 });
    this.later([el], 1350);
    window.setTimeout(() => {
      const t = g.playerAnchor(toId);
      if (t) this.A(t, [{ boxShadow: "0 0 0 0 rgba(255,210,70,0)" }, { boxShadow: "0 0 0 12px rgba(255,210,70,.6)", offset: 0.5 }, { boxShadow: "0 0 0 3px rgba(255,210,70,0)" }], { duration: 700, easing: this.M.out, fill: "none" });
    }, 1050 * (this.reduced ? 0.2 : this.M.k));
  }

  // ── victory confetti ────────────────────────────────────────────────────
  confetti(container) {
    if (this.reduced || !container) return;
    const cols = this.game.theme.confettiColors || ["#D9714E", "#E2C27A", "#3CA9B0"];
    const flakes = !!seasonLook()?.flakes;
    const r = rect(container);
    let seed = 9;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 36; i += 1) {
      const el = document.createElement("i");
      el.className = "fx-conf";
      el.style.left = `${(i * 37) % Math.max(200, r.width)}px`;
      el.style.background = cols[i % cols.length];
      // w92 the seasonal look: a few of them are snowflakes (Christmas)
      if (flakes && i % 6 === 2) { el.style.background = "none"; el.style.width = el.style.height = "14px"; el.innerHTML = FLAKE_SVG; }
      container.appendChild(el);
      const x = (rnd() - 0.5) * 160, rot = 360 + rnd() * 540, fall = r.height * (0.75 + rnd() * 0.2);
      el.animate([{ transform: "translate(0,-30px) rotate(0)", opacity: 1 }, { transform: `translate(${x * 0.6}px,${fall * 0.45}px) rotate(${rot * 0.5}deg)`, offset: 0.5 }, { transform: `translate(${x}px,${fall}px) rotate(${rot}deg)`, opacity: 0 }],
        { duration: (1500 + rnd() * 400) * this.M.k * 1.4, delay: 150 + rnd() * 300, easing: "cubic-bezier(.3,.1,.6,1)", fill: "both" });
      window.setTimeout(() => el.remove(), 3200);
    }
  }

  /** Pop-in for an element (game-over panel, trophy). */
  pop(el, delay = 0) {
    if (el) this.A(el, [{ transform: "scale(.7)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 600, delay, easing: this.M.pop, from0: true });
  }

  // ── turn spotlight ──────────────────────────────────────────────────────
  spotlight(pid) {
    const g = this.game;
    const anchor = g.playerAnchor(pid);
    // v0.81: no full-screen dim any more ("heavy fade between turns"): the board and your hand stay
    // fully visible while the bots play; the new player's chip pops and the banner slides in instead.
    const banner = document.getElementById("turnBanner"), shown = !!(banner && banner.offsetParent); // v1.99: the layout read comes before the first animation starts
    if (anchor) this.A(anchor, [{ transform: "scale(1)" }, { transform: "scale(1.06)", offset: 0.6 }, { transform: "scale(1)" }], { duration: 600, delay: 200, easing: this.M.pop, fill: "none" });
    if (shown) this.A(banner, [{ transform: "translateY(-12px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }], { duration: 600, easing: this.M.pop, fill: "none" });
  }
  // ── Year of Plenty / Monopoly: public cards fly bank → player / opponents → player ──
  /** Where the bank cards leave from: that resource's chip in the supply bar, else the bank bar, else board top. */
  bankSource(res) {
    const bar = document.getElementById("supplyOverview");
    const lbl = document.querySelector(`#resourceCardStrip .bk-lbl[data-bk="${res}"]`);
    const chip = bar?.querySelectorAll(".r")[RESOURCES.indexOf(res)];
    const r = rect([lbl, chip, bar].find((e) => e && e.offsetParent));
    if (r) return center(r);
    const br = this.boardRect();
    return { x: br.left + br.width / 2, y: br.top + 20 };
  }

  /** A short, staggered flight of one public (face-up) card; ~650 ms. Purely visual. */
  flyPublic(res, src, pid, delay, plusN) {
    const k = this.reduced ? 0.2 : this.M.k;
    window.setTimeout(() => {
      const target = this.targetFor(pid, res);
      const tr = rect(target);
      if (!tr) return;
      const cw = Math.max(30, Math.min(46, this.boardRect().width * 0.04));
      const dst = center(tr), dx = dst.x - src.x, dy = dst.y - src.y;
      const human = this.game.players[pid]?.isHuman && (this.game._seesPrivate?.(this.game.players[pid]) ?? true);
      const endScale = human ? Math.min(1.2, tr.width / cw) : 0.55;
      const el = this.actor(cardSvg(res), src.x - cw / 2, src.y - cw * 0.7, cw, "fx-card");
      this.A(el, [
        { transform: "translate(0,0) scale(.3) rotate(-6deg)", opacity: 0, offset: 0 },
        { transform: `translate(${dx * 0.1}px,${dy * 0.1}px) scale(1.1) rotate(-6deg)`, opacity: 1, offset: 0.2, easing: this.M.inOut },
        { transform: `translate(${dx * 0.6}px,${dy * 0.6 - cw * 0.6}px) scale(1) rotate(6deg)`, offset: 0.6, easing: this.M.inOut },
        { transform: `translate(${dx}px,${dy}px) scale(${endScale}) rotate(0deg)`, opacity: 1, offset: 0.92 },
        { transform: `translate(${dx}px,${dy}px) scale(${endScale}) rotate(0deg)`, opacity: 0, offset: 1 },
      ], { duration: 650 });
      this.later([el], 700);
      window.setTimeout(() => {
        const t = this.targetFor(pid, res);
        if (!t) return;
        const tr2 = plusN ? rect(t) : null;
        this.A(t, [{ transform: "scale(1)" }, { transform: "scale(1.16) rotate(-4deg)", offset: 0.5 }, { transform: "scale(1)" }], { duration: 300, easing: this.M.pop, fill: "none" });
        if (plusN) this.plus(t, plusN, tr2);
      }, 600 * k);
    }, delay * k);
  }

  /** gained: ["wood","ore"] taken from the bank by player pid. */
  yearOfPlenty(pid, gained) {
    if (!gained?.length) return;
    const tally = {};
    gained.forEach((r) => { tally[r] = (tally[r] || 0) + 1; });
    const seen = {};
    gained.forEach((res, i) => {
      seen[res] = (seen[res] || 0) + 1;
      this.flyPublic(res, this.bankSource(res), pid, 120 + i * 170, seen[res] === tally[res] ? tally[res] : 0);
    });
  }

  /** collected cards of `res` go to pid; sources cycle over all opponents (so no per-player hand info leaks). */
  monopoly(pid, res, collected) {
    if (!(collected > 0)) return;
    const others = this.game.players.filter((p) => p.id !== pid);
    const n = Math.min(collected, 6);
    for (let i = 0; i < n; i += 1) {
      const a = rect(this.game.playerAnchor(others[i % others.length].id));
      if (!a) continue;
      this.flyPublic(res, center(a), pid, 120 + i * 110, i === n - 1 ? collected : 0);
    }
  }
  // ── Road Building: each free road / ship draws on along its edge with a small "free" tag ──
  /** pid placed a free road (or ship) on edge `edgeId`; `idx` staggers the 2nd piece of a bot's play. ~520 ms, purely visual. */
  freeRoad(pid, edgeId, idx = 0, ship = false) {
    const g = this.game, e = g.geometry?.edges?.[edgeId], br = rect(g.canvas);
    if (!e || !br || !br.width || !g.view) return;
    const [a, b] = e.nodes.map((n) => g.worldToScreen(g.geometry.nodes[n].x, g.geometry.nodes[n].y));
    const kx = br.width / (g.boardWidth || br.width), ky = br.height / (g.boardHeight || br.height);
    const x1 = br.left + a.x * kx, y1 = br.top + a.y * ky, x2 = br.left + b.x * kx, y2 = br.top + b.y * ky;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    if (mx < br.left || mx > br.right || my < br.top || my > br.bottom) return;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const col = g.players[pid]?.color || "#5ab8d8";
    const lw = Math.max(4, g.geometry.hexSize * g.view.scale * kx * 0.17);
    const delay = idx * 280, red = this.reduced;
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "fx-actor fx-freeroad");
    svg.setAttribute("width", innerWidth); svg.setAttribute("height", innerHeight);
    svg.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;overflow:visible";
    const mk = (stroke, w, op) => {
      const l = document.createElementNS(NS, "line");
      l.setAttribute("x1", x1); l.setAttribute("y1", y1); l.setAttribute("x2", x2); l.setAttribute("y2", y2);
      l.setAttribute("stroke", stroke); l.setAttribute("stroke-width", w); l.setAttribute("stroke-linecap", "round");
      l.setAttribute("opacity", op); svg.appendChild(l); return l;
    };
    const glow = mk("#fff6d8", lw * 2.1, 0), line = mk(col, lw * 1.25, 0);
    line.setAttribute("stroke-dasharray", `${len} ${len}`);
    this.layer.appendChild(svg);
    const tag = this.actor(`<span style="display:block;font:800 ${ship ? 10 : 11}px/1 system-ui,sans-serif;letter-spacing:.08em;padding:3px 7px;border-radius:99px;background:#fff6d8;color:#5a4410;border:1.5px solid ${col};box-shadow:0 2px 6px rgba(0,0,0,.3);white-space:nowrap">FREE</span>`, mx, my - lw * 2.2 - 10, 0, "fx-freetag");
    tag.style.transform = "translate(-50%,-50%)"; tag.style.pointerEvents = "none"; tag.style.opacity = 0;
    const o = (d) => ({ fill: "both", delay: delay * (red ? 0.2 : this.M.k), duration: d });
    if (red) {
      line.animate([{ opacity: 0 }, { opacity: 1 }], o(220));
      tag.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1 }], { ...o(900), fill: "both" });
      window.setTimeout(() => { svg.remove(); tag.remove(); }, delay * 0.2 + 1000);
      return;
    }
    const k = this.M.k;
    line.animate([{ strokeDashoffset: len, opacity: 1 }, { strokeDashoffset: 0, opacity: 1 }], { ...o(460 * k), easing: this.M.inOut });
    line.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { ...o(1500 * k), delay: (delay + 0) * k });
    glow.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.55 }, { opacity: 0 }], o(700 * k));
    svg.animate([{ transform: "scale(1)", transformOrigin: `${mx}px ${my}px` }, { transform: "scale(1.06)", transformOrigin: `${mx}px ${my}px`, offset: 0.7 }, { transform: "scale(1)", transformOrigin: `${mx}px ${my}px` }], { ...o(520 * k), easing: this.M.pop });
    tag.animate([
      { opacity: 0, transform: "translate(-50%,-30%) scale(.5)" },
      { opacity: 1, transform: "translate(-50%,-50%) scale(1.1)", offset: 0.25 },
      { opacity: 1, transform: "translate(-50%,-70%) scale(1)", offset: 0.7 },
      { opacity: 0, transform: "translate(-50%,-110%) scale(1)" }], { ...o(1100 * k), delay: (delay + 180) * k });
    window.setTimeout(() => { svg.remove(); tag.remove(); }, (delay + 1400) * k + 100);
  }
}
