<script>
  // Lyrics a touch early or late for this song? Two small buttons move the
  // words by a twentieth of a second at a time; tap the number to reset.
  import { nudgeFor, setNudge } from '../lib/stores/lyricsync.svelte.js';

  /** @type {{ id: string | null | undefined, step?: number }} */
  let { id, step = 0.1 } = $props();
  const value = $derived(nudgeFor(id));
  const label = $derived(`${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(value % 0.1 ? 2 : 1)}s`);
</script>

<div class="nudge" class:set={value !== 0} role="group" aria-label="Lyric timing">
  <button onclick={() => setNudge(id, value - step)} title="Show the words earlier" aria-label="Show the words earlier">
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
  </button>
  <button class="val" onclick={() => setNudge(id, 0)} title={value ? 'Reset lyric timing' : 'Lyric timing: tap the arrows if the words run early or late'}>{label}</button>
  <button onclick={() => setNudge(id, value + step)} title="Show the words later" aria-label="Show the words later">
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6" /></svg>
  </button>
</div>

<style>
  .nudge {
    display: inline-flex; align-items: center; gap: 2px;
    height: 26px; padding: 0 3px; border-radius: 999px;
    background: rgb(255 255 255 / 0.06); border: 1px solid var(--glass-line);
    color: var(--text-3);
    opacity: 0.55; transition: opacity 200ms;
  }
  .nudge:hover, .nudge:focus-within, .nudge.set { opacity: 1; }
  .nudge.set .val { color: var(--accent); }
  button { display: grid; place-items: center; height: 22px; min-width: 22px; border-radius: 999px; color: inherit; }
  button:hover { background: rgb(255 255 255 / 0.1); color: var(--text-1); }
  .val { padding: 0 6px; font-size: 11.5px; font-weight: 650; font-variant-numeric: tabular-nums; }
</style>
