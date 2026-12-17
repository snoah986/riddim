// Riddim audio engine: two decks that hand over to each other.
//
//   deck A ─ MediaElementSource ─ gain A ─┐
//                                         ├─ bus ─ [EQ] ─ [levelling] ─ master gain ─ analyser ─ speakers
//   deck B ─ MediaElementSource ─ gain B ─┘
//
// * Gapless: the next song is fully loaded on the idle deck before the current
//   one ends, started ~30 ms before the end and overlapped with a 30 ms
//   equal-power ramp, so the join has no silence and no click.
// * Crossfade: the same handover, started `crossfade` seconds early with an
//   equal-power curve across the whole overlap.
// * The graph is unity gain end to end: nothing is resampled, compressed or
//   coloured. EQ and levelling are wired in only while switched on.
// * The analyser is read only by the beat pulse; it never alters the signal.
//
// Audible pages are exempt from Chromium/WebView2 timer throttling, so the
// handover check keeps running when the window is hidden or in the tray. The
// `ended` event is the safety net if a handover could not be prepared.

const GAPLESS_LEAD = 0.03;     // seconds of overlap for a gapless join
const TICK_MS = 15;

function equalPower(steps, fadeIn) {
  const curve = new Float32Array(steps);
  for (let i = 0; i < steps; i++) {
    const x = i / (steps - 1);
    curve[i] = fadeIn ? Math.sin(x * Math.PI / 2) : Math.cos(x * Math.PI / 2);
  }
  return curve;
}

function makeDeck() {
  const el = new Audio();
  el.crossOrigin = 'anonymous';
  el.preload = 'auto';
  el.autoplay = false;
  return { el, source: null, gain: null, token: null, ready: false };
}

export class AudioEngine extends EventTarget {
  constructor() {
    super();
    this.ctx = null;
    this.master = null;
    this.analyser = null;
    this.decks = [makeDeck(), makeDeck()];
    this.active = 0;
    this.mode = 'gapless';       // 'gapless' | 'crossfade'
    this.crossfade = 6;          // seconds
    this.volume = 0.8;
    this.muted = false;
    this.handingOver = false;
    this.fx = { eq: false, gains: new Array(10).fill(0), level: false };
    this.rate = 1;
    this._eqNodes = null;
    this._levelNodes = null;
    this._tick = null;
    for (const [i, deck] of this.decks.entries()) this._wire(deck, i);
  }

  get current() { return this.decks[this.active]; }
  get idle() { return this.decks[1 - this.active]; }
  get el() { return this.current.el; }

  _ensureGraph() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx({ latencyHint: 'playback' });
    this.master = this.ctx.createGain();
    this.bus = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.6;
    this.master.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
    for (const [i, deck] of this.decks.entries()) {
      deck.source = this.ctx.createMediaElementSource(deck.el);
      deck.gain = this.ctx.createGain();
      deck.gain.gain.value = i === this.active ? 1 : 0;
      deck.source.connect(deck.gain).connect(this.bus);
    }
    this._rewire();
    this._applyVolume();
  }

  _wire(deck, index) {
    const emit = (type, detail) => this.dispatchEvent(new CustomEvent(type, { detail }));
    const isActive = () => this.decks[this.active] === deck;
    deck.el.addEventListener('canplaythrough', () => { deck.ready = true; emit('deckready', { index }); });
    deck.el.addEventListener('timeupdate', () => isActive() && emit('time'));
    deck.el.addEventListener('progress', () => isActive() && emit('buffer'));
    deck.el.addEventListener('durationchange', () => isActive() && emit('time'));
    deck.el.addEventListener('playing', () => isActive() && emit('state', { playing: true }));
    deck.el.addEventListener('pause', () => isActive() && !this.handingOver && emit('state', { playing: false }));
    deck.el.addEventListener('waiting', () => isActive() && emit('waiting', { waiting: true }));
    deck.el.addEventListener('canplay', () => isActive() && emit('waiting', { waiting: false }));
    deck.el.addEventListener('ended', () => { if (isActive() && !this.handingOver) emit('ended'); });
    deck.el.addEventListener('error', () => {
      if (!deck.el.getAttribute('src')) return;
      emit('deckerror', { index, active: isActive(), token: deck.token, code: deck.el.error?.code });
    });
  }

  _applyVolume() {
    const v = this.muted ? 0 : this.volume;
    // Perceptual curve so the slider feels even.
    const gain = v * v;
    if (this.master) this.master.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.015);
    else for (const d of this.decks) d.el.volume = gain;
  }

  // ---- Sound sheet: EQ, levelling, speed --------------------------------
  setEq(on, gains) {
    this.fx.eq = !!on;
    if (gains) this.fx.gains = gains.slice(0, 10);
    if (this._eqNodes) this._eqNodes.forEach((f, i) => f.gain.setTargetAtTime(this.fx.gains[i] || 0, this.ctx.currentTime, 0.02));
    this._rewire();
  }

  setLevelling(on) { this.fx.level = !!on; this._rewire(); }

  setRate(rate) {
    this.rate = Math.min(2, Math.max(0.5, Number(rate) || 1));
    for (const d of this.decks) {
      d.el.preservesPitch = true;
      d.el.defaultPlaybackRate = this.rate;
      d.el.playbackRate = this.rate;
    }
  }

  // Rebuild bus -> [EQ] -> [levelling] -> master. Off means not in the graph at all.
  _rewire() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (!this._eqNodes) {
      const freqs = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
      this._eqNodes = freqs.map((f, i) => {
        const n = ctx.createBiquadFilter();
        n.type = i === 0 ? 'lowshelf' : i === freqs.length - 1 ? 'highshelf' : 'peaking';
        n.frequency.value = f;
        n.Q.value = 1.1;
        n.gain.value = this.fx.gains[i] || 0;
        return n;
      });
      for (let i = 0; i < this._eqNodes.length - 1; i++) this._eqNodes[i].connect(this._eqNodes[i + 1]);
      // Levelling: gentle compression evens out loud and quiet songs, then makeup gain.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24; comp.knee.value = 18; comp.ratio.value = 3.5;
      comp.attack.value = 0.01; comp.release.value = 0.35;
      const makeup = ctx.createGain();
      makeup.gain.value = 1.6;
      comp.connect(makeup);
      this._levelNodes = { comp, makeup };
    }
    const eqLast = this._eqNodes[this._eqNodes.length - 1];
    try { this.bus.disconnect(); } catch { /* not connected */ }
    try { eqLast.disconnect(); } catch { /* not connected */ }
    try { this._levelNodes.makeup.disconnect(); } catch { /* not connected */ }
    let tail = this.bus;
    if (this.fx.eq) { tail.connect(this._eqNodes[0]); tail = eqLast; }
    if (this.fx.level) { tail.connect(this._levelNodes.comp); tail = this._levelNodes.makeup; }
    tail.connect(this.master);
  }

  setVolume(v) { this.volume = Math.min(1, Math.max(0, v)); this._applyVolume(); }
  setMuted(m) { this.muted = !!m; this._applyVolume(); }
  setMode(mode, seconds) { this.mode = mode; if (seconds != null) this.crossfade = Math.min(12, Math.max(0, seconds)); }

  /** Load and (optionally) play a URL on the active deck, cancelling any handover. */
  async load(url, { token, autoplay = true, startAt = 0 } = {}) {
    this._ensureGraph();
    this._cancelHandover();
    this._clearDeck(this.idle);
    const deck = this.current;
    deck.token = token;
    deck.ready = false;
    if (deck.gain) { deck.gain.gain.cancelScheduledValues(this.ctx.currentTime); deck.gain.gain.value = 1; }
    deck.el.src = url;
    if (startAt) deck.el.currentTime = startAt;
    if (autoplay) await this._play(deck.el);
    this._startTicking();
  }

  /** Prepare the next song on the idle deck so the join can be seamless. */
  preload(url, token) {
    const deck = this.idle;
    if (deck.token === token && deck.el.getAttribute('src')) return;
    this._clearDeck(deck);
    deck.token = token;
    deck.ready = false;
    deck.el.src = url;
    deck.el.load();
  }

  clearPreload() { this._clearDeck(this.idle); }

  get preloadedToken() { return this.idle.el.getAttribute('src') ? this.idle.token : null; }

  async play() {
    this._ensureGraph();
    await this._play(this.el);
    this._startTicking();
  }

  pause() { this.el.pause(); }

  seek(seconds) {
    const el = this.el;
    if (!Number.isFinite(el.duration)) return;
    this._cancelHandover();
    el.currentTime = Math.min(Math.max(0, seconds), Math.max(0, el.duration - 0.25));
  }

  async _play(el) {
    try { await el.play(); }
    catch (err) {
      if (err?.name !== 'AbortError') this.dispatchEvent(new CustomEvent('playerror', { detail: { message: err?.message } }));
    }
  }

  _clearDeck(deck) {
    deck.el.pause();
    deck.el.removeAttribute('src');
    deck.el.load();
    deck.token = null;
    deck.ready = false;
    if (deck.gain && deck !== this.current) {
      deck.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      deck.gain.gain.value = 0;
    }
  }

  _cancelHandover() {
    if (!this.handingOver) return;
    this.handingOver = false;
    clearTimeout(this._handoverDone);
  }

  _startTicking() {
    if (this._tick) return;
    this._tick = setInterval(() => this._check(), TICK_MS);
  }

  _check() {
    const cur = this.current;
    if (this.handingOver || cur.el.paused) return;
    const next = this.idle;
    if (!next.el.getAttribute('src') || !next.ready) return;
    const remaining = cur.el.duration - cur.el.currentTime;
    if (!Number.isFinite(remaining)) return;
    const fade = this.mode === 'crossfade' ? Math.min(this.crossfade, cur.el.duration / 3) : 0;
    const lead = fade > 0 ? fade : GAPLESS_LEAD;
    if (remaining <= lead + TICK_MS / 1000) this._handover(fade > 0 ? remaining : GAPLESS_LEAD);
  }

  _handover(overlap) {
    const from = this.current;
    const to = this.idle;
    this.handingOver = true;
    const t = this.ctx.currentTime;
    const dur = Math.max(0.02, overlap);
    const steps = 64;
    to.el.currentTime = 0;
    to.gain.gain.cancelScheduledValues(t);
    from.gain.gain.cancelScheduledValues(t);
    to.gain.gain.setValueCurveAtTime(equalPower(steps, true), t, dur);
    from.gain.gain.setValueCurveAtTime(equalPower(steps, false), t, dur);
    this._play(to.el);
    this.active = 1 - this.active;
    this.dispatchEvent(new CustomEvent('advance', { detail: { token: to.token, crossfade: overlap > GAPLESS_LEAD * 2 } }));
    this._handoverDone = setTimeout(() => {
      this.handingOver = false;
      from.el.pause();
      this._clearDeck(from);
      to.gain.gain.value = 1;
      this.dispatchEvent(new CustomEvent('state', { detail: { playing: !to.el.paused } }));
    }, dur * 1000 + 60);
  }

  /** 0..1 low-frequency energy for the beat pulse. Never touches the audio. */
  bassLevel(buffer) {
    if (!this.analyser) return 0;
    this.analyser.getByteFrequencyData(buffer);
    // ~0–150 Hz at 48 kHz with fftSize 1024 → first 3–4 bins.
    const bins = Math.max(2, Math.round(150 / (this.ctx.sampleRate / this.analyser.fftSize)));
    let sum = 0;
    for (let i = 0; i < bins; i++) sum += buffer[i];
    return sum / (bins * 255);
  }

  get bufferedEnd() {
    const el = this.el;
    const t = el.currentTime;
    for (let i = 0; i < el.buffered.length; i++) {
      if (el.buffered.start(i) <= t + 0.5 && el.buffered.end(i) >= t) return el.buffered.end(i);
    }
    return el.buffered.length ? el.buffered.end(el.buffered.length - 1) : 0;
  }
}
