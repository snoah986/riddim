<script>
  import { onMount, tick, untrack } from 'svelte';
  import Ambient from './components/Ambient.svelte';
  import TitleBar from './components/TitleBar.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Player from './components/Player.svelte';
  import SidePanel from './components/SidePanel.svelte';
  import ContextMenu from './components/ContextMenu.svelte';
  import Toasts from './components/Toasts.svelte';
  import PlaylistDialog from './components/PlaylistDialog.svelte';
  import VideoPicker from './components/VideoPicker.svelte';
  import { videoPick } from './lib/stores/videopick.svelte.js';
  import PlaylistPicker from './components/PlaylistPicker.svelte';
  import Welcome from './pages/Welcome.svelte';
  import Home from './pages/Home.svelte';
  import Search from './pages/Search.svelte';
  import Library from './pages/Library.svelte';
  import Album from './pages/Album.svelte';
  import Playlist from './pages/Playlist.svelte';
  import Artist from './pages/Artist.svelte';
  import NowPlaying from './components/NowPlaying.svelte';
  import SettingsSheet from './components/SettingsSheet.svelte';
  import Downloads from './pages/Downloads.svelte';
  import Profile from './pages/Profile.svelte';
  import Wrapped from './pages/Wrapped.svelte';
  import Party from './pages/Party.svelte';
  import PartyConfirm from './components/PartyConfirm.svelte';
  import ShortcutSheet from './components/ShortcutSheet.svelte';
  import ConnectionBanner from './components/ConnectionBanner.svelte';
  import { onReconnect } from './lib/stores/connection.svelte.js';
  // Endless radio: keeps similar songs queued behind a lone song or a station.
  import './lib/stores/radio.svelte.js';
  import { party, togglePartyMode, initParty, onTrackChange } from './lib/stores/party.svelte.js';
  import { settingsUi, openSettings, prefs } from './lib/stores/settings.svelte.js';
  import { np, toggleNowPlaying, toggleTheatre, openNowPlaying, toggleTheatreQueue } from './lib/stores/nowplaying.svelte.js';
  import { session, boot } from './lib/stores/session.svelte.js';
  import { initUpdates } from './lib/stores/update.svelte.js';
  import { initRemoteBridge } from './lib/stores/remote.svelte.js';
  import { loadPlaylists, loadFavoriteArtists, playlistDialog } from './lib/stores/library.svelte.js';
  import { ui, nav, go, goBack, goForward, togglePanel, menu } from './lib/stores/ui.svelte.js';
  import {
    player, togglePlay, next, previous, seekBy, setVolume, toggleMute,
    toggleShuffle, cycleRepeat, toggleLike, loadLikes,
  } from './lib/stores/player.svelte.js';

  let scroller = $state();

  // Settings is a sheet over the current page, not a page of its own.
  $effect(() => {
    if (ui.route.name !== 'settings') return;
    untrack(() => { openSettings(); if (nav.canBack) goBack(); else go('home'); });
  });

  onMount(() => {
    boot();
    initParty();
    initUpdates();
    initRemoteBridge();
    // When the engine comes back after a drop, refresh what the sidebar shows.
    const off = onReconnect(() => { loadPlaylists(); if (session.authenticated) loadLikes(); });
    // Pause CSS animation while the window is hidden (spec §2: motion pauses when hidden).
    const vis = () => { if (document.hidden) document.documentElement.dataset.hidden = ''; else delete document.documentElement.dataset.hidden; };
    document.addEventListener('visibilitychange', vis);
    // Tray menu (Tauri): Play / pause, Next, Previous.
    let unlisten;
    if ('__TAURI_INTERNALS__' in window) import('@tauri-apps/api/event').then(({ listen }) => listen('tray-command', (e) => {
      if (e.payload === 'playpause') togglePlay();
      else if (e.payload === 'next') next();
      else if (e.payload === 'previous') previous();
    })).then((fn) => (unlisten = fn));
    return () => { unlisten?.(); off(); document.removeEventListener('visibilitychange', vis); };
  });

  // Party mode: tell the room as soon as the song changes.
  $effect(() => {
    void player.queue[player.index]?.videoId;
    untrack(onTrackChange);
  });

  // The Party page only exists in Party mode.
  $effect(() => {
    if (ui.route.name === 'party' && !party.enabled) untrack(() => go('home'));
  });

  $effect(() => {
    if (session.authenticated) {
      loadLikes();
      loadFavoriteArtists();
    }
    loadPlaylists();
  });

  // Responsive defaults from the spec: rail under 1280px, panel overlays under 2400px.
  let userCollapsed = null;
  function onResize() {
    ui.windowWidth = window.innerWidth;
    if (userCollapsed === null) ui.sidebarCollapsed = window.innerWidth < 1280;
  }
  onMount(onResize);

  // Restore scroll position on back/forward; new pages start at the top.
  $effect(() => {
    const route = ui.route;
    tick().then(() => { if (scroller) scroller.scrollTop = route.scroll || 0; });
  });

  const panelPinned = $derived(ui.windowWidth >= 2400);

  function typing(e) {
    const t = e.target;
    return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }

  // Space and Enter belong to a focused button, link, tab or switch.
  function activates(e) {
    const t = e.target;
    return (e.key === ' ' || e.key === 'Enter') && t instanceof HTMLElement
      && !!t.closest('button, a[href], summary, [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"]');
  }
  // Something modal is on top: Esc belongs to it.
  const overlayOpen = () => np.open || settingsUi.open || menu.open || party.confirmOff || ui.shortcutsOpen || playlistDialog.open;

  function onKey(e) {
    if (session.phase !== 'app') return;
    if (e.defaultPrevented) return;
    if (videoPick.open) return; // the video picker is modal
    const k = e.key;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.shiftKey && k.toLowerCase() === 'p') { e.preventDefault(); togglePartyMode(); return; }
    if (ctrl && k === ',') { e.preventDefault(); openSettings(); return; }
    if (ctrl && k.toLowerCase() === 'k') { e.preventDefault(); document.querySelector('[data-search-input]')?.focus(); return; }
    if (ctrl && k.toLowerCase() === 'b') { e.preventDefault(); ui.sidebarCollapsed = !ui.sidebarCollapsed; userCollapsed = ui.sidebarCollapsed; return; }
    if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); goBack(); return; }
    if (e.altKey && k === 'ArrowRight') { e.preventDefault(); goForward(); return; }
    if (typing(e) || activates(e)) return;
    if (k === 'Escape') {
      if (overlayOpen()) return;
      if (ui.panelOpen && !panelPinned) { e.preventDefault(); togglePanel(); }
      else if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
      return;
    }
    if (k === '?' && !ctrl && !e.altKey) { e.preventDefault(); ui.shortcutsOpen = !ui.shortcutsOpen; return; }
    if (ui.shortcutsOpen) return;
    if (ctrl && k === 'ArrowRight') { e.preventDefault(); next(); return; }
    if (ctrl && k === 'ArrowLeft') { e.preventDefault(); previous(); return; }
    if (ctrl || e.altKey) return;
    switch (k) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'ArrowRight': e.preventDefault(); seekBy(e.shiftKey ? 15 : 5); break;
      case 'ArrowLeft': e.preventDefault(); seekBy(e.shiftKey ? -15 : -5); break;
      case 'ArrowUp': e.preventDefault(); setVolume(player.volume + 0.05); break;
      case 'ArrowDown': e.preventDefault(); setVolume(player.volume - 0.05); break;
      case 'm': case 'M': toggleMute(); break;
      case 's': case 'S': toggleShuffle(); break;
      case 'r': case 'R': cycleRepeat(); break;
      case 'l': case 'L': toggleLike(); break;
      case 'q': case 'Q': if (np.open && np.theatre) toggleTheatreQueue(); else togglePanel('queue'); break;
      case 'y': case 'Y': togglePanel('lyrics'); break;
      case 'f': case 'F': toggleNowPlaying(); break;
      case 't': case 'T': toggleTheatre(); break;
      // In Now Playing, V cycles the layout (NowPlaying.svelte); from anywhere else it opens it.
      case 'v': case 'V': if (!np.open) openNowPlaying(); break;
      case '/': e.preventDefault(); document.querySelector('[data-search-input]')?.focus(); break;
    }
  }

  // Native feel: no browser context menu, no dragging images or links out.
  function onContextMenu(e) { if (!typing(e)) e.preventDefault(); }
  function onDragStart(e) { if (!(e.target instanceof HTMLElement && e.target.closest('[draggable="true"]'))) e.preventDefault(); }
</script>

<svelte:window onkeydown={onKey} onresize={onResize} oncontextmenu={onContextMenu} ondragstart={onDragStart} />

<Ambient pulse={prefs.pulse} video={prefs.videoBackdrop && session.phase === 'app'} />

{#if session.phase === 'booting'}
  <div class="boot"><img src="/riddim-mark.svg" alt="" width="56" height="56" /></div>
{:else if session.phase === 'offline'}
  <div class="boot">
    <img src="/riddim-mark.svg" alt="" width="56" height="56" />
    <p>Starting Riddim’s engine…</p>
    <small>This normally takes a few seconds. If it doesn’t go away, quit Riddim from the tray and open it again.</small>
    <button class="btn-pill btn-glass" onclick={boot}>Try again</button>
  </div>
{:else}
  <div class="shell" class:panel-open={ui.panelOpen} class:pinned={panelPinned}>
    <div class="titlebar-area"><TitleBar /></div>
    <div class="side"><Sidebar /></div>
    <main class="main scroll" bind:this={scroller} data-page-scroll>
      {#key ui.route}
        <div class="route">
          {#if ui.route.name === 'home'}<Home />
          {:else if ui.route.name === 'search'}<Search />
          {:else if ui.route.name === 'library'}<Library />
          {:else if ui.route.name === 'album'}<Album params={ui.route.params} />
          {:else if ui.route.name === 'playlist'}<Playlist params={ui.route.params} />
          {:else if ui.route.name === 'artist'}<Artist params={ui.route.params} />
          {:else if ui.route.name === 'downloads'}<Downloads />
          {:else if ui.route.name === 'profile'}<Profile />
          {:else if ui.route.name === 'wrapped'}<Wrapped />
          {:else if ui.route.name === 'party' && party.enabled}<Party />
          {/if}
        </div>
      {/key}
    </main>
    {#if ui.panelOpen}<div class="panel-area"><SidePanel /></div>{/if}
    <div class="player-area"><Player /></div>
  </div>
  {#if np.open && session.phase === 'app'}<NowPlaying />{/if}
  {#if session.phase === 'welcome'}<Welcome />{/if}
  {#if settingsUi.open}<SettingsSheet />{/if}
  {#if party.confirmOff}<PartyConfirm />{/if}
  {#if ui.shortcutsOpen}<ShortcutSheet />{/if}
  {#if session.phase === 'app'}<ConnectionBanner />{/if}
{/if}

<ContextMenu />
<PlaylistDialog />
<VideoPicker />
<PlaylistPicker />
<Toasts />

<style>
  .boot { position: fixed; inset: 0; display: grid; place-content: center; justify-items: center; gap: var(--s3); color: var(--text-2); z-index: 1; }
  .boot img { animation: breathe 1.8s ease-in-out infinite; }
  .boot small { color: var(--text-3); max-width: 44ch; text-align: center; }
  .boot button { margin-top: var(--s2); }
  @keyframes breathe { 50% { transform: scale(1.06); opacity: 0.8; } }

  .shell {
    position: relative; z-index: 1;
    height: 100vh;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: var(--titlebar-h) minmax(0, 1fr);
    grid-template-areas: 'title title title' 'side main panel';
    column-gap: var(--s3);
    padding: 0 var(--s3) 0 var(--s3);
  }
  .titlebar-area { grid-area: title; margin: 0 calc(var(--s3) * -1); }
  .side { grid-area: side; padding-bottom: calc(var(--player-h) + var(--player-gap) * 2); min-height: 0; }
  .main { grid-area: main; min-height: 0; padding-bottom: calc(var(--player-h) + var(--player-gap) * 2); border-radius: var(--r-panel) var(--r-panel) 0 0; }
  .panel-area {
    grid-area: panel; min-height: 0;
    padding-bottom: calc(var(--player-h) + var(--player-gap) * 2);
    animation: slide var(--t-panel) var(--ease-spring);
  }
  @keyframes slide { from { opacity: 0; transform: translateX(24px); } }
  /* Under 2400px the panel overlays content instead of squeezing it. */
  .shell:not(.pinned) .panel-area {
    position: absolute; right: var(--s3); top: var(--titlebar-h); bottom: 0; z-index: 15;
  }
  /* A filter here would cut the panel's backdrop blur off from the page behind
     it, so the floating panel gets its shadow and a denser glass directly. */
  .shell:not(.pinned) .panel-area > :global(.panel) {
    box-shadow: 0 20px 50px rgb(0 0 0 / 0.55);
    background-color: rgb(14 14 16 / 0.72);
  }
  .player-area {
    position: absolute; left: var(--s3); right: var(--s3); bottom: var(--player-gap); z-index: 30;
  }
  /* On a 6K screen the page stops growing at a comfortable width and centres;
     the grids inside still go up to 9 cards a row. */
  .route { animation: page var(--t-page) var(--ease-out); max-width: 3200px; margin-inline: auto; }
  @keyframes page { from { opacity: 0; transform: translateY(6px); } }
</style>
