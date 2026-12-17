<script>
  // The full-window colour wash. Two layers alternate so a song change
  // crossfades (~800 ms) instead of snapping. The art layer is a 48 px
  // pre-blurred image stretched by CSS: no live blur over a 6K window.
  // The beat pulse reads bass energy from the analyser and only changes a CSS
  // variable; it never touches the audio and stops while hidden or paused.
  //
  // Video backdrop: the song's music video (the one theatre mode finds) plays
  // muted under the wash, in step with the audio. It's drawn at an eighth of
  // the window size and scaled up, so the softening blur is computed on a tiny
  // layer, and a colour-blend layer above it keeps the album tint. Now Playing
  // reuses this same element (see stores/backdrop.svelte.js).
  import { theme } from '../lib/stores/theme.svelte.js';
  import { player, engine, current } from '../lib/stores/player.svelte.js';
  import { np } from '../lib/stores/nowplaying.svelte.js';
  import { backdrop } from '../lib/stores/backdrop.svelte.js';
  import { findVideo, syncVideo } from '../lib/theatre.js';
  import { onMount, untrack } from 'svelte';

  let { pulse = true, video: videoOn = true } = $props();
  let layers = $state([]);

  // ---- video backdrop ----
  const track = $derived(current());
  const wantId = $derived(videoOn && track ? track.videoId : null);
  let video = $state();
  let src = $state('');
  let offset = $state(0);
  let hidden = $state(typeof document !== 'undefined' && document.hidden);
  let token = 0;

  // Find the video a moment after the song changes, so skipping through a
  // queue doesn't fire a lookup per song.
  $effect(() => {
    const id = wantId;
    const mine = ++token;
    untrack(() => { src = ''; backdrop.ready = false; });
    if (!id) return;
    const t = untrack(() => track);
    const timer = setTimeout(() => {
      findVideo(t).then((found) => {
        if (mine !== token || !found) return;
        offset = found.offset;
        src = found.src;
      });
    }, 900);
    return () => clearTimeout(timer);
  });

  // Follow the audio while showing; theatre has its own copy, so rest then.
  $effect(() => {
    const el = video;
    if (!el || !src || np.theatre || hidden) return;
    const stop = syncVideo(el, () => ({
      time: engine.el?.currentTime ?? player.position,
      playing: player.playing,
      rate: engine.el?.playbackRate || 1,
    }), offset);
    return () => { stop(); try { el.pause(); } catch { /* ignore */ } };
  });

  $effect(() => { backdrop.el = video || null; });

  function onFrames() { if (video) { video.muted = true; video.volume = 0; } backdrop.ready = true; }
  function onVideoError() { src = ''; backdrop.ready = false; }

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
    const onVis = () => { hidden = document.hidden; };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', onVis); };
  });
</script>

<div class="ambient" class:has-video={backdrop.ready && !!src} aria-hidden="true">
  {#each layers as layer (layer.key)}
    <div class="layer">
      <div class="grad"></div>
      {#if layer.image}<div class="art" style:background-image="url({layer.image})"></div>{/if}
    </div>
  {/each}
  {#if src}
    {#key src}
      <div class="video" class:on={backdrop.ready}>
        <!-- Always muted: audio stays on Riddim's own engine. -->
        <video
          bind:this={video}
          {src}
          muted
          playsinline
          preload="auto"
          disablepictureinpicture
          disableremoteplayback
          onloadeddata={onFrames}
          onvolumechange={() => { if (video && (!video.muted || video.volume)) { video.muted = true; video.volume = 0; } }}
          onerror={onVideoError}
        ></video>
      </div>
    {/key}
    <div class="tint" class:on={backdrop.ready}></div>
  {/if}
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
  /* Video backdrop: an eighth-size layer scaled up 8x (plus a little overscan
     so the blurred edge stays off screen). */
  .video {
    position: absolute; inset: 0; overflow: hidden;
    opacity: 0; transition: opacity 1400ms var(--ease-out);
  }
  .video.on { opacity: 0.62; }
  .video video {
    position: absolute; left: -4%; top: -4%;
    width: 13.5%; height: 13.5%;
    object-fit: cover;
    transform: scale(8); transform-origin: 0 0;
    filter: blur(2.5px) saturate(1.25) brightness(calc(0.62 + var(--pulse, 0) * 0.12));
  }
  /* Album tint over the video: keeps the picture's light and shade, takes
     the hue of the cover. */
  .tint {
    position: absolute; inset: 0; opacity: 0;
    background:
      radial-gradient(120% 90% at 8% 0%, rgb(var(--wash-1) / 1) 0%, transparent 70%),
      radial-gradient(90% 80% at 100% 30%, rgb(var(--wash-2) / 1) 0%, transparent 75%),
      radial-gradient(110% 90% at 40% 110%, rgb(var(--wash-3) / 1) 0%, transparent 80%),
      rgb(var(--accent-rgb, 120 120 140) / 1);
    mix-blend-mode: color;
    transition: opacity 1400ms var(--ease-out);
  }
  .tint.on { opacity: 0.45; }
  .has-video .art { opacity: 0.15; }

  .vignette {
    position: absolute; inset: 0;
    background:
      linear-gradient(to bottom, rgb(5 5 6 / 0.15), rgb(5 5 6 / 0.55)),
      radial-gradient(140% 100% at 50% 0%, transparent 40%, rgb(5 5 6 / 0.55));
  }
</style>
