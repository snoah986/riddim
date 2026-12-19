// Theatre mode: find the music video for a track and keep it in step with the audio.
//
//   GET /api/track-video/<id>?title&artist&audio_duration  -> { has_video, video_id }
//   GET /api/video-offset?video_id&audio_duration&title&artist -> { intro_offset }
//        (seconds of video before the song starts: videoTime = audioTime + intro_offset)
//   GET /api/video-stream/<video_id> -> { proxy_url }  (same-origin relay with Range support)
//
// The video element is always muted. Audio stays on the Web Audio engine.

import { get, apiUrl } from './api.js';

const cache = new Map(); // track videoId -> Promise<{ src, offset } | null>

export function findVideo(track) {
  if (!track || (track.source && track.source !== 'youtube')) return Promise.resolve(null);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(null);
  if (cache.has(track.videoId)) return cache.get(track.videoId);
  const job = resolve(track).catch(() => null);
  cache.set(track.videoId, job);
  // Failures are not remembered for long, so a flaky moment doesn't stick.
  job.then((r) => { if (!r) setTimeout(() => cache.delete(track.videoId), 60_000); });
  return job;
}

/** Drop a track's looked-up video, e.g. after the user chose a different one. */
export function forgetVideo(id) { cache.delete(id); }

async function resolve(track) {
  const meta = { title: track.title, artist: track.artist, audio_duration: track.duration ? Math.round(track.duration) : undefined };
  const found = await get(`/api/track-video/${encodeURIComponent(track.videoId)}`, meta, { timeout: 20000 });
  if (!found?.has_video || !found.video_id) return null;
  const [offset, stream] = await Promise.all([
    get('/api/video-offset', { video_id: found.video_id, ...meta }, { timeout: 20000 }).catch(() => null),
    get(`/api/video-stream/${encodeURIComponent(found.video_id)}`, null, { timeout: 30000 }),
  ]);
  const path = stream?.proxy_url || (found.video_id && `/api/video-proxy/${encodeURIComponent(found.video_id)}`);
  if (!path) return null;
  return { videoId: found.video_id, src: apiUrl(path), offset: Number(offset?.intro_offset) || 0 };
}

/**
 * Keep a <video> in step with an audio clock.
 * Large drift → jump; small drift → nudge playbackRate so it never stutters.
 * @param {HTMLVideoElement} video
 * @param {() => { time: number, playing: boolean, rate?: number }} clock
 * @param {number} offset seconds
 * @returns {() => void} stop
 */
export function syncVideo(video, clock, offset = 0) {
  let raf = 0, last = 0;
  const step = (ts) => {
    raf = requestAnimationFrame(step);
    if (ts - last < 120) return;
    last = ts;
    const { time, playing, rate = 1 } = clock();
    if (video.readyState < 2 && !video.seeking) { if (!playing && !video.paused) video.pause(); return; }
    const target = time + offset;
    if (Number.isFinite(video.duration) && target > video.duration - 0.05) { if (!video.paused) video.pause(); return; }
    if (target < 0) { if (!video.paused) video.pause(); video.currentTime = 0; return; }
    const drift = video.currentTime - target;
    if (Math.abs(drift) > 0.6) { video.currentTime = target; video.playbackRate = rate; }
    else if (Math.abs(drift) > 0.06) video.playbackRate = rate * (drift > 0 ? 0.95 : 1.05);
    else video.playbackRate = rate;
    if (playing && video.paused) video.play().catch(() => {});
    if (!playing && !video.paused) video.pause();
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
