// Is the engine (Flask on 5178) still answering, and is the PC online?
// api.js reports every request here; when the engine stops answering we poll
// /api/health quietly and tell the rest of the app when it is back.
import { API_BASE } from '../api.js';

export const conn = $state({
  engine: true,          // false after a request could not reach the backend
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  retrying: false,
});

let timer = null;
let delay = 1500;
const listeners = new Set();

/** Run `fn` each time the engine comes back after a drop. */
export function onReconnect(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function engineReached() {
  if (conn.engine) return;
  conn.engine = true;
  clearTimeout(timer); timer = null; delay = 1500;
  for (const fn of listeners) { try { fn(); } catch { /* one listener never blocks the rest */ } }
}

export function engineLost() {
  if (!conn.engine) return;
  conn.engine = false;
  schedule();
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(probe, delay);
  delay = Math.min(delay * 1.6, 10000);
}

export async function probe() {
  conn.retrying = true;
  try {
    const res = await fetch(API_BASE + '/api/health', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (res.ok) { engineReached(); return true; }
  } catch { /* still down */ } finally { conn.retrying = false; }
  if (!conn.engine) schedule();
  return false;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { conn.online = true; });
  window.addEventListener('offline', () => { conn.online = false; });
}
