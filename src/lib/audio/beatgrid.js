// Beat grid analysis for DJ transitions. Shared by the desktop and the phone.
//
// From a decoded song (mono samples at any rate) it finds:
//   bpm, confidence     tempo from the autocorrelation of an onset envelope,
//                       refined so the beat grid lines up across the whole song
//   firstBeat           where the grid starts (seconds)
//   downbeat            the first beat of a bar (seconds), picked by kick energy
//   startTrim, endTrim  first and last audible moments
//   introEnd            the bar where the song reaches its main energy
//   outroStart          the end of the last full-energy bar (the outro starts)
//
// Everything here is plain math on arrays, so it runs in a browser or in Node
// tests. Only analyseUrl() needs Web Audio (to decode).

const HOP_SECONDS = 0.0116;   // ~86 envelope frames a second
const MIN_BPM = 60;
const MAX_BPM = 200;

/** Mean of two channels, or the one channel. */
export function toMono(channels) {
  if (channels.length === 1) return channels[0];
  const a = channels[0], b = channels[1];
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) * 0.5;
  return out;
}

/** Low-band and full-band onset envelopes plus frame RMS. */
export function onsetEnvelope(x, sampleRate) {
  const hop = Math.max(32, Math.round(sampleRate * HOP_SECONDS));
  const frames = Math.floor(x.length / hop);
  const lowE = new Float32Array(frames);
  const highE = new Float32Array(frames);
  const rms = new Float32Array(frames);
  // One-pole low-pass at ~150 Hz isolates kicks and bass.
  const a = Math.exp(-2 * Math.PI * 150 / sampleRate);
  let lp = 0;
  for (let f = 0, i = 0; f < frames; f++) {
    let sl = 0, sh = 0, s = 0;
    for (let k = 0; k < hop; k++, i++) {
      const v = x[i];
      lp = (1 - a) * v + a * lp;
      const h = v - lp;
      sl += lp * lp; sh += h * h; s += v * v;
    }
    lowE[f] = Math.log1p(1000 * sl / hop);
    highE[f] = Math.log1p(1000 * sh / hop);
    rms[f] = Math.sqrt(s / hop);
  }
  const low = new Float32Array(frames);
  const onset = new Float32Array(frames);
  for (let f = 1; f < frames; f++) {
    const dl = Math.max(0, lowE[f] - lowE[f - 1]);
    const dh = Math.max(0, highE[f] - highE[f - 1]);
    low[f] = dl;
    onset[f] = 0.6 * dl + 0.4 * dh;
  }
  // Remove the slow trend (~0.4 s) so only sharp attacks remain.
  const fps = sampleRate / hop;
  const win = Math.max(3, Math.round(fps * 0.4));
  const clean = new Float32Array(frames);
  let acc = 0;
  for (let f = 0; f < frames; f++) {
    acc += onset[f];
    if (f >= win) acc -= onset[f - win];
    const mean = acc / Math.min(f + 1, win);
    clean[f] = Math.max(0, onset[f] - mean);
  }
  return { onset: clean, low, rms, fps, hop };
}

function autocorr(o, lag) {
  let s = 0;
  for (let i = lag; i < o.length; i++) s += o[i] * o[i - lag];
  return s / (o.length - lag);
}

// Mean envelope value on a beat grid (linear interpolation between frames).
function gridStrength(o, period, phase) {
  let s = 0, n = 0;
  for (let t = phase; t < o.length - 1; t += period) {
    const i = Math.floor(t), fr = t - i;
    s += o[i] * (1 - fr) + o[i + 1] * fr;
    n++;
  }
  return n ? s / n : 0;
}

function bestPhase(o, period, step = 1) {
  let best = 0, bestS = -1;
  for (let p = 0; p < period; p += step) {
    const s = gridStrength(o, period, p);
    if (s > bestS) { bestS = s; best = p; }
  }
  return { phase: best, strength: bestS };
}

/** Tempo in BPM from an onset envelope, with a gentle preference near 120. */
export function estimateTempo(o, fps) {
  const minLag = Math.floor(fps * 60 / MAX_BPM);
  const maxLag = Math.ceil(fps * 60 / MIN_BPM);
  const ac = new Float32Array(maxLag * 2 + 2);
  for (let lag = 1; lag < ac.length && lag < o.length - 1; lag++) ac[lag] = autocorr(o, lag);
  let bestLag = 0, bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = fps * 60 / lag;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    const score = (ac[lag] + 0.5 * (ac[lag * 2] || 0)) * prior;
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  if (!bestLag) return 0;
  // Parabolic refinement around the peak.
  const y0 = ac[bestLag - 1] || 0, y1 = ac[bestLag], y2 = ac[bestLag + 1] || 0;
  const denom = y0 - 2 * y1 + y2;
  const shift = denom ? Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / denom)) : 0;
  return fps * 60 / (bestLag + shift);
}

/**
 * Full analysis of mono samples. Returns null for silence or very short clips.
 */
export function analyseSamples(x, sampleRate) {
  const duration = x.length / sampleRate;
  if (duration < 8) return null;
  const { onset, low, rms, fps } = onsetEnvelope(x, sampleRate);

  // Audible range.
  let peak = 0;
  for (let i = 0; i < rms.length; i++) if (rms[i] > peak) peak = rms[i];
  if (peak < 1e-4) return null;
  const floor = peak * 0.02;
  let first = 0, last = rms.length - 1;
  while (first < rms.length && rms[first] < floor) first++;
  while (last > first && rms[last] < floor) last--;
  const startTrim = first / fps;
  const endTrim = (last + 1) / fps;

  // Tempo, then a fine search so the grid holds across the whole song.
  let bpm = estimateTempo(onset, fps);
  if (!bpm) return null;
  // Slow readings are often half-time: prefer the double when it holds up.
  if (bpm < 88) {
    const half = bestPhase(onset, fps * 60 / bpm, 1).strength;
    const dbl = bestPhase(onset, fps * 30 / bpm, 1).strength;
    if (dbl >= half * 0.75) bpm *= 2;
  }
  let best = { bpm, phase: 0, strength: -1 };
  for (let d = -0.02; d <= 0.02001; d += 0.001) {
    const b = bpm * (1 + d);
    const period = fps * 60 / b;
    const { phase, strength } = bestPhase(onset, period, 1);
    if (strength > best.strength) best = { bpm: b, phase, strength };
  }
  // Then a fine pass: a 0.1% tempo error drifts ~40 ms over a song.
  const coarse = best.bpm;
  for (let d = -0.0012; d <= 0.00121; d += 0.0001) {
    const b = coarse * (1 + d);
    const { phase, strength } = bestPhase(onset, fps * 60 / b, 0.5);
    if (strength > best.strength) best = { bpm: b, phase, strength };
  }
  bpm = best.bpm;
  const period = fps * 60 / bpm;
  // Sub-frame phase.
  const fine = (() => {
    let bp = best.phase, bs = best.strength;
    for (let p = best.phase - 1; p <= best.phase + 1; p += 0.1) {
      const s = gridStrength(onset, period, (p + period) % period);
      if (s > bs) { bs = s; bp = (p + period) % period; }
    }
    return bp;
  })();
  let mean = 0;
  for (let i = 0; i < onset.length; i++) mean += onset[i];
  mean /= onset.length || 1;
  // A steady beat sits well above the average onset.
  const confidence = mean > 0 ? Math.max(0, Math.min(1, (best.strength / mean - 1) / 1.5)) : 0;

  const beatLen = 60 / bpm;
  const firstBeat = fine / fps;

  // Downbeat: the beat of the bar with the most kick energy.
  const barSums = [0, 0, 0, 0];
  for (let k = 0, t = fine; t < low.length - 1; k++, t += period) {
    const i = Math.round(t);
    barSums[k % 4] += (low[i] || 0) + 0.5 * ((low[i - 1] || 0) + (low[i + 1] || 0));
  }
  const barBeat = barSums.indexOf(Math.max(...barSums));
  let downbeat = firstBeat + barBeat * beatLen;
  const barLen = beatLen * 4;
  while (downbeat - barLen >= 0) downbeat -= barLen;

  // Energy per bar for the intro and outro.
  const bars = [];
  for (let t = downbeat; t + barLen <= duration; t += barLen) {
    const a = Math.floor(t * fps), b = Math.min(rms.length, Math.floor((t + barLen) * fps));
    let s = 0;
    for (let i = a; i < b; i++) s += rms[i] * rms[i];
    bars.push({ t, e: Math.sqrt(s / Math.max(1, b - a)) });
  }
  const loud = bars.map((b) => b.e).filter((e) => e > floor).sort((p, q) => p - q);
  const median = loud.length ? loud[Math.floor(loud.length / 2)] : 0;
  const strong = median * 0.6;
  const firstStrong = bars.find((b) => b.e >= strong);
  let lastStrong = null;
  for (let i = bars.length - 1; i >= 0; i--) if (bars[i].e >= strong) { lastStrong = bars[i]; break; }

  return {
    v: 1,
    bpm: Math.round(bpm * 100) / 100,
    confidence: Math.round(confidence * 100) / 100,
    duration: round3(duration),
    firstBeat: round3(firstBeat),
    downbeat: round3(downbeat),
    startTrim: round3(startTrim),
    endTrim: round3(endTrim),
    introEnd: round3(firstStrong ? firstStrong.t : downbeat),
    outroStart: round3(lastStrong ? Math.min(endTrim, lastStrong.t + barLen) : endTrim),
  };
}

const round3 = (v) => Math.round(v * 1000) / 1000;

// ---- decoding and cache (browser only) -------------------------------------

const CACHE_KEY = 'riddim.beatgrid';
const CACHE_MAX = 400;
let cache = null;
function loadCache() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch { cache = {}; }
  return cache;
}
function saveCache() {
  try {
    const keys = Object.keys(cache);
    if (keys.length > CACHE_MAX) {
      keys.sort((a, b) => (cache[a].at || 0) - (cache[b].at || 0));
      for (const k of keys.slice(0, keys.length - CACHE_MAX)) delete cache[k];
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch { /* storage full or blocked */ }
}

/** A cached analysis for a song id, or null. */
export function cachedAnalysis(id) {
  const hit = id ? loadCache()[id] : null;
  return hit && hit.v === 1 ? hit : null;
}

function remember(id, result) {
  if (!id || !result) return;
  loadCache()[id] = { ...result, at: Date.now() };
  saveCache();
}

function makeOfflineContext() {
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Ctx) return null;
  // A low rate keeps decoding light; Safari refuses some rates, so fall back.
  for (const rate of [22050, 44100]) {
    try { return new Ctx(1, rate, rate); } catch { /* try the next rate */ }
  }
  return null;
}

function decode(ctx, bytes) {
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(bytes, resolve, reject);
    if (p && p.then) p.then(resolve, reject);
  });
}

/** Analyse already-fetched audio bytes (ArrayBuffer). */
export async function analyseBytes(id, bytes) {
  const hit = cachedAnalysis(id);
  if (hit) return hit;
  const ctx = makeOfflineContext();
  if (!ctx) return null;
  const buffer = await decode(ctx, bytes);
  const channels = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c));
  // Let the page breathe before the math.
  await new Promise((r) => setTimeout(r, 0));
  const result = analyseSamples(toMono(channels), buffer.sampleRate);
  remember(id, result);
  return result;
}

const inflight = new Map();
/** Fetch, decode and analyse a song once; later calls share the answer. */
export function analyseUrl(id, url, { fetchOptions } = {}) {
  const hit = cachedAnalysis(id);
  if (hit) return Promise.resolve(hit);
  if (inflight.has(id)) return inflight.get(id);
  const job = (async () => {
    const res = await fetch(url, fetchOptions);
    if (!res.ok) throw new Error(`Audio fetch ${res.status}`);
    return analyseBytes(id, await res.arrayBuffer());
  })().catch(() => null).finally(() => inflight.delete(id));
  inflight.set(id, job);
  return job;
}
