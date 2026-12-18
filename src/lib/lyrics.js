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
import { diag } from './diag.js';

/** A gap at least this long between lines shows the breathing dots. */
export const GAP_DOTS_SECONDS = 4;

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Syllable timing inside a word (Musixmatch rich sync, NetEase YRC), if any.
function cleanParts(parts) {
  if (!Array.isArray(parts) || parts.length < 2) return null;
  const out = parts
    .map((p) => ({ text: String(p?.text ?? '').trim(), start: num(p?.start), end: num(p?.end) }))
    .filter((p) => p.text && p.start !== null);
  return out.length > 1 ? out : null;
}

export function finishLines(raw, duration) {
  const lines = raw
    .map((l) => {
      const start = num(l.start ?? l.time);
      const text = String(l.text ?? '').trim();
      if (start === null) return null;
      const words = Array.isArray(l.words) && l.words.length
        ? l.words
          .map((w) => ({ text: String(w.text ?? '').trim(), start: num(w.start), end: num(w.end), parts: cleanParts(w.parts) }))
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
        w.letters = w.parts && w.parts.map((p) => p.text).join('') === w.text
          ? w.parts.flatMap((p) => letterTimes(p.text, p.start, Math.max(p.start, p.end ?? p.start)))
          : letterTimes(w.text, w.start, w.end);
      }
    }
    line.gapAfter = i + 1 < lines.length ? Math.max(0, lines[i + 1].start - line.end) : 0;
  }
  return lines;
}

// ---- letter timing ---------------------------------------------------------------
// Sources time words (sometimes syllables), not letters, so each word's or
// syllable's span is shared out between its letters. Sung vowels are held, so they get a bigger share than consonants;
// punctuation gets none and lights with the letter before it. It's an estimate
// inside the word, but the word edges themselves stay exact.

const VOWEL = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüýÿœ]/i;
const LATIN = /[a-z\u00c0-\u024f]/i;
const PUNCT = /^[\p{P}\p{S}]$/u;

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

/** Split text into user-visible characters (keeps emoji and accents whole). */
export function graphemes(text) {
  if (segmenter) return Array.from(segmenter.segment(text), (s) => s.segment);
  return Array.from(text);
}

function weight(ch) {
  if (/\s/.test(ch) || PUNCT.test(ch)) return 0;
  if (VOWEL.test(ch)) return 2.2;
  if (LATIN.test(ch)) return 1;
  return 1.6; // CJK, Hangul, etc.: one syllable per character
}

/**
 * Share a word's time between its letters.
 * @returns {{ ch: string, start: number, end: number }[]}
 */
export function letterTimes(text, start, end) {
  const chars = graphemes(text);
  const weights = chars.map(weight);
  const total = weights.reduce((a, b) => a + b, 0);
  const span = Math.max(0, end - start);
  let t = start;
  return chars.map((ch, i) => {
    const share = total > 0 ? (weights[i] / total) * span : span / chars.length;
    const letter = { ch, start: t, end: t + share };
    t += share;
    return letter;
  });
}

/** Index of the letter being sung at time t inside a word, or -1. */
export function letterAt(letters, t) {
  for (let i = 0; i < letters.length; i++) {
    const l = letters[i];
    if (l.end > l.start && t >= l.start && t < l.end) return i;
  }
  return -1;
}

function query(track) {
  return {
    title: track.title,
    artist: track.artist,
    duration: track.duration ? Math.round(track.duration) : undefined,
    track_id: track.source === 'youtube' || !track.source ? track.videoId : undefined,
  };
}

function toWordResult(k, track) {
  if (!k || !Array.isArray(k.lines) || !k.lines.length) return null;
  const lines = finishLines(k.lines, track.duration);
  if (!lines.some((l) => l.words)) return null;
  return { mode: 'word', precise: !!k.precise, source: k.source || 'karaoke', lines, plain: '', ...lengths(k) };
}

function toLineResult(l, track) {
  if (l?.instrumental) return { mode: 'instrumental', precise: false, source: '', lines: [], plain: '' };
  if (l?.synced && Array.isArray(l.lines) && l.lines.length) {
    const lines = finishLines(l.lines, track.duration);
    if (lines.length) return { mode: 'line', precise: !l.estimated, source: l.source || '', lines, plain: l.text || '', ...lengths(l) };
  }
  const plain = String(l?.text || '').trim();
  if (plain) return { mode: 'plain', precise: false, source: l.source || '', lines: [], plain };
  return { mode: 'none', precise: false, source: '', lines: [], plain: '' };
}

/**
 * Load the best lyrics for a track.
 *
 * Word timing (/api/karaoke-lyrics) can take a while on a song's first play,
 * because it asks several services in turn. So line lyrics (/api/lyrics) are
 * fetched at the same time and handed to `onEarly` as soon as they arrive;
 * the word-timed version replaces them when it's ready. Lining the words up
 * with a music-video intro also happens after they're on screen, and the
 * moved lyrics arrive through `onEarly` too.
 * @param {{videoId:string,title:string,artist:string,duration?:number,source?:string}} track
 * @param {AbortSignal} [signal]
 * @param {(early: any) => void} [onEarly]
 */
export async function loadLyrics(track, signal, onEarly) {
  const q = query(track);
  const t0 = performance.now();
  const ms = () => `${Math.round(performance.now() - t0)} ms`;
  const failed = new Set();
  const quiet = (what) => (err) => {
    if (err?.name === 'AbortError') throw err;
    failed.add(what);
    diag('lyrics', `${what} failed after ${ms()}: ${err?.message || err}`);
    return null;
  };

  const lineJob = get('/api/lyrics', q, { signal, timeout: 20000 }).then((l) => toLineResult(l, track)).catch(quiet('line lyrics'));
  const wordJob = get('/api/karaoke-lyrics', q, { signal, timeout: 35000 }).then((k) => toWordResult(k, track)).catch(quiet('word timing'));

  let settled = false;
  lineJob.then((r) => {
    diag('lyrics', `line lyrics: ${r?.mode || 'none'} after ${ms()}`);
    if (!settled && r && r.mode === 'line' && !signal?.aborted) onEarly?.(r);
  }).catch(() => {});

  const word = await wordJob;
  diag('lyrics', `word timing: ${word ? `${word.source}${word.precise ? '' : ' (estimated)'}` : 'none'} after ${ms()}`);
  const line = await lineJob;
  settled = true;
  if (!word && !line && failed.size === 2) throw new Error('Lyrics requests failed');
  const result = word || line || { mode: 'none', precise: false, source: '', lines: [], plain: '' };
  // Word timing errored (rather than finding nothing): don't keep this answer
  // for good, so the next look tries word timing again.
  if (!word && failed.has('word timing')) result.partial = true;
  if (result.lines.length) {
    alignToUpload(result, track, (o) => get('/api/video-offset', o, { signal, timeout: 25000 }))
      .then((r) => {
        if (!r.shift || signal?.aborted) return;
        diag('lyrics', `moved ${r.shift.toFixed(2)} s for this upload's intro`);
        onEarly?.({ ...r }); // a fresh object, so the player picks the moved times up
      })
      .catch(() => {});
  }
  return result;
}

// ---- lining the words up with this upload -------------------------------------
// Lyrics are timed against the record. A music-video upload is often longer
// because of an intro, so every word would land early by the intro's length.
// The backend reports how much longer the upload is (duration_delta); when it
// is, the theatre-mode intro finder (/api/video-offset) says where the song
// starts in this upload, and the words move by that much.

/** The record's length and how much longer this upload is, from a lyrics answer. */
export function lengths(answer) {
  const delta = Number(answer?.duration_delta);
  const sourceDuration = Number(answer?.duration);
  return {
    delta: Number.isFinite(delta) ? delta : 0,
    sourceDuration: Number.isFinite(sourceDuration) && sourceDuration > 0 ? sourceDuration : 0,
  };
}

/** Move every line, word, syllable and letter by `seconds`. */
export function shiftLines(lines, seconds) {
  const move = (o) => { o.start += seconds; if (o.end !== null && o.end !== undefined) o.end += seconds; };
  for (const line of lines) {
    move(line);
    for (const w of line.words || []) {
      move(w);
      for (const p of w.parts || []) move(p);
      for (const c of w.letters || []) move(c);
    }
  }
  return lines;
}

/**
 * Shift lyrics to this upload when it's longer than the record they're timed to.
 * @param {any} data  normalised lyrics with { delta, sourceDuration }
 * @param {{ videoId?: string, id?: string, title?: string, artist?: string, source?: string }} track
 * @param {(query: object) => Promise<any>} fetchOffset  GET /api/video-offset
 */
export async function alignToUpload(data, track, fetchOffset) {
  const id = track?.videoId || track?.id;
  if (!data?.lines?.length || !(data.delta > 2.5) || !data.sourceDuration || !id) return data;
  if (track.source && track.source !== 'youtube') return data;
  try {
    const r = await fetchOffset({ video_id: id, audio_duration: Math.round(data.sourceDuration), title: track.title, artist: track.artist });
    const offset = Number(r?.intro_offset);
    // Trust an intro no longer than the extra length (plus a little slack).
    if (offset > 0.3 && offset <= data.delta + 3) { shiftLines(data.lines, offset); data.shift = offset; }
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
  }
  return data;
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
