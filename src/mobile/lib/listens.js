// Songs played on the phone itself count towards history and Wrapped, the same
// way the desktop counts them: a listen at 30 seconds heard, then the real
// time heard every minute and when the song changes. Songs the phone only
// controls on the computer are counted by the computer.
import { S, request } from './app.svelte.js';

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
let heard = null;
let timer = null;

function post(path, body) {
  return request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), retry: false, timeout: 8000 }).catch(() => {});
}

function flush() {
  if (!heard?.sent || heard.seconds <= heard.reported) return;
  heard.reported = heard.seconds;
  post('/api/track/listen/progress', { video_id: heard.id, listen_duration_seconds: heard.seconds });
}

function tick() {
  const track = S.local;
  const id = track && (track.videoId || track.id);
  if (!id || !YT_ID.test(String(id)) || track.source === 'soundcloud') { flush(); heard = null; return; }
  if (!heard || heard.id !== id) { flush(); heard = { id, track: { ...track }, seconds: 0, sent: false, reported: 0 }; }
  if (S.localPaused || !S.token) return;
  heard.seconds += 1;
  if (!heard.sent && heard.seconds >= 30) {
    heard.sent = true;
    heard.reported = 30;
    const t = heard.track;
    post('/api/track/listen', {
      video_id: id, title: t.title || 'Unknown title', artist: t.artist || 'Unknown artist', album: t.album || '',
      thumbnail_url: t.thumbnail || t.art || '', listen_duration_seconds: 30,
      track_duration_seconds: Math.round(S.localDuration || t.duration || 0),
    });
  } else if (heard.sent && heard.seconds - heard.reported >= 60) flush();
}

export function startListenLog() {
  if (timer) return;
  timer = setInterval(tick, 1000);
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}
