// Lyrics for the current track, shared by the side panel and Now Playing.
// Results are cached per track so switching views never refetches.

import { loadLyrics } from '../lyrics.js';

export const lyrics = $state({
  trackId: null,
  status: 'idle', // idle | loading | ready | error
  data: null,     // normalised result from loadLyrics()
});

const cache = new Map(); // videoId -> data
let ctl = null;

/** Make sure lyrics for `track` are loaded (or loading). Safe to call often. */
export function ensureLyrics(track) {
  if (!track) { lyrics.trackId = null; lyrics.status = 'idle'; lyrics.data = null; return; }
  if (lyrics.trackId === track.videoId && lyrics.status !== 'error') return;
  ctl?.abort();
  lyrics.trackId = track.videoId;
  if (cache.has(track.videoId)) { lyrics.data = cache.get(track.videoId); lyrics.status = 'ready'; return; }
  lyrics.status = 'loading';
  lyrics.data = null;
  const mine = (ctl = new AbortController());
  loadLyrics(track, mine.signal)
    .then((data) => {
      if (mine.signal.aborted || lyrics.trackId !== track.videoId) return;
      if (cache.size > 60) cache.delete(cache.keys().next().value);
      cache.set(track.videoId, data);
      lyrics.data = data;
      lyrics.status = 'ready';
    })
    .catch((err) => {
      if (mine.signal.aborted || err?.name === 'AbortError') return;
      lyrics.status = 'error';
    });
}

/** Retry after an error. */
export function retryLyrics(track) {
  if (track) { cache.delete(track.videoId); lyrics.status = 'error'; ensureLyrics(track); }
}
