<script>
  // Top-bar phone icon: status dot and the pairing popover.
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import PhoneControls from './PhoneControls.svelte';
  import { phone, refreshPhone } from '../lib/stores/phone.svelte.js';
  import { openSettings } from '../lib/stores/settings.svelte.js';

  let open = $state(false);
  onMount(() => {
    refreshPhone();
    const id = setInterval(() => { if (!open) refreshPhone(); }, 30000);
    return () => clearInterval(id);
  });
  const label = $derived(!phone.enabled ? 'Phone: off' : phone.devices ? `Phone: ${phone.devices} connected` : 'Phone: waiting to pair');
</script>

<svelte:window onclick={() => (open = false)} onkeydown={(e) => e.key === 'Escape' && (open = false)} />

<div class="wrap">
  <button class="icon-btn phone" class:on={open} aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open}
          onclick={(e) => { e.stopPropagation(); open = !open; }}>
    <Icon name="phone" size={19} />
    <span class="dot" class:live={phone.enabled} class:paired={phone.enabled && phone.devices > 0}></span>
  </button>
  {#if open}
    <div class="pop glass" role="dialog" aria-label="Phone" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
      <header>
        <strong>Phone</strong>
        <button class="link" onclick={() => { open = false; openSettings('phone'); }}>Settings</button>
      </header>
      <PhoneControls compact />
    </div>
  {/if}
</div>

<style>
  .wrap { position: relative; }
  .phone { position: relative; }
  .dot {
    position: absolute; right: 7px; bottom: 7px;
    width: 7px; height: 7px; border-radius: 50%;
    background: rgb(255 255 255 / 0.25);
    box-shadow: 0 0 0 2px var(--bg);
  }
  .dot.live { background: var(--accent); }
  .dot.paired { background: #3ddc84; }
  .pop {
    position: absolute; top: calc(100% + 10px); right: -8px; z-index: 40;
    width: 360px; padding: 16px; border-radius: 22px;
    background-color: rgb(16 16 18 / 0.92);
    box-shadow: var(--shadow-float);
    transform-origin: top right;
    animation: pop 320ms var(--ease-spring);
  }
  @keyframes pop { from { opacity: 0; transform: translateY(-6px) scale(0.96); } }
  header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
  header strong { font-size: 15px; }
  .link { font-size: 12.5px; color: var(--text-2); text-decoration: underline; text-underline-offset: 2px; }
</style>
