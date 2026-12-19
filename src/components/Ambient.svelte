<script>
  // The full-window colour wash. Two layers alternate so a song change
  // crossfades (~800 ms) instead of snapping. The art layer is a 48 px
  // pre-blurred image stretched by CSS: no live blur over a 6K window.
  // The beat pulse reads bass energy from the analyser and only changes a CSS
  // variable; it never touches the audio and stops while hidden or paused.
  //
  // Video backdrop: a looping clip of the song's music video plays muted under
  // the wash (see stores/backdrop.svelte.js). It's drawn at an eighth of the
  // window size and scaled up, so the softening blur is computed on a tiny
  // layer, and a colour-blend layer above it keeps the album tint. It pauses
  // with the music, and rests while Now Playing (which plays it full size) is open.
  import { theme } from '../lib/stores/theme.svelte.js';
  import { player, engine, current } from '../lib/stores/player.svelte.js';
  import { np } from '../lib/stores/nowplaying.svelte.js';
  import { backdrop, findLoop, loopAt } from '../lib/stores/backdrop.svelte.js';
  import { videoPick } from '../lib/stores/videopick.svelte.js';
  import { diag } from '../lib/diag.js';
  import { onMount, untrack } from 'svelte';

  let { pulse = true, video: videoOn = true } = $props();
  let layers = $state([]);

  // ---- video backdrop ----
  const track = $derived(current());
  const wantId = $derived(videoOn && track ? track.videoId : null);
  let video = $state();
  let ready = $state(false);
  let hidden = $state(typeof document !== 'undefined' && document.hidden);

  // Look the loop up a moment after the song changes, so skipping through a
  // queue doesn't fire a lookup per song.
  $effect(() => {
    const id = wantId;
    videoPick.version; // cut a new loop after "Choose video…"
    untrack(() => { backdrop.src = ''; backdrop.for = id; backdrop.status = ''; backdrop.step = ''; backdrop.error = ''; ready = false; });
    if (!id) return;
    const t = untrack(() => track);
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      findLoop(t, ctl.signal).then((url) => {
        if (!ctl.signal.aborted && url && backdrop.for === id) backdrop.src = url;
      }).catch(() => {});
    }, 900);
    return () => { clearTimeout(timer); ctl.abort(); };
  });

  // Play with the music; rest while hidden or while Now Playing shows it.
  $effect(() => {
    const el = video;
    if (!el || !backdrop.src) return;
    if (player.playing && !np.open && !hidden) el.play().catch(() => {});
    else el.pause();
  });

  function onFrames() { if (video) { video.muted = true; video.volume = 0; } ready = true; }
  function onVideoError() {
    diag('backdrop', `the clip couldn't play (${video?.error?.code ?? '?'} ${video?.error?.message || ''})`);
    backdrop.src = ''; ready = false;
  }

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

<div class="ambient" class:has-video={ready && !!backdrop.src} aria-hidden="true">
  {#each layers as layer (layer.key)}
    <div class="layer">
      <div class="grad"></div>
      {#if layer.image}<div class="art" style:background-image="url({layer.image})"></div>{/if}
    </div>
  {/each}
  {#if backdrop.src}
    {#key backdrop.src}
      <div class="video" class:on={ready}>
        <!-- Always muted: audio stays on Riddim's own engine. -->
        <video
          bind:this={video}
          src={backdrop.src}
          muted
          loop
          playsinline
          preload="auto"
          disablepictureinpicture
          disableremoteplayback
          onloadeddata={onFrames}
          ontimeupdate={() => loopAt(video)}
          onwaiting={() => loopAt(video)}
          onvolumechange={() => { if (video && (!video.muted || video.volume)) { video.muted = true; video.volume = 0; } }}
          onerror={onVideoError}
        ></video>
      </div>
    {/key}
    <div class="tint" class:on={ready}></div>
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
