// Get songs ready before they are clicked. Finding a YouTube song's stream is
// most of the wait between a click and sound, so the app asks the engine to
// find it early for songs the user is about to play: the row under the
// pointer, the top search results, and the next songs in the queue. The click
// then finds the stream ready and playback starts at once.
import { api } from './api.js';

const DONE_FOR = 2 * 60 * 60 * 1000;   // the engine keeps a found stream for 3 hours
const asked = new Map();                // videoId -> when it was asked for
let pending = new Set();
let timer = null;

const isYouTube = (t) => t && t.videoId && (!t.source || t.source === 'youtube') && /^[\w-]{11}$/.test(t.videoId);

/** Ask the engine to get these songs ready (batched, never twice in a while). */
export function warm(tracks) {
  const now = Date.now();
  for (const t of [].concat(tracks || [])) {
    if (!isYouTube(t)) continue;
    const at = asked.get(t.videoId);
    if (at && now - at < DONE_FOR) continue;
    asked.set(t.videoId, now);
    pending.add(t.videoId);
  }
  if (!pending.size || timer) return;
  timer = setTimeout(() => {
    const ids = [...pending].slice(0, 8);
    pending = new Set([...pending].slice(8));
    timer = null;
    api.warm(ids).catch(() => ids.forEach((id) => asked.delete(id)));
    if (pending.size) warm([]);
  }, 60);
}

/** Hover intent: warm a song once the pointer rests on it briefly. */
export function warmOnHover(getTrack) {
  let hold = null;
  return {
    enter() { clearTimeout(hold); hold = setTimeout(() => warm(getTrack()), 120); },
    leave() { clearTimeout(hold); },
  };
}
