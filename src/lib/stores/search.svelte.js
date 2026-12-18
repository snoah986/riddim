// Search: live results as you type (debounced), recent searches, tabs, and a
// source switch (YouTube or SoundCloud). If the chosen source does not answer,
// results come from the other one, with a note, so search never comes up empty
// just because one service is having a bad moment.
import { api } from '../api.js';
import { toTrack } from '../format.js';
import { warm } from '../warm.js';

const RECENT_KEY = 'riddim.recentSearches';
const SOURCE_KEY = 'riddim.searchSource';

export const search = $state({
  query: '',
  source: loadSource(),     // youtube | soundcloud
  tab: 'all',               // all | songs | albums | artists | playlists (YouTube)
  loading: false,
  error: '',
  note: '',                 // shown above results that came from the other source
  results: null,            // { songs, albums, artists, playlists, top }
  soundcloud: null,         // { songs }
  shown: 'youtube',         // which source the visible results came from
  recent: load(),
});

function load() { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } }
function loadSource() { try { return localStorage.getItem(SOURCE_KEY) === 'soundcloud' ? 'soundcloud' : 'youtube'; } catch { return 'youtube'; } }

export function remember(q) {
  const v = q.trim();
  if (!v) return;
  search.recent = [v, ...search.recent.filter((r) => r.toLowerCase() !== v.toLowerCase())].slice(0, 12);
  localStorage.setItem(RECENT_KEY, JSON.stringify(search.recent));
}
export function forget(q) {
  search.recent = search.recent.filter((r) => r !== q);
  localStorage.setItem(RECENT_KEY, JSON.stringify(search.recent));
}
export function clearRecent() { search.recent = []; localStorage.removeItem(RECENT_KEY); }

let timer = null;
let ctl = null;

export function setQuery(q, { immediate = false } = {}) {
  search.query = q;
  clearTimeout(timer);
  if (!q.trim()) {
    ctl?.abort();
    search.results = null; search.soundcloud = null; search.loading = false; search.error = ''; search.note = '';
    return;
  }
  timer = setTimeout(run, immediate ? 0 : 280);
}

export function setTab(tab) { search.tab = tab; if (search.query.trim()) run(); }

export function setSource(source) {
  const next = source === 'soundcloud' ? 'soundcloud' : 'youtube';
  if (next === search.source) return;
  search.source = next;
  try { localStorage.setItem(SOURCE_KEY, next); } catch { /* private mode */ }
  if (search.query.trim()) run();
}
export const toggleSource = () => setSource(search.source === 'youtube' ? 'soundcloud' : 'youtube');

async function youtube(q, signal) {
  const filter = search.tab === 'all' ? undefined : search.tab;
  const res = await api.search(q, filter, signal);
  const items = res?.results || [];
  return {
    songs: items.filter((i) => i.type === 'song').map(toTrack).filter(Boolean),
    albums: items.filter((i) => i.type === 'album'),
    artists: items.filter((i) => i.type === 'artist'),
    playlists: items.filter((i) => i.type === 'playlist'),
    top: items[0] || null,
    stale: !!res?.stale,
  };
}

async function soundcloud(q, signal) {
  const sc = await api.soundcloudSearch(q, signal);
  return { songs: (sc?.songs || []).map(toTrack).filter(Boolean), stale: !!sc?.stale };
}

// Once the results stop changing, get the top songs ready to play.
let warmTimer = null;
function warmTop(q, data) {
  clearTimeout(warmTimer);
  const top = (data?.top?.type === 'song' ? [toTrack(data.top)] : []).concat(data?.songs || []);
  const ids = new Set();
  const unique = top.filter((t) => t && !ids.has(t.videoId) && ids.add(t.videoId));
  warmTimer = setTimeout(() => { if (search.query.trim() === q) warm(unique.slice(0, 3)); }, 700);
}

async function run() {
  const q = search.query.trim();
  if (!q) return;
  ctl?.abort();
  ctl = new AbortController();
  const signal = ctl.signal;
  const wanted = search.source;
  search.loading = true;
  search.error = '';
  search.note = '';
  const label = (s) => (s === 'soundcloud' ? 'SoundCloud' : 'YouTube');
  const other = wanted === 'youtube' ? 'soundcloud' : 'youtube';
  const fetchFrom = (s) => (s === 'youtube' ? youtube(q, signal) : soundcloud(q, signal));
  const show = (s, data) => {
    search.shown = s;
    if (s === 'youtube') { search.results = data; search.soundcloud = null; }
    else { search.soundcloud = data; search.results = null; }
  };
  try {
    let firstError = null;
    try {
      const data = await fetchFrom(wanted);
      if (signal.aborted) return;
      show(wanted, data);
      warmTop(q, data);
      if (data.stale) search.note = `${label(wanted)} isn’t answering, so these are your last results for this search.`;
      return;
    } catch (err) {
      if (signal.aborted || err?.name === 'AbortError') return;
      firstError = err;
    }
    // The chosen source failed: show the other one instead of an error.
    try {
      const data = await fetchFrom(other);
      if (signal.aborted) return;
      show(other, data);
      search.note = `${label(wanted)} search isn’t answering right now, so these results are from ${label(other)}.`;
    } catch (err) {
      if (signal.aborted || err?.name === 'AbortError') return;
      search.error = firstError?.message || 'Search isn’t answering right now. Try again in a moment.';
    }
  } finally {
    if (!signal.aborted) search.loading = false;
  }
}
