// Phone Home: the endless feed (GET /api/home/feed?page=N), mix cards built on
// tap, "Combine artists" blends and the "Jump back in" row. Needs a paired
// player: a published host on its own has none of these routes.

import { S, request, playList, send, showToast } from './app.svelte.js';
import { readStore, writeStore } from './storage.js';
import { mixRequest, appendSections } from '../../lib/mixes.js';

export const F = $state({ sections: [], page: 0, hasMore: true, loading: false, failed: false, busy: null, blends: readStore('myriddim.blends') || [] });
let generation = 0;
let waitUntil = 0;

export function resetFeed() {
  generation += 1;
  Object.assign(F, { sections: [], page: 0, hasMore: true, loading: false, failed: false });
}

export async function loadMoreFeed() {
  if (!S.token || F.loading || !F.hasMore || F.failed || Date.now() < waitUntil) return false;
  const gen = generation;
  F.loading = true;
  try {
    const res = await request('/api/home/feed?page=' + F.page, { timeout: 45000 });
    if (gen !== generation) return false;
    F.sections = appendSections(F.sections, res.sections || []);
    F.hasMore = !!res.has_more;
    F.page += 1;
    return true;
  } catch (error) {
    if (gen !== generation) return false;
    if (error && error.status === 429) waitUntil = Date.now() + 8000;
    else F.failed = true;
    return false;
  } finally {
    if (gen === generation) F.loading = false;
  }
}

export function retryFeed() { F.failed = false; loadMoreFeed(); }

function uniqueTracks(list) {
  const seen = new Set();
  return (list || []).filter((t) => {
    const id = t && (t.videoId || t.id);
    return id && t.title && !seen.has(id) && seen.add(id);
  }).map((t) => ({ ...t, videoId: t.videoId || t.id }));
}

/** Play a list on the chosen target; on the computer the rest goes into its queue. */
export function playTracks(tracks, index = 0) {
  if (!tracks.length) return;
  playList(tracks, index);
  if (S.playTarget !== 'phone') tracks.slice(index + 1, index + 20).forEach((t) => send('queue_track', t, false, true));
}

const mixCache = new Map();
export async function playMix(card) {
  if (F.busy) return false;
  F.busy = card.id;
  try {
    let tracks = mixCache.get(card.id);
    if (!tracks) {
      const req = mixRequest(card);
      const res = await request(req.path, req.method === 'POST'
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req.body), timeout: 60000 }
        : { timeout: 45000 });
      tracks = uniqueTracks(res.tracks);
      if (!tracks.length) throw Object.assign(Error('empty'), { status: 422 });
      mixCache.set(card.id, tracks);
    }
    playTracks(tracks, 0);
    return true;
  } catch (error) {
    showToast(error && error.status === 422 ? 'Couldn’t find songs for that mix. Try another.'
      : error && error.status === 429 ? 'Slow down a moment, then try again.'
      : 'Couldn’t start that mix');
    return false;
  } finally { F.busy = null; }
}

export function blendCard(artists) {
  const names = artists.map((a) => (typeof a === 'string' ? a : a.name)).filter(Boolean);
  return {
    id: 'blend:' + names.map((n) => n.toLowerCase()).sort().join('|'),
    type: 'artists', artists: names,
    title: names.length > 2 ? `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}` : names.join(' + '),
    subtitle: 'Your blend',
    thumbnail: (artists.find((a) => a && a.thumbnail) || {}).thumbnail || null,
  };
}

export function rememberBlend(card) {
  F.blends = [card, ...F.blends.filter((b) => b.id !== card.id)].slice(0, 12);
  writeStore('myriddim.blends', F.blends);
}
export function forgetBlend(id) {
  F.blends = F.blends.filter((b) => b.id !== id);
  writeStore('myriddim.blends', F.blends);
}

export async function suggestedArtists() {
  const res = await request('/api/discover/artists', { timeout: 30000 });
  return (res.artists || []).filter((a) => a && a.name);
}

export async function findArtists(query) {
  const res = await request('/api/search?q=' + encodeURIComponent(query) + '&filter=artists');
  return (res.results || []).filter((r) => r.type === 'artist' && r.title)
    .slice(0, 6).map((r) => ({ id: r.id || null, name: r.title, thumbnail: r.thumbnail || null }));
}

/** "Jump back in": recent playlists, then recently played songs. */
export async function jumpBackIn() {
  const [hist, lists] = await Promise.allSettled([request('/api/stats/recent-history'), request('/api/playlists/recent')]);
  return {
    playlists: lists.status === 'fulfilled' ? (lists.value.playlists || []).filter((p) => p && p.id && p.title) : [],
    tracks: hist.status === 'fulfilled' ? uniqueTracks(hist.value.tracks).slice(0, 20) : [],
  };
}
