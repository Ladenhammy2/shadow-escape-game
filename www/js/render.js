// render.js — silhouette scene renderer.
// Layered parallax ridges + seeded per-chunk features (stalagmites, ruins,
// gears, lamps, chains), fog bands, moon, particles, vignette + grain —
// the Limbo/Dark Lands/Evil Cogs look, all procedural.
import { drawFigure } from './player.js';
import { paletteAt, rgb, rgba } from './zones.js';

/* ---------- deterministic noise ---------- */
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, seed) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i + seed * 7919) * (1 - u) + hash(i + 1 + seed * 7919) * u;
};
const fbm = (x, seed) =>
  vnoise(x, seed) * 0.55 + vnoise(x * 2.13, seed + 31) * 0.28 + vnoise(x * 4.7, seed + 77) * 0.17;

/* ---------- silhouette feature painters (all draw downward-closed shapes) ---------- */
function stalagmites(c, x, baseY, h, n, dir, rnd) {
  // dir=+1 spikes up from baseY, -1 hangs from ceiling baseY
  for (let i = 0; i < n; i++) {
    const sx = x + (rnd() - 0.5) * 130;
    const sh = h * (0.5 + rnd() * 0.9), sw = 9 + rnd() * 26;
    c.beginPath();
    c.moveTo(sx - sw, baseY);
    c.lineTo(sx - sw * 0.25, baseY - dir * sh * 0.55);
    c.lineTo(sx, baseY - dir * sh);
    c.lineTo(sx + sw * 0.3, baseY - dir * sh * 0.5);
    c.lineTo(sx + sw, baseY);
    c.closePath(); c.fill();
  }
}

function ruins(c, x, baseY, rnd, W) {
  // broken columns, sometimes joined by a fractured architrave
  const n = 1 + Math.floor(rnd() * 3);
  let cx = x;
  for (let i = 0; i < n; i++) {
    const w = 22 + rnd() * 30, ch = 90 + rnd() * 190;
    c.fillRect(cx, baseY - ch, w, ch);                    // shaft
    c.fillRect(cx - 7, baseY - ch - 12, w + 14, 14);      // capital
    const fr = rnd();                                     // fractured top
    c.beginPath();
    c.moveTo(cx, baseY - ch);
    c.lineTo(cx + w * fr, baseY - ch - 26 * rnd());
    c.lineTo(cx + w, baseY - ch);
    c.closePath(); c.fill();
    if (i < n - 1 && rnd() > 0.45) {                      // lintel to next column
      const nx = cx + w + 60 + rnd() * 80;
      c.fillRect(cx + w * 0.5, baseY - ch - 18, nx - (cx + w * 0.5), 12);
      cx = nx;
    } else cx += w + 40 + rnd() * 120;
  }
}

function gear(c, x, cy, r, rot) {
  // silhouette gear: toothed ring + spokes; sky shows through the holes
  const teeth = 12, tw = r * 0.34;
  c.save(); c.translate(x, cy); c.rotate(rot);
  for (let i = 0; i < teeth; i++) {
    c.save(); c.rotate(i / teeth * Math.PI * 2);
    c.fillRect(-tw / 2, -r * 1.16, tw, r * 0.24);
    c.restore();
  }
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.arc(0, 0, r * 0.55, 0, 7, true); c.fill('evenodd');
  for (let i = 0; i < 5; i++) {
    c.save(); c.rotate(i / 5 * Math.PI * 2 + 0.3);
    c.fillRect(-r * 0.07, -r * 0.62, r * 0.14, r * 0.6);
    c.restore();
  }
  c.beginPath(); c.arc(0, 0, r * 0.16, 0, 7); c.fill();
  c.restore();
}

function brush(c, x, baseY, rnd, scale = 1) {
  const n = 4 + Math.floor(rnd() * 6);
  for (let i = 0; i < n; i++) {
    const bx = x + (rnd() - 0.5) * 60 * scale, bh = (14 + rnd() * 30) * scale;
    const lean = (rnd() - 0.5) * 16;
    c.beginPath();
    c.moveTo(bx - 4 * scale, baseY);
    c.quadraticCurveTo(bx + lean * 0.4, baseY - bh * 0.6, bx + lean, baseY - bh);
    c.lineTo(bx + lean + 3 * scale, baseY - bh * 0.75);
    c.lineTo(bx + 4 * scale, baseY);
    c.closePath(); c.fill();
  }
}

function chain(c, x, topY, len, rnd) {
  c.save(); c.translate(x, topY);
  const sway = Math.sin(x * 0.01 + len) * 6;
  for (let y = 0; y < len; y += 9) {
    const ox = Math.sin(y / len * Math.PI) * sway;
    c.fillRect(ox - 1.6, y, 3.2, 6);
  }
  c.beginPath(); c.arc(sway, len + 5, 5, 0, 7); c.fill();   // hook blob
  c.restore();
}

/* ---------- renderer ---------- */
const LAYERS = [
  { par: 0.07, base: 340, amp: 80,  freq: 0.0016, ceil: false, feat: false },
  { par: 0.16, base: 430, amp: 120, freq: 0.0023, ceil: false, feat: true, CL: 950 },
  { par: 0.32, base: 530, amp: 150, freq: 0.0031, ceil: true,  feat: true, CL: 700 },
  { par: 0.72, base: 606, amp: 26,  freq: 0.006,  ceil: false, feat: false, decor: true },
];

/* ---------- pre-baked sprites (radial gradients are frame-killers on mobile) ---------- */
function glowSprite(rgbStr = '255,255,255', midStop = 0.35, midA = 0.28) {
  const g = document.createElement('canvas'); g.width = g.height = 128;
  const c = g.getContext('2d');
  const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${rgbStr},1)`);
  gr.addColorStop(midStop, `rgba(${rgbStr},${midA})`);
  gr.addColorStop(1, `rgba(${rgbStr},0)`);
  c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
  return g;
}

export class Renderer {
  constructor(canvas, view) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.view = view;
    this.moteCap = 80;                    // auto-quality can shrink this
    this.frame = 0;
    this.glow = glowSprite();             // white halo sprite
    this.aura = glowSprite('0,0,0', 0.5, 0.85);  // black aura sprite
    this._grads = {};                     // cached gradients keyed on palette
    // ambient dust motes + fireflies
    this.motes = Array.from({ length: 80 }, (_, i) => ({
      u: hash(i * 3 + 1), y: 80 + hash(i * 5 + 2) * 540, r: 0.8 + hash(i * 7 + 3) * 2.2,
      par: 0.25 + hash(i * 11 + 4) * 0.75, drift: 6 + hash(i * 13 + 5) * 26,
      tw: hash(i * 17 + 6) * Math.PI * 2, fly: i > 62,   // last ~18 are glowing fireflies
    }));
    // film grain tile
    const g = document.createElement('canvas'); g.width = g.height = 128;
    const gc = g.getContext('2d'), id = gc.createImageData(128, 128);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = Math.random() * 255 | 0;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255;
    }
    gc.putImageData(id, 0, 0);
    this.grain = g; this.grainPat = this.ctx.createPattern(g, 'repeat');
    this._vig = null;
  }

  vignette(W, H) {
    if (this._vig && this._vigW === W && this._vigH === H) return this._vig;
    const g = this.ctx.createRadialGradient(W / 2, H * 0.46, H * 0.42, W / 2, H * 0.5, H * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.52)');
    this._vig = g; this._vigW = W; this._vigH = H;
    return g;
  }

  // gradient cached on a quantized key — palette blends rebuild only a few
  // times per transition instead of every frame
  grad(key, mk) {
    if (this._grads[key] === undefined) this._grads[key] = mk();
    return this._grads[key];
  }
  q(c) { return (c[0] >> 4) * 1000000 + (c[1] >> 4) * 1000 + (c[2] >> 4); }

  ridgeY(L, x) { return L.base + (fbm(x * L.freq, L.par * 1000) - 0.5) * 2 * L.amp; }
  ceilY(L, x) { return -30 + fbm(x * L.freq * 1.3, 555 + L.par * 1000) * 120; }

  fillRidge(c, L, x0, x1, H, fromTop = false) {
    c.beginPath();
    c.moveTo(x0 - 60, fromTop ? -80 : H + 80);
    for (let x = x0 - 60; x <= x1 + 60; x += 14)
      c.lineTo(x, fromTop ? this.ceilY(L, x) : this.ridgeY(L, x));
    c.lineTo(x1 + 60, fromTop ? -80 : H + 80);
    c.closePath(); c.fill();
  }

  layerFeatures(c, L, li, x0, x1, pal, t) {
    const ci0 = Math.floor(x0 / L.CL), ci1 = Math.floor(x1 / L.CL);
    for (let ci = ci0; ci <= ci1; ci++) {
      const seed = ci * 131 + li * 977;
      let rndState = hash(seed) * 1e9;
      const rnd = () => (rndState = (rndState * 1664525 + 1013904223) >>> 0) / 4294967296;
      const fx = ci * L.CL + rnd() * L.CL * 0.6;
      const baseY = this.ridgeY(L, fx + 150);
      const pick = rnd();
      const f = pal.feat;
      const total = f.stalag + f.ruins + f.gear + f.brush + f.chain;
      let acc = f.stalag / total;
      if (pick < acc) { stalagmites(c, fx, baseY + 8, 90 + rnd() * 160, 2 + (rnd() * 4 | 0), 1, rnd); continue; }
      if ((acc += f.ruins / total, pick < acc)) { ruins(c, fx, baseY + 10, rnd); continue; }
      if ((acc += f.gear / total, pick < acc)) {
        gear(c, fx + 80, baseY - 40 - rnd() * 60, 70 + rnd() * 110, t * (0.05 + rnd() * 0.1) * (ci % 2 ? 1 : -1));
        continue;
      }
      if ((acc += f.brush / total, pick < acc)) { brush(c, fx, baseY + 6, rnd, 2.2); continue; }
      if ((acc += f.chain / total, pick < acc)) { chain(c, fx, -40, 120 + rnd() * 160, rnd); continue; }
      // lamp: floating glow orb on a hanging tendril (drawn by caller with 'lighter')
    }
  }

  layerLamps(c, L, li, x0, x1, pal, t) {
    // glowing orbs hanging on dark tendrils — Dark Lands jellyfish lamps
    const ci0 = Math.floor(x0 / L.CL), ci1 = Math.floor(x1 / L.CL);
    for (let ci = ci0; ci <= ci1; ci++) {
      if (hash(ci * 37 + li * 911) > 0.45) continue;
      const rndBase = hash(ci * 131 + li * 977 + 7) * 1e9 | 0;
      const rnd = (() => { let s = rndBase; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })();
      const lx = ci * L.CL + L.CL * 0.5 + rnd() * 120;
      const ly = 190 + rnd() * 240;
      const bob = Math.sin(t * 0.9 + ci * 1.7) * 9;
      const R = 10 + rnd() * 12;
      // tendril
      c.strokeStyle = rgba([0, 0, 0], 0.8); c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(lx, -40);
      c.quadraticCurveTo(lx + 14, ly * 0.4, lx + Math.sin(t + ci) * 6, ly + bob);
      c.stroke();
      // glow halo (sprite) + core
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.85;
      const gr = R * 4.2;
      c.drawImage(this.glow, lx - gr, ly + bob - gr, gr * 2, gr * 2);
      c.restore();
      c.fillStyle = rgba(pal.orb, 0.95);
      c.beginPath(); c.arc(lx, ly + bob, R * 0.5, 0, 7); c.fill();
      // dangling wisp legs
      c.strokeStyle = rgba(pal.orb, 0.35); c.lineWidth = 1.6;
      for (let k = -1; k <= 1; k++) {
        c.beginPath(); c.moveTo(lx + k * R * 0.4, ly + bob + R * 0.5);
        c.quadraticCurveTo(lx + k * R, ly + bob + R * 2, lx + k * R * 1.3, ly + bob + R * 3.2 + Math.sin(t * 2 + k) * 5);
        c.stroke();
      }
    }
  }

  draw(s) {
    const c = this.ctx, v = this.view, W = v.w, H = v.h;
    const pal = paletteAt(s.cam.x + W * 0.5);   // blend keyed on view centre
    c.setTransform(v.scale, 0, 0, v.scale, 0, 0);
    if (s.shake > 0.4) c.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);

    // ---- sky (gradient cached on quantized palette) ----
    const sky = this.grad('sky' + this.q(pal.sky[0]) + '_' + this.q(pal.sky[1]) + '_' + this.q(pal.sky[2]), () => {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, rgb(pal.sky[0])); g.addColorStop(0.55, rgb(pal.sky[1])); g.addColorStop(1, rgb(pal.sky[2]));
      return g;
    });
    c.fillStyle = sky; c.fillRect(0, 0, W, H);

    // ---- moon — sprite halo (one drawImage, no per-frame gradient) ----
    const mx = W * 0.70 + Math.sin(s.t * 0.05) * 10;
    const my = H * 0.3 + Math.sin(s.t * 0.037) * 6, mr = H * 0.19 * pal.moonScale;
    c.save(); c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.9;
    c.drawImage(this.glow, mx - mr * 3.4, my - mr * 3.4, mr * 6.8, mr * 6.8);
    c.globalAlpha = 1;
    c.fillStyle = rgba(pal.moon, 0.82);
    c.beginPath(); c.arc(mx, my, mr * 0.9, 0, 7); c.fill();
    c.restore();

    // ---- parallax silhouette layers ----
    for (let li = 0; li < LAYERS.length; li++) {
      const L = LAYERS[li];
      const lx = s.cam.x * L.par;                 // layer-space coord of screen left
      c.save(); c.translate(-lx, 0);
      c.fillStyle = rgb(pal.layers[li]);
      this.fillRidge(c, L, lx, lx + W, H, false);
      if (L.ceil) this.fillRidge(c, L, lx, lx + W, H, true);
      if (L.feat) this.layerFeatures(c, L, li, lx, lx + W, pal, s.t);
      c.restore();
      // fog between layers (cached)
      const fogY = 300 + li * 90;
      const fg = this.grad('fog' + li + '_' + this.q(pal.fog), () => {
        const g = c.createLinearGradient(0, fogY, 0, H);
        g.addColorStop(0, rgba(pal.fog, 0)); g.addColorStop(0.5, rgba(pal.fog, 0.10 + li * 0.02));
        g.addColorStop(1, rgba(pal.fog, 0.16 + li * 0.03));
        return g;
      });
      c.fillStyle = fg; c.fillRect(0, fogY, W, H - fogY);
      // lamps live in their own pass so the tendrils stay dark over the glow
      if (L.feat) {
        c.save(); c.translate(-lx, 0);
        this.layerLamps(c, L, li, lx, lx + W, pal, s.t);
        c.restore();
      }
    }

    // ---- world space: ground segments, platforms, hazards, orbs, figures ----
    c.save(); c.translate(-s.cam.x, 0);
    c.fillStyle = '#000';
    if (s.world) {
      for (const g of s.world.grounds) {
        c.fillRect(g.x0 - 4, s.groundY, g.x1 - g.x0 + 8, H - s.groundY + 120);
        // jagged edge where the ground breaks
        c.beginPath();
        c.moveTo(g.x1, s.groundY); c.lineTo(g.x1 + 10, s.groundY + 18); c.lineTo(g.x1 - 6, s.groundY + 34); c.lineTo(g.x1 + 6, s.groundY + 52); c.lineTo(g.x1, s.groundY + 80);
        c.lineTo(g.x1 + 4, s.groundY + 120); c.lineTo(g.x0 - 4, s.groundY + 120); c.lineTo(g.x0 - 4, s.groundY);
        c.closePath(); c.fill();
      }
      // faint rim light on ground tops
      c.fillStyle = rgba(pal.fog, 0.14);
      for (const g of s.world.grounds) c.fillRect(g.x0, s.groundY, g.x1 - g.x0, 3);

      c.fillStyle = '#000';
      for (const p of s.world.plats) {
        c.fillRect(p.x0, p.y, p.x1 - p.x0, 22);
        // drippy underside
        c.beginPath();
        for (let x = p.x0 + 12; x < p.x1 - 8; x += 26) {
          const d = 8 + ((x * 7) % 14);
          c.moveTo(x, p.y + 22); c.lineTo(x + 6, p.y + 22 + d); c.lineTo(x + 12, p.y + 22);
        }
        c.fill();
      }
      c.fillStyle = rgba(pal.fog, 0.18);
      for (const p of s.world.plats) c.fillRect(p.x0, p.y, p.x1 - p.x0, 3);

      c.fillStyle = '#000';
      for (const sp of s.world.spikes)
        for (let x = sp.x0; x < sp.x1 - 6; x += 19) {
          c.beginPath();
          c.moveTo(x - 2, sp.y); c.lineTo(x + 8, sp.y - 36); c.lineTo(x + 17, sp.y);
          c.closePath(); c.fill();
        }

      for (const sw of s.world.saws) {
        const sx = sw.x + (sw.rail ? Math.sin(s.t * sw.spd) * sw.rail : 0);
        c.save(); c.translate(sx, sw.y); c.rotate(s.t * sw.spd * 2.2);
        const teeth = 11;
        for (let i = 0; i < teeth; i++) {
          c.save(); c.rotate(i / teeth * Math.PI * 2);
          c.beginPath(); c.moveTo(-sw.r * 0.16, -sw.r * 1.02); c.lineTo(0, -sw.r * 1.34); c.lineTo(sw.r * 0.16, -sw.r * 1.02); c.closePath(); c.fill();
          c.restore();
        }
        c.beginPath(); c.arc(0, 0, sw.r, 0, 7); c.fill();
        c.restore();
        if (sw.rail) {   // rail groove it slides on
          c.fillStyle = rgba(pal.fog, 0.12);
          c.fillRect(sw.x - sw.rail - sw.r, sw.y + sw.r * 0.4, sw.rail * 2 + sw.r * 2, 4);
          c.fillStyle = '#000';
        }
      }

      for (const cl of s.world.ceils) {
        c.fillStyle = '#000';
        c.beginPath();
        c.moveTo(cl.x0 - 20, -60); c.lineTo(cl.x1 + 20, -60); c.lineTo(cl.x1 + 20, cl.y);
        for (let x = cl.x1; x > cl.x0; x -= 34) {
          c.lineTo(x - 8, cl.y - 16 - ((x * 13) % 22));
          c.lineTo(x - 20, cl.y - 4);
        }
        c.lineTo(cl.x0 - 20, cl.y);
        c.closePath(); c.fill();
      }

      c.save(); c.globalCompositeOperation = 'lighter';
      for (const o of s.world.orbs) {
        const pulse = 1 + Math.sin(s.t * 4 + o.x) * 0.15;
        const R = (o.dim ? 34 : 26) * pulse;
        c.globalAlpha = o.dim ? 0.6 : 0.9;
        c.drawImage(this.glow, o.x - R, o.y - R, R * 2, R * 2);
        c.globalAlpha = 1;
        if (o.dim) {
          // dark core eating the light, bright rim — the anti-orb
          c.fillStyle = '#000'; c.beginPath(); c.arc(o.x, o.y, 8.5 * pulse, 0, 7); c.fill();
          c.strokeStyle = rgba(pal.orb, 0.95); c.lineWidth = 2;
          c.beginPath(); c.arc(o.x, o.y, 8.5 * pulse, 0, 7); c.stroke();
        } else {
          c.fillStyle = rgba(pal.orb, 1); c.beginPath(); c.arc(o.x, o.y, 6 * pulse, 0, 7); c.fill();
        }
      }
      c.restore();
    }

    // burst particles
    for (const f of s.fx || []) {
      const a = f.life / f.max;
      c.fillStyle = f.dark ? `rgba(0,0,0,${a})` : rgba(pal.orb, a * 0.9);
      c.beginPath(); c.arc(f.x, f.y, f.r * (0.4 + a * 0.6), 0, 7); c.fill();
    }

    if (s.shadow && s.shadow.active) {
      // tendril ribbon — smoke trailing off the shadow's back
      const tr = s.shadow.trail;
      if (tr && tr.length > 2) {
        for (let i = 1; i < tr.length; i++) {
          const a = i / tr.length;
          c.strokeStyle = `rgba(0,0,0,${0.34 * a})`;
          c.lineWidth = 3 + a * 17;
          c.beginPath();
          c.moveTo(tr[i - 1].x, tr[i - 1].y + Math.sin(s.t * 6 + i) * (14 * (1 - a)));
          c.lineTo(tr[i].x, tr[i].y + Math.sin(s.t * 6 + i + 1) * (14 * (1 - a)));
          c.stroke();
        }
      }
      // dark aura hugging the figure (black sprite)
      c.drawImage(this.aura, s.shadow.x - 90, s.shadow.y - 55 - 90, 180, 180);

      drawFigure(c, {
        x: s.shadow.x, y: s.shadow.y, phase: s.shadow.runPhase,
        airBlend: s.shadow.airBlend, slide: s.shadow.sliding ? 1 : 0, color: '#000',
      });
      // glowing eyes
      c.fillStyle = rgba(pal.orb, 0.95);
      const ex = s.shadow.x + 16, ey = s.shadow.y - 86 - s.shadow.airBlend * 8;
      c.beginPath(); c.arc(ex, ey, 3.2, 0, 7); c.arc(ex + 8, ey + 1.5, 2.4, 0, 7); c.fill();
    }

    drawFigure(c, {
      x: s.player.x, y: s.player.y, phase: s.player.runPhase,
      airBlend: s.player.airBlend, slide: s.player.sliding ? 1 : 0,
      squash: s.player.landSquash,
    });
    c.restore();

    // ---- shadow-engulf: the dark swallows you (aura sprite, scales soft) ----
    if (s.player.dead && s.cause === 'shadow') {
      const r = Math.max((s.deathT || 0) * 900, 1);
      c.globalAlpha = Math.min(1, (s.deathT || 0) * 4);
      c.drawImage(this.aura, s.player.x - s.cam.x - r, s.player.y - 55 - r, r * 2, r * 2);
      c.globalAlpha = 1;
    }

    // ---- foreground sweep — out-of-focus black shapes in front of the camera ----
    {
      const par = 1.32, CL = 900;
      const lx = s.cam.x * par;
      c.fillStyle = 'rgba(0,0,0,0.9)';
      const ci0 = Math.floor((lx - 200) / CL), ci1 = Math.floor((lx + W + 200) / CL);
      for (let ci = ci0; ci <= ci1; ci++) {
        const h = hash(ci * 57 + 13);
        const fx = ci * CL + hash(ci * 91 + 5) * CL * 0.7;
        const sx = fx - lx;
        if (h < 0.34) {          // tall grass blades from the bottom edge
          const n = 5 + (hash(ci * 7) * 5 | 0);
          for (let i = 0; i < n; i++) {
            const bx = sx + (hash(ci + i * 3) - 0.5) * 150;
            const bh = 170 + hash(ci + i * 11) * 190;
            const lean = (hash(ci + i * 17) - 0.5) * 60 + Math.sin(s.t * 1.3 + i) * 9;
            c.beginPath();
            c.moveTo(bx - 9, H + 40);
            c.quadraticCurveTo(bx + lean * 0.3, H - bh * 0.55, bx + lean, H - bh);
            c.lineTo(bx + lean + 7, H - bh * 0.8);
            c.lineTo(bx + 9, H + 40);
            c.closePath(); c.fill();
          }
        } else if (h < 0.5) {    // rock mass
          c.beginPath();
          c.ellipse(sx, H + 40, 130 + hash(ci) * 130, 90 + hash(ci * 3) * 120, 0, Math.PI, 0, true);
          c.fill();
        } else if (h < 0.66) {   // root/vine hanging from the top
          const vx = sx, len = 180 + hash(ci * 5) * 220;
          c.strokeStyle = 'rgba(0,0,0,0.9)'; c.lineWidth = 7;
          c.beginPath(); c.moveTo(vx, -50);
          c.quadraticCurveTo(vx + 30, len * 0.5, vx + Math.sin(s.t + ci) * 18, len);
          c.stroke();
          c.beginPath(); c.arc(vx + Math.sin(s.t + ci) * 18, len + 8, 12, 0, 7); c.fill();
        }
      }
    }

    // ---- particles (capped by auto-quality; fireflies use glow sprite) ----
    const SPAN = W + 320;
    const nMotes = Math.min(this.motes.length, this.moteCap);
    c.globalCompositeOperation = 'lighter';
    for (let mi = 0; mi < nMotes; mi++) {
      const m = this.motes[mi];
      const span = SPAN;
      let sx = (m.u * span + s.t * m.drift - s.cam.x * m.par) % span;
      if (sx < 0) sx += span;
      sx -= 160;
      const sy = m.y + Math.sin(s.t * 0.7 + m.tw) * 14;
      const tw = 0.5 + 0.5 * Math.sin(s.t * 2.2 + m.tw * 3);
      if (m.fly) {
        const fr = m.r * 6;
        c.globalAlpha = 0.75 * tw;
        c.drawImage(this.glow, sx - fr, sy - fr, fr * 2, fr * 2);
      } else {
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = rgba(pal.orb, 0.16 + 0.22 * tw);
        c.beginPath(); c.arc(sx, sy, m.r, 0, 7); c.fill();
        c.globalCompositeOperation = 'lighter';
      }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';

    // ---- proximity pulse — red bleed at the edges (cached ring, alpha varies) ----
    if (s.prox > 0.6) {
      const a = (s.prox - 0.6) / 0.4 * (0.20 + 0.10 * Math.sin(s.t * 9));
      const pg = this.grad('prox', () => {
        const g = c.createRadialGradient(W / 2, H * 0.5, H * 0.3, W / 2, H * 0.5, H * 0.9);
        g.addColorStop(0, 'rgba(120,0,10,0)'); g.addColorStop(1, 'rgba(140,4,20,1)');
        return g;
      });
      c.globalAlpha = a;
      c.fillStyle = pg; c.fillRect(0, 0, W, H);
      c.globalAlpha = 1;
    }

    // ---- vignette + grain (plain composite, every 2nd frame) ----
    c.fillStyle = this.vignette(W, H); c.fillRect(0, 0, W, H);
    if ((this.frame & 1) === 0) {
      c.save(); c.globalAlpha = 0.09;
      const go = (s.t * 31) % 128;
      c.translate(-go, -(s.t * 17) % 128);
      c.fillStyle = this.grainPat; c.fillRect(0, 0, W + 128, H + 128);
      c.restore();
    }
    this.frame = (this.frame + 1) | 0;
  }
}
