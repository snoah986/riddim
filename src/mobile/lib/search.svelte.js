// Search: YouTube by default, SoundCloud on the switch. The source and the
// last results stay while the user moves between tabs.

import { S, searchSongs, rememberSource, setSearchSource, idbAll } from './app.svelte.js';

export const Q = $state({ query: '', results: [], status: 'idle', source: '', saved: [] });
let searchRequest = 0;

export async function runSearch(query) {
  query = String(query || '').trim();
  if (!query) return;
  const id = ++searchRequest;
  Q.query = query;
  Q.status = 'loading';
  const source = S.searchSource;
  Q.source = source;
  try {
    const songs = (await searchSongs(query, source)).slice(0, 20);
    if (id !== searchRequest || source !== S.searchSource) return;
    songs.forEach(rememberSource);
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
