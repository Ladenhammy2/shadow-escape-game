// input.js — unified touch + keyboard input.
// Modes: 'auto'  — character auto-runs; tap/hold = jump, swipe-down = slide.
//        'manual'— left/right held to run; tap right side / button = jump.
// Manual on-screen buttons arrive with the HUD phase; the flags exist now.

export const input = {
  mode: 'auto',
  jumpPressed: false,   // edge — consumed by player each step
  jumpHeld: false,
  slideHeld: false,
  left: false,
  right: false,
  pausePressed: false,  // edge — consumed by game
};

const SLIDE_DY = 42;          // px of downward drag that turns a touch into slide
let touchId = null, touchY0 = 0, touchSlid = false;

export function pressJump() { input.jumpPressed = true; input.jumpHeld = true; }
export function releaseJump() { input.jumpHeld = false; }

export function initInput(el) {
  el.addEventListener('pointerdown', e => {
    if (touchId !== null) return;
    touchId = e.pointerId; touchY0 = e.clientY; touchSlid = false;
    el.setPointerCapture(e.pointerId);
    if (input.mode === 'auto') pressJump();
    else (e.clientX > innerWidth * 0.5 ? pressJump() : (input.right = true));
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== touchId) return;
    if (!touchSlid && e.clientY - touchY0 > SLIDE_DY) {
      touchSlid = true;
      if (input.mode === 'auto') releaseJump();   // drag cancelled the jump
      input.slideHeld = true;
    }
  });
  const up = e => {
    if (e.pointerId !== touchId) return;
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
