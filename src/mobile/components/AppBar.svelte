<script>
  // Slim top bar in the desktop app's style: the Riddim mark and wordmark on
  // the left, a status chip and the Wrapped shortcut on the right.
  import Icon from '../../components/Icon.svelte';
  import { S, standalone, accountActive, isOffline, showScreen } from '../lib/app.svelte.js';

  function openWrapped() {
    if (S.screen !== 'home') showScreen('home');
    S.drawer = 'wrapped';
  }
  const connected = $derived(!!(S.token || accountActive() || standalone()));
</script>

<header class="appbar" aria-label="Riddim">
  <span class="brand">
    <svg viewBox="0 0 512 512" width="26" height="26" aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="#17110f" />
      <path d="M155 151v187c0 40 33 73 73 73s73-33 73-73V188l80-25v128c-11-7-24-11-38-11-40 0-73 33-73 73s33 73 73 73 73-33 73-73V102L301 135v203c-11-7-24-11-38-11-40 0-73 33-73 73" fill="#f2ece4" />
    </svg>
    <strong>Riddim</strong>
  </span>
  <span class="right">
    {#if isOffline()}
      <span class="chip off" role="status"><i></i>Offline</span>
    {:else if S.local}
      <span class="chip" role="status"><i></i>On this phone</span>
    {:else if S.token && S.offlineTicks > 2}
      <span class="chip off" role="status"><i></i>Reconnecting</span>
    {:else if connected}
      <span class="chip" role="status"><i></i>Online</span>
    {/if}
    <button class="round ghost" onclick={openWrapped} aria-label="Your Wrapped"><Icon name="wrapped" size={18} /></button>
  </span>
</header>

<style>
  .appbar {
    position: relative; z-index: 4; flex: none;
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: calc(var(--safe-top) + 2px) var(--m-pad) 6px;
  }
  .brand { display: inline-flex; align-items: center; gap: 9px; min-width: 0; }
  .brand svg { border-radius: 8px; flex: none; }
  .brand strong { font-size: 21px; font-weight: 650; letter-spacing: -0.02em; font-variation-settings: var(--display); }
  .right { display: inline-flex; align-items: center; gap: 6px; }
  .chip {
    display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px;
    border-radius: 999px; background: var(--glass); border: 1px solid var(--glass-line);
    color: var(--text-2); font-size: 12px; font-weight: 650; white-space: nowrap;
  }
  .chip i { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
  .chip.off i { background: #ffb454; }
  .round.ghost { width: 36px; height: 36px; background: transparent; border-color: transparent; color: var(--text-2); }
  .round.ghost:active { background: var(--glass-hover); }
</style>
