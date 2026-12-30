<script>
  // An artist on the phone: top songs, with Play and Shuffle. Opens from any
  // artist name. Works paired to the desktop and on the phone alone.
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { S, backDetail, playList, shuffledCopy, reloadArtist } from '../lib/app.svelte.js';

  const a = $derived(S.artist);
  const tracks = $derived(a?.songs || []);

  function playAll() { if (tracks.length) playList(tracks, 0); }
  function shuffle() {
    const order = shuffledCopy(tracks);
    if (order.length) playList(order, 0);
  }
  function retry() { reloadArtist(); }
</script>

<section class="page">
  <header class="top">
    <button class="round" onclick={backDetail} aria-label="Back"><Icon name="back" size={20} /></button>
  </header>
  <div class="m-scroll body">
    <div class="hero">
      <div class="portrait"><Cover src={a?.thumbnail} size={148} radius={74} icon="user" /></div>
      <small class="kind">Artist</small>
      <h1>{a?.name || 'Artist'}</h1>
      <p>{tracks.length ? `${tracks.length} top songs` : 'Top songs'}</p>
      <div class="actions">
        <button class="pill" onclick={shuffle} disabled={!tracks.length}><Icon name="shuffle" size={18} />Shuffle</button>
        <button class="pill accent" onclick={playAll} disabled={!tracks.length}><Icon name="play" size={16} />Play</button>
      </div>
    </div>
    {#if a?.status === 'loading' && !tracks.length}
      <Skeleton rows={8} />
    {:else if a?.status === 'error'}
      <p class="empty">Could not load this artist.<br />Check the connection and try again.<br /><button class="pill" onclick={retry}>Try again</button></p>
    {:else if !tracks.length}
      <p class="empty">No songs found for {a?.name || 'this artist'}.</p>
    {:else}
      <h2 class="section-title">Top songs</h2>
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
  .portrait { box-shadow: 0 20px 50px -12px rgb(var(--accent-rgb) / 0.35); border-radius: 50%; }
  .kind { font-size: 11px; font-weight: 650; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); margin-top: 6px; }
  h1 { font-size: 28px; font-weight: 750; letter-spacing: -0.03em; font-variation-settings: var(--display); }
  p { color: var(--text-3); font-size: 14px; }
  .actions { display: flex; gap: 10px; align-items: center; margin-top: 6px; flex-wrap: wrap; justify-content: center; }
</style>
