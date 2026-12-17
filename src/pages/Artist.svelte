<script>
  import Icon from '../components/Icon.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import Shelf from '../components/Shelf.svelte';
  import MediaCard from '../components/MediaCard.svelte';
  import { api } from '../lib/api.js';
  import { toTrack } from '../lib/format.js';
  import { playQueue, playShuffled } from '../lib/stores/player.svelte.js';
  import { openMenu, go } from '../lib/stores/ui.svelte.js';
  import { isFavoriteArtist, toggleFavoriteArtist } from '../lib/stores/library.svelte.js';
  import { openAlbum, isBrowseId } from '../lib/nav.js';
  import { trackMenu } from '../lib/menus.js';

  let { params = {} } = $props();

  let st = $state({ loading: true, error: '', data: null });
  let seq = 0;

  function normRelease(r) {
    if (!r?.browseId) return null;
    return {
      browseId: r.browseId,
      title: r.title || 'Untitled release',
      year: r.year || '',
      type: r.type || '',
      thumbnail: r.thumbnail || null,
    };
  }

  async function load() {
    const my = ++seq;
    st = { loading: true, error: '', data: null };
    try {
      let res;
      if (params.id && isBrowseId(params.id) && !params.name) res = await api.artist(params.id);
      else if (params.id && isBrowseId(params.id) && params.id.startsWith('UC')) res = await api.artist(params.id);
      else res = await api.artistResolve(params.name || params.id);
      if (my !== seq) return;
      const songs = (res?.songs || []).map(toTrack).filter(Boolean);
      const albums = (res?.albums || []).map(normRelease).filter(Boolean);
      const singles = (res?.singles || []).map(normRelease).filter(Boolean);
      st = {
        loading: false, error: '',
        data: {
          browseId: res?.browseId || params.id || params.name || '',
          name: res?.name || params.name || 'Artist',
          description: res?.description || '',
          subscribers: res?.subscribers || '',
          views: res?.views || '',
          thumbnail: res?.thumbnail || songs[0]?.thumbnail || albums[0]?.thumbnail || null,
          songs, albums, singles,
        },
      };
    } catch (err) {
      if (my !== seq) return;
      st = { loading: false, error: err?.message || 'Couldn’t load that artist.', data: null };
    }
  }

  $effect(() => {
    params.id; params.name;
    load();
  });

  const d = $derived(st.data);
  const songs = $derived(d?.songs || []);
  const fav = $derived(d ? isFavoriteArtist({ id: d.browseId, name: d.name }) : false);
  function withUnit(value, unit) {
    const v = String(value || '').trim();
    if (!v) return '';
    return /^[\d.,]+\s*[KMB]?$/i.test(v) ? `${v} ${unit}` : v;
  }
  const meta = $derived(d ? [
    withUnit(d.subscribers, 'subscribers'),
    withUnit(d.views, 'views'),
  ].filter(Boolean) : []);

  function playAll() { if (songs.length) playQueue(songs, 0); }
  function shuffleAll() { if (songs.length) playShuffled(songs); }
  function toggleFav() {
    if (!d) return;
    toggleFavoriteArtist({ id: d.browseId, name: d.name, thumbnail: d.thumbnail });
  }
  function moreMenu() {
    if (!d) return [];
    return [
      { label: 'Play top songs', icon: 'play', run: playAll },
      { label: 'Shuffle', icon: 'shuffle', run: shuffleAll },
      { divider: true },
      { label: fav ? 'Remove from favourite artists' : 'Favourite artist', icon: 'heart', run: toggleFav },
    ];
  }
  function albumCardMenu(r) {
    return [
      { label: 'Open album', icon: 'album', run: () => openAlbum({ id: r.browseId, title: r.title, artist: d?.name }) },
    ];
  }
</script>

<div class="page">
  {#if st.loading}
    <div class="loadpad">
      <div class="loadhead skeleton"></div>
      <div class="list">
        {#each Array(6) as _, i (i)}<div class="skeleton skrow" aria-hidden="true"></div>{/each}
      </div>
    </div>
  {:else if st.error}
    <div class="loadpad">
      <div class="empty glass">
        <Icon name="user" size={28} />
        <p>{st.error}</p>
        <div class="err-actions">
          <button class="btn-pill btn-glass" onclick={load}>Try again</button>
          <button class="btn-pill btn-glass" onclick={() => go('home')}>Go to Home</button>
        </div>
      </div>
    </div>
  {:else if d}
    <PageHeader image={d.thumbnail} title={d.name} kind="Artist" meta={meta} round fallbackIcon="user">
      <button class="btn-pill btn-accent big" onclick={playAll} disabled={!songs.length}><Icon name="play" size={19} />Play</button>
      <button class="btn-pill btn-glass big" onclick={shuffleAll} disabled={!songs.length}><Icon name="shuffle" size={18} />Shuffle</button>
      <button class="btn-pill btn-glass big likebtn" class:on={fav} onclick={toggleFav} aria-pressed={fav}>
        <Icon name="heart" fill={fav} size={18} />{fav ? 'Favourite' : 'Like'}
      </button>
      <button class="icon-btn roundbtn glass" onclick={(e) => openMenu(e, moreMenu())} aria-label="More options" title="More">
        <Icon name="more" size={19} />
      </button>

      {#snippet mini()}
        <button class="mini-play" onclick={playAll} disabled={!songs.length} aria-label="Play top songs" title="Play">
          <Icon name="play" size={15} />
        </button>
        <button class="icon-btn" onclick={shuffleAll} disabled={!songs.length} aria-label="Shuffle top songs" title="Shuffle">
          <Icon name="shuffle" size={17} />
        </button>
      {/snippet}
    </PageHeader>

    <div class="body">
      {#if d.description}
        <p class="bio">{d.description}</p>
      {/if}

      {#if songs.length}
        <section class="section">
          <h2 class="display">Top songs</h2>
          <div class="thead" aria-hidden="true">
            <span class="c-num">#</span>
            <span class="c-sp"></span>
            <span class="c-title">Title</span>
            <span class="c-album">Album</span>
            <span class="c-dur"><Icon name="clock" size={15} /></span>
            <span class="c-more"></span>
          </div>
          <div class="list">
            {#each songs as t, i (t.videoId + ':' + i)}
              <TrackRow track={t} index={i} onplay={() => playQueue(songs, i)} menuItems={() => trackMenu(t)} />
            {/each}
          </div>
        </section>
      {/if}

      {#if d.albums.length}
        <Shelf title="Albums" skeletonCount={0}>
          {#each d.albums as r (r.browseId)}
            <MediaCard title={r.title} subtitle={[r.year, r.type].filter(Boolean).join(' · ') || 'Album'} image={r.thumbnail}
              onopen={() => openAlbum({ id: r.browseId, title: r.title, artist: d.name })}
              menu={() => albumCardMenu(r)} />
          {/each}
        </Shelf>
      {/if}

      {#if d.singles.length}
        <Shelf title="Singles" skeletonCount={0}>
          {#each d.singles as r (r.browseId)}
            <MediaCard title={r.title} subtitle={[r.year, r.type].filter(Boolean).join(' · ') || 'Single'} image={r.thumbnail}
              onopen={() => openAlbum({ id: r.browseId, title: r.title, artist: d.name })}
              menu={() => albumCardMenu(r)} />
          {/each}
        </Shelf>
      {/if}

      {#if !songs.length && !d.albums.length && !d.singles.length}
        <p class="muted">Nothing to show for this artist yet.</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .page { padding: 0 var(--s8) var(--s12); }
  .loadpad { padding-top: var(--s8); display: grid; gap: var(--s5); }
  .loadhead { height: 260px; border-radius: 28px; }
  .body { display: grid; gap: var(--s6); padding-top: var(--s5); }
  .section { display: grid; gap: var(--s3); }
  .section h2 { margin: 0; font-size: 21px; font-weight: 650; }
  .bio { margin: 0; color: var(--text-2); font-size: 14px; max-width: 90ch; max-height: 8.6em; overflow: hidden; }

  .big { height: 46px; padding: 0 var(--s6); font-size: 14.5px; }
  .big:disabled { opacity: 0.4; }
  .likebtn.on { color: var(--accent); border-color: rgb(var(--accent-rgb) / 0.45); }
  .roundbtn { width: 46px; height: 46px; border: 1px solid var(--glass-line); }
  .mini-play {
    width: 34px; height: 34px; border-radius: 50%;
    display: grid; place-items: center;
    background: var(--accent); color: var(--accent-ink);
  }
  .mini-play:disabled { opacity: 0.4; }

  .thead {
    display: flex; align-items: center; gap: var(--s3);
    padding: 0 var(--s3) var(--s2); color: var(--text-3);
    font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600;
    border-bottom: 1px solid var(--glass-line);
  }
  .c-num { width: 32px; text-align: center; }
  .c-sp { width: 44px; }
  .c-title { flex: 2 1 0; }
  .c-album { flex: 1 1 0; }
  .c-dur { width: 44px; display: grid; justify-items: end; }
  .c-more { width: 32px; }
  .list { display: grid; gap: 2px; }
  .skrow { height: 56px; border-radius: var(--r-row); }
  .muted { color: var(--text-2); }

  .empty { display: grid; justify-items: center; gap: var(--s3); padding: var(--s12); border-radius: 28px; color: var(--text-2); text-align: center; background-color: rgb(255 255 255 / 0.03); }
  .empty p { margin: 0; max-width: 46ch; }
  .err-actions { display: flex; gap: var(--s3); }

  @media (max-width: 1100px) {
    .c-album { display: none; }
  }
</style>
