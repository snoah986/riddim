// Settings sheet state and the app-wide preferences it controls.
// Appearance and window preferences live in localStorage; playback quality and
// the download cache limit live in the backend (GET/POST /api/settings).

import '../../styles/appearance.css';
import { get, post } from '../api.js';
import { toast } from './ui.svelte.js';

export const TABS = [
  { id: 'playback', label: 'Playback' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'phone', label: 'Phone & Remote' },
  { id: 'party', label: 'Party' },
  { id: 'account', label: 'Account' },
  { id: 'window', label: 'Window' },
  { id: 'about', label: 'About' },
];

export const settingsUi = $state({ open: false, tab: 'playback' });
export function openSettings(tab) { settingsUi.open = true; if (tab) settingsUi.tab = tab; }
export function closeSettings() { settingsUi.open = false; }

const KEY = 'riddim.prefs';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();

export const prefs = $state({
  density: saved.density || 'comfortable', // comfortable | compact
  uiScale: saved.uiScale || 1,             // 0.9 | 1 | 1.1 | 1.2
  living: saved.living ?? false,
  pulse: saved.pulse ?? true,
  videoBackdrop: saved.videoBackdrop ?? true,
  // X quits by default. New key so an old saved "on" from when hiding was the
  // default doesn't carry over; turn it on in Settings › Window to keep playing.
  keepInTray: saved.keepInTray ?? false,
});

function save() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignore */ } }

function apply() {
  const root = document.documentElement;
  if (prefs.density === 'compact') root.dataset.density = 'compact'; else delete root.dataset.density;
  root.dataset.living = prefs.living ? 'on' : 'off';
  root.style.zoom = prefs.uiScale === 1 ? '' : String(prefs.uiScale);
}

export function setPref(key, value) {
  prefs[key] = value;
  save();
  apply();
  if (key === 'keepInTray') syncCloseToTray();
}

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function syncCloseToTray() {
  if (!isTauri) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_close_to_tray', { enabled: prefs.keepInTray });
  } catch { /* older shell */ }
}

// ---- Start with Windows (autostart plugin) ----------------------------------
export const autostart = $state({ available: isTauri, enabled: false });
export async function loadAutostart() {
  if (!isTauri) return;
  try { const m = await import('@tauri-apps/plugin-autostart'); autostart.enabled = await m.isEnabled(); } catch { autostart.available = false; }
}
export async function setAutostart(on) {
  if (!isTauri) return;
  try {
    const m = await import('@tauri-apps/plugin-autostart');
    if (on) await m.enable(); else await m.disable();
    autostart.enabled = await m.isEnabled();
  } catch { toast('Couldn’t change start-up settings.'); }
}

// ---- backend settings ----------------------------------------------------------
export const backend = $state({ loaded: false, quality: 'high', cacheLimit: 0, cache: null });
export async function loadBackendSettings() {
  try {
    const s = await get('/api/settings');
    backend.quality = s.quality || 'high';
    backend.cacheLimit = s.cache_limit_bytes || 0;
    backend.cache = s.cache || null;
    backend.loaded = true;
  } catch { /* shown as unavailable */ }
}
export async function saveBackendSetting(body) {
  try {
    const s = await post('/api/settings', body);
    backend.quality = s.quality; backend.cacheLimit = s.cache_limit_bytes; backend.cache = s.cache;
  } catch (err) { toast(err?.message || 'Couldn’t save that setting.'); }
}

// Apply at start-up.
if (typeof document !== 'undefined') { apply(); syncCloseToTray(); }
