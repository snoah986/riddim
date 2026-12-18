// Library state shared by the sidebar, Home, Library and playlist pages:
// playlists, favourite artists, playlist membership and playlist dialogs.
import { api } from '../api.js';
import { toast, go, ui } from './ui.svelte.js';
import { session } from './session.svelte.js';

export const library = $state({
  playlists: [],
  playlistsLoading: false,
  playlistsLoaded: false,
  favoriteArtists: [],
  membership: {},          // videoId -> { playlistId: boolean }
  favoriteAlbums: [],      // album ids known to be favourited this session
});

let playlistsSeq = 0;

export async function loadPlaylists() {
  if (!session.authenticated) {
    library.playlists = [];
    library.playlistsLoaded = true;
    library.playlistsLoading = false;
    return;
  }
  const seq = ++playlistsSeq;
  library.playlistsLoading = true;
  try {
    const res = await api.playlists();
    if (seq !== playlistsSeq) return;
    const list = Array.isArray(res) ? res : (res?.playlists || []);
    library.playlists = list
      .filter((p) => p && (p.id || p.playlistId))
      .map((p) => ({
        id: p.id || p.playlistId,
        title: p.title || 'Untitled playlist',
        count: Number(p.count) || 0,
        thumbnail: p.thumbnail || null,
        owned: !!p.owned,
        auto: !!p.auto,
      }));
  } catch {
    if (seq === playlistsSeq && !library.playlistsLoaded) library.playlists = [];
  } finally {
    if (seq === playlistsSeq) {
      library.playlistsLoading = false;
      library.playlistsLoaded = true;
    }
  }
}

export function ownedPlaylists() {
  return library.playlists.filter((p) => p && p.owned && !p.auto);
}

export async function loadFavoriteArtists() {
  if (!session.authenticated) { library.favoriteArtists = []; return; }
  try {
    const res = await api.favoriteArtists();
    library.favoriteArtists = (res?.artists || []).filter((a) => a && a.id && a.name);
  } catch { /* keep the last known list */ }
}

export function isFavoriteArtist(artist) {
  if (!artist) return false;
  const id = artist.id || '';
  const name = (artist.name || '').toLowerCase();
  return library.favoriteArtists.some((a) => (id && a.id === id) || (name && a.name?.toLowerCase() === name));
}

export async function toggleFavoriteArtist(artist) {
  if (!artist?.id || !artist?.name) return false;
  const payload = { id: artist.id, name: artist.name, thumbnail: artist.thumbnail || '' };
  try {
    const res = await api.toggleFavoriteArtist(payload);
    const fav = !!res?.favorited;
    if (fav) {
      library.favoriteArtists = [
        { id: payload.id, name: payload.name, thumbnail: payload.thumbnail || null },
        ...library.favoriteArtists.filter((a) => a.id !== payload.id),
      ];
    } else {
      library.favoriteArtists = library.favoriteArtists.filter((a) => a.id !== payload.id && a.name?.toLowerCase() !== payload.name.toLowerCase());
    }
    toast(fav ? `${payload.name} added to favourite artists` : `${payload.name} removed from favourite artists`);
    return fav;
  } catch (err) {
    toast(err?.message || 'Couldn’t update your favourite artists.');
    return isFavoriteArtist(artist);
  }
}

export function isFavoriteAlbum(id) {
  return !!id && library.favoriteAlbums.includes(id);
}

export async function toggleFavoriteAlbum(album) {
  if (!album?.id) return false;
  const payload = {
    type: 'album', albumId: album.id, id: album.id,
    title: album.title || '', artist: album.artist || '', thumbnail: album.thumbnail || '',
  };
  try {
    const res = await api.toggleFavorite(payload);
    const fav = !!res?.favorited;
    library.favoriteAlbums = fav
      ? [...library.favoriteAlbums.filter((x) => x !== album.id), album.id]
      : library.favoriteAlbums.filter((x) => x !== album.id);
    toast(fav ? 'Added to your favourites' : 'Removed from your favourites');
    return fav;
  } catch (err) {
    toast(err?.message || 'Couldn’t update your favourites.');
    return isFavoriteAlbum(album.id);
  }
}

// ---- playlist membership ----------------------------------------------------
const membershipPending = new Set();

export async function ensureMembership(videoId) {
  if (!videoId || !session.authenticated) return;
  if (library.membership[videoId] || membershipPending.has(videoId)) return;
  membershipPending.add(videoId);
  try {
    const res = await api.playlistMembership(videoId);
    library.membership = { ...library.membership, [videoId]: res?.membership || {} };
  } catch { /* leave unknown: the picker still lets the user add */ }
  finally { membershipPending.delete(videoId); }
}

export function inPlaylist(videoId, playlistId) {
  return !!library.membership[videoId]?.[playlistId];
}

function setMembership(videoId, playlistId, value) {
  const map = { ...(library.membership[videoId] || {}), [playlistId]: value };
  library.membership = { ...library.membership, [videoId]: map };
}

function bumpCount(playlistId, delta) {
  library.playlists = library.playlists.map((p) =>
    p.id === playlistId ? { ...p, count: Math.max(0, (Number(p.count) || 0) + delta) } : p);
}

export async function addTrackToPlaylist(track, playlist, { allowDuplicate = false } = {}) {
  try {
    await api.playlistAddTrack(playlist.id, track.videoId, allowDuplicate);
    setMembership(track.videoId, playlist.id, true);
    bumpCount(playlist.id, 1);
    rememberPlaylistUse(playlist.id);
    toast(`Added to “${playlist.title}”`, {
      action: 'Undo', onAction: () => removeTrackFromPlaylist(track, playlist, { quiet: true }),
    });
    return true;
  } catch (err) {
    if (err?.body?.duplicate) {
      setMembership(track.videoId, playlist.id, true);
      toast(`Already in “${playlist.title}”`, {
        action: 'Add again', onAction: () => addTrackToPlaylist(track, playlist, { allowDuplicate: true }),
      });
      return false;
    }
    toast(err?.message || 'Couldn’t add that song.');
    return false;
  }
}

export async function removeTrackFromPlaylist(track, playlist, { quiet = false } = {}) {
  try {
    await api.playlistRemoveTrack(playlist.id, track.videoId, track.setVideoId);
    setMembership(track.videoId, playlist.id, false);
    bumpCount(playlist.id, -1);
    if (!quiet) toast(`Removed from “${playlist.title}”`);
    return true;
  } catch (err) {
    toast(err?.message || 'Couldn’t remove that song.');
    return false;
  }
}

/** Move `track` to just before `before` (null = to the end) in an owned playlist. */
export async function moveTrackInPlaylist(playlistId, track, before) {
  try {
    await api.playlistMoveTrack(playlistId, track, before);
    return true;
  } catch (err) {
    toast(err?.message || 'Couldn’t move that song.');
    return false;
  }
}

// Recently used playlists float to the top of the quick-add picker.
const RECENT_KEY = 'riddim.recentPlaylists';
function readRecent() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((x) => typeof x === 'string'); }
  catch { return []; }
}
export function rememberPlaylistUse(id) {
  if (!id) return;
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter((x) => x !== id)].slice(0, 12))); }
  catch { /* storage full or blocked */ }
}
/** Owned playlists, most recently added-to first, then library order. */
export function pickerPlaylists() {
  const recent = readRecent();
  const rank = (p) => { const i = recent.indexOf(p.id); return i < 0 ? 1e6 : i; };
  return ownedPlaylists()
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map(({ p }) => p);
}

/** Create a playlist straight from the quick-add picker and put the song in it. */
export async function createPlaylistWithTrack(title, track) {
  const name = (title || '').trim();
  if (!name) return null;
  try {
    const res = await api.playlistCreate(name, '');
    const id = res?.id;
    if (id && track) {
      try { await api.playlistAddTrack(id, track.videoId); setMembership(track.videoId, id, true); }
      catch { /* the playlist exists even if the first song failed */ }
    }
    rememberPlaylistUse(id);
    await loadPlaylists();
    toast(track ? `Created “${name}” and added the song` : `Created “${name}”`);
    return id;
  } catch (err) {
    toast(err?.message || 'Couldn’t create that playlist.');
    return null;
  }
}

export async function toggleTrackInPlaylist(track, playlist) {
  if (inPlaylist(track.videoId, playlist.id)) return removeTrackFromPlaylist(track, playlist);
  return addTrackToPlaylist(track, playlist);
}

/** Submenu items for the track context menu's "Add to playlist". */
export function playlistSubmenuItems(track) {
  ensureMembership(track.videoId);
  const owned = pickerPlaylists();
  const items = owned.map((p) => ({
    label: p.title,
    icon: inPlaylist(track.videoId, p.id) ? 'check' : 'plus',
    run: () => toggleTrackInPlaylist(track, p),
  }));
  if (items.length) items.push({ divider: true });
  items.push({ label: 'New playlist…', icon: 'plus', run: () => openCreatePlaylist(track) });
  return items;
}

/** Play a playlist (or Liked Music) by id. Returns the tracks played. */
export async function fetchPlaylistTracks(id) {
  const res = id === 'LM' ? await api.liked() : await api.playlist(id);
  return {
    title: res?.title || '',
    tracks: (res?.tracks || []).map((t) => t).filter((t) => t && (t.videoId || t.id)),
  };
}

// ---- playlist dialogs -------------------------------------------------------
export const playlistDialog = $state({
  open: false,
  mode: 'create',          // create | rename | delete
  playlist: null,
  track: null,
  busy: false,
  error: '',
});

export function openCreatePlaylist(track = null) {
  if (!session.authenticated) { toast('Connect YouTube to create playlists.'); return; }
  Object.assign(playlistDialog, { open: true, mode: 'create', playlist: null, track: track || null, busy: false, error: '' });
}

export function openRenamePlaylist(playlist) {
  if (!playlist?.owned) return;
  Object.assign(playlistDialog, { open: true, mode: 'rename', playlist, track: null, busy: false, error: '' });
}

export function openDeletePlaylist(playlist) {
  if (!playlist?.owned) return;
  Object.assign(playlistDialog, { open: true, mode: 'delete', playlist, track: null, busy: false, error: '' });
}

export function closePlaylistDialog() {
  playlistDialog.open = false;
  playlistDialog.busy = false;
  playlistDialog.error = '';
}

export async function createPlaylist(title, description, track = null) {
  playlistDialog.busy = true;
  playlistDialog.error = '';
  try {
    const res = await api.playlistCreate(title, description);
    const id = res?.id;
    if (track && id) {
      try {
        await api.playlistAddTrack(id, track.videoId);
        setMembership(track.videoId, id, true);
      } catch { /* the playlist exists even if the first song failed */ }
    }
    await loadPlaylists();
    playlistDialog.open = false;
    playlistDialog.busy = false;
    toast(track ? `Created “${title}” and added the song` : `Created “${title}”`);
    return id;
  } catch (err) {
    playlistDialog.error = err?.message || 'Couldn’t create that playlist. Try again.';
    playlistDialog.busy = false;
    return null;
  }
}

export async function renamePlaylist(playlistId, title, description) {
  playlistDialog.busy = true;
  playlistDialog.error = '';
  try {
    await api.playlistEdit(playlistId, title, description);
    await loadPlaylists();
    playlistDialog.open = false;
    playlistDialog.busy = false;
    toast(`Renamed to “${title}”`);
    return true;
  } catch (err) {
    playlistDialog.error = err?.message || 'Couldn’t rename that playlist. Try again.';
    playlistDialog.busy = false;
    return false;
  }
}

export async function deletePlaylist(playlist) {
  if (!playlist?.id) return false;
  playlistDialog.busy = true;
  playlistDialog.error = '';
  try {
    await api.playlistDelete(playlist.id);
    await loadPlaylists();
    playlistDialog.open = false;
    playlistDialog.busy = false;
    if (ui.route.name === 'playlist' && ui.route.params.id === playlist.id) go('library');
    toast(`Deleted “${playlist.title}”`);
    return true;
  } catch (err) {
    playlistDialog.error = err?.message || 'Couldn’t delete that playlist. Try again.';
    playlistDialog.busy = false;
    return false;
  }
}

// ---- quick-add picker (hover overlay on every song) -------------------------
export const picker = $state({ open: false, track: null, x: 0, y: 0, anchor: null });

/** Open the quick-add picker under the button that was clicked. */
export function openPlaylistPicker(event, track) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  if (!track) return;
  const r = event?.currentTarget?.getBoundingClientRect?.();
  picker.track = track;
  picker.anchor = r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
  picker.x = r ? r.right : (event?.clientX || window.innerWidth / 2);
  picker.y = r ? r.bottom + 6 : (event?.clientY || window.innerHeight / 2);
  picker.open = true;
  if (session.authenticated) {
    if (!library.playlistsLoaded) loadPlaylists();
    ensureMembership(track.videoId);
  }
}
export function closePlaylistPicker() { picker.open = false; }
