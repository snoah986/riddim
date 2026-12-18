<script>
  import Icon from './Icon.svelte';
  import { ui, go, openMenu } from '../lib/stores/ui.svelte.js';
  import {
    library, ownedPlaylists, openCreatePlaylist, openRenamePlaylist, openDeletePlaylist,
  } from '../lib/stores/library.svelte.js';
  import { art } from '../lib/format.js';
  import { party, pendingCount } from '../lib/stores/party.svelte.js';

  const base = [
    { name: 'home', label: 'Home', icon: 'home' },
    { name: 'search', label: 'Search', icon: 'search' },
    { name: 'library', label: 'Library', icon: 'library' },
    { name: 'downloads', label: 'Downloads', icon: 'download' },
    { name: 'wrapped', label: 'Wrapped', icon: 'wrapped' },
  ];
  // Party appears only in Party mode.
  const items = $derived(party.enabled ? [...base, { name: 'party', label: 'Party', icon: 'party' }] : base);
  const collapsed = $derived(ui.sidebarCollapsed);
  const playlists = $derived(ownedPlaylists());

  function openPlaylist(id) { go('playlist', { id }); }

  function playlistMenu(p) {
    return [
      { label: 'Open', icon: 'play', run: () => openPlaylist(p.id) },
      { divider: true },
      { label: 'Rename…', icon: 'edit', run: () => openRenamePlaylist(p) },
      { label: 'Delete…', icon: 'trash', run: () => openDeletePlaylist(p) },
    ];
  }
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
          {#if item.name === 'party' && pendingCount()}<span class="badge tnum" aria-label="{pendingCount()} requests">{pendingCount()}</span>{/if}
        </button>
      </li>
    {/each}
  </ul>

  {#if !collapsed}
    <div class="playlists">
      <div class="pl-head">
        <span>Playlists</span>
        <button class="icon-btn add" onclick={() => openCreatePlaylist()} aria-label="New playlist" title="New playlist">
          <Icon name="plus" size={16} />
        </button>
      </div>
      <div class="pl-list scroll">
        {#if library.playlistsLoading && !library.playlistsLoaded}
          {#each Array(4) as _, i (i)}<div class="skeleton pl-sk" aria-hidden="true"></div>{/each}
        {:else if playlists.length}
          {#each playlists as p (p.id)}
            <button class="pl-item" class:active={ui.route.name === 'playlist' && ui.route.params.id === p.id}
                    onclick={() => openPlaylist(p.id)}
                    oncontextmenu={(e) => openMenu(e, playlistMenu(p))}
                    onkeydown={(e) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) openMenu(e, playlistMenu(p)); }}
                    title={p.title}>
              {#if p.thumbnail}
                <img src={art(p.thumbnail, 64)} alt="" loading="lazy" />
              {:else}
                <span class="pl-icon"><Icon name="library" size={14} /></span>
              {/if}
              <span class="ellipsis">{p.title}</span>
            </button>
          {/each}
        {:else}
          <p class="pl-empty">No playlists yet.</p>
        {/if}
      </div>
    </div>
  {/if}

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
  .spacer { flex: 1; min-height: var(--s2); }

  .playlists { display: flex; flex-direction: column; min-height: 0; max-height: 42%; gap: var(--s1); padding-top: var(--s2); border-top: 1px solid var(--glass-line); }
  .pl-head {
    display: flex; align-items: center; justify-content: space-between;
    padding: 0 var(--s2) 0 var(--s3);
    color: var(--text-3); font-size: var(--fs-caption); font-weight: 650;
    text-transform: uppercase; letter-spacing: 0.07em;
  }
  .pl-head .add { width: 28px; height: 28px; }
  .pl-list { display: grid; gap: 1px; overflow-y: auto; min-height: 0; align-content: start; }
  .pl-item {
    width: 100%; height: 36px;
    display: flex; align-items: center; gap: var(--s3);
    padding: 0 var(--s3); border-radius: 10px;
    color: var(--text-2); font-size: 13.5px; font-weight: 500; text-align: left;
    transition: background var(--t-fast), color var(--t-fast);
  }
  .pl-item:hover { background: rgb(255 255 255 / 0.07); color: var(--text-1); }
  .pl-item.active { background: rgb(var(--accent-rgb) / 0.16); color: var(--text-1); }
  .pl-item img { width: 24px; height: 24px; border-radius: 6px; object-fit: cover; flex: none; }
  .pl-icon {
    width: 24px; height: 24px; border-radius: 6px; flex: none;
    display: grid; place-items: center;
    background: rgb(255 255 255 / 0.08); color: var(--text-3);
  }
  .pl-empty { margin: 0; padding: var(--s2) var(--s3); color: var(--text-3); font-size: 12.5px; }
  .pl-sk { height: 34px; border-radius: 10px; margin: 2px var(--s2); }
  .badge { margin-left: auto; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; display: grid; place-items: center; font-size: 11px; font-weight: 700; background: var(--accent); color: var(--accent-ink); }
  .collapsed .badge { position: absolute; top: 4px; right: 4px; min-width: 16px; height: 16px; font-size: 10px; padding: 0 4px; }
</style>
