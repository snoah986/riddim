// Search: YouTube by default, SoundCloud on the switch. The source and the
// last results stay while the user moves between tabs.

import { S, searchSongs, rememberSource, setSearchSource, idbAll, warmOnDesktop } from './app.svelte.js';

export const Q = $state({ query: '', results: [], status: 'idle', source: '', note: '', saved: [] });
let searchRequest = 0;

export async function runSearch(query) {
  query = String(query || '').trim();
  if (!query) return;
  const id = ++searchRequest;
  Q.query = query;
  Q.status = 'loading';
  const source = S.searchSource;
  Q.source = source;
  Q.note = '';
  const label = (value) => (value === 'soundcloud' ? 'SoundCloud' : 'YouTube');
  try {
    let songs;
    try {
      songs = await searchSongs(query, source);
    } catch (error) {
      // The chosen source is down: show the other one instead of an error.
      if (id !== searchRequest || source !== S.searchSource) return;
      const other = source === 'soundcloud' ? 'youtube' : 'soundcloud';
      songs = await searchSongs(query, other);
      if (id !== searchRequest || source !== S.searchSource) return;
      Q.note = `${label(source)} isn’t answering right now, so these are from ${label(other)}.`;
    }
    songs = songs.slice(0, 20);
    if (id !== searchRequest || source !== S.searchSource) return;
    songs.forEach(rememberSource);
    warmOnDesktop(songs.slice(0, 3));
    Q.saved = (await idbAll('tracks').catch(() => [])).map((item) => item.id);
    Q.results = songs;
    Q.status = 'done';
  } catch {
    if (id !== searchRequest) return;
    Q.results = [];
    Q.status = 'error';
  }
}

export function switchSource(next) {
  if (next === S.searchSource) return;
  setSearchSource(next);
  if (Q.query.trim()) runSearch(Q.query);
  else { Q.results = []; Q.status = 'idle'; }
}
