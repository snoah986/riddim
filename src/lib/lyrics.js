// Lyrics: fetch and normalise.
//
// Preference order (spec §9):
//   1. word timing   — /api/karaoke-lyrics (NetEase YRC = precise, cadence = estimated)
//   2. line timing   — /api/lyrics with synced lines
//   3. unsynced text — /api/lyrics plain text
//
// Every result is normalised to:
//   { mode: 'word' | 'line' | 'plain' | 'none' | 'instrumental',
//     precise: boolean, source: string,
//     lines: [{ start, end, text, words: [{ text, start, end }] | null, gapAfter }],
//     plain: string }

import { get } from './api.js';

/** A gap at least this long between lines shows the breathing dots. */
export const GAP_DOTS_SECONDS = 4;

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function finishLines(raw, duration) {
  const lines = raw
    .map((l) => {
      const start = num(l.start ?? l.time);
      const text = String(l.text ?? '').trim();
      if (start === null) return null;
      const words = Array.isArray(l.words) && l.words.length
        ? l.words
          .map((w) => ({ text: String(w.text ?? '').trim(), start: num(w.start), end: num(w.end) }))
          .filter((w) => w.text && w.start !== null)
        : null;
      return { start, end: num(l.end), text: text || (words ? words.map((w) => w.text).join(' ') : ''), words: words && words.length ? words : null };
    })
    .filter((l) => l && l.text)
    .sort((a, b) => a.start - b.start);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nextStart = i + 1 < lines.length ? lines[i + 1].start : (duration || line.start + 6);
    if (line.end === null || line.end <= line.start) {
      // Line-timed sources have no end: hold the line until the next one, capped
      // so a long instrumental break still reads as a break.
      line.end = Math.min(nextStart, line.start + Math.max(2.5, line.text.length * 0.09 + 1.5));
    }
    if (line.words) {
      for (let j = 0; j < line.words.length; j++) {
        const w = line.words[j];
        if (w.end === null || w.end <= w.start) w.end = j + 1 < line.words.length ? line.words[j + 1].start : line.end;
      }
    }
    line.gapAfter = i + 1 < lines.length ? Math.max(0, lines[i + 1].start - line.end) : 0;
  }
  return lines;
}

function query(track) {
  return {
    title: track.title,
    artist: track.artist,
    duration: track.duration ? Math.round(track.duration) : undefined,
    track_id: track.source === 'youtube' || !track.source ? track.videoId : undefined,
  };
}

/**
 * Load the best lyrics for a track.
 * @param {{videoId:string,title:string,artist:string,duration?:number,source?:string}} track
 * @param {AbortSignal} [signal]
 */
export async function loadLyrics(track, signal) {
  const q = query(track);

  // 1. Word timing.
  try {
    const k = await get('/api/karaoke-lyrics', q, { signal, timeout: 15000 });
    if (k && Array.isArray(k.lines) && k.lines.length) {
      const lines = finishLines(k.lines, track.duration);
      if (lines.some((l) => l.words)) {
        return { mode: 'word', precise: !!k.precise, source: k.source || 'karaoke', lines, plain: '' };
      }
    }
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    // fall through to line lyrics
  }

  // 2/3. Line timing, then plain text.
  const l = await get('/api/lyrics', q, { signal, timeout: 15000 });
  if (l?.instrumental) return { mode: 'instrumental', precise: false, source: '', lines: [], plain: '' };
  if (l?.synced && Array.isArray(l.lines) && l.lines.length) {
    const lines = finishLines(l.lines, track.duration);
    if (lines.length) return { mode: 'line', precise: !l.estimated, source: l.source || '', lines, plain: l.text || '' };
  }
  const plain = String(l?.text || '').trim();
  if (plain) return { mode: 'plain', precise: false, source: l.source || '', lines: [], plain };
  return { mode: 'none', precise: false, source: '', lines: [], plain: '' };
}

/** Index of the line being sung at time t (last line that has started), or -1 before the first. */
export function lineAt(lines, t) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

/** 0..1 progress of a timed span at time t. */
export function progress(start, end, t) {
  if (t <= start) return 0;
  if (t >= end) return 1;
  return (t - start) / Math.max(0.001, end - start);
}
