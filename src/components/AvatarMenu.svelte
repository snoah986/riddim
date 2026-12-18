<script>
  import Icon from './Icon.svelte';
  import { session, signOut, showWelcome } from '../lib/stores/session.svelte.js';
  import { go } from '../lib/stores/ui.svelte.js';
  import { openSettings } from '../lib/stores/settings.svelte.js';
  import { party, setPartyMode } from '../lib/stores/party.svelte.js';

  let open = $state(false);
  let confirming = $state(false);
  const name = $derived(session.account?.name || '');
  const initials = $derived(name ? name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase() : '');

  function close() { open = false; confirming = false; }
</script>

<svelte:window onclick={close} onkeydown={(e) => e.key === 'Escape' && close()} />

<div class="wrap">
  <button class="avatar" aria-label="Account" aria-haspopup="menu" aria-expanded={open}
          onclick={(e) => { e.stopPropagation(); open = !open; confirming = false; }}>
    {#if session.account?.photo}<img src={session.account.photo} alt="" referrerpolicy="no-referrer" />
    {:else if initials}<span>{initials}</span>
    {:else}<Icon name="user" size={18} />{/if}
  </button>

  {#if open}
    <div class="menu glass" role="menu" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
      <div class="who">
        <strong class="ellipsis">{name || 'Not signed in'}</strong>
        <small>{session.authenticated ? 'Connected to YouTube' : 'YouTube not connected'}</small>
      </div>
      <button role="menuitem" onclick={() => { go('profile'); close(); }}><Icon name="user" size={18} />Profile</button>
      <button role="menuitem" onclick={() => { go('wrapped'); close(); }}><Icon name="wrapped" size={18} />Your Wrapped</button>
      <button role="menuitemcheckbox" aria-checked={party.enabled} onclick={() => { setPartyMode(!party.enabled); close(); }}>
        <Icon name="party" size={18} />Party mode
        <span class="mini-switch" class:on={party.enabled} aria-hidden="true"><span></span></span>
        <kbd>Ctrl ⇧ P</kbd>
      </button>
      <button role="menuitem" onclick={() => { openSettings(); close(); }}><Icon name="settings" size={18} />Settings</button>
      <hr />
      {#if session.authenticated}
        {#if confirming}
          <div class="confirm">
            <p>Sign out of YouTube? Your downloads stay on this PC.</p>
            <div><button class="btn-pill btn-glass" onclick={() => (confirming = false)}>Cancel</button>
              <button class="btn-pill danger" onclick={() => { close(); signOut(); }}>Sign out</button></div>
          </div>
        {:else}
          <button role="menuitem" onclick={() => (confirming = true)}><Icon name="signout" size={18} />Sign out</button>
        {/if}
      {:else}
        <button role="menuitem" onclick={() => { close(); showWelcome(); }}><Icon name="link" size={18} />Connect YouTube</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .wrap { position: relative; }
  .avatar {
    width: 34px; height: 34px; border-radius: 50%; overflow: hidden;
    display: grid; place-items: center;
    background: rgb(var(--accent-rgb) / 0.22); color: var(--text-1);
    font-size: 12px; font-weight: 700;
    border: 1px solid var(--glass-line);
    transition: transform var(--t-fast) var(--ease-out), box-shadow var(--t-fast);
  }
  .avatar:hover { box-shadow: 0 0 0 3px rgb(var(--accent-rgb) / 0.3); }
  .avatar:active { transform: scale(0.94); }
  .avatar img { width: 100%; height: 100%; object-fit: cover; }

  .menu {
    position: absolute; right: 0; top: calc(100% + 10px);
    width: 280px; padding: var(--s2); border-radius: 20px;
    background-color: rgb(16 16 18 / 0.88);
    box-shadow: var(--shadow-float);
    display: grid; gap: 2px;
    transform-origin: top right;
    animation: pop var(--t-panel) var(--ease-spring);
  }
  @keyframes pop { from { opacity: 0; transform: scale(0.94) translateY(-4px); } }
  .who { display: grid; padding: var(--s3); gap: 2px; }
  .who small { color: var(--text-3); font-size: var(--fs-caption); }
  [role='menuitem'], [role='menuitemcheckbox'] {
    display: flex; align-items: center; gap: var(--s3);
    padding: var(--s2) var(--s3); height: 40px; border-radius: 12px;
    color: var(--text-2); font-size: 14px; text-align: left;
  }
  [role='menuitem']:hover, [role='menuitemcheckbox']:hover { background: rgb(255 255 255 / 0.08); color: var(--text-1); }
  .mini-switch { margin-left: auto; width: 28px; height: 16px; border-radius: 999px; background: rgb(255 255 255 / 0.16); position: relative; transition: background var(--t-fast); }
  .mini-switch span { position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: transform var(--t-fast) var(--ease-spring); }
  .mini-switch.on { background: var(--accent); }
  .mini-switch.on span { transform: translateX(12px); }
  kbd { font: 600 11px var(--font); color: var(--text-3); }
  hr { border: 0; border-top: 1px solid var(--glass-line); margin: var(--s1) var(--s2); }
  .confirm { padding: var(--s3); display: grid; gap: var(--s3); }
  .confirm p { margin: 0; font-size: 14px; color: var(--text-2); }
  .confirm div { display: flex; gap: var(--s2); justify-content: flex-end; }
  .confirm .btn-pill { height: 36px; padding: 0 var(--s4); font-size: 13px; }
  .danger { background: var(--danger); color: #1a0505; }
</style>
