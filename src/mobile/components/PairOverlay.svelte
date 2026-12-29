<script>
  // Account and pairing. On the published phone app, the user connects their
  // YouTube account directly on the phone: Google sign-in opens in the phone
  // browser, like the desktop app. Pairing with a computer stays for party
  // mode and remote control.
  import Icon from '../../components/Icon.svelte';
  import { S, submitPairCode, retryPairing, stopScan, showPairOverlay, standalone } from '../lib/app.svelte.js';
  import { A, connectAccount, cancelConnect, disconnectAccount, accountName } from '../lib/account.svelte.js';
  import { startScanFlow } from '../lib/scan.js';
  import { P } from '../lib/party.svelte.js';

  let code = $state('');
  let input = $state();
  const mode = $derived(S.pair.mode);
  const pairing = $derived(mode === 'pairing' || mode === 'resume');
  const title = $derived(mode === 'pairing' ? 'Connecting your computer'
    : mode === 'resume' ? 'Reconnecting'
    : S.registry ? 'YouTube account' : 'Connect to your computer');
  const copy = $derived(mode === 'pairing' ? 'Hold on'
    : mode === 'resume' ? 'Your computer is offline'
    : S.registry ? 'Sign in with Google in the phone browser. No computer needed.'
    : 'Pair with Riddim on your computer');
  const note = $derived(S.pair.note || 'In Riddim on your computer open Settings → Phone & Remote, then tap Scan QR code here or type the six-digit code.');
  // A party guest never needs to pair; a paired or standalone phone can close this.
  const visible = $derived(S.pair.show && !P.joinCode && !(P.guest && P.party));
  const closable = $derived(!!S.token || !!S.registry || standalone() || (mode === 'pairing' && !S.pairBusy));

  $effect(() => { if (visible && !mode && !S.registry) setTimeout(() => { if (input && !code) input.focus(); }, 60); });
  function go(event) { event?.preventDefault(); submitPairCode(code); }
  function close() { cancelConnect(); showPairOverlay(false); }
</script>

{#if visible}
  <div class="overlay" role="dialog" aria-modal="true" aria-labelledby="pair-title">
    <div class="card glass">
      {#if closable}<button class="close" onclick={close} aria-label="Not now"><Icon name="close" size={18} /></button>{/if}
      <div class="mark"><Icon name="user" size={26} /></div>
      <h2 id="pair-title">{title}</h2>
      {#if pairing}
        <p class="copy">{copy}</p>
        <p class="note-box">{mode === 'pairing' ? (S.pair.note || 'Pairing this phone…') : note}</p>
        <button class="pill" disabled={S.retryBusy} onclick={retryPairing}>{S.retryBusy ? 'Trying…' : 'Try again'}</button>
      {:else}
        <p class="copy">{copy}</p>

        {#if S.registry}
          {#if S.account}
            <div class="who">
              {#if S.account.picture}<img src={S.account.picture} alt="" />{:else}<span class="avatar"><Icon name="user" size={20} /></span>{/if}
              <span class="who-copy"><strong class="ellipsis">{accountName()}</strong><small>Connected on this phone</small></span>
            </div>
            <button class="pill" onclick={disconnectAccount}>Disconnect</button>
          {:else if A.waiting}
            <p class="step">Sign in to Google in the browser with the account you want Riddim to use. Keep this screen open, then come back here.</p>
            {#if A.link}<a class="pill accent" href={A.link} target="_blank" rel="noopener noreferrer">Open Google sign-in</a>{/if}
            <p class="wait"><span class="spin"></span>Waiting for you to finish in Google…</p>
            <button class="pill" onclick={cancelConnect}>Cancel</button>
          {:else}
            <button class="pill accent" disabled={A.connecting} onclick={connectAccount}>{A.connecting ? 'Starting…' : 'Connect YouTube account'}</button>
          {/if}
          {#if A.error && !A.waiting}<p class="err">{A.error}</p>{/if}
          <div class="or"><span>Party mode and remote control</span></div>
          <p class="sub">Pair with Riddim on your computer to control it from this phone or join a party.</p>
        {/if}

        <button class="pill scan" onclick={startScanFlow}><Icon name="qr" size={19} />Scan QR code</button>
        <form onsubmit={go}>
          <input bind:this={input} bind:value={code} class="code tnum" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" aria-label="Pairing code" />
          <button class="pill accent" disabled={S.pairBusy}>{S.pairBusy ? 'Pairing…' : 'Pair phone'}</button>
        </form>
        {#if !S.registry}<small>{note}</small>{/if}
      {/if}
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
  .card { position: relative; width: min(100%, 380px); max-height: calc(100dvh - 40px); overflow-y: auto; display: grid; gap: 12px; justify-items: center; text-align: center; padding: 28px 22px 22px; border-radius: 28px; background: linear-gradient(var(--glass-tint), var(--glass-tint)), rgb(20 20 24 / 0.75); box-shadow: var(--shadow-float); }
  .close { position: absolute; top: 10px; right: 10px; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--text-3); }
  .mark { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 18px; background: rgb(var(--accent-rgb) / 0.16); color: var(--accent); }
  h2 { font-size: 26px; font-weight: 750; letter-spacing: -0.03em; font-variation-settings: var(--display); }
  .copy { color: var(--text-2); margin-top: -6px; }
  .pill.scan { width: 100%; }
  a.pill { width: 100%; text-decoration: none; }
  form { display: grid; gap: 10px; width: 100%; }
  .code { height: 60px; width: 100%; display: grid; place-items: center; text-align: center; font: inherit; font-size: 30px; font-weight: 700; letter-spacing: 0.35em; padding-left: 0.35em; color: var(--text-1); background: rgb(0 0 0 / 0.3); border: 1px solid var(--glass-line); border-radius: 18px; outline: none; }
  input.code { display: block; }
  .code:focus { border-color: var(--accent); }
  .card > .pill, form .pill { width: 100%; }
  small { color: var(--text-3); font-size: 13px; line-height: 1.5; }
  .who { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 14px; border-radius: 18px; background: rgb(255 255 255 / 0.06); text-align: left; }
  .who img, .avatar { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; flex: none; display: grid; place-items: center; background: rgb(var(--accent-rgb) / 0.18); color: var(--accent); }
  .who-copy { min-width: 0; display: grid; gap: 1px; }
  .who-copy strong { font-size: 15px; font-weight: 650; }
  .who-copy small { font-size: 12.5px; }
  .step { color: var(--text-2); font-size: 14px; line-height: 1.45; }
  .step a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
  .wait { display: flex; align-items: center; gap: 8px; color: var(--text-3); font-size: 13px; }
  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgb(255 255 255 / 0.2); border-top-color: var(--accent); animation: spin 0.8s linear infinite; flex: none; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .err { color: var(--danger); font-size: 13px; line-height: 1.4; }
  .note-box { color: var(--text-2); font-size: 14px; line-height: 1.45; }
  .or { display: flex; align-items: center; gap: 10px; width: 100%; margin-top: 6px; color: var(--text-3); font-size: 11.5px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; }
  .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--glass-line); }
  .sub { color: var(--text-3); font-size: 13px; line-height: 1.45; margin-top: -4px; }
  div.scan { position: fixed; inset: 0; z-index: 90; background: #000; display: grid; place-items: center; }
  div.scan video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .frame { position: relative; width: 64vmin; height: 64vmin; border-radius: 28px; box-shadow: 0 0 0 200vmax rgb(0 0 0 / 0.45); border: 3px solid var(--accent); }
  .hint { position: absolute; top: calc(var(--safe-top) + 24px); left: 0; right: 0; text-align: center; font-weight: 650; }
  .cancel { position: absolute; bottom: calc(var(--safe-bottom) + 24px); }
</style>
