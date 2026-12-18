// Phone remote bridge: the desktop player is the source of truth for paired
// phones. It publishes its state and carries out the phone's commands.
//
//   POST /api/remote/state          <- what is playing, the clock, the queue
//   GET  /api/remote/state          -> { ..., pending_commands: [{ id, action, payload }] }
//   GET  /api/remote/wait?since=N   -> held open until a command newer than N arrives
//   POST /api/remote/commands/ack   <- { ids } of commands already carried out
//
// Commands (backend REMOTE_ACTIONS): toggle_play, set_playing, previous, next,
// seek, set_volume, toggle_shuffle, toggle_repeat, play_track, queue_track,
// queue_remove, queue_move, queue_clear, play_next.

import { get, post } from '../api.js';
import { toTrack } from '../format.js';
import {
  player, current, engine, togglePlay, next, previous, seek, setVolume,
  toggleShuffle, cycleRepeat, addToQueue, playNext, removeAt, moveItem, clearUpNext, jumpTo, playTrack,
} from './player.svelte.js';

const QUEUE_LIMIT = 100;           // the backend keeps at most 100 queue rows
const HEARTBEAT_MS = 5000;         // clock refresh while playing
let started = false;
let lastId = 0;                    // newest command already seen
let queueOffset = 0;               // index in player.queue of the first published row
let publishTimer = null;
let heartbeat = null;

const id = (t) => t && (t.videoId || t.id);

function slim(track) {
  if (!track) return null;
  return {
    videoId: track.videoId, id: track.videoId, title: track.title, artist: track.artist || '',
    album: track.album || '', thumbnail: track.thumbnail || null,
    duration: Number(track.duration) || 0, source: track.source || 'youtube',
  };
}

function snapshot() {
  const q = player.queue;
  // More than 100 rows: publish a window that starts at the playing song, so
  // the phone's row numbers still map back onto the real queue.
  queueOffset = q.length > QUEUE_LIMIT ? Math.max(0, Math.min(player.index, q.length - QUEUE_LIMIT)) : 0;
  const el = engine.el;
  const duration = Number.isFinite(el?.duration) && el.duration > 0 ? el.duration : (player.duration || 0);
  return {
    current_track: slim(current()),
    is_playing: !!player.playing,
    current_time: Number(el?.currentTime) || player.position || 0,
    duration,
    volume: player.muted ? 0 : player.volume,
    shuffle: !!player.shuffle,
    repeat: player.repeat || 'off',
    crossfade: player.transition === 'crossfade',
    crossfade_seconds: Number(player.crossfadeSeconds) || 0,
    queue: q.slice(queueOffset, queueOffset + QUEUE_LIMIT).map(slim),
  };
}

function publishNow() {
  clearTimeout(publishTimer);
  publishTimer = null;
  post('/api/remote/state', snapshot(), { timeout: 6000 }).catch(() => { /* engine away; next change retries */ });
}

/** Publish soon; bursts of changes (a skip, a queue edit) send one report. */
export function publishSoon(delay = 150) {
  if (!started) return;
  clearTimeout(publishTimer);
  publishTimer = setTimeout(publishNow, delay);
}

function queueIndexOf(trackId) {
  return player.queue.findIndex((t) => id(t) === trackId);
}

function run(command) {
  const { action, payload } = command;
  switch (action) {
    case 'toggle_play': togglePlay(); break;
    case 'set_playing':
      if (payload === true && !player.playing) togglePlay();
      else if (payload === false && player.playing) togglePlay();
      break;
    case 'next': next(); break;
    case 'previous': previous(); break;
    case 'seek': if (Number.isFinite(Number(payload))) seek(Number(payload)); break;
    case 'set_volume': if (Number.isFinite(Number(payload))) setVolume(Number(payload)); break;
    case 'toggle_shuffle': toggleShuffle(); break;
    case 'toggle_repeat': cycleRepeat(); break;
    case 'play_track': {
      const track = toTrack(payload);
      if (!track) break;
      // A row from the queue jumps there; anything else plays next, now.
      const at = queueIndexOf(track.videoId);
      if (at >= 0) { jumpTo(at); break; }
      if (!current()) { playTrack(track); break; }
      player.queue.splice(player.index + 1, 0, track);
      jumpTo(player.index + 1);
      break;
    }
    case 'queue_track': { const track = toTrack(payload); if (track) addToQueue(track); break; }
    case 'play_next': { const track = toTrack(payload); if (track) playNext(track); break; }
    case 'queue_remove': {
      const at = queueIndexOf(payload);
      if (at >= 0 && at !== player.index) removeAt(at);
      break;
    }
    case 'queue_move': {
      const from = Number(payload?.from) + queueOffset, to = Number(payload?.to) + queueOffset;
      const n = player.queue.length;
      if (Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= 0 && from < n && to < n) moveItem(from, to);
      break;
    }
    case 'queue_clear': clearUpNext(); break;
    default: break;
  }
}

async function handle(commands) {
  const fresh = (commands || []).filter((c) => c && Number(c.id) > lastId).sort((a, b) => a.id - b.id);
  if (!fresh.length) return;
  for (const command of fresh) {
    lastId = Math.max(lastId, Number(command.id));
    try { run(command); } catch { /* one bad command must not stop the rest */ }
  }
  post('/api/remote/commands/ack', { ids: fresh.map((c) => c.id) }, { timeout: 6000 }).catch(() => {});
  publishSoon(60);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function listen() {
  // Commands left from before this window opened are carried out once.
  try { const state = await get('/api/remote/state', null, { timeout: 8000 }); await handle(state?.pending_commands); } catch { /* engine starting */ }
  for (;;) {
    try {
      const state = await get('/api/remote/wait', { since: lastId, timeout: 15 }, { timeout: 25000 });
      await handle(state?.pending_commands);
    } catch {
      await sleep(2000);
    }
  }
}

/** Start the bridge once, from the desktop app's root component. */
export function initRemoteBridge() {
  if (started) return;
  started = true;
  listen();
  publishNow();
  // Any change a phone shows is published at once.
  $effect.root(() => {
    $effect(() => {
      void id(current()); void player.playing; void player.volume; void player.muted;
      void player.shuffle; void player.repeat; void player.transition; void player.crossfadeSeconds;
      void player.duration; void player.queue.length; void player.index;
      for (const t of player.queue) void id(t);
      publishSoon();
    });
  });
  // The clock moves on its own; refresh it while playing.
  heartbeat = setInterval(() => { if (player.playing) publishNow(); }, HEARTBEAT_MS);
  // A seek on the desktop moves the phone's bar too.
  for (const deck of engine.decks) deck.el.addEventListener('seeked', () => { if (deck === engine.current) publishSoon(60); });
}
