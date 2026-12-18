// Smart radio: the picking rules shared by the desktop and the phone.
//
// A station starts from one song and never runs dry. Each top-up asks the
// backend's /api/mix for songs like a recent "seed", then:
//   * drops anything already played on this station or already queued,
//     including the same song under another upload ("Official Video", etc.)
//   * rests an artist for a while after you skip one of their songs early
//   * spreads artists out so the same one never plays twice in a row and at
//     most twice in a batch
// Seeds rotate so the station drifts with your taste but keeps its flavour:
// a song you liked on the station first, then the song playing now, and every
// third top-up the original song again.

const SKIP_REST = 15;          // tracks an early-skipped artist sits out
const EARLY_SKIP = 30;         // seconds: skipping before this counts against the artist

const idOf = (t) => t && (t.videoId || t.id);
const artistKey = (t) => String((t && t.artist) || '').toLowerCase().split(/,|&| x | feat\.?| ft\.?/)[0].trim();

/** Song title without the noise that differs between uploads of one song. */
export function titleKey(t) {
  return String((t && t.title) || '')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\b(official|music|lyric|lyrics|audio|video|visualizer|hd|4k|remaster(ed)?|explicit|clean)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function createStation(seed) {
  const station = {
    seed: { videoId: idOf(seed), title: seed?.title || '', artist: seed?.artist || '' },
    played: new Set(),
    titles: new Set(),
    history: [],               // recent tracks in play order
    usedSeeds: new Set(),
    rest: new Map(),           // artistKey -> tracks left to sit out
    topUps: 0,
  };
  noteStart(station, seed);
  return station;
}

/** Call when a song starts on the station. */
export function noteStart(station, track) {
  const id = idOf(track);
  if (!station || !id) return;
  if (!station.played.has(id)) {
    station.played.add(id);
    station.titles.add(artistKey(track) + '|' + titleKey(track));
    station.history.push({ videoId: id, title: track.title, artist: track.artist });
    if (station.history.length > 60) station.history.shift();
    for (const [k, left] of station.rest) {
      if (left <= 1) station.rest.delete(k); else station.rest.set(k, left - 1);
    }
  }
}

/** Call when the listener skips a station song. */
export function noteSkip(station, track, secondsPlayed) {
  if (!station || !track || secondsPlayed >= EARLY_SKIP) return;
  const k = artistKey(track);
  if (k && k !== artistKey(station.seed)) station.rest.set(k, SKIP_REST);
}

/** The song to ask for similar songs next. `liked` is a Set of liked ids. */
export function nextSeed(station, current, liked) {
  station.topUps += 1;
  if (station.topUps % 3 === 0) return station.seed.videoId;
  if (liked) {
    for (let i = station.history.length - 1; i >= 0; i--) {
      const id = station.history[i].videoId;
      if (liked.has(id) && !station.usedSeeds.has(id)) { station.usedSeeds.add(id); return id; }
    }
  }
  return idOf(current) || station.seed.videoId;
}

/**
 * Choose fresh songs from `candidates` for the end of the queue.
 * `queued` is the list already in the queue (in order).
 */
export function pickFresh(station, candidates, queued = [], max = 10) {
  const queuedIds = new Set(queued.map(idOf));
  const queuedTitles = new Set(queued.map((t) => artistKey(t) + '|' + titleKey(t)));
  const pool = [];
  const seen = new Set();
  for (const t of candidates || []) {
    const id = idOf(t);
    if (!id || seen.has(id) || station.played.has(id) || queuedIds.has(id)) continue;
    const tk = artistKey(t) + '|' + titleKey(t);
    if (station.titles.has(tk) || queuedTitles.has(tk)) continue;
    if (station.rest.has(artistKey(t))) continue;
    seen.add(id);
    queuedTitles.add(tk);
    pool.push(t);
  }
  // Spread artists: at most two per batch, never back to back (also against
  // the last queued song).
  const perArtist = new Map();
  const out = [];
  let last = artistKey(queued[queued.length - 1]);
  const waiting = [...pool];
  while (out.length < max && waiting.length) {
    let i = waiting.findIndex((t) => artistKey(t) !== last && (perArtist.get(artistKey(t)) || 0) < 2);
    if (i < 0) break;
    const [t] = waiting.splice(i, 1);
    const k = artistKey(t);
    perArtist.set(k, (perArtist.get(k) || 0) + 1);
    out.push(t);
    last = k;
  }
  return out;
}

export const radioInternals = { artistKey, EARLY_SKIP };
