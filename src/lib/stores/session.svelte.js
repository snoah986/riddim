// Backend connection, YouTube sign-in and the signed-in account.
import { api } from '../api.js';

export const session = $state({
  phase: 'booting',          // booting | offline | welcome | app
  authenticated: false,
  skipped: false,
  account: null,             // { name, handle, photo }
  connect: {
    active: false,
    step: 0,                 // 1 opening · 2 sign in · 3 checking · 4 importing · 5 done
    error: '',
    welcomeName: '',
  },
});

const SKIP_KEY = 'riddim.skippedSignIn';

let booting = false;
export async function boot() {
  if (booting) return;
  booting = true;
  try { await bootOnce(); } finally { booting = false; }
}

async function bootOnce() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const health = await api.health();
      session.authenticated = !!health.authenticated;
      break;
    } catch {
      session.phase = attempt > 3 ? 'offline' : 'booting';
      await new Promise((r) => setTimeout(r, 750));
      if (attempt === 39) return;
    }
  }
  session.skipped = localStorage.getItem(SKIP_KEY) === '1';
  if (session.authenticated) {
    await loadAccount();
    session.phase = 'app';
  } else {
    session.phase = session.skipped ? 'app' : 'welcome';
  }
}

export async function loadAccount() {
  try {
    const res = await api.account();
    session.account = res?.account || null;
    if (res && res.authenticated === false && !res.cached) session.authenticated = false;
  } catch {
    /* keep the last known account */
  }
}

let pollTimer = null;

export async function startConnect() {
  const c = session.connect;
  c.active = true; c.error = ''; c.step = 1; c.welcomeName = '';
  try {
    await api.chromeStart();
  } catch (err) {
    c.active = false; c.step = 0;
    c.error = err?.status === 400
      ? 'Riddim needs Chrome or Edge for sign-in, and neither was found on this PC.'
      : 'Couldn’t open Chrome. Press Connect to try again.';
    return;
  }
  c.step = 2;
  clearInterval(pollTimer);
  pollTimer = setInterval(pollConnect, 1000);
}

async function pollConnect() {
  const c = session.connect;
  let status;
  try { status = await api.chromeStatus(); } catch { return; }
  const state = status?.state;
  if (state === 'waiting') c.step = /signed in/i.test(status.message || '') ? 3 : 2;
  else if (state === 'connecting') c.step = 3;
  else if (state === 'connected') {
    clearInterval(pollTimer);
    c.step = 4;
    session.authenticated = true;
    await loadAccount();
    c.welcomeName = status.account || session.account?.name || '';
    c.step = 5;
    localStorage.removeItem(SKIP_KEY);
    session.skipped = false;
    setTimeout(() => { c.active = false; session.phase = 'app'; }, 1200);
  } else if (['error', 'timeout', 'closed'].includes(state)) {
    clearInterval(pollTimer);
    c.active = false; c.step = 0;
    // Backend messages for these states are short and plain (raw causes go to the log).
    c.error = status.message || 'YouTube rejected the sign-in. Sign in again in the Chrome window, then press Connect.';
  } else if (state === 'cancelled') {
    clearInterval(pollTimer);
    c.active = false; c.step = 0;
  }
}

export async function cancelConnect() {
  clearInterval(pollTimer);
  session.connect.active = false;
  session.connect.step = 0;
  try { await api.chromeCancel(); } catch { /* window may already be closed */ }
}

export function skipSignIn() {
  localStorage.setItem(SKIP_KEY, '1');
  session.skipped = true;
  session.phase = 'app';
}

export function showWelcome() {
  session.connect.error = '';
  session.phase = 'welcome';
}

export async function signOut() {
  try { await api.logout(); } catch { /* signed out locally either way */ }
  session.authenticated = false;
  session.account = null;
  localStorage.removeItem(SKIP_KEY);
  session.skipped = false;
  session.phase = 'welcome';
}
