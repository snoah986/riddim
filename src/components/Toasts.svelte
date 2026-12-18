<script>
  import { toasts, dismissToast } from '../lib/stores/ui.svelte.js';
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
</script>

<div class="toasts" aria-live="polite">
  {#each toasts.list as t (t.id)}
    <div class="toast glass" animate:flip={{ duration: 260 }} in:fly={{ y: 16, duration: 320 }} out:fly={{ y: 8, duration: 180 }}>
      <span>{t.message}</span>
      {#if t.action}
        <button onclick={() => { t.onAction?.(); dismissToast(t.id); }}>{t.action}</button>
      {/if}
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed; left: 50%; transform: translateX(-50%);
    bottom: calc(var(--player-h) + var(--player-gap) * 2 + 8px + var(--banner-h, 0px));
    display: grid; gap: var(--s2); justify-items: center; z-index: 90; pointer-events: none;
  }
  .toast {
    display: flex; align-items: center; gap: var(--s4);
    padding: 10px var(--s5); border-radius: var(--r-pill);
    background-color: rgb(20 20 22 / 0.88); box-shadow: var(--shadow-float);
    font-size: 13.5px; pointer-events: auto; white-space: nowrap;
  }
  button { color: var(--accent); font-weight: 650; }
</style>
