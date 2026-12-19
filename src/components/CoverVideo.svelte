<script>
  // The cover art, or (when the song has a real music video and it's switched
  // on) that video in the cover's place: muted, with the sound still coming
  // from Riddim's player, and kept in step with it: it plays, pauses and
  // seeks with the song. A small button on the cover switches between them;
  // the choice is remembered.
  import { onDestroy } from 'svelte';
  import { engine, player } from '../lib/stores/player.svelte.js';
  import { findVideo, syncVideo } from '../lib/theatre.js';
  import { videoPick } from '../lib/stores/videopick.svelte.js';
  import { art } from '../lib/format.js';

  /** @type {{ track: any, size?: number }} */
  let { track, size = 900 } = $props();

  const KEY = 'riddim.np.coverVideo';
  let on = $state((() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })());
  let found = $state(null); // { src, offset } when the song has a music video
  let ready = $state(false);
  let video = $state();
  let stop = null;

  $effect(() => {
    const t = track;
    videoPick.version; // look again after "Choose video…"
    found = null; ready = false;
    if (!t) return;
    let alive = true;
    findVideo(t).then((f) => { if (alive) found = f; }).catch(() => {});
    return () => { alive = false; };
  });

  const clock = () => {
    const el = engine.el;
    return { time: el?.currentTime ?? player.position, playing: player.playing, rate: el?.playbackRate || 1 };
  };
  function onReady() {
    if (!video) return;
    video.muted = true; video.volume = 0;
    stop?.();
    stop = syncVideo(video, clock, found?.offset || 0);
    ready = true;
  }
  $effect(() => { if (!on || !found) { stop?.(); stop = null; ready = false; } });
  onDestroy(() => stop?.());

  function toggle(e) {
    e.stopPropagation();
    on = !on;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode */ }
  }
</script>

{#key track?.videoId}<img src={art(track?.thumbnail, size)} alt="" />{/key}
{#if on && found}
  {#key found.src}
    <!-- Always muted: audio stays on Riddim's own engine. -->
    <video
      class:ready
      bind:this={video}
      src={found.src}
      muted
      playsinline
      preload="auto"
      disablepictureinpicture
      disableremoteplayback
      onloadedmetadata={onReady}
      onvolumechange={() => { if (video && (!video.muted || video.volume)) { video.muted = true; video.volume = 0; } }}
      onerror={() => { stop?.(); stop = null; ready = false; found = null; }}
    ></video>
  {/key}
{/if}
{#if found}
  <button class="mv" class:on onclick={toggle} aria-pressed={on} title={on ? 'Show the cover art' : 'Play the music video here, in time with the song'}>
    {#if on}
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9.5" cy="9.5" r="1.6" fill="currentColor" /><path d="M20 15l-5-5-9 10" /></svg>
      Cover
    {:else}
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M10 9.5v5l4.5-2.5z" fill="currentColor" /></svg>
      Music video
    {/if}
  </button>
{/if}

<style>
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
  video {
    position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
    background: #000; opacity: 0; transition: opacity 500ms var(--ease-out);
    pointer-events: none;
  }
  video.ready { opacity: 1; }
  .mv {
    position: absolute; left: 14px; bottom: 14px; z-index: 2;
    display: inline-flex; align-items: center; gap: 6px;
    height: 32px; padding: 0 13px; border-radius: 999px;
    font-size: 12.5px; font-weight: 700; color: #fff;
    background: rgb(0 0 0 / 0.5); border: 1px solid rgb(255 255 255 / 0.18);
    backdrop-filter: blur(12px);
    transition: background var(--t-fast), transform 200ms var(--ease-spring);
  }
  .mv:hover { background: rgb(0 0 0 / 0.68); transform: scale(1.04); }
  .mv.on { background: rgb(var(--accent-rgb) / 0.55); }
</style>
