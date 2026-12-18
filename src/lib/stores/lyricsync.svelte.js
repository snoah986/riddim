// Per-song lyric timing nudge, saved on this device. Positive = the words
// come later (use when they run ahead of the singing).

const KEY = 'riddim.lyricNudge';
const MAX_SONGS = 500;

function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

export const lyricNudge = $state({ map: load() });

/** Seconds to delay the words for this song (0 when never nudged). */
export function nudgeFor(id) {
  const v = id ? Number(lyricNudge.map[id]) : 0;
  return Number.isFinite(v) ? v : 0;
}

export function setNudge(id, seconds) {
  if (!id) return;
  const v = Math.max(-5, Math.min(5, Math.round(seconds * 20) / 20));
  const next = { ...lyricNudge.map };
  delete next[id];
  if (v) next[id] = v;
  const keys = Object.keys(next);
  if (keys.length > MAX_SONGS) for (const k of keys.slice(0, keys.length - MAX_SONGS)) delete next[k];
  lyricNudge.map = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
}
