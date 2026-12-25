<script>
  // The phone's colour wash: same gradient and pre-blurred art layer as the
  // desktop, crossfading on a song change. No beat pulse on the phone.
  // The song's 4K clips play over it behind the screens when the desktop
  // provides them; otherwise the cover art moves slowly as the backdrop.
  import { untrack } from 'svelte';
  import { wash } from '../lib/theme.svelte.js';
  import { S, isPlaying } from '../lib/app.svelte.js';
  import StageVideo from './StageVideo.svelte';
  let layers = $state([]);
  $effect(() => {
    const key = wash.key;
    const image = wash.image;
    untrack(() => { layers = [...layers.slice(-1), { key, image }]; });
  });

  const playing = $derived(isPlaying());
  let ready = $state(false);
</script>

<div class="ambient" class:has-video={ready && !!S.stageUrl} aria-hidden="true">
  {#each layers as layer (layer.key)}
    <div class="layer">
      <div class="grad"></div>
      {#if layer.image}<div class="art" style:background-image="url({layer.image})"></div>{/if}
    </div>
  {/each}
  <StageVideo variant="ambient" playing={playing && !S.playerOpen} onready={(value) => { ready = value; }} />
  <div class="fade"></div>
</div>

<style>
  .ambient { position: fixed; inset: 0; z-index: 0; pointer-events: none; opacity: var(--wash-opacity); transition: opacity var(--t-wash) var(--ease-out); overflow: hidden; }
  .layer { position: absolute; inset: 0; animation: wash-in var(--t-wash) var(--ease-out) both; }
  @keyframes wash-in { from { opacity: 0; } }
  .grad { position: absolute; inset: 0; background:
    radial-gradient(130% 60% at 10% 0%, rgb(var(--wash-1) / 1) 0%, transparent 62%),
    radial-gradient(100% 55% at 100% 35%, rgb(var(--wash-2) / 0.9) 0%, transparent 66%),
    radial-gradient(120% 60% at 40% 110%, rgb(var(--wash-3) / 1) 0%, transparent 70%),
    var(--bg); }
  .art { position: absolute; inset: -10%; background-size: cover; background-position: center; opacity: 0.38; mix-blend-mode: screen; filter: brightness(0.5) saturate(1.2); animation: cover-pan 24s ease-in-out infinite alternate; will-change: transform; }
  @keyframes cover-pan {
    from { transform: scale(1.04) translate3d(0, 0, 0); }
    to { transform: scale(1.14) translate3d(-2.5%, -1.8%, 0); }
  }
  .has-video .art { opacity: 0.1; animation-play-state: paused; }
  .fade { position: absolute; inset: 0; background: linear-gradient(rgb(5 5 6 / 0) 0%, rgb(5 5 6 / 0.35) 45%, rgb(5 5 6 / 0.75) 100%); }
</style>
