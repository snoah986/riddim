<script>
  import { onMount } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { S, showScreen, openPairing, standalone, isOffline } from '../lib/app.svelte.js';
  import { L, loadLibrary, toggleLibrarySort, librarySorted, openPlaylist, openSavedPlaylist } from '../lib/library.svelte.js';

  const FILTERS = [['all', 'All'], ['playlists', 'Playlists'], ['albums', 'Albums'], ['downloaded', 'Downloaded'], ['recaps', 'Recaps']];
  onMount(loadLibrary);

  const shown = $derived(
    L.filter === 'recaps' ? librarySorted(L.items).filter((item) => /recap/i.test(String(item.title || '')))
    : librarySorted(L.items)
  );
  const count = (item) => Number(item.count) || 0;
</script>

<header class="m-head">
  <h1>Library</h1>
  <div class="m-actions">
    <button class="round" onclick={() => showScreen('search')} aria-label="Search"><Icon name="search" size={19} /></button>
    <button class="round" class:on={L.sort === 'az'} onclick={toggleLibrarySort} aria-label="Sort library"><Icon name="rows" size={19} /></button>
    <button class="round" onclick={openPairing} aria-label="Phone pairing"><Icon name="user" size={19} /></button>
  </div>
</header>
<div class="m-scroll body">
  <div class="chips" role="group" aria-label="Library filter">
    {#each FILTERS as [key, label]}<button class="chip" class:active={L.filter === key} onclick={() => { L.filter = key; }}>{label}</button>{/each}
  </div>
  {#if isOffline()}<p class="offline-note">Offline · showing playlists on this phone and the last saved list.</p>{/if}

  {#if L.filter === 'albums'}
    <p class="empty">Albums are not in this library yet.<br />Songs live in playlists for now.</p>
  {:else if L.filter === 'downloaded' || (L.status === 'error' && !L.items.length)}
    {#if L.status === 'error' && L.filter !== 'downloaded'}
      {#if L.saved.length}<p class="head">Saved on this phone · {L.saved.length}</p>
      {:else if standalone()}<p class="empty">Nothing saved on this phone yet.<br />Search YouTube and tap the download icon to save a song.</p>
      {:else}<p class="empty">Playlists did not load.<br />The player did not answer in time.<br /><button class="pill" onclick={loadLibrary}>Try again</button>{#if !S.token}<button class="pill accent pair" onclick={openPairing}>Pair this phone</button>{/if}</p>{/if}
    {:else if !L.saved.length}
      <p class="empty">Nothing saved on this phone yet.<br />Open a playlist and tap Download all.</p>
    {/if}
    {#each L.saved as item (item.id)}
      <button class="lib" onclick={() => openSavedPlaylist(item.id)}>
        <Cover size={56} radius={12} /><span class="copy"><strong class="ellipsis">{item.title || 'Saved playlist'}</strong><small>{(item.tracks || []).length} tracks · offline</small></span>
      </button>
    {/each}
  {:else if L.status === 'loading' && !L.items.length}
    <Skeleton rows={7} />
  {:else if L.filter === 'recaps' && !shown.length}
    <p class="empty">No recaps yet.<br />A recap shows here when the player makes one.</p>
  {:else if !shown.length}
    <p class="empty">No playlists yet.<br />Open any song and tap the add button to make one on this phone.</p>
  {:else}
    {#each shown as item (item.id)}
      <button class="lib" onclick={() => openPlaylist(item.id, item.title)}>
        <Cover src={item.thumbnail} size={56} radius={12} />
        <span class="copy"><strong class="ellipsis">{item.title || 'Untitled playlist'}</strong><small>{count(item)} {count(item) === 1 ? 'track' : 'tracks'}{L.fromCache ? ' · saved' : ''}</small></span>
        <Icon name="forward" size={18} />
      </button>
    {/each}
  {/if}
</div>

<style>
  .body { flex: 1; min-height: 0; padding: 4px var(--m-pad) 24px; }
  .lib { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 72px; text-align: left; color: var(--text-3); }
  .lib:active { opacity: 0.7; }
  .copy { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .copy strong { color: var(--text-1); font-size: 16px; font-weight: 600; }
  .copy small { font-size: 13px; }
  .head { color: var(--text-3); font-size: 13px; font-weight: 650; margin: 14px 0 4px; text-transform: uppercase; letter-spacing: 0.05em; }
  .pair { margin-left: 8px; }
</style>
