// Offline downloads: a queue in IndexedDB drained by two lanes. It keeps going
// when the screen changes and picks up again after a reload, so a long
// playlist finishes and the phone can show the progress later.

import { idbAll, idbGet, idbPut, idbDel, cacheGet, cachePut } from './storage.js';
import { cacheTrackLyrics } from './lyrics.js';
import {
  showToast, request, withToken, useCloud, resolveBase, setBase, getBase, trackSources, rememberSource, soundCloudBlob,
} from './app.svelte.js';

export const D = $state({
  tracks: [],        // saved songs (without their blobs)
  playlists: [],
  queue: [],
  paused: false,
  busy: false,
  view: '',          // '' = pick from the queue, 'queue' or 'saved'
  status: 'idle',    // idle | loading | done | error
});

let queueRunning = false, queueActiveId = '', activeFetches = 0;
const queueClaimed = new Map(); // id -> claim time, so a dead lane can be spotted
export const queueAll = () => idbAll('queue').catch(() => []);

/** Re-read the offline database into D. */
export async function refreshDownloads() {
  if (D.status === 'idle') D.status = 'loading';
  try {
    const [playlists, tracks, queue] = await Promise.all([idbAll('playlists'), idbAll('tracks'), queueAll()]);
    D.playlists = playlists;
    D.tracks = tracks.map(({ blob, ...rest }) => rest);
    D.queue = queue;
    D.status = 'done';
  } catch { D.status = 'error'; }
}

function readAsDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}
// The cover is small (tens of KB), so a saved song keeps its own art.
export async function fetchCover(id, url) {
  if (!id) return '';
  const known = await cacheGet('art:' + id).catch(() => null);
  if (typeof known === 'string' && known.startsWith('data:')) return known;
  const src = (url && /^https?:/i.test(url)) ? url : `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
  try {
    const response = await fetch(src);
    if (!response.ok) return '';
    const blob = await response.blob();
    if (!blob.size || blob.size > 400000) return '';
    const dataUrl = await readAsDataUrl(blob);
    if (!dataUrl) return '';
    await cachePut('art:' + id, dataUrl).catch(() => {});
    return dataUrl;
  } catch { return ''; }
}

// One request for the whole song: the worker resolves it once and fetches
// several parts from YouTube itself, so a download cannot stall on a second
// resolution.
async function streamBlob(url, stallMs) {
  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), stallMs);
  const bump = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(), stallMs); };
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw Error(data.error || `Download failed (${response.status})`);
    }
    const reader = response.body ? response.body.getReader() : null;
    if (!reader) return await response.blob();
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.length) { chunks.push(value); bump(); }
    }
    return new Blob(chunks, { type: response.headers.get('Content-Type') || 'audio/mp4' });
  } finally { clearTimeout(timer); }
}
async function fetchTrackBlob(videoId, stallMs = 25000) {
  // Some songs stream slowly. Watch for a stall instead of a total time limit,
  // so a slow song still finishes and a dead one fails.
  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), stallMs);
  const bump = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(), stallMs); };
  try {
    // file=1 makes the player build the audio file first. The cloud relay
    // needs no computer and sends the bytes for the phone to keep.
    const known = trackSources.get(String(videoId));
    if (known && known.source === 'soundcloud') return await soundCloudBlob(videoId);
    if (useCloud()) return await streamBlob(`/api/yt/file/${encodeURIComponent(videoId)}`, 90000);
    const url = `${getBase()}/api/proxy/${encodeURIComponent(videoId)}?audio=1&file=1`;
    const response = await fetch(url, withToken({ signal: controller.signal }));
    if (!response.ok) throw Error(`Download failed (${response.status})`);
    const reader = response.body ? response.body.getReader() : null;
    if (!reader) return await response.blob();
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.length) { chunks.push(value); bump(); }
    }
    return new Blob(chunks, { type: response.headers.get('Content-Type') || 'audio/mpeg' });
  } finally { clearTimeout(timer); }
}

export async function queueAdd(tracks, playlist) {
  const list = (tracks || []).filter((track) => track && (track.videoId || track.id));
  if (!list.length) { showToast('Nothing to download'); return 0; }
  const saved = new Set((await idbAll('tracks')).map((item) => item.id));
  const queued = new Set((await queueAll()).filter((item) => item.status !== 'failed').map((item) => item.id));
  let added = 0;
  for (const track of list) {
    const id = track.videoId || track.id;
    if (saved.has(id) || queued.has(id)) continue;
    await idbPut('queue', {
      id, videoId: id, title: track.title || '', artist: track.artist || '', album: track.album || '',
      thumbnail: track.thumbnail || '', playlistId: playlist?.id || '', playlistTitle: playlist?.title || '',
      source: track.source || 'youtube', stream: track.stream || 'full',
      status: 'queued', attempts: 0, addedAt: Date.now(),
    });
    queued.add(id); added += 1;
  }
  if (playlist?.id) {
    const record = (await idbGet('playlists', playlist.id)) || { id: playlist.id, title: playlist.title || 'Playlist', savedAt: Date.now(), tracks: [] };
    record.title = playlist.title || record.title;
    record.tracks = (playlist.tracks || record.tracks || []).map((track) => ({ videoId: track.videoId || track.id, title: track.title, artist: track.artist, thumbnail: track.thumbnail }));
    record.savedCount = record.tracks.filter((track) => saved.has(track.videoId)).length;
    await idbPut('playlists', record);
  }
  D.paused = false;
  startQueue();
  refreshDownloads();
  showToast(added ? `${added} song${added === 1 ? '' : 's'} added to downloads` : 'Already saved or in the queue');
  return added;
}

function startQueue() {
  // A lane that died leaves queueRunning true with nothing in flight. In that
  // case a new start is safe, and its claims are stale.
  if (queueRunning && (activeFetches > 0 || queueActiveId)) return;
  queueRunning = true;
  queueClaimed.clear();
  // Two lanes, so one slow song does not hold up the whole playlist.
  queueTick(); queueTick();
}
// Claiming is serialised: two lanes can never take the same song.
let claimLock = Promise.resolve();
function claimNext() {
  const run = claimLock.then(async () => {
    const items = await queueAll();
    const candidate = items
      .filter((item) => (item.status === 'queued' || item.status === 'active') && !queueClaimed.has(item.id))
      .sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0))[0];
    if (!candidate) return null;
    queueClaimed.set(candidate.id, Date.now());
    candidate.status = 'active';
    candidate.attempts = (candidate.attempts || 0) + 1;
    await idbPut('queue', candidate);
    return candidate;
  });
  claimLock = run.catch(() => {});
  return run;
}
export function queuePause() { D.paused = true; queueRunning = false; showToast('Downloads paused'); refreshDownloads(); }
export function queueResume() { D.paused = false; startQueue(); showToast('Downloads resumed'); }
export function queueToggle() { if (queueRunning && !D.paused) queuePause(); else queueResume(); }

async function queueTick() {
  if (!queueRunning) return;
  if (D.paused) { queueRunning = false; return; }
  let next = null, fetching = false;
  try {
    next = await claimNext();
    if (!next) {
      if (!queueClaimed.size) { queueRunning = false; queueActiveId = ''; D.busy = false; refreshDownloads(); }
      return;
    }
    const claimed = next;
    queueActiveId = claimed.id; D.busy = true;
    refreshDownloads();
    fetching = true; activeFetches += 1;
    rememberSource(claimed);
    const blob = await fetchTrackBlob(claimed.id);
    // Keep the art and the words with the song, so it plays whole offline.
    const art = await fetchCover(claimed.id, claimed.thumbnail).catch(() => '');
    await idbPut('tracks', { id: claimed.id, title: claimed.title, artist: claimed.artist, album: claimed.album, thumbnail: claimed.thumbnail || '', art, source: claimed.source || 'youtube', size: blob.size, blob, savedAt: Date.now() });
    cacheTrackLyrics(claimed, request).catch(() => {});
    await idbDel('queue', claimed.id);
    await bumpPlaylistCount(claimed.playlistId);
  } catch (error) {
    if (next) {
      next.status = (next.attempts || 0) >= 3 ? 'failed' : 'queued';
      next.error = error && error.name === 'AbortError' ? 'Download stalled' : (error && error.message ? error.message : 'Download failed');
      // YouTube sometimes refuses a song for good. Say it in plain words.
      if (useCloud() && /(unavailable|not available|not playable|\(5\d\d\))/i.test(String(next.error))) {
        next.error = 'Not available — try another version';
      }
      await idbPut('queue', next).catch(() => {});
      // A dead tunnel is the usual cause. Find the player again for the retry.
      if (/fetch|network|load failed|abort/i.test(String(next.error))) {
        const found = await resolveBase().catch(() => null);
        if (found) setBase(found);
      }
    }
  } finally {
    if (fetching) activeFetches = Math.max(0, activeFetches - 1);
    if (next) queueClaimed.delete(next.id);
    queueActiveId = '';
    refreshDownloads();
    // Always keep the lane alive while work is left, even after an error.
    if (queueRunning && !D.paused) setTimeout(queueTick, 150);
  }
}
async function bumpPlaylistCount(playlistId) {
  if (!playlistId) return;
  const record = await idbGet('playlists', playlistId);
  if (!record) return;
  const saved = new Set((await idbAll('tracks')).map((item) => item.id));
  record.savedCount = (record.tracks || []).filter((track) => saved.has(track.videoId)).length;
  await idbPut('playlists', record);
}
export async function queueRetryFailed() {
  for (const item of await queueAll()) {
    if (item.status !== 'failed') continue;
    item.status = 'queued'; item.attempts = 0; item.error = '';
    await idbPut('queue', item);
  }
  D.paused = false; startQueue();
  refreshDownloads();
}
export async function queueClear() {
  for (const item of await queueAll()) if (item.status !== 'active') await idbDel('queue', item.id);
  refreshDownloads();
}
export async function resumeQueueOnBoot() {
  for (const item of await queueAll()) {
    if (item.status === 'active') { item.status = 'queued'; await idbPut('queue', item); }
  }
  if ((await queueAll()).some((item) => item.status === 'queued')) startQueue();
  refreshDownloads();
  // A lane can stop if iOS freezes the page. Restart a dead queue quickly.
  setInterval(queueWatchdog, 8000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || D.paused || activeFetches > 0) return;
    queueAll().then((items) => {
      if (!items.some((item) => item.status === 'queued')) return;
      queueRunning = false;
      queueClaimed.clear();
      startQueue();
    });
  });
}
async function queueWatchdog() {
  if (D.paused) return;
  const now = Date.now();
  for (const [id, at] of [...queueClaimed]) if (now - at > 120000) queueClaimed.delete(id);
  if (activeFetches > 0) return;
  const items = await queueAll();
  if (!items.some((item) => item.status === 'queued' || item.status === 'active')) return;
  // No lane is fetching, so any active row belongs to a lane that died.
  for (const item of items) if (item.status === 'active') { item.status = 'queued'; await idbPut('queue', item); }
  queueRunning = false;
  queueClaimed.clear();
  startQueue();
}

export async function savePlaylistOffline(playlist) {
  if (!playlist?.id) return;
  try {
    const tracks = (playlist.tracks || []).filter((track) => track && (track.videoId || track.id));
    if (!tracks.length) { showToast('Nothing to save'); return; }
    await queueAdd(tracks, { id: playlist.id, title: playlist.title, tracks });
  } catch { showToast('Could not start the download'); }
}

/** Delete a saved playlist, keeping songs that other saved playlists share. */
export async function deleteSavedPlaylist(id) {
  const saved = await idbGet('playlists', id);
  await idbDel('playlists', id);
  const others = (await idbAll('playlists')).flatMap((item) => (item.tracks || []).map((track) => track.videoId));
  for (const track of saved?.tracks || []) {
    if (!others.includes(track.videoId)) await idbDel('tracks', track.videoId);
  }
  showToast('Deleted from this phone');
  refreshDownloads();
}

export async function savedIds() {
  return new Set((await idbAll('tracks').catch(() => [])).map((item) => item.id));
}
