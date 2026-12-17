<script>
  // The phone's colour wash: same gradient and pre-blurred art layer as the
  // desktop, crossfading on a song change. No beat pulse on the phone.
  import { untrack } from 'svelte';
  import { wash } from '../lib/theme.svelte.js';
  let layers = $state([]);
  $effect(() => {
    const key = wash.key;
    const image = wash.image;
    untrack(() => { layers = [...layers.slice(-1), { key, image }]; });
  });
</script>

<div class="ambient" aria-hidden="true">
  {#each layers as layer (layer.key)}
    <div class="layer">
      <div class="grad"></div>
      {#if layer.image}<div class="art" style:background-image="url({layer.image})"></div>{/if}
    </div>
  {/each}
  <div class="fade"></div>
</div>

<style>
  .ambient { position: fixed; inset: 0; z-index: 0; pointer-events: none; opacity: var(--wash-opacity); transition: opacity var(--t-wash) var(--ease-out); }
  .layer { position: absolute; inset: 0; animation: wash-in var(--t-wash) var(--ease-out) both; }
  @keyframes wash-in { from { opacity: 0; } }
  .grad { position: absolute; inset: 0; background:
    radial-gradient(130% 60% at 10% 0%, rgb(var(--wash-1) / 1) 0%, transparent 62%),
    radial-gradient(100% 55% at 100% 35%, rgb(var(--wash-2) / 0.9) 0%, transparent 66%),
    radial-gradient(120% 60% at 40% 110%, rgb(var(--wash-3) / 1) 0%, transparent 70%),
    var(--bg); }
  .art { position: absolute; inset: -10%; background-size: cover; background-position: center; opacity: 0.32; mix-blend-mode: screen; filter: brightness(0.5) saturate(1.2); }
  .fade { position: absolute; inset: 0; background: linear-gradient(rgb(5 5 6 / 0) 0%, rgb(5 5 6 / 0.35) 45%, rgb(5 5 6 / 0.75) 100%); }
</style>
