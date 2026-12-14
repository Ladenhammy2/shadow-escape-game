// main.js — boot, canvas sizing, fixed-timestep loop, DOM screens + HUD wiring.
import { initInput, input, pressJump, releaseJump } from './input.js';
import { Renderer } from './render.js';
import { Game } from './game.js';
import { store } from './storage.js';
import { sfx, unlock, heartbeat } from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('c');

// Virtual resolution: the view is always VH units tall (landscape-native);
// visible width follows the device aspect. All gameplay uses these units.
export const VH = 720;
export const view = { w: 1280, h: VH, scale: 1, dpr: 1, dprCap: 2 };

// Mobile/capacitor webviews start at lower backing resolution — flat
// silhouettes don't need full devicePixelRatio and fill-rate is the #1 cost.
// The auto-quality tuner below can step it down further (or you can raise it).
const isMobile = 'ontouchstart' in window || location.protocol === 'capacitor:';
view.dprCap = isMobile ? 1.5 : 2;

function resize() {
  view.dpr = Math.min(window.devicePixelRatio || 1, view.dprCap);
  canvas.width = Math.round(innerWidth * view.dpr);
  canvas.height = Math.round(innerHeight * view.dpr);
  view.scale = canvas.height / VH;        // fit height
  view.w = canvas.width / view.scale;     // width follows aspect
}
addEventListener('resize', resize);
resize();

initInput(canvas);
// audio context unlocks on first gesture
addEventListener('pointerdown', unlock);
addEventListener('keydown', unlock);
const renderer = new Renderer(canvas, view);
const game = new Game(view);
window.__game = game;   // dev/debug handle
window.__view = view;
window.__perf = () => ({ emaCost: +emaCost.toFixed(2), dpr: view.dpr, dprCap: view.dprCap, motes: renderer.moteCap, px: canvas.width + 'x' + canvas.height });
store.load();
input.mode = store.data.controls;

/* ---------- screens ---------- */
const screens = ['screen-title', 'screen-how', 'screen-settings', 'screen-pause', 'screen-over'];
function show(id) {
  for (const s of screens) $(s).classList.toggle('hidden', s !== id);
  $('hud').classList.toggle('hidden', id !== null && id !== 'screen-pause');
  $('touch-ctl').classList.toggle('hidden', !(id === null && input.mode === 'manual'));
}

function gotoTitle() {
  game.screen = 'menu';
  const d = store.data;
  $('title-best').textContent = d.best > 0
    ? `best ${d.best | 0} m  ·  ${d.totalOrbs} orbs lifetime`
    : '';
  show('screen-title');
}

function startRun() {
  game.start();
  game.screen = 'playing';
  show(null);
}

const CAUSES = {
  shadow: 'Consumed by your own shadow',
  spikes: 'Impaled on the dark',
  saw: 'Shredded by the machine',
  ceiling: 'Skull met stone — slide lower',
  pit: 'The abyss kept you',
};

let overShown = false;
function showOver() {
  const d = store.data;
  const isBest = game.dist > d.best;
  if (isBest) d.best = game.dist;
  d.bestOrbs = Math.max(d.bestOrbs, game.orbs);
  d.totalOrbs += game.orbs; d.runs++;
  store.save();
  $('over-dist').textContent = game.dist | 0;
  $('over-orbs').textContent = game.orbs;
  $('over-time').textContent = game.t | 0;
  $('over-cause').textContent = CAUSES[game.deathCause] || 'The dark won';
  $('over-best').textContent = isBest ? '★ new best distance' : `best ${d.best | 0} m`;
  show('screen-over');
  overShown = true;
}

/* ---------- buttons ---------- */
$('btn-play').onclick = () => { sfx.ui(); startRun(); }
$('btn-how').onclick = () => { sfx.ui(); show('screen-how'); }
$('btn-how-back').onclick = () => gotoTitle();
$('btn-settings').onclick = () => { sfx.ui(); show('screen-settings'); }
$('btn-set-back').onclick = () => game.screen === 'paused' ? show('screen-pause') : gotoTitle();
$('btn-pause').onclick = () => { game.screen = 'paused'; show('screen-pause'); };
$('btn-resume').onclick = () => { sfx.ui(); game.screen = 'playing'; show(null); };
$('btn-p-restart').onclick = () => startRun();
$('btn-p-settings').onclick = () => show('screen-settings');
$('btn-p-menu').onclick = () => gotoTitle();
$('btn-retry').onclick = () => { sfx.ui(); overShown = false; startRun(); };
$('btn-over-menu').onclick = () => { overShown = false; gotoTitle(); };

/* settings widgets */
function refreshSettings() {
  const d = store.data;
  for (const b of $('seg-controls').querySelectorAll('button'))
    b.classList.toggle('on', b.dataset.v === d.controls);
  $('set-sound').classList.toggle('on', d.sound);
  $('set-vib').classList.toggle('on', d.vibration);
}
$('seg-controls').onclick = e => {
  if (!e.target.dataset.v) return;
  store.data.controls = e.target.dataset.v;
  input.mode = e.target.dataset.v;
  store.save(); refreshSettings();
};
$('set-sound').onclick = () => { store.data.sound = !store.data.sound; store.save(); refreshSettings(); };
$('set-vib').onclick = () => { store.data.vibration = !store.data.vibration; store.save(); refreshSettings(); };
refreshSettings();

/* manual-mode touch buttons */
function bindHold(id, on, off) {
  const el = $(id);
  el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); on(); });
  el.addEventListener('pointerup', () => off && off());
  el.addEventListener('pointercancel', () => off && off());
}
bindHold('tc-l', () => input.left = true, () => input.left = false);
bindHold('tc-r', () => input.right = true, () => input.right = false);
bindHold('tc-jump', () => pressJump(), () => releaseJump());
bindHold('tc-slide', () => input.slideHeld = true, () => input.slideHeld = false);

/* ---------- HUD ---------- */
const proxFill = $('prox-fill'), hudDist = $('hud-dist'), hudOrbs = $('hud-orbs'),
      banner = $('tier-banner');
let bannerT = 0, lastProx = -1, lastDist = -1, lastOrbs = -1;

function setBanner(text, color) {
  banner.textContent = text;
  banner.style.color = color;
  banner.style.textShadow = `0 0 22px ${color}`;
  bannerT = 2.4;
  banner.classList.remove('hidden');
}

function hud(s) {
  const dm = s.dist | 0;
  if (dm !== lastDist) { hudDist.textContent = `${dm} m`; lastDist = dm; }
  if (s.orbCount !== lastOrbs) { hudOrbs.textContent = s.orbCount; lastOrbs = s.orbCount; }
  if (Math.abs(s.prox - lastProx) > 0.01) { proxFill.style.width = `${(s.prox * 100) | 0}%`; lastProx = s.prox; }
  if (s.tierFlash) { game.tierFlash = 0; setBanner('YOUR SHADOW GROWS HUNGRIER', '#ff5d73'); }
  else if (s.zoneFlash) { game.zoneFlash = 0; setBanner(s.zoneName.toUpperCase(), '#9fe8f5'); }
}

/* ---------- loop ---------- */
const STEP = 1 / 120;
let last = performance.now();
let acc = 0;

// auto-quality: if sim+draw stays expensive, drop backing resolution and
// particle counts until the frame budget is met. Silhouette art hides it well.
let emaCost = 12, tuneT = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;
  acc += dt;
  const t0 = performance.now();
  while (acc >= STEP) { game.update(STEP); acc -= STEP; }

  if (input.pausePressed) {
    input.pausePressed = false;
    if (game.screen === 'playing') { game.screen = 'paused'; show('screen-pause'); }
    else if (game.screen === 'paused') { game.screen = 'playing'; show(null); }
  }
  if (game.screen === 'over' && !overShown) showOver();

  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) banner.classList.add('hidden'); }

  const s = game.scene();
  renderer.draw(s);
  if (game.screen === 'playing') { hud(s); heartbeat(s.prox, dt); }

  // frame-cost EMA → degrade quality before the user feels lag
  emaCost = emaCost * 0.92 + (performance.now() - t0) * 0.08;
  tuneT += dt;
  if (tuneT > 2.5) {
    tuneT = 0;
    if (emaCost > 20 && view.dprCap > 1) {
      view.dprCap = Math.max(1, +(view.dprCap - 0.25).toFixed(2));
      resize();
    }
    if (emaCost > 24 && renderer.moteCap > 24) {
      renderer.moteCap = Math.max(24, renderer.moteCap - 14);
    }
  }
}

gotoTitle();
requestAnimationFrame(frame);

// SW only on real hosting — bundled APK files are already offline, and
// localhost dev must always serve fresh code.
if ('serviceWorker' in navigator &&
    location.protocol === 'https:' && !/localhost|127\.0\.0\.1/.test(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
