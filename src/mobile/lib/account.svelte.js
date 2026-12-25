// Direct YouTube account sign-in on the phone itself, with no computer.
// The server shows a short Google code; the user types it at google.com/device.
// The account token stays on this phone and is sent as X-Riddim-Account.

import { S, showToast, clearAccount } from './app.svelte.js';
import { readStore, writeStore, removeItem } from './storage.js';

export const A = $state({
  status: 'idle',          // idle | starting | waiting | done | error | expired
  connecting: false,
  waiting: false,
  session: '',
  code: '',
  link: 'https://www.google.com/device',
  interval: 5,
  error: '',
});

let timer = null;
let deadline = 0;

function stopTimer() {
  if (timer) { clearTimeout(timer); timer = null; }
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
  A.connecting = true;
  A.status = 'starting';
  A.error = '';
  A.code = '';
  A.session = '';
  try {
    const response = await fetch('/api/yt/auth/start', { method: 'POST', cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.session) {
      A.error = data.error || 'Could not start YouTube sign-in.';
      A.status = 'error';
      return;
    }
    A.session = data.session;
    A.code = data.user_code || '';
    A.link = data.verification_url || 'https://www.google.com/device';
    A.interval = Math.max(5, Number(data.interval) || 5);
    deadline = Date.now() + (Number(data.expires_in) || 600) * 1000;
    A.waiting = true;
    A.status = 'waiting';
    poll(0);
  } catch {
    A.error = 'Could not reach the server. Try again.';
    A.status = 'error';
  } finally {
    A.connecting = false;
  }
}

function poll(retries) {
  stopTimer();
  if (!A.waiting || !A.session) return;
  if (Date.now() > deadline) {
    A.waiting = false;
    A.status = 'expired';
    A.error = 'The code expired. Tap Connect to get a new one.';
    return;
  }
  timer = setTimeout(async () => {
    if (!A.waiting) return;
    try {
      const response = await fetch('/api/yt/auth/poll?session=' + encodeURIComponent(A.session), { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        A.waiting = false;
        A.status = 'error';
        A.error = data.error || 'Could not finish YouTube sign-in.';
        return;
      }
      if (data.status === 'done' && data.token) {
        A.waiting = false;
        A.status = 'done';
        A.error = '';
        A.code = '';
        A.session = '';
        saveAccount({
          token: data.token,
          name: (data.account && data.account.name) || '',
          picture: (data.account && data.account.picture) || '',
        });
        showToast(data.account && data.account.name ? `Connected as ${data.account.name}` : 'YouTube account connected');
        return;
      }
      if (data.status === 'denied') {
        A.waiting = false;
        A.status = 'error';
        A.error = 'Sign-in was cancelled.';
        return;
      }
      if (data.status === 'expired') {
        A.waiting = false;
        A.status = 'expired';
        A.error = 'The code expired. Tap Connect to get a new one.';
        return;
      }
      if (data.status === 'error') {
        A.waiting = false;
        A.status = 'error';
        A.error = data.error || 'Could not finish YouTube sign-in.';
        return;
      }
      if (data.interval) A.interval = Math.max(5, Number(data.interval) || A.interval);
      poll(0);
    } catch {
      poll(Math.min(3, retries + 1));
    }
  }, Math.max(2000, A.interval * 1000 + retries * 2000));
}

export function cancelConnect() {
  stopTimer();
  A.waiting = false;
  A.session = '';
  A.code = '';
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
