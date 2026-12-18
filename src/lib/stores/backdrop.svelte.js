// The moving backdrop: a looping, high-quality clip of the song's music video
// (like a GIF), cut by the backend (/api/media/backdrop, quality=max: up to 4K).
//
// Ambient finds it and plays it softly under the colour wash; Now Playing
// plays the same file in its own full-quality <video> while it's open, and
// Ambient rests then, so only one copy is ever decoding.

import { get, apiUrl } from '../api.js';
import { findVideo } from '../theatre.js';

export const backdrop = $state({
  src: '',      // loop URL for the current song, '' while none
  for: null,    // the track id it belongs to
});

const loops = new Map(); // video id -> loop URL

const wait = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
});

/**
 * Find (and if needed, wait for the backend to cut) the loop for a track.
 * Uses the song's official music video when there is one, otherwise the
 * track's own YouTube video.
 * @returns {Promise<string | null>}
 */
export async function findLoop(track, signal) {
  if (!track) return null;
  const music = await findVideo(track).catch(() => null);
  const youtube = !track.source || track.source === 'youtube';
  const id = music?.videoId || (youtube ? track.videoId : null);
  if (!id) return null;
  if (loops.has(id)) return loops.get(id);
  // A missing loop is cut in the background; ask again with growing gaps.
  for (const gap of [0, 3000, 5000, 8000, 12000, 20000, 30000]) {
    if (gap) await wait(gap, signal);
    if (signal?.aborted) return null;
    const r = await get('/api/media/backdrop', { trackId: id, quality: 'max' }, { timeout: 15000, signal }).catch((err) => {
      if (err?.name === 'AbortError') throw err;
      return null;
    });
    if (r?.loopUrl) {
      const url = apiUrl(r.loopUrl);
      if (loops.size > 80) loops.delete(loops.keys().next().value);
      loops.set(id, url);
      return url;
    }
  }
  return null;
}
