// Search: live results as you type (debounced), recent searches, tabs.
import { api } from '../api.js';
import { toTrack } from '../format.js';
import { session } from './session.svelte.js';

const RECENT_KEY = 'riddim.recentSearches';

export const search = $state({
  query: '',
  tab: 'all',               // all | songs | albums | artists | playlists | soundcloud
  loading: false,
  error: '',
  results: null,            // { songs, albums, artists, playlists }
  soundcloud: null,         // { configured, songs }
  recent: load(),
});

function load() { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } }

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
  if (!q.trim()) { ctl?.abort(); search.results = null; search.soundcloud = null; search.loading = false; search.error = ''; return; }
  timer = setTimeout(run, immediate ? 0 : 280);
}

export function setTab(tab) { search.tab = tab; if (search.query.trim()) run(); }

async function run() {
  const q = search.query.trim();
  if (!q) return;
  ctl?.abort();
  ctl = new AbortController();
  const signal = ctl.signal;
  search.loading = true;
  search.error = '';
  try {
    if (search.tab === 'soundcloud' || !session.authenticated) {
      const sc = await api.soundcloudSearch(q, signal);
      if (signal.aborted) return;
      search.soundcloud = { configured: sc?.configured !== false, songs: (sc?.songs || []).map(toTrack).filter(Boolean) };
      if (!session.authenticated) search.results = null;
    }
    if (search.tab !== 'soundcloud' && session.authenticated) {
      const filter = search.tab === 'all' ? undefined : search.tab;
      const res = await api.search(q, filter, signal);
      if (signal.aborted) return;
      const items = res?.results || [];
      search.results = {
        songs: items.filter((i) => i.type === 'song').map(toTrack).filter(Boolean),
        albums: items.filter((i) => i.type === 'album'),
        artists: items.filter((i) => i.type === 'artist'),
        playlists: items.filter((i) => i.type === 'playlist'),
        top: items[0] || null,
      };
    }
  } catch (err) {
    if (signal.aborted) return;
    search.error = err?.message || 'Search failed. Try again.';
  } finally {
    if (!signal.aborted) search.loading = false;
  }
}
