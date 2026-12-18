// Library and playlist views. Paints the last library at once from the phone's
// cache, then refreshes quietly; falls back to playlists saved on this phone.

import { S, request, showToast, cacheGet, cachePut, idbAll, idbGet } from './app.svelte.js';

export const L = $state({
  items: [],
  fromCache: false,
  filter: 'all',          // all | playlists | albums | downloaded | recaps
  sort: 'default',        // default | az
  status: 'idle',         // idle | loading | done | error
  saved: [],              // playlists saved on this phone
});

export async function loadLibrary() {
  L.status = L.items.length ? 'done' : 'loading';
  const cached = await cacheGet('playlists');
  if (cached && cached.length) { L.items = cached; L.fromCache = true; L.status = 'done'; }
  L.saved = await idbAll('playlists').catch(() => []);
  try {
    const data = await request('/api/playlists');
    const items = Array.isArray(data) ? data : (data.playlists || []);
    await cachePut('playlists', items);
    L.items = items; L.fromCache = false; L.status = 'done';
    warmPlaylistCache(items);
  } catch {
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
  S.playerOpen = false;
  S.drawer = 'playlist';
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
      S.playlist = { ...S.playlist, status: 'error' };
    } else showToast('Showing the saved copy');
  }
}

export async function openSavedPlaylist(id) {
  const saved = await idbGet('playlists', id);
  if (!saved) return;
  S.playerOpen = false;
  S.drawer = 'playlist';
  S.playlist = { id, title: saved.title || 'Saved playlist', tracks: saved.tracks || [], offline: true, status: 'done' };
}
