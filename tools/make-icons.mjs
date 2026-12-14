// tools/make-icons.mjs — rasterize the Shadow Escape icon to PNG (no deps).
import zlib from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc32 = b => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const t = Buffer.from(type), out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); t.copy(out, 4); data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([t, data])), 8 + data.length);
  return out;
};
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const lerp = (a, b, t) => a + (b - a) * t;
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (c1, c2, t) => c1.map((v, i) => lerp(v, c2[i], t));

// distance from point to segment — lets us draw silhouette limbs as capsules
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
};

// running figure, unit space, x = horizontal position on the icon
const FIGURE = (ox) => [
  { kind: 'circ', x: ox + 0.172, y: 0.375, r: 0.052 },                          // head
  { kind: 'seg', ax: ox + 0.168, ay: 0.43, bx: ox + 0.128, by: 0.56, w: 0.034 }, // torso (leaning fwd)
  { kind: 'seg', ax: ox + 0.132, ay: 0.55, bx: ox + 0.188, by: 0.68, w: 0.026 }, // front leg
  { kind: 'seg', ax: ox + 0.128, ay: 0.56, bx: ox + 0.088, by: 0.70, w: 0.026 }, // back leg
  { kind: 'seg', ax: ox + 0.160, ay: 0.455, bx: ox + 0.214, by: 0.50, w: 0.020 },// front arm
  { kind: 'seg', ax: ox + 0.160, ay: 0.46, bx: ox + 0.116, by: 0.50, w: 0.020 }, // back arm
];
const RUNNER = FIGURE(0.50);
const SHADOW = FIGURE(0.26);

function render(S, shape = 'rounded') {
  const px = new Uint8Array(S * S * 4);
  const skyIn = hex('#2b8fa3'), skyMid = hex('#0d4552'), skyOut = hex('#03141a');
  const cornerR = shape === 'rounded' ? 0.176 : 0;
  const ORB = { x: 0.76, y: 0.24, r: 0.065 };
  const GROUND_Y = 0.76;

  const inFigure = (u, v, parts) => parts.some(p =>
    p.kind === 'circ'
      ? Math.hypot(u - p.x, v - p.y) < p.r
      : segDist(u, v, p.ax, p.ay, p.bx, p.by) < p.w
  );

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S, v = (y + 0.5) / S;
      let r, g, b, a = 255;
      if (shape === 'circle') {
        const dd = Math.hypot(u - 0.5, v - 0.5);
        a = Math.max(0, Math.min(1, (0.5 - dd) * S + 0.5)) * 255;
      } else if (cornerR) {
        const cx = Math.max(cornerR - u, u - (1 - cornerR), 0);
        const cy = Math.max(cornerR - v, v - (1 - cornerR), 0);
        const dd = Math.hypot(cx, cy) * S;
        a = Math.max(0, Math.min(1, 1.5 - dd)) * 255;
      }
      // sky radial
      const d = Math.hypot(u - 0.5, v - 0.34) / 0.85;
      let c = d < 0.55 ? mix(skyIn, skyMid, d / 0.55) : mix(skyMid, skyOut, Math.min(1, (d - 0.55) / 0.75));
      [r, g, b] = c;
      // orb glow + core
      const od = Math.hypot(u - ORB.x, v - ORB.y);
      if (od < 0.16) {
        const t = 1 - od / 0.16;
        r = lerp(r, 223, t * 0.5); g = lerp(g, 250, t * 0.5); b = lerp(b, 255, t * 0.5);
      }
      if (od < ORB.r) { r = 223; g = 250; b = 255; }
      // figures + ground in silhouette black
      if (v >= GROUND_Y || inFigure(u, v, RUNNER) || inFigure(u, v, SHADOW)) { r = 0; g = 0; b = 0; }
      const i = (y * S + x) * 4;
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a;
    }
  }
  return px;
}

function save(path, w, h, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, png(w, h, data));
  console.log('wrote', path);
}

// web icons
for (const s of [192, 512]) save(`www/icons/icon-${s}.png`, s, s, render(s));
// capacitor asset sources
save('assets/icon.png', 1024, 1024, render(1024));
save('assets/icon-foreground.png', 1024, 1024, render(1024));
save('assets/icon-background.png', 1024, 1024, render(1024));
save('assets/splash.png', 2732, 2732, render(2732, 'square'));
save('assets/splash-dark.png', 2732, 2732, render(2732, 'square'));

// android mipmaps — replace the default capacitor launcher icons
const DENSITIES = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [den, s] of Object.entries(DENSITIES)) {
  save(`android/app/src/main/res/mipmap-${den}/ic_launcher.png`, s, s, render(s));
  save(`android/app/src/main/res/mipmap-${den}/ic_launcher_round.png`, s, s, render(s, 'circle'));
}
console.log('done');
