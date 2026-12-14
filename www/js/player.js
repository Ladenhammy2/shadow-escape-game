// player.js — runner physics + the procedural silhouette figure.
// drawFigure is shared: the shadow pursuer renders the same figure, tinted.
import { GROUND_Y } from './world.js';
import { sfx } from './audio.js';

export const GRAV = 3100;
const JUMP_V = 1040;
const JUMP_CUT = 0.45;        // velocity kept when jump released early
const RUN_BASE = 430, RUN_MAX = 640, RUN_RAMP = 7;
const COYOTE = 0.09, BUFFER = 0.12;

export const FIGURE_H = 104;  // total figure height in world units
const LEG = { thigh: 26, shin: 26 };
const HIP_Y = -LEG.thigh - LEG.shin + 6;

export class Player {
  constructor() { this.reset(0); }

  reset(x) {
    this.x = x; this.y = GROUND_Y; this.vx = RUN_BASE; this.vy = 0;
    this.onGround = true; this.coyote = 0; this.buffer = 0;
    this.sliding = false; this.runPhase = 0; this.airBlend = 0;
    this.landSquash = 0; this.dead = false; this.speed = RUN_BASE;
  }

  update(dt, input, world) {
    // --- horizontal ---
    const target = input.mode === 'manual'
      ? (input.right ? RUN_MAX : input.left ? -RUN_MAX * 0.6 : 0)
      : this.speed;
    this.vx += (target - this.vx) * Math.min(1, dt * 10);
    this.x += this.vx * dt;
    if (input.mode === 'auto' && this.speed < RUN_MAX)
      this.speed = Math.min(RUN_MAX, this.speed + RUN_RAMP * dt);

    // --- slide (grounded only) ---
    this.sliding = input.slideHeld && this.onGround;

    // --- jump: buffer + coyote ---
    if (input.jumpPressed) { this.buffer = BUFFER; input.jumpPressed = false; }
    if (this.buffer > 0 && (this.onGround || this.coyote > 0)) {
      this.vy = -JUMP_V; this.onGround = false; this.coyote = 0; this.buffer = 0;
      this.sliding = false; sfx.jump();
    }
    this.buffer = Math.max(0, this.buffer - dt);
    if (!input.jumpHeld && this.vy < 0) this.vy *= Math.pow(JUMP_CUT, dt * 60 / 6);

    // --- vertical ---
    this.vy += GRAV * dt;
    const prevY = this.y;
    this.y += this.vy * dt;
    const land = world.landingY(this.x, prevY, this.y, this.vy);
    if (land !== null) {
      if (!this.onGround && this.vy > 700) { this.landSquash = 1; sfx.land(); }
      this.y = land; this.vy = 0; this.onGround = true; this.coyote = COYOTE;
    } else if (this.onGround) {
      // still supported? walk-off starts the fall (coyote window covers it)
      const sup = world.groundAt(this.x, this.y + 4);
      if (sup !== Infinity && sup - this.y < 12) this.y = sup;
      else this.onGround = false;
      this.coyote = COYOTE;
    } else {
      this.coyote = Math.max(0, this.coyote - dt);
    }

    // --- animation state ---
    this.landSquash = Math.max(0, this.landSquash - dt * 6);
    const air = this.onGround ? 0 : 1;
    this.airBlend += (air - this.airBlend) * Math.min(1, dt * 12);
    if (this.onGround && !this.sliding)
      this.runPhase += this.vx * dt / 26;   // stride length ≈ leg length
  }

  hitbox() {
    const h = this.sliding ? 52 : FIGURE_H - 6;
    return { x0: this.x - 13, x1: this.x + 13, y0: this.y - h, y1: this.y };
  }
}

/* ================= silhouette figure =================
   Anchored at the feet. Everything drawn in pure black (or tint).
   pose: { phase, airBlend (0 ground→1 air), slide (0..1), squash (0..1) }
*/
function ik(ax, ay, bx, by, la, lb, bend) {
  // 2-bone chain: returns joint pos so chain reaches (bx,by); bend = knee dir
  let dx = bx - ax, dy = by - ay;
  let d = Math.hypot(dx, dy);
  const maxD = la + lb - 0.001;
  if (d > maxD) { const s = maxD / d; dx *= s; dy *= s; bx = ax + dx; by = ay + dy; d = maxD; }
  const cosA = Math.max(-1, Math.min(1, (d * d + la * la - lb * lb) / (2 * d * la)));
  const a = Math.acos(cosA);
  const base = Math.atan2(dy, dx);
  const jx = ax + Math.cos(base + a * bend) * la;
  const jy = ay + Math.sin(base + a * bend) * la;
  return { jx, jy, bx, by };
}

function limb(ctx, ax, ay, jx, jy, bx, by, w1, w2) {
  ctx.lineWidth = w1;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(jx, jy); ctx.stroke();
  ctx.lineWidth = w2;
  ctx.beginPath(); ctx.moveTo(jx, jy); ctx.lineTo(bx, by); ctx.stroke();
}

const lerp = (a, b, t) => a + (b - a) * t;

export function drawFigure(ctx, o) {
  // o: {x, y(feet), phase, airBlend, slide, squash, color, flip}
  const color = o.color || '#000';
  ctx.save();
  ctx.translate(o.x, o.y);
  if (o.flip) ctx.scale(-1, 1);
  const sq = o.squash || 0;
  ctx.scale(1 + sq * 0.25, 1 - sq * 0.18);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineCap = ctx.lineJoin = 'round';

  const slide = o.slide || 0, air = o.airBlend || 0, ph = o.phase || 0;

  if (slide > 0.5) {
    // — slide pose: body low & horizontal, legs folded forward —
    const hipX = 6, hipY = -26, shX = -34, shY = -20;
    limb(ctx, hipX, hipY, shX, shY, 0, 0, 15, 15);          // torso as one thick line
    ctx.beginPath(); ctx.arc(shX - 10, shY - 8, 11, 0, 7); ctx.fill(); // head fwd
    limb(ctx, hipX, hipY, hipX + 24, -34, hipX + 44, -20, 12, 10);     // front leg fwd
    limb(ctx, hipX, hipY, hipX + 18, -14, hipX + 38, -4, 12, 10);      // back leg low
    limb(ctx, shX, shY, shX + 16, -30, shX + 34, -34, 9, 8);           // arm reaching
    ctx.restore();
    return;
  }

  // torso lean: more when airborne
  const lean = 0.22 + air * 0.30;
  const hipX = 0, hipY = HIP_Y + air * 10;
  const shX = hipX + Math.sin(lean) * 46, shY = hipY - Math.cos(lean) * 46;
  const headX = shX + Math.sin(lean) * 14, headY = shY - Math.cos(lean) * 14;

  // ---- legs (behind leg drawn first, slightly thinner) ----
  const stride = 34, lift = 22;
  const legTgt = (p, grounded) => ({
    x: hipX + Math.cos(p) * stride * (grounded ? 1 : 0.6),
    y: -Math.max(0, Math.sin(p)) * lift - (grounded ? 0 : 14),
  });
  const pA = ph, pB = ph + Math.PI;

  // air pose: front knee up, rear leg trailing bent
  const tA = air > 0.02
    ? { x: hipX + lerp(legTgt(pA, 1).x, 30, air), y: lerp(legTgt(pA, 1).y, -34, air) }
    : legTgt(pA, true);
  const tB = air > 0.02
    ? { x: hipX + lerp(legTgt(pB, 1).x, -18, air), y: lerp(legTgt(pB, 1).y, -12, air) }
    : legTgt(pB, true);

  let k = ik(hipX, hipY, tB.x, Math.min(tB.y, -4), LEG.thigh, LEG.shin, -1);
  limb(ctx, hipX, hipY, k.jx, k.jy, k.bx, Math.min(k.by, -2), 13, 10);
  k = ik(hipX, hipY, tA.x, Math.min(tA.y, -4), LEG.thigh, LEG.shin, -1);
  limb(ctx, hipX, hipY, k.jx, k.jy, k.bx, Math.min(k.by, -2), 14, 11);

  // ---- torso ----
  ctx.lineWidth = 16;
  ctx.beginPath(); ctx.moveTo(hipX, hipY); ctx.lineTo(shX, shY); ctx.stroke();

  // ---- arms: swing opposite legs; raised when airborne ----
  const armA = Math.sin(pA) * 0.85 - lean - air * 1.5;
  const armB = Math.sin(pB) * 0.85 - lean - air * 0.9;
  const armLen = 30;
  const handA = { x: shX + Math.sin(armA) * armLen, y: shY + Math.cos(armA) * armLen };
  const handB = { x: shX + Math.sin(armB) * armLen, y: shY + Math.cos(armB) * armLen };
  let e = ik(shX, shY, handB.x, handB.y, 16, 15, 1);
  limb(ctx, shX, shY, e.jx, e.jy, e.bx, e.by, 9, 7);
  e = ik(shX, shY, handA.x, handA.y, 16, 15, 1);
  limb(ctx, shX, shY, e.jx, e.jy, e.bx, e.by, 10, 8);

  // ---- head (with a hint of forward snout like the refs' hooded look) ----
  ctx.beginPath(); ctx.arc(headX, headY, 12, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(headX + 9, headY + 3, 6, 0, 7); ctx.fill();

  ctx.restore();
}
