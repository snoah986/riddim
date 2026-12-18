// Lyrics for the current track, shared by the side panel and Now Playing.
// Results are cached per track so switching views never refetches.

import { loadLyrics } from '../lyrics.js';

export const lyrics = $state({
  trackId: null,
  status: 'idle', // idle | loading | ready | error
  data: null,     // normalised result from loadLyrics()
});

const cache = new Map(); // videoId -> data
const retried = new Set();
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
  // Line lyrics show as soon as they arrive; word timing replaces them.
  const early = (data) => {
    if (mine.signal.aborted || lyrics.trackId !== track.videoId) return;
    lyrics.data = data;
    lyrics.status = 'ready';
  };
  loadLyrics(track, mine.signal, early)
    .then((data) => {
      if (mine.signal.aborted || lyrics.trackId !== track.videoId) return;
      if (cache.size > 60) cache.delete(cache.keys().next().value);
      if (!data.partial) cache.set(track.videoId, data);
      lyrics.data = data;
      lyrics.status = 'ready';
    })
    .catch((err) => {
      if (mine.signal.aborted || err?.name === 'AbortError') return;
      if (lyrics.status === 'ready') return; // early lyrics are already up
      // One quiet retry before showing the error: the first request often
      // pays for a cold start on the backend.
      if (!retried.has(track.videoId)) {
        retried.add(track.videoId);
        setTimeout(() => { if (lyrics.trackId === track.videoId && !mine.signal.aborted) { lyrics.status = 'error'; ensureLyrics(track); } }, 1500);
        return;
      }
      lyrics.status = 'error';
    });
}

/** Retry after an error. */
export function retryLyrics(track) {
  if (track) { cache.delete(track.videoId); lyrics.status = 'error'; ensureLyrics(track); }
}
