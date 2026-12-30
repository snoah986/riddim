<script>
  // Riddim on the phone: bottom tabs, mini player, full-screen player with
  // lyrics, remote control of the computer, Party guest view and pairing.
  import { onMount } from 'svelte';
  import Ambient from './components/Ambient.svelte';
  import AppBar from './components/AppBar.svelte';
  import TabBar from './components/TabBar.svelte';
  import MiniPlayer from './components/MiniPlayer.svelte';
  import FullPlayer from './components/FullPlayer.svelte';
  import QueueSheet from './components/QueueSheet.svelte';
  import Sheets from './components/Sheets.svelte';
  import PairOverlay from './components/PairOverlay.svelte';
  import JoinOverlay from './components/JoinOverlay.svelte';
  import Home from './screens/Home.svelte';
  import Search from './screens/Search.svelte';
  import Library from './screens/Library.svelte';
  import Offline from './screens/Offline.svelte';
  import Party from './screens/Party.svelte';
  import PlaylistView from './screens/PlaylistView.svelte';
  import ArtistView from './screens/ArtistView.svelte';
  import AlbumView from './screens/AlbumView.svelte';
  import Wrapped from './screens/Wrapped.svelte';
  import { startListenLog } from './lib/listens.js';
  import { S, start } from './lib/app.svelte.js';

  onMount(() => { startListenLog(); return start(); });

  // Page-level native feel: no long-press menus or drag ghosts on chrome.
  function noMenu(event) {
    if (event.target.closest && event.target.closest('input, textarea')) return;
    event.preventDefault();
  }
</script>

<svelte:document oncontextmenu={noMenu} ondragstart={(e) => e.preventDefault()} />

{#if S.connectionError}
  <div class="conn-error" role="alert">
    <h2>Unable to connect to host</h2>
    <p>Open Settings → Phone &amp; Remote in Riddim on your computer for a link and a six-digit code, then pair this phone.</p>
    <button class="pill" onclick={() => location.reload()}>Retry</button>
  </div>
{/if}

<Ambient />
<div class="app">
  <AppBar />
  <main class="screens">
    {#key S.screen}
      <section class="screen" aria-label={S.screen}>
        {#if S.screen === 'search'}<Search />
        {:else if S.screen === 'playlists'}<Library />
        {:else if S.screen === 'downloads'}<Offline />
        {:else if S.screen === 'party'}<Party />
        {:else}<Home />{/if}
      </section>
    {/key}
    {#if S.drawer === 'playlist'}<PlaylistView />{/if}
    {#if S.drawer === 'artist'}<ArtistView />{/if}
    {#if S.drawer === 'album'}<AlbumView />{/if}
    {#if S.drawer === 'wrapped'}<Wrapped />{/if}
  </main>
  <MiniPlayer />
  <TabBar />
</div>
<FullPlayer />
<QueueSheet />
<Sheets />
<PairOverlay />
<JoinOverlay />
{#if S.toast}{#key S.toastKey}<div class="toast glass" class:high={S.playerOpen} role="status">{S.toast}</div>{/key}{/if}

<audio id="local-audio" hidden preload="metadata"></audio>
<audio id="fade-audio" hidden preload="auto"></audio>
<audio id="mirror-audio" loop playsinline preload="auto" hidden></audio>

<style>
  .app { position: relative; z-index: 1; display: flex; flex-direction: column; height: 100svh; }
  .screens { position: relative; flex: 1; min-height: 0; }
  .screen { position: absolute; inset: 0; display: flex; flex-direction: column; animation: rise-in var(--t-page) var(--ease-out); }
  .toast {
    position: fixed; left: 50%; bottom: calc(var(--safe-bottom) + var(--tab-h) + var(--mini-h) + 18px); z-index: 95;
    transform: translateX(-50%); max-width: calc(100vw - 32px); width: max-content;
    padding: 11px 18px; border-radius: var(--r-pill); font-size: 14px; font-weight: 600; text-align: center;
    background: linear-gradient(var(--glass-tint), var(--glass-tint)), rgb(28 28 32 / 0.85);
    box-shadow: var(--shadow-float); animation: toast-in 260ms var(--ease-spring);
  }
  .toast.high { bottom: auto; top: calc(var(--safe-top) + 60px); }
  @keyframes toast-in { from { opacity: 0; transform: translate(-50%, 10px); } }
  .conn-error { position: fixed; inset: 0; z-index: 99; display: grid; place-content: center; justify-items: center; gap: 12px; padding: 24px; text-align: center; background: var(--bg); }
  .conn-error h2 { font-size: 24px; font-weight: 750; font-variation-settings: var(--display); }
  .conn-error p { color: var(--text-2); font-size: 15px; max-width: 320px; }
</style>
