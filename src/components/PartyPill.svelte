<script>
  // Party pill on the player (Party mode only): "4 guests · 2 requests".
  // Opens a quick approval sheet above the player.
  import Icon from './Icon.svelte';
  import PartyRequests from './PartyRequests.svelte';
  import { party, connectedGuests, pendingCount } from '../lib/stores/party.svelte.js';
  import { go } from '../lib/stores/ui.svelte.js';

  const guests = $derived(connectedGuests().length);
  const pending = $derived(pendingCount());
  const label = $derived(!party.room ? 'Party' : `${guests} guest${guests === 1 ? '' : 's'}${pending ? ` · ${pending} request${pending === 1 ? '' : 's'}` : ''}`);

  function click(e) {
    e.stopPropagation();
    if (!party.room) { go('party'); return; }
    party.sheetOpen = !party.sheetOpen;
  }
</script>

<svelte:window onclick={() => (party.sheetOpen = false)} onkeydown={(e) => e.key === 'Escape' && (party.sheetOpen = false)} />

<div class="wrap">
  <button class="pill" class:alert={pending > 0} class:on={party.sheetOpen} onclick={click}
          aria-haspopup={party.room ? 'dialog' : undefined} aria-expanded={party.room ? party.sheetOpen : undefined}
          title={party.room ? 'Party requests' : 'Start a party'}>
    <Icon name="party" size={15} />
    <span>{label}</span>
  </button>
  {#if party.sheetOpen && party.room}
    <div class="sheet glass" role="dialog" aria-label="Party requests" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
      <header>
        <strong>Requests</strong>
        <span class="code tnum">{party.room.code}</span>
        <button class="link" onclick={() => { party.sheetOpen = false; go('party'); }}>Party page</button>
      </header>
      <div class="list scroll"><PartyRequests compact /></div>
    </div>
  {/if}
</div>

<style>
  .wrap { position: relative; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    height: 30px; padding: 0 12px; border-radius: 999px;
    font-size: 12.5px; font-weight: 600; white-space: nowrap;
    color: var(--text-1); background: rgb(var(--accent-rgb) / 0.16);
    border: 1px solid rgb(var(--accent-rgb) / 0.3);
    transition: background var(--t-fast), transform var(--t-fast) var(--ease-out);
  }
  .pill:hover, .pill.on { background: rgb(var(--accent-rgb) / 0.26); }
  .pill:active { transform: scale(0.96); }
  .pill.alert { background: var(--accent); color: var(--accent-ink); border-color: transparent; animation: nudge 2.4s ease-in-out infinite; }
  @keyframes nudge { 50% { box-shadow: 0 0 0 5px rgb(var(--accent-rgb) / 0.18); } }
  .sheet {
    position: absolute; bottom: calc(100% + 18px); right: -60px; z-index: 40;
    width: 400px; max-height: min(480px, 60vh); padding: 16px; border-radius: 22px;
    display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 12px;
    background-color: rgb(16 16 18 / 0.97); box-shadow: var(--shadow-float);
    transform-origin: bottom right; animation: pop 320ms var(--ease-spring);
  }
  @keyframes pop { from { opacity: 0; transform: translateY(6px) scale(0.96); } }
  header { display: flex; align-items: center; gap: 10px; }
  header strong { font-size: 15px; }
  .code { font-size: 12px; color: var(--text-3); letter-spacing: 0.05em; }
  .link { margin-left: auto; font-size: 12.5px; color: var(--text-2); text-decoration: underline; text-underline-offset: 2px; }
  .list { min-height: 0; overflow: auto; display: grid; align-content: start; }
</style>
