<script>
  // Looping animated backdrop for theatre mode when there's no video (or no
  // connection): the cover drifts slowly over the album colour wash and breathes
  // with the bass. CSS animation only, so it costs almost nothing.
  import { art } from '../lib/format.js';

  /** @type {{ track: any, reason?: string }} */
  let { track, reason = '' } = $props();
</script>

<div class="backdrop" aria-hidden="true">
  {#if track?.thumbnail}
    {#key track.videoId}
      <div class="drift"><img src={art(track.thumbnail, 120)} alt="" /></div>
    {/key}
  {/if}
  <div class="blob a"></div>
  <div class="blob b"></div>
  <div class="blob c"></div>
  <div class="grain"></div>
</div>
{#if reason}<span class="reason">{reason}</span>{/if}

<style>
  .backdrop { position: absolute; inset: 0; overflow: hidden; background: #050506; }
  .drift {
    position: absolute; inset: -12%; overflow: hidden;
    animation: drift 38s ease-in-out infinite alternate, fade 1.2s var(--ease-out);
    transform: scale(calc(1.08 + var(--pulse, 0) * 0.025));
  }
  /* Blur a 1/8-size copy and scale it up, so the drift animates a cheap layer. */
  .drift img {
    width: 12.5%; height: 12.5%; object-fit: cover; transform: scale(8); transform-origin: 0 0;
    filter: blur(4.5px) saturate(1.35) brightness(0.6);
  }
  @keyframes drift {
    0% { translate: -3% -2%; rotate: -2deg; }
    50% { translate: 3% 1%; rotate: 1.5deg; }
    100% { translate: -1% 3%; rotate: -0.5deg; }
  }
  @keyframes fade { from { opacity: 0; } }
  .blob {
    position: absolute; width: 60vmax; height: 60vmax; border-radius: 50%;
    mix-blend-mode: screen; opacity: 0.45;
    /* A soft radial falloff instead of an 80px live blur. */
    -webkit-mask-image: radial-gradient(closest-side, #000 25%, transparent 100%);
    mask-image: radial-gradient(closest-side, #000 25%, transparent 100%);
  }
  .a { background: var(--wash-1, #1b3a4f); left: -15vmax; top: -20vmax; animation: orbit 46s linear infinite; }
  .b { background: var(--wash-2, #102030); right: -20vmax; bottom: -25vmax; animation: orbit 58s linear infinite reverse; }
  .c { background: var(--accent); left: 30%; top: 40%; width: 30vmax; height: 30vmax; opacity: calc(0.12 + var(--pulse, 0) * 0.25); animation: orbit 34s linear infinite; }
  @keyframes orbit { from { rotate: 0deg; transform: translateX(6vmax); } to { rotate: 360deg; transform: translateX(6vmax); } }
  .grain {
    position: absolute; inset: 0; opacity: 0.08; pointer-events: none;
    background-image: radial-gradient(rgb(255 255 255 / 0.5) 0.5px, transparent 0.6px);
    background-size: 3px 3px;
  }
  .reason {
    position: absolute; top: 18px; left: 50%; translate: -50% 0; z-index: 3;
    font-size: 12px; font-weight: 600; color: var(--text-3);
    padding: 4px 12px; border-radius: 999px; background: rgb(0 0 0 / 0.35); border: 1px solid var(--glass-line);
  }
  @media (prefers-reduced-motion: reduce) { .drift, .blob { animation: none; } }
</style>
