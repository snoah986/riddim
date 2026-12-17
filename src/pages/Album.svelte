<script>
  import { onMount } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import { api } from '../lib/api.js';
  import { toTrack, art } from '../lib/format.js';
  import { playQueue, playShuffled, current, player } from '../lib/stores/player.svelte.js';
  import { openMenu } from '../lib/stores/ui.svelte.js';
  import { isFavoriteAlbum, toggleFavoriteAlbum } from '../lib/stores/library.svelte.js';
  import { openArtist, isAlbumId, runtimeLabel, totalSeconds } from '../lib/nav.js';
  import { trackMenu } from '../lib/menus.js';

  let { params = {} } = $props();

  let st = $state({ loading: true, error: '', data: null });
  let seq = 0;

  async function load() {
    const my = ++seq;
    st = { loading: true, error: '', data: null };
    try {
      let res;
      if (params.id && (isAlbumId(params.id) || !params.title)) res = await api.album(params.id);
      else res = await api.albumResolve(params.title, params.artist || '');
      if (my !== seq) return;
      const tracks = (res?.tracks || []).map(toTrack).filter(Boolean);
      st = { loading: false, error: '', data: { ...res, tracks } };
    } catch (err) {
      if (my !== seq) return;
      st = { loading: false, error: err?.message || 'Couldn’t load that album.', data: null };
    }
  }

  $effect(() => {
    params.id; params.title; params.artist;
    load();
  });

  const d = $derived(st.data);
  const tracks = $derived(d?.tracks || []);
  const liked = $derived(d ? isFavoriteAlbum(d.browseId || d.id) : false);
  const meta = $derived(d ? [
    d.artist,
    d.year,
    d.type,
    `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`,
    runtimeLabel(totalSeconds(tracks)),
  ].filter(Boolean) : []);

  function playAll() { if (tracks.length) playQueue(tracks, 0); }
  function shuffleAll() { if (tracks.length) playShuffled(tracks); }
  function toggleFav() {
    if (!d) return;
    toggleFavoriteAlbum({ id: d.browseId || d.id, title: d.title, artist: d.artist, thumbnail: d.thumbnail });
  }
  function moreMenu() {
    if (!d) return [];
    return [
      { label: 'Play', icon: 'play', run: playAll },
      { label: 'Shuffle', icon: 'shuffle', run: shuffleAll },
      { divider: true },
      { label: liked ? 'Remove from favourites' : 'Add to favourites', icon: 'heart', run: toggleFav },
      d.artist && { label: 'Go to artist', icon: 'user', run: () => openArtist({ id: d.artistId, name: d.artist }) },
    ].filter(Boolean);
  }
</script>

<div class="page">
  {#if st.loading}
    <div class="loadpad">
      <div class="loadhead skeleton"></div>
      <div class="list">
        {#each Array(8) as _, i (i)}<div class="skeleton skrow" aria-hidden="true"></div>{/each}
      </div>
    </div>
  {:else if st.error}
    <div class="loadpad">
      <div class="empty glass">
        <Icon name="album" size={28} />
        <p>{st.error}</p>
        <button class="btn-pill btn-glass" onclick={load}>Try again</button>
      </div>
    </div>
  {:else if d}
    <PageHeader image={d.thumbnail} title={d.title} kind={d.type || 'Album'} meta={meta} fallbackIcon="album">
      <button class="btn-pill btn-accent big" onclick={playAll} disabled={!tracks.length}><Icon name="play" size={19} />Play</button>
      <button class="btn-pill btn-glass big" onclick={shuffleAll} disabled={!tracks.length}><Icon name="shuffle" size={18} />Shuffle</button>
      <button class="icon-btn roundbtn glass" class:on={liked} onclick={toggleFav}
              aria-pressed={liked} aria-label={liked ? 'Remove from favourites' : 'Add to favourites'} title="Favourite">
        <Icon name="heart" fill={liked} size={19} />
      </button>
      <button class="icon-btn roundbtn glass" onclick={(e) => openMenu(e, moreMenu())} aria-label="More options" title="More">
        <Icon name="more" size={19} />
      </button>

      {#snippet mini()}
        <button class="mini-play" onclick={playAll} disabled={!tracks.length} aria-label="Play album" title="Play">
          <Icon name="play" size={15} />
        </button>
        <button class="icon-btn" onclick={shuffleAll} disabled={!tracks.length} aria-label="Shuffle album" title="Shuffle">
          <Icon name="shuffle" size={17} />
        </button>
      {/snippet}
    </PageHeader>

    <div class="body">
      {#if d.artist}
        <div class="byline">
          <button class="artist-link" onclick={() => openArtist({ id: d.artistId, name: d.artist })}>
            {#if d.thumbnail}<img src={art(d.thumbnail, 64)} alt="" />{/if}
            <span>{d.artist}</span>
          </button>
        </div>
      {/if}

      {#if tracks.length}
        <div class="thead" aria-hidden="true">
          <span class="c-num">#</span>
          <span class="c-sp"></span>
          <span class="c-title">Title</span>
          <span class="c-dur"><Icon name="clock" size={15} /></span>
          <span class="c-more"></span>
        </div>
        <div class="list">
          {#each tracks as t, i (t.videoId + ':' + i)}
            <TrackRow track={t} index={i} showAlbum={false} onplay={() => playQueue(tracks, i)}
              menuItems={() => trackMenu(t)} />
          {/each}
        </div>
      {:else}
        <p class="muted">This album has no playable songs right now.</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .page { padding: 0 var(--s8) var(--s12); }
  .loadpad { padding-top: var(--s8); display: grid; gap: var(--s5); }
  .loadhead { height: 260px; border-radius: 28px; }
  .body { display: grid; gap: var(--s3); padding-top: var(--s5); }

  .big { height: 46px; padding: 0 var(--s6); font-size: 14.5px; }
  .big:disabled { opacity: 0.4; }
  .roundbtn { width: 46px; height: 46px; border: 1px solid var(--glass-line); }
  .roundbtn.on { color: var(--accent); }
  .mini-play {
    width: 34px; height: 34px; border-radius: 50%;
    display: grid; place-items: center;
    background: var(--accent); color: var(--accent-ink);
  }
  .mini-play:disabled { opacity: 0.4; }

  .byline { display: flex; align-items: center; }
  .artist-link {
    display: inline-flex; align-items: center; gap: var(--s2);
    padding: 4px var(--s4) 4px 4px; border-radius: var(--r-pill);
    background: rgb(255 255 255 / 0.06); border: 1px solid var(--glass-line);
    color: var(--text-1); font-weight: 600; font-size: 13.5px;
    transition: background var(--t-fast);
  }
  .artist-link:hover { background: var(--glass-hover); }
  .artist-link img { width: 26px; height: 26px; border-radius: 50%; object-fit: cover; }

  .thead, .list { display: grid; }
  .thead {
    display: flex; align-items: center; gap: var(--s3);
    padding: 0 var(--s3); color: var(--text-3);
    font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600;
    border-bottom: 1px solid var(--glass-line); padding-bottom: var(--s2);
  }
  .c-num { width: 32px; text-align: center; }
  .c-sp { width: 44px; }
  .c-title { flex: 2 1 0; }
  .c-dur { width: 44px; display: grid; justify-items: end; }
  .c-more { width: 32px; }
  .list { gap: 2px; }
  .skrow { height: 56px; border-radius: var(--r-row); }
  .muted { color: var(--text-2); }

  .empty { display: grid; justify-items: center; gap: var(--s3); padding: var(--s12); border-radius: 28px; color: var(--text-2); text-align: center; background-color: rgb(255 255 255 / 0.03); }
  .empty p { margin: 0; max-width: 46ch; }
</style>
