// Library and playlist views. Paints the last library at once from the phone's
// cache, then refreshes quietly; falls back to playlists saved on this phone.
// On the published app (no computer) the library is the playlists kept on the
// phone itself, so it works fully on its own.

import { S, request, showToast, cacheGet, cachePut, idbAll, idbGet, useCloud, accountActive, rememberDetail } from './app.svelte.js';
import { readStore, writeStore } from './storage.js';

export const L = $state({
  items: [],
  fromCache: false,
  filter: 'all',          // all | playlists | albums | downloaded | recaps
  sort: 'default',        // default | az
  status: 'idle',         // idle | loading | done | error
  saved: [],              // playlists saved on this phone
});

const LOCAL_KEY = 'myriddim.playlistsLocal';
const trkId = (track) => String((track && (track.videoId || track.id)) || '');

export function localPlaylists() {
  const list = readStore(LOCAL_KEY);
  return Array.isArray(list) ? list.filter((pl) => pl && pl.id && Array.isArray(pl.tracks)) : [];
}
function saveLocalPlaylists(list) {
  writeStore(LOCAL_KEY, list);
}
export function localSummaries() {
  return localPlaylists().map((pl) => ({
    id: pl.id, title: pl.title || 'Playlist', count: pl.tracks.length,
    thumbnail: pl.tracks[0]?.thumbnail || pl.tracks[0]?.art || null,
    owned: true, local: true, updated: pl.updated || 0,
  }));
}
export function localPlaylist(id) {
  return localPlaylists().find((pl) => pl.id === id) || null;
}
export function isLocalPlaylist(id) {
  return String(id || '').startsWith('local-');
}
export function createLocalPlaylist(title, track) {
  const name = String(title || '').trim() || 'New playlist';
  const now = Date.now();
  const id = `local-${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const tracks = track ? [{ ...track, videoId: track.videoId || track.id }] : [];
  const list = localPlaylists();
  saveLocalPlaylists([{ id, title: name, tracks, updated: now }, ...list]);
  return { id, title: name, tracks, owned: true, local: true, updated: now };
}
export function addToLocalPlaylist(id, track) {
  const list = localPlaylists();
  const pl = list.find((item) => item.id === id);
  if (!pl) return false;
  const key = trkId(track);
  if (!key || pl.tracks.some((item) => trkId(item) === key)) return false;
  pl.tracks = [...pl.tracks, { ...track, videoId: track.videoId || track.id }];
  pl.updated = Date.now();
  saveLocalPlaylists(list);
  return true;
}
export function removeFromLocalPlaylist(id, trackId) {
  const list = localPlaylists();
  const pl = list.find((item) => item.id === id);
  if (!pl) return false;
  const before = pl.tracks.length;
  pl.tracks = pl.tracks.filter((item) => trkId(item) !== trkId(trackId));
  if (pl.tracks.length === before) return false;
  pl.updated = Date.now();
  saveLocalPlaylists(list);
  return true;
}
export function moveInLocalPlaylist(id, from, to) {
  const list = localPlaylists();
  const pl = list.find((item) => item.id === id);
  if (!pl) return false;
  if (from === to || from < 0 || to < 0 || from >= pl.tracks.length || to >= pl.tracks.length) return false;
  const tracks = pl.tracks.slice();
  const [item] = tracks.splice(from, 1);
  tracks.splice(to, 0, item);
  pl.tracks = tracks;
  pl.updated = Date.now();
  saveLocalPlaylists(list);
  return true;
}

export async function loadLibrary() {
  L.status = L.items.length ? 'done' : 'loading';
  const local = localSummaries();
  const cached = await cacheGet('playlists');
  if (!useCloud() && cached && cached.length) { L.items = cached; L.fromCache = true; L.status = 'done'; }
  L.saved = await idbAll('playlists').catch(() => []);
  if (accountActive()) {
    // Direct YouTube account: playlists come from the account, and the
    // phone's own playlists stay at the top. Offline, the last saved list
    // and the phone's playlists are shown at once.
    const known = Array.isArray(cached) ? cached : [];
    L.items = [...known, ...local];
    L.fromCache = known.length > 0;
    L.status = L.items.length ? 'done' : 'loading';
    if (navigator.onLine === false) { L.status = 'done'; L.fromCache = true; return; }
    try {
      const data = await request('/api/playlists');
      const items = Array.isArray(data) ? data : (data.playlists || []);
      await cachePut('playlists', items);
      L.items = [...local, ...items];
      L.fromCache = false;
      L.status = 'done';
      warmPlaylistCache(items);
    } catch {
      L.items = [...known, ...local];
      L.fromCache = known.length > 0;
      L.status = 'done';
      if (navigator.onLine !== false) showToast('Could not load your YouTube playlists · showing saved ones');
    }
    return;
  }
  if (useCloud() || !S.token) {
    // No computer needed: the phone's own playlists are the library.
    L.items = local;
    L.fromCache = false;
    L.status = 'done';
    return;
  }
  try {
    const data = await request('/api/playlists');
    const items = Array.isArray(data) ? data : (data.playlists || []);
    await cachePut('playlists', items);
    L.items = [...local, ...items];
    L.fromCache = false;
    L.status = 'done';
    warmPlaylistCache(items);
  } catch {
    if (local.length) {
      L.items = local;
      L.fromCache = false;
      L.status = 'done';
      if (S.screen === 'playlists') showToast('Showing playlists on this phone');
      return;
    }
    if (cached && cached.length) { if (S.screen === 'playlists') showToast('Showing the saved library'); return; }
    L.status = 'error';
  }
}

// Warm the phone cache for the first few playlists so a tap opens at once.
async function warmPlaylistCache(items) {
  const ids = (items || []).filter((item) => item && item.id && !String(item.id).startsWith('auto-')).slice(0, 8).map((item) => item.id);
  for (const id of ids) {
    if (await cacheGet('playlist:' + id)) continue;
    try {
      const data = await request('/api/playlist/' + encodeURIComponent(id));
      const tracks = (data.tracks || []).filter((track) => track && (track.videoId || track.id));
      await cachePut('playlist:' + id, { id, title: data.title || '', tracks });
    } catch { /* a slow playlist must not block the rest */ }
  }
}

export function toggleLibrarySort() {
  L.sort = L.sort === 'az' ? 'default' : 'az';
  showToast(L.sort === 'az' ? 'Sorted A–Z' : 'Library order');
}
export function librarySorted(items) {
  const list = (items || []).slice();
  if (L.sort === 'az') list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
  return list;
}

export async function openPlaylist(id, title) {
  if (!id) return;
  if (S.drawer === 'playlist' && S.playlist && S.playlist.id === id && S.playlist.status !== 'error') return;
  const retrying = S.drawer === 'playlist' && S.playlist?.status === 'error';
  if (!retrying && (S.drawer === 'playlist' || S.drawer === 'artist' || S.drawer === 'album')) rememberDetail();
  S.playerOpen = false;
  S.drawer = 'playlist';
  if (isLocalPlaylist(id) || useCloud() || !S.token) {
    const own = localPlaylist(id);
    if (own) {
      S.playlist = {
        id, title: own.title || title || 'Playlist',
        tracks: own.tracks.map((track) => ({ ...track, videoId: track.videoId || track.id })),
        offline: false, owned: true, local: true, status: 'done',
      };
      return;
    }
  }
  S.playlist = { id, title: title || 'Playlist', tracks: [], offline: false, status: 'loading' };
  const cached = await cacheGet('playlist:' + id);
  if (cached && cached.tracks && cached.tracks.length && S.drawer === 'playlist' && S.playlist?.id === id) {
    S.playlist = { id, title: cached.title || S.playlist.title, tracks: cached.tracks, offline: false, status: 'done' };
  }
  try {
    const data = await request('/api/playlist/' + encodeURIComponent(id));
    const tracks = (data.tracks || []).filter((track) => track && (track.videoId || track.id));
    const next = { id, title: data.title || S.playlist?.title || 'Playlist', tracks, offline: false, status: 'done', owned: !!data.owned && id !== 'LM' && !String(id).startsWith('auto-') };
    await cachePut('playlist:' + id, { id, title: next.title, tracks });
    if (S.drawer === 'playlist' && S.playlist?.id === id) S.playlist = next;
  } catch {
    if (S.playlist?.id !== id) return;
    const saved = await idbGet('playlists', id);
    if (saved?.tracks?.length) {
      S.playlist = { id, title: saved.title || title || 'Saved playlist', tracks: saved.tracks, offline: true, status: 'done' };
      showToast('Saved copy — plays on this phone');
    } else if (!S.playlist.tracks || !S.playlist.tracks.length) {
      S.playlist = { ...S.playlist, status: 'error', reason: navigator.onLine === false ? 'offline' : 'network' };
    } else {
      if (navigator.onLine !== false) showToast('Showing the saved copy');
    }
  }
}

export async function openSavedPlaylist(id) {
  const saved = await idbGet('playlists', id);
  if (!saved) return;
  if (S.drawer === 'playlist' && S.playlist && S.playlist.id === id) return;
  if (S.drawer === 'playlist' || S.drawer === 'artist' || S.drawer === 'album') rememberDetail();
  S.playerOpen = false;
  S.drawer = 'playlist';
  S.playlist = { id, title: saved.title || 'Saved playlist', tracks: saved.tracks || [], offline: true, status: 'done' };
}
