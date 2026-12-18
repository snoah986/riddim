<script>
  // Lyrics with loading / empty / error states. Used by the side panel and Now Playing.
  import { untrack } from 'svelte';
  import WordLyrics from './WordLyrics.svelte';
  import LyricNudge from './LyricNudge.svelte';
  import { nudgeFor } from '../lib/stores/lyricsync.svelte.js';
  import { current, engine, player, seek, togglePlay } from '../lib/stores/player.svelte.js';
  import { lyrics, ensureLyrics, retryLyrics } from '../lib/stores/lyrics.svelte.js';

  /** @type {{ size?: 'panel' | 'stage' }} */
  let { size = 'panel' } = $props();

  const track = $derived(current());

  // Word fill follows the engine's own clock, minus the time the sound takes
  // to reach the speakers (Web Audio's buffers plus the device's own delay,
  // which is large on Bluetooth), minus this song's nudge. Tapping a word
  // seeks there and plays.
  function outputDelay() {
    const ctx = engine.ctx;
    if (!ctx) return 0;
    const d = (Number(ctx.baseLatency) || 0) + (Number(ctx.outputLatency) || 0);
    return Math.max(0, Math.min(0.6, d));
  }
  const shift = () => outputDelay() + nudgeFor(track?.videoId);
  const clock = () => (Number.isFinite(engine.el?.currentTime) ? engine.el.currentTime : player.position) - shift();
  function onseek(seconds) {
    seek(Math.max(0, seconds + shift()));
    if (!player.playing) togglePlay();
  }
  // Only the song should re-run this: the store's own status changes must not
  // (that would retry in a tight loop after an error).
  $effect(() => { const t = track; untrack(() => ensureLyrics(t)); });

  const data = $derived(lyrics.trackId === track?.videoId ? lyrics.data : null);
  const hint = $derived(
    data && (data.mode === 'word' || data.mode === 'line') && !data.precise ? 'Estimated timing'
    : data?.mode === 'plain' ? 'Not synced' : ''
  );
</script>

<div class="wrap {size}">
  {#if !track}
    <div class="state"><p>Play a song to see its lyrics here.</p></div>
  {:else if lyrics.status === 'loading' || (lyrics.status === 'idle')}
    <div class="state loading" aria-busy="true">
      {#each [78, 62, 88, 54, 70] as w}<span class="skeleton bar" style:width="{w}%"></span>{/each}
    </div>
  {:else if lyrics.status === 'error'}
    <div class="state">
      <p>Couldn’t load the lyrics.</p>
      <button class="btn-pill btn-glass" onclick={() => retryLyrics(track)}>Try again</button>
    </div>
  {:else if data?.mode === 'instrumental'}
    <div class="state"><p class="big">♪</p><p>Instrumental. Enjoy it.</p></div>
  {:else if !data || data.mode === 'none'}
    <div class="state"><p>No lyrics for this song yet.</p></div>
  {:else}
    <div class="tools">
      {#if hint}<span class="hint" title={hint === 'Estimated timing' ? 'Timing is estimated from the song’s rhythm, so it may be slightly off.' : 'These lyrics have no timing, so they don’t follow the song.'}>{hint}</span>{/if}
      {#if data.mode === 'word' || data.mode === 'line'}<LyricNudge id={track.videoId} />{/if}
    </div>
    <WordLyrics {data} {size} {clock} {onseek} />
  {/if}
</div>

<style>
  .wrap { position: relative; height: 100%; min-height: 0; display: flex; flex-direction: column; }
  .wrap > :global(.lyrics) { flex: 1; min-height: 0; }
  .state { flex: 1; display: grid; place-content: center; justify-items: center; gap: var(--s3); text-align: center; color: var(--text-3); padding: var(--s5); }
  .state p { margin: 0; font-size: 14px; }
  .stage .state p { font-size: 20px; }
  .big { font-size: 40px !important; color: var(--text-2); }
  .loading { place-content: start; justify-items: start; gap: 18px; padding: 30% var(--s3) 0; }
  .stage .loading { padding: 30% 0 0; }
  .bar { height: 22px; border-radius: 8px; display: block; }
  .stage .bar { height: 40px; }
  .tools {
    position: absolute; top: 4px; right: var(--s3); z-index: 2;
    display: flex; align-items: center; gap: 6px;
  }
  .stage .tools { top: 0; right: 0; }
  .hint {
    font-size: 11px; font-weight: 600; letter-spacing: 0.02em;
    color: var(--text-3); padding: 3px 9px; border-radius: 999px;
    background: rgb(255 255 255 / 0.06); border: 1px solid var(--glass-line);
  }
  .stage .hint { font-size: 12px; }
</style>
