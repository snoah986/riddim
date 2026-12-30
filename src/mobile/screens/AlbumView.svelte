<script>
  // An album on the phone: cover, title, clickable artist, then the songs.
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { S, backDetail, openArtist, playList, shuffledCopy, reloadAlbum } from '../lib/app.svelte.js';

  const a = $derived(S.album);
  const tracks = $derived(a?.tracks || []);

  function playAll() { if (tracks.length) playList(tracks, 0); }
  function shuffle() {
    const order = shuffledCopy(tracks);
    if (order.length) playList(order, 0);
  }
  function retry() { reloadAlbum(); }
</script>

<section class="page">
  <header class="top">
    <button class="round" onclick={backDetail} aria-label="Back"><Icon name="back" size={20} /></button>
  </header>
  <div class="m-scroll body">
    <div class="hero">
      <Cover src={a?.thumbnail} size={168} radius={22} icon="album" />
      <small class="kind">Album</small>
      <h1>{a?.title || 'Album'}</h1>
      {#if a?.artist}
        <button class="artist-link" onclick={() => openArtist({ id: a.artistId, name: a.artist, thumbnail: a.thumbnail })} title="Go to {a.artist}">
          {a.artist}
        </button>
      {/if}
      <p>{tracks.length} tracks</p>
      <div class="actions">
        <button class="pill" onclick={shuffle} disabled={!tracks.length}><Icon name="shuffle" size={18} />Shuffle</button>
        <button class="pill accent" onclick={playAll} disabled={!tracks.length}><Icon name="play" size={16} />Play</button>
      </div>
    </div>
    {#if a?.status === 'loading' && !tracks.length}
      <Skeleton rows={8} />
    {:else if a?.status === 'error'}
      <p class="empty">Could not load this album.<br />Check the connection and try again.<br /><button class="pill" onclick={retry}>Try again</button></p>
    {:else if !tracks.length}
      <p class="empty">No songs found for this album.</p>
    {:else}
      {#each tracks as item, i (String(item.videoId || item.id) + ':' + i)}
        <TrackRow {item} list={tracks} download />
      {/each}
    {/if}
  </div>
</section>

<style>
  .page { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; background: rgb(5 5 6 / 0.55); backdrop-filter: blur(30px); -webkit-backdrop-filter: blur(30px); animation: push-in var(--t-page) var(--ease-out); }
  @keyframes push-in { from { opacity: 0; transform: translateX(24px); } }
  .top { padding: 6px var(--m-pad) 0; }
  .body { flex: 1; min-height: 0; padding: 0 var(--m-pad) 24px; }
  .hero { display: grid; justify-items: center; text-align: center; gap: 8px; padding: 6px 0 14px; }
  .hero :global(.cover) { box-shadow: 0 20px 50px -12px rgb(var(--accent-rgb) / 0.35); }
  .kind { font-size: 11px; font-weight: 650; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); margin-top: 6px; }
  h1 { font-size: 26px; font-weight: 750; letter-spacing: -0.03em; font-variation-settings: var(--display); margin-top: 2px; }
  .artist-link { color: var(--accent); font-weight: 650; font-size: 15px; padding: 4px 10px; border-radius: var(--r-pill); background: rgb(var(--accent-rgb) / 0.12); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  p { color: var(--text-3); font-size: 14px; }
  .actions { display: flex; gap: 10px; align-items: center; margin-top: 6px; flex-wrap: wrap; justify-content: center; }
</style>
