// Desktop: build a mix card's queue on demand and play it.
import { get, post } from './api.js';
import { toTrack } from './format.js';
import { mixRequest } from './mixes.js';
import { playQueue } from './stores/player.svelte.js';
import { toast } from './stores/ui.svelte.js';

const cache = new Map();

function uniqueTracks(list) {
  const seen = new Set();
  return (list || []).map(toTrack).filter((t) => t && !seen.has(t.videoId) && seen.add(t.videoId));
}

export async function mixTracks(card) {
  const key = card.id || card.title;
  if (cache.has(key)) return cache.get(key);
  const req = mixRequest(card);
  if (!req) throw new Error('unknown mix');
  const [path, query] = req.path.split('?');
  const res = req.method === 'POST'
    ? await post(path, req.body, { timeout: 60000 })
    : await get(path, query ? Object.fromEntries(new URLSearchParams(query)) : null, { timeout: 45000 });
  const tracks = uniqueTracks(res?.tracks);
  if (!tracks.length) throw new Error('empty mix');
  if (res?.empty_artists?.length) toast(`No songs found for ${res.empty_artists.join(', ')}. The rest of the mix plays.`);
  cache.set(key, tracks);
  return tracks;
}

/** Play a mix card. Resolves true when it started. */
export async function playMixCard(card) {
  try {
    playQueue(await mixTracks(card), 0);
    return true;
  } catch (err) {
    toast(err?.status === 401 ? 'That needs you to be signed in.'
      : err?.status === 429 ? 'Slow down a moment, then try again.'
      : err?.status === 422 ? 'Couldn’t find songs for those artists. Try others.'
      : err?.message === 'empty mix' ? 'That mix came back empty. Try another.'
      : 'Couldn’t start that mix. Try again.');
    return false;
  }
}
