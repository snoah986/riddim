// Phone lyrics. Same normaliser as the desktop (src/lib/lyrics.js), but the
// requests go through the phone's own client (player address + pairing token)
// and synced words are kept in IndexedDB so a saved song shows them offline.
//
// Order: saved copy → word timing (/api/karaoke-lyrics, used where the host
// allows it) → /api/lyrics with the length check → /api/lyrics without it.

import { finishLines, lengths, alignToUpload } from '../../lib/lyrics.js';
import { cacheGet, cachePut } from './storage.js';

function shape(lines, duration, extra = {}) {
  const finished = finishLines(lines || [], duration);
  if (!finished.length) return null;
  return { mode: finished.some((line) => line.words) ? 'word' : 'line', precise: true, lines: finished, plain: '', ...extra };
}

/**
 * @param {{videoId?:string,id?:string,title?:string,artist?:string}} track
 * @param {number} seconds  song length, 0 when unknown
 * @param {(path:string, options?:object) => Promise<any>} request  the phone client
 * @param {(moved: any) => void} [onMoved]  gets the lyrics again once they're moved to a video intro
 */
export async function loadPhoneLyrics(track, seconds, request, onMoved, canAlign = true) {
  const id = track.videoId || track.id;
  // Saved words play offline too.
  // A longer music-video upload: move the words to where the song starts.
  // It runs after the words are on screen and moves them in place. The
  // published phone app has no intro finder, so it just shows the words.
  const align = (result) => {
    if (!canAlign) return result;
    alignToUpload(result, track, (q) => request('/api/video-offset?' + new URLSearchParams(q), { retry: false, timeout: 25000 }))
      .then((r) => { if (r.shift) onMoved?.({ ...r }); })
      .catch(() => {});
    return result;
  };
  const saved = await cacheGet('lyrics:' + id).catch(() => null);
  if (saved && saved.lines && saved.lines.length) {
    const result = shape(saved.lines, seconds, lengths(saved));
    if (result) return align(result);
  }

  const params = new URLSearchParams({ track_id: id, title: track.title || '', artist: track.artist || '', duration: String(seconds || '') });

  // Word timing, when the host serves it (the desktop's own address does; a
  // tunnel may not, and then the line lyrics below take over).
  try {
    const karaoke = await request('/api/karaoke-lyrics?' + params, { retry: false, timeout: 12000 });
    const lines = (karaoke && karaoke.lines) || [];
    const result = shape(lines, seconds, { precise: !!karaoke.precise, ...lengths(karaoke) });
    if (result && result.mode === 'word') {
      if (karaoke.precise) await cachePut('lyrics:' + id, { lines, duration: karaoke.duration, duration_delta: karaoke.duration_delta }).catch(() => {});
      return align(result);
    }
  } catch { /* fall through to line lyrics */ }

  let data = await request('/api/lyrics?' + params);
  let lines = (data && data.lines) || [];
  if (!lines.length && seconds) {
    // The length check can reject a good record; try once without it.
    params.set('duration', '');
    const again = await request('/api/lyrics?' + params).catch(() => null);
    if (again && ((again.lines || []).length || again.text)) data = again;
    lines = (data && data.lines) || [];
  }
  if (lines.length) {
    await cachePut('lyrics:' + id, { lines, duration: data.duration, duration_delta: data.duration_delta }).catch(() => {});
    const result = shape(lines, seconds, { precise: !data.estimated, ...lengths(data) });
    if (result) return align(result);
  }
  if (data && data.instrumental) return { mode: 'instrumental', lines: [], plain: '' };
  const plain = String((data && data.text) || '').trim();
  if (plain) return { mode: 'plain', precise: false, lines: [], plain };
  return { mode: 'none', lines: [], plain: '' };
}

// Words are cheap (a few KB) and only synced versions are kept, so a saved
// song can show timed lyrics with no network.
export async function cacheTrackLyrics(track, request) {
  const id = track && (track.videoId || track.id);
  if (!id) return;
  if (await cacheGet('lyrics:' + id).catch(() => null)) return;
  try {
    const params = new URLSearchParams({ track_id: id, title: track.title || '', artist: track.artist || '', duration: '' });
    const data = await request('/api/lyrics?' + params);
    const lines = (data && data.lines) || [];
    if (lines.length && data.synced && !data.estimated) await cachePut('lyrics:' + id, { lines }).catch(() => {});
  } catch { /* words are optional */ }
}
