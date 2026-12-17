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

export async function addTrackToPlaylist(track, playlist) {
  try {
    await api.playlistAddTrack(playlist.id, track.videoId);
    setMembership(track.videoId, playlist.id, true);
    bumpCount(playlist.id, 1);
    toast(`Added to “${playlist.title}”`);
    return true;
  } catch (err) {
    toast(err?.message || 'Couldn’t add that song.');
    return false;
  }
}

export async function removeTrackFromPlaylist(track, playlist) {
  try {
    await api.playlistRemoveTrack(playlist.id, track.videoId);
    setMembership(track.videoId, playlist.id, false);
    bumpCount(playlist.id, -1);
    toast(`Removed from “${playlist.title}”`);
    return true;
  } catch (err) {
    toast(err?.message || 'Couldn’t remove that song.');
    return false;
  }
}

export async function toggleTrackInPlaylist(track, playlist) {
  if (inPlaylist(track.videoId, playlist.id)) return removeTrackFromPlaylist(track, playlist);
  return addTrackToPlaylist(track, playlist);
}

/** Submenu items for the track context menu's "Add to playlist". */
export function playlistSubmenuItems(track) {
  ensureMembership(track.videoId);
  const owned = ownedPlaylists();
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
