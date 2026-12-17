<script>
  // The full-window colour wash. Two layers alternate so a song change
  // crossfades (~800 ms) instead of snapping. The art layer is a 48 px
  // pre-blurred image stretched by CSS: no live blur over a 6K window.
  // The beat pulse reads bass energy from the analyser and only changes a CSS
  // variable; it never touches the audio and stops while hidden or paused.
  import { theme } from '../lib/stores/theme.svelte.js';
  import { player, engine } from '../lib/stores/player.svelte.js';
  import { onMount, untrack } from 'svelte';

  let { pulse = true } = $props();
  let layers = $state([]);

  $effect(() => {
    const key = theme.washKey;
    const image = theme.washImage;
    untrack(() => { layers = [...layers.slice(-1), { key, image }]; });
  });

  onMount(() => {
    const buf = new Uint8Array(512);
    let raf = 0;
    let level = 0;
    const root = document.documentElement.style;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!pulse || !player.playing || document.hidden) {
        if (level > 0.001) { level *= 0.9; root.setProperty('--pulse', level.toFixed(3)); }
        return;
      }
      const raw = engine.bassLevel(buf);
      // Fast attack, slow release, and a floor so quiet passages stay calm.
      const target = Math.max(0, (raw - 0.35) / 0.65);
      level = target > level ? level + (target - level) * 0.5 : level + (target - level) * 0.08;
      root.setProperty('--pulse', level.toFixed(3));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
</script>

<div class="ambient" aria-hidden="true">
  {#each layers as layer (layer.key)}
    <div class="layer">
      <div class="grad"></div>
      {#if layer.image}<div class="art" style:background-image="url({layer.image})"></div>{/if}
    </div>
  {/each}
  <div class="vignette"></div>
</div>

<style>
  .ambient {
    position: fixed; inset: 0; z-index: 0; pointer-events: none;
    background: var(--bg);
    opacity: var(--wash-opacity);
    transition: opacity var(--t-wash) var(--ease-out);
  }
  .layer { position: absolute; inset: 0; animation: wash-in var(--t-wash) var(--ease-out) both; }
  @keyframes wash-in { from { opacity: 0; } }
  .grad {
    position: absolute; inset: 0;
    background:
      radial-gradient(120% 90% at 8% 0%, rgb(var(--wash-1) / 1) 0%, transparent 60%),
      radial-gradient(90% 80% at 100% 30%, rgb(var(--wash-2) / 0.95) 0%, transparent 65%),
      radial-gradient(110% 90% at 40% 110%, rgb(var(--wash-3) / 1) 0%, transparent 70%),
      var(--bg);
  }
  .art {
    position: absolute; inset: -10%;
    background-size: cover; background-position: center;
    opacity: calc(0.38 + var(--pulse, 0) * 0.14);
    transform: scale(calc(1 + var(--pulse, 0) * 0.015));
    mix-blend-mode: screen;
    filter: brightness(0.55) saturate(1.2);
    image-rendering: auto;
  }
  .vignette {
    position: absolute; inset: 0;
    background:
      linear-gradient(to bottom, rgb(5 5 6 / 0.15), rgb(5 5 6 / 0.55)),
      radial-gradient(140% 100% at 50% 0%, transparent 40%, rgb(5 5 6 / 0.55));
  }
</style>
