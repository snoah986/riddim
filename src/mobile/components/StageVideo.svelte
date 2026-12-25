<script>
  // Crossfading background clips. The app changes S.stageUrl as the song plays.
  // The old clip keeps playing under the new one until the new clip is ready,
  // then the two fade across each other.
  import { untrack } from 'svelte';
  import { S, advanceStage } from '../lib/app.svelte.js';

  let { playing = false, dim = false, variant = 'ambient', onready = () => {} } = $props();
  const FADE_MS = 1400;
  const ADVANCE_LEAD = 2.2;
  let layers = $state([]);
  let activeKey = $state(0);
  let activeReady = $state(false);
  let wrap = $state();
  let keySeq = 0;
  let cleanupTimer = null;
  let pageHidden = $state(typeof document !== 'undefined' && document.hidden);

  $effect(() => {
    const onVis = () => { pageHidden = document.hidden; };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  });

  $effect(() => {
    const url = S.stageUrl;
    const clip = Number(S.stageClip) || 14;
    if (!url) {
      clearTimeout(cleanupTimer); cleanupTimer = null;
      untrack(() => { layers = []; activeKey = 0; activeReady = false; });
      return;
    }
    const current = untrack(() => layers);
    if (current.length && current[current.length - 1].url === url) return;
    const key = ++keySeq;
    const previous = current.slice(-1);
    clearTimeout(cleanupTimer); cleanupTimer = null;
    untrack(() => {
      layers = [...previous, { key, url, clip, ready: false }];
      activeKey = key;
      activeReady = false;
    });
  });

  const anyReady = $derived(layers.some((layer) => layer.ready));
  const shownKey = $derived.by(() => {
    if (activeReady) return activeKey;
    if (layers.length > 1) {
      const previous = layers[layers.length - 2];
      if (previous.ready) return previous.key;
    }
    return 0;
  });
  $effect(() => { onready(anyReady); });

  function markReady(key) {
    const layer = layers.find((item) => item.key === key);
    if (!layer) return;
    layer.ready = true;
    if (key !== activeKey) return;
    activeReady = true;
    clearTimeout(cleanupTimer);
    cleanupTimer = setTimeout(() => {
      cleanupTimer = null;
      untrack(() => { layers = layers.filter((item) => item.key === key); });
    }, FADE_MS + 500);
  }

  function fail(key) {
    const layer = layers.find((item) => item.key === key);
    if (!layer) return;
    if (key !== activeKey) {
      untrack(() => { layers = layers.filter((item) => item.key !== key); });
      return;
    }
    untrack(() => { layers = layers.filter((item) => item.key !== key); });
    if (advanceStage(layer.url)) return;
    clearTimeout(cleanupTimer); cleanupTimer = null;
    untrack(() => { layers = []; activeKey = 0; activeReady = false; });
  }

  function tick(layer, video) {
    if (!video || !S.stageUrl || layer.url !== S.stageUrl) return;
    const clip = layer.clip || 14;
    const time = Number(video.currentTime) || 0;
    if (time >= clip - ADVANCE_LEAD && advanceStage(layer.url)) return;
    // A loop that was not cut to the clip length is restarted by hand.
    if (Number.isFinite(video.duration) && video.duration > clip + 1 && time >= clip - 0.15) {
      try { video.currentTime = 0; } catch { /* ignore */ }
    }
  }

  function playAll(want) {
    if (!wrap) return;
    for (const video of wrap.querySelectorAll('video')) {
      if (want) {
        video.muted = true;
        video.volume = 0;
        const started = video.play();
        if (started && started.catch) started.catch(() => {});
      } else {
        try { video.pause(); } catch { /* ignore */ }
      }
    }
  }

  $effect(() => {
    if (!wrap) return;
    const keys = layers.map((layer) => layer.key).join(',');
    playAll(!!playing && !pageHidden && keys.length > 0);
  });

  // Some phones block a video started without a fresh touch. Retry on touch.
  $effect(() => {
    const retry = () => { if (playing && !pageHidden) playAll(true); };
    document.addEventListener('pointerdown', retry, { passive: true });
    document.addEventListener('touchstart', retry, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', retry);
      document.removeEventListener('touchstart', retry);
    };
  });
</script>

<div class="stage-bg {variant}" class:dim={dim} class:on={anyReady} bind:this={wrap} aria-hidden="true">
  {#each layers as layer (layer.key)}
    <video
      src={layer.url}
      muted
      loop
      playsinline
      preload="auto"
      disablepictureinpicture
      disableremoteplayback
      class:on={layer.key === shownKey && layer.ready}
      onloadeddata={(event) => {
        const video = event.currentTarget;
        video.muted = true; video.volume = 0;
        markReady(layer.key);
      }}
      onerror={() => fail(layer.key)}
      ontimeupdate={(event) => tick(layer, event.currentTarget)}
      onwaiting={(event) => tick(layer, event.currentTarget)}
      onvolumechange={(event) => {
        const video = event.currentTarget;
        if (!video.muted || video.volume) { video.muted = true; video.volume = 0; }
      }}
    ></video>
  {/each}
</div>

<style>
  .stage-bg { position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; opacity: 0; transition: opacity 900ms var(--ease-out); }
  .stage-bg video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 1400ms ease-in-out; }
  .stage-bg video.on { opacity: 1; }
  .stage-bg.ambient.on { opacity: 0.56; }
  .stage-bg.ambient video { filter: saturate(1.18) brightness(0.72); }
  .stage-bg.player.on { opacity: 0.7; }
  .stage-bg.player.on.dim { opacity: 0.4; filter: blur(6px); }
</style>
