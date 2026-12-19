// "Choose video…": when Riddim picks the wrong music video for a song (or
// can't find one), list what YouTube has and let the user choose, paste a
// link, or say the song has no video.
//
//   GET  /api/track-video/<id>/candidates?title&artist&audio_duration
//        -> { candidates: [{ videoId, title, channel, duration, thumbnail, score, linked }], linked, current, source }
//   POST /api/track-video/<id>/choose  { video_id } | { url } | { none: true }

import { get, post, ApiError } from '../api.js';
import { forgetVideo } from '../theatre.js';
import { toast } from './ui.svelte.js';

export const videoPick = $state({
  open: false,
  track: null,
  loading: false,
  busy: false,
  error: '',
  candidates: [],
  current: null,  // the video the song uses now
  source: '',     // how it was found: linked | search | manual | manual-none | miss
  version: 0,     // bumped after a choice so players look the video up again
});

// ApiError messages are already made friendly by api.js; anything else (a
// dropped connection) gets the fallback, so no raw error text is shown.
const say = (err, fallback) => (err instanceof ApiError && err.message) || fallback;
const meta = (t) => ({ title: t.title, artist: t.artist, audio_duration: t.duration ? Math.round(t.duration) : undefined });

export async function openVideoPick(track) {
  if (!track || (track.source && track.source !== 'youtube')) return;
  Object.assign(videoPick, { open: true, track, loading: true, busy: false, error: '', candidates: [], current: null, source: '' });
  try {
    const r = await get(`/api/track-video/${encodeURIComponent(track.videoId)}/candidates`, meta(track), { timeout: 30000 });
    if (videoPick.track !== track) return;
    const seen = new Set();
    const list = (r?.candidates || []).filter((c) => c?.videoId && !seen.has(c.videoId) && seen.add(c.videoId));
    Object.assign(videoPick, { candidates: list, current: r?.current || null, source: r?.source || '' });
  } catch (err) {
    if (videoPick.track === track) videoPick.error = say(err, 'Couldn’t look up videos for this song.');
  } finally {
    if (videoPick.track === track) videoPick.loading = false;
  }
}

export function closeVideoPick() { videoPick.open = false; }

/** @param {{ video_id?: string, url?: string, none?: boolean }} choice */
export async function chooseVideo(choice) {
  const track = videoPick.track;
  if (!track || videoPick.busy) return;
  videoPick.busy = true; videoPick.error = '';
  try {
    const r = await post(`/api/track-video/${encodeURIComponent(track.videoId)}/choose`, { ...choice, ...meta(track) });
    forgetVideo(track.videoId);
    videoPick.version++;
    videoPick.open = false;
    toast(r?.has_video ? 'Video changed' : 'This song will show its cover instead of a video');
  } catch (err) {
    videoPick.error = say(err, 'Couldn’t save that choice.');
  } finally {
    videoPick.busy = false;
  }
}
