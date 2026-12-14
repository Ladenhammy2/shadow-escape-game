// zones.js — zone palettes matching the reference look, blended by distance.
//   zone 0 "Teal Caverns"  — Dark Lands: cyan cave, pale layers, glow orbs
//   zone 1 "Drowned Ruins" — Toby: cold blue, broken columns, huge moon
//   zone 2 "The Machine"   — Evil Cogs: near-monochrome, rotating gears, chains

const ZONES = [
  {
    name: 'Teal Caverns',
    sky: ['#2e9db1', '#0d4552', '#03141a'],
    layers: ['#207383', '#155764', '#0e3d48', '#082730'],
    fog: [122, 210, 220], orb: [223, 250, 255], moon: [205, 245, 250],
    feat: { stalag: 0.45, ruins: 0.10, gear: 0.10, brush: 0.15, lamp: 0.30, chain: 0.15 },
    moonScale: 0.9,
  },
  {
    name: 'Drowned Ruins',
    sky: ['#4a6f9e', '#1d3350', '#060e1a'],
    layers: ['#37598a', '#294367', '#1b2e49', '#101c2e'],
    fog: [150, 190, 230], orb: [230, 244, 255], moon: [220, 238, 255],
    feat: { stalag: 0.08, ruins: 0.55, gear: 0.08, brush: 0.14, lamp: 0.25, chain: 0.10 },
    moonScale: 1.6,
  },
  {
    name: 'The Machine',
    sky: ['#5c6a74', '#22292f', '#040607'],
    layers: ['#48525a', '#343b42', '#22272c', '#111417'],
    fog: [190, 200, 205], orb: [255, 255, 255], moon: [240, 246, 250],
    feat: { stalag: 0.08, ruins: 0.12, gear: 0.55, brush: 0.15, lamp: 0.20, chain: 0.30 },
    moonScale: 1.2,
  },
];

export const ZONE_LEN = 2600;    // world units per zone
const BLEND = 800;        // transition window at zone end
export const ZONE_NAMES = ZONES.map(z => z.name);
export const zoneIndexAt = x => Math.floor(x / ZONE_LEN) % ZONES.length;

const hx = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const toRgb = c => Array.isArray(c) ? c : hx(c);
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const PRE = ZONES.map(z => ({
  name: z.name,
  sky: z.sky.map(toRgb), layers: z.layers.map(toRgb),
  fog: z.fog, orb: z.orb, moon: z.moon, feat: z.feat, moonScale: z.moonScale,
}));

// returns a palette with all colors as [r,g,b] + blended feature weights
export function paletteAt(x) {
  const i = Math.floor(x / ZONE_LEN) % PRE.length;
  const pos = x - Math.floor(x / ZONE_LEN) * ZONE_LEN;
  const t = Math.max(0, Math.min(1, (pos - (ZONE_LEN - BLEND)) / BLEND));
  const A = PRE[i], B = PRE[(i + 1) % PRE.length];
  if (t <= 0) return { ...A, zoneIdx: i, blend: 0 };
  return {
    name: t < 0.5 ? A.name : B.name, zoneIdx: i, blend: t,
    sky: A.sky.map((c, k) => lerp3(c, B.sky[k], t)),
    layers: A.layers.map((c, k) => lerp3(c, B.layers[k], t)),
    fog: lerp3(A.fog, B.fog, t), orb: lerp3(A.orb, B.orb, t), moon: lerp3(A.moon, B.moon, t),
    feat: Object.fromEntries(Object.keys(A.feat).map(k => [k, lerp(A.feat[k], B.feat[k], t)])),
    moonScale: lerp(A.moonScale, B.moonScale, t),
  };
}

export const rgb = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
export const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
