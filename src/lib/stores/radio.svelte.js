// Endless radio on the desktop. The player marks a station (a lone song, or
// "Start radio"); this keeps at least a few similar songs queued behind the
// one playing, learning from skips and likes (rules in ../radio.js).

import { get } from '../api.js';
import { toTrack } from '../format.js';
import { player, current, appendTracks } from './player.svelte.js';
import { sound } from './sound.svelte.js';
import { createStation, noteStart, noteSkip, nextSeed, pickFresh } from '../radio.js';

const KEEP_AHEAD = 4;        // songs queued behind the current one
let station = null;
let busy = false;

const enabled = () => !!player.radio && (!player.radio.auto || sound.autoplay) && player.repeat === 'off';

async function topUp() {
  if (!enabled() || busy || !station) return;
  const left = player.queue.length - 1 - player.index;
  if (left >= KEEP_AHEAD) return;
  busy = true;
  const seedFor = station;
  try {
    // Try a couple of seeds if one only gives songs we've had.
    for (let attempt = 0; attempt < 3; attempt++) {
      const seed = nextSeed(station, current(), player.liked);
      const res = await get(`/api/mix/${encodeURIComponent(seed)}`, null, { timeout: 30000 });
      if (seedFor !== station) return;
      const tracks = (res?.tracks || []).map(toTrack).filter(Boolean);
      const fresh = pickFresh(station, tracks, player.queue.slice(player.index), 10)
        .map((t) => ({ ...t, radio: true }));
      if (fresh.length && appendTracks(fresh)) break;
    }
  } catch {
    // Offline or rate limited: the next song change tries again.
  } finally {
    busy = false;
  }
}

$effect.root(() => {
  // A new station starts when the seed changes.
  $effect(() => {
    const r = player.radio;
    if (!r) { station = null; return; }
    if (!station || station.seed.videoId !== r.seedId) {
      station = createStation({ videoId: r.seedId, title: r.title, artist: r.artist });
    }
  });
  // Every song that starts counts as played on the station.
  $effect(() => {
    player.index;
    const cur = current();
    if (station && cur) noteStart(station, cur);
  });
  // Skips teach the station what to rest.
  $effect(() => {
    const s = player.skip;
    if (s && station) noteSkip(station, s, s.at);
  });
  // Keep the queue topped up (a failed fetch retries on the next song).
  $effect(() => {
    player.index; player.queue.length; player.radio; player.repeat; sound.autoplay;
    topUp();
  });
});
