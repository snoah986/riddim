// Phone playlist edits: the Add sheet (play next, queue, add to a playlist or
// make a new one) and reorder/remove inside an open playlist. On the phone
// itself playlists are kept on this device, so the app works with no computer.
// When paired to the computer, YouTube Music playlists are saved there too.

import { S, request, send, showToast, cachePut, useCloud, queueLocal, accountActive } from './app.svelte.js';
import { L, localPlaylists, localSummaries, createLocalPlaylist, addToLocalPlaylist, removeFromLocalPlaylist, moveInLocalPlaylist, isLocalPlaylist } from './library.svelte.js';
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

export function canEditPlaylists() { return true; }
const localOnly = () => (useCloud() || !S.token) && !accountActive();

function localMembership(trackId) {
  const map = {};
  for (const pl of localPlaylists()) {
    map[pl.id] = pl.tracks.some((item) => idOf(item) === trackId);
  }
  return map;
}

/** Open the Add sheet for a song (the row's add button, or "Add to playlist" in the song menu). */
export async function openAddSheet(track) {
  if (!track) return;
  S.sheetTrack = track;
  S.sheet = 'add';
  const id = idOf(track);
  const yt = isYouTube(track);
  if (localOnly()) {
    L.items = localSummaries();
    if (id) P.membership = { ...P.membership, [id]: localMembership(id) };
    return;
  }
  const hasRemote = () => L.items.some((p) => p && p.owned && !p.local && p.id !== 'LM');
  if (!L.items.length || (accountActive() && !hasRemote())) {
    P.loading = true;
    try {
      const data = await request('/api/playlists');
      const remote = Array.isArray(data) ? data : (data.playlists || []);
      L.items = [...localSummaries(), ...remote];
    } catch { /* the sheet says the list could not load */ }
    finally { P.loading = false; }
  }
  if (id && !P.membership[id]) {
    const own = localMembership(id);
    try {
      const query = '/api/playlist/membership?video_id=' + encodeURIComponent(id) + (yt ? '' : '&source=soundcloud');
      const data = await request(query, { timeout: 30000 });
      P.membership = { ...P.membership, [id]: { ...own, ...(data.membership || {}) } };
    } catch { P.membership = { ...P.membership, [id]: own }; }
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
  if (S.playTarget === 'phone' || localOnly()) queueLocal(track, true);
  else send('play_next', track, false);
  showToast('Plays next');
}
export function queueLast(track) {
  if (!track) return;
  S.queueAdded = [...S.queueAdded, idOf(track)];
  if (S.playTarget === 'phone' || localOnly()) queueLocal(track, false);
  else send('queue_track', track, false);
  showToast('Added to queue');
}

export async function togglePlaylist(track, playlist) {
  if (!track || P.busy || !playlist) return;
  if (!isYouTube(track) && !localOnly() && !accountActive() && !isLocalPlaylist(playlist.id)) {
    showToast('SoundCloud songs can go in playlists on this phone.');
    return;
  }
  P.busy = playlist.id;
  const id = idOf(track);
  const had = inPlaylist(track, playlist.id);
  try {
    if (isLocalPlaylist(playlist.id) || localOnly()) {
      if (had) {
        removeFromLocalPlaylist(playlist.id, id);
        setMember(track, playlist.id, false);
        dropCachedPlaylist(playlist.id);
        showToast(`Removed from ${playlist.title}`);
      } else {
        if (!addToLocalPlaylist(playlist.id, track)) showToast(`Already in ${playlist.title}`);
        else showToast(`Added to ${playlist.title}`);
        setMember(track, playlist.id, true);
        rememberUse(playlist.id);
        dropCachedPlaylist(playlist.id);
      }
      if (localOnly()) L.items = localSummaries();
      else {
        L.items = L.items.map((p) => (p.id === playlist.id
          ? { ...p, count: Math.max(0, (Number(p.count) || 0) + (had ? -1 : 1)) } : p));
      }
      return;
    }
    const extra = !isYouTube(track);
    if (had) {
      const body = extra
        ? { playlist_id: playlist.id, video_id: id, source: 'soundcloud' }
        : { playlist_id: playlist.id, video_id: id, set_video_id: track.setVideoId || undefined };
      await post('/api/playlist/remove-track', body);
      setMember(track, playlist.id, false);
      dropCachedPlaylist(playlist.id);
      if (extra) L.items = L.items.map((p) => (p.id === playlist.id ? { ...p, count: Math.max(0, (Number(p.count) || 0) - 1) } : p));
      showToast(`Removed from ${playlist.title}`);
    } else {
      const body = extra
        ? { playlist_id: playlist.id, video_id: id, source: 'soundcloud', track }
        : { playlist_id: playlist.id, video_id: id };
      await post('/api/playlist/add-track', body);
      setMember(track, playlist.id, true);
      rememberUse(playlist.id);
      dropCachedPlaylist(playlist.id);
      if (extra) L.items = L.items.map((p) => (p.id === playlist.id ? { ...p, count: (Number(p.count) || 0) + 1 } : p));
      showToast(extra ? `Added to ${playlist.title} · Riddim only` : `Added to ${playlist.title}`);
    }
  } catch (error) {
    if (error && error.status === 409) { setMember(track, playlist.id, true); showToast(`Already in ${playlist.title}`); }
    else showToast((error && error.message && !/^Request failed/.test(error.message)) ? error.message : 'Could not save that. Try again.');
  } finally { P.busy = ''; }
}

export async function createWithTrack(title, track) {
  const name = String(title || '').trim();
  if (!name || P.busy) return false;
  P.busy = 'new';
  try {
    if (localOnly()) {
      const made = createLocalPlaylist(name, track);
      rememberUse(made.id);
      if (track) setMember(track, made.id, true);
      L.items = localSummaries();
      showToast(track ? `Made ${name} with this song` : `Made ${name}`);
      return true;
    }
    const res = await post('/api/playlist/create', { title: name, description: '' });
    if (res && res.id && track) {
      try {
        const body = isYouTube(track)
          ? { playlist_id: res.id, video_id: idOf(track) }
          : { playlist_id: res.id, video_id: idOf(track), source: 'soundcloud', track };
        await post('/api/playlist/add-track', body);
        setMember(track, res.id, true);
      } catch { /* the playlist exists even if the first song failed */ }
    }
    if (res && res.id) {
      rememberUse(res.id);
      L.items = [{ id: res.id, title: name, count: track ? 1 : 0, thumbnail: track?.thumbnail || null, owned: true }, ...L.items];
    }
    showToast(track ? `Made ${name} with this song` : `Made ${name}`);
    return true;
  } catch {
    showToast('Could not make that playlist. Try again.');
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
  if (isLocalPlaylist(pl.id) || localOnly()) {
    if (!moveInLocalPlaylist(pl.id, from, to)) setOpenTracks(pl.id, before);
    return;
  }
  const extra = !isYouTube(t);
  const nextSame = list.slice(to + 1).find((item) => item && isYouTube(item) === !extra) || null;
  enqueue(async () => {
    try {
      const body = extra
        ? { playlist_id: pl.id, video_id: idOf(t), source: 'soundcloud', before_video_id: nextSame ? idOf(nextSame) : undefined }
        : { playlist_id: pl.id, video_id: idOf(t), set_video_id: t.setVideoId || undefined,
            before_video_id: nextSame ? idOf(nextSame) : undefined, before_set_video_id: nextSame?.setVideoId || undefined };
      await post('/api/playlist/move-track', body);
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
  if (isLocalPlaylist(pl.id) || localOnly()) {
    removeFromLocalPlaylist(pl.id, idOf(track));
    setMember(track, pl.id, false);
    if (localOnly()) L.items = localSummaries();
    showToast('Removed from playlist');
    return;
  }
  enqueue(async () => {
    try {
      const body = isYouTube(track)
        ? { playlist_id: pl.id, video_id: idOf(track), set_video_id: track.setVideoId || undefined }
        : { playlist_id: pl.id, video_id: idOf(track), source: 'soundcloud' };
      await post('/api/playlist/remove-track', body);
      setMember(track, pl.id, false);
      if (!isYouTube(track)) L.items = L.items.map((p) => (p.id === pl.id ? { ...p, count: Math.max(0, (Number(p.count) || 0) - 1) } : p));
      showToast('Removed from playlist');
    } catch {
      setOpenTracks(pl.id, before);
      showToast('Could not remove that song');
    }
  });
}
