// Phone & Remote: pairing a phone to control Riddim.
//   GET  /api/remote/access               -> { enabled, code, expires_in, devices, link, url, error, ... }
//   POST /api/remote/access/start|code|pause|lock

import { get, post } from '../api.js';
import { toast } from './ui.svelte.js';

export const phone = $state({
  loaded: false, busy: false, enabled: false, code: null, expiresIn: 0,
  devices: 0, link: '', url: '', error: '', attemptsRemaining: null,
});

function take(s) {
  if (!s) return;
  phone.enabled = !!s.enabled;
  phone.code = s.code || null;
  phone.expiresIn = s.expires_in || 0;
  phone.devices = s.devices ?? phone.devices;
  phone.link = s.link || '';
  phone.url = s.url || '';
  phone.error = s.error ? 'The public link couldn’t open. Check your connection and try again.' : '';
  phone.attemptsRemaining = s.attempts_remaining ?? null;
  phone.loaded = true;
}

export async function refreshPhone() {
  try { take(await get('/api/remote/access', null, { timeout: 8000 })); }
  catch { phone.loaded = true; }
}

async function act(path, done) {
  if (phone.busy) return;
  phone.busy = true;
  try { take(await post(path, {}, { timeout: 45000 })); if (done) toast(done); await refreshPhone(); }
  catch (err) { toast(err?.message || 'That didn’t work. Try again.'); }
  finally { phone.busy = false; }
}

export const startPhone = () => act('/api/remote/access/start');
export const newCode = () => act('/api/remote/access/code');
export const pausePhone = () => act('/api/remote/access/pause', 'Phone control paused. Paired phones reconnect when you turn it back on.');
export const lockPhone = () => act('/api/remote/access/lock', 'All phones signed out.');
