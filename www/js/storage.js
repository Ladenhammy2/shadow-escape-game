// storage.js — localStorage persistence: best run + settings.
const KEY = 'shadowEscape.v1';

const DEFAULTS = {
  best: 0,            // best distance (m)
  bestOrbs: 0,        // most orbs in one run
  totalOrbs: 0,
  runs: 0,
  sound: true,
  vibration: true,
  controls: 'auto',   // 'auto' | 'manual'
};

export const store = {
  data: { ...DEFAULTS },
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = { ...DEFAULTS, ...JSON.parse(raw) };
    } catch { /* private mode etc. — run on defaults */ }
    return this.data;
  },
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {}
  },
};
