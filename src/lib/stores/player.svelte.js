// Player: queue, shuffle/repeat, stream resolution, gapless preloading,
// listen recording and the OS media controls (media keys, Windows overlay).
import { api, apiUrl } from '../api.js';
import { AudioEngine } from '../audio/engine.js';
import { applyArtwork, resetTheme } from './theme.svelte.js';
import { toast } from './ui.svelte.js';
import { art } from '../format.js';

export const engine = new AudioEngine();

const PREFS_KEY = 'riddim.player';
const prefs = (() => { try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; } })();

export const player = $state({
  queue: [],                 // tracks in play order
  original: null,            // pre-shuffle order (to restore)
  index: -1,
  playing: false,
  waiting: false,
  position: 0,
  duration: 0,
  buffered: 0,
  volume: prefs.volume ?? 0.8,
  muted: false,
  shuffle: !!prefs.shuffle,
  repeat: prefs.repeat || 'off',            // off | all | one
  transition: prefs.transition || 'gapless',// gapless | crossfade
  crossfadeSeconds: prefs.crossfadeSeconds ?? 6,
  liked: new Set(),
});

export const current = () => player.queue[player.index] || null;

engine.setVolume(player.volume);
engine.setMode(player.transition, player.crossfadeSeconds);

function savePrefs() {
  localStorage.setItem(PREFS_KEY, JSON.stringify({
    volume: player.volume, shuffle: player.shuffle, repeat: player.repeat,
    transition: player.transition, crossfadeSeconds: player.crossfadeSeconds,
  }));
}

// ---- stream URLs -----------------------------------------------------------
const urlCache = new Map();   // key → { url, at }
const URL_TTL = 30 * 60 * 1000;
const keyOf = (t) => `${t.source || 'youtube'}:${t.videoId}`;

async function streamUrl(track) {
  const key = keyOf(track);
  const hit = urlCache.get(key);
  if (hit && Date.now() - hit.at < URL_TTL) return hit.url;
  let url;
  if (track.source === 'soundcloud') url = `/api/soundcloud/audio/${encodeURIComponent(track.videoId)}`;
  else {
    let res;
    try { res = await api.stream(track.videoId); }
    catch (err) {
      // A gone song is final; anything else (a timeout, a provider blip)
      // gets one more try before the player skips it.
      if (err?.status === 410 || err?.status === 400) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1200));
      res = await api.stream(track.videoId);
    }
    if (!res?.url) throw new Error('No stream');
    url = res.url;
  }
  url = apiUrl(url);
  urlCache.set(key, { url, at: Date.now() });
  return url;
}

// ---- playback --------------------------------------------------------------
let loadSeq = 0;
let listenTimer = null;
let listenedFor = null;

export async function playQueue(tracks, startIndex = 0) {
  const list = tracks.filter(Boolean);
  if (!list.length) return;
  player.original = null;
  player.queue = list;
  player.index = Math.min(Math.max(0, startIndex), list.length - 1);
  if (player.shuffle) shuffleRest();
  await loadCurrent();
}

export async function playTrack(track) { await playQueue([track], 0); }

/** Play a list in a fresh random order without changing the shuffle preference. */
export async function playShuffled(tracks) {
  const list = tracks.filter(Boolean);
  if (!list.length) return;
  const shuffled = [...list];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  player.original = null;
  player.queue = shuffled;
  player.index = 0;
  if (player.shuffle) shuffleRest();
  await loadCurrent();
}

async function loadCurrent({ autoplay = true, startAt = 0 } = {}) {
  const track = current();
  if (!track) return;
  const seq = ++loadSeq;
  player.position = 0;
  player.duration = track.duration || 0;
  player.buffered = 0;
  player.waiting = true;
  onTrackStart(track);
  try {
    const url = await streamUrl(track);
    if (seq !== loadSeq) return;
    await engine.load(url, { token: keyOf(track) + '#' + seq, autoplay, startAt });
  } catch (err) {
    if (seq !== loadSeq) return;
    player.waiting = false;
    urlCache.delete(keyOf(track));
    toast(err?.status === 410 ? `“${track.title}” isn’t available any more. Skipping.` : `Couldn’t play “${track.title}”. Skipping.`);
    if (player.index < player.queue.length - 1) { player.index += 1; loadCurrent(); }
    else player.playing = false;
  }
}

function onTrackStart(track) {
  applyArtwork(track.videoId, art(track.thumbnail, 226));
  updateMediaSession(track);
  scheduleListen(track);
  preparedFor = null;
}

export function togglePlay() {
  if (!current()) return;
  if (engine.el.getAttribute('src') == null) { loadCurrent(); return; }
  if (engine.el.paused) engine.play(); else engine.pause();
}

export function next() {
  if (!player.queue.length) return;
  if (player.index < player.queue.length - 1) player.index += 1;
  else if (player.repeat === 'all') player.index = 0;
  else return;
  loadCurrent();
}

export function previous() {
  if (!player.queue.length) return;
  if (engine.el.currentTime > 3 || player.index === 0) { engine.seek(0); return; }
  player.index -= 1;
  loadCurrent();
}

export function seek(seconds) { engine.seek(seconds); player.position = engine.el.currentTime; positionState(true); }
export function seekBy(delta) { seek((engine.el.currentTime || 0) + delta); }

export function setVolume(v) {
  player.volume = Math.min(1, Math.max(0, v));
  if (player.volume > 0) player.muted = false;
  engine.setVolume(player.volume);
  engine.setMuted(player.muted);
  savePrefs();
}
export function toggleMute() { player.muted = !player.muted; engine.setMuted(player.muted); }

export function setTransition(mode, seconds = player.crossfadeSeconds) {
  player.transition = mode;
  player.crossfadeSeconds = seconds;
  engine.setMode(mode, seconds);
  savePrefs();
}

export function toggleShuffle() {
  player.shuffle = !player.shuffle;
  if (player.shuffle) shuffleRest();
  else if (player.original) {
    const cur = current();
    player.queue = player.original;
    player.index = Math.max(0, player.queue.findIndex((t) => t === cur));
    player.original = null;
  }
  refreshPreload();
  savePrefs();
}

function shuffleRest() {
  player.original = player.original || [...player.queue];
  const head = player.queue.slice(0, player.index + 1);
  const rest = player.queue.slice(player.index + 1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  player.queue = [...head, ...rest];
}

export function cycleRepeat() {
  player.repeat = player.repeat === 'off' ? 'all' : player.repeat === 'all' ? 'one' : 'off';
  refreshPreload();
  savePrefs();
}

// ---- queue editing -----------------------------------------------------------
export function playNext(track) {
  if (!current()) return playTrack(track);
  player.queue.splice(player.index + 1, 0, track);
  refreshPreload();
  toast(`Playing “${track.title}” next`);
}

export function addToQueue(track) {
  if (!current()) return playTrack(track);
  player.queue.push(track);
  refreshPreload();
  toast(`Added “${track.title}” to the queue`);
}

export function removeAt(i) {
  if (i === player.index) return;
  const [removed] = player.queue.splice(i, 1);
  if (i < player.index) player.index -= 1;
  refreshPreload();
  toast('Removed from queue', { action: 'Undo', onAction: () => {
    player.queue.splice(i, 0, removed);
    if (i <= player.index) player.index += 1;
    refreshPreload();
  } });
}

export function moveItem(from, to) {
  if (from === to) return;
  const cur = current();
  const [item] = player.queue.splice(from, 1);
  player.queue.splice(to, 0, item);
  player.index = player.queue.indexOf(cur);
  refreshPreload();
}

export function clearUpNext() {
  player.queue = player.queue.slice(0, player.index + 1);
  player.original = null;
  engine.clearPreload();
}

export function jumpTo(i) { player.index = i; loadCurrent(); }

/** Put back the queue and position saved before an update reload. */
export async function restoreSession({ queue, index, position = 0, playing = false }) {
  const list = (queue || []).filter(Boolean);
  if (!list.length || player.queue.length) return;
  player.original = null;
  player.queue = list;
  player.index = Math.min(Math.max(0, index | 0), list.length - 1);
  await loadCurrent({ autoplay: playing, startAt: position > 1 ? position : 0 });
}

// ---- gapless preparation -----------------------------------------------------
let preparedFor = null;
const PRELOAD_AT = 40; // seconds before the end

function upNext() {
  if (player.repeat === 'one') return current();
  if (player.index < player.queue.length - 1) return player.queue[player.index + 1];
  if (player.repeat === 'all' && player.queue.length) return player.queue[0];
  return null;
}

function refreshPreload() { preparedFor = null; engine.clearPreload(); }

async function maybePreload() {
  const nxt = upNext();
  if (!nxt) return;
  const remaining = (engine.el.duration || 0) - engine.el.currentTime;
  const token = keyOf(nxt) + '#next';
  if (preparedFor === token) return;
  // Resolve the URL early (extraction can take a few seconds), load the audio later.
  if (remaining > PRELOAD_AT) { streamUrl(nxt).catch(() => {}); return; }
  preparedFor = token;
  try { engine.preload(await streamUrl(nxt), token); }
  catch { preparedFor = null; }
}

engine.addEventListener('advance', () => {
  // The idle deck has taken over: move the queue pointer to match.
  if (player.repeat !== 'one') {
    player.index = player.index < player.queue.length - 1 ? player.index + 1 : 0;
  }
  loadSeq++;
  player.position = 0;
  player.duration = current()?.duration || 0;
  onTrackStart(current());
});

engine.addEventListener('ended', () => {
  if (player.repeat === 'one') { engine.seek(0); engine.play(); return; }
  if (player.index < player.queue.length - 1 || player.repeat === 'all') next();
  else { player.playing = false; }
});

engine.addEventListener('time', () => {
  const el = engine.el;
  player.position = el.currentTime || 0;
  if (Number.isFinite(el.duration) && el.duration > 0) player.duration = el.duration;
  maybePreload();
  positionState();
});
engine.addEventListener('buffer', () => { player.buffered = engine.bufferedEnd; });
engine.addEventListener('state', (e) => {
  player.playing = !!e.detail?.playing;
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused';
  positionState(true);
});
engine.addEventListener('waiting', (e) => { player.waiting = !!e.detail?.waiting; });
engine.addEventListener('deckerror', (e) => {
  const { active } = e.detail || {};
  if (!active) { refreshPreload(); return; }   // a failed preload: retry later
  const track = current();
  if (track) urlCache.delete(keyOf(track));
  toast(track ? `Couldn’t play “${track.title}”. Skipping.` : 'Playback failed.');
  next();
});

// ---- listen history (feeds Home shelves and stats) ---------------------------
function scheduleListen(track) {
  flushListen();
  clearInterval(listenTimer);
  listenedFor = { key: keyOf(track), videoId: track.videoId, seconds: 0, sent: false, reported: 0 };
  if (track.source === 'soundcloud') return;
  listenTimer = setInterval(() => {
    if (!player.playing || !listenedFor) return;
    listenedFor.seconds += 1;
    if (!listenedFor.sent && listenedFor.seconds >= 30) {
      listenedFor.sent = true;
      listenedFor.reported = 30;
      api.listen({
        video_id: track.videoId, title: track.title, artist: track.artist, album: track.album,
        thumbnail_url: track.thumbnail, listen_duration_seconds: 30,
        track_duration_seconds: Math.round(player.duration || track.duration || 0),
      }).catch(() => {});
    } else if (listenedFor.sent && listenedFor.seconds - listenedFor.reported >= 60) {
      flushListen();
    }
  }, 1000);
}

// Real time heard (for Wrapped): the listen row starts at 30s and grows.
function flushListen() {
  const heard = listenedFor;
  if (!heard?.sent || heard.seconds <= heard.reported) return;
  heard.reported = heard.seconds;
  api.listenProgress({ video_id: heard.videoId, listen_duration_seconds: heard.seconds }).catch(() => {});
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', flushListen);

// ---- likes -----------------------------------------------------------------
export async function loadLikes() {
  try {
    const res = await api.liked();
    const tracks = res?.tracks || res?.songs || [];
    player.liked = new Set(tracks.map((t) => t.videoId || t.id).filter(Boolean));
  } catch { /* signed out */ }
}

export async function toggleLike(track = current()) {
  if (!track) return;
  const liked = player.liked.has(track.videoId);
  const nextSet = new Set(player.liked);
  if (liked) nextSet.delete(track.videoId); else nextSet.add(track.videoId);
  player.liked = nextSet;
  try { await api.rate(track.videoId, liked ? 'INDIFFERENT' : 'LIKE'); }
  catch (err) {
    const revert = new Set(player.liked);
    if (liked) revert.add(track.videoId); else revert.delete(track.videoId);
    player.liked = revert;
    toast(err?.message || 'Couldn’t update your likes.');
  }
}

// ---- OS media controls ---------------------------------------------------------
function updateMediaSession(track) {
  if (!('mediaSession' in navigator) || !track) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album || '',
    artwork: track.thumbnail ? [
      { src: art(track.thumbnail, 256), sizes: '256x256', type: 'image/jpeg' },
      { src: art(track.thumbnail, 544), sizes: '544x544', type: 'image/jpeg' },
    ] : [],
  });
}

let lastPositionPush = 0;
function positionState(force = false) {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const now = performance.now();
  if (!force && now - lastPositionPush < 1000) return;
  lastPositionPush = now;
  const duration = engine.el.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  try {
    navigator.mediaSession.setPositionState({ duration, playbackRate: engine.rate || 1, position: Math.min(duration, engine.el.currentTime || 0) });
  } catch { /* ignore */ }
}

if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch { /* unsupported */ } };
  set('play', () => engine.play());
  set('pause', () => engine.pause());
  set('nexttrack', () => next());
  set('previoustrack', () => previous());
  set('seekto', (d) => d.seekTime != null && seek(d.seekTime));
  set('seekforward', (d) => seekBy(d.seekOffset || 10));
  set('seekbackward', (d) => seekBy(-(d.seekOffset || 10)));
  set('stop', () => engine.pause());
}

export function stopAll() {
  engine.pause();
  engine.clearPreload();
  if ('mediaSession' in navigator) {
    try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } catch { /* ignore */ }
  }
  player.queue = [];
  player.index = -1;
  resetTheme();
}

// ---- Sound sheet: autoplay and smart shuffle -------------------------------
/** Append tracks to the end of the queue quietly (autoplay). */
export function appendTracks(tracks) {
  const have = new Set(player.queue.map((t) => t.videoId));
  const fresh = tracks.filter((t) => t && !have.has(t.videoId));
  if (!fresh.length) return 0;
  player.queue.push(...fresh);
  if (player.original) player.original.push(...fresh);
  refreshPreload();
  return fresh.length;
}

/** Smart shuffle: weave suggested tracks into up next, about one in every three. */
export function weaveSuggestions(tracks) {
  const have = new Set(player.queue.map((t) => t.videoId));
  const fresh = tracks.filter((t) => t && !have.has(t.videoId)).map((t) => ({ ...t, suggested: true }));
  if (!fresh.length || player.index < 0) return 0;
  const head = player.queue.slice(0, player.index + 1);
  const rest = player.queue.slice(player.index + 1).filter((t) => !t.suggested);
  const out = [];
  let k = 0;
  for (let i = 0; i < rest.length; i++) {
    out.push(rest[i]);
    if (i % 2 === 1 && k < fresh.length) out.push(fresh[k++]);
  }
  while (k < fresh.length && out.length < rest.length + 8) out.push(fresh[k++]);
  player.queue = [...head, ...out];
  refreshPreload();
  return k;
}

/** Remove smart-shuffle suggestions from up next. */
export function dropSuggestions() {
  const head = player.queue.slice(0, player.index + 1);
  const rest = player.queue.slice(player.index + 1).filter((t) => !t.suggested);
  if (head.length + rest.length === player.queue.length) return;
  player.queue = [...head, ...rest];
  refreshPreload();
}
