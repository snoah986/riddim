<script>
  // Pair a phone: QR + code, new code, pause, sign out all phones.
  // Shared by the top-bar phone popover and Settings › Phone & Remote.
  import { onMount } from 'svelte';
  import QRCode from 'qrcode';
  import { phone, refreshPhone, startPhone, newCode, pausePhone, lockPhone } from '../lib/stores/phone.svelte.js';
  import { toast } from '../lib/stores/ui.svelte.js';

  /** @type {{ compact?: boolean }} */
  let { compact = false } = $props();

  let qr = $state('');
  let confirmLock = $state(false);
  let left = $state(0);

  onMount(() => {
    refreshPhone();
    const poll = setInterval(refreshPhone, 5000);
    const tick = setInterval(() => { if (left > 0) left -= 1; }, 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  });

  $effect(() => { left = phone.expiresIn; });

  $effect(() => {
    const link = phone.link;
    if (!link) { qr = ''; return; }
    QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#050506', light: '#ffffff' } })
      .then((svg) => { qr = svg; })
      .catch(() => { qr = ''; });
  });

  const mmss = $derived(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);

  async function copy() {
    try { await navigator.clipboard.writeText(phone.link); toast('Link copied'); } catch { toast('Couldn’t copy the link'); }
  }
</script>

<div class="phone" class:compact>
  {#if !phone.loaded}
    <div class="skeleton" style="height: 120px; border-radius: 16px"></div>
  {:else if !phone.enabled}
    <p class="lead">Control Riddim from your phone: play, skip, search and queue from anywhere.</p>
    {#if phone.devices}<p class="muted">{phone.devices} phone{phone.devices === 1 ? '' : 's'} paired. They reconnect when you turn this on.</p>{/if}
    <button class="btn-pill btn-accent" disabled={phone.busy} onclick={startPhone}>
      {phone.busy ? 'Opening the link…' : 'Turn on phone control'}
    </button>
    {#if phone.error}<p class="err">{phone.error}</p>{/if}
  {:else}
    <div class="pair">
      <div class="qr" aria-label="QR code to pair your phone">
        {#if qr}{@html qr}{:else}<span class="muted">Getting the link…</span>{/if}
      </div>
      <div class="info">
        <p class="step">Scan with your phone’s camera, then enter this code:</p>
        {#if phone.code}
          <strong class="code tnum">{phone.code}</strong>
          <span class="muted">Expires in {mmss}</span>
        {:else}
          <span class="muted">No code showing.</span>
        {/if}
        <button class="btn-pill btn-glass sm" disabled={phone.busy} onclick={newCode}>New code</button>
      </div>
    </div>
    <p class="muted">{phone.devices ? `${phone.devices} phone${phone.devices === 1 ? '' : 's'} connected` : 'No phones connected yet'}{#if phone.link}&nbsp;· <button class="link" onclick={copy}>Copy link</button>{/if}</p>
    {#if phone.error}<p class="err">{phone.error}</p>{/if}
    <div class="actions">
      <button class="btn-pill btn-glass" disabled={phone.busy} onclick={pausePhone}>Pause</button>
      {#if confirmLock}
        <button class="btn-pill danger" onclick={() => { confirmLock = false; lockPhone(); }}>Sign out all phones</button>
        <button class="btn-pill btn-glass" onclick={() => (confirmLock = false)}>Cancel</button>
      {:else}
        <button class="btn-pill btn-glass" disabled={phone.busy} onclick={() => (confirmLock = true)}>Sign out phones…</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .phone { display: flex; flex-direction: column; gap: 12px; }
  .lead { margin: 0; font-size: 14px; color: var(--text-2); line-height: 1.45; }
  .muted { margin: 0; font-size: 12.5px; color: var(--text-3); }
  .err { margin: 0; font-size: 12.5px; color: var(--danger); }
  .pair { display: flex; gap: 16px; align-items: center; }
  .qr { width: 132px; height: 132px; flex: none; border-radius: 16px; background: #fff; padding: 8px; display: grid; place-items: center; }
  .qr :global(svg) { width: 100%; height: 100%; display: block; }
  .info { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; min-width: 0; }
  .step { margin: 0; font-size: 13px; color: var(--text-2); line-height: 1.4; }
  .code { font-size: 30px; font-weight: 800; letter-spacing: 0.16em; color: var(--text-1); }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .sm { height: 30px; font-size: 12px; padding: 0 12px; }
  .link { color: var(--text-2); text-decoration: underline; text-underline-offset: 2px; font-size: inherit; }
  .danger { background: rgb(255 107 107 / 0.18); color: #ffb3b3; }
  .compact .qr { width: 116px; height: 116px; }
</style>
