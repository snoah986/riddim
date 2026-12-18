// Riddim Wrapped share cards, drawn on a canvas so they save and share as a
// PNG. Shared by the desktop page and the phone app; each passes its own
// `loadImage(url)` (covers come through the backend, so the canvas is never
// tainted and toBlob always works).
//
// 1080 × 1920: the size Stories and most chat apps show full screen.

export const CARD_W = 1080;
export const CARD_H = 1920;

export const CARD_KINDS = [
  { id: 'summary', label: 'Minutes' },
  { id: 'artists', label: 'Top artists' },
  { id: 'songs', label: 'Top songs' },
  { id: 'vibe', label: 'Your vibe' },
];

const FONT = "'Inter Variable', Inter, 'Segoe UI', system-ui, sans-serif";
const nf = new Intl.NumberFormat('en-GB');
export const plays = (n) => `${nf.format(n || 0)} ${n === 1 ? 'play' : 'plays'}`;

export function hourLabel(hour) {
  const h = Number(hour) || 0;
  const twelve = h % 12 || 12;
  return `${twelve}${h < 12 ? 'am' : 'pm'}`;
}

export function changeLine(data) {
  const p = data?.change?.percent;
  if (p === null || p === undefined) return '';
  const what = data.period === 'week' ? 'the week before' : 'the year before';
  if (p === 0) return `Same as ${what}`;
  return `${p > 0 ? '+' : '−'}${Math.abs(p)}% on ${what}`;
}

function hexToRgb(colour) {
  const value = String(colour || '').trim();
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = value.match(/(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3]];
  return [92, 200, 255];
}

function font(weight, size) { return `${weight} ${size}px ${FONT}`; }

function fit(ctx, text, maxWidth) {
  let value = String(text ?? '');
  if (ctx.measureText(value).width <= maxWidth) return value;
  while (value.length > 1 && ctx.measureText(value + '…').width > maxWidth) value = value.slice(0, -1);
  return value.trimEnd() + '…';
}

/** Shrink the font until one line fits, between max and min sizes. */
function fitSize(ctx, text, weight, max, min, maxWidth) {
  let size = max;
  ctx.font = font(weight, size);
  while (size > min && ctx.measureText(text).width > maxWidth) { size -= 4; ctx.font = font(weight, size); }
  return size;
}

function wrap(ctx, text, maxWidth, maxLines) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = fit(ctx, lines[maxLines - 1] + '…', maxWidth); }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx, image, x, y, size, { circle = false, radius = 28, rgb, fallback = '♪' } = {}) {
  ctx.save();
  if (circle) { ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2); ctx.closePath(); }
  else roundRect(ctx, x, y, size, size, radius);
  ctx.clip();
  if (image) {
    const w = image.width || size, h = image.height || size;
    const s = Math.max(size / w, size / h);
    ctx.drawImage(image, x + (size - w * s) / 2, y + (size - h * s) / 2, w * s, h * s);
  } else {
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, `rgb(${rgb.join(' ')} / 0.75)`);
    g.addColorStop(1, 'rgb(30 30 36)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = 'rgb(255 255 255 / 0.85)';
    ctx.font = font(800, size * 0.42);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fallback || '♪').slice(0, 1).toUpperCase(), x + size / 2, y + size / 2 + size * 0.02);
  }
  ctx.restore();
}

function background(ctx, rgb, art) {
  ctx.fillStyle = '#050506';
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  if (art) {
    // A soft, very blurred wash of the lead cover.
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.filter = 'blur(90px) saturate(1.4)';
    const s = Math.max(CARD_W / art.width, CARD_H / art.height) * 1.2;
    ctx.drawImage(art, (CARD_W - art.width * s) / 2, (CARD_H - art.height * s) / 2 - 300, art.width * s, art.height * s);
    ctx.restore();
  }
  const top = ctx.createRadialGradient(CARD_W * 0.15, 0, 0, CARD_W * 0.15, 0, CARD_W * 1.3);
  top.addColorStop(0, `rgb(${rgb.join(' ')} / 0.55)`);
  top.addColorStop(1, 'rgb(5 5 6 / 0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const bottom = ctx.createLinearGradient(0, CARD_H * 0.45, 0, CARD_H);
  bottom.addColorStop(0, 'rgb(5 5 6 / 0)');
  bottom.addColorStop(1, 'rgb(5 5 6 / 0.92)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
}

function header(ctx, data, rgb) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = `rgb(${rgb.join(' ')})`;
  ctx.font = font(800, 34);
  ctx.letterSpacing = '6px';
  ctx.fillText('RIDDIM WRAPPED', 90, 150);
  ctx.letterSpacing = '0px';
  ctx.fillStyle = 'rgb(255 255 255 / 0.7)';
  ctx.font = font(600, 40);
  ctx.fillText(data.period === 'week' ? `Week of ${data.label}` : `Your ${data.label}`, 90, 210);
}

function footer(ctx, name) {
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgb(255 255 255 / 0.55)';
  ctx.font = font(600, 34);
  if (name) ctx.fillText(fit(ctx, name, 600), 90, CARD_H - 110);
  ctx.textAlign = 'right';
  ctx.font = font(800, 40);
  ctx.fillStyle = 'rgb(255 255 255 / 0.9)';
  ctx.fillText('Riddim', CARD_W - 90, CARD_H - 108);
}

function title(ctx, text, y) {
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = font(800, 104);
  ctx.fillText(text, 90, y);
}

async function drawSummary(ctx, data, images, rgb) {
  const t = data.totals || {};
  const minutes = nf.format(t.minutes || 0);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  const size = fitSize(ctx, minutes, 850, 330, 160, CARD_W - 180);
  ctx.fillText(minutes, 80, 330 + size);
  ctx.font = font(700, 64);
  ctx.fillStyle = `rgb(${rgb.join(' ')})`;
  ctx.fillText('minutes listened', 90, 330 + size + 90);
  const change = changeLine(data);
  if (change) {
    ctx.font = font(600, 40);
    ctx.fillStyle = 'rgb(255 255 255 / 0.65)';
    ctx.fillText(change, 90, 330 + size + 160);
  }

  // Three stat tiles.
  const stats = [[t.plays, 'plays'], [t.songs, 'songs'], [t.artists, 'artists']];
  const y = 1020, w = 280, gap = 30;
  stats.forEach(([value, label], i) => {
    const x = 90 + i * (w + gap);
    roundRect(ctx, x, y, w, 210, 36);
    ctx.fillStyle = 'rgb(255 255 255 / 0.08)';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    fitSize(ctx, nf.format(value || 0), 800, 84, 44, w - 60);
    ctx.fillText(nf.format(value || 0), x + 32, y + 115);
    ctx.font = font(600, 34);
    ctx.fillStyle = 'rgb(255 255 255 / 0.6)';
    ctx.fillText(label, x + 32, y + 170);
  });

  const top = data.topArtists?.[0];
  if (top) {
    const yy = 1330;
    drawCover(ctx, images.artists[0], 90, yy, 220, { circle: true, rgb, fallback: top.artist });
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgb(255 255 255 / 0.6)';
    ctx.font = font(600, 36);
    ctx.fillText('Top artist', 350, yy + 85);
    ctx.fillStyle = '#fff';
    ctx.font = font(800, 64);
    ctx.fillText(fit(ctx, top.artist, CARD_W - 440), 350, yy + 160);
  }
}

function drawList(ctx, rows, images, rgb, { circle }) {
  const startY = 420, rowH = 236, art = 190;
  rows.slice(0, 5).forEach((row, i) => {
    const y = startY + i * rowH;
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? `rgb(${rgb.join(' ')})` : 'rgb(255 255 255 / 0.5)';
    ctx.font = font(800, 64);
    ctx.fillText(String(i + 1), 90, y + art / 2 + 22);
    drawCover(ctx, images[i], 180, y, art, { circle, radius: 26, rgb, fallback: row.name });
    ctx.fillStyle = '#fff';
    ctx.font = font(750, i === 0 ? 58 : 52);
    ctx.fillText(fit(ctx, row.name, CARD_W - 420), 410, y + 88);
    ctx.fillStyle = 'rgb(255 255 255 / 0.6)';
    ctx.font = font(550, 38);
    ctx.fillText(fit(ctx, row.detail, CARD_W - 420), 410, y + 146);
  });
}

function drawVibe(ctx, data, rgb) {
  const vibe = data.vibe || { name: 'All-rounder', line: '' };
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgb(255 255 255 / 0.6)';
  ctx.font = font(600, 44);
  ctx.fillText('Your listening vibe', 90, 420);
  ctx.fillStyle = `rgb(${rgb.join(' ')})`;
  fitSize(ctx, vibe.name, 850, 190, 100, CARD_W - 180);
  ctx.fillText(vibe.name, 84, 610);
  ctx.fillStyle = 'rgb(255 255 255 / 0.85)';
  ctx.font = font(550, 50);
  wrap(ctx, vibe.line, CARD_W - 180, 3).forEach((line, i) => ctx.fillText(line, 90, 720 + i * 66));

  const facts = [];
  if (data.peakDay) facts.push(['Biggest day', data.peakDay.weekday, `${nf.format(data.peakDay.minutes)} min`]);
  if (data.peakHour) facts.push(['Favourite hour', hourLabel(data.peakHour.hour), plays(data.peakHour.plays)]);
  if (data.streak > 1) facts.push(['Longest streak', `${data.streak} days`, 'in a row']);
  if (data.totals?.newArtists) facts.push(['New artists', nf.format(data.totals.newArtists), 'found']);
  facts.slice(0, 4).forEach(([label, value, note], i) => {
    const x = 90 + (i % 2) * 465, y = 1000 + Math.floor(i / 2) * 300;
    roundRect(ctx, x, y, 435, 260, 40);
    ctx.fillStyle = 'rgb(255 255 255 / 0.08)';
    ctx.fill();
    ctx.fillStyle = 'rgb(255 255 255 / 0.6)';
    ctx.font = font(600, 34);
    ctx.fillText(label, x + 36, y + 66);
    ctx.fillStyle = '#fff';
    fitSize(ctx, value, 800, 76, 40, 360);
    ctx.fillText(value, x + 36, y + 160);
    ctx.fillStyle = 'rgb(255 255 255 / 0.55)';
    ctx.font = font(550, 32);
    ctx.fillText(note, x + 36, y + 214);
  });
}

/**
 * Draw one card. `loadImage(url)` resolves to something drawImage accepts,
 * or null; a missing cover falls back to an initial on an accent tile.
 */
export async function renderCard(kind, data, { loadImage, accent, name } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  const rgb = hexToRgb(accent);
  try { await document.fonts?.ready; } catch { /* system font is fine */ }

  const load = async (url) => { if (!url || !loadImage) return null; try { return await loadImage(url); } catch { return null; } };
  const artists = data.topArtists || [];
  const songs = data.topSongs || [];
  const images = { artists: [], songs: [] };
  if (kind === 'artists' || kind === 'summary') images.artists = await Promise.all(artists.slice(0, kind === 'summary' ? 1 : 5).map((a) => load(a.thumbnail)));
  if (kind === 'songs') images.songs = await Promise.all(songs.slice(0, 5).map((s) => load(s.thumbnail)));
  const lead = kind === 'songs' ? images.songs[0] : images.artists[0] || (await load(songs[0]?.thumbnail));

  background(ctx, rgb, lead);
  header(ctx, data, rgb);
  if (kind === 'summary') await drawSummary(ctx, data, images, rgb);
  else if (kind === 'artists') {
    title(ctx, 'Top artists', 360);
    drawList(ctx, artists.map((a) => ({ name: a.artist, detail: `${plays(a.plays)} · ${nf.format(Math.round((a.seconds || 0) / 60))} min` })), images.artists, rgb, { circle: true });
  } else if (kind === 'songs') {
    title(ctx, 'Top songs', 360);
    drawList(ctx, songs.map((s) => ({ name: s.title, detail: `${s.artist} · ${plays(s.plays)}` })), images.songs, rgb, { circle: false });
  } else drawVibe(ctx, data, rgb);
  footer(ctx, name);
  return canvas;
}

export function canvasBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not make the image'))), 'image/png'));
}

export function cardFileName(data, kind) {
  const when = data.period === 'week' ? `week-${data.start}` : data.label;
  return `riddim-wrapped-${when}-${kind}.png`;
}

/** Decode image bytes from a fetch Response into a drawable bitmap. */
export async function bitmapFrom(response) {
  if (!response.ok) return null;
  const blob = await response.blob();
  if ('createImageBitmap' in window) return await createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
