// node --test tests/js
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseSamples } from '../../src/lib/audio/beatgrid.js';
import { planTransition, tempoRatio, expectedIncoming, mixVolumes } from '../../src/lib/audio/djplan.js';

// A synthetic song: kick on every beat (louder on beat 1), hats off-beat,
// a quiet 8-bar intro and outro, silence at both ends.
function song({ bpm, seconds = 150, offset = 0.5, sr = 22050, introBars = 8, outroBars = 8, lead = 0.4 }) {
  const x = new Float32Array(Math.floor(seconds * sr));
  const beat = 60 / bpm;
  const total = Math.floor((seconds - lead - offset - 1) / beat);
  for (let k = 0; k < total; k++) {
    const t0 = lead + offset + k * beat;
    const bar = Math.floor(k / 4);
    const quiet = bar < introBars || k >= total - outroBars * 4;
    const amp = (quiet ? 0.25 : 0.9) * (k % 4 === 0 ? 1 : 0.6);
    const i0 = Math.floor(t0 * sr);
    for (let i = 0; i < sr * 0.12 && i0 + i < x.length; i++) {
      const t = i / sr;
      x[i0 + i] += amp * Math.sin(2 * Math.PI * (60 + 90 * Math.exp(-t * 30)) * t) * Math.exp(-t * 25);
    }
    const h0 = Math.floor((t0 + beat / 2) * sr);
    for (let i = 0; i < sr * 0.03 && h0 + i < x.length; i++) {
      x[h0 + i] += (quiet ? 0.05 : 0.15) * (Math.random() * 2 - 1) * Math.exp(-i / sr * 120);
    }
    // A sustained pad so energy reads as "full" outside the intro and outro.
    if (!quiet) for (let i = 0; i < beat * sr && i0 + i < x.length; i++) x[i0 + i] += 0.2 * Math.sin(2 * Math.PI * 220 * (i / sr));
  }
  return { x, sr, beat, first: lead + offset };
}

for (const bpm of [90, 124, 128, 140, 174]) {
  test(`finds ${bpm} BPM and the beat phase`, () => {
    const { x, sr, beat, first } = song({ bpm });
    const g = analyseSamples(x, sr);
    assert.ok(g, 'analysis');
    // Same tempo, or a clean half/double of it.
    const ratios = [1, 2, 0.5].map((m) => Math.abs(g.bpm * m - bpm) / bpm);
    assert.ok(Math.min(...ratios) < 0.01, `bpm ${g.bpm} vs ${bpm}`);
    assert.ok(g.confidence > 0.3, `confidence ${g.confidence}`);
    // Beat grid lines up with the real kicks to within 25 ms.
    const period = 60 / g.bpm;
    const phaseErr = (((g.firstBeat - first) % period) + period) % period;
    assert.ok(Math.min(phaseErr, period - phaseErr) < 0.025, `phase off by ${phaseErr}`);
    // Downbeat on a real bar line.
    const bars = (g.downbeat - first) / (beat * 4);
    if (Math.abs(g.bpm - bpm) / bpm < 0.01) assert.ok(Math.abs(bars - Math.round(bars)) < 0.03, `downbeat ${g.downbeat}`);
  });
}

test('finds intro, outro and silence', () => {
  const { x, sr, beat, first } = song({ bpm: 128 });
  const g = analyseSamples(x, sr);
  assert.ok(Math.abs(g.startTrim - first) < 0.05, `start ${g.startTrim}`);
  assert.ok(Math.abs(g.introEnd - (first + 8 * 4 * beat)) < beat * 4 + 0.05, `intro ${g.introEnd}`);
  assert.ok(g.outroStart < g.endTrim - 8 * 4 * beat + beat * 4 + 0.1, `outro ${g.outroStart} end ${g.endTrim}`);
});

test('silence gives no analysis', () => {
  assert.equal(analyseSamples(new Float32Array(22050 * 20), 22050), null);
});

const grid = (bpm, extra = {}) => ({
  v: 1, bpm, confidence: 0.8, duration: 200, firstBeat: 0.5, downbeat: 0.5,
  startTrim: 0.5, endTrim: 198, introEnd: 30, outroStart: 180, ...extra,
});

test('tempo ratio allows small nudges and half/double time', () => {
  assert.equal(tempoRatio(128, 128), 1);
  assert.ok(Math.abs(tempoRatio(128, 124) - 128 / 124) < 1e-9);
  assert.ok(Math.abs(tempoRatio(140, 70) - 1) < 1e-9);
  assert.equal(tempoRatio(128, 100), null);
});

test('beat-matched plan lands on bar lines and fits before the end', () => {
  const out = grid(128), inc = grid(124, { downbeat: 1.2, startTrim: 0.9 });
  const p = planTransition(out, inc, { target: 8 });
  assert.equal(p.kind, 'beatmatch');
  const bar = 4 * 60 / 128;
  const bars = (p.outStart - out.downbeat) / bar;
  assert.ok(Math.abs(bars - Math.round(bars)) < 1e-3, 'outStart on a bar');
  assert.ok(p.outStart + p.mixLen <= out.endTrim + 0.25, 'fits');
  assert.ok(p.outStart >= out.duration * 0.5, 'not in the first half');
  assert.equal(p.inStart, 1.2);
  assert.ok(Math.abs(p.rate - 128 / 124) < 1e-3);
  // A beat later in the outgoing song is a beat later (at the new tempo) in the next one.
  assert.ok(Math.abs(expectedIncoming(p, p.outStart + 60 / 128) - (1.2 + 60 / 124)) < 1e-3);
});

test('far-apart tempos fall back to a phrase blend', () => {
  const p = planTransition(grid(128), grid(90), { target: 6 });
  assert.equal(p.kind, 'phrase');
  assert.ok(Math.abs(p.mixLen - 6) < 1e-6);
});

test('phones without volume control get a downbeat cut', () => {
  const p = planTransition(grid(128), grid(128), { canFade: false });
  assert.equal(p.kind, 'cut');
  assert.ok(p.outStart <= 180);
});

test('mix volumes start and end in the right place', () => {
  for (const kind of ['beatmatch', 'phrase']) {
    const a = mixVolumes(kind, 0), b = mixVolumes(kind, 1);
    assert.ok(a.out > 0.99 && a.in < 0.01 && b.out < 0.01 && b.in > 0.99, kind);
  }
});
