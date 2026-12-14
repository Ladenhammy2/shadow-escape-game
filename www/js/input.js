// input.js — unified touch + keyboard input.
// Modes: 'auto'  — character auto-runs; tap/hold = jump, swipe-down = slide.
//        'manual'— left/right held to run; tap right side / button = jump.
//
// Auto-mode gesture arbitration: the jump is PENDING for a short window after
// touchdown. It commits only if the touch doesn't become a downward swipe —
// detected early via velocity (fast flicks) or distance (slow drags). A quick
// tap fires the jump on release.

export const input = {
  mode: 'auto',
  jumpPressed: false,   // edge — consumed by player each step
  jumpHeld: false,
  slideHeld: false,
  left: false,
  right: false,
  pausePressed: false,  // edge — consumed by game
};

const SLIDE_DY = 36;          // px of downward drag that locks in a slide
const SLIDE_V = 1.1;          // px/ms instantaneous flick speed that locks in early
const SLIDE_V_DY = 12;        // min px moved for the velocity test
const JUMP_COMMIT_MS = 80;    // hold this long without sliding → it's a jump

let touchId = null, touchY0 = 0, touchT0 = 0, touchSlid = false;
let lastMoveY = 0, lastMoveT = 0;
let pendingJump = false, jumpTimer = 0;

export function pressJump() { input.jumpPressed = true; input.jumpHeld = true; }
export function releaseJump() { input.jumpHeld = false; }

function cancelPending() {
  pendingJump = false;
  clearTimeout(jumpTimer);
}

export function initInput(el) {
  el.addEventListener('pointerdown', e => {
    if (touchId !== null) return;
    touchId = e.pointerId; touchY0 = e.clientY; touchT0 = performance.now(); touchSlid = false;
    lastMoveY = touchY0; lastMoveT = touchT0;
    try { el.setPointerCapture(e.pointerId); } catch {}
    if (input.mode === 'auto') {
      pendingJump = true;
      jumpTimer = setTimeout(() => { if (pendingJump) { pendingJump = false; pressJump(); } }, JUMP_COMMIT_MS);
    } else if (e.clientX > innerWidth * 0.5) {
      pressJump();   // manual: right half of screen = jump (buttons do movement)
    }
  });

  el.addEventListener('pointermove', e => {
    if (e.pointerId !== touchId) return;
    const now = performance.now();
    const dy = e.clientY - touchY0;
    const iv = (e.clientY - lastMoveY) / Math.max(1, now - lastMoveT); // per-event px/ms
    lastMoveY = e.clientY; lastMoveT = now;
    if (!touchSlid && (dy >= SLIDE_DY || (dy > SLIDE_V_DY && iv > SLIDE_V))) {
      touchSlid = true;
      cancelPending();
      input.slideHeld = true;
    }
  });

  const up = e => {
    if (e.pointerId !== touchId) return;
    if (pendingJump) {          // quick tap — never slid, never held long enough
      cancelPending();
      pressJump(); releaseJump();
    }
    touchId = null; touchSlid = false;
    releaseJump(); input.slideHeld = false; input.left = input.right = false;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);

  addEventListener('keydown', e => {
    if (e.repeat) return;
    switch (e.code) {
      case 'Space': case 'ArrowUp': case 'KeyW': pressJump(); break;
      case 'ArrowDown': case 'KeyS': input.slideHeld = true; break;
      case 'ArrowLeft': case 'KeyA': input.left = true; break;
      case 'ArrowRight': case 'KeyD': input.right = true; break;
      case 'Escape': case 'KeyP': input.pausePressed = true; break;
    }
  });
  addEventListener('keyup', e => {
    switch (e.code) {
      case 'Space': case 'ArrowUp': case 'KeyW': releaseJump(); break;
      case 'ArrowDown': case 'KeyS': input.slideHeld = false; break;
      case 'ArrowLeft': case 'KeyA': input.left = false; break;
      case 'ArrowRight': case 'KeyD': input.right = false; break;
    }
  });
}
