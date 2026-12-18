// Phone playlist edits: the Add sheet (play next, queue, add to a playlist or
// make a new one) and reorder/remove inside an open playlist. Every write goes
// to the computer over the paired link, which saves it to YouTube Music.

import { S, request, send, showToast, cachePut } from './app.svelte.js';
import { L } from './library.svelte.js';
import { getItem, setItem } from './storage.js';

export const P = $state({
  membership: {},          // videoId -> { playlistId: true|false }
  busy: '',                // playlist id being saved, or 'new'
  loading: false,
});

const RECENT_KEY = 'myriddim.recentPlaylists';
const idOf = (t) => String((t && (t.videoId || t.id)) || '');
const isYouTube = (t) => !!t && (t.source || 'youtube') === 'youtube';

function readRecent() {
  try { return JSON.parse(getItem(RECENT_KEY) || '[]').filter((x) => typeof x === 'string'); }
  catch { return []; }
}
function rememberUse(id) {
  try { setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter((x) => x !== id)].slice(0, 12))); }
  catch { /* storage blocked */ }
}

/** Playlists you can add to, most recently used first. */
export function ownedPlaylists() {
  const recent = readRecent();
  const rank = (p) => { const i = recent.indexOf(p.id); return i < 0 ? 1e6 : i; };
  return (L.items || [])
    .filter((p) => p && p.id && p.owned && p.id !== 'LM' && !String(p.id).startsWith('auto-'))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map(({ p }) => p);
}

export function canEditPlaylists() { return !!S.token; }

/** Open the Add sheet for a song (the row's add button, or "Add to playlist" in the song menu). */
export async function openAddSheet(track) {
  if (!track) return;
  S.sheetTrack = track;
  S.sheet = 'add';
  if (!canEditPlaylists() || !isYouTube(track)) return;
  if (!L.items.length) {
    P.loading = true;
    try {
      const data = await request('/api/playlists');
      L.items = Array.isArray(data) ? data : (data.playlists || []);
    } catch { /* the sheet says the list could not load */ }
    finally { P.loading = false; }
  }
  const id = idOf(track);
  if (id && !P.membership[id]) {
    try {
      const data = await request('/api/playlist/membership?video_id=' + encodeURIComponent(id), { timeout: 30000 });
      P.membership = { ...P.membership, [id]: data.membership || {} };
    } catch { /* unknown: rows show a plain plus */ }
  }
}

export function inPlaylist(track, playlistId) {
  return !!P.membership[idOf(track)]?.[playlistId];
}

function setMember(track, playlistId, value) {
  const id = idOf(track);
  P.membership = { ...P.membership, [id]: { ...(P.membership[id] || {}), [playlistId]: value } };
}

function post(path, body) {
  return request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export function queueNext(track) {
  if (!track) return;
  S.queueAdded = [...S.queueAdded, idOf(track)];
  send('play_next', track, false);
  showToast('Plays next');
}
export function queueLast(track) {
  if (!track) return;
  S.queueAdded = [...S.queueAdded, idOf(track)];
  send('queue_track', track, false);
  showToast('Added to queue');
}

export async function togglePlaylist(track, playlist) {
  if (!track || P.busy) return;
  P.busy = playlist.id;
  const id = idOf(track);
  try {
    if (inPlaylist(track, playlist.id)) {
      await post('/api/playlist/remove-track', { playlist_id: playlist.id, video_id: id, set_video_id: track.setVideoId || undefined });
      setMember(track, playlist.id, false);
      dropCachedPlaylist(playlist.id);
      showToast(`Removed from ${playlist.title}`);
    } else {
      await post('/api/playlist/add-track', { playlist_id: playlist.id, video_id: id });
      setMember(track, playlist.id, true);
      rememberUse(playlist.id);
      dropCachedPlaylist(playlist.id);
      showToast(`Added to ${playlist.title}`);
    }
  } catch (error) {
    if (error && error.status === 409) { setMember(track, playlist.id, true); showToast(`Already in ${playlist.title}`); }
    else showToast((error && error.message && !/^Request failed/.test(error.message)) ? error.message : 'Could not save that. Is the computer on?');
  } finally { P.busy = ''; }
}

export async function createWithTrack(title, track) {
  const name = String(title || '').trim();
  if (!name || P.busy) return false;
  P.busy = 'new';
  try {
    const res = await post('/api/playlist/create', { title: name, description: '' });
    if (res && res.id && track) {
      try { await post('/api/playlist/add-track', { playlist_id: res.id, video_id: idOf(track) }); setMember(track, res.id, true); }
      catch { /* the playlist exists even if the first song failed */ }
    }
    if (res && res.id) {
      rememberUse(res.id);
      L.items = [{ id: res.id, title: name, count: track ? 1 : 0, thumbnail: track?.thumbnail || null, owned: true }, ...L.items];
    }
    showToast(track ? `Made ${name} with this song` : `Made ${name}`);
    return true;
  } catch {
    showToast('Could not make that playlist. Is the computer on?');
    return false;
  } finally { P.busy = ''; }
}

// The phone keeps a copy of each opened playlist; drop it after an edit
// elsewhere so the next open is fresh.
function dropCachedPlaylist(id) {
  if (S.playlist && S.playlist.id === id) return;   // the open view updates itself
  cachePut('playlist:' + id, null).catch(() => {});
}

// ---- inside an open playlist ----------------------------------------------------
const rowKey = (t) => String(t.setVideoId || t.videoId || t.id || '');
let chain = Promise.resolve();
function enqueue(job) { chain = chain.then(job, job); return chain; }

function setOpenTracks(id, tracks) {
  if (!S.playlist || S.playlist.id !== id) return;
  S.playlist = { ...S.playlist, tracks };
  cachePut('playlist:' + id, { id, title: S.playlist.title, tracks: $state.snapshot(tracks) }).catch(() => {});
}

/** Move the row at `from` to index `to` in the open playlist. */
export function moveInOpen(from, to) {
  const pl = S.playlist;
  if (!pl || !pl.owned || pl.offline) return;
  const list = [...pl.tracks];
  to = Math.max(0, Math.min(list.length - 1, to));
  if (from === to || from < 0 || from >= list.length) return;
  const before = [...list];
  const [t] = list.splice(from, 1);
  list.splice(to, 0, t);
  setOpenTracks(pl.id, list);
  const next = list[to + 1] || null;
  enqueue(async () => {
    try {
      await post('/api/playlist/move-track', {
        playlist_id: pl.id, video_id: idOf(t), set_video_id: t.setVideoId || undefined,
        before_video_id: next ? idOf(next) : undefined, before_set_video_id: next?.setVideoId || undefined,
      });
    } catch {
      setOpenTracks(pl.id, before);
      showToast('Could not move that song');
    }
  });
}

export function removeFromOpen(track) {
  const pl = S.playlist;
  if (!pl || !pl.owned || pl.offline) return;
  const before = [...pl.tracks];
  setOpenTracks(pl.id, before.filter((x) => rowKey(x) !== rowKey(track)));
  enqueue(async () => {
    try {
      await post('/api/playlist/remove-track', { playlist_id: pl.id, video_id: idOf(track), set_video_id: track.setVideoId || undefined });
      setMember(track, pl.id, false);
      showToast('Removed from playlist');
    } catch {
      setOpenTracks(pl.id, before);
      showToast('Could not remove that song');
    }
  });
}
