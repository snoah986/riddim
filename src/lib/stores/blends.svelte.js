// Artist blends the user made with "Combine artists", newest first, kept on
// this computer so they can be played again from Home.
import { makeBlendCard } from '../mixes.js';

const KEY = 'riddim.blends';
const MAX = 12;

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list.filter((b) => Array.isArray(b?.artists) && b.artists.length >= 2) : [];
  } catch { return []; }
}

export const blends = $state({ list: load() });

export function blendCard(artists) {
  return makeBlendCard(artists);
}

export function rememberBlend(card) {
  blends.list = [card, ...blends.list.filter((b) => b.id !== card.id)].slice(0, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(blends.list)); } catch { /* private mode */ }
}

export function forgetBlend(id) {
  blends.list = blends.list.filter((b) => b.id !== id);
  try { localStorage.setItem(KEY, JSON.stringify(blends.list)); } catch { /* private mode */ }
}
