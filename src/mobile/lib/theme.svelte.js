// Album tint for the phone: the same palette code as the desktop
// (src/lib/color/palette.js) writes the same CSS variables. The desktop's
// theme store is not reused because it saves palettes to the backend, which a
// paired phone may not call.

import { extractPalette, paletteToVars } from '../../lib/color/palette.js';

export const wash = $state({ image: null, key: 0, on: false });

const cache = new Map();
let current = '';

function apply(entry) {
  const root = document.documentElement.style;
  if (!entry) {
    for (const k of ['--accent', '--accent-rgb', '--accent-ink', '--wash-1', '--wash-2', '--wash-3']) root.removeProperty(k);
    root.setProperty('--wash-opacity', '0');
    wash.image = null; wash.on = false; wash.key += 1;
    return;
  }
  for (const [k, v] of Object.entries(entry.vars)) root.setProperty(k, v);
  root.setProperty('--wash-opacity', '1');
  wash.image = entry.image; wash.on = true; wash.key += 1;
}

/** Tint the app from a track's cover; falls back to the palette the desktop sent. */
export async function applyCover(track) {
  const id = track && (track.videoId || track.id) ? String(track.videoId || track.id) : '';
  if (id === current) return;
  current = id;
  if (!id) { apply(null); return; }
  let entry = cache.get(id);
  if (!entry) {
    let extracted = null;
    if (track.thumbnail) {
      try { extracted = await extractPalette(track.thumbnail); } catch { extracted = null; }
    }
    if (extracted) {
      const { washImage, ...palette } = extracted;
      entry = { vars: paletteToVars(palette), image: washImage };
    } else {
      const vars = paletteToVars(track.palette);
      entry = vars ? { vars, image: null } : null;
    }
    if (entry && entry.vars) cache.set(id, entry);
    else entry = null;
  }
  if (current !== id) return; // a newer song won the race
  if (entry) apply(entry);
  else {
    // No readable cover: keep the ice-blue fallback but still show a soft wash.
    apply(null);
    document.documentElement.style.setProperty('--wash-opacity', '0.6');
    wash.on = true;
  }
}
