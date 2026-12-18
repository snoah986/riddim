// Sound sheet settings: EQ, levelling, speed, sleep timer, autoplay, smart shuffle.
// Persisted in localStorage; applied to the audio engine on load.

import { get } from '../api.js';
import { toTrack } from '../format.js';
import { toast } from './ui.svelte.js';
import {
  engine, player, current, appendTracks, weaveSuggestions, dropSuggestions,
} from './player.svelte.js';

export const EQ_BANDS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
export const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass boost': [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  'Sub & air': [5, 4, 1, 0, -1, -1, 0, 2, 3, 4],
  Vocal: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1],
  Warm: [3, 3, 2, 1, 0, -1, -1, -2, -2, -3],
  Bright: [-1, -1, 0, 0, 0, 1, 2, 3, 4, 4],
  'Late night': [2, 2, 1, 0, -1, -1, -2, -2, -3, -4],
};

const KEY = 'riddim.sound';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();

export const sound = $state({
  eq: !!saved.eq,
  preset: saved.preset || 'Flat',
  gains: Array.isArray(saved.gains) && saved.gains.length === 10 ? saved.gains : [...EQ_PRESETS.Flat],
  levelling: !!saved.levelling,
  rate: saved.rate || 1,
  autoplay: saved.autoplay ?? true,
  smartShuffle: !!saved.smartShuffle,
  sleep: { mode: null, endsAt: 0, label: '' }, // not persisted
});

function save() {
  const { eq, preset, gains, levelling, rate, autoplay, smartShuffle } = sound;
  try { localStorage.setItem(KEY, JSON.stringify({ eq, preset, gains, levelling, rate, autoplay, smartShuffle })); } catch { /* ignore */ }
}

// Apply saved settings at start-up.
engine.setEq(sound.eq, sound.gains);
engine.setLevelling(sound.levelling);
engine.setRate(sound.rate);

export function setEqOn(on) { sound.eq = on; engine.setEq(on, sound.gains); save(); }
export function setPreset(name) {
  sound.preset = name; sound.gains = [...EQ_PRESETS[name]];
  engine.setEq(sound.eq, sound.gains); save();
}
export function setBand(i, db) {
  sound.gains[i] = db; sound.preset = 'Custom';
  engine.setEq(sound.eq, sound.gains); save();
}
export function setLevelling(on) { sound.levelling = on; engine.setLevelling(on); save(); }
export function setRate(r) { sound.rate = Math.round(r * 20) / 20; engine.setRate(sound.rate); save(); }

// ---- autoplay ----------------------------------------------------------------
let autoplayFor = null;
async function topUp() {
  if (!sound.autoplay || player.repeat !== 'off') return;
  if (player.radio) return;   // a radio station keeps itself going
  const cur = current();
  if (!cur || (cur.source && cur.source !== 'youtube')) return;
  if (player.holdAutoplayFor === cur.videoId) return;
  const left = player.queue.length - 1 - player.index;
  if (left > 1 || autoplayFor === cur.videoId) return;
  autoplayFor = cur.videoId;
  try {
    const res = await get(`/api/mix/${encodeURIComponent(cur.videoId)}`, null, { timeout: 30000 });
    const tracks = (res?.tracks || []).map(toTrack).filter(Boolean).map((t) => ({ ...t, autoplay: true }));
    appendTracks(tracks);
  } catch { autoplayFor = null; }
}
export function setAutoplay(on) { sound.autoplay = on; save(); if (on) topUp(); }

// ---- smart shuffle -------------------------------------------------------------
let wovenFor = null;
async function weave() {
  if (!sound.smartShuffle || !player.shuffle) return;
  const cur = current();
  if (!cur || (cur.source && cur.source !== 'youtube') || wovenFor === cur.videoId) return;
  wovenFor = cur.videoId;
  try {
    const res = await get(`/api/mix/${encodeURIComponent(cur.videoId)}`, null, { timeout: 30000 });
    const n = weaveSuggestions((res?.tracks || []).map(toTrack).filter(Boolean).slice(0, 8));
    if (n) toast(`Smart shuffle added ${n} suggestion${n === 1 ? '' : 's'}`);
  } catch { wovenFor = null; }
}
export function setSmartShuffle(on) {
  sound.smartShuffle = on; save();
  if (on) weave(); else { wovenFor = null; dropSuggestions(); }
}

$effect.root(() => {
  $effect(() => {
    player.index; player.queue.length; player.repeat;
    topUp();
  });
  $effect(() => {
    if (player.shuffle && sound.smartShuffle) weave();
    else if (!player.shuffle) wovenFor = null;
  });
});

// ---- sleep timer -----------------------------------------------------------------
let sleepTimer = 0, tickTimer = 0;
export const SLEEP_OPTIONS = [
  { id: '15', label: '15 min', minutes: 15 },
  { id: '30', label: '30 min', minutes: 30 },
  { id: '45', label: '45 min', minutes: 45 },
  { id: '60', label: '1 hour', minutes: 60 },
  { id: 'end', label: 'End of song' },
];

async function fadeAndPause() {
  const v = player.volume;
  const steps = 40;
  for (let i = 1; i <= steps; i++) {
    engine.setVolume(v * (1 - i / steps));
    await new Promise((r) => setTimeout(r, 200)); // 8 s fade
  }
  engine.pause();
  engine.setVolume(player.volume);
  cancelSleep();
  toast('Sleep timer: paused. Goodnight.');
}

export function setSleep(id) {
  cancelSleep();
  const opt = SLEEP_OPTIONS.find((o) => o.id === id);
  if (!opt) return;
  if (opt.id === 'end') {
    sound.sleep = { mode: 'end', endsAt: 0, label: 'End of song' };
    const startId = current()?.videoId;
    const check = () => {
      const el = engine.el;
      const left = (el.duration || 0) - el.currentTime;
      if (current()?.videoId !== startId || (Number.isFinite(left) && left < 8.5 && left > 0)) { fadeAndPause(); return; }
      tickTimer = setTimeout(check, 500);
    };
    check();
  } else {
    const ms = opt.minutes * 60_000;
    sound.sleep = { mode: 'timer', endsAt: Date.now() + ms, label: opt.label };
    sleepTimer = setTimeout(fadeAndPause, Math.max(0, ms - 8000));
  }
}

export function cancelSleep() {
  clearTimeout(sleepTimer); clearTimeout(tickTimer);
  sound.sleep = { mode: null, endsAt: 0, label: '' };
}
