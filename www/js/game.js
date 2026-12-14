// game.js — run state, camera, ties world+player+input together.
import { Player } from './player.js';
import { world, GROUND_Y } from './world.js';
import { input } from './input.js';
import { Shadow } from './shadow.js';
import { sfx } from './audio.js';
import { zoneIndexAt, ZONE_NAMES } from './zones.js';

const ORB_R = 42;          // pickup radius
const FALL_DEATH_Y = 780;  // below this = fell in a pit
const RESTART_DELAY = 1.4; // auto-restart for now (menus arrive in Phase 6)

export class Game {
  constructor(view) {
    this.view = view;
    this.player = new Player();
    this.shadow = new Shadow();
    this.cam = { x: 0 };
    this.fx = [];          // burst particles
    this.screen = 'menu';
    this.start();
  }

  start() {
    world.reset();
    this.player.reset(0);
    this.shadow.reset();
    this.t = 0; this.dist = 0; this.orbs = 0;
    this.deathT = 0; this.deathCause = null; this.tierFlash = 0; this.shake = 0;
    this.zoneIdx = -1; this.zoneName = '';
    this.cam.x = this.player.x - this.view.w * 0.30;
  }

  die(cause) {
    if (this.player.dead) return;
    this.player.dead = true;
    this.deathCause = cause;
    this.deathT = 0;
    this.shake = 26;
    sfx.death();
    this.vibrate(120);
    // burst of dark flecks
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 380;
      this.fx.push({ x: this.player.x, y: this.player.y - 50, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 150, life: 0.9, max: 0.9, r: 2 + Math.random() * 4, dark: true });
    }
  }

  vibrate(ms) {
    import('./storage.js').then(({ store }) => {
      if (store.data.vibration && navigator.vibrate) navigator.vibrate(ms);
    }).catch(() => {});
  }

  update(dt) {
    this.t += dt;
    const p = this.player;

    if (this.screen === 'menu' || this.screen === 'paused') {
      // world idles: sky/particles animate, figure stands still
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const f = this.fx[i];
        f.life -= dt;
        if (f.life <= 0) { this.fx.splice(i, 1); continue; }
        f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 1400 * dt;
      }
      return;
    }

    if (!p.dead) {
      p.update(dt, input, world);
      this.dist = Math.max(this.dist, p.x / 40);

      // hazards
      const killer = world.hazardHit(p.hitbox(), this.t);
      if (killer) this.die(killer);
      if (p.y > FALL_DEATH_Y) this.die('pit');

      // orbs
      const near = world.visible(p.x - 60, p.x + 60);
      for (const o of near.orbs) {
        const dx = o.x - p.x, dy = o.y - (p.y - 55);
        if (dx * dx + dy * dy < ORB_R * ORB_R) {
          o.got = true; this.orbs++;
          if (o.dim) { this.shadow.pushBack(); sfx.dim(); this.vibrate(40); } else sfx.orb();
          for (let i = 0; i < 8; i++) {
            const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
            this.fx.push({ x: o.x, y: o.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5, max: 0.5, r: 1.5 + Math.random() * 2.5, dark: false });
          }
        }
      }

      // the shadow
      const prevTier = this.shadow.tier;
      this.shadow.update(dt, p, this.t);
      if (this.shadow.tier > prevTier) { this.tierFlash = 1; sfx.tier(); }
      if (this.shadow.justLunged) {
        sfx.lunge(); this.vibrate(60);
        if (this.shadow.proximity(p) > 0.45) this.shake = Math.max(this.shake, 12);
        for (let i = 0; i < 10; i++) {
          const a = Math.PI + (Math.random() - 0.5) * 1.6, sp = 140 + Math.random() * 220;
          this.fx.push({ x: this.shadow.x, y: this.shadow.y - 50, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.7, max: 0.7, r: 2 + Math.random() * 3, dark: true });
        }
      }
      if (this.shadow.caughtBy(p)) this.die('shadow');
    } else {
      this.deathT += dt;
      if (this.deathT > RESTART_DELAY && this.screen === 'playing') this.screen = 'over';
    }

    // burst particles
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      if (f.life <= 0) { this.fx.splice(i, 1); continue; }
      f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 1400 * dt;
    }

    const want = p.x - this.view.w * 0.30;
    this.cam.x += (want - this.cam.x) * Math.min(1, dt * 8);

    // zone transition toast + shake decay
    this.shake = Math.max(0, this.shake - dt * 40);
    const zi = zoneIndexAt(this.cam.x + this.view.w * 0.5);
    if (zi !== this.zoneIdx) {
      this.zoneIdx = zi;
      if (zi !== undefined && this.t > 3) this.zoneFlash = 1;   // not on spawn
      this.zoneName = ZONE_NAMES[zi];
    }
  }

  scene() {
    return {
      t: this.t, cam: this.cam, player: this.player, shadow: this.shadow,
      dist: this.dist, orbCount: this.orbs, groundY: GROUND_Y,
      world: world.visible(this.cam.x - 80, this.cam.x + this.view.w + 80),
      fx: this.fx, prox: this.shadow.active ? this.shadow.proximity(this.player) : 0,
      screen: this.screen, tierFlash: this.tierFlash, cause: this.deathCause,
      shake: this.shake, zoneFlash: this.zoneFlash || 0, zoneName: this.zoneName || '',
      deathT: this.deathT,
    };
  }
}
