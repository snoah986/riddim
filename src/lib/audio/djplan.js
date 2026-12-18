// DJ transition planning. Given the beat grids of the song that is ending and
// the song that comes next, decide where the mix starts, where the next song
// comes in, how long the blend lasts and how much to nudge its tempo.
//
//   kind 'beatmatch'  tempos are close: the next song plays at the outgoing
//                     tempo, both downbeats land together, bass is swapped
//                     halfway, then the tempo glides back to normal.
//   kind 'phrase'     tempos are too far apart: an equal-power blend that
//                     still starts on a bar line and skips leading silence.
//   kind 'cut'        (phones that can't fade) the next song drops in on the
//                     downbeat right where the outgoing bar ends.

export const MIN_CONFIDENCE = 0.2;
export const MAX_NUDGE = 0.08;   // play the next song up to 8% faster or slower

const barTimes = (g) => 4 * 60 / g.bpm;

/** The tempo ratio to apply to the incoming song, or null if too far apart. */
export function tempoRatio(outBpm, inBpm, limit = MAX_NUDGE) {
  if (!outBpm || !inBpm) return null;
  let best = null;
  for (const m of [1, 2, 0.5]) {
    const r = outBpm / (inBpm * m);
    if (best == null || Math.abs(Math.log(r)) < Math.abs(Math.log(best))) best = r;
  }
  return Math.abs(best - 1) <= limit ? best : null;
}

/** The latest downbeat of `g` at or before time `t`. */
export function downbeatAtOrBefore(g, t) {
  const bar = barTimes(g);
  const n = Math.floor((t - g.downbeat) / bar + 1e-6);
  return g.downbeat + Math.max(0, n) * bar;
}

/** The first downbeat of `g` at or after time `t`. */
export function downbeatAtOrAfter(g, t) {
  const bar = barTimes(g);
  const n = Math.ceil((t - g.downbeat) / bar - 1e-6);
  return g.downbeat + Math.max(0, n) * bar;
}

const usable = (g) => g && g.bpm > 0 && g.confidence >= MIN_CONFIDENCE && g.endTrim > 20;

/**
 * Plan a transition from `out` to `inc` (beat grids from beatgrid.js).
 * `target` is the preferred blend length in seconds. Returns null when no
 * plan is possible (the engine then uses its normal crossfade).
 */
export function planTransition(out, inc, { target = 8, canFade = true } = {}) {
  if (!out || !inc) return null;
  const inStartQuiet = Math.max(0, inc.startTrim - 0.02);

  if (!canFade) {
    if (!usable(out)) return null;
    // Drop the next song in on the downbeat after the last full bar.
    const end = Math.min(out.outroStart, out.endTrim);
    const outStart = Math.max(out.endTrim * 0.5, downbeatAtOrBefore(out, end));
    const inStart = usable(inc) ? downbeatAtOrAfter(inc, inStartQuiet) : inStartQuiet;
    return { kind: 'cut', outStart, inStart, mixLen: Math.min(60 / out.bpm, 0.6), rate: 1 };
  }

  const ratio = usable(out) && usable(inc) ? tempoRatio(out.bpm, inc.bpm) : null;
  if (ratio == null) return phrasePlan(out, inStartQuiet, target);

  // Beat-matched mix: a whole number of bars, close to the target length.
  const beat = 60 / out.bpm;
  const options = [8, 16, 32].map((beats) => beats * beat).filter((s) => s >= 4 && s <= 24);
  const mixLen = options.length
    ? options.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a))
    : 16 * beat;
  // Start where the outgoing outro begins, but finish before it goes silent,
  // and never in the first half of the song.
  let outStart = downbeatAtOrBefore(out, Math.min(out.outroStart, out.endTrim - mixLen));
  while (outStart + mixLen > out.endTrim + 0.25 && outStart - barTimes(out) > 0) outStart -= barTimes(out);
  const earliest = Math.max(out.duration * 0.5, out.endTrim - 60);
  if (outStart < earliest) outStart = downbeatAtOrAfter(out, earliest);
  if (outStart + mixLen > out.endTrim + 0.5) return phrasePlan(out, inStartQuiet, target);
  const inStart = downbeatAtOrAfter(inc, inStartQuiet);
  return {
    kind: 'beatmatch',
    outStart: round3(outStart),
    inStart: round3(inStart),
    mixLen: round3(mixLen),
    rate: Math.round(ratio * 10000) / 10000,
    beat: round3(beat),
  };
}

// Equal-power blend that ends on a bar if the grid is known.
function phrasePlan(out, inStart, target) {
  const fade = Math.max(3, Math.min(12, target));
  let outStart = out.endTrim - fade;
  if (usable(out)) {
    outStart = downbeatAtOrBefore(out, Math.min(out.outroStart, out.endTrim - fade));
    if (outStart + fade > out.endTrim + 0.25) outStart = out.endTrim - fade;
  }
  outStart = Math.max(out.duration * 0.4, outStart);
  return {
    kind: 'phrase', outStart: round3(outStart), inStart: round3(inStart),
    mixLen: round3(Math.max(1, Math.min(fade, out.endTrim - outStart))), rate: 1,
  };
}

const round3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Where the incoming song should be, given the outgoing position. Both are
 * media times; `rate` is the incoming tempo ratio.
 */
export function expectedIncoming(plan, outTime) {
  return plan.inStart + (outTime - plan.outStart) * plan.rate;
}

/**
 * Phase lock: the playback-rate multiplier that pulls the incoming deck back
 * onto the grid. `err` is seconds ahead (+) or behind (-). Small and bounded,
 * so it is inaudible with pitch preservation on.
 */
export function phaseCorrection(err) {
  return 1 - Math.max(-0.03, Math.min(0.03, err * 0.6));
}

/** Volumes (0..1) for the outgoing and incoming deck at mix progress p (0..1). */
export function mixVolumes(kind, p) {
  p = Math.max(0, Math.min(1, p));
  if (kind === 'beatmatch') {
    // DJ style: bring the next song up over the first half, take the old one
    // down over the second half.
    const inV = p < 0.5 ? Math.sin((p / 0.5) * Math.PI / 2) : 1;
    const outV = p < 0.5 ? 1 : Math.cos(((p - 0.5) / 0.5) * Math.PI / 2);
    return { out: outV, in: inV };
  }
  return { out: Math.cos(p * Math.PI / 2), in: Math.sin(p * Math.PI / 2) };
}
