// Thin client for the Flask backend (backend/app.py). No routes are invented
// here: every path below exists in app.py.
//
// Dev: Vite (5193) proxies /api and /media to Flask (5178), so requests are
// same-origin. Packaged (Tauri): the page origin is tauri.localhost, which the
// backend's CORS list allows, so we call 127.0.0.1:5178 directly.

import { engineLost, engineReached } from './stores/connection.svelte.js';

const isTauri = typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window);
// In `tauri dev` the page is served by Vite (127.0.0.1:5193), whose proxy reaches the
// backend same-origin; calling 5178 directly from there is blocked by the backend's CORS list.
export const API_BASE = isTauri && !import.meta.env.DEV ? `http://127.0.0.1:${import.meta.env.VITE_BACKEND_PORT || 5178}` : '';

/** Absolute URL for a backend path (audio proxy URLs come back relative). */
export function apiUrl(path) {
  if (!path) return path;
  if (/^https?:/i.test(path)) return path;
  return API_BASE + path;
}

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function request(method, path, opts = {}) {
  // Reads get one more try after a rate limit (honouring retry_after) or an
  // answer the backend marks retryable (a provider hiccup), so a single blip
  // never shows up as "search is broken".
  try {
    return await requestOnce(method, path, opts);
  } catch (err) {
    const retryable = err instanceof ApiError && (err.status === 429 || (err.status >= 502 && err.body?.retryable));
    if (method !== 'GET' || opts.retry === false || !retryable || opts.signal?.aborted) throw err;
    const wait = err.status === 429 ? Math.min(6000, Math.max(700, (Number(err.body?.retry_after) || 1.5) * 1000)) : 900;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, wait);
      opts.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(opts.signal.reason); }, { once: true });
    });
    return await requestOnce(method, path, opts);
  }
}

async function requestOnce(method, path, { body, query, signal, timeout = 20000 } = {}) {
  const url = new URL(apiUrl(path), window.location.href);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new DOMException('Timed out', 'TimeoutError')), timeout);
  signal?.addEventListener('abort', () => ctl.abort(signal.reason), { once: true });
  let res;
  try {
    res = await fetch(url, {
      method,
      signal: ctl.signal,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err?.name === 'AbortError' && signal?.aborted) throw err;
    // A refused connection (not a slow answer) means the engine has stopped.
    if (!(ctl.signal.aborted)) engineLost();
    throw new ApiError('Riddim can’t reach its engine. It may still be starting.', 0, null);
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  const text = await res.text();
  // Dev only: Vite's proxy answers an empty 5xx when Flask is not running.
  if (import.meta.env.DEV && res.status >= 500 && !text) engineLost(); else engineReached();
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) throw new ApiError(friendly(res.status, data), res.status, data);
  return data;
}

// Raw provider errors (Errno, tracebacks) never reach the screen.
function friendly(status, data) {
  if (status === 401 || status === 403) return 'That needs you to be signed in.';
  if (status === 410) return 'That song isn’t available any more.';
  if (status === 429) return 'Slow down a moment, then try again.';
  const msg = typeof data?.error === 'string' ? data.error : '';
  if (msg && msg.length < 140 && !/errno|traceback|exception|\(\[|Error:/i.test(msg)) return msg;
  return 'Something went wrong. Try again.';
}

export const get = (path, query, opts) => request('GET', path, { ...opts, query });
export const post = (path, body = {}, opts) => request('POST', path, { ...opts, body });
export const del = (path, opts) => request('DELETE', path, opts);

// ---- endpoints used by Stage 1 -------------------------------------------
export const api = {
  health: () => get('/api/health', null, { timeout: 4000 }),
  account: () => get('/api/account'),
  chromeStart: () => post('/api/auth/chrome/start'),
  chromeStatus: () => get('/api/auth/chrome/status', null, { timeout: 5000 }),
  chromeCancel: () => post('/api/auth/chrome/cancel'),
  logout: () => post('/api/auth/logout'),

  search: (q, filter, signal) => get('/api/search', { q, filter }, { signal, timeout: 25000 }),
  soundcloudSearch: (q, signal) => get('/api/soundcloud/search', { q }, { signal, timeout: 25000 }),

  stream: (id, signal) => get(`/api/stream/${encodeURIComponent(id)}`, null, { signal, timeout: 45000 }),
  warm: (ids) => post('/api/stream/warm', { ids }, { timeout: 5000 }),
  rate: (videoId, rating) => post('/api/track/rate', { video_id: videoId, rating }),
  listen: (payload) => post('/api/track/listen', payload),
  listenProgress: (payload) => post('/api/track/listen/progress', payload),
  wrapped: (period = 'week', offset = 0) => get('/api/stats/wrapped', { period, offset }),
  getPalette: (videoId) => get(`/api/palette/${encodeURIComponent(videoId)}`),
  savePalette: (videoId, palette) => post(`/api/palette/${encodeURIComponent(videoId)}`, palette),
  liked: () => get('/api/liked'),
  settings: () => get('/api/settings'),

  // ---- Stage 2 endpoints ---------------------------------------------------
  homeQuickPicks: () => get('/api/home/quick-picks'),
  homeShelves: (page = 0) => get('/api/home/shelves', { page }),
  ytmFeed: () => get('/api/ytm/feed', null, { timeout: 30000 }),
  recentHistory: () => get('/api/stats/recent-history'),
  forgottenGems: () => get('/api/stats/forgotten-gems'),
  smartMix: () => get('/api/recommendations/smart-mix'),
  discover: (seedTrackId) => get('/api/recommendations/discover', { seed_track_id: seedTrackId }),
  mix: (videoId) => get(`/api/mix/${encodeURIComponent(videoId)}`),
  // Endless Home feed: a few sections per page (YouTube Music shelves, mixes, songs).
  homeFeed: (page = 0, signal) => get('/api/home/feed', { page }, { signal, timeout: 45000 }),
  // Combine 2 to 5 artists into one round-robin mix.
  compileMix: (artists) => post('/api/mix/compile', { artists }, { timeout: 60000 }),
  genreMix: (genre) => get('/api/home/recommendations', { genre }, { timeout: 45000 }),
  discoverArtists: () => get('/api/discover/artists', null, { timeout: 30000 }),
  favoriteArtists: () => get('/api/artists/favorites'),
  toggleFavoriteArtist: (artist) => post('/api/artists/favorite', {
    id: artist.id, name: artist.name, thumbnail: artist.thumbnail || '',
  }),
  playlists: () => get('/api/playlists'),
  recentPlaylists: () => get('/api/playlists/recent'),
  playlist: (id) => get(`/api/playlist/${encodeURIComponent(id)}`),
  album: (id) => get(`/api/album/${encodeURIComponent(id)}`),
  albumResolve: (title, artist) => get('/api/album/resolve', { title, artist }),
  artist: (id) => get(`/api/artist/${encodeURIComponent(id)}`),
  artistResolve: (q) => get('/api/artist/resolve', { q }),
  libraryFavorites: () => get('/api/library/favorites'),
  toggleFavorite: (item) => post('/api/library/favorites/toggle', item),
  playlistCreate: (title, description) => post('/api/playlist/create', { title, description }),
  playlistDelete: (playlistId) => post('/api/playlist/delete', { playlist_id: playlistId }),
  playlistEdit: (playlistId, title, description) => post('/api/playlist/edit', { playlist_id: playlistId, title, description }),
  playlistAddTrack: (playlistId, videoId, allowDuplicate = false) =>
    post('/api/playlist/add-track', { playlist_id: playlistId, video_id: videoId, allow_duplicate: allowDuplicate }),
  playlistRemoveTrack: (playlistId, videoId, setVideoId) =>
    post('/api/playlist/remove-track', { playlist_id: playlistId, video_id: videoId, set_video_id: setVideoId || undefined }),
  // Move one row before another (by setVideoId), or to the end when `before` is null.
  playlistMoveTrack: (playlistId, track, before) => post('/api/playlist/move-track', {
    playlist_id: playlistId,
    video_id: track.videoId, set_video_id: track.setVideoId || undefined,
    before_video_id: before?.videoId || undefined, before_set_video_id: before?.setVideoId || undefined,
  }),
  playlistMembership: (videoId) => get('/api/playlist/membership', { video_id: videoId }, { timeout: 30000 }),
  downloadsList: () => get('/api/downloads/list'),
};
