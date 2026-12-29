// Direct YouTube account sign-in on the phone itself, with no computer.
// Tapping Connect opens Google's sign-in page in the phone browser. Google
// sends the browser back to this site, which saves the account and hands a
// one-time token to the phone. The account token stays on this phone and is
// sent as X-Riddim-Account.

import { S, showToast, clearAccount } from './app.svelte.js';
import { readStore, writeStore, removeItem } from './storage.js';

export const A = $state({
  status: 'idle',          // idle | starting | waiting | done | error | expired
  connecting: false,
  waiting: false,
  link: '',
  error: '',
});

const PENDING_KEY = 'myriddim.accountPending';
let timer = null;
let deadline = 0;
let handoff = '';

function stopTimer() {
  if (timer) { clearTimeout(timer); timer = null; }
}

function newHandoff() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function saveAccount(account) {
  S.account = account;
  writeStore('myriddim.account', account);
}

export function forgetAccount(message) {
  clearAccount(message);
}

export function accountName() {
  return (S.account && S.account.name) || 'YouTube account';
}

export async function connectAccount() {
  if (A.connecting) return;
  stopTimer();
  // Open the window here, inside the tap, so the phone's popup blocker
  // allows it. It goes to Google as soon as the server gives the link.
  let win = null;
  try { win = window.open('about:blank', '_blank'); } catch { win = null; }
  A.connecting = true;
  A.status = 'starting';
  A.error = '';
  A.link = '';
  try {
    handoff = newHandoff();
    const response = await fetch('/api/yt/auth/web', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handoff }),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.url) {
      try { win && win.close(); } catch { /* already closed */ }
      A.error = data.error || 'Could not start YouTube sign-in.';
      A.status = 'error';
      return;
    }
    A.link = data.url;
    deadline = Date.now() + (Number(data.expires_in) || 900) * 1000;
    writeStore(PENDING_KEY, { handoff, deadline });
    A.waiting = true;
    A.status = 'waiting';
    if (win && !win.closed) { try { win.location.href = data.url; } catch { /* use the link button */ } }
    else { try { location.href = data.url; } catch { /* use the link button */ } }
    poll(0);
  } catch {
    try { win && win.close(); } catch { /* already closed */ }
    A.error = 'Could not reach the server. Try again.';
    A.status = 'error';
  } finally {
    A.connecting = false;
  }
}

function finish(account, token) {
  stopTimer();
  A.waiting = false;
  A.status = 'done';
  A.error = '';
  A.link = '';
  handoff = '';
  removeItem(PENDING_KEY);
  saveAccount({
    token,
    name: (account && account.name) || '',
    picture: (account && account.picture) || '',
  });
  showToast(account && account.name ? `Connected as ${account.name}` : 'YouTube account connected');
}

function fail(status, error) {
  stopTimer();
  A.waiting = false;
  A.status = status;
  A.error = error;
  A.link = '';
  handoff = '';
  removeItem(PENDING_KEY);
}

function poll(retries) {
  stopTimer();
  if (!A.waiting || !handoff) return;
  if (Date.now() > deadline) {
    fail('expired', 'The sign-in page expired. Tap Connect YouTube account again.');
    return;
  }
  timer = setTimeout(async () => {
    if (!A.waiting || !handoff) return;
    try {
      const response = await fetch('/api/yt/auth/web/poll?handoff=' + encodeURIComponent(handoff), { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status >= 500) { poll(Math.min(3, retries + 1)); return; }
        fail('error', data.error || 'Could not finish YouTube sign-in.');
        return;
      }
      if (data.status === 'done' && data.token) { finish(data.account || {}, data.token); return; }
      if (data.status === 'error') { fail('error', data.error || 'Could not finish YouTube sign-in.'); return; }
      if (data.status === 'expired') { fail('expired', 'The sign-in page expired. Tap Connect YouTube account again.'); return; }
      poll(0);
    } catch {
      poll(Math.min(3, retries + 1));
    }
  }, Math.max(1500, 2000 + retries * 1500));
}

export function cancelConnect() {
  stopTimer();
  A.waiting = false;
  A.link = '';
  handoff = '';
  removeItem(PENDING_KEY);
  if (A.status === 'waiting' || A.status === 'starting') { A.status = 'idle'; A.error = ''; }
}

export async function disconnectAccount() {
  const token = S.account && S.account.token;
  cancelConnect();
  S.account = null;
  removeItem('myriddim.account');
  A.status = 'idle';
  A.error = '';
  showToast('YouTube account disconnected');
  if (token) {
    fetch('/api/yt/auth/logout', { method: 'POST', headers: { 'X-Riddim-Account': token }, cache: 'no-store' }).catch(() => {});
  }
}

/** Ask the server which account this phone's saved token belongs to. */
export async function refreshAccount() {
  const account = readStore('myriddim.account');
  if (!account || !account.token) return;
  try {
    const response = await fetch('/api/yt/auth/me', { cache: 'no-store', headers: { 'X-Riddim-Account': account.token } });
    if (!response.ok) return;
    const data = await response.json().catch(() => ({}));
    if (data.signed_in) {
      if (data.name !== account.name || data.picture !== account.picture) {
        saveAccount({ ...account, name: data.name || account.name || '', picture: data.picture || account.picture || '' });
      }
    } else {
      // The server no longer knows this sign-in. Keep playing; ask to connect again.
      clearAccount();
    }
  } catch { /* keep the saved account while the network is down */ }
}

// A sign-in that was started before the app reloaded (the browser page came
// back to Riddim) picks up where it left off.
const savedPending = readStore(PENDING_KEY);
if (savedPending && savedPending.handoff && Number(savedPending.deadline) > Date.now()) {
  handoff = savedPending.handoff;
  deadline = Number(savedPending.deadline);
  A.waiting = true;
  A.status = 'waiting';
  poll(0);
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && A.waiting) poll(0);
  });
}
