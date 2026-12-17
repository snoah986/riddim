<script>
  // Turning Party mode off while guests are connected ends their party: ask first.
  import { party, connectedGuests, turnOff } from '../lib/stores/party.svelte.js';

  const n = $derived(connectedGuests().length);
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); party.confirmOff = false; } }
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={() => (party.confirmOff = false)}>
  <div class="dialog glass" role="alertdialog" aria-modal="true" aria-labelledby="party-off-title" tabindex="-1" onclick={(e) => e.stopPropagation()}>
    <h2 id="party-off-title" class="display">End the party?</h2>
    <p>{n} guest{n === 1 ? ' is' : 's are'} still connected. Turning Party mode off ends the party for everyone. Songs already in your queue stay.</p>
    <div class="row">
      <button class="btn-pill btn-glass" onclick={() => (party.confirmOff = false)}>Keep partying</button>
      <button class="btn-pill danger" onclick={turnOff}>End party</button>
    </div>
  </div>
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; background: rgb(0 0 0 / 0.45); animation: fade 200ms var(--ease-out); }
  @keyframes fade { from { opacity: 0; } }
  .dialog { width: min(420px, calc(100vw - 48px)); padding: 24px; border-radius: 24px; display: grid; gap: 12px; background-color: rgb(16 16 18 / 0.92); box-shadow: var(--shadow-float); animation: rise 360ms var(--ease-spring); }
  @keyframes rise { from { opacity: 0; transform: translateY(10px) scale(0.98); } }
  h2 { margin: 0; font-size: var(--fs-h3); }
  p { margin: 0; color: var(--text-2); font-size: 14px; line-height: 1.5; }
  .row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
  .danger { background: var(--danger); color: #1a0505; }
</style>
