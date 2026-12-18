// The moving backdrop: a looping, high-quality clip of the song's music video
// (like a GIF), cut by the backend (/api/media/backdrop, quality=max: up to 4K).
//
// Ambient finds it and plays it softly under the colour wash; Now Playing
// plays the same file in its own full-quality <video> while it's open, and
// Ambient rests then, so only one copy is ever decoding.

import { get, apiUrl } from '../api.js';
import { findVideo } from '../theatre.js';
import { diag } from '../diag.js';

export const backdrop = $state({
  src: '',      // loop URL for the current song, '' while none
  for: null,    // the track id it belongs to
  clip: 0,      // clip length in seconds (players loop at it)
  status: '', step: '', error: '', // the backend's progress, for diagnostics
});

const loops = new Map(); // video id -> { url, clip }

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
  diag('backdrop', `${track.videoId}: music video ${music?.videoId || 'none'}, clip from ${id || 'nothing'}`);
  if (!id) return null;
  if (loops.has(id)) { backdrop.clip = loops.get(id).clip; return loops.get(id).url; }
  // A missing clip is cut in the background (a 4K one can take a minute or
  // two); ask again with growing gaps, and stop early if it failed.
  const gaps = [0, 3000, 5000, 8000, 12000, 15000, 20000, 20000, 30000, 30000, 30000, 30000];
  for (const gap of gaps) {
    if (gap) await wait(gap, signal);
    if (signal?.aborted) return null;
    const r = await get('/api/media/backdrop', { trackId: id, quality: 'max' }, { timeout: 15000, signal }).catch((err) => {
      if (err?.name === 'AbortError') throw err;
      diag('backdrop', `request failed: ${err?.message || err}`);
      return null;
    });
    if (!r) continue;
    if (backdrop.for === track.videoId) Object.assign(backdrop, { status: r.status || '', step: r.step || '', error: r.error || '' });
    if (r.loopUrl) {
      const url = apiUrl(r.loopUrl);
      const clip = Number(r.clipSeconds) || 0;
      if (loops.size > 80) loops.delete(loops.keys().next().value);
      loops.set(id, { url, clip });
      backdrop.clip = clip;
      diag('backdrop', `clip ready: ${r.loopUrl}`);
      return url;
    }
    diag('backdrop', `clip ${r.status || 'pending'}${r.step ? ` · ${r.step}` : ''}${r.error ? ` · ${r.error}` : ''}`);
    if (r.status === 'failed') return null;
  }
  return null;
}

/**
 * Keep a clip looping at its real length. A clip fetched without ffmpeg is
 * the start of the full video, so its file says it's minutes long: jump
 * back to the start at the clip's end instead of stalling.
 */
export function loopAt(video) {
  const clip = backdrop.clip;
  if (video && clip > 1 && Number.isFinite(video.duration) && video.duration > clip + 1 && video.currentTime >= clip - 0.15) {
    video.currentTime = 0;
  }
}
