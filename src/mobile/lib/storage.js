// Phone storage: localStorage, the pairing cookie and the IndexedDB offline
// database. Every name here is shared with the old phone page, so a phone that
// paired or saved songs before the update keeps working.

export const AUTH_COOKIE = 'myriddim_remote';

export function readStore(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
export function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}
export function getItem(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function setItem(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}
export function removeItem(key) {
  try { localStorage.removeItem(key); } catch { /* private mode */ }
}

export function readCookie(name) {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : '';
}
export function writeCookie(name, value, days) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${Math.round(days * 86400)}; SameSite=Lax${secure}`;
}

// --- IndexedDB: myriddim-offline v3 ------------------------------------------
// Saved songs live here as blobs, so they play with no connection and no
// desktop. Stores: tracks, playlists, cache, auth, queue (all keyed by id).
let idbPromise = null;
let onBlocked = () => {};
export function setBlockedHandler(fn) { onBlocked = fn; }

export function idb() {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open('myriddim-offline', 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of ['tracks', 'playlists', 'cache', 'auth', 'queue']) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Let a newer copy of the app upgrade the database instead of blocking
      // it while this tab stays open.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => onBlocked();
  });
  return idbPromise;
}

export async function idbAll(store) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}
export async function idbGet(store, key) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}
export async function idbPut(store, value) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite');
    transaction.objectStore(store).put(value);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}
export async function idbDel(store, key) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite');
    transaction.objectStore(store).delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

// Library cache: screens paint from here at once, then refresh.
export async function cacheGet(key) {
  try { const entry = await idbGet('cache', key); return entry && entry.value ? entry.value : null; } catch { return null; }
}
export async function cachePut(key, value) {
  try { await idbPut('cache', { id: key, savedAt: Date.now(), value }); } catch { /* storage is optional */ }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const trackIdOf = (track) => (track ? String(track.videoId || track.id || '') : '');

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function shuffledCopy(list) {
  const copy = (list || []).slice();
  for (let i = copy.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}
