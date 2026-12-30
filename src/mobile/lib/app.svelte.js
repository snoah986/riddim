// The phone app's engine: pairing, the remote-control link to the desktop
// player, playback on the phone itself, the lock-screen card and the offline
// downloads. Ported line by line from the old backend/static/mobile.html (kept
// in docs/legacy/mobile.html); docs/MOBILE-PARITY.md lists every behaviour.
//
// The UI reads the reactive `S` object. Timers, generations and other
// bookkeeping stay in plain module variables, as they did in the old page.

import {
  AUTH_COOKIE, readStore, writeStore, getItem, setItem, removeItem, readCookie, writeCookie,
  idbAll, idbGet, idbPut, idbDel, cacheGet, cachePut, setBlockedHandler, sleep, trackIdOf, shuffledCopy,
} from './storage.js';
import { applyCover } from './theme.svelte.js';
import { loadPhoneLyrics, cacheTrackLyrics } from './lyrics.js';
import { partyActive, enterPartyMode as _enterParty, initParty, partyCleanup } from './party.svelte.js';
import { queueAdd, resumeQueueOnBoot, fetchCover } from './downloads.svelte.js';
import { analyseBytes, cachedAnalysis } from '../../lib/audio/beatgrid.js';
import { planTransition, expectedIncoming, phaseCorrection, mixVolumes } from '../../lib/audio/djplan.js';
import { createStation, noteStart, noteSkip, nextSeed, pickFresh } from '../../lib/radio.js';

const EMPTY_STATE = () => ({ current_track: null, is_playing: false, current_time: 0, duration: 0, volume: 1, queue: [], lyrics: [] });

export const IS_IOS = typeof navigator !== 'undefined'
  && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export const IS_ANDROID = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

export const S = $state({
  registry: false,          // served by the published phone app at /
  token: getItem('myriddim.remoteToken') || '',
  account: readStore('myriddim.account') || null,   // direct YouTube account sign-in
  device: readStore('myriddim.device'),
  rs: EMPTY_STATE(),        // the desktop's last report
  offlineTicks: 0,
  stateStale: false,
  booted: false,
  shown: 0,                 // the desktop clock drawn on the bar
  seeking: false,
  local: null,              // the song this phone plays itself
  localQueue: [],
  localIndex: 0,
  localPaused: true,
  localTime: 0,
  localDuration: 0,
  localVolume: 1,
  playTarget: getItem('myriddim.playTarget') === 'desktop' ? 'desktop' : 'phone',
  radio: null,              // { seedId, title, artist } while a station plays on the phone
  dj: getItem('myriddim.dj') !== '0',   // DJ transitions between phone songs
  searchSource: getItem('myriddim.searchSource') === 'soundcloud' ? 'soundcloud' : 'youtube',

  // UI
  screen: 'home',           // home | search | playlists | downloads | party
  playerOpen: false,
  lyricsView: false,        // the full player shows lyrics instead of the art
  drawer: null,             // queue | playlist
  sheet: null,              // more | device | add
  sheetTrack: null,
  pair: { show: false, mode: '', note: '' },
  pairBusy: false,
  retryBusy: false,
  scanning: false,
  online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  connectionError: false,
  toast: '',
  toastKey: 0,
  playlist: null,           // { id, title, tracks, offline, status }
  artist: null,             // { id, name, thumbnail, songs, status }
  album: null,              // { id, title, artist, thumbnail, tracks, status }
  artistMixerOpen: false,   // kept out of the way of detail navigation
  lyrics: { for: null, status: 'idle', data: null },
  installable: false,
  stageUrl: '',
  stageClip: 0,
  queueAdded: [],           // ids added to the computer's queue from a row
});

let base = getItem('myriddim.remoteBase') || '';
let resumeTimer = null, pairTimer = null, pollTimer = null, reconnectTimer = null, toastTimer = null, seekTimer = null;
let pendingPairCode = '';
let directPair = '';
let syncInFlight = false;
let syncRequest = 0;
let commandChain = Promise.resolve();
let pendingSeek = null;
export const trackSources = new Map();

export const getBase = () => base;
export const setBase = (value) => { base = value; };

if (IS_IOS && typeof document !== 'undefined') document.documentElement.classList.add('ios');

// Show the last song at once on open, even before the player answers.
try {
  const lastState = JSON.parse(getItem('myriddim.lastState') || 'null');
  if (lastState && lastState.track) {
    S.rs.current_track = lastState.track;
    S.rs.duration = Number(lastState.duration) || 0;
    S.rs.current_time = Number(lastState.time) || 0;
  }
} catch { /* first run */ }

// --- small helpers -------------------------------------------------------------
export function showToast(message) {
  S.toast = message; S.toastKey += 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { S.toast = ''; }, 2600);
}
setBlockedHandler(() => showToast('Storage is busy. Close this app in your browser, then try again.'));

export const nowTrack = () => S.local || S.rs.current_track;
export const isPlaying = () => (S.local ? !S.localPaused : (!!S.rs.is_playing && S.offlineTicks <= 2));

function showConnectionError() { S.connectionError = true; }
function hideConnectionError() { S.connectionError = false; }

export function showPairOverlay(show, message, mode) {
  S.pair = { show: !!show, mode: mode || '', note: message || (show ? S.pair.note : '') };
  if (show && !message && !mode) S.pair.note = '';
}
export const openPairing = () => showPairOverlay(true, '', '');

export const standalone = () => S.registry && !S.token;
export const useCloud = () => S.registry && (!S.token || S.offlineTicks > 2);
// A YouTube account connected on this phone itself (no computer needed).
export const accountActive = () => useCloud() && !!(S.account && S.account.token);
export function clearAccount(message) {
  S.account = null;
  removeItem('myriddim.account');
  if (message) showToast(message);
}
const cloudAudio = (id) => `/api/yt/audio/${encodeURIComponent(id)}`;

export function withToken(options) {
  const next = Object.assign({}, options || {});
  next.headers = Object.assign({}, next.headers || {});
  if (S.token) next.headers['X-Remote-Token'] = S.token;
  return next;
}

// --- hosts and addresses -------------------------------------------------------
const REGISTRY_KEY = 'myriddim.registry';
async function detectRegistry() {
  // The published app answers this; the desktop's own page does not.
  try {
    const response = await fetch('/api/registry/health', { cache: 'no-store' });
    if (!response.ok) { removeItem(REGISTRY_KEY); return false; }
    const data = await response.json();
    const ok = !!(data && data.ok);
    if (ok) setItem(REGISTRY_KEY, '1'); else removeItem(REGISTRY_KEY);
    return ok;
  } catch {
    // No connection: the phone still opens in the mode it last knew, so the
    // saved songs and on-phone playlists keep working offline.
    return getItem(REGISTRY_KEY) === '1';
  }
}
export const isOffline = () => !S.online;
export async function resolveBase() {
  // A scanned link carries the player's own address: use it before asking
  // the registry, which can lag behind a fresh tunnel.
  if (directPair) { base = directPair; return base; }
  if (!S.registry) {
    base = getItem('myriddim.remoteBase') || `${location.protocol}//${location.host}`;
    return base;
  }
  const device = S.device;
  if (device && device.id && device.secret) {
    try {
      const response = await fetch(`/api/registry/lookup?device_id=${encodeURIComponent(device.id)}&secret=${encodeURIComponent(device.secret)}`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.url) { base = data.url; setItem('myriddim.remoteBase', base); return base; }
    } catch { /* fall through to the last known address */ }
  }
  base = getItem('myriddim.remoteBase') || base || '';
  return base;
}
async function resolveCode(code) {
  if (!S.registry) return base || `${location.protocol}//${location.host}`;
  const response = await fetch(`/api/registry/code?code=${encodeURIComponent(code)}`, { cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.url) throw Error(data.error || 'That code is wrong or has expired.');
  base = data.url; setItem('myriddim.remoteBase', base);
  return base;
}
function hashCode() {
  const match = String(location.hash || '').match(/[#&]c=(\d{6})/);
  return match ? match[1] : '';
}
function hashDirect() {
  const match = String(location.hash || '').match(/[#&]u=([^&]+)/);
  try { return match ? decodeURIComponent(match[1]) : ''; } catch { return ''; }
}

// --- requests --------------------------------------------------------------------
// Sync diagnostic: one short line per event, written to logs/sync-YYYYMMDD.log
// on the player. Never retried, never awaited, never shown to the user.
const SYNC_TAG = (() => { try { let tag = sessionStorage.getItem('myriddim.syncTag'); if (!tag) { tag = 'ph-' + Math.random().toString(36).slice(2, 7); sessionStorage.setItem('myriddim.syncTag', tag); } return tag; } catch { return 'ph-x'; } })();
export function syncLog(line) {
  // The sync log lives on the paired computer. With no computer there is
  // nowhere to write it, so skip the request (no 404 in the console).
  try {
    if (useCloud() || standalone() || !S.token) return;
    request('/api/debug/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ line: `${SYNC_TAG} ${line}` }), retry: false, timeout: 4000 }).catch(() => {});
  } catch { /* diagnostic only */ }
}

// Paths the published Worker serves itself. On the published page (no paired
// computer, or the computer is asleep) these go to the phone's own origin so
// the app works on its own. The computer is only needed for the YouTube account
// and the remote-control link.
const CLOUD_PATHS = ['/api/home/', '/api/mix/', '/api/lyrics', '/api/karaoke-lyrics', '/api/discover/', '/api/search',
  '/api/playlists', '/api/playlist/', '/api/stats/'];
const ACCOUNT_PATHS = ['/api/home/', '/api/playlists', '/api/playlist/', '/api/stats/'];

async function cloudRequest(path, options, attempt = 0) {
  const settings = Object.assign({}, options || {});
  const timeout = Number(settings.timeout) || 20000;
  const canRetry = settings.retry !== false && (!settings.method || settings.method === 'GET');
  delete settings.timeout; delete settings.retry;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const accountPath = accountActive() && ACCOUNT_PATHS.some((prefix) => path.startsWith(prefix));
  if (accountPath) {
    settings.headers = Object.assign({}, settings.headers || {}, { 'X-Riddim-Account': S.account.token });
  }
  try {
    const next = Object.assign({ cache: 'no-store' }, settings, { signal: controller.signal });
    const response = await fetch(path, next);
    if (!response.ok) {
      if (response.status === 429 && attempt < 1) {
        await sleep(1500);
        return await cloudRequest(path, options, attempt + 1);
      }
      if (response.status >= 500 && attempt < 1 && canRetry) {
        await sleep(500);
        return await cloudRequest(path, options, attempt + 1);
      }
      const data = await response.json().catch(() => ({}));
      if (response.status === 401 && accountPath) {
        clearAccount('YouTube account sign-in expired. Connect again.');
      }
      const said = typeof data.error === 'string' && data.error.length < 140 ? data.error : '';
      const error = Error(said || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return await response.json();
  } catch (error) {
    if (attempt < 1 && canRetry && navigator.onLine !== false && !(error && error.status >= 400 && error.status < 500)) {
      await sleep(500);
      return await cloudRequest(path, options, attempt + 1);
    }
    throw error;
  } finally { clearTimeout(timer); }
}

export async function request(path, options, attempt = 0) {
  if (useCloud() && CLOUD_PATHS.some((prefix) => path.startsWith(prefix))) {
    return await cloudRequest(path, options, attempt);
  }
  // A dead tunnel can leave a fetch hanging for minutes; fail fast so the
  // reconnect loop gets a chance to find the desktop's new address. Library
  // reads get a longer window and one retry; reads sync stays quick.
  const settings = Object.assign({}, options || {});
  const timeout = Number(settings.timeout) || 20000;
  const canRetry = settings.retry !== false && (!settings.method || settings.method === 'GET');
  delete settings.timeout; delete settings.retry;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const next = Object.assign({ cache: 'no-store' }, settings, { signal: controller.signal });
    const response = await fetch(`${base}${path}`, withToken(next));
    if (response.status === 401 && S.token) {
      if (attempt < 1 && await resumeSession()) return await request(path, options, attempt + 1);
      forgetPairing('The player was locked. Enter its new code.');
      throw Error('Remote locked');
    }
    if (!response.ok) {
      // Search is capped per minute. Wait out a short cap instead of
      // telling the user that search is broken.
      if (response.status === 429 && attempt < 1) {
        const limited = await response.json().catch(() => ({}));
        await sleep(Math.min(6000, Math.max(700, (Number(limited.retry_after) || 1.5) * 1000)));
        return await request(path, options, attempt + 1);
      }
      if (response.status >= 500 && attempt < 1 && canRetry) { await sleep(400); return await request(path, options, attempt + 1); }
      // Keep the server's own short message for the party (cooldowns, quotas),
      // but never raw exception text.
      const data = await response.json().catch(() => ({}));
      const said = typeof data.error === 'string' && data.error.length < 140 && !/errno|traceback|exception|Error:/i.test(data.error) ? data.error : '';
      const error = Error(said || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return await response.json();
  } catch (error) {
    if (attempt < 1 && canRetry && navigator.onLine !== false && !/locked/i.test(String(error && error.message))) { await sleep(500); return await request(path, options, attempt + 1); }
    throw error;
  } finally { clearTimeout(timer); }
}

// --- pairing ---------------------------------------------------------------------
export function forgetPairing(message) {
  S.token = '';
  S.device = null;
  removeItem('myriddim.remoteToken');
  removeItem('myriddim.device');
  writeCookie(AUTH_COOKIE, '', 0);
  idbDel('auth', 'device').catch(() => {});
  clearInterval(resumeTimer); resumeTimer = null;
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  S.rs = EMPTY_STATE();
  forgetCommittedTrack();
  render();
  showPairOverlay(true, message || '');
}

async function persistAuth() {
  if (S.token) { setItem('myriddim.remoteToken', S.token); writeCookie(AUTH_COOKIE, S.token, 180); }
  try { await idbPut('auth', { id: 'device', token: S.token || '', device: S.device ? { ...S.device } : null, savedAt: Date.now() }); } catch { /* storage is optional */ }
}

async function pairWithCode(code, direct) {
  if (direct) {
    base = direct; directPair = direct;
    setItem('myriddim.remoteBase', base);
  } else if (S.registry && !directPair) await resolveCode(code);
  const response = await fetch(`${base}/api/remote/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token) throw Error(data.disabled ? 'Phone control is off in the player. Turn it on, then try again.' : (data.error || 'That code was not accepted.'));
  S.token = data.token;
  if (data.device_id && data.device_secret) {
    S.device = { id: data.device_id, secret: data.device_secret };
    writeStore('myriddim.device', S.device);
  }
  await persistAuth();
  pendingPairCode = ''; directPair = '';
  history.replaceState(null, '', location.pathname + location.search);
  clearInterval(resumeTimer); clearInterval(pairTimer); resumeTimer = null; pairTimer = null;
  showPairOverlay(false); hideConnectionError(); startPolling(); showToast('Phone paired');
  return true;
}

async function pairWithLink(code) {
  // A fresh tunnel can refuse the first request for a few seconds. Keep
  // asking instead of dropping the user back to a code form.
  let lastError = null;
  for (let index = 0; index < 5; index += 1) {
    if (index) { showPairOverlay(true, `Still connecting… (${index + 1}/5)`, 'pairing'); await sleep(2200); }
    try { return await pairWithCode(code, directPair); }
    catch (error) {
      lastError = error;
      if (error && /off in the player/i.test(error.message)) throw error;
    }
  }
  throw lastError || Error('The player did not answer.');
}

export async function submitPairCode(value) {
  const code = String(value || '').replace(/\D/g, '');
  if (code.length !== 6) { showPairOverlay(true, 'Enter the six-digit code from the player.'); return; }
  S.pairBusy = true;
  pendingPairCode = code;
  try { await pairWithLink(code); }
  catch (error) { showPairOverlay(true, error && error.message ? error.message : 'Could not pair this phone.', 'pairing'); }
  finally { S.pairBusy = false; }
}

export async function retryPairing() {
  S.retryBusy = true;
  const resuming = !pendingPairCode;
  const ok = pendingPairCode ? await pairWithLink(pendingPairCode).then(() => true).catch(() => false) : await resumeSession();
  if (!ok) showPairOverlay(true, resuming ? 'Still offline. Open the player on your computer, then try again.' : 'Still no answer. Keep the player open, then try again.', resuming ? 'resume' : 'pairing');
  S.retryBusy = false;
}

// iOS cannot open an installed home-screen app from a link, so the app reads
// the QR itself with the camera.
let qrScannerLoader = null;
// The QR decoder is 257 KB. Load it only when the camera scanner opens.
function loadQrScanner() {
  if (typeof window.jsQR === 'function') return Promise.resolve(true);
  if (!qrScannerLoader) {
    qrScannerLoader = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'jsQR.js';
      script.async = true;
      script.onload = () => resolve(typeof window.jsQR === 'function');
      script.onerror = () => { qrScannerLoader = null; resolve(false); };
      document.head.appendChild(script);
    });
  }
  return qrScannerLoader;
}
let scanStream = null, scanRaf = 0;
export function stopScan() {
  cancelAnimationFrame(scanRaf);
  if (scanStream) scanStream.getTracks().forEach((track) => track.stop());
  scanStream = null;
  S.scanning = false;
}
export async function startScan(video) {
  if (!(await loadQrScanner())) { showToast('Scanner did not load. Type the code instead.'); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { showToast('This browser has no camera access. Type the code instead.'); return; }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
  } catch { showToast('Camera is blocked. Allow it in Settings, or type the code.'); return; }
  S.scanning = true;
  const el = typeof video === 'function' ? await video() : video;
  if (!el) { stopScan(); return; }
  el.srcObject = scanStream;
  try { await el.play(); } catch { /* iOS starts it on the next frame */ }
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const tick = () => {
    if (!S.scanning) return;
    if (el.readyState >= 2 && el.videoWidth) {
      canvas.width = el.videoWidth; canvas.height = el.videoHeight;
      context.drawImage(el, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const found = window.jsQR(pixels.data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
      if (found && found.data) { stopScan(); useScannedCode(found.data); return; }
    }
    scanRaf = requestAnimationFrame(tick);
  };
  scanRaf = requestAnimationFrame(tick);
}
async function useScannedCode(text) {
  let code = '', direct = '';
  try {
    const url = new URL(text);
    code = (url.hash.match(/[#&]c=([A-Za-z0-9]+)/) || [])[1] || '';
    direct = url.searchParams.get('u') || '';
  } catch { /* plain code, not a link */ }
  if (!code) { const digits = String(text).match(/\b(\d{6})\b/); code = digits ? digits[1] : ''; }
  if (!code) { showToast('That is not a myriddim code.'); return; }
  if (direct) { base = direct; directPair = direct; setItem('myriddim.remoteBase', base); }
  pendingPairCode = code;
  showPairOverlay(true, 'Pairing…', 'pairing');
  try { await pairWithLink(code); }
  catch (error) { showPairOverlay(true, error && error.message ? error.message : 'Could not pair this phone.', 'pairing'); }
}

export async function resumeSession() {
  const device = S.device;
  if (!device || !device.id || !device.secret) return false;
  try {
    await resolveBase();
    if (!base) return false;
    const response = await fetch(`${base}/api/remote/resume`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device_id: device.id, device_secret: device.secret }) });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.token) {
      S.token = data.token;
      await persistAuth();
      clearInterval(resumeTimer); resumeTimer = null;
      showPairOverlay(false); hideConnectionError(); startPolling();
      return true;
    }
  } catch { /* the desktop may still be asleep */ }
  return false;
}

async function restoreAuth() {
  if (!S.token) S.token = readCookie(AUTH_COOKIE) || '';
  if (!S.token) {
    try { const saved = await idbGet('auth', 'device'); if (saved && saved.token) S.token = saved.token; } catch { /* storage is optional */ }
  }
  if (S.token) return true;
  return await resumeSession();
}

async function boot() {
  S.registry = await detectRegistry();
  const linkCode = hashCode();
  directPair = hashDirect();
  if (directPair) { base = directPair; setItem('myriddim.remoteBase', base); }
  await resolveBase();
  if (!S.token && !linkCode) await restoreAuth();
  if (S.token) { startPolling(); return; }
  if (linkCode) {
    // The code stays in the address until the pair succeeds, so a failed
    // attempt never forces the user to retype or rescan it.
    pendingPairCode = linkCode;
    showPairOverlay(true, 'Pairing this phone…', 'pairing');
    try { await pairWithLink(linkCode); return; }
    catch (error) { showPairOverlay(true, (error && error.message) || 'The player did not answer. Keep the player open, then try again.', 'pairing'); return; }
  } else if (S.device && S.device.id && S.device.secret) {
    // This phone paired before. On the published app the computer is
    // optional: keep playing on the phone and reconnect quietly in the
    // background so the YouTube account comes back when the computer wakes.
    clearInterval(resumeTimer);
    if (S.registry) {
      S.playTarget = 'phone';
      setItem('myriddim.playTarget', 'phone');
      showPairOverlay(false);
      render();
      resumeSession();
      resumeTimer = setInterval(() => { if (!S.token && S.registry) resumeSession(); }, 15000);
    } else {
      showPairOverlay(true, 'Your player is offline. This page reconnects by itself when the player is back. You can also enter a new code.', 'resume');
      resumeTimer = setInterval(() => { if (!S.token && S.registry) resumeSession(); }, 5000);
    }
  } else if (standalone() || S.registry) {
    // The published app runs on its own: no computer, no pairing.
    S.playTarget = 'phone';
    setItem('myriddim.playTarget', 'phone');
    showPairOverlay(false);
    render();
  } else {
    showPairOverlay(true);
  }
}

// --- remote state ------------------------------------------------------------------
function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  sync();
  // A slow tunnel cannot carry a one-second poll and an audio stream at the
  // same time. Poll gently, and stop while this phone is the player.
  watchState();
  pollTimer = setInterval(() => { if (!S.local && !stateWatch) sync(); }, 3000);
  // While offline the desktop may have come back on a new tunnel address:
  // keep asking the published app where it is and move over silently.
  if (S.registry && !reconnectTimer) {
    reconnectTimer = setInterval(async () => {
      if (S.offlineTicks === 0) return;
      const next = await resolveBase();
      if (next && next !== base) { base = next; S.offlineTicks = 0; sync(); }
    }, 5000);
  }
}

// One steady now-playing row. The computer can store an old report after a
// newer one, and the two readers (the timer and the held request) can come back
// out of order. Two rules keep the row on one song:
//   1. a read issued before the applied one is dropped;
//   2. the song just left cannot take the row back while its clock stays where
//      we left it. A song that starts again rewinds its clock, so a real change
//      always passes.
let readGeneration = 0, appliedGeneration = 0;
let committedTrack = null, leftTrack = null, leftClock = 0;
function forgetCommittedTrack() { committedTrack = null; leftTrack = null; leftClock = 0; }

let stateAt = 0, shownAt = 0, shownKey = '', scrubAt = 0, lastDrawLog = 0;

function applyState(data, generation) {
  const state = S.rs;
  // A read that was issued before the applied one came back late: drop it.
  if (generation && generation < appliedGeneration) { syncLog(`drop out-of-order read gen=${generation} applied=${appliedGeneration}`); return false; }
  // An answer that left the player before your scrub must not undo it.
  if (data.updated_at && Number(data.updated_at) + 0.001 < Number(state.updated_at || 0)) return false;
  // And a report still in flight carries the old clock: hold your spot.
  if (scrubAt && performance.now() - scrubAt < 1500) {
    const incomingTime = Number(data.current_time);
    const wanted = Number(state.current_time);
    if (Number.isFinite(incomingTime) && Number.isFinite(wanted) && Math.abs(incomingTime - wanted) > 2) {
      data = { ...data, current_time: wanted };
    }
  }
  // The desktop publishes often. An old stamp means it stopped telling us
  // where it is, so the phone must not pretend the song is still running.
  const age = data.updated_at ? (Date.now() / 1000 - Number(data.updated_at)) : 0;
  syncLog(`recv gen=${generation || 0} track=${(data.current_track && (data.current_track.videoId || data.current_track.id)) || '-'} t=${Number(data.current_time || 0).toFixed(2)} dur=${Number(data.duration || 0).toFixed(1)} playing=${data.is_playing ? 1 : 0} upd=${Number(data.updated_at || 0).toFixed(2)} age=${age.toFixed(2)}`);
  S.stateStale = Number.isFinite(age) && age > 12;
  // A held answer that carries no new stamp must not restart the clock.
  const moved = Number(data.updated_at || 0) > Number(state.updated_at || 0);
  const reported = data.current_track || null;
  const reportedId = trackIdOf(reported);
  const clock = Number(data.current_time) || 0;
  const lateCopy = Boolean(leftTrack) && reportedId === trackIdOf(leftTrack) && clock >= leftClock;
  if (!reportedId || lateCopy) {
    S.rs = { ...state, updated_at: Number(data.updated_at) || state.updated_at, current_track: committedTrack };
    appliedGeneration = Math.max(appliedGeneration, generation || 0);
    S.booted = true; S.offlineTicks = 0; hideConnectionError();
    syncLog(`hold ${lateCopy ? 'late copy' : 'no track'} track=${reportedId || '-'} t=${clock.toFixed(2)} kept=${trackIdOf(committedTrack)}`);
    render();
    return false;
  }
  if (reportedId !== trackIdOf(committedTrack)) {
    // Remember the clock the old song had when we left it.
    leftTrack = committedTrack; leftClock = Number(state.current_time) || 0;
    committedTrack = reported;
  }
  const shownTrack = committedTrack || reported;
  S.rs = { ...state, ...data, current_track: shownTrack };
  appliedGeneration = Math.max(appliedGeneration, generation || 0);
  if (moved) stateAt = performance.now();
  S.booted = true; S.offlineTicks = 0; hideConnectionError(); render();
  try { localStorage.setItem('myriddim.lastState', JSON.stringify({ track: data.current_track || null, duration: data.duration || 0, time: data.current_time || 0, at: Date.now() })); } catch { /* private mode */ }
  return true;
}

export async function sync() {
  if (syncInFlight) return;
  syncInFlight = true;
  const requestId = ++syncRequest;
  const generation = ++readGeneration;
  try {
    const data = await request('/api/remote/state', { timeout: 12000, retry: false });
    applyState(data, generation);
  } catch {
    if (requestId !== syncRequest) return;
    S.offlineTicks++;
    render();
    // A restarted player gets a new link, so look for it on the first miss.
    const found = await resolveBase().catch(() => null);
    if (found && found !== base) { base = found; S.offlineTicks = 0; setTimeout(() => { if (!syncInFlight) sync(); }, 150); }
    else setTimeout(() => { if (!syncInFlight && !S.local) sync(); }, Math.min(6000, 1200 * Math.max(1, S.offlineTicks)));
    if (!S.booted && S.offlineTicks > 4 && !(S.device && S.device.id)) showConnectionError();
  } finally { syncInFlight = false; }
}

// One request stays open on the player. It returns the moment the computer
// publishes, so the phone shows every change at once and never in steps.
let stateWatch = false;
async function watchState() {
  if (stateWatch || !S.token || S.local) return;
  stateWatch = true;
  let misses = 0;
  try {
    while (!S.local && S.token) {
      const after = Number(S.rs.updated_at) || 0;
      const generation = ++readGeneration;
      try {
        const data = await request('/api/remote/wait?after=' + encodeURIComponent(after) + '&timeout=9', { timeout: 16000, retry: false });
        misses = 0;
        applyState(data, generation);
      } catch {
        misses += 1;
        if (misses > 2) { S.offlineTicks += 1; render(); }
        await sleep(1200);
      }
    }
  } finally { stateWatch = false; }
}

export function send(action, payload = null, refresh = true, quiet = false) {
  commandChain = commandChain.then(async () => {
    try {
      await request('/api/remote/command', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, payload: payload && typeof payload === 'object' ? $state.snapshot(payload) : payload }) });
      if (refresh) await sync();
    } catch { if (!quiet) showToast('Player is offline. Saved songs still play here.'); }
  });
  return commandChain;
}

// The phone reads the player once every few seconds. Move the bar between
// reads so it matches the player instead of jumping in steps.
function tickProgress() {
  syncMirror();
  if (S.local || S.seeking) return;
  const state = S.rs;
  const duration = Number(state.duration) || 0;
  // Keep pace with the last report while it is fresh. stateStale stops the
  // clock after 12 s without news, so a background tab cannot run away.
  const elapsed = (state.is_playing && !S.stateStale) ? (performance.now() - stateAt) / 1000 : 0;
  let position = Number(state.current_time || 0) + elapsed;
  if (duration > 0) position = Math.min(position, duration);
  if (!duration) return;
  const key = String((state.current_track && (state.current_track.videoId || state.current_track.id)) || '') + '|' + duration;
  if (key !== shownKey) { shownKey = key; shownAt = position; }
  else if (position < shownAt - 2.5) shownAt = position;   // a real seek back
  else if (state.is_playing) shownAt = Math.max(shownAt, position);
  else shownAt = position;
  const shown = Math.max(0, shownAt);
  if (Date.now() - lastDrawLog > 2000) { lastDrawLog = Date.now(); syncLog(`draw shown=${shown.toFixed(2)} base=${Number(state.current_time || 0).toFixed(2)} stale=${S.stateStale ? 1 : 0} playing=${state.is_playing ? 1 : 0}`); }
  S.shown = shown;
}

export function beginSeek() { S.seeking = true; }
export function scrubTo(value) {
  const v = Number(value) || 0;
  if (S.local) { localAudio().currentTime = v; S.localTime = v; return; }
  S.shown = v;
  S.rs.current_time = v; stateAt = performance.now(); scrubAt = performance.now();
  pendingSeek = v;
  clearTimeout(seekTimer);
  seekTimer = setTimeout(() => { if (pendingSeek !== null) { const next = pendingSeek; pendingSeek = null; send('seek', next); } }, 80);
}
export function endSeek() {
  S.seeking = false;
  clearTimeout(seekTimer);
  if (pendingSeek !== null) { const value = pendingSeek; pendingSeek = null; S.rs.current_time = value; stateAt = performance.now(); scrubAt = performance.now(); send('seek', value); }
}
export function setVolume(value) {
  const v = Number(value);
  if (S.local) { localAudio().volume = v; S.localVolume = v; }
  S.rs.volume = v;
  if (S.token) send('set_volume', v);
}

/** The clock lyrics and the bar follow: the phone's own deck, or the computer's. */
export function lyricClock() {
  if (S.local) return Number(localAudio().currentTime) || 0;
  return desktopClock().position;
}
export function desktopClock() {
  const state = S.rs;
  const duration = Number(state.duration) || 0;
  const playing = !!state.is_playing && !S.stateStale && S.offlineTicks <= 2;
  const bonus = playing ? (performance.now() - stateAt) / 1000 : 0;
  const raw = Number(state.current_time || 0) + bonus;
  return { duration, playing, position: Math.max(0, duration ? Math.min(raw, duration) : raw) };
}

// --- side effects of a state change ------------------------------------------------
export function render() {
  const track = nowTrack() || {};
  applyCover(track);
  syncMirror();
  loadStage(track);
  const id = trackIdOf(track);
  if ((S.playerOpen || S.lyricsView) && S.lyrics.for !== (id || null)) loadLyrics(track);
}

// --- screens -------------------------------------------------------------------------
export function showScreen(name) {
  if (name === 'player') { openPlayer(); return; }
  if (!['home', 'search', 'playlists', 'downloads', 'party'].includes(name)) name = 'home';
  closePlayer();
  detailStack.length = 0;
  S.drawer = null;
  S.screen = name;
}

// --- artist and album detail views ---------------------------------------------------
// The phone can open an artist or album from any song or card. The desktop
// backend resolves these when paired; on the published app the same music
// search answers for both, so they also work on the phone alone.
const detailStack = [];

/** Remember the open detail so Back returns to the screen it came from. */
export function rememberDetail() {
  const snap = $state.snapshot({ drawer: S.drawer, playlist: S.playlist, artist: S.artist, album: S.album });
  if (['playlist', 'artist', 'album'].includes(snap.drawer) && (snap.playlist || snap.artist || snap.album)) detailStack.push(snap);
}

export function backDetail() {
  const prev = detailStack.pop();
  if (!prev) { S.drawer = null; return; }
  S.drawer = prev.drawer;
  S.playlist = prev.playlist;
  S.artist = prev.artist;
  S.album = prev.album;
}

function cleanSongs(list) {
  return (Array.isArray(list) ? list : [])
    .filter((s) => s && (s.videoId || s.id) && s.title)
    .map((s) => ({ ...s, videoId: String(s.videoId || s.id), artist: s.artist || '' }));
}

export function openArtist({ id = '', name = '', thumbnail = '' } = {}) {
  const artistName = String(name || '').trim();
  if (!artistName) return;
  if (S.drawer === 'artist' && S.artist && S.artist.name.toLowerCase() === artistName.toLowerCase()) return;
  rememberDetail();
  closePlayer();
  S.drawer = 'artist';
  const view = { id: id || '', name: artistName, thumbnail: thumbnail || '', songs: [], status: 'loading', note: '' };
  S.artist = view;
  loadArtistView(S.artist);
}

async function loadArtistView(view) {
  try {
    let songs = [];
    if (!useCloud() && S.token) {
      try {
        const data = await request('/api/artist/resolve?q=' + encodeURIComponent(view.name), { timeout: 25000 });
        songs = cleanSongs(data && (data.songs || data.tracks));
        if (data && data.name) view.name = data.name;
        if (data && data.thumbnail) view.thumbnail = data.thumbnail;
      } catch { /* fall back to search below */ }
    }
    if (!songs.length) {
      songs = cleanSongs(await searchSongs(view.name, 'youtube'));
    }
    if (S.artist !== view) return;
    view.songs = songs.slice(0, 30);
    view.status = 'done';
    if (!view.thumbnail) view.thumbnail = view.songs[0]?.thumbnail || '';
  } catch {
    if (S.artist !== view) return;
    view.status = 'error';
  }
}

export function reloadArtist() {
  const old = S.artist;
  if (!old) return;
  S.artist = { ...$state.snapshot(old), songs: [], status: 'loading' };
  loadArtistView(S.artist);
}

export function reloadAlbum() {
  const old = S.album;
  if (!old) return;
  S.album = { ...$state.snapshot(old), tracks: [], status: 'loading' };
  loadAlbumView(S.album);
}

export function openAlbum({ id = '', title = '', artist = '', thumbnail = '' } = {}) {
  const albumTitle = String(title || '').trim();
  if (!albumTitle && !id) return;
  if (S.drawer === 'album' && S.album && S.album.id === id && S.album.title === albumTitle) return;
  rememberDetail();
  closePlayer();
  S.drawer = 'album';
  const view = { id: id || '', title: albumTitle || 'Album', artist: artist || '', thumbnail: thumbnail || '', tracks: [], status: 'loading', note: '' };
  S.album = view;
  loadAlbumView(S.album);
}

async function loadAlbumView(view) {
  try {
    let tracks = [];
    if (!useCloud() && S.token) {
      try {
        let data = null;
        if (view.id && /^MPRE[A-Za-z0-9_-]{4,}$/.test(view.id)) data = await request('/api/album/' + encodeURIComponent(view.id), { timeout: 25000 });
        else data = await request('/api/album/resolve?title=' + encodeURIComponent(view.title) + '&artist=' + encodeURIComponent(view.artist || ''), { timeout: 25000 });
        tracks = cleanSongs(data && (data.tracks || data.songs));
        if (data && data.title) view.title = data.title;
        if (data && data.artist) view.artist = data.artist;
        if (data && data.thumbnail) view.thumbnail = data.thumbnail;
      } catch { /* fall back to search below */ }
    }
    if (!tracks.length) {
      const found = cleanSongs(await searchSongs(`${view.title} ${view.artist}`.trim(), 'youtube'));
      const words = view.title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
      const near = found.filter((t) => {
        const album = String(t.album || '').toLowerCase();
        const song = String(t.title || '').toLowerCase();
        return album ? words.some((w) => album.includes(w)) : words.some((w) => song.includes(w));
      });
      tracks = near.length ? near : found.slice(0, 12);
    }
    if (S.album !== view) return;
    view.tracks = tracks.slice(0, 30);
    view.status = 'done';
    if (!view.thumbnail) view.thumbnail = view.tracks[0]?.thumbnail || '';
  } catch {
    if (S.album !== view) return;
    view.status = 'error';
  }
}
export function openPlayer() {
  S.playerOpen = true;
  render();
}
export function closePlayer() {
  if (!S.playerOpen) return;
  S.playerOpen = false;
}
export function openDrawer(type) {
  S.drawer = S.drawer === type ? null : type;
}
export function openSheetFor(track) { S.sheetTrack = track || null; S.sheet = 'more'; }
export function closeSheet() { S.sheet = null; S.sheetTrack = null; }

export function runSheet(action) {
  const chosen = S.sheetTrack;
  closeSheet();
  const track = chosen || nowTrack();
  if (action === 'download') { downloadCurrent(chosen); return; }
  if (action === 'phone') { setPlayTarget('phone'); if (track) playOnPhone(track, [track], 0); return; }
  if (action === 'desktop') { setPlayTarget('desktop'); if (chosen) send('play_track', chosen); return; }
  if (action === 'radio') { startRadio(track); return; }
  if (action === 'queue') {
    if (!track) { showToast('Nothing is playing'); return; }
    if (queueLocal(track, false)) showToast('Added to queue');
    else { send('queue_track', track); showToast('Added to queue'); }
    return;
  }
  if (action === 'next') {
    if (!track) { showToast('Nothing is playing'); return; }
    if (queueLocal(track, true)) showToast('Plays next');
    else { send('play_next', track); showToast('Plays next'); }
    return;
  }
  if (action === 'upnext') { openPlayer(); S.drawer = 'queue'; return; }
  if (action === 'lyrics') { openPlayer(); S.lyricsView = true; loadLyrics(nowTrack()); }
}

// --- lyrics ---------------------------------------------------------------------------
let lyricsRequest = 0;
export async function loadLyrics(track) {
  const id = trackIdOf(track);
  if (!id) { S.lyrics = { for: null, status: 'idle', data: null }; return; }
  const requestId = ++lyricsRequest;
  S.lyrics = { for: id, status: 'loading', data: null };
  const seconds = S.local ? Math.round(Number(localAudio().duration) || 0) : Math.round(Number(S.rs.duration) || 0);
  try {
    const moved = (data) => { if (requestId === lyricsRequest) S.lyrics = { for: id, status: 'done', data }; };
    const data = await loadPhoneLyrics(track, seconds, request, moved, !useCloud());
    if (requestId === lyricsRequest) S.lyrics = { for: id, status: 'done', data };
  } catch {
    if (requestId === lyricsRequest) S.lyrics = { for: id, status: 'done', data: { mode: 'none', lines: [], plain: '' } };
  }
}
export function toggleLyrics() {
  S.lyricsView = !S.lyricsView;
  if (S.lyricsView) { const track = nowTrack(); if (S.lyrics.for !== trackIdOf(track)) loadLyrics(track); }
}

// --- backdrop clips for every song --------------------------------------------------
// The desktop cuts short 4K loops from the song's music video. The phone cycles
// through the current video plus other versions found by search, crossfading
// between them for as long as the song plays. Multiple clips are fetched only
// on Wi-Fi; elsewhere the saved/current clip plays alone. When no clip is ready
// (standalone, offline, or the desktop is still cutting), the cover wash moves.
const STAGE_MAX_BYTES = 80 * 1024 * 1024;
const STAGE_KEEP = 3;
const STAGE_CLIP = 14;
const STAGE_CLIPS_MAX = 4;
let stageFor = '', stageRetryAt = 0, stageJob = 0, stageSeen = new Set();
let stageQueue = [], stageCursor = 0, stageUrls = [];
function wifiReady() {
  if (typeof navigator === 'undefined' || !navigator.onLine) return false;
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!c) return true; // iPhone and some browsers cannot tell the network type
  if (c.saveData) return false;
  if (c.type) return c.type === 'wifi' || c.type === 'ethernet';
  return true;
}
function resetStage() {
  const old = stageUrls;
  stageQueue = []; stageCursor = 0; stageUrls = [];
  S.stageUrl = '';
  S.stageClip = 0;
  // The video elements may still be fading out the old clip.
  if (old.length) setTimeout(() => old.forEach((url) => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }), 6000);
}
function addStageClip(job, blob, clip) {
  if (job !== stageJob || !blob) return;
  const url = URL.createObjectURL(blob);
  stageUrls.push(url);
  const length = Number(clip) || STAGE_CLIP;
  const wasEmpty = !S.stageUrl;
  stageQueue.push({ url, clip: length });
  if (wasEmpty) {
    stageCursor = stageQueue.length - 1;
    S.stageClip = length;
    S.stageUrl = url;
  }
}
/** Switch to the next clip for this song. Returns false when only one clip is ready. */
export function advanceStage(fromUrl) {
  if (!fromUrl || S.stageUrl !== fromUrl || stageQueue.length < 2) return false;
  let next = stageCursor;
  for (let tries = 0; tries < stageQueue.length; tries += 1) {
    next = (next + 1) % stageQueue.length;
    if (stageQueue[next].url !== fromUrl) break;
  }
  if (!stageQueue[next] || stageQueue[next].url === fromUrl) return false;
  stageCursor = next;
  S.stageClip = stageQueue[next].clip;
  S.stageUrl = stageQueue[next].url;
  return true;
}
async function trimLoops(keepId) {
  try {
    const entries = await idbAll('cache');
    const loops = entries.filter((entry) => /^loop(?:4k)?:/.test(String(entry.id))).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    for (const entry of loops.slice(STAGE_KEEP)) if (entry.id !== 'loop4k:' + keepId) await idbDel('cache', entry.id);
  } catch { /* storage is optional */ }
}
export const artOverrides = new Map();
async function cacheArt(track) {
  const id = track && (track.videoId || track.id);
  if (!id || artOverrides.has(id)) return;
  const dataUrl = await fetchCover(id, track.thumbnail);
  if (dataUrl) artOverrides.set(id, dataUrl);
}
async function waitForStageLoop(job, videoId, title, artist) {
  const query = 'trackId=' + encodeURIComponent(videoId)
    + '&quality=max'
    + '&title=' + encodeURIComponent(title || '')
    + '&artistName=' + encodeURIComponent(artist || '');
  const gaps = [0, 2500, 3500, 5000, 6500, 8000, 10000, 12000, 15000, 18000, 20000, 25000, 30000];
  let gapIndex = 0;
  const startedAt = Date.now();
  while (job === stageJob && Date.now() - startedAt < 5 * 60 * 1000) {
    if (gapIndex) await sleep(gaps[Math.min(gapIndex, gaps.length - 1)]);
    if (job !== stageJob) return null;
    let data = null;
    try {
      data = await request('/api/media/backdrop?' + query, { timeout: 15000, retry: false });
    } catch (error) {
      if (error && (error.status === 404 || error.status === 400)) return null;
      gapIndex = 1;
      continue;
    }
    if (job !== stageJob) return null;
    if (!data) { gapIndex = 1; continue; }
    if (data.loopUrl) {
      const url = /^https?:/i.test(data.loopUrl) ? data.loopUrl : base + data.loopUrl;
      try {
        const response = await fetch(url, withToken());
        if (!response.ok) return null;
        const blob = await response.blob();
        if (job !== stageJob) return null;
        if (!blob.size || blob.size > STAGE_MAX_BYTES) return null;
        return { blob, clip: Number(data.clipSeconds) || STAGE_CLIP };
      } catch { gapIndex = 1; continue; }
    }
    if (data.status === 'failed') return null;
    // A job waiting for a cutting slot is asked again soon; working jobs wait longer.
    gapIndex = data.status === 'waiting' ? 3 : Math.min(gapIndex + 1, gaps.length - 1);
  }
  return null;
}
function startStageCandidate(job, candidate) {
  if (job !== stageJob) return;
  const videoId = candidate && candidate.videoId;
  if (!videoId || stageSeen.has(videoId) || stageSeen.size >= STAGE_CLIPS_MAX) return;
  stageSeen.add(videoId);
  (async () => {
    let blob = await cacheGet('loop4k:' + videoId).catch(() => null);
    if (job !== stageJob) return;
    let clip = STAGE_CLIP;
    if (!(blob instanceof Blob)) {
      // The published standalone page has no clip cutter. Its cover wash moves.
      if (useCloud()) return;
      const found = await waitForStageLoop(job, videoId, candidate.title, candidate.artist);
      if (!found || job !== stageJob) return;
      blob = found.blob; clip = found.clip;
      await cachePut('loop4k:' + videoId, blob).catch(() => {});
      trimLoops(videoId);
    }
    if (job !== stageJob) return;
    addStageClip(job, blob, clip);
  })().catch(() => {});
}
async function discoverStageClips(job, track) {
  if (!track.title || useCloud()) return;
  let found = [];
  try {
    found = await searchSongs(`${track.artist || ''} ${track.title || ''}`.trim(), 'youtube');
  } catch { found = []; }
  if (job !== stageJob) return;
  const allWords = String(track.title || '').toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 3);
  const generic = new Set(['official', 'video', 'videos', 'lyrics', 'lyric', 'audio', 'music', 'live', 'remaster', 'remastered', 'version', 'topic', 'full', '4k']);
  const specific = allWords.filter((word) => !generic.has(word));
  const words = specific.length ? specific : allWords;
  for (const item of (Array.isArray(found) ? found : [])) {
    if (job !== stageJob || stageSeen.size >= STAGE_CLIPS_MAX) break;
    const videoId = String((item && (item.videoId || item.id)) || '');
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) continue;
    const title = String(item.title || '');
    if (words.length) {
      const low = title.toLowerCase();
      if (!words.some((word) => low.includes(word))) continue;
    }
    startStageCandidate(job, { videoId, title, artist: String(item.artist || track.artist || '') });
  }
}
async function loadStage(track) {
  cacheArt(track);
  const id = track && (track.videoId || track.id);
  if (!id) { stageJob += 1; resetStage(); return; }
  if (stageFor === id && Date.now() < stageRetryAt) return;
  stageFor = id;
  stageRetryAt = Date.now() + 120000;
  const job = ++stageJob;
  stageSeen = new Set();
  resetStage();
  const known = trackSources.get(String(id));
  const isYouTube = /^[A-Za-z0-9_-]{11}$/.test(String(id))
    && known?.source !== 'soundcloud' && track.source !== 'soundcloud';
  if (isYouTube) startStageCandidate(job, { videoId: String(id), title: track.title || '', artist: track.artist || '' });
  if (wifiReady()) discoverStageClips(job, track);
}

// --- sources ---------------------------------------------------------------------------
export function rememberSource(item) {
  if (!item) return;
  const id = item.videoId || item.id;
  if (id && item.source) trackSources.set(String(id), { source: item.source, stream: item.stream || 'full', title: item.title, artist: item.artist, thumbnail: item.thumbnail });
}
// A SoundCloud song can come as one file or as several parts. The Worker
// names the parts; this page pulls them and joins them into one sound.
async function soundCloudParts(id, info) {
  const chunks = [];
  const parts = (info && info.parts) || [];
  for (let index = 0; index < parts.length; index += 6) {
    const batch = await Promise.all(parts.slice(index, index + 6).map(async (part) => {
      const response = await fetch('/api/sc/part?u=' + encodeURIComponent(part), { cache: 'no-store' });
      if (!response.ok) throw Error('SoundCloud part failed');
      return await response.arrayBuffer();
    }));
    chunks.push(...batch);
  }
  if (!chunks.length) throw Error('SoundCloud unavailable');
  return new Blob(chunks, { type: (info && info.mime) || 'audio/mp4' });
}
let scBlobUrl = '';
function keepScUrl(url) {
  if (url.startsWith('blob:')) { if (scBlobUrl) URL.revokeObjectURL(scBlobUrl); scBlobUrl = url; }
  return url;
}
export async function soundCloudBlob(id) {
  if (!useCloud()) {
    const response = await fetch(`${base}/api/soundcloud/audio/${encodeURIComponent(id)}`, withToken({}));
    if (!response.ok) throw Error('SoundCloud unavailable');
    return await response.blob();
  }
  const info = await fetch('/api/sc/info/' + encodeURIComponent(id), { cache: 'no-store' }).then((response) => response.json()).catch(() => null);
  if (info && info.mode === 'parts') return await soundCloudParts(id, info);
  const response = await fetch('/api/sc/audio/' + encodeURIComponent(id), { cache: 'no-store' });
  if (!response.ok) throw Error('SoundCloud unavailable');
  return await response.blob();
}
async function soundCloudSource(id) {
  if (!useCloud()) {
    if (!S.token) return '';
    return `${base}/api/soundcloud/audio/${encodeURIComponent(id)}?token=${encodeURIComponent(S.token)}`;
  }
  // One file plays straight away; split songs are joined first.
  const info = await fetch('/api/sc/info/' + encodeURIComponent(id), { cache: 'no-store' }).then((response) => response.json()).catch(() => null);
  if (info && info.mode === 'parts') return keepScUrl(URL.createObjectURL(await soundCloudParts(id, info)));
  return '/api/sc/audio/' + encodeURIComponent(id);
}
async function audioSource(id) {
  const known = trackSources.get(String(id));
  if (known && known.source === 'soundcloud') return await soundCloudSource(id);
  if (useCloud()) return cloudAudio(id);
  if (S.token) return `${base}/api/proxy/${encodeURIComponent(id)}?audio=1&token=${encodeURIComponent(S.token)}`;
  return '';
}

// --- search ----------------------------------------------------------------------------
// The published page's own search routes. A blip (network, rate limit, 5xx)
// gets one more try before it counts as a failure.
async function cloudJson(path, tries = 2) {
  let lastError = null;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(path, { cache: 'no-store', signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data;
      lastError = Error(`Search failed (${response.status})`);
      if (response.status !== 429 && response.status < 500) break;
      await sleep(response.status === 429 ? Math.min(5000, (Number(data.retry_after) || 1.5) * 1000) : 700);
    } catch (error) {
      lastError = error;
      await sleep(600);
    } finally { clearTimeout(timer); }
  }
  throw lastError || Error('Search failed');
}
async function cloudSearch(query) {
  const data = await cloudJson(`/api/yt/search?q=${encodeURIComponent(query)}&limit=30`);
  return data.songs || data.results || [];
}
async function cloudSoundCloudSearch(query) {
  const data = await cloudJson(`/api/sc/search?q=${encodeURIComponent(query)}&limit=30`);
  return data.songs || data.results || [];
}
async function desktopSearch(query, source) {
  if (source === 'soundcloud') {
    const data = await request('/api/soundcloud/search?q=' + encodeURIComponent(query) + '&limit=30', { timeout: 25000 });
    return (data.songs || data.results || []).map((item) => ({ ...item, source: 'soundcloud' }));
  }
  // Songs only: the phone shows no albums or artists, and one category is
  // several times faster than four, which matters over the tunnel.
  const data = await request('/api/search?filter=songs&q=' + encodeURIComponent(query), { timeout: 25000 });
  return data.songs || data.results || [];
}
export async function searchSongs(query, source = S.searchSource) {
  const cloud = source === 'soundcloud' ? cloudSoundCloudSearch : cloudSearch;
  if (useCloud()) return await cloud(query);
  try {
    return await desktopSearch(query, source);
  } catch (error) {
    // On the published page, the computer can be asleep or its tunnel can
    // be moving: the page's own search still answers.
    if (S.registry && !/locked/i.test(String(error && error.message))) return await cloud(query);
    throw error;
  }
}
// Ask the computer to get likely next songs ready, so a tap plays at once.
const warmAsked = new Map();
export function warmOnDesktop(items) {
  if (useCloud() || !S.token) return;
  const now = Date.now();
  const ids = [].concat(items || []).map((item) => item && (item.videoId || item.id)).filter((id) => {
    if (!/^[\w-]{11}$/.test(String(id || '')) || trackSources.get(String(id))?.source === 'soundcloud') return false;
    if (now - (warmAsked.get(id) || 0) < 2 * 60 * 60 * 1000) return false;
    warmAsked.set(id, now);
    return true;
  }).slice(0, 8);
  if (!ids.length) return;
  request('/api/stream/warm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }), timeout: 8000, retry: false })
    .catch(() => ids.forEach((id) => warmAsked.delete(id)));
}

export function setSearchSource(next) {
  S.searchSource = next === 'soundcloud' ? 'soundcloud' : 'youtube';
  setItem('myriddim.searchSource', S.searchSource);
}

// --- play target ---------------------------------------------------------------------
export function setPlayTarget(value) {
  S.playTarget = value === 'desktop' ? 'desktop' : 'phone';
  setItem('myriddim.playTarget', S.playTarget);
  if (S.playTarget === 'desktop' && S.local) stopLocalPlayback();
  render();
  initMediaSession();
  syncMirror(true);
  showToast(S.playTarget === 'phone' ? 'Songs play on this phone' : 'Songs play on your computer');
}

export async function playFromRow(item, contextList) {
  const list = (contextList && contextList.length) ? contextList : ((S.playlist && S.playlist.tracks) || []);
  const index = list.findIndex((track) => (track.videoId || track.id) === (item.videoId || item.id));
  if (S.playTarget === 'phone') { await playOnPhone(item, index >= 0 ? list : [item], index >= 0 ? index : 0); return; }
  if (S.offlineTicks > 2) {
    const id = item.videoId || item.id;
    const stored = await idbGet('tracks', id).catch(() => null);
    if (stored || useCloud()) { S.localQueue = [{ ...item, videoId: id }]; setRadio(null); await playLocalIndex(0); return; }
    showToast('Not saved on this phone. Connect the player to stream it.');
    return;
  }
  send('play_track', item);
}
/** Play a list from a card or a header button, honouring the play target. */
export function playList(tracks, index = 0) {
  if (!tracks || !tracks.length) return;
  if (S.playTarget === 'phone') playOnPhone(tracks[index], tracks, index);
  else send('play_track', tracks[index]);
}

// --- local playback ------------------------------------------------------------------
// Two decks, like the desktop: one plays, the other fades the next song in.
// A plain <audio> element (no Web Audio mixer), because iOS suspends Web
// Audio when the screen locks.
let localUrl = null;
let activeDeck = 'a', fading = false, fadeTimer = null, pendingLocalPlay = false;
export const localAudio = () => document.getElementById(activeDeck === 'a' ? 'local-audio' : 'fade-audio');
const otherDeck = () => document.getElementById(activeDeck === 'a' ? 'fade-audio' : 'local-audio');
// A pause this app asked for must not look like a phone call interruption.
const expectedPauses = new WeakSet();
let startingDeck = false, interrupted = false, playRequest = 0;
function quietPause(deck) {
  if (!deck) return;
  expectedPauses.add(deck);
  try { deck.pause(); } catch { /* ignore */ }
  setTimeout(() => expectedPauses.delete(deck), 150);
}
function describeDeck(deck) {
  if (!deck) return 'deck=-';
  let ahead = 0;
  try { const b = deck.buffered; for (let i = 0; i < b.length; i += 1) { if (b.start(i) <= deck.currentTime && deck.currentTime <= b.end(i)) { ahead = b.end(i) - deck.currentTime; break; } } } catch { /* optional */ }
  return `paused=${deck.paused} rs=${deck.readyState} ns=${deck.networkState} t=${Number(deck.currentTime || 0).toFixed(2)} buf=${ahead.toFixed(1)} local=${S.local ? 1 : 0} hidden=${document.hidden ? 1 : 0}`;
}
let lastLocalTime = 0, localStalls = 0;
function crossfadeSeconds() {
  const seconds = Number(S.rs.crossfade_seconds);
  // The desktop value wins once it sends one; until then the phone fades 4s.
  if (S.rs.crossfade === true && Number.isFinite(seconds) && seconds > 0) return Math.min(12, seconds);
  const saved = Number(getItem('myriddim.crossfade'));
  return Number.isFinite(saved) && saved > 0 ? Math.min(12, saved) : 4;
}
let fadeFinish = null, localSkips = 0, wantPlay = false, fadeDue = 0;
// YouTube's bot check is per network address and can clear on the next request,
// so a cloud song that fails is tried again before it is skipped.
let cloudRetries = 0, cloudRetryKey = '', cloudRetryTimer = null;
function clearCloudRetry() {
  if (cloudRetryTimer) { clearTimeout(cloudRetryTimer); cloudRetryTimer = null; }
}
// Stop playback because the listener asked, not because the system did.
function pauseLocalPlayback() {
  wantPlay = false; interrupted = false; pendingLocalPlay = false;
  clearCloudRetry();
  cancelCrossfade();
  quietPause(localAudio());
  quietPause(otherDeck());
  try { navigator.mediaSession.playbackState = 'paused'; } catch { /* ignore */ }
  renderLocalTransport();
  render();
  syncMediaPosition();
}
// One quiet file unlocks both decks. A deck that never played from a tap can
// be refused when the app is in the background.
const SILENT_AUDIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=';
let decksUnlocked = false;
function unlockDecks() {
  if (decksUnlocked) return;
  decksUnlocked = true;
  ['local-audio', 'fade-audio'].forEach((deckId) => {
    const deck = document.getElementById(deckId);
    if (!deck || deck.getAttribute('src')) return;
    deck.src = SILENT_AUDIO;
    deck.play().then(() => { if (!S.local) quietPause(deck); }).catch(() => { /* needs a tap */ });
  });
}

function cancelCrossfade() {
  if (!fading) return;
  fading = false;
  fadeFinish = null;
  if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
  const incoming = document.getElementById(activeDeck === 'a' ? 'fade-audio' : 'local-audio');
  if (incoming) { try { quietPause(incoming); incoming.removeAttribute('src'); incoming.dataset.vid = ''; incoming.volume = 1; incoming.muted = false; incoming.playbackRate = 1; } catch { /* ignore */ } }
  const current = localAudio();
  if (current) { current.volume = 1; current.muted = false; }
}
function maybeCrossfade() {
  if (fading || !S.local) return;
  const fade = crossfadeSeconds();
  // One song on repeat never fades into the next one.
  if (!fade || S.rs.repeat === 'one' || S.localIndex + 1 >= S.localQueue.length) return;
  const audio = localAudio();
  const duration = Number(audio.duration);
  if (!Number.isFinite(duration) || duration <= 0 || audio.paused) return;
  const plan = djPlan();
  if (plan && duration - (audio.currentTime || 0) > 1) {
    const t = audio.currentTime || 0;
    if (t >= plan.outStart - DJ_PREROLL && t < plan.outStart + plan.mixLen * 0.5) startCrossfade(plan.mixLen, plan);
    return;
  }
  const remaining = duration - (audio.currentTime || 0);
  if (remaining > fade || remaining <= 0.2) return;
  startCrossfade(fade);
}
async function startCrossfade(seconds, plan = null) {
  const current = localAudio();
  const incoming = document.getElementById(activeDeck === 'a' ? 'fade-audio' : 'local-audio');
  const next = S.localQueue[S.localIndex + 1];
  if (!incoming || !next || !current) return;
  fading = true;
  const id = next.videoId || next.id;
  let url = '', revoke = false;
  // Already loaded by preloadNext: start at once, so a slow line makes no gap.
  if (incoming.dataset.vid !== id || !incoming.getAttribute('src')) {
    const stored = await idbGet('tracks', id).catch(() => null);
    if (stored && stored.blob) { url = URL.createObjectURL(stored.blob); revoke = true; }
    else url = await audioSource(id);
    if (!url) { fading = false; return; }
    incoming.dataset.vid = id;
    incoming.src = url;
  }
  if (plan) { startDjMix(current, incoming, next, id, url, revoke, plan); return; }
  incoming.volume = 0;
  incoming.muted = false;
  fadeDue = Date.now() + seconds * 1000 + 1000;
  try { await incoming.play(); } catch { fading = false; if (revoke) URL.revokeObjectURL(url); return; }
  const startedAt = performance.now();
  const fromVolume = current.volume || 1;
  const finish = handover(current, incoming, next, id, url, revoke);
  fadeFinish = finish;
  // A timer, not a frame loop: a locked screen stops frames and would leave
  // the old song muted forever.
  const tick = () => {
    const progress = Math.min(1, (performance.now() - startedAt) / (seconds * 1000));
    current.volume = Math.max(0, fromVolume * (1 - progress));
    incoming.volume = Math.min(1, progress);
    if (progress >= 1) finish();
  };
  fadeTimer = setInterval(tick, 80);
  setTimeout(() => { if (fading) finish(); }, seconds * 1000 + 600);
}
// The incoming deck becomes the live one: returns the function that does it.
function handover(current, incoming, next, id, url, revoke) {
  return () => {
    if (!fading) return;
    fading = false; fadeFinish = null;
    if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
    // Its song is now the live one; keep playing from the same spot.
    try { quietPause(current); current.currentTime = 0; current.volume = 1; current.muted = false; current.playbackRate = 1; current.removeAttribute('src'); } catch { /* ignore */ }
    activeDeck = activeDeck === 'a' ? 'b' : 'a';
    if (localUrl && localUrl !== url) URL.revokeObjectURL(localUrl);
    localUrl = revoke ? url : null;
    S.localIndex += 1;
    S.local = { ...next, videoId: id };
    incoming.volume = 1;
    incoming.muted = false;
    glideRate(incoming);
    localSkips = 0;
    if (station) noteStart(station, S.local);
    renderLocalTransport(); render(); updateMediaSession(S.local, incoming); syncMirror(); preloadNext();
    radioTopUp();
  };
}

// ---- DJ transitions on the phone ---------------------------------------------------
// Same plan as the desktop (beat grids from the decoded songs). Plain <audio>
// decks: volume ramps where the phone allows them; iPhones can't set volume
// from a page, so they get a clean cut on the downbeat instead.
const DJ_PREROLL = 1.6;      // timeupdate fires ~4x a second, so start early and lock on
let djPlanFor = '', djPlanCache = null;
function djPlan() {
  if (!S.dj || !S.local) return null;
  const next = S.localQueue[S.localIndex + 1];
  if (!next) return null;
  const a = cachedAnalysis(trackIdOf(S.local)), b = cachedAnalysis(next.videoId || next.id);
  const key = `${trackIdOf(S.local)}>${next.videoId || next.id}`;
  if (!a || !b) return null;
  if (djPlanFor !== key) {
    djPlanFor = key;
    djPlanCache = planTransition(a, b, { target: crossfadeSeconds() * 2, canFade: !IS_IOS });
  }
  return djPlanCache;
}

async function startDjMix(current, incoming, next, id, url, revoke, plan) {
  const finish = handover(current, incoming, next, id, url, revoke);
  fadeFinish = finish;
  const lead = Math.max(0, plan.outStart - (current.currentTime || 0));
  fadeDue = Date.now() + (lead + plan.mixLen) * 1000 + 2500;
  try { incoming.preservesPitch = true; incoming.webkitPreservesPitch = true; } catch { /* older browsers */ }
  const canFade = plan.kind !== 'cut';
  incoming.playbackRate = plan.rate || 1;
  if (canFade) incoming.volume = 0; else incoming.muted = true;
  let playing = false, started = false;
  const begin = async () => {
    const want = expectedIncoming(plan, current.currentTime || 0);
    if (want < -0.03) return;
    playing = true;
    try { incoming.currentTime = Math.max(0, want); } catch { /* not seekable yet */ }
    try { await incoming.play(); } catch { fading = false; fadeFinish = null; if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; } return; }
  };
  const tick = () => {
    if (!fading) return;
    const outT = current.currentTime || 0;
    if (!playing) { begin(); return; }
    const want = expectedIncoming(plan, outT);
    const progress = (outT - plan.outStart) / plan.mixLen;
    if (!incoming.paused && !incoming.seeking) {
      const err = (incoming.currentTime || 0) - want;
      if (Math.abs(err) > (progress < 0.1 ? 0.07 : 0.35)) { try { incoming.currentTime = want + 0.03; } catch { /* ignore */ } }
      else if (canFade) incoming.playbackRate = (plan.rate || 1) * phaseCorrection(err);
    }
    if (progress < 0) return;
    if (!started) { started = true; if (!canFade) incoming.muted = false; }
    if (canFade) {
      const v = mixVolumes(plan.kind, progress);
      current.volume = Math.max(0, Math.min(1, v.out));
      incoming.volume = Math.max(0, Math.min(1, v.in));
    }
    if (progress >= 1 || current.ended) finish();
  };
  fadeTimer = setInterval(tick, 50);
  tick();
}

// Ease a beat-matched song back to its own tempo.
let glideTimer = null;
function glideRate(deck) {
  clearInterval(glideTimer);
  const from = deck.playbackRate || 1;
  if (Math.abs(from - 1) < 0.002) { deck.playbackRate = 1; return; }
  let i = 0;
  glideTimer = setInterval(() => {
    i += 1;
    if (i >= 60 || localAudio() !== deck) { if (localAudio() === deck) deck.playbackRate = 1; clearInterval(glideTimer); return; }
    deck.playbackRate = from + (1 - from) * (i / 60);
  }, 120);
}

// Beat grid of a phone song: from the saved copy, or one download.
const analysing = new Set();
async function analyseLocal(track, bytes) {
  const id = trackIdOf(track);
  if (!id || cachedAnalysis(id) || analysing.has(id)) return;
  analysing.add(id);
  try {
    if (!bytes) {
      const stored = await idbGet('tracks', id).catch(() => null);
      if (stored && stored.blob) bytes = await stored.blob.arrayBuffer();
      else {
        const src = await audioSource(id);
        if (!src) return;
        const res = await fetch(src, { cache: 'force-cache' });
        if (!res.ok) return;
        bytes = await res.arrayBuffer();
      }
    }
    await analyseBytes(id, bytes);
  } catch { /* no plan: the normal crossfade runs */ }
  finally { analysing.delete(id); }
}

export function setDj(on) {
  S.dj = !!on;
  setItem('myriddim.dj', S.dj ? '1' : '0');
  djPlanFor = '';
  if (S.dj && S.local) { analyseLocal(S.local); const n = S.localQueue[S.localIndex + 1]; if (n) analyseLocal(n); }
  showToast(S.dj ? 'DJ transitions on' : 'DJ transitions off');
}

// Local queue edits work on the phone itself (standalone play, or Play on
// this phone while paired). Without a song loaded yet, the first one starts.
export function queueLocal(track, next = false) {
  if (!track) return false;
  const item = { ...track, videoId: track.videoId || track.id };
  if (!S.local) {
    S.localQueue = [item];
    playOnPhone(item, [item], 0, { fromQueue: true });
    return true;
  }
  if (next) {
    const at = S.localIndex + 1;
    S.localQueue = [...S.localQueue.slice(0, at), item, ...S.localQueue.slice(at)];
  } else {
    S.localQueue = [...S.localQueue, item];
  }
  preloadNext();
  return true;
}

// Recently played on this phone, so "Jump back in" works without a computer.
const RECENT_KEY = 'myriddim.recentTracks';
export function recentTracks() {
  const list = readStore(RECENT_KEY);
  return Array.isArray(list) ? list.filter((item) => item && (item.videoId || item.id)) : [];
}
function rememberRecent(track) {
  const id = trackIdOf(track);
  if (!id) return;
  const entry = {
    videoId: track.videoId || track.id || id, id,
    title: track.title || '', artist: track.artist || '',
    thumbnail: track.thumbnail || track.art || '', source: track.source || 'youtube',
  };
  const next = [entry, ...recentTracks().filter((item) => (item.videoId || item.id) !== id)];
  writeStore(RECENT_KEY, next.slice(0, 30));
}

// ---- smart radio on the phone ------------------------------------------------------
let station = null, radioBusy = false;
const canRadio = (track) => !!track && (!!S.token || !!S.registry)
  && (trackSources.get(String(track.videoId || track.id))?.source || track.source || 'youtube') === 'youtube';

function setRadio(track) {
  if (!track) { S.radio = null; station = null; return; }
  const id = track.videoId || track.id;
  S.radio = { seedId: id, title: track.title || '', artist: track.artist || '' };
  station = createStation({ ...track, videoId: id });
}

/** "Start radio" from the song menu. */
export function startRadio(track) {
  if (!track) { showToast('Nothing to start a radio from'); return; }
  if (!canRadio(track)) { showToast('Radio needs a YouTube song'); return; }
  if (S.playTarget !== 'phone') setPlayTarget('phone');
  playOnPhone(track, [track], 0, { radio: track });
}

export function stopRadio() {
  if (!S.radio) return;
  setRadio(null);
  showToast('Radio stopped. The queue plays out.');
}

async function radioTopUp() {
  if (!station || !S.local || radioBusy) return;
  const left = S.localQueue.length - 1 - S.localIndex;
  if (left >= 3) return;
  radioBusy = true;
  const mine = station;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const seed = nextSeed(station, S.local, null);
      const data = await request(`/api/mix/${encodeURIComponent(seed)}`, { timeout: 30000 });
      if (mine !== station || !S.local) return;
      const tracks = (data && data.tracks || []).filter((t) => t && t.videoId);
      const fresh = pickFresh(station, tracks, S.localQueue.slice(S.localIndex), 10)
        .map((t) => ({ ...t, radio: true }));
      if (fresh.length) {
        S.localQueue = [...S.localQueue, ...fresh];
        if (left <= 0) preloadNext();
        break;
      }
    }
  } catch { /* offline: the next song tries again */ }
  finally { radioBusy = false; }
}

// The old song reaching its end must hand over, not stop the music.
function endCrossfadeNow() { if (fading && fadeFinish) fadeFinish(); }

// Start the next song loading early, so a slow line makes no gap.
async function preloadNext() {
  const next = S.localQueue[S.localIndex + 1];
  if (!next) return;
  const id = next.videoId || next.id;
  const deck = document.getElementById(activeDeck === 'a' ? 'fade-audio' : 'local-audio');
  if (!deck || deck.dataset.vid === id) return;
  let url = '';
  const stored = await idbGet('tracks', id).catch(() => null);
  if (stored && stored.blob) { url = URL.createObjectURL(stored.blob); if (S.dj) analyseLocal(next, await stored.blob.arrayBuffer()); }
  else url = await audioSource(id);
  if (!url || !S.local) return;
  // DJ: download the next song once, read its beat grid, and play that copy.
  if (S.dj && !url.startsWith('blob:') && !cachedAnalysis(id) && !analysing.has(id)) {
    analysing.add(id);
    try {
      const res = await fetch(url);
      if (res.ok) {
        const blob = await res.blob();
        if (S.localQueue[S.localIndex + 1] !== next && (S.localQueue[S.localIndex + 1] || {}).videoId !== id) return;
        url = URL.createObjectURL(blob);
        analysing.delete(id);
        analyseLocal(next, await blob.arrayBuffer());
      }
    } catch { /* stream it instead */ }
    finally { analysing.delete(id); }
    if (!S.local || deck.dataset.vid === id) { if (url.startsWith('blob:')) URL.revokeObjectURL(url); return; }
  }
  if (deck.dataset.blob) { try { URL.revokeObjectURL(deck.dataset.blob); } catch { /* ignore */ } }
  deck.dataset.blob = url.startsWith('blob:') ? url : '';
  deck.dataset.vid = id;
  deck.preload = 'auto';
  deck.src = url;
  try { deck.load(); } catch { /* ignore */ }
}
// A paused deck in the background gets another try before the list stops.
function retryLocalPlay() {
  let tries = 0;
  const again = () => {
    const deck = localAudio();
    if (!wantPlay || interrupted || !S.local || !deck || !deck.paused || deck.ended) return;
    if (tries++ > 5) return;
    deck.play().then(() => { pendingLocalPlay = false; preloadNext(); }).catch(() => setTimeout(again, 700 * tries));
  };
  setTimeout(again, 500);
}

export async function playSavedPlaylist(playlistId, index = 0, order = null) {
  const saved = await idbGet('playlists', playlistId);
  if (!saved?.tracks?.length) { showToast('Nothing saved yet'); return; }
  S.playlist = { id: playlistId, title: saved.title, tracks: saved.tracks, offline: true, status: 'done' };
  S.localQueue = order && order.length ? order.slice() : saved.tracks;
  setRadio(null);
  await playLocalIndex(index);
}

export async function playOnPhone(item, list, index, opts = {}) {
  const id = item && (item.videoId || item.id);
  if (!id) { showToast('Nothing to play'); return; }
  if (item.stream === 'none') { showToast('Not available on SoundCloud'); return; }
  rememberSource(item);
  cancelCrossfade();
  // A cancelled fade must not leave a quiet deck behind.
  ['local-audio', 'fade-audio'].forEach((deckId) => { const deck = document.getElementById(deckId); if (deck) { deck.volume = 1; deck.muted = false; } });
  const audio = localAudio();
  if (localUrl) { URL.revokeObjectURL(localUrl); localUrl = null; }
  const queue = (list && list.length ? list : [item]).map((track) => ({ ...track, videoId: track.videoId || track.id }));
  S.localQueue = queue;
  S.localIndex = Math.max(0, Math.min(Number(index) || 0, queue.length - 1));
  S.local = { ...queue[S.localIndex] };
  rememberRecent(S.local);
  const retryKey = String(id);
  if (cloudRetryKey !== retryKey) {
    cloudRetryKey = retryKey; cloudRetries = 0;
  }
  clearCloudRetry();
  interrupted = false;
  const requestId = ++playRequest;
  // A lone song keeps going as a radio station of similar songs.
  if (!opts.fromQueue) {
    const lone = queue.length === 1 && canRadio(queue[0]);
    setRadio(opts.radio ?? (lone ? queue[0] : null));
  }
  if (station) noteStart(station, S.local);
  warmOnDesktop(queue.slice(S.localIndex + 1, S.localIndex + 3));
  // A newer tap replaces this request while its source is still loading.
  const stored = await idbGet('tracks', id).catch(() => null);
  if (requestId !== playRequest) return;
  if (stored && stored.blob) {
    localUrl = URL.createObjectURL(stored.blob);
    S.local = { ...S.local, title: stored.title || S.local.title, artist: stored.artist || S.local.artist, thumbnail: stored.art || stored.thumbnail || S.local.thumbnail };
    startingDeck = true;
    audio.src = localUrl;
  } else {
    const source = await audioSource(id);
    if (requestId !== playRequest) return;
    if (!source) {
      S.local = null; S.localQueue = [];
      showToast('This song is not saved on this phone');
      render();
      return;
    }
    startingDeck = true;
    audio.src = source;
  }
  audio.volume = 1; S.localVolume = 1;
  // A call that arrived while the source was being chosen must not start now.
  if (interrupted) {
    startingDeck = false; wantPlay = false;
    renderLocalTransport();
    render();
    return;
  }
  wantPlay = true;
  renderLocalTransport();
  render();
  // The lock screen is optional; it must never stop the song from starting.
  try { updateMediaSession(S.local, audio); initMediaSession(); } catch { /* media keys off */ }
  try {
    await audio.play();
    if (requestId !== playRequest) return;
    startingDeck = false;
    if (interrupted) return;
    pendingLocalPlay = false;
    preloadNext();
  } catch (error) {
    if (requestId !== playRequest) return;
    startingDeck = false;
    if (interrupted) return;
    // A failed audio request is handled by the deck's error listener; only a
    // blocked autoplay needs a tap from the listener.
    if (error && error.name === 'NotAllowedError') { pendingLocalPlay = true; showToast('Tap play to start the sound'); retryLocalPlay(); }
  }
  syncMirror();
  radioTopUp();
  if (S.dj) analyseLocal(S.local);
}
export async function playLocalIndex(index) {
  const item = S.localQueue[index];
  if (!item) { stopLocalPlayback(); return; }
  await playOnPhone(item, S.localQueue, index, { fromQueue: true });
}
export async function playSavedTrack(trackId) {
  const stored = await idbGet('tracks', trackId);
  if (!stored) return;
  S.localQueue = [{ videoId: trackId, title: stored.title, artist: stored.artist, thumbnail: stored.thumbnail }];
  setRadio(null);
  await playLocalIndex(0);
}
function playLocalStep(step, byUser = false) {
  if (byUser && step > 0 && station && S.local) noteSkip(station, S.local, Number(localAudio()?.currentTime) || 0);
  const nextIndex = S.localIndex + step;
  if (nextIndex >= 0 && nextIndex < S.localQueue.length) playLocalIndex(nextIndex);
  else if (step > 0) finishLocalQueue();
}
// The end of the list pauses on the last song instead of stopping, so the
// lock screen and notification card stay until the app is swiped away.
function finishLocalQueue() {
  wantPlay = false; interrupted = false; pendingLocalPlay = false;
  clearCloudRetry();
  cancelCrossfade();
  const audio = localAudio();
  try { quietPause(audio); audio.currentTime = 0; } catch { /* ignore */ }
  try { navigator.mediaSession.playbackState = 'paused'; } catch { /* ignore */ }
  syncMediaPosition(audio);
  renderLocalTransport();
  render();
}

// One tap must show the new state, so the button flips here first.
export function toggleShuffle() {
  S.rs.shuffle = !S.rs.shuffle;
  if (S.local) {
    const rest = S.localQueue.slice(S.localIndex + 1);
    for (let i = rest.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    S.localQueue = [...S.localQueue.slice(0, S.localIndex + 1), ...rest];
    showToast(S.rs.shuffle ? 'Shuffle on' : 'Shuffle off');
    return;
  }
  send('toggle_shuffle');
}
export function toggleRepeat() {
  S.rs.repeat = S.rs.repeat === 'off' || !S.rs.repeat ? 'all' : S.rs.repeat === 'all' ? 'one' : 'off';
  if (!S.local) send('toggle_repeat');
}
// An explicit play (tap or lock screen) starts the song again, even if a call
// interrupted it while loading and left the deck in an error state.
function resumeLocalPlayback() {
  const audio = localAudio();
  wantPlay = true; interrupted = false; pendingLocalPlay = false;
  if (!audio) return;
  if (audio.error || !audio.getAttribute('src')) {
    if (S.local) playOnPhone(S.local, S.localQueue, S.localIndex, { fromQueue: true });
    return;
  }
  if (!audio.paused) return;
  audio.play().then(() => { pendingLocalPlay = false; preloadNext(); })
    .catch(() => { pendingLocalPlay = true; showToast('Tap play to start the sound'); retryLocalPlay(); });
}
export function togglePlayback() {
  if (S.local) {
    if (fading) { pauseLocalPlayback(); return; }
    const audio = localAudio();
    if (audio.paused) resumeLocalPlayback();
    else pauseLocalPlayback();
    setTimeout(renderLocalTransport, 60);
    return;
  }
  if (S.playTarget === 'phone') { playOnPhone(S.rs.current_track, [S.rs.current_track], 0); return; }
  if (S.offlineTicks > 2) { showToast('Player is offline. Switch to This phone to play saved songs.'); return; }
  S.rs.is_playing = !S.rs.is_playing;
  send('set_playing', S.rs.is_playing);
}
export function transportStep(step) {
  if (S.local) { playLocalStep(step, true); return; }
  if (S.playTarget === 'phone') { playOnPhone(S.rs.current_track, [S.rs.current_track], 0); return; }
  send(step > 0 ? 'next' : 'previous');
}
export function stopLocalPlayback() {
  wantPlay = false; interrupted = false; pendingLocalPlay = false; startingDeck = false;
  clearCloudRetry();
  cancelCrossfade();
  quietPause(localAudio());
  quietPause(otherDeck());
  clearMediaSession();
  if (localUrl) { URL.revokeObjectURL(localUrl); localUrl = null; }
  S.local = null; S.localQueue = []; S.localIndex = 0; S.localPaused = true;
  setRadio(null);
  render();
  // The computer is the player again: follow it at once.
  if (S.token) { sync(); watchState(); }
}
function renderLocalTransport() {
  const audio = localAudio();
  if (!audio) return;
  S.localPaused = audio.paused;
  S.localTime = Number(audio.currentTime) || 0;
  S.localDuration = Number.isFinite(audio.duration) ? audio.duration : 0;
  S.localVolume = audio.volume;
}

// Up Next edits: drag the grip to move a song, tap ✕ to drop it.
function localQueueMove(from, to) {
  const q = S.localQueue;
  if (from === to || from < 0 || to < 0 || from >= q.length || to >= q.length) return false;
  const list = q.slice();
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  S.localQueue = list;
  if (S.localIndex === from) S.localIndex = to;
  else if (from < S.localIndex && to >= S.localIndex) S.localIndex -= 1;
  else if (from > S.localIndex && to <= S.localIndex) S.localIndex += 1;
  return true;
}
function localQueueRemove(id) {
  const index = S.localQueue.findIndex((item) => (item.videoId || item.id) === id);
  if (index < 0 || index === S.localIndex) return false;
  S.localQueue = S.localQueue.filter((_, i) => i !== index);
  if (index < S.localIndex) S.localIndex -= 1;
  return true;
}
export function editQueue(action, payload) {
  if (S.local) {
    let changed = false;
    if (action === 'remove') changed = localQueueRemove(payload);
    else if (action === 'move') changed = localQueueMove(payload.from, payload.to);
    else if (action === 'clear') { changed = S.localQueue.length > S.localIndex + 1; S.localQueue = S.localQueue.slice(0, S.localIndex + 1); setRadio(null); }
    else if (action === 'shuffle') {
      const rest = S.localQueue.slice(S.localIndex + 1);
      for (let i = rest.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
      changed = rest.length > 1;
      S.localQueue = [...S.localQueue.slice(0, S.localIndex + 1), ...rest];
    }
    if (changed) showToast(action === 'clear' ? 'Queue cleared' : action === 'shuffle' ? 'Up next shuffled' : 'Queue updated');
    if (changed) preloadNext();
    return;
  }
  if (action === 'remove') send('queue_remove', payload);
  else if (action === 'move') send('queue_move', payload);
  else if (action === 'clear') send('queue_clear', null);
}
export function playQueueItem(items, index) {
  const item = items[index];
  if (!item) return;
  if (S.local) { S.drawer = null; S.localIndex = index; playOnPhone(item, items, index, { fromQueue: true }); }
  else if (S.playTarget === 'phone') { S.drawer = null; playOnPhone(item, items, index); }
  else send('play_track', item);
}

export async function downloadCurrent(chosen) {
  const track = chosen || nowTrack();
  const id = track && (track.videoId || track.id);
  if (!id) { showToast('Nothing is playing'); return; }
  const added = await queueAdd([track]);
  if (!added) { const stored = await idbGet('tracks', id).catch(() => null); if (stored) showToast('Already saved on this phone'); }
}

// --- lock screen ---------------------------------------------------------------------
// iOS shows the Now Playing card for a playing <audio> element; the Media
// Session API fills in the title, the artwork, the scrubber and the buttons.
let mediaSessionBound = false;
const mediaHandlers = {};
function publishMetadata(track) {
  const session = navigator.mediaSession;
  if (!session || !track || typeof MediaMetadata !== 'function') return;
  const id = track.videoId || track.id;
  // iOS drops the whole card metadata when the artwork URL is rejected, so
  // the lock screen gets a plain web address, never a data: URL.
  const art = (track.thumbnail && /^https?:/i.test(track.thumbnail))
    ? track.thumbnail
    : (id ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : '');
  const meta = { title: track.title || 'Untitled', artist: track.artist || '', album: track.album || 'Riddim' };
  const artwork = art ? [{ src: art, sizes: '480x360', type: 'image/jpeg' }] : [];
  try { session.metadata = new MediaMetadata({ ...meta, artwork }); } catch {
    try { session.metadata = new MediaMetadata(meta); } catch { /* older iOS */ }
  }
}
function updateMediaSession(track, audio) {
  publishMetadata(track);
  const session = navigator.mediaSession;
  if (!session) return;
  try { session.playbackState = audio && !audio.paused ? 'playing' : 'paused'; } catch { /* ignore */ }
  applyLockScreenButtons();
  syncMediaPosition(audio);
}
function syncMediaPosition(audio) {
  const session = navigator.mediaSession;
  const element = audio || localAudio();
  if (!session || !session.setPositionState || !S.local || !element) return;
  const duration = Number(element.duration);
  if (!Number.isFinite(duration) || duration <= 0) return;
  try {
    session.setPositionState({ duration, position: Math.min(Math.max(Number(element.currentTime) || 0, 0), duration), playbackRate: element.playbackRate || 1 });
  } catch { /* state not ready yet */ }
}
function clearMediaSession() {
  const session = navigator.mediaSession;
  if (!session) return;
  try { session.metadata = null; session.playbackState = 'none'; } catch { /* ignore */ }
}

// The computer plays; this phone has no audio of its own. A looping element
// keeps an audio session alive so iOS still shows the Now Playing card, and
// the card's clock is copied from the computer.
const mirrorAudio = () => document.getElementById('mirror-audio');
let mirrorOn = false, mirrorUrl = null, mirrorAt = 0, mirrorTryAt = 0;
const APP_TITLE = 'Riddim Remote';
function silentLoopUrl() {
  if (mirrorUrl) return mirrorUrl;
  // Ten seconds: Android only gives media of 5 seconds or more a
  // notification. 8-bit mono keeps it at 80 KB; 128 is silence in 8-bit PCM.
  const rate = 8000, seconds = 10, samples = rate * seconds;
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const put = (offset, text) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)); };
  put(0, 'RIFF'); view.setUint32(4, 36 + samples, true); put(8, 'WAVE'); put(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  put(36, 'data'); view.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128);
  mirrorUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  return mirrorUrl;
}
export function syncMirror(force) {
  const audio = mirrorAudio();
  if (!audio) return;
  const track = nowTrack();
  // The computer is the source whenever this phone is not playing itself.
  // The target switch only decides where a tap plays, so the card must not
  // depend on it.
  const wantsDesktop = !S.local && !!track && !!(track.videoId || track.id) && S.offlineTicks <= 2;
  if (!wantsDesktop) {
    if (mirrorOn) { try { audio.pause(); } catch { /* ignore */ } mirrorOn = false; }
    if (document.title !== APP_TITLE) document.title = APP_TITLE;
    return;
  }
  const session = navigator.mediaSession;
  const id = track.videoId || track.id;
  const clock = desktopClock();
  if (IS_ANDROID) {
    // Chrome on Android gives muted media no notification, so the keeper is
    // a silent loop that is not muted. It follows the computer's play and
    // pause: a paused card stays in the shade until it is swiped away, and
    // other apps' sound is not held off while nothing plays.
    if (audio.dataset.vid !== 'silent') {
      audio.dataset.vid = 'silent';
      audio.src = silentLoopUrl(); audio.loop = true; audio.muted = false; audio.volume = 1;
      mirrorOn = false;
    }
    if (clock.playing && audio.paused && Date.now() >= mirrorTryAt) {
      mirrorTryAt = Date.now() + 4000;
      audio.play().then(() => { mirrorOn = true; }).catch(() => { mirrorTryAt = Date.now() + 8000; });
    } else if (!clock.playing && !audio.paused) {
      try { audio.pause(); } catch { /* ignore */ }
    }
  } else {
    // iOS shows a card only for real media, so the keeper plays the same song
    // muted. It costs data; the silent loop is the fallback when that fails.
    if (audio.dataset.vid !== id) {
      audio.dataset.vid = id;
      audio.loop = false;
      audio.muted = true;
      audio.src = S.token
        ? `${base}/api/proxy/${encodeURIComponent(id)}?audio=1&token=${encodeURIComponent(S.token)}`
        : silentLoopUrl();
      mirrorOn = false;
    }
    if (!mirrorOn && Date.now() >= mirrorTryAt) {
      mirrorTryAt = Date.now() + 4000;
      audio.muted = true;
      if (Number.isFinite(clock.position)) { try { audio.currentTime = clock.position; } catch { /* not ready */ } }
      const started = audio.play();
      if (started && started.then) {
        started.then(() => { mirrorOn = true; }).catch(() => {
          audio.src = silentLoopUrl(); audio.loop = true; audio.muted = false;
          audio.play().then(() => { mirrorOn = true; }).catch(() => { mirrorTryAt = Date.now() + 8000; });
        });
      }
    } else if (mirrorOn && clock.playing && Number.isFinite(clock.position) && Math.abs((audio.currentTime || 0) - clock.position) > 3) {
      try { audio.currentTime = clock.position; } catch { /* ignore */ }
    }
  }
  publishMetadata(track);
  // iOS falls back to the page title when it ignores the metadata.
  const wanted = (track.title || 'Riddim') + (track.artist ? ' · ' + track.artist : '');
  if (document.title !== wanted) document.title = wanted;
  if (!session) return;
  try { session.playbackState = clock.playing ? 'playing' : 'paused'; } catch { /* ignore */ }
  if (session.setPositionState && clock.duration > 0 && (force || Date.now() - mirrorAt > 900)) {
    mirrorAt = Date.now();
    try { session.setPositionState({ duration: clock.duration, position: clock.position, playbackRate: 1 }); } catch { /* not ready */ }
  }
}
function seekDesktop(seconds) {
  const duration = Number(S.rs.duration) || 0;
  const target = Math.max(0, duration ? Math.min(seconds, duration) : seconds);
  S.rs.current_time = target; stateAt = performance.now(); scrubAt = performance.now();
  send('seek', target);
  syncMirror(true);
}
export function seekLyric(seconds) {
  if (S.local) { const a = localAudio(); a.currentTime = Math.max(0, seconds); renderLocalTransport(); return; }
  seekDesktop(seconds);
}
function initMediaSession() {
  const session = navigator.mediaSession;
  if (!session || mediaSessionBound) return;
  mediaSessionBound = true;
  const audio = () => localAudio();
  const onDesktop = () => !S.local;
  const handlers = {
    play: () => {
      if (S.local) {
        if (audio().paused) resumeLocalPlayback();
        return;
      }
      if (!onDesktop()) return;
      S.rs.is_playing = true; stateAt = performance.now();
      syncMirror(true);
      // An absolute order: the lock screen must not flip a stale state.
      send('set_playing', true);
    },
    pause: () => {
      if (S.local) { pauseLocalPlayback(); return; }
      if (!onDesktop()) return;
      S.rs.is_playing = false; stateAt = performance.now();
      try { navigator.mediaSession.playbackState = 'paused'; } catch { /* ignore */ }
      send('set_playing', false);
      syncMirror(true);
    },
    stop: () => { if (S.local) stopLocalPlayback(); },
    seekto: (details) => {
      if (!details || !Number.isFinite(details.seekTime)) return;
      if (S.local) {
        const limit = Number.isFinite(audio().duration) ? audio().duration : 0;
        const target = details.seekTime >= 0 ? details.seekTime : Math.max(0, limit + details.seekTime);
        audio().currentTime = Math.max(0, Math.min(target, limit || target));
        syncMediaPosition();
        return;
      }
      if (onDesktop()) {
        const limit = Number(S.rs.duration) || 0;
        const target = details.seekTime >= 0 ? details.seekTime : Math.max(0, limit + details.seekTime);
        seekDesktop(target);
      }
    },
    previoustrack: () => {
      if (S.local) {
        if ((audio().currentTime || 0) > 3) { audio().currentTime = 0; syncMediaPosition(); return; }
        if (S.localIndex <= 0) {
          if (S.rs.repeat === 'all' && S.localQueue.length > 1) { playLocalIndex(S.localQueue.length - 1); return; }
          audio().currentTime = 0; syncMediaPosition(); return;
        }
        playLocalStep(-1);
        return;
      }
      if (onDesktop()) send('previous');
    },
    nexttrack: () => {
      if (S.local) { playLocalStep(1); return; }
      if (onDesktop()) send('next');
    },
  };
  Object.assign(mediaHandlers, handlers);
  applyLockScreenButtons();
  // The locked screen's Now Playing card can come from the mirror element
  // (the computer plays) as well as the local decks. Re-apply the buttons
  // when any of them starts.
  for (const id of ['local-audio', 'fade-audio', 'mirror-audio']) {
    const element = document.getElementById(id);
    if (!element || element.dataset.lockBound) continue;
    element.dataset.lockBound = '1';
    element.addEventListener('playing', () => { try { applyLockScreenButtons(); } catch { /* ignore */ } });
  }
}

// iOS ignores Media Session handlers that were set before a song becomes Now
// Playing, and then shows 10 second skip buttons. Register them again every
// time sound starts, with the skip actions set and cleared, so the lock screen
// shows previous and next song. The scrubber still seeks (seekto).
function applyLockScreenButtons() {
  const session = navigator.mediaSession;
  if (!session) return;
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
  } catch { /* not supported on this phone */ }
  for (const [action, handler] of Object.entries(mediaHandlers)) {
    try { session.setActionHandler(action, handler); } catch { /* action not supported */ }
  }
  for (const action of ['seekbackward', 'seekforward']) {
    try { session.setActionHandler(action, () => {}); } catch { /* action not supported */ }
    try { session.setActionHandler(action, null); } catch { /* action not supported */ }
  }
}

// Local audio events keep the screen in sync and advance the saved queue.
function bindDecks() {
  ['local-audio', 'fade-audio'].forEach((deckId) => {
    const audio = document.getElementById(deckId);
    if (!audio) return;
    const live = () => localAudio() === audio && !!S.local;
    audio.addEventListener('timeupdate', () => { if (fading && Date.now() >= fadeDue) endCrossfadeNow(); if (!live()) return; renderLocalTransport(); syncMediaPosition(audio); maybeCrossfade(); });
    audio.addEventListener('play', () => { syncLog(`l-play deck=${deckId} ${describeDeck(audio)}`); if (live()) { localSkips = 0; renderLocalTransport(); updateMediaSession(S.local, audio); preloadNext(); } });
    // "play" fires as soon as play() is called, before a failed request errors;
    // reset the retry count only when sound really starts.
    audio.addEventListener('playing', () => {
      if (!live() || audio.getAttribute('src') === SILENT_AUDIO) return;
      startingDeck = false; wantPlay = true; interrupted = false;
      cloudRetries = 0;
      clearCloudRetry();
      renderLocalTransport();
      try { applyLockScreenButtons(); } catch { /* ignore */ }
    });
    audio.addEventListener('pause', () => {
      syncLog(`l-pause deck=${deckId} ${describeDeck(audio)}`);
      const expected = expectedPauses.has(audio);
      if (expected) expectedPauses.delete(audio);
      const isLive = live();
      if (!expected && !audio.ended && wantPlay) {
        // The system or another app paused us (a phone call, the lock screen).
        // This also happens while a song is still loading, before "playing".
        // Stop both decks; the 2 s watch must not restart music in the background.
        if (isLive || (fading && audio !== localAudio())) {
          interrupted = true; startingDeck = false; pendingLocalPlay = false;
          clearCloudRetry();
          cancelCrossfade();
          quietPause(localAudio());
          quietPause(otherDeck());
          syncLog(`l-interrupted deck=${deckId} ${describeDeck(audio)}`);
        }
      }
      if (!isLive) return;
      renderLocalTransport();
      try { navigator.mediaSession.playbackState = 'paused'; } catch { /* ignore */ }
      syncMediaPosition(audio);
    });
    audio.addEventListener('waiting', () => { syncLog(`l-wait deck=${deckId} ${describeDeck(audio)}`); });
    audio.addEventListener('stalled', () => { syncLog(`l-stalled deck=${deckId} ${describeDeck(audio)}`); });
    audio.addEventListener('loadedmetadata', () => { if (live()) { renderLocalTransport(); updateMediaSession(S.local, audio); } });
    audio.addEventListener('seeked', () => { if (live()) syncMediaPosition(audio); });
    audio.addEventListener('ended', () => {
      syncLog(`l-ended deck=${deckId} ${describeDeck(audio)}`);
      if (audio.getAttribute('src') === SILENT_AUDIO || !live()) return;
      // A 30 second SoundCloud preview must not pretend to be the song.
      if (S.local && S.local.stream === 'preview') { showToast('30s preview ended'); stopLocalPlayback(); return; }
      if (fading) { endCrossfadeNow(); return; }
      // The lock bar's next and repeat orders are honoured here.
      if (S.rs.repeat === 'one') { try { audio.currentTime = 0; } catch { /* ignore */ } audio.play().catch(() => {}); return; }
      if (S.localIndex >= S.localQueue.length - 1) {
        if (S.rs.repeat === 'all' && S.localQueue.length > 1) { playLocalIndex(0); return; }
      }
      playLocalStep(1);
    });
    audio.addEventListener('error', () => {
      syncLog(`l-error deck=${deckId} code=${audio.error && audio.error.code} ${describeDeck(audio)}`);
      startingDeck = false;
      if (audio.getAttribute('src') === SILENT_AUDIO || !live()) return;
      // A call stopped this song; do not retry or skip to another in the background.
      if (interrupted) return;
      const current = String(audio.currentSrc || audio.getAttribute('src') || '');
      if (/\/api\/yt\/audio\//.test(current) && cloudRetries < 4) {
        cloudRetries += 1;
        const key = cloudRetryKey;
        syncLog(`l-retry n=${cloudRetries} ${describeDeck(audio)}`);
        if (cloudRetryTimer) clearTimeout(cloudRetryTimer);
        cloudRetryTimer = setTimeout(() => {
          cloudRetryTimer = null;
          if (!S.local || !wantPlay || interrupted || cloudRetryKey !== key) return;
          try { audio.removeAttribute('src'); audio.load(); } catch { /* ignore */ }
          playOnPhone(S.local, S.localQueue, S.localIndex, { fromQueue: true });
        }, [600, 1200, 2200, 3500][cloudRetries - 1] || 3500);
        return;
      }
      localSkips += 1;
      if (localSkips > 3) { localSkips = 0; showToast('Songs could not play. Check the connection.'); return; }
      // A cloud song that YouTube refused is not a connection problem.
      const refused = /\/api\/yt\/audio\//.test(audio.currentSrc || '');
      showToast(refused ? 'Not available — try another version' : 'Skipping a song that could not play');
      if (S.localQueue.length <= 1) { stopLocalPlayback(); return; }
      setTimeout(() => { if (!fading && wantPlay && !interrupted) playLocalStep(1); }, 700);
    });
  });
  const mirrorElement = document.getElementById('mirror-audio');
  if (mirrorElement) mirrorElement.addEventListener('playing', () => { if (!S.local) publishMetadata(S.rs.current_track); });
}

// --- install -------------------------------------------------------------------------
let installEvent = null;
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export async function installApp() {
  if (installEvent) {
    installEvent.prompt();
    const choice = await installEvent.userChoice.catch(() => null);
    installEvent = null; S.installable = false;
    if (choice && choice.outcome === 'accepted') showToast('App installed');
    return;
  }
  showToast(/iphone|ipad|ipod/i.test(navigator.userAgent) ? 'In Safari: Share → Add to Home Screen' : 'Open the browser menu → Install app');
}

export function reconnectNow() {
  if (!S.token) return;
  showToast('Reconnecting…');
  resolveBase().then((next) => { if (next) base = next; sync(); });
}

// --- start ------------------------------------------------------------------------------
let longPressGuardUntil = 0;
export const suppressClicks = (ms) => { longPressGuardUntil = Date.now() + ms; };

export function start() {
  bindDecks();
  ['pointerdown', 'touchstart', 'click'].forEach((event) => window.addEventListener(event, unlockDecks, { capture: true, passive: true }));
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // A song blocked before this tap starts on the next tap anywhere.
    if (pendingLocalPlay && S.local) {
      pendingLocalPlay = false; wantPlay = true; interrupted = false;
      localAudio().play().then(() => { pendingLocalPlay = false; }).catch(() => { pendingLocalPlay = true; });
    }
  }, { passive: true });
  // A long press opens this app's own menu; the click that ends it must not
  // also play the row.
  document.addEventListener('click', (event) => {
    if (Date.now() < longPressGuardUntil) { event.stopPropagation(); event.preventDefault(); }
  }, true);
  // iOS only lets an audio element start after a tap. Retry the lock-screen
  // keep-alive on every touch until it runs.
  ['pointerdown', 'touchstart'].forEach((eventName) => document.addEventListener(eventName, () => {
    if (!mirrorOn && !S.local) { mirrorTryAt = 0; syncMirror(true); }
  }, { passive: true }));

  // A phone in the background slows timers down. This watch keeps the list going.
  setInterval(() => {
    if (!S.local) return;
    // A deck that says it is playing but does not advance is a stall.
    const watch = localAudio();
    if (watch && !watch.paused && !fading && Math.abs(watch.currentTime - lastLocalTime) < 0.05) {
      localStalls += 1;
      if (localStalls === 2) syncLog(`l-stall ${describeDeck(watch)}`);
    } else {
      lastLocalTime = watch ? watch.currentTime : 0;
      localStalls = 0;
    }
    if (fading) { if (Date.now() >= fadeDue) endCrossfadeNow(); return; }
    if (!wantPlay || interrupted) return;
    const deck = localAudio();
    if (!deck || !deck.paused || deck.ended) return;
    deck.play().catch(() => { /* the phone wants a tap */ });
  }, 2000);
  setInterval(tickProgress, 250);

  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installEvent = event; S.installable = true; });
  window.addEventListener('appinstalled', () => { installEvent = null; S.installable = false; showToast('App installed'); });

  boot();
  // The lock screen's buttons belong to this page from the start, in both
  // modes, even before the first song.
  initMediaSession();
  resumeQueueOnBoot();
  window.addEventListener('pagehide', () => { clearInterval(pollTimer); clearInterval(reconnectTimer); clearInterval(resumeTimer); partyCleanup(); clearTimeout(seekTimer); clearTimeout(toastTimer); });
  // Phones pause background timers; coming back to the app should catch up at
  // once, including finding a new desktop address.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // The clock stopped while the app was away: hold the last known spot
    // until a fresh answer arrives.
    stateAt = performance.now();
    if (S.local) renderLocalTransport();
    if (!S.token) { restoreAuth().catch(() => {}); return; }
    resolveBase().then((next) => {
      if (next && next !== base) { base = next; S.offlineTicks = 0; }
      sync();
    }).catch(() => {});
  });
  S.online = navigator.onLine !== false;
  window.addEventListener('offline', () => {
    S.online = false;
    if (!S.local) S.stateStale = true;
    render();
  });
  window.addEventListener('online', () => {
    S.online = true;
    render();
    if (S.token) sync();
    else if (S.registry) restoreAuth().catch(() => {});
  });
  window.addEventListener('hashchange', () => {
    // A link opened while the app is already on screen only changes the hash,
    // so this is the only place that sees it. An explicit scan or link always
    // wins, even over an old saved key.
    const code = hashCode(); if (!code) return;
    directPair = hashDirect() || directPair;
    pendingPairCode = code;
    showPairOverlay(true, 'Pairing this phone…', 'pairing');
    pairWithLink(code).catch((error) => showPairOverlay(true, (error && error.message) || 'Could not pair this phone.', 'pairing'));
  });
  // The same app is served at /mobile, /remote and /party. Each installs on
  // its own: the manifest and the service worker take the page's own path.
  const appPath = ['/mobile', '/remote', '/party'].find((path) => location.pathname === path || location.pathname.startsWith(path + '/'));
  if (appPath && appPath !== '/mobile') {
    const link = document.querySelector('link[rel="manifest"]');
    if (link) link.setAttribute('href', '/mobile-manifest.webmanifest?app=' + appPath);
  }
  if ('serviceWorker' in navigator) {
    const register = () => navigator.serviceWorker.register('/mobile-sw.js', { scope: appPath || '/' }).catch(() => {});
    if (document.readyState === 'complete') register(); else window.addEventListener('load', register);
  }
  // If the host never answers, surface the fallback; later successful syncs
  // hide it again.
  setTimeout(() => { if (!S.booted && !S.pair.show && !(S.device && S.device.id) && !S.registry) showConnectionError(); }, 9000);
  initParty();
}

export { partyActive, idbAll, idbGet, idbDel, cacheGet, cachePut, shuffledCopy, cacheTrackLyrics };
export const enterPartyMode = _enterParty;
