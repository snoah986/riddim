<script>
  import Icon from '../components/Icon.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import { api } from '../lib/api.js';
  import { toTrack } from '../lib/format.js';
  import { playQueue, playShuffled } from '../lib/stores/player.svelte.js';
  import { openMenu } from '../lib/stores/ui.svelte.js';
  import {
    removeTrackFromPlaylist, openRenamePlaylist, openDeletePlaylist,
  } from '../lib/stores/library.svelte.js';
  import { runtimeLabel, totalSeconds } from '../lib/nav.js';
  import { trackMenu } from '../lib/menus.js';

  let { params = {} } = $props();

  let st = $state({ loading: true, error: '', data: null });
  let seq = 0;

  async function load() {
    const my = ++seq;
    st = { loading: true, error: '', data: null };
    try {
      const res = params.id === 'LM' ? await api.liked() : await api.playlist(params.id);
      if (my !== seq) return;
      const tracks = (res?.tracks || []).map(toTrack).filter(Boolean);
      st = {
        loading: false, error: '',
        data: {
          id: res?.id || params.id,
          title: res?.title || params.title || 'Playlist',
          description: res?.description || '',
          owned: !!res?.owned,
          auto: !!res?.auto,
          thumbnail: res?.thumbnail || tracks[0]?.thumbnail || null,
          tracks,
        },
      };
    } catch (err) {
      if (my !== seq) return;
      st = { loading: false, error: err?.message || 'Couldn’t load that playlist.', data: null };
    }
  }

  $effect(() => {
    params.id; params.title;
    load();
  });

  const d = $derived(st.data);
  const tracks = $derived(d?.tracks || []);
  const meta = $derived(d ? [
    d.description,
    `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`,
    runtimeLabel(totalSeconds(tracks)),
  ].filter(Boolean) : []);
  const kind = $derived(d ? (d.id === 'LM' ? 'Liked songs' : d.auto ? 'Made for you' : d.owned ? 'Playlist' : 'Playlist') : 'Playlist');

  function playAll() { if (tracks.length) playQueue(tracks, 0); }
  function shuffleAll() { if (tracks.length) playShuffled(tracks); }

  async function removeTrack(t) {
    if (!d) return;
    const playlist = { id: d.id, title: d.title };
    const ok = await removeTrackFromPlaylist(t, playlist);
    if (ok && st.data) st.data = { ...st.data, tracks: st.data.tracks.filter((x) => x.videoId !== t.videoId) };
  }

  function rowMenu(t) {
    if (!d?.owned || d.auto) return trackMenu(t);
    return [
      ...trackMenu(t),
      { divider: true },
      { label: 'Remove from playlist', icon: 'trash', run: () => removeTrack(t) },
    ];
  }

  function moreMenu() {
    if (!d) return [];
    return [
      { label: 'Play', icon: 'play', run: playAll },
      { label: 'Shuffle', icon: 'shuffle', run: shuffleAll },
      d.owned && !d.auto && { divider: true },
      d.owned && !d.auto && { label: 'Rename…', icon: 'edit', run: () => openRenamePlaylist({ ...d, owned: true }) },
      d.owned && !d.auto && { label: 'Delete…', icon: 'trash', run: () => openDeletePlaylist({ ...d, owned: true }) },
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
        <Icon name="library" size={28} />
        <p>{st.error}</p>
        <button class="btn-pill btn-glass" onclick={load}>Try again</button>
      </div>
    </div>
  {:else if d}
    <PageHeader image={d.thumbnail} title={d.title} kind={kind} meta={meta} fallbackIcon={d.id === 'LM' ? 'heart' : 'library'}>
      <button class="btn-pill btn-accent big" onclick={playAll} disabled={!tracks.length}><Icon name="play" size={19} />Play</button>
      <button class="btn-pill btn-glass big" onclick={shuffleAll} disabled={!tracks.length}><Icon name="shuffle" size={18} />Shuffle</button>
      <button class="icon-btn roundbtn glass" onclick={(e) => openMenu(e, moreMenu())} aria-label="More options" title="More">
        <Icon name="more" size={19} />
      </button>

      {#snippet mini()}
        <button class="mini-play" onclick={playAll} disabled={!tracks.length} aria-label="Play playlist" title="Play">
          <Icon name="play" size={15} />
        </button>
        <button class="icon-btn" onclick={shuffleAll} disabled={!tracks.length} aria-label="Shuffle playlist" title="Shuffle">
          <Icon name="shuffle" size={17} />
        </button>
      {/snippet}
    </PageHeader>

    <div class="body">
      {#if tracks.length}
        <div class="thead" aria-hidden="true">
          <span class="c-num">#</span>
          <span class="c-sp"></span>
          <span class="c-title">Title</span>
          <span class="c-album">Album</span>
          <span class="c-dur"><Icon name="clock" size={15} /></span>
          <span class="c-more"></span>
        </div>
        <div class="list">
          {#each tracks as t, i (t.videoId + ':' + i)}
            <TrackRow track={t} index={i} onplay={() => playQueue(tracks, i)} menuItems={() => rowMenu(t)} />
          {/each}
        </div>
      {:else}
        <p class="muted">This playlist has no songs yet. Right-click a song and choose “Add to playlist”.</p>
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
  @media (max-width: 1280px) { .c-album { display: none; } }
  .c-dur { width: 44px; display: grid; justify-items: end; }
  .c-more { width: 32px; }
  .list { display: grid; gap: 2px; }
  .skrow { height: 56px; border-radius: var(--r-row); }
  .muted { color: var(--text-2); max-width: 60ch; }

  .empty { display: grid; justify-items: center; gap: var(--s3); padding: var(--s12); border-radius: 28px; color: var(--text-2); text-align: center; background-color: rgb(255 255 255 / 0.03); }
  .empty p { margin: 0; max-width: 46ch; }
</style>
