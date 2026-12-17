// Album-art colour extraction for the accent and the ambient wash.
//
// The cover is drawn into a tiny canvas once per song; everything else is
// arithmetic on ~1,000 pixels, so it costs well under a millisecond. The wash
// image is pre-blurred here at 48×48 and stretched by CSS, which looks the
// same as a live blur over a 6K window at a fraction of the GPU cost.

const SIZE = 40;

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l * 255, l * 255, l * 255].map(Math.round);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
}

const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
const parseHex = (h) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

/** Clamp a colour so it reads as a bright accent on a dark wash. */
export function accentFrom(rgb) {
  let [h, s, l] = rgbToHsl(...rgb);
  if (s < 0.12) { s = Math.max(s, 0.08); l = 0.86; }            // grey covers: soft near-white
  else { s = Math.min(1, Math.max(s, 0.55)); l = Math.min(0.78, Math.max(l, 0.64)); }
  return hslToRgb(h, s, l);
}

/** A deep, readable version of a colour for the wash. */
function washFrom(rgb, depth) {
  let [h, s, l] = rgbToHsl(...rgb);
  s = Math.min(0.85, s * 1.1);
  l = Math.min(depth, Math.max(0.06, l * 0.55));
  return hslToRgb(h, s, l);
}

/**
 * Extract { accent, ambient, shadow, neutral } (hex, the backend's palette
 * shape) plus the derived wash stops and a pre-blurred wash image.
 */
export async function extractPalette(url) {
  const img = await loadImage(url);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE); // throws if the art is cross-origin tainted

  // Bucket by hue/lightness; weight saturated pixels so a small vivid area beats a big dull one.
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const [h, s, l] = rgbToHsl(r, g, b);
    if (l < 0.04 || l > 0.97) continue;
    const key = s < 0.12 ? `g${Math.round(l * 6)}` : `${Math.round(h / 24)}:${Math.round(l * 4)}`;
    const weight = 1 + s * 3;
    const bucket = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0, w: 0, s: 0 };
    bucket.r += r; bucket.g += g; bucket.b += b; bucket.n += 1; bucket.w += weight; bucket.s += s;
    buckets.set(key, bucket);
  }
  const ranked = [...buckets.values()]
    .map((b) => ({ rgb: [b.r / b.n, b.g / b.n, b.b / b.n].map(Math.round), w: b.w, s: b.s / b.n }))
    .sort((a, b) => b.w - a.w);
  const primary = ranked[0]?.rgb || [92, 200, 255];
  const vivid = ranked.find((c) => c.s > 0.25)?.rgb || primary;
  const second = ranked.find((c) => Math.abs(rgbToHsl(...c.rgb)[0] - rgbToHsl(...primary)[0]) > 30)?.rgb || ranked[1]?.rgb || primary;
  const third = ranked[2]?.rgb || second;

  return {
    accent: hex(accentFrom(vivid)),
    ambient: hex(washFrom(primary, 0.3)),
    shadow: hex(washFrom(second, 0.22)),
    neutral: hex(washFrom(third, 0.16)),
    washImage: blurredWash(img),
  };
}

function blurredWash(img) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const ctx = canvas.getContext('2d');
    ctx.filter = 'blur(5px) saturate(1.25)';
    ctx.drawImage(img, -6, -6, 60, 60);
    return canvas.toDataURL('image/webp', 0.8);
  } catch {
    return null;
  }
}

/** Turn a stored/extracted palette into the CSS variables the UI reads. */
export function paletteToVars(palette) {
  const accent = parseHex(palette?.accent);
  const w1 = parseHex(palette?.ambient);
  if (!accent || !w1) return null;
  const w2 = parseHex(palette?.shadow) || w1;
  const w3 = parseHex(palette?.neutral) || w2;
  const a = accentFrom(accent); // re-clamp stored values too
  const [, , l] = rgbToHsl(...a);
  return {
    '--accent': hex(a),
    '--accent-rgb': a.join(' '),
    '--accent-ink': l > 0.7 ? '#06090c' : '#050506',
    '--wash-1': washFrom(w1, 0.3).join(' '),
    '--wash-2': washFrom(w2, 0.22).join(' '),
    '--wash-3': washFrom(w3, 0.16).join(' '),
  };
}
