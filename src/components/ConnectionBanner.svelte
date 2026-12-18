<script>
  // A glass pill under the title bar when the engine stops answering or the PC
  // goes offline. Saved songs keep playing either way.
  import Icon from './Icon.svelte';
  import { conn, probe } from '../lib/stores/connection.svelte.js';
  import { go } from '../lib/stores/ui.svelte.js';

  // Toasts sit just above the banner while it shows.
  $effect(() => {
    const showing = !conn.engine || !conn.online;
    document.documentElement.style.setProperty('--banner-h', showing ? '50px' : '0px');
    return () => document.documentElement.style.removeProperty('--banner-h');
  });
</script>

{#if !conn.engine}
  <div class="banner glass" role="status">
    <span class="dot warn" aria-hidden="true"></span>
    <span>Lost touch with Riddim’s engine. {conn.retrying ? 'Reconnecting…' : 'Trying again shortly.'}</span>
    <button class="btn-pill btn-glass sm" onclick={probe} disabled={conn.retrying}>Retry now</button>
  </div>
{:else if !conn.online}
  <div class="banner glass" role="status">
    <Icon name="wifiOff" size={16} />
    <span>You’re offline. Saved songs still play.</span>
    <button class="btn-pill btn-glass sm" onclick={() => go('downloads')}>Downloads</button>
  </div>
{/if}

<style>
  .banner {
    position: fixed; bottom: calc(var(--player-h) + var(--player-gap) * 2 + 4px); left: 50%; transform: translateX(-50%); z-index: 40;
    display: flex; align-items: center; gap: var(--s3);
    padding: 6px 6px 6px var(--s4); border-radius: var(--r-pill);
    background-color: rgb(20 20 22 / 0.88); box-shadow: var(--shadow-float);
    font-size: 13.5px; color: var(--text-1); white-space: nowrap;
    animation: drop var(--t-panel) var(--ease-spring);
  }
  @keyframes drop { from { opacity: 0; transform: translate(-50%, 8px); } }
  .dot { width: 8px; height: 8px; border-radius: 50%; }
  .dot.warn { background: #ffb44d; box-shadow: 0 0 10px #ffb44d; animation: blink 1.4s ease-in-out infinite; }
  @keyframes blink { 50% { opacity: 0.35; } }
  .sm { height: 30px; padding: 0 var(--s4); font-size: 12.5px; }
  .sm:disabled { opacity: 0.5; }
</style>
