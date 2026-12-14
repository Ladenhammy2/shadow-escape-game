// audio.js — fully procedural WebAudio: ambient drone, SFX, proximity heartbeat.
// No assets. Context unlocks on first user gesture (autoplay policy).
import { store } from './storage.js';

let ac = null, master = null;
let heartTimer = 0;

function ensure() {
  if (ac) return true;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = 0.9;
    master.connect(ac.destination);
    startDrone();
  } catch { return false; }
  return true;
}
// call on every gesture — cheap no-op once running
export function unlock() {
  if (!ensure()) return;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
}
const ok = () => ac && ac.state === 'running' && store.data.sound;

/* ---------- low-level voices ---------- */
function tone({ f = 220, f2 = null, type = 'sine', g = 0.15, a = 0.005, d = 0.25, t = 0 }) {
  const o = ac.createOscillator(), e = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, ac.currentTime + t);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), ac.currentTime + t + d);
  e.gain.setValueAtTime(0, ac.currentTime + t);
  e.gain.linearRampToValueAtTime(g, ac.currentTime + t + a);
  e.gain.exponentialRampToValueAtTime(0.0008, ac.currentTime + t + d);
  o.connect(e); e.connect(master);
  o.start(ac.currentTime + t); o.stop(ac.currentTime + t + d + 0.05);
}

let noiseBuf = null;
function noise({ g = 0.2, d = 0.3, fc = 800, fc2 = null, q = 1, type = 'lowpass', t = 0, a = 0.004 }) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 1, ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const fl = ac.createBiquadFilter(); fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(fc, ac.currentTime + t);
  if (fc2) fl.frequency.exponentialRampToValueAtTime(Math.max(30, fc2), ac.currentTime + t + d);
  const e = ac.createGain();
  e.gain.setValueAtTime(0, ac.currentTime + t);
  e.gain.linearRampToValueAtTime(g, ac.currentTime + t + a);
  e.gain.exponentialRampToValueAtTime(0.0008, ac.currentTime + t + d);
  src.connect(fl); fl.connect(e); e.connect(master);
  src.start(ac.currentTime + t); src.stop(ac.currentTime + t + d + 0.05);
}

/* ---------- ambient drone — a low, uneasy bed ---------- */
function startDrone() {
  const g = ac.createGain(); g.gain.value = 0.055; g.connect(master);
  for (const [f, det] of [[46, 0], [69, 3], [92.5, -4]]) {
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = det;
    o.connect(g); o.start();
  }
  // slow uneasy swell
  const lfo = ac.createOscillator(), lg = ac.createGain();
  lfo.frequency.value = 0.07; lg.gain.value = 0.028;
  lfo.connect(lg); lg.connect(g.gain); lfo.start();
  // faint hiss — wind through the dark
  noise({ g: 0.012, d: 60, fc: 300, type: 'bandpass', q: 0.6, a: 8 });
  setInterval(() => { if (ok()) noise({ g: 0.012, d: 60, fc: 260 + Math.random() * 120, type: 'bandpass', q: 0.7, a: 8 }); }, 30000);
}

/* ---------- public sfx ---------- */
export const sfx = {
  jump()  { if (ok()) { noise({ g: 0.06, d: 0.18, fc: 500, fc2: 1600 }); tone({ f: 220, f2: 420, type: 'triangle', g: 0.07, d: 0.16 }); } },
  land()  { if (ok()) tone({ f: 90, f2: 55, type: 'sine', g: 0.12, d: 0.14 }); },
  orb()   { if (ok()) { tone({ f: 880, f2: 1320, type: 'sine', g: 0.09, d: 0.18 }); tone({ f: 1320, type: 'sine', g: 0.05, d: 0.24, t: 0.05 }); } },
  dim()   { if (ok()) { tone({ f: 300, f2: 90, type: 'sine', g: 0.14, d: 0.5 }); noise({ g: 0.1, d: 0.5, fc: 2000, fc2: 220 }); } },
  slide() { if (ok()) noise({ g: 0.05, d: 0.3, fc: 700, fc2: 300 }); },
  lunge() { if (ok()) { noise({ g: 0.14, d: 0.55, fc: 180, fc2: 900, q: 2 }); tone({ f: 55, f2: 120, type: 'sawtooth', g: 0.08, d: 0.5 }); } },
  tier()  { if (ok()) { tone({ f: 110, f2: 55, type: 'sawtooth', g: 0.12, d: 0.9 }); tone({ f: 220, f2: 110, type: 'sine', g: 0.08, d: 1.1, t: 0.1 }); } },
  death() { if (ok()) { noise({ g: 0.22, d: 0.8, fc: 900, fc2: 90 }); tone({ f: 200, f2: 38, type: 'sawtooth', g: 0.14, d: 0.9 }); } },
  ui()    { if (ok()) tone({ f: 660, f2: 880, type: 'sine', g: 0.05, d: 0.07 }); },
};

/* ---------- heartbeat — pace tracks shadow proximity ---------- */
export function heartbeat(prox, dt) {
  if (!ok() || prox < 0.22) { heartTimer = 0; return; }
  heartTimer -= dt;
  if (heartTimer <= 0) {
    heartTimer = 1.25 - prox * 0.95;           // 1.25s → 0.3s at your heels
    const g = 0.10 + prox * 0.16;
    tone({ f: 58, type: 'sine', g, d: 0.11, a: 0.004 });
    tone({ f: 50, type: 'sine', g: g * 0.7, d: 0.09, a: 0.004, t: 0.17 });
  }
}
