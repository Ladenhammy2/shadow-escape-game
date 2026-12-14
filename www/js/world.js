// world.js — chunked procedural terrain. Deterministic per chunk index, so the
// course is endless, stable, and needs no storage.
//
// Chunk types: flat | pit | platform | spikes | saw | ceil (low slide-ceiling)
// Surfaces: base ground segments + one-way platforms (land from above only).
// Hazards kill on touch. Orbs are collectible.

export const GROUND_Y = 600;
const CL = 1400;                    // chunk length
const WARMUP = 2;                   // first chunks always flat

const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const rngFor = seed => { let s = (hash(seed) * 1e9) | 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };

export const world = {
  chunks: new Map(),

  reset() { this.chunks.clear(); },

  chunk(ci) {
    let ch = this.chunks.get(ci);
    if (!ch) { ch = this.genChunk(ci); this.chunks.set(ci, ch); }
    // keep the map small — drop chunks far behind
    if (this.chunks.size > 8)
      for (const k of this.chunks.keys()) if (k < ci - 4) this.chunks.delete(k);
    return ch;
  },

  genChunk(ci) {
    const x0 = ci * CL, x1 = x0 + CL;
    const rnd = rngFor(ci * 31 + 7);
    const ch = { i: ci, x0, x1, grounds: [], plats: [], spikes: [], saws: [], ceils: [], orbs: [] };

    if (ci < WARMUP) { ch.grounds.push({ x0, x1 }); return ch; }

    // difficulty ramp: nastier mixes the further you get
    const d = Math.min(1, ci / 14);
    const roll = rnd();
    let type;
    const wPit = 0.16 + 0.10 * d, wPlat = 0.16, wSpike = 0.10 + 0.08 * d,
          wSaw = 0.06 + 0.10 * d, wCeil = 0.08;
    if (roll < wPit) type = 'pit';
    else if (roll < wPit + wPlat) type = 'platform';
    else if (roll < wPit + wPlat + wSpike) type = 'spikes';
    else if (roll < wPit + wPlat + wSpike + wSaw) type = 'saw';
    else if (roll < wPit + wPlat + wSpike + wSaw + wCeil) type = 'ceil';
    else type = 'flat';

    const mx = x0 + CL * 0.5;   // chunk middle — hazards live away from edges

    switch (type) {
      case 'pit': {
        const w = 110 + rnd() * (120 + 120 * d);
        const px0 = mx - w / 2, px1 = mx + w / 2;
        ch.grounds.push({ x0, x1: px0 }, { x0: px1, x1 });
        // reward: orb arc over the gap
        for (let i = 0; i < 4; i++)
          ch.orbs.push({ x: px0 + (i + 0.5) * (w / 4), y: GROUND_Y - 110 - Math.sin(i / 3 * Math.PI) * 60, got: false });
        break;
      }
      case 'platform': {
        const pw = 260 + rnd() * 200, py = GROUND_Y - 105 - rnd() * 80;
        const px0 = mx - pw / 2;
        ch.plats.push({ x0: px0, x1: px0 + pw, y: py });
        const pitUnder = rnd() < 0.4;
        if (pitUnder) {
          const gw = pw + 140;
          ch.grounds.push({ x0, x1: px0 - 70 }, { x0: px0 + pw + 70, x1 });
          ch.spikes.push({ x0: px0 - 70, x1: px0 + pw + 70, y: GROUND_Y }); // pit floor spikes
        } else {
          ch.grounds.push({ x0, x1 });
        }
        for (let i = 0; i < 3; i++)
          ch.orbs.push({ x: px0 + pw * (0.25 + i * 0.25), y: py - 46, got: false });
        break;
      }
      case 'spikes': {
        const w = 120 + rnd() * 140;
        ch.grounds.push({ x0, x1 });
        ch.spikes.push({ x0: mx - w / 2, x1: mx + w / 2, y: GROUND_Y });
        break;
      }
      case 'saw': {
        const r = 34 + rnd() * 22;
        const rail = rnd() < 0.5 ? 0 : 160 + rnd() * 120;   // 0 = fixed, else slides on rail
        ch.grounds.push({ x0, x1 });
        ch.saws.push({ x: mx, y: GROUND_Y - r * 0.7, r, rail, spd: (0.9 + rnd() * 0.6) * (rnd() < 0.5 ? 1 : -1) });
        break;
      }
      case 'ceil': {
        const w = 300 + rnd() * 260;
        ch.grounds.push({ x0, x1 });
        ch.ceils.push({ x0: mx - w / 2, x1: mx + w / 2, y: GROUND_Y - 74 }); // slide gap 74
        break;
      }
      default:
        ch.grounds.push({ x0, x1 });
    }

    // bonus orb trail on ~half the non-pit chunks
    if (type !== 'pit' && rnd() < 0.5) {
      const oy = GROUND_Y - 150 - rnd() * 120;
      for (let i = 0; i < 5; i++)
        ch.orbs.push({ x: x0 + 200 + i * 110, y: oy + Math.sin(i / 4 * Math.PI) * 40, got: false });
    }
    // a dim orb — dark pickup that knocks the shadow back — in ~40% of orb chunks
    if (ch.orbs.length && rnd() < 0.4)
      ch.orbs[(rnd() * ch.orbs.length) | 0].dim = true;
    return ch;
  },

  chunksAround(x0, x1) {
    const out = this._around || (this._around = []);
    out.length = 0;
    for (let ci = Math.floor(x0 / CL) - 1; ci <= Math.floor(x1 / CL) + 1; ci++)
      out.push(this.chunk(ci));
    return out;
  },

  // highest standable surface at x that feet at y can rest on
  groundAt(x, feetY = GROUND_Y) {
    let best = Infinity;
    for (const ch of this.chunksAround(x, x)) {
      for (const g of ch.grounds) if (x >= g.x0 && x <= g.x1 && GROUND_Y >= feetY - 6) best = Math.min(best, GROUND_Y);
      for (const p of ch.plats) if (x >= p.x0 && x <= p.x1 && p.y >= feetY - 6) best = Math.min(best, p.y);
    }
    return best;
  },

  // first surface crossed while moving y0→y1 (one-way: only falling lands)
  landingY(x, y0, y1, vy) {
    if (vy < 0) return null;
    let best = null;
    for (const ch of this.chunksAround(x, x)) {
      for (const p of ch.plats)
        if (x >= p.x0 && x <= p.x1 && p.y > y0 - 1 && p.y <= y1 + 2) best = best === null ? p.y : Math.min(best, p.y);
      for (const g of ch.grounds)
        if (x >= g.x0 && x <= g.x1 && GROUND_Y > y0 - 1 && GROUND_Y <= y1 + 2) best = best === null ? GROUND_Y : Math.min(best, GROUND_Y);
    }
    return best;
  },

  // hazards & pickups & visuals overlapping [x0,x1] — pooled, consume within
  // the same call scope (update's `near` and scene()'s `world` never overlap)
  visible(x0, x1) {
    const out = this._vis || (this._vis = { grounds: [], plats: [], spikes: [], saws: [], ceils: [], orbs: [] });
    for (const k in out) out[k].length = 0;
    for (const ch of this.chunksAround(x0, x1)) {
      const ov = (a, b) => !(b < x0 || a > x1);
      for (const g of ch.grounds) if (ov(g.x0, g.x1)) out.grounds.push(g);
      for (const p of ch.plats) if (ov(p.x0, p.x1)) out.plats.push(p);
      for (const s of ch.spikes) if (ov(s.x0, s.x1)) out.spikes.push(s);
      for (const s of ch.saws) if (ov(s.x - s.r - s.rail, s.x + s.r + s.rail)) out.saws.push(s);
      for (const c of ch.ceils) if (ov(c.x0, c.x1)) out.ceils.push(c);
      for (const o of ch.orbs) if (!o.got && o.x > x0 - 40 && o.x < x1 + 40) out.orbs.push(o);
    }
    return out;
  },

  sawX(s, t) { return s.x + (s.rail ? Math.sin(t * s.spd) * s.rail : 0); },

  // does a hitbox {x0,x1,y0,y1} touch a hazard? returns the killer kind or null
  hazardHit(hb, t) {
    for (const ch of this.chunksAround(hb.x0, hb.x1)) {
      for (const s of ch.spikes)
        if (hb.x1 > s.x0 + 6 && hb.x0 < s.x1 - 6 && hb.y1 > s.y - 34) return 'spikes';
      for (const s of ch.saws) {
        const cx = this.sawX(s, t);
        const nx = Math.max(hb.x0, Math.min(cx, hb.x1)), ny = Math.max(hb.y0, Math.min(s.y, hb.y1));
        if ((nx - cx) ** 2 + (ny - s.y) ** 2 < (s.r - 8) ** 2) return 'saw';
      }
      for (const c of ch.ceils)
        if (hb.x1 > c.x0 && hb.x0 < c.x1 && hb.y0 < c.y) return 'ceiling';
    }
    return null;
  },
};
