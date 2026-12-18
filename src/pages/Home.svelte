<script>
  import { onMount, onDestroy } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Shelf from '../components/Shelf.svelte';
  import MediaCard from '../components/MediaCard.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import { session, showWelcome } from '../lib/stores/session.svelte.js';
  import {
    player, current, togglePlay, playQueue,
  } from '../lib/stores/player.svelte.js';
  import { toast } from '../lib/stores/ui.svelte.js';
  import {
    library, loadPlaylists, loadFavoriteArtists, openRenamePlaylist, openDeletePlaylist,
  } from '../lib/stores/library.svelte.js';
  import { api } from '../lib/api.js';
  import { greeting, art, toTrack } from '../lib/format.js';
  import { openPlaylist, openAlbum, openArtist } from '../lib/nav.js';
  import { trackMenu } from '../lib/menus.js';

  let now = $state(new Date());
  $effect(() => { const t = setInterval(() => (now = new Date()), 60000); return () => clearInterval(t); });
  const hello = $derived(greeting(session.account?.name, now));
  const track = $derived(current());

  const hour = $derived(Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/London' }).format(now)));
  const heroMood = $derived(hour < 5 ? 'Late one? Something calm to wind down.'
    : hour < 12 ? 'Good morning. Start with something upbeat.'
    : hour < 18 ? 'Good afternoon. Pick up where you left off.'
    : 'Good evening. Ease into the night.');

  function focusSearch() { document.querySelector('[data-search-input]')?.focus(); }

  // ---- shelf state -----------------------------------------------------------
  const state = $state({
    quick: { loading: true, items: [] },
    recent: { loading: true, items: [] },
    mixes: { loading: true, items: [] },
    forgotten: { loading: true, items: [] },
    discover: { loading: true, items: [] },
    artists: { loading: true, items: [] },
    releases: { loading: true, items: [] },
  });

  const homePlaylists = $derived.by(() => {
    const owned = library.playlists.filter((p) => p.owned && !p.auto);
    const other = library.playlists.filter((p) => !p.owned && !p.auto);
    const auto = library.playlists.filter((p) => p.auto);
    return [...owned, ...other, ...auto].slice(0, 20);
  });
  const playlistsLoading = $derived(library.playlistsLoading && !library.playlistsLoaded);

  let loadedFor = null;
  $effect(() => {
    const key = session.phase === 'app' ? (session.authenticated ? 'auth' : 'guest') : null;
    if (!key || loadedFor === key) return;
    loadedFor = key;
    loadAll();
  });

  function loadAll() {
    loadQuick();
    loadRecent();
    loadMixes();
    loadForgotten();
    loadDiscover();
    loadArtists();
    loadReleases();
    loadPlaylists();
    startFeed();
  }

  // ---- endless recommendations ------------------------------------------------
  // Every scroll near the bottom adds a new mix and its songs. Seeds come from
  // the songs already shown, then from each mix, so the list keeps growing.
  let feed = $state([]);        // { kind: 'mix', ... } | { kind: 'song', track }
  let feedLoading = $state(false);
  let feedStalled = $state(false);
  let pageEl = null;
  let fillTimer = null;
  let destroyed = false;
  const feedSeen = new Set();
  const feedMixCache = new Map();
  let feedSeeds = [];
  let feedQueued = new Set();
  let feedUsed = new Set();
  let feedShelfPage = 0;

  onDestroy(() => { destroyed = true; clearTimeout(fillTimer); });

  function resetFeed() {
    feed = []; feedLoading = false; feedStalled = false;
    feedSeen.clear(); feedMixCache.clear(); feedSeeds = []; feedQueued = new Set(); feedUsed = new Set();
    feedShelfPage = 0;
  }
  function addFeedSeeds(list) {
    for (const t of uniqueTracks(list)) {
      if (feedQueued.has(t.videoId) || feedUsed.has(t.videoId)) continue;
      feedQueued.add(t.videoId);
      feedSeeds.push(t);
    }
  }
  function nextFeedSeed() {
    while (feedSeeds.length) {
      const seed = feedSeeds.shift();
      if (feedUsed.has(seed.videoId)) continue;
      feedUsed.add(seed.videoId);
      return seed;
    }
    return null;
  }
  async function fetchFeedMix(seed) {
    if (!seed) return null;
    if (feedMixCache.has(seed.videoId)) return { seed, tracks: feedMixCache.get(seed.videoId) };
    try {
      const res = await api.mix(seed.videoId);
      const tracks = uniqueTracks(res?.tracks);
      if (tracks.length) { feedMixCache.set(seed.videoId, tracks); return { seed, tracks }; }
    } catch { /* try the next seed, or the fallback sources */ }
    return null;
  }
  function nearBottom() {
    if (!pageEl) return false;
    return pageEl.scrollTop + pageEl.clientHeight >= pageEl.scrollHeight - 900;
  }
  function onPageScroll() { if (nearBottom()) loadMoreFeed(); }
  async function loadMoreFeed() {
    if (feedLoading || feedStalled || destroyed || !session.authenticated) return;
    feedLoading = true;
    try {
      let mix = null;
      for (let tries = 0; tries < 2 && !mix; tries += 1) mix = await fetchFeedMix(nextFeedSeed());
      if (destroyed) return;
      let added = 0;
      if (mix) {
        const fresh = mix.tracks.filter((t) => !feedSeen.has(t.videoId));
        feed = [...feed, {
          kind: 'mix',
          id: 'mix-' + mix.seed.videoId + '-' + feed.length,
          title: 'Mix · ' + (mix.seed.title || 'Radio'),
          subtitle: 'Songs like ' + (mix.seed.artist || 'your picks'),
          image: mix.tracks[0]?.thumbnail || mix.seed.thumbnail || '',
          tracks: mix.tracks,
        }];
        added += 1;
        for (const t of fresh) { feedSeen.add(t.videoId); feed = [...feed, { kind: 'song', track: t }]; added += 1; }
        addFeedSeeds(mix.tracks);
      } else {
        let found = [];
        const seed = nextFeedSeed() || state.quick.items[0] || state.recent.items[0] || null;
        if (seed) {
          try { const res = await api.discover(seed.videoId); found = uniqueTracks(res?.recommendations); } catch { /* shelves next */ }
        }
        if (!found.length && feedShelfPage <= 20) {
          try {
            const res = await api.homeShelves(feedShelfPage);
            feedShelfPage += 1;
            for (const shelf of (res?.shelves || [])) found.push(...uniqueTracks(shelf.items));
          } catch { /* stalled below */ }
        }
        if (destroyed) return;
        const fresh = found.filter((t) => !feedSeen.has(t.videoId));
        for (const t of fresh.slice(0, 30)) { feedSeen.add(t.videoId); feed = [...feed, { kind: 'song', track: t }]; added += 1; }
        addFeedSeeds(fresh);
      }
      if (!added) feedStalled = true;
    } finally {
      if (!destroyed) feedLoading = false;
    }
    if (!destroyed && !feedStalled && nearBottom()) {
      clearTimeout(fillTimer);
      fillTimer = setTimeout(() => { if (!destroyed && !feedLoading && nearBottom()) loadMoreFeed(); }, 1500);
    }
  }
  async function startFeed() {
    resetFeed();
    if (!session.authenticated) return;
    addFeedSeeds(state.quick.items);
    addFeedSeeds(state.recent.items);
    if (!feedSeeds.length) {
      try { addFeedSeeds((await api.recentHistory())?.tracks); } catch { /* next source */ }
      if (destroyed) return;
      if (!feedSeeds.length) {
        try { const smart = await api.smartMix(); addFeedSeeds(smart?.mix); addFeedSeeds(smart?.discovery); } catch { /* retry button */ }
      }
      if (destroyed) return;
    }
    await loadMoreFeed();
    await loadMoreFeed();
  }
  function retryFeed() { feedStalled = false; loadMoreFeed(); }
  function playFeedSong(track) {
    const songs = feed.filter((x) => x.kind === 'song').map((x) => x.track);
    const index = songs.findIndex((t) => t.videoId === track.videoId);
    playQueue(songs, Math.max(0, index));
  }
  function playFeedMix(item) { playQueue(item.tracks, 0); }

  onMount(() => {
    pageEl = document.querySelector('[data-page-scroll]');
    pageEl?.addEventListener('scroll', onPageScroll, { passive: true });
    return () => pageEl?.removeEventListener('scroll', onPageScroll);
  });

  function uniqueTracks(list) {
    const seen = new Set();
    return (list || []).map(toTrack).filter((t) => t && !seen.has(t.videoId) && seen.add(t.videoId));
  }

  async function loadQuick() {
    if (!session.authenticated) { state.quick = { loading: false, items: [] }; return; }
    try {
      const res = await api.homeQuickPicks();
      state.quick = { loading: false, items: uniqueTracks(res?.tracks).slice(0, 8) };
    } catch { state.quick = { loading: false, items: [] }; }
  }

  async function loadRecent() {
    try {
      const res = await api.recentHistory();
      state.recent = { loading: false, items: uniqueTracks(res?.tracks).slice(0, 20) };
    } catch { state.recent = { loading: false, items: [] }; }
  }

  async function loadMixes() {
    const [smartRes, histRes] = await Promise.allSettled([api.smartMix(), api.recentHistory()]);
    const smart = smartRes.status === 'fulfilled' ? smartRes.value : null;
    const hist = histRes.status === 'fulfilled' ? (histRes.value?.tracks || []) : [];
    const mix = uniqueTracks(smart?.mix);
    const discovery = uniqueTracks(smart?.discovery);
    const items = [];
    if (mix.length) {
      items.push({ id: 'smart', title: 'Personal Mix', subtitle: 'Your favourites, back to back', image: mix[0].thumbnail, tracks: mix });
    }
    if (discovery.length) {
      items.push({ id: 'fresh', title: 'Fresh finds', subtitle: 'New music picked for you', image: discovery[0].thumbnail, tracks: discovery });
    }
    if (session.authenticated) {
      for (const t of uniqueTracks(hist).slice(0, 4)) {
        items.push({ id: `radio-${t.videoId}`, title: `Radio · ${t.title}`, subtitle: t.artist || 'Station', image: t.thumbnail, seed: t.videoId });
      }
    }
    state.mixes = { loading: false, items: items.slice(0, 6) };
  }

  const mixCache = new Map();
  async function resolveMix(item) {
    if (item.tracks) return item.tracks;
    if (mixCache.has(item.id)) return mixCache.get(item.id);
    const res = await api.mix(item.seed);
    const tracks = uniqueTracks(res?.tracks);
    if (!tracks.length) throw new Error('empty mix');
    mixCache.set(item.id, tracks);
    return tracks;
  }
  async function playMix(item) {
    try {
      const tracks = await resolveMix(item);
      playQueue(tracks, 0);
    } catch (err) {
      toast(err?.status === 401 ? 'That needs you to be signed in.'
        : err?.status === 429 ? 'Slow down a moment, then try again.'
        : 'Couldn’t start that mix. Try again.');
    }
  }

  async function loadForgotten() {
    try {
      const res = await api.forgottenGems();
      state.forgotten = { loading: false, items: uniqueTracks(res?.tracks).slice(0, 20) };
    } catch { state.forgotten = { loading: false, items: [] }; }
  }

  async function loadDiscover() {
    if (!session.authenticated) { state.discover = { loading: false, items: [] }; return; }
    try {
      const res = await api.discover(current()?.videoId || undefined);
      state.discover = { loading: false, items: uniqueTracks(res?.recommendations).slice(0, 20) };
    } catch { state.discover = { loading: false, items: [] }; }
  }

  async function loadArtists() {
    let list = [];
    if (session.authenticated) {
      await loadFavoriteArtists();
      list = library.favoriteArtists.map((a) => ({ id: a.id, name: a.name, thumbnail: a.thumbnail || null }));
    }
    if (list.length < 6) {
      try {
        const res = await api.recentHistory();
        const seen = new Set(list.map((a) => (a.name || '').toLowerCase()));
        for (const t of uniqueTracks(res?.tracks)) {
          if (!t.artist || seen.has(t.artist.toLowerCase())) continue;
          seen.add(t.artist.toLowerCase());
          list.push({ id: t.artistId || null, name: t.artist, thumbnail: t.thumbnail });
          if (list.length >= 14) break;
        }
      } catch { /* keep what we have */ }
    }
    state.artists = { loading: false, items: list.slice(0, 16) };
  }

  function feedCard(item) {
    if (!item || !item.id || !item.title) return null;
    const type = item.type || 'item';
    if (type === 'song') {
      const t = toTrack(item);
      return t ? { kind: 'song', id: t.videoId, title: t.title, subtitle: t.artist, image: t.thumbnail, track: t } : null;
    }
    if (type === 'album') return { kind: 'album', id: item.id, title: item.title, subtitle: item.subtitle || 'Album', image: item.thumbnail };
    if (type === 'playlist') return { kind: 'playlist', id: item.id, title: item.title, subtitle: item.subtitle || 'Playlist', image: item.thumbnail };
    if (type === 'artist') return { kind: 'artist', id: item.id, title: item.title, subtitle: 'Artist', image: item.thumbnail };
    return null;
  }

  function shelfCard(item) {
    const t = toTrack(item);
    if (!t) return null;
    return { kind: 'song', id: t.videoId, title: t.title, subtitle: t.artist, image: t.thumbnail, track: t };
  }

  async function loadReleases() {
    if (!session.authenticated) { state.releases = { loading: false, items: [] }; return; }
    let items = [];
    try {
      const feed = await api.ytmFeed();
      const shelves = feed?.shelves || [];
      const pick = shelves.find((s) => /new|release|fresh/i.test(s.title || ''))
        || shelves.find((s) => (s.items || []).some((i) => i.type === 'album'));
      if (pick) items = (pick.items || []).map(feedCard).filter(Boolean);
    } catch { /* try the local shelves next */ }
    if (!items.length) {
      try {
        const res = await api.homeShelves(0);
        const shelves = res?.shelves || [];
        const pick = shelves.find((s) => /new|release|fresh/i.test(s.title || '')) || shelves[0];
        if (pick) items = (pick.items || []).map(shelfCard).filter(Boolean);
      } catch { /* hide the shelf */ }
    }
    state.releases = { loading: false, items: items.slice(0, 20) };
  }

  // ---- card actions ----------------------------------------------------------
  async function playPlaylist(p) {
    try {
      const res = p.id === 'LM' ? await api.liked() : await api.playlist(p.id);
      const tracks = uniqueTracks(res?.tracks);
      if (!tracks.length) { toast('That playlist has no songs yet.'); return; }
      playQueue(tracks, 0);
    } catch (err) {
      toast(err?.message || 'Couldn’t play that playlist.');
    }
  }

  function playlistMenu(p) {
    return [
      { label: 'Open', icon: 'play', run: () => openPlaylist(p.id) },
      { label: 'Play', icon: 'play', run: () => playPlaylist(p) },
      p.owned && !p.auto && { divider: true },
      p.owned && !p.auto && { label: 'Rename…', icon: 'edit', run: () => openRenamePlaylist(p) },
      p.owned && !p.auto && { label: 'Delete…', icon: 'trash', run: () => openDeletePlaylist(p) },
    ].filter(Boolean);
  }

  const releaseSongs = $derived(state.releases.items.filter((x) => x.kind === 'song').map((x) => x.track));
  function playReleaseSong(item) {
    const i = releaseSongs.findIndex((t) => t.videoId === item.track.videoId);
    playQueue(releaseSongs, Math.max(0, i));
  }
</script>

<div class="page">
  <p class="greet">{hello}</p>

  {#if !session.authenticated}
    <section class="hero glass">
      <div>
        <h1 class="display">Connect YouTube</h1>
        <p>Bring in your home feed, playlists, likes and lyrics. Your saved songs play either way.</p>
      </div>
      <button class="btn-pill btn-accent" onclick={showWelcome}><Icon name="link" size={18} />Connect with Chrome</button>
    </section>
  {:else if track}
    <section class="hero glass playing">
      <img src={art(track.thumbnail, 544)} alt="" />
      <div class="meta">
        <span class="kind">{player.playing ? 'Playing now' : 'Continue where you left off'}</span>
        <h1 class="display ellipsis">{track.title}</h1>
        <p class="ellipsis">{track.artist}</p>
      </div>
      <button class="bigplay" onclick={togglePlay} aria-label={player.playing ? 'Pause' : 'Play'}>
        <Icon name={player.playing ? 'pause' : 'play'} size={26} />
      </button>
    </section>
  {:else}
    <section class="hero glass">
      <div>
        <span class="kind">For you, right now</span>
        <h1 class="display">{heroMood}</h1>
        <p>Press <kbd>Ctrl K</kbd> or <kbd>/</kbd> and start typing, or pick a shelf below.</p>
      </div>
      <button class="btn-pill btn-accent" onclick={focusSearch}><Icon name="search" size={18} />Search</button>
    </section>
  {/if}

  <!-- Quick picks: 4-column tile grid -->
  {#if state.quick.loading || state.quick.items.length}
    <Shelf title="Quick picks" loading={state.quick.loading} grid skeletonCount={8}>
      <div class="quick-grid">
        {#each state.quick.items as t, i (t.videoId)}
          <TrackRow track={t} compact showAlbum={false} onplay={() => playQueue(state.quick.items, i)} />
        {/each}
      </div>
    </Shelf>
  {/if}

  {#if state.recent.loading || state.recent.items.length}
    <Shelf title="Recently played" loading={state.recent.loading}>
      {#each state.recent.items as t, i (t.videoId)}
        <MediaCard title={t.title} subtitle={t.artist} image={t.thumbnail}
          playing={current()?.videoId === t.videoId && player.playing}
          onopen={() => playQueue(state.recent.items, i)}
          onplay={() => playQueue(state.recent.items, i)}
          menu={() => trackMenu(t)} />
      {/each}
    </Shelf>
  {/if}

  {#if state.mixes.loading || state.mixes.items.length}
    <Shelf title="Mixes" loading={state.mixes.loading} wide skeletonCount={4}>
      {#each state.mixes.items as item (item.id)}
        <MediaCard wide title={item.title} subtitle={item.subtitle} image={item.image} playTitle="Play mix"
          onopen={() => playMix(item)} onplay={() => playMix(item)}
          menu={() => [{ label: 'Play mix', icon: 'play', run: () => playMix(item) }]} />
      {/each}
    </Shelf>
  {/if}

  {#if state.forgotten.loading || state.forgotten.items.length}
    <Shelf title="Forgotten favourites" loading={state.forgotten.loading}>
      {#each state.forgotten.items as t, i (t.videoId)}
        <MediaCard title={t.title} subtitle={t.artist} image={t.thumbnail}
          playing={current()?.videoId === t.videoId && player.playing}
          onopen={() => playQueue(state.forgotten.items, i)}
          onplay={() => playQueue(state.forgotten.items, i)}
          menu={() => trackMenu(t)} />
      {/each}
    </Shelf>
  {/if}

  {#if playlistsLoading || homePlaylists.length}
    <Shelf title="Your playlists" loading={playlistsLoading}>
      {#each homePlaylists as p (p.id)}
        <MediaCard title={p.title} subtitle={`${p.count} ${p.count === 1 ? 'song' : 'songs'}`} image={p.thumbnail}
          onopen={() => openPlaylist(p.id)} onplay={() => playPlaylist(p)} menu={() => playlistMenu(p)} />
      {/each}
    </Shelf>
  {/if}

  {#if state.discover.loading || state.discover.items.length}
    <Shelf title="Discover" loading={state.discover.loading}>
      {#each state.discover.items as t, i (t.videoId)}
        <MediaCard title={t.title} subtitle={t.artist} image={t.thumbnail}
          playing={current()?.videoId === t.videoId && player.playing}
          onopen={() => playQueue(state.discover.items, i)}
          onplay={() => playQueue(state.discover.items, i)}
          menu={() => trackMenu(t)} />
      {/each}
    </Shelf>
  {/if}

  {#if state.artists.loading || state.artists.items.length}
    <Shelf title="Top artists" loading={state.artists.loading}>
      {#each state.artists.items as a (a.name)}
        <MediaCard round title={a.name} subtitle="Artist" image={a.thumbnail}
          onopen={() => openArtist({ id: a.id, name: a.name })}
          menu={() => [{ label: 'Open artist', icon: 'user', run: () => openArtist({ id: a.id, name: a.name }) }]} />
      {/each}
    </Shelf>
  {/if}

  {#if state.releases.loading || state.releases.items.length}
    <Shelf title="New releases" loading={state.releases.loading}>
      {#each state.releases.items as item (item.kind + ':' + item.id)}
        {#if item.kind === 'song'}
          <MediaCard title={item.title} subtitle={item.subtitle} image={item.image}
            onopen={() => playReleaseSong(item)} onplay={() => playReleaseSong(item)}
            menu={() => trackMenu(item.track)} />
        {:else if item.kind === 'album'}
          <MediaCard title={item.title} subtitle={item.subtitle} image={item.image}
            onopen={() => openAlbum({ id: item.id, title: item.title, artist: item.subtitle })}
            menu={() => [{ label: 'Open album', icon: 'album', run: () => openAlbum({ id: item.id, title: item.title, artist: item.subtitle }) }]} />
        {:else if item.kind === 'playlist'}
          <MediaCard title={item.title} subtitle={item.subtitle} image={item.image}
            onopen={() => openPlaylist(item.id)}
            onplay={() => playPlaylist({ id: item.id, title: item.title })}
            menu={() => [
              { label: 'Open', icon: 'play', run: () => openPlaylist(item.id) },
              { label: 'Play', icon: 'play', run: () => playPlaylist({ id: item.id, title: item.title }) },
            ]} />
        {:else if item.kind === 'artist'}
          <MediaCard round title={item.title} subtitle="Artist" image={item.image}
            onopen={() => openArtist({ id: item.id, name: item.title })}
            menu={() => [{ label: 'Open artist', icon: 'user', run: () => openArtist({ id: item.id, name: item.title }) }]} />
        {/if}
      {/each}
    </Shelf>
  {/if}

  {#if session.authenticated}
    <section class="feed">
      <header class="feed-head"><h2 class="display">Recommended for you</h2></header>
      {#if feed.length}
        <div class="feed-list">
          {#each feed as item (item.kind === 'mix' ? item.id : 'song-' + item.track.videoId)}
            {#if item.kind === 'mix'}
              <button class="feed-mix" onclick={() => playFeedMix(item)} aria-label={`Play ${item.title}`}>
                <img src={art(item.image, 160)} alt="" loading="lazy" decoding="async" draggable="false" />
                <span class="feed-copy"><strong>{item.title}</strong><small>{item.subtitle}</small></span>
                <span class="feed-play"><Icon name="play" size={16} /></span>
              </button>
            {:else}
              <TrackRow track={item.track} compact showAlbum={false} onplay={() => playFeedSong(item.track)} />
            {/if}
          {/each}
        </div>
      {/if}
      {#if feedLoading && !feed.length}
        <p class="feed-note">Finding songs for you…</p>
      {:else if feedLoading}
        <p class="feed-note">Loading more…</p>
      {:else if feedStalled}
        <p class="feed-note">Nothing new right now. <button class="btn-pill btn-glass" onclick={retryFeed}>Try again</button></p>
      {/if}
    </section>
  {/if}
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s7, var(--s6)); align-content: start; }
  .greet { margin: var(--s4) 0 0; font-size: var(--fs-h2); font-weight: 650; font-variation-settings: var(--display); letter-spacing: -0.02em; }
  .hero {
    position: relative;
    display: flex; align-items: center; justify-content: space-between; gap: var(--s8);
    padding: var(--s10);
    border-radius: 28px;
    min-height: 260px;
    background-color: rgb(255 255 255 / 0.04);
    animation: rise 520ms var(--ease-spring) both;
  }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
  .hero h1 { margin: 0 0 var(--s3); font-size: clamp(36px, 3.6vw, 64px); }
  .hero p { margin: 0; color: var(--text-2); font-size: 16px; max-width: 52ch; }
  .hero .kind { display: block; margin-bottom: var(--s2); }
  .hero.playing { justify-content: flex-start; }
  .hero.playing img { width: 200px; height: 200px; border-radius: 22px; object-fit: cover; box-shadow: 0 24px 60px rgb(0 0 0 / 0.55); flex: none; }
  .meta { display: grid; min-width: 0; gap: var(--s1); flex: 1; }
  .kind { font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-3); font-weight: 650; }
  .bigplay {
    width: 72px; height: 72px; border-radius: 50%; flex: none;
    display: grid; place-items: center;
    background: var(--accent); color: var(--accent-ink);
    box-shadow: 0 14px 40px rgb(var(--accent-rgb) / 0.35);
    transition: transform var(--t-page) var(--ease-spring);
  }
  .bigplay:hover { transform: scale(1.06); }
  .bigplay:active { transform: scale(0.95); }
  kbd { font: 600 12px var(--font); padding: 2px 7px; border-radius: 7px; border: 1px solid var(--glass-line); color: var(--text-1); }
  .quick-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2px var(--s3); }
  .quick-grid :global(.row) { gap: var(--s2); }
  /* Quick picks: 4 columns on a wide shelf, down to 1 in a narrow window. */
  @container (max-width: 1500px) { .quick-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @container (max-width: 1050px) { .quick-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @container (max-width: 620px) { .quick-grid { grid-template-columns: 1fr; } }
  .feed { display: grid; gap: var(--s3); min-width: 0; }
  .feed-head h2 { margin: 0; font-size: 21px; font-weight: 650; letter-spacing: -0.02em; }
  .feed-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px var(--s6); align-items: start; }
  @container (max-width: 1050px) { .feed-list { grid-template-columns: 1fr; } }
  .feed-mix {
    grid-column: 1 / -1; display: flex; align-items: center; gap: var(--s4); width: 100%;
    padding: var(--s3); border-radius: var(--r-card, 20px); text-align: left;
    background: var(--glass); border: 1px solid var(--glass-line);
    transition: background var(--t-fast), transform var(--t-fast);
  }
  .feed-mix:hover { background: var(--glass-hover); }
  .feed-mix:active { transform: scale(0.995); }
  .feed-mix img { width: 64px; height: 64px; border-radius: 14px; object-fit: cover; flex: none; background: rgb(255 255 255 / 0.06); }
  .feed-copy { min-width: 0; flex: 1; display: grid; gap: 2px; }
  .feed-copy strong { font-size: 16px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .feed-copy small { color: var(--text-3); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .feed-play { display: grid; place-items: center; width: 38px; height: 38px; flex: none; border-radius: 50%; background: var(--accent); color: var(--accent-ink); }
  .feed-note { color: var(--text-3); font-size: 13px; padding: var(--s3) 0; }
</style>
