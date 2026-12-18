<script>
  // Home: greeting, search shortcut, quick picks from Liked (or the first
  // playlist), moods, your playlists, songs saved on this phone, and an endless
  // "Recommended for you" feed: every scroll adds a new mix and its songs.
  // Paints from the phone's cache at once, then refreshes from the player.
  import { onDestroy } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import { greeting } from '../../lib/format.js';
  import { S, request, showScreen, openPairing, playList, playSavedTrack, cacheGet, cachePut, idbAll } from '../lib/app.svelte.js';
  import { openPlaylist } from '../lib/library.svelte.js';
  import { runSearch } from '../lib/search.svelte.js';

  const MOODS = ['Chill', 'Workout', 'Party', 'Focus', 'Late night', 'Throwbacks'];
  let items = $state([]);
  let picks = $state([]);
  let saved = $state([]);
  const hello = greeting();

  // ---- endless recommendations ------------------------------------------------
  let feed = $state([]);        // { kind: 'mix', ... } | { kind: 'song', track }
  let feedLoading = $state(false);
  let feedStalled = $state(false);
  let scroller = $state(null);
  let destroyed = false;
  let fillTimer = null;
  const seen = new Set();       // song ids already in the feed
  const mixCache = new Map();   // seed id -> tracks
  let seedQueue = [];           // next tracks to build a mix from
  let queuedSeeds = new Set();
  let usedSeeds = new Set();
  let shelfPage = 0;

  onDestroy(() => { destroyed = true; clearTimeout(fillTimer); });

  const idOf = (track) => String((track && (track.videoId || track.id)) || '');
  function tracksOf(list) {
    const out = [];
    for (const raw of (Array.isArray(list) ? list : [])) {
      const id = idOf(raw);
      if (!id) continue;
      out.push({ ...raw, videoId: id, title: raw.title || 'Song', artist: raw.artist || '', thumbnail: raw.thumbnail || '' });
    }
    return out;
  }
  function addSeeds(list) {
    for (const track of tracksOf(list)) {
      if (queuedSeeds.has(track.videoId) || usedSeeds.has(track.videoId)) continue;
      queuedSeeds.add(track.videoId);
      seedQueue.push(track);
    }
  }
  function nextSeed() {
    while (seedQueue.length) {
      const seed = seedQueue.shift();
      if (usedSeeds.has(seed.videoId)) continue;
      usedSeeds.add(seed.videoId);
      return seed;
    }
    return null;
  }
  function resetFeed() {
    feed = []; feedLoading = false; feedStalled = false;
    seen.clear(); mixCache.clear(); seedQueue = []; queuedSeeds = new Set(); usedSeeds = new Set();
    shelfPage = 0;
  }

  async function fetchMix(seed) {
    if (!seed) return null;
    if (mixCache.has(seed.videoId)) return { seed, tracks: mixCache.get(seed.videoId) };
    try {
      const res = await request('/api/mix/' + encodeURIComponent(seed.videoId));
      const tracks = tracksOf(res?.tracks);
      if (tracks.length) { mixCache.set(seed.videoId, tracks); return { seed, tracks }; }
    } catch { /* try the next seed, or the fallback sources */ }
    return null;
  }

  async function loadMore() {
    if (feedLoading || feedStalled || destroyed || !S.token) return;
    feedLoading = true;
    try {
      // Only add a new mix when a seed is left; fall back to fresh discovery or
      // the desktop's shelf pages when the mix route cannot answer.
      let mix = null;
      for (let tries = 0; tries < 2 && !mix; tries += 1) mix = await fetchMix(nextSeed());
      if (destroyed) return;

      let added = 0;
      if (mix) {
        const fresh = mix.tracks.filter((track) => !seen.has(track.videoId));
        const image = mix.tracks[0]?.thumbnail || mix.seed.thumbnail || '';
        feed = [...feed, {
          kind: 'mix',
          id: 'mix-' + mix.seed.videoId + '-' + feed.length,
          seedId: mix.seed.videoId,
          title: 'Mix · ' + (mix.seed.title || 'Radio'),
          subtitle: 'Songs like ' + (mix.seed.artist || 'your picks'),
          image,
          tracks: mix.tracks,
        }];
        added += 1;
        for (const track of fresh) {
          seen.add(track.videoId);
          feed = [...feed, { kind: 'song', track }];
          added += 1;
        }
        addSeeds(mix.tracks);
      } else {
        // Discovery shelf seeded by a track we have (falls back to shelves).
        let found = [];
        const seed = nextSeed() || picks[0] || null;
        if (seed) {
          try {
            const res = await request('/api/recommendations/discover?seed_track_id=' + encodeURIComponent(seed.videoId));
            found = tracksOf(res?.recommendations);
          } catch { /* fall through to shelves */ }
        }
        if (!found.length && shelfPage <= 20) {
          try {
            const res = await request('/api/home/shelves?page=' + shelfPage);
            shelfPage += 1;
            const shelves = Array.isArray(res?.shelves) ? res.shelves : [];
            for (const shelf of shelves) found.push(...tracksOf(shelf.items));
          } catch { /* stalled below */ }
        }
        if (destroyed) return;
        const fresh = found.filter((track) => !seen.has(track.videoId));
        for (const track of fresh.slice(0, 30)) {
          seen.add(track.videoId);
          feed = [...feed, { kind: 'song', track }];
          added += 1;
        }
        addSeeds(fresh);
      }
      if (!added) feedStalled = true;
    } finally {
      if (!destroyed) feedLoading = false;
    }
    // Sitting at the bottom keeps bringing more in, with a short pause so the
    // desktop's mix limit is not hit by one long scroll.
    if (!destroyed && !feedStalled && nearBottom()) {
      clearTimeout(fillTimer);
      fillTimer = setTimeout(() => { if (!destroyed && !feedLoading && nearBottom()) loadMore(); }, 1500);
    }
  }

  function nearBottom() {
    const el = scroller;
    if (!el) return false;
    return el.scrollTop + el.clientHeight >= el.scrollHeight - 800;
  }

  function onScroll() {
    if (nearBottom()) loadMore();
  }

  function retryFeed() {
    feedStalled = false;
    loadMore();
  }

  function playFeedSong(track) {
    const songs = feed.filter((item) => item.kind === 'song').map((item) => item.track);
    const index = songs.findIndex((item) => item.videoId === track.videoId);
    playList(songs, Math.max(0, index));
  }
  function playFeedMix(item) {
    playList(item.tracks, 0);
  }

  async function startFeed(list) {
    resetFeed();
    addSeeds(list);
    if (!S.token) return;
    if (!seedQueue.length) {
      // No picks yet: find seeds from recent history, then the smart mix.
      try {
        const recent = await request('/api/stats/recent-history');
        addSeeds(recent?.tracks);
      } catch { /* keep trying other sources */ }
      if (destroyed) return;
      if (!seedQueue.length) {
        try {
          const smart = await request('/api/recommendations/smart-mix');
          addSeeds(smart?.mix);
          addSeeds(smart?.discovery);
        } catch { /* stalled state lets the user retry */ }
      }
      if (destroyed) return;
    }
    await loadMore();
    await loadMore();
  }

  // Load on open, and again once the phone pairs.
  $effect(() => { S.token; load(); });

  async function load() {
    const cached = await cacheGet('playlists');
    if (Array.isArray(cached)) items = cached;
    saved = (await idbAll('tracks').catch(() => [])).slice(-6).reverse().map(({ blob, ...rest }) => rest);
    resetFeed();
    try {
      const data = await request('/api/playlists');
      const list = Array.isArray(data) ? data : (data.playlists || []);
      await cachePut('playlists', list);
      items = list;
      const liked = list.find((item) => item.id === 'LM') || list[0];
      if (!liked) { startFeed([]); return; }
      const cachedDetail = await cacheGet('playlist:' + liked.id);
      if (cachedDetail?.tracks?.length) picks = cachedDetail.tracks;
      const detail = await request('/api/playlist/' + encodeURIComponent(liked.id)).catch(() => null);
      if (detail?.tracks?.length) { picks = detail.tracks; await cachePut('playlist:' + liked.id, { id: liked.id, title: detail.title || liked.title, tracks: detail.tracks }); }
      startFeed(picks);
    } catch {
      // The home screen stays usable with what is cached; still try the feed.
      startFeed(picks);
    }
  }

  function mood(name) { showScreen('search'); runSearch(name); }
</script>

<header class="m-head">
  <div><small>{hello}</small><h1>Riddim</h1></div>
  <div class="m-actions"><button class="round" onclick={openPairing} aria-label="Pairing code"><Icon name="qr" size={20} /></button></div>
</header>
<div class="m-scroll body" bind:this={scroller} onscroll={onScroll}>
  <button class="search glass" onclick={() => showScreen('search')}><Icon name="search" size={19} /><span>Songs, artists, moods</span></button>

  {#if picks.length}
    <h2 class="section-title">Quick picks</h2>
    <div class="shelf">
      {#each picks.slice(0, 12) as track, i (track.videoId || track.id)}
        <button class="card" onclick={() => playList(picks, i)}><Cover src={track.thumbnail} size={132} radius={18} /><strong class="clamp">{track.title || 'Song'}</strong><small class="ellipsis">{track.artist || ''}</small></button>
      {/each}
    </div>
  {/if}

  <h2 class="section-title">Moods and moments</h2>
  <div class="chips wrap">{#each MOODS as name}<button class="chip" onclick={() => mood(name)}>{name}</button>{/each}</div>

  {#if items.length}
    <h2 class="section-title">Your playlists</h2>
    <div class="shelf">
      {#each items.slice(0, 12) as item (item.id)}
        <button class="card" onclick={() => openPlaylist(item.id, item.title)}><Cover src={item.thumbnail} size={132} radius={18} /><strong class="clamp">{item.title || 'Playlist'}</strong></button>
      {/each}
    </div>
  {/if}

  {#if saved.length}
    <h2 class="section-title">Saved on this phone</h2>
    {#each saved as track (track.id)}
      <button class="saved" onclick={() => playSavedTrack(track.id)}>
        <Cover src={track.art || track.thumbnail} size={48} />
        <span class="copy"><strong class="ellipsis">{track.title || 'Song'}</strong><small class="ellipsis">{track.artist || ''} · on this phone</small></span>
      </button>
    {/each}
  {/if}

  {#if S.token}
    <h2 class="section-title">Recommended for you</h2>
    {#each feed as item (item.kind === 'mix' ? item.id : 'song-' + item.track.videoId)}
      {#if item.kind === 'mix'}
        <button class="mix-card" onclick={() => playFeedMix(item)} aria-label={`Play ${item.title}`}>
          <span class="mix-art"><Cover src={item.image} size={60} radius={14} /><span class="mix-play"><Icon name="play" size={15} /></span></span>
          <span class="copy"><strong class="ellipsis">{item.title}</strong><small class="ellipsis">{item.subtitle}</small></span>
        </button>
      {:else}
        <button class="saved" onclick={() => playFeedSong(item.track)}>
          <Cover src={item.track.thumbnail} size={48} />
          <span class="copy"><strong class="ellipsis">{item.track.title || 'Song'}</strong><small class="ellipsis">{item.track.artist || ''}</small></span>
        </button>
      {/if}
    {/each}
    {#if feedLoading && !feed.length}
      <p class="more">Finding songs for you…</p>
    {:else if feedLoading}
      <p class="more">Loading more…</p>
    {:else if feedStalled}
      <p class="more">Nothing new right now.<br /><button class="pill" onclick={retryFeed}>Try again</button></p>
    {/if}
  {/if}

  {#if !S.token && !S.registry}
    <p class="empty">Pair this phone with the player to bring in your library.<br /><button class="pill accent" onclick={openPairing}>Pair this phone</button></p>
  {/if}
</div>

<style>
  .body { flex: 1; min-height: 0; padding: 4px var(--m-pad) 24px; }
  .search { display: flex; align-items: center; gap: 10px; width: 100%; height: 48px; padding: 0 16px; border-radius: var(--r-pill); color: var(--text-3); font-size: 15px; }
  .shelf { display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; margin: 0 calc(var(--m-pad) * -1); padding: 0 var(--m-pad) 4px; scrollbar-width: none; scroll-padding: 0 var(--m-pad); }
  .shelf::-webkit-scrollbar { display: none; }
  .card { flex: none; width: 132px; display: grid; gap: 6px; text-align: left; scroll-snap-align: start; }
  .card:active { transform: scale(0.97); }
  .card strong { font-size: 14px; font-weight: 600; line-height: 1.25; }
  .card small { color: var(--text-3); font-size: 12px; margin-top: -4px; }
  .clamp { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .chips.wrap { flex-wrap: wrap; }
  .saved { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; text-align: left; }
  .copy { min-width: 0; flex: 1; display: grid; gap: 2px; }
  .copy strong { font-size: 15px; font-weight: 600; }
  .copy small { color: var(--text-3); font-size: 13px; }
  .mix-card { display: flex; align-items: center; gap: 14px; width: 100%; margin: 10px 0 6px; padding: 10px; border-radius: 18px; text-align: left; background: var(--glass-tint, rgb(255 255 255 / 0.06)); border: 1px solid var(--glass-line, rgb(255 255 255 / 0.08)); }
  .mix-card:active { transform: scale(0.985); }
  .mix-art { position: relative; flex: none; display: grid; }
  .mix-play { position: absolute; right: -6px; bottom: -6px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--accent); color: var(--accent-ink); box-shadow: 0 6px 16px rgb(0 0 0 / 0.4); }
  .mix-card .copy strong { font-size: 16px; font-weight: 700; }
  .more { padding: 14px 0 4px; color: var(--text-3); font-size: 13px; text-align: center; }
  .more .pill { margin-top: 10px; }
</style>
