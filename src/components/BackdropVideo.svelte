<script>
  // Now Playing's moving background: the song's looping music-video clip at
  // full quality (up to 4K), playing with the music and pausing with it. The
  // album colour is blended over it, and `dim` darkens it behind lyrics and
  // the cover so text stays easy to read. Shows nothing until frames arrive,
  // so the cover background underneath covers the wait.
  import { backdrop, loopAt } from '../lib/stores/backdrop.svelte.js';
  import { player } from '../lib/stores/player.svelte.js';

  /** @type {{ dim?: boolean }} */
  let { dim = true } = $props();

  let video = $state();
  let ready = $state(false);
  let hidden = $state(typeof document !== 'undefined' && document.hidden);

  $effect(() => { backdrop.src; ready = false; });
  $effect(() => {
    const el = video;
    if (!el || !backdrop.src) return;
    if (player.playing && !hidden) el.play().catch(() => {});
    else el.pause();
  });
</script>

<svelte:document onvisibilitychange={() => { hidden = document.hidden; }} />

<div class="bv" class:on={ready && !!backdrop.src} class:dim aria-hidden="true">
  {#if backdrop.src}
    {#key backdrop.src}
      <video
        bind:this={video}
        src={backdrop.src}
        muted
        loop
        playsinline
        preload="auto"
        disablepictureinpicture
        disableremoteplayback
        onloadeddata={() => { if (video) { video.muted = true; video.volume = 0; } ready = true; }}
        ontimeupdate={() => loopAt(video)}
        onwaiting={() => loopAt(video)}
        onerror={() => { ready = false; }}
      ></video>
    {/key}
  {/if}
  <div class="tint"></div>
</div>

<style>
  .bv { position: absolute; inset: 0; overflow: hidden; opacity: 0; transition: opacity 1200ms var(--ease-out); pointer-events: none; }
  .bv.on { opacity: 1; }
  video {
    position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block;
    filter: saturate(1.1) brightness(calc(0.82 + var(--pulse, 0) * 0.08));
  }
  .dim video {
    filter: saturate(1.15) brightness(calc(0.5 + var(--pulse, 0) * 0.08));
    transform: scale(calc(1.01 + var(--pulse, 0) * 0.012));
  }
  /* Album tint: the video keeps its light and shade, the cover sets the hue. */
  .tint {
    position: absolute; inset: 0;
    background:
      radial-gradient(120% 90% at 10% 0%, rgb(var(--wash-1) / 1) 0%, transparent 70%),
      radial-gradient(90% 80% at 100% 40%, rgb(var(--wash-2) / 1) 0%, transparent 75%),
      rgb(var(--accent-rgb) / 1);
    mix-blend-mode: color;
    opacity: 0.18;
  }
  .dim .tint { opacity: 0.3; }
</style>
