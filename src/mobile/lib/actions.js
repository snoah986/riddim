// Touch helpers for the phone UI.
import { suppressClicks } from './app.svelte.js';

/**
 * Long press (460 ms, finger still) runs `handler` instead of the tap, with a
 * short vibration, like the old phone page. The click that ends the press is
 * swallowed so the row does not also play.
 */
export function longpress(node, handler) {
  let timer = null, start = null, current = handler;
  const cancel = () => { clearTimeout(timer); timer = null; start = null; };
  const down = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest && event.target.closest('[data-no-longpress]')) return;
    start = { x: event.clientX, y: event.clientY };
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      suppressClicks(700);
      try { if (navigator.vibrate) navigator.vibrate(12); } catch { /* ignore */ }
      current?.();
    }, 460);
  };
  const move = (event) => {
    if (!start) return;
    if (Math.abs(event.clientX - start.x) > 10 || Math.abs(event.clientY - start.y) > 10) cancel();
  };
  const menu = (event) => event.preventDefault();
  node.addEventListener('pointerdown', down, { passive: true });
  node.addEventListener('pointermove', move, { passive: true });
  node.addEventListener('pointerup', cancel, { passive: true });
  node.addEventListener('pointercancel', cancel, { passive: true });
  node.addEventListener('contextmenu', menu);
  return {
    update(next) { current = next; },
    destroy() {
      cancel();
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', cancel);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('contextmenu', menu);
    },
  };
}

/**
 * Vertical swipe on a handle: calls onmove(dy) while dragging and
 * onend(dy, velocity) on release. Used for the mini player (up) and the full
 * player (down).
 */
export function swipe(node, opts) {
  let o = opts, startY = 0, startT = 0, dy = 0, active = false, id = null;
  const down = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest && event.target.closest('input, [data-no-swipe]')) return;
    active = true; id = event.pointerId; startY = event.clientY; startT = performance.now(); dy = 0;
  };
  const move = (event) => {
    if (!active || event.pointerId !== id) return;
    dy = event.clientY - startY;
    if (Math.abs(dy) > 6) o.onmove?.(dy);
  };
  const up = (event) => {
    if (!active || event.pointerId !== id) return;
    active = false;
    const v = dy / Math.max(1, performance.now() - startT);
    if (Math.abs(dy) > 6) suppressClicks(250);
    o.onend?.(dy, v);
  };
  node.addEventListener('pointerdown', down, { passive: true });
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerup', up, { passive: true });
  window.addEventListener('pointercancel', up, { passive: true });
  return {
    update(next) { o = next; },
    destroy() {
      node.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    },
  };
}
