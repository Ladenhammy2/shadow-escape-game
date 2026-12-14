// shadow.js — the pursuer. Replays the player's recorded path `gap` seconds
// behind. Every AGGRO_EVERY seconds a tier raises: the gap floor shrinks and
// (from tier 2) the shadow gains lunges — short surges through your trail.
// It ghosts terrain: your recorded path was by definition traversable.

const AGGRO_EVERY = 30;         // seconds between aggression tiers
const GAP_START = 0.9;          // initial follow delay (s) — looms at the left edge
const GAP_STEP = 0.14;          // gap floor reduction per tier
const GAP_MIN = 0.42;           // hardest floor
const LUNGE_TIER = 2;           // tier at which lunges begin
const LUNGE_EVERY = 7.5;        // mean seconds between lunges
const LUNGE_TIME = 0.85;        // lunge duration
const CATCH_DX = 30, CATCH_DY = 64;
const DIM_PUSH = 0.7;           // seconds a dim orb knocks the shadow back
const ARRIVE_SPEED = 560;       // world u/s the shadow slides in at

export class Shadow {
  constructor() { this.reset(); }

  reset() {
    this.buf = [];              // {t, x, y, ph, air, sl}
    this.gap = GAP_START;
    this.gapFloor = GAP_START;
    this.tier = 0;
    this.lungeT = 0;            // remaining lunge time
    this.lungeIn = LUNGE_EVERY; // countdown to next lunge
    this.justLunged = false;    // edge flag for FX/audio
    this.x = 0; this.y = 0; this.runPhase = 0; this.airBlend = 0; this.sliding = 0;
    this.trail = [];            // recent positions for the tendril ribbon
    this.trailT = 0;
    this.active = false;        // becomes true once the gap can be satisfied
  }

  record(p, t) {
    this.buf.push({ t, x: p.x, y: p.y, ph: p.runPhase, air: p.airBlend, sl: p.sliding ? 1 : 0 });
    // drop history beyond reach
    const cutoff = t - (this.gap + 3);
    while (this.buf.length && this.buf[0].t < cutoff) this.buf.shift();
  }

  at(t) {
    const b = this.buf;
    if (!b.length || t <= b[0].t) return b[0] || null;
    if (t >= b[b.length - 1].t) return b[b.length - 1];
    // buffer steps are uniform 120Hz → index directly
    const i = Math.min(b.length - 2, Math.max(0, Math.floor((t - b[0].t) / (b[1].t - b[0].t))));
    const e0 = b[i], e1 = b[i + 1];
    const f = Math.min(1, Math.max(0, (t - e0.t) / (e1.t - e0.t || 1)));
    return {
      x: e0.x + (e1.x - e0.x) * f, y: e0.y + (e1.y - e0.y) * f,
      ph: e0.ph + (e1.ph - e0.ph) * f,
      air: e0.air + (e1.air - e0.air) * f,
      sl: e0.sl,
    };
  }

  update(dt, player, t) {
    // aggression ramp
    this.tier = Math.floor(t / AGGRO_EVERY);
    this.gapFloor = Math.max(GAP_MIN, GAP_START - this.tier * GAP_STEP);

    // lunges
    this.justLunged = false;
    if (this.tier >= LUNGE_TIER) {
      this.lungeIn -= dt;
      if (this.lungeIn <= 0) {
        this.lungeIn = LUNGE_EVERY * (0.75 + Math.random() * 0.5);
        this.lungeT = LUNGE_TIME;
        this.justLunged = true;
      }
    }
    if (this.lungeT > 0) this.lungeT -= dt;

    // lunge depth grows with tier — early lunges graze, late ones kill
    const lungeFrac = Math.max(0.08, 0.30 - this.tier * 0.045);
    const want = this.lungeT > 0 ? this.gapFloor * lungeFrac : this.gapFloor;
    this.gap += (want - this.gap) * Math.min(1, dt * (this.lungeT > 0 ? 6 : 1.2));

    this.record(player, t);
    const tt = t - this.gap;
    let e;
    if (this.buf.length && tt <= this.buf[0].t) {
      // still arriving from off-screen left — slides in on the same line
      const miss = Math.min(4, this.buf[0].t - tt);
      const x = this.buf[0].x - miss * ARRIVE_SPEED;
      e = { x, y: this.buf[0].y, ph: x / 26, air: 0, sl: 0 };
    } else {
      e = this.at(tt);
    }
    if (!e) return;
    this.active = true;
    this.x = e.x; this.y = e.y; this.runPhase = e.ph; this.airBlend = e.air; this.sliding = e.sl;

    // tendril trail for the renderer
    this.trailT += dt;
    if (this.trailT > 0.045) {
      this.trailT = 0;
      this.trail.push({ x: this.x - 6, y: this.y - 55 });
      if (this.trail.length > 14) this.trail.shift();
    }
  }

  pushBack() { this.gap = Math.min(this.gap + DIM_PUSH, GAP_START * 2); }

  caughtBy(player) {
    return this.active &&
      Math.abs(player.x - this.x) < CATCH_DX &&
      Math.abs((player.y - 50) - (this.y - 50)) < CATCH_DY;
  }

  proximity(player) {
    // 0 = far, 1 = at your heels
    const d = player.x - this.x;
    return Math.max(0, Math.min(1, 1 - d / 420));
  }
}
