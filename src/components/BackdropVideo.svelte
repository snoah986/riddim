<script>
  // Now Playing's video background. Paints frames from the ambient backdrop's
  // <video> (one stream for the whole app) onto a canvas sized to the window,
  // cropped like object-fit: cover, with the album colour blended over it.
  // `soft` draws a small frame and lets CSS soften it; otherwise it's sharp.
  import { onMount } from 'svelte';
  import { backdrop } from '../lib/stores/backdrop.svelte.js';

  /** @type {{ soft?: boolean }} */
  let { soft = true } = $props();

  let canvas = $state();
  const on = $derived(backdrop.ready && !!backdrop.el);

  onMount(() => {
    let raf = 0, last = -1, lastAt = 0, ctx = null;
    const paint = (ts) => {
      raf = requestAnimationFrame(paint);
      const v = backdrop.el;
      if (!canvas || !v || !backdrop.ready || v.readyState < 2 || document.hidden) return;
      // ~30 fps is plenty for a background, and skip frames that haven't changed.
      if (ts - lastAt < 30) return;
      const w = Math.round(soft ? 360 : Math.min(1920, window.innerWidth * Math.min(window.devicePixelRatio || 1, 1.5)));
      const h = Math.round(w * window.innerHeight / Math.max(1, window.innerWidth));
      const resized = canvas.width !== w || canvas.height !== h;
      if (resized) { canvas.width = w; canvas.height = h; ctx = null; }
      if (!resized && v.currentTime === last) return;
      last = v.currentTime; lastAt = ts;
      ctx ||= canvas.getContext('2d', { alpha: false });
      const vw = v.videoWidth, vh = v.videoHeight;
      if (!ctx || !vw || !vh) return;
      const scale = Math.max(w / vw, h / vh);
      const sw = w / scale, sh = h / scale;
      ctx.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  });
</script>

<div class="bv" class:on class:soft aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
  <div class="tint"></div>
</div>

<style>
  .bv { position: absolute; inset: 0; overflow: hidden; opacity: 0; transition: opacity 1200ms var(--ease-out); pointer-events: none; }
  .bv.on { opacity: 1; }
  canvas {
    position: absolute; inset: 0; width: 100%; height: 100%; display: block;
    filter: saturate(1.15) brightness(calc(0.78 + var(--pulse, 0) * 0.08));
  }
  .soft canvas {
    inset: -6%; width: 112%; height: 112%;
    filter: blur(22px) saturate(1.35) brightness(calc(0.55 + var(--pulse, 0) * 0.1));
    transform: scale(calc(1 + var(--pulse, 0) * 0.015));
  }
  /* Album tint: the video keeps its light and shade, the cover sets the hue. */
  .tint {
    position: absolute; inset: 0;
    background:
      radial-gradient(120% 90% at 10% 0%, rgb(var(--wash-1) / 1) 0%, transparent 70%),
      radial-gradient(90% 80% at 100% 40%, rgb(var(--wash-2) / 1) 0%, transparent 75%),
      rgb(var(--accent-rgb) / 1);
    mix-blend-mode: color;
    opacity: 0.22;
  }
  .soft .tint { opacity: 0.4; }
</style>
