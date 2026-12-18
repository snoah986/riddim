<script>
  // Title-bar pill: shows when a Riddim update is ready, and its progress.
  import Icon from './Icon.svelte';
  import { update, startUpdate } from '../lib/stores/update.svelte.js';

  const title = $derived(update.running
    ? 'Updating Riddim. Music pauses for a moment when the window reloads.'
    : `${update.message} Click to update; Riddim reloads and carries on playing.`);
</script>

{#if update.canUpdate || update.running}
  <button class="pill" class:busy={update.running} onclick={startUpdate} disabled={update.running} {title} aria-label={title}>
    {#if update.running}
      <span class="spin" aria-hidden="true"></span>{update.step || 'Updating'}…
    {:else}
      <Icon name="download" size={15} />Update
    {/if}
  </button>
{/if}

<style>
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    height: 30px; padding: 0 12px; border-radius: 999px;
    font-size: 12.5px; font-weight: 700;
    background: var(--accent); color: var(--accent-ink);
    animation: in 360ms var(--ease-spring);
    white-space: nowrap;
  }
  .pill:hover:not(:disabled) { filter: brightness(1.08); }
  .pill.busy { background: rgb(255 255 255 / 0.1); color: var(--text-1); cursor: progress; }
  @keyframes in { from { opacity: 0; transform: scale(0.9); } }
  .spin {
    width: 12px; height: 12px; border-radius: 50%;
    border: 2px solid rgb(255 255 255 / 0.25); border-top-color: currentColor;
    animation: spin 800ms linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
