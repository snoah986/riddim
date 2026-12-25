<script>
  // Pairing: scan the player's QR code or type its six-digit code. "One pair
  // is saved for good": a paired phone reconnects by itself afterwards.
  import Icon from '../../components/Icon.svelte';
  import { S, submitPairCode, retryPairing, stopScan, showPairOverlay, standalone } from '../lib/app.svelte.js';
  import { startScanFlow } from '../lib/scan.js';
  import { P } from '../lib/party.svelte.js';

  let code = $state('');
  let input = $state();
  const mode = $derived(S.pair.mode);
  const title = $derived(mode === 'pairing' ? 'Connecting your computer' : mode === 'resume' ? 'Reconnecting' : 'Use your YouTube account');
  const copy = $derived(mode === 'pairing' ? 'Hold on' : mode === 'resume' ? 'Your computer is offline' : 'Optional: connect Riddim on your computer');
  const note = $derived(S.pair.note || 'Pair to bring in your YouTube account: your playlists, library and history. Without a computer the phone still plays, searches, makes mixes, shows lyrics and keeps its own playlists. In Riddim on your computer open Settings → Phone & Remote, then tap Scan QR code here or type the six-digit code.');
  // A party guest never needs to pair; a paired or standalone phone can close this.
  const visible = $derived(S.pair.show && !P.joinCode && !(P.guest && P.party));
  const closable = $derived(!!S.token || !!S.registry || standalone() || (mode === 'pairing' && !S.pairBusy));

  $effect(() => { if (visible && !mode) setTimeout(() => { if (input && !code) input.focus(); }, 60); });
  function go(event) { event?.preventDefault(); submitPairCode(code); }
</script>

{#if visible}
  <div class="overlay" role="dialog" aria-modal="true" aria-labelledby="pair-title">
    <div class="card glass">
      {#if closable}<button class="close" onclick={() => showPairOverlay(false)} aria-label="Not now"><Icon name="close" size={18} /></button>{/if}
      <div class="mark"><Icon name="phone" size={26} /></div>
      <h2 id="pair-title">{title}</h2>
      <p class="copy">{copy}</p>
      <button class="pill scan" onclick={startScanFlow}><Icon name="qr" size={19} />Scan QR code</button>
      <form onsubmit={go}>
        <input bind:this={input} bind:value={code} class="code tnum" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" aria-label="Pairing code" />
        <button class="pill accent" disabled={S.pairBusy}>{S.pairBusy ? 'Pairing…' : 'Pair phone'}</button>
      </form>
      {#if mode === 'resume' || mode === 'pairing'}
        <button class="pill" disabled={S.retryBusy} onclick={retryPairing}>{S.retryBusy ? 'Trying…' : 'Try again'}</button>
      {/if}
      <small>{note}</small>
    </div>
  </div>
{/if}

{#if S.scanning}
  <div class="scan">
    <video id="scan-video" playsinline muted></video>
    <div class="frame"></div>
    <p class="hint">Point the camera at the QR code in the player</p>
    <button class="pill cancel" onclick={stopScan}>Cancel</button>
  </div>
{/if}

<style>
  .overlay { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 20px; background: rgb(5 5 6 / 0.6); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); animation: fade-in 220ms var(--ease-out); }
  .card { position: relative; width: min(100%, 380px); display: grid; gap: 12px; justify-items: center; text-align: center; padding: 28px 22px 22px; border-radius: 28px; background: linear-gradient(var(--glass-tint), var(--glass-tint)), rgb(20 20 24 / 0.75); box-shadow: var(--shadow-float); }
  .close { position: absolute; top: 10px; right: 10px; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--text-3); }
  .mark { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 18px; background: rgb(var(--accent-rgb) / 0.16); color: var(--accent); }
  h2 { font-size: 26px; font-weight: 750; letter-spacing: -0.03em; font-variation-settings: var(--display); }
  .copy { color: var(--text-2); margin-top: -6px; }
  .pill.scan { width: 100%; }
  form { display: grid; gap: 10px; width: 100%; }
  .code { height: 60px; width: 100%; text-align: center; font: inherit; font-size: 30px; font-weight: 700; letter-spacing: 0.35em; padding-left: 0.35em; color: var(--text-1); background: rgb(0 0 0 / 0.3); border: 1px solid var(--glass-line); border-radius: 18px; outline: none; }
  .code:focus { border-color: var(--accent); }
  .card > .pill, form .pill { width: 100%; }
  small { color: var(--text-3); font-size: 13px; line-height: 1.5; }
  div.scan { position: fixed; inset: 0; z-index: 90; background: #000; display: grid; place-items: center; }
  div.scan video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .frame { position: relative; width: 64vmin; height: 64vmin; border-radius: 28px; box-shadow: 0 0 0 200vmax rgb(0 0 0 / 0.45); border: 3px solid var(--accent); }
  .hint { position: absolute; top: calc(var(--safe-top) + 24px); left: 0; right: 0; text-align: center; font-weight: 650; }
  .cancel { position: absolute; bottom: calc(var(--safe-bottom) + 24px); }
</style>
