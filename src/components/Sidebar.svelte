<script>
  import Icon from './Icon.svelte';
  import { ui, go } from '../lib/stores/ui.svelte.js';

  const items = [
    { name: 'home', label: 'Home', icon: 'home' },
    { name: 'search', label: 'Search', icon: 'search' },
    { name: 'library', label: 'Library', icon: 'library' },
    { name: 'downloads', label: 'Downloads', icon: 'download' },
  ];
  const collapsed = $derived(ui.sidebarCollapsed);
</script>

<nav class="sidebar glass" class:collapsed aria-label="Main">
  <div class="brand" data-tauri-drag-region>
    <img src="/riddim-mark.svg" alt="" width="30" height="30" />
    {#if !collapsed}<span class="display">Riddim</span>{/if}
  </div>

  <ul>
    {#each items as item (item.name)}
      <li>
        <button class="item" class:active={ui.route.name === item.name}
                onclick={() => go(item.name)} title={collapsed ? item.label : undefined}
                aria-current={ui.route.name === item.name ? 'page' : undefined}>
          <Icon name={item.icon} size={21} fill={false} />
          {#if !collapsed}<span>{item.label}</span>{/if}
        </button>
      </li>
    {/each}
  </ul>

  <div class="spacer"></div>

  <ul>
    <li>
      <button class="item" class:active={ui.route.name === 'settings'} onclick={() => go('settings')} title={collapsed ? 'Settings' : undefined}>
        <Icon name="settings" size={21} />
        {#if !collapsed}<span>Settings</span>{/if}
      </button>
    </li>
    <li>
      <button class="item subtle" onclick={() => (ui.sidebarCollapsed = !ui.sidebarCollapsed)}
              title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'} aria-label="Toggle sidebar">
        <Icon name="sidebar" size={20} />
        {#if !collapsed}<span>Collapse</span>{/if}
      </button>
    </li>
  </ul>
</nav>

<style>
  .sidebar {
    width: var(--sidebar-w);
    height: 100%;
    border-radius: var(--r-panel);
    padding: var(--s3);
    display: flex; flex-direction: column; gap: var(--s2);
    transition: width var(--t-panel) var(--ease-spring);
    overflow: hidden;
  }
  .sidebar.collapsed { width: var(--sidebar-rail-w); }
  .brand { display: flex; align-items: center; gap: var(--s3); height: 44px; padding: 0 var(--s2); margin-bottom: var(--s2); }
  .brand span { font-size: 22px; white-space: nowrap; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .item {
    width: 100%; height: 44px;
    display: flex; align-items: center; gap: var(--s4);
    padding: 0 var(--s3);
    border-radius: 14px;
    color: var(--text-2);
    font-weight: 550; white-space: nowrap;
    transition: background var(--t-fast), color var(--t-fast);
    position: relative;
  }
  .collapsed .item { justify-content: center; padding: 0; }
  .item:hover { background: rgb(255 255 255 / 0.07); color: var(--text-1); }
  .item.active { background: rgb(var(--accent-rgb) / 0.16); color: var(--text-1); }
  .item.active :global(svg) { color: var(--accent); }
  .item.subtle { color: var(--text-3); }
  .spacer { flex: 1; }
</style>
