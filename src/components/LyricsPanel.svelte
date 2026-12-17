<script>
  // Lyrics with loading / empty / error states. Used by the side panel and Now Playing.
  import WordLyrics from './WordLyrics.svelte';
  import { current, engine, player, seek, togglePlay } from '../lib/stores/player.svelte.js';
  import { lyrics, ensureLyrics, retryLyrics } from '../lib/stores/lyrics.svelte.js';

  /** @type {{ size?: 'panel' | 'stage' }} */
  let { size = 'panel' } = $props();

  const track = $derived(current());

  // Word fill follows the engine's own clock; tapping a word seeks and plays.
  const clock = () => (Number.isFinite(engine.el?.currentTime) ? engine.el.currentTime : player.position);
  function onseek(seconds) {
    seek(seconds);
    if (!player.playing) togglePlay();
  }
  $effect(() => { ensureLyrics(track); });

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
    {#if hint}<span class="hint" title={hint === 'Estimated timing' ? 'Timing is estimated from the song’s rhythm, so it may be slightly off.' : 'These lyrics have no timing, so they don’t follow the song.'}>{hint}</span>{/if}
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
  .hint {
    position: absolute; top: 4px; right: var(--s3); z-index: 2;
    font-size: 11px; font-weight: 600; letter-spacing: 0.02em;
    color: var(--text-3); padding: 3px 9px; border-radius: 999px;
    background: rgb(255 255 255 / 0.06); border: 1px solid var(--glass-line);
  }
  .stage .hint { top: 0; right: 0; font-size: 12px; }
</style>
