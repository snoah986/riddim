<script>
  import { P, joinParty } from '../lib/party.svelte.js';
  let name = $state('');
  let input = $state();
  $effect(() => { if (P.joinCode && input) input.focus(); });
  function go(event) { event.preventDefault(); joinParty(P.joinCode, name.trim() || 'Guest'); }
</script>

{#if P.joinCode}
  <div class="overlay" role="dialog" aria-modal="true" aria-labelledby="join-title">
    <form class="card glass" onsubmit={go}>
      <h2 id="join-title">Join the party</h2>
      <p>Room {P.joinCode}</p>
      <input bind:this={input} bind:value={name} placeholder="Your name" maxlength="24" autocomplete="off" aria-label="Your name" />
      <button class="pill accent" disabled={P.joining}>{P.joining ? 'Joining…' : 'Join'}</button>
    </form>
  </div>
{/if}

<style>
  .overlay { position: fixed; inset: 0; z-index: 85; display: grid; place-items: center; padding: 20px; background: rgb(5 5 6 / 0.6); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
  .card { width: min(100%, 380px); display: grid; gap: 12px; text-align: center; padding: 28px 22px 22px; border-radius: 28px; background: linear-gradient(var(--glass-tint), var(--glass-tint)), rgb(20 20 24 / 0.75); }
  h2 { font-size: 26px; font-weight: 750; letter-spacing: -0.03em; font-variation-settings: var(--display); }
  p { color: var(--text-2); font-weight: 650; letter-spacing: 0.08em; }
  input { height: 52px; padding: 0 16px; font: inherit; font-size: 17px; color: var(--text-1); background: rgb(0 0 0 / 0.3); border: 1px solid var(--glass-line); border-radius: 16px; outline: none; }
  input:focus { border-color: var(--accent); }
</style>
