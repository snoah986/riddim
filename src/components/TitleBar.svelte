<script>
  import Icon from './Icon.svelte';
  import SearchField from './SearchField.svelte';
  import AvatarMenu from './AvatarMenu.svelte';
  import { nav, goBack, goForward } from '../lib/stores/ui.svelte.js';
  import { onMount } from 'svelte';

  let win = $state(null);
  let maximised = $state(false);

  onMount(async () => {
    if (!('__TAURI_INTERNALS__' in window)) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    win = getCurrentWindow();
    maximised = await win.isMaximized();
    const unlisten = await win.onResized(async () => { maximised = await win.isMaximized(); });
    return unlisten;
  });

  function onDblClick(e) {
    if (win && e.target === e.currentTarget) win.toggleMaximize();
  }
</script>

<!-- The whole strip is the window's drag region; controls opt out automatically. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<header class="titlebar" data-tauri-drag-region ondblclick={onDblClick}>
  <div class="left" data-tauri-drag-region>
    <button class="icon-btn" onclick={goBack} disabled={!nav.canBack} aria-label="Back" title="Back (Alt+←)"><Icon name="back" /></button>
    <button class="icon-btn" onclick={goForward} disabled={!nav.canForward} aria-label="Forward" title="Forward (Alt+→)"><Icon name="forward" /></button>
  </div>

  <div class="center" data-tauri-drag-region>
    <SearchField />
  </div>

  <div class="right" data-tauri-drag-region>
    <button class="icon-btn phone" aria-label="Phone: not connected" title="Phone pairing arrives in a later stage">
      <Icon name="phone" size={19} />
      <span class="dot"></span>
    </button>
    <AvatarMenu />
    {#if win}
      <div class="winctl">
        <button aria-label="Minimise" onclick={() => win.minimize()}><Icon name="minimize" size={16} /></button>
        <button aria-label={maximised ? 'Restore' : 'Maximise'} onclick={() => win.toggleMaximize()}>
          <Icon name={maximised ? 'restore' : 'maximize'} size={15} />
        </button>
        <button class="close" aria-label="Close to tray" onclick={() => win.close()}><Icon name="close" size={16} /></button>
      </div>
    {/if}
  </div>
</header>

<style>
  .titlebar {
    height: var(--titlebar-h);
    display: grid;
    grid-template-columns: 1fr minmax(280px, 640px) 1fr;
    align-items: center;
    gap: var(--s4);
    padding-left: var(--s4);
    position: relative;
    z-index: 20;
  }
  .left, .right { display: flex; align-items: center; gap: var(--s1); height: 100%; }
  .right { justify-content: flex-end; gap: var(--s2); }
  .center { display: flex; justify-content: center; height: 100%; align-items: center; }

  .phone { position: relative; }
  .phone .dot {
    position: absolute; right: 7px; bottom: 7px;
    width: 7px; height: 7px; border-radius: 50%;
    background: rgb(255 255 255 / 0.25);
    box-shadow: 0 0 0 2px var(--bg);
  }

  .winctl { display: flex; height: 100%; margin-left: var(--s2); }
  .winctl button {
    width: 48px; height: 100%;
    display: grid; place-items: center;
    color: var(--text-2);
    transition: background var(--t-fast), color var(--t-fast);
  }
  .winctl button:hover { background: rgb(255 255 255 / 0.08); color: var(--text-1); }
  .winctl .close:hover { background: #c42b1c; color: #fff; }
  .right:not(:has(.winctl)) { padding-right: var(--s4); }
</style>
