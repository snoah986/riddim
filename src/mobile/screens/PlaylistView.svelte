<script>
  // A playlist pushed over the current tab: header with Shuffle, Play all and
  // Download all, then the songs. Saved copies play on this phone.
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { S, playList, playSavedPlaylist, shuffledCopy, accountActive, backDetail, openArtist } from '../lib/app.svelte.js';
  import { openPlaylist } from '../lib/library.svelte.js';
  import { D, savePlaylistOffline } from '../lib/downloads.svelte.js';
  import { moveInOpen, removeFromOpen } from '../lib/playlists.svelte.js';

  const pl = $derived(S.playlist);
  const tracks = $derived(pl?.tracks || []);
  const offline = $derived(!!pl?.offline);
  const savedIds = $derived(new Set(D.tracks.map((t) => t.id)));
  let adding = $state(false);
  // Edit mode (your own playlists, while paired): drag the handle to reorder,
  // tap minus to remove.
  const editable = $derived(!!pl?.owned && !offline && (!!S.token || accountActive() || !!pl?.local || String(pl?.id || '').startsWith('local-')));
  let editing = $state(false);
  $effect(() => { if (!editable) editing = false; });
  const keyOf = (t) => String(t.setVideoId || t.videoId || t.id);

  let drag = $state(null);      // { from, to, dy, h }
  function dragStart(event, index) {
    const row = event.currentTarget.closest('.erow');
    if (!row) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag = { from: index, to: index, dy: 0, h: row.getBoundingClientRect().height || 64, y: event.clientY };
  }
  const isExtra = (t) => !!t && (t.source === 'soundcloud' || t.riddimOnly);
  function dragMove(event) {
    if (!drag) return;
    const dy = event.clientY - drag.y;
    // SoundCloud songs stay at the bottom of a YouTube playlist. YouTube songs
    // stay above them; SoundCloud songs reorder among themselves.
    const firstExtra = tracks.findIndex(isExtra);
    const movingExtra = isExtra(tracks[drag.from]);
    const min = movingExtra && firstExtra >= 0 ? firstExtra : 0;
    const max = !movingExtra && firstExtra >= 0 ? firstExtra - 1 : tracks.length - 1;
    const to = Math.max(min, Math.min(Math.max(min, max), drag.from + Math.round(dy / drag.h)));
    drag = { ...drag, dy, to };
  }
  function dragEnd() {
    if (!drag) return;
    const { from, to } = drag;
    drag = null;
    if (from !== to) { moveInOpen(from, to); try { navigator.vibrate?.(8); } catch { /* ignore */ } }
  }
  // Rows between the old and new spot slide one place to make room.
  function shift(index) {
    if (!drag || index === drag.from) return 0;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return -drag.h;
    if (drag.from > drag.to && index < drag.from && index >= drag.to) return drag.h;
    return 0;
  }

  function close() { backDetail(); }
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
        {#if editable}<button class="pill" class:accent={editing} onclick={() => (editing = !editing)} aria-pressed={editing}><Icon name={editing ? 'check' : 'edit'} size={17} />{editing ? 'Done' : 'Edit'}</button>{/if}
        {#if !offline}<button class="round" onclick={saveAll} disabled={adding || !tracks.length} aria-label="Download all"><Icon name={adding ? 'check' : 'download'} size={19} /></button>{/if}
      </div>
    </div>
    {#if pl?.status === 'loading' && !tracks.length}
      <Skeleton rows={8} />
    {:else if pl?.status === 'error'}
      <p class="empty">{#if pl?.reason === 'offline'}You’re offline.<br />Save this playlist on this phone to play it offline.{:else}Could not open this playlist.<br />The player did not answer in time.{/if}<br /><button class="pill" onclick={() => openPlaylist(pl.id, pl.title)}>Try again</button></p>
    {:else if !tracks.length}
      <p class="empty">This playlist has no playable tracks.</p>
    {:else if editing}
      <p class="hint">Drag <Icon name="grip" size={14} /> to reorder. Changes save to YouTube Music.</p>
      {#each tracks as item, i (keyOf(item))}
        <div class="erow" class:lifted={drag?.from === i}
             style:transform={drag?.from === i ? `translateY(${drag.dy}px)` : `translateY(${shift(i)}px)`}>
          <button class="minus" onclick={() => removeFromOpen(item)} aria-label="Remove {item.title}"><Icon name="close" size={16} stroke={2.4} /></button>
          {#if item.thumbnail}<img src={item.thumbnail} alt="" />{/if}
          <span class="copy">
            <strong class="ellipsis">{item.title}</strong>
            <small class="ellipsis">{#if item.artist}<button class="artist-link" onclick={(e) => { e.stopPropagation(); openArtist({ id: item.artistId, name: item.artist, thumbnail: item.thumbnail }); }} title="Go to {item.artist}">{item.artist}</button>{/if}{#if isExtra(item)} · Riddim only{/if}</small>
          </span>
          <span class="handle" role="button" tabindex="-1" aria-label="Drag to reorder"
                onpointerdown={(e) => dragStart(e, i)} onpointermove={dragMove} onpointerup={dragEnd} onpointercancel={dragEnd}>
            <Icon name="grip" size={22} />
          </span>
        </div>
      {/each}
    {:else}
      {#each tracks as item (keyOf(item))}
        <TrackRow {item} list={tracks} {offline} download={!offline} saved={savedIds.has(item.videoId || item.id)} onplay={offline ? playSaved : undefined}
                  riddimOnly={isExtra(item)} />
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
  h1 { font-size: 26px; font-weight: 750; letter-spacing: -0.03em; font-variation-settings: var(--display); margin-top: 8px; }
  p { color: var(--text-3); font-size: 14px; }
  .actions { display: flex; gap: 10px; align-items: center; margin-top: 6px; flex-wrap: wrap; justify-content: center; }
  .hint { display: flex; align-items: center; justify-content: center; gap: 4px; font-size: 13px; padding: 2px 0 8px; }
  .erow {
    display: flex; align-items: center; gap: 12px; min-height: 64px; position: relative;
    transition: transform 180ms var(--ease-out); background: transparent; border-radius: 14px;
  }
  .erow.lifted { transition: none; z-index: 2; background: rgb(30 30 34 / 0.92); box-shadow: 0 12px 30px rgb(0 0 0 / 0.45); }
  .erow img { width: 44px; height: 44px; border-radius: 10px; object-fit: cover; flex: none; }
  .erow .copy { flex: 1; min-width: 0; display: grid; gap: 2px; text-align: left; }
  .erow strong { font-size: 15px; font-weight: 600; }
  .erow small { color: var(--text-3); font-size: 13px; }
  .minus {
    width: 30px; height: 30px; border-radius: 50%; flex: none; display: grid; place-items: center;
    background: rgb(255 80 80 / 0.18); color: #ff8a8a;
  }
  .minus:active { transform: scale(0.9); }
  .handle { width: 48px; height: 52px; display: grid; place-items: center; color: var(--text-3); touch-action: none; flex: none; }
  .artist-link { display: inline; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; text-decoration-color: rgb(255 255 255 / 0.25); text-underline-offset: 2px; }
</style>
