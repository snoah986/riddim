<script>
  // Theatre mode: the music video, muted and visual only, following the audio.
  // Falls back to the animated backdrop when there's no video or no connection.
  import { onDestroy } from 'svelte';
  import TheatreBackdrop from './TheatreBackdrop.svelte';
  import { engine, player } from '../lib/stores/player.svelte.js';
  import { findVideo, syncVideo } from '../lib/theatre.js';
  import { videoPick } from '../lib/stores/videopick.svelte.js';

  /** @type {{ track: any }} */
  let { track } = $props();

  let status = $state('looking'); // looking | video | fallback
  let reason = $state('');
  let src = $state('');
  let offset = 0;
  let video = $state();
  let stop = null;
  let token = 0;

  $effect(() => {
    const t = track;
    videoPick.version; // look again after "Choose video…"
    const mine = ++token;
    stop?.(); stop = null;
    status = 'looking'; src = ''; reason = '';
    if (!t) { status = 'fallback'; return; }
    if (navigator.onLine === false) { status = 'fallback'; reason = 'Offline, so no video'; return; }
    findVideo(t).then((found) => {
      if (mine !== token) return;
      if (!found) { status = 'fallback'; reason = 'No video for this song'; return; }
      offset = found.offset; src = found.src; status = 'video';
    });
  });

  function clock() {
    const el = engine.el;
    return { time: el?.currentTime ?? player.position, playing: player.playing, rate: el?.playbackRate || 1 };
  }

  function onReady() {
    if (!video) return;
    video.muted = true; video.volume = 0;
    stop?.();
    stop = syncVideo(video, clock, offset);
  }

  function onError() { stop?.(); stop = null; status = 'fallback'; reason = 'The video couldn’t play'; }

  onDestroy(() => { token++; stop?.(); });
</script>

<div class="theatre">
  <TheatreBackdrop {track} reason={status === 'fallback' ? reason : ''} />
  {#if status === 'video' && src}
    {#key src}
      <!-- Always muted: audio stays on Riddim's own engine. -->
      <video
        bind:this={video}
        {src}
        muted
        playsinline
        preload="auto"
        disablepictureinpicture
        disableremoteplayback
        controlslist="nodownload noplaybackrate noremoteplayback"
        onloadedmetadata={onReady}
        onvolumechange={() => { if (video && (!video.muted || video.volume)) { video.muted = true; video.volume = 0; } }}
        onerror={onError}
      ></video>
    {/key}
  {/if}
  {#if status === 'looking'}<span class="looking"><span class="spin"></span>Finding the video…</span>{/if}
</div>

<style>
  .theatre { position: absolute; inset: 0; background: #000; overflow: hidden; }
  video {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: contain; background: transparent;
    animation: in 700ms var(--ease-out);
    pointer-events: none;
  }
  @keyframes in { from { opacity: 0; } }
  .looking {
    position: absolute; top: 18px; left: 50%; translate: -50% 0; z-index: 3;
    display: flex; align-items: center; gap: 8px;
    font-size: 12px; font-weight: 600; color: var(--text-2);
    padding: 5px 12px; border-radius: 999px; background: rgb(0 0 0 / 0.4); border: 1px solid var(--glass-line);
  }
  .spin { width: 12px; height: 12px; border-radius: 50%; border: 2px solid rgb(255 255 255 / 0.25); border-top-color: var(--accent); animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
