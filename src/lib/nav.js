// Route helpers for the browse pages (album, playlist, artist).
import { go } from './stores/ui.svelte.js';

/** YouTube Music album browse IDs start with MPRE. */
export function isAlbumId(id) {
  return typeof id === 'string' && /^MPRE[A-Za-z0-9_-]{4,}$/.test(id);
}

/** Channel/album browse IDs are base64url-ish and at least 10 characters. */
export function isBrowseId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{10,80}$/.test(id);
}

export function openPlaylist(id) {
  if (id) go('playlist', { id: String(id) });
}

/** Open an album by browse id, or resolve it from its title and artist. */
export function openAlbum({ id, title, artist } = {}) {
  if (isAlbumId(id)) { go('album', { id }); return; }
  if (title) { go('album', { title, artist: artist || '' }); return; }
  if (id) go('album', { id: String(id) });
}

/** Open an artist by channel id, or resolve it from the artist name. */
export function openArtist({ id, name } = {}) {
  if (typeof id === 'string' && /^UC[A-Za-z0-9_-]{8,}$/.test(id)) { go('artist', { id, name: name || '' }); return; }
  if (name) { go('artist', { name: name || '', id: '' }); return; }
  if (id) go('artist', { id: String(id) });
}

/** Sum of track durations in seconds. */
export function totalSeconds(tracks) {
  return (tracks || []).reduce((sum, t) => sum + (Number(t?.duration) || 0), 0);
}

/** "42 min" / "1 hr 12 min". */
export function runtimeLabel(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (!s) return '';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
