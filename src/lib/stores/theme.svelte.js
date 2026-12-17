// Album-tinted theme: writes the palette into CSS variables on <html>.
import { api } from '../api.js';
import { extractPalette, paletteToVars } from '../color/palette.js';

export const theme = $state({
  playing: false,           // wash shows only while a song is loaded
  washImage: null,
  washKey: 0,               // bumps on every song change (crossfades the layers)
});

const cache = new Map();
let current = null;

export async function applyArtwork(videoId, artworkUrl) {
  current = videoId;
  let entry = cache.get(videoId);
  if (!entry) {
    entry = await resolvePalette(videoId, artworkUrl);
    if (entry) cache.set(videoId, entry);
  }
  if (current !== videoId) return; // a newer song won the race
  if (!entry) { resetTheme(); theme.playing = true; return; }
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(entry.vars)) root.setProperty(k, v);
  root.setProperty('--wash-opacity', '1');
  theme.washImage = entry.washImage;
  theme.washKey += 1;
  theme.playing = true;
}

async function resolvePalette(videoId, artworkUrl) {
  let extracted = null;
  if (artworkUrl) {
    try { extracted = await extractPalette(artworkUrl); } catch { extracted = null; }
  }
  if (extracted) {
    const { washImage, ...palette } = extracted;
    // Cache in the backend so the phone and the stats share the same colours.
    if (/^[\w-]{11}$/.test(videoId)) api.savePalette(videoId, palette).catch(() => {});
    return { vars: paletteToVars(palette), washImage };
  }
  try {
    const stored = (await api.getPalette(videoId))?.palette;
    const vars = paletteToVars(stored);
    return vars ? { vars, washImage: null } : null;
  } catch {
    return null;
  }
}

export function resetTheme() {
  const root = document.documentElement.style;
  for (const k of ['--accent', '--accent-rgb', '--accent-ink', '--wash-1', '--wash-2', '--wash-3']) root.removeProperty(k);
  root.setProperty('--wash-opacity', '0');
  theme.washImage = null;
  theme.playing = false;
  theme.washKey += 1;
}
