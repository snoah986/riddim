<script>
  // A playlist pushed over the current tab: header with Shuffle, Play all and
  // Download all, then the songs. Saved copies play on this phone.
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { S, playList, playSavedPlaylist, shuffledCopy } from '../lib/app.svelte.js';
  import { openPlaylist } from '../lib/library.svelte.js';
  import { D, savePlaylistOffline } from '../lib/downloads.svelte.js';

  const pl = $derived(S.playlist);
  const tracks = $derived(pl?.tracks || []);
  const offline = $derived(!!pl?.offline);
  const savedIds = $derived(new Set(D.tracks.map((t) => t.id)));
  let adding = $state(false);

  function close() { S.drawer = null; }
  function playAll() {
    if (offline) playSavedPlaylist(pl.id, 0);
    else playList(tracks, 0);
  }
  function shuffle() {
    const order = shuffledCopy(tracks);
    if (!order.length) return;
    if (offline) playSavedPlaylist(pl.id, 0, order);
    else playList(order, 0);
  }
  async function saveAll() {
    adding = true;
    await savePlaylistOffline({ id: pl.id, title: pl.title, tracks: $state.snapshot(tracks) });
    setTimeout(() => { adding = false; }, 1600);
  }
  function playSaved(item) {
    const index = tracks.findIndex((t) => (t.videoId || t.id) === (item.videoId || item.id));
    if (index >= 0) playSavedPlaylist(pl.id, index);
  }
</script>

<section class="page">
  <header class="top">
    <button class="round" onclick={close} aria-label="Back"><Icon name="back" size={20} /></button>
  </header>
  <div class="m-scroll body">
    <div class="hero">
      <Cover src={tracks[0]?.thumbnail} size={168} radius={22} />
      <h1>{pl?.title || 'Playlist'}</h1>
      <p>{tracks.length} tracks{offline ? ' · saved' : ''}</p>
      <div class="actions">
        <button class="pill" onclick={shuffle} disabled={!tracks.length}><Icon name="shuffle" size={18} />Shuffle</button>
        <button class="pill accent" onclick={playAll} disabled={!tracks.length}><Icon name="play" size={16} />{offline ? 'Play on phone' : 'Play all'}</button>
        {#if !offline}<button class="round" onclick={saveAll} disabled={adding || !tracks.length} aria-label="Download all"><Icon name={adding ? 'check' : 'download'} size={19} /></button>{/if}
      </div>
    </div>
    {#if pl?.status === 'loading' && !tracks.length}
      <Skeleton rows={8} />
    {:else if pl?.status === 'error'}
      <p class="empty">Could not open this playlist.<br />The player did not answer in time.<br /><button class="pill" onclick={() => openPlaylist(pl.id, pl.title)}>Try again</button></p>
    {:else if !tracks.length}
      <p class="empty">This playlist has no playable tracks.</p>
    {:else}
      {#each tracks as item (item.videoId || item.id)}
        <TrackRow {item} list={tracks} {offline} download={!offline} saved={savedIds.has(item.videoId || item.id)} onplay={offline ? playSaved : undefined} />
      {/each}
    {/if}
  </div>
</section>

<style>
  .page { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; background: rgb(5 5 6 / 0.55); backdrop-filter: blur(30px); -webkit-backdrop-filter: blur(30px); animation: push-in var(--t-page) var(--ease-out); }
  @keyframes push-in { from { opacity: 0; transform: translateX(24px); } }
  .top { padding: calc(var(--safe-top) + 6px) var(--m-pad) 0; }
  .body { flex: 1; min-height: 0; padding: 0 var(--m-pad) 24px; }
  .hero { display: grid; justify-items: center; text-align: center; gap: 8px; padding: 6px 0 14px; }
  .hero :global(.cover) { box-shadow: 0 20px 50px -12px rgb(var(--accent-rgb) / 0.35); }
  h1 { font-size: 26px; font-weight: 750; letter-spacing: -0.03em; font-variation-settings: var(--display); margin-top: 8px; }
  p { color: var(--text-3); font-size: 14px; }
  .actions { display: flex; gap: 10px; align-items: center; margin-top: 6px; }
</style>
