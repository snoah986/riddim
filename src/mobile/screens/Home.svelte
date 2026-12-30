<script>
  // Home: greeting, search shortcut, quick picks from Liked (or the first
  // playlist), "Jump back in", Combine artists, moods, your playlists, songs
  // saved on this phone, then the endless feed (mixes, YouTube Music shelves,
  // songs) as you scroll. Paints from the phone's cache at once, then
  // refreshes from the player.
  import { onMount, untrack } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import MixTile from '../components/MixTile.svelte';
  import ArtistMixer from '../components/ArtistMixer.svelte';
  import { F, resetFeed, loadMoreFeed, retryFeed, playMix, playTracks, forgetBlend, jumpBackIn } from '../lib/feed.svelte.js';
  import { greeting } from '../../lib/format.js';
  import { S, request, showScreen, openPairing, playList, playSavedTrack, cacheGet, cachePut, idbAll, useCloud, standalone, accountActive, nowTrack, isPlaying, togglePlayback, isOffline, openArtist, openAlbum, openPlayer } from '../lib/app.svelte.js';
  import { openPlaylist, localSummaries, localPlaylists } from '../lib/library.svelte.js';
  import { runSearch } from '../lib/search.svelte.js';

  const MOODS = ['Chill', 'Workout', 'Party', 'Focus', 'Late night', 'Throwbacks'];
  let items = $state([]);
  let picks = $state([]);
  let saved = $state([]);
  let jump = $state({ playlists: [], tracks: [] });
  let sentinel = $state();
  let atBottom = false;
  const hello = greeting();
  const track = $derived(nowTrack());
  const playing = $derived(isPlaying());
  function heroMood() {
    const h = new Date().getHours();
    return h < 5 ? 'Late one? Something calm to wind down.'
      : h < 12 ? 'Good morning. Start with something upbeat.'
      : h < 18 ? 'Good afternoon. Pick up where you left off.'
      : 'Good evening. Ease into the night.';
  }

  // Load on open, and again once the phone pairs (the feed starts over).
  let feedFor;
  $effect(() => {
    const token = S.token;
    const account = S.account?.token || '';
    const registry = S.registry;
    untrack(() => {
      load();
      const key = `${token || ''}|${account}|${registry ? 1 : 0}`;
      if (feedFor !== key) { feedFor = key; resetFeed(); if (atBottom) more(); }
    });
  });

  async function more() {
    // Keep loading while the bottom is still on screen.
    while (atBottom && await loadMoreFeed()) await new Promise((r) => requestAnimationFrame(r));
  }

  onMount(() => {
    if (!sentinel || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      atBottom = entries.some((e) => e.isIntersecting);
      if (atBottom) more();
    }, { rootMargin: '0px 0px 900px 0px' });
    io.observe(sentinel);
    return () => io.disconnect();
  });

  function playSong(list, track) {
    const i = list.findIndex((t) => (t.videoId || t.id) === (track.videoId || track.id));
    playTracks(list, Math.max(0, i));
  }
  const songsOf = (items) => items.filter((x) => x.type === 'song').map((x) => ({ ...x, artist: x.artist || x.subtitle }));
  function openCard(item, items) {
    if (item.type === 'song') playSong(songsOf(items), item);
    else if (item.type === 'playlist') openPlaylist(item.id, item.title);
    else if (item.type === 'artist') openArtist({ id: item.id, name: item.title, thumbnail: item.thumbnail });
    else if (item.type === 'album') openAlbum({ id: item.id, title: item.title, artist: item.subtitle || '', thumbnail: item.thumbnail });
    else { showScreen('search'); runSearch(item.title); }
  }
  function goArtist(track) {
    const id = track.artistId || track.artist_id || '';
    const name = track.artist || track.subtitle || '';
    if (name) openArtist({ id, name, thumbnail: track.thumbnail });
  }

  async function load() {
    const cached = await cacheGet('playlists');
    if (Array.isArray(cached) && !useCloud()) items = cached;
    saved = (await idbAll('tracks').catch(() => [])).slice(-6).reverse().map(({ blob, ...rest }) => rest);
    if (accountActive()) {
      // Direct YouTube account: playlists, Liked Music and history come from
      // the account. Offline, the last saved list and the phone's own
      // playlists show instead.
      const known = Array.isArray(cached) ? cached : [];
      items = [...known, ...localSummaries()];
      const cachedLiked = await cacheGet('playlist:LM');
      if (cachedLiked?.tracks?.length) picks = cachedLiked.tracks.slice(0, 12);
      jumpBackIn().then((value) => { jump = value; }).catch(() => {});
      if (navigator.onLine === false) return;
      try {
        const data = await request('/api/playlists');
        const list = Array.isArray(data) ? data : (data.playlists || []);
        items = [...list, ...localSummaries()];
        await cachePut('playlists', list);
        const liked = list.find((item) => item.id === 'LM');
        if (liked) {
          const cachedDetail = await cacheGet('playlist:LM');
          if (cachedDetail?.tracks?.length) picks = cachedDetail.tracks.slice(0, 12);
          const detail = await request('/api/playlist/LM').catch(() => null);
          const tracks = (detail && detail.tracks) || [];
          if (tracks.length) {
            picks = tracks.slice(0, 12);
            await cachePut('playlist:LM', { id: 'LM', title: detail.title || 'Liked Music', tracks });
          }
        }
      } catch { items = [...known, ...localSummaries()]; /* keep what is on this phone */ }
      return;
    }
    if (useCloud() || !S.token) {
      // No computer: playlists and history live on this phone.
      items = localSummaries();
      const first = localPlaylists().find((pl) => pl.tracks && pl.tracks.length);
      picks = first ? first.tracks.slice(0, 12) : [];
      jumpBackIn().then((value) => { jump = value; }).catch(() => {});
      return;
    }
    if (S.token) jumpBackIn().then((value) => { jump = value; }).catch(() => {});
    try {
      const data = await request('/api/playlists');
      const list = Array.isArray(data) ? data : (data.playlists || []);
      await cachePut('playlists', list);
      items = list;
      const liked = list.find((item) => item.id === 'LM') || list[0];
      if (!liked) return;
      const cachedDetail = await cacheGet('playlist:' + liked.id);
      if (cachedDetail?.tracks?.length) picks = cachedDetail.tracks;
      const detail = await request('/api/playlist/' + encodeURIComponent(liked.id)).catch(() => null);
      if (detail?.tracks?.length) { picks = detail.tracks; await cachePut('playlist:' + liked.id, { id: liked.id, title: detail.title || liked.title, tracks: detail.tracks }); }
    } catch { /* the home screen stays usable with what is cached */ }
  }

  function mood(name) { showScreen('search'); runSearch(name); }
</script>

<header class="m-head">
  <div><h1>{hello}</h1></div>
  <div class="m-actions"><button class="round" onclick={openPairing} aria-label="Connect YouTube account"><Icon name="user" size={20} /></button></div>
</header>
<div class="m-scroll body">
  {#if track && (track.videoId || track.id)}
    <section class="hero glass playing" aria-label="Now playing">
      <button class="hero-art" onclick={openPlayer} aria-label="Open the player"><Cover src={track.thumbnail} size={68} radius={16} /></button>
      <div class="hero-copy">
        <span class="kind">{playing ? 'Playing now' : 'Continue where you left off'}</span>
        <button class="hero-title ellipsis" onclick={openPlayer} title={track.title}>{track.title || 'Untitled'}</button>
        {#if track.artist}<button class="hero-artist ellipsis" onclick={() => goArtist(track)} title="Go to {track.artist}">{track.artist}</button>{/if}
      </div>
      <button class="hero-play" onclick={togglePlayback} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} size={23} /></button>
    </section>
  {:else}
    <section class="hero glass">
      <div class="hero-copy">
        <span class="kind">For you, right now</span>
        <strong>{heroMood()}</strong>
        <small>Search for a song, or pick a shelf below.</small>
      </div>
      <button class="hero-play" onclick={() => showScreen('search')} aria-label="Search"><Icon name="search" size={21} /></button>
    </section>
  {/if}

  <button class="search glass" onclick={() => showScreen('search')}><Icon name="search" size={19} /><span>Songs, artists, moods</span></button>

  {#if isOffline()}
    <p class="offline glass"><i></i><span>You’re offline. Saved songs and playlists on this phone still work.</span></p>
  {/if}

  {#if standalone() && !S.account}
    <button class="connect glass" onclick={openPairing}>
      <span class="ring"><Icon name="user" size={18} /></span>
      <span class="who"><strong>Connect YouTube</strong><small>See your playlists, Likes and recommendations</small></span>
      <Icon name="forward" size={16} />
    </button>
  {/if}

  {#if picks.length}
    <h2 class="section-title">Quick picks</h2>
    <div class="shelf">
      {#each picks.slice(0, 12) as track, i (track.videoId || track.id)}
        <div class="card">
          <button class="card-play" onclick={() => playList(picks, i)} aria-label="Play {track.title || 'Song'}"><Cover src={track.thumbnail} size={132} radius={18} /><strong class="clamp">{track.title || 'Song'}</strong></button>
          {#if track.artist}<button class="card-artist ellipsis" onclick={() => goArtist(track)} title="Go to {track.artist}">{track.artist}</button>{/if}
        </div>
      {/each}
    </div>
  {/if}

  {#if jump.playlists.length || jump.tracks.length}
    <h2 class="section-title">Jump back in</h2>
    <div class="shelf">
      {#each jump.playlists as item (item.id)}
        <button class="card" onclick={() => openPlaylist(item.id, item.title)}><Cover src={item.thumbnail} size={132} radius={18} /><strong class="clamp">{item.title}</strong><small class="ellipsis">Playlist</small></button>
      {/each}
      {#each jump.tracks as track, i (track.videoId)}
        <div class="card">
          <button class="card-play" onclick={() => playTracks(jump.tracks, i)} aria-label="Play {track.title}"><Cover src={track.thumbnail} size={132} radius={18} /><strong class="clamp">{track.title}</strong></button>
          {#if track.artist}<button class="card-artist ellipsis" onclick={() => goArtist(track)} title="Go to {track.artist}">{track.artist}</button>{/if}
        </div>
      {/each}
    </div>
  {/if}

  <ArtistMixer />

  {#if F.blends.length}
    <h2 class="section-title">Your blends</h2>
    <div class="shelf">
      {#each F.blends as card (card.id)}
        <span class="blend"><MixTile {card} busy={F.busy === card.id} onplay={() => playMix(card)} /><button class="forget" onclick={() => forgetBlend(card.id)} aria-label="Remove {card.title}"><Icon name="close" size={12} /></button></span>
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
      <div class="saved">
        <button class="saved-play" onclick={() => playSavedTrack(track.id)} aria-label="Play {track.title || 'Song'}">
          <Cover src={track.art || track.thumbnail} size={48} />
          <span class="copy"><strong class="ellipsis">{track.title || 'Song'}</strong></span>
        </button>
        {#if track.artist}<button class="artist-link ellipsis" onclick={() => openArtist({ id: track.artistId, name: track.artist, thumbnail: track.thumbnail })} title="Go to {track.artist}">{track.artist} · on this phone</button>{/if}
      </div>
    {/each}
  {/if}
  {#each F.sections as section (section.id)}
    <h2 class="section-title">{section.title}</h2>
    <div class="shelf">
      {#if section.kind === 'mixes'}
        {#each section.items as card (card.id)}<MixTile {card} busy={F.busy === card.id} onplay={() => playMix(card)} />{/each}
      {:else if section.kind === 'tracks'}
        {#each section.items as track (track.videoId || track.id)}
          <div class="card">
            <button class="card-play" onclick={() => playSong(section.items, track)} aria-label="Play {track.title}"><Cover src={track.thumbnail} size={132} radius={18} /><strong class="clamp">{track.title}</strong></button>
            {#if track.artist}<button class="card-artist ellipsis" onclick={() => goArtist(track)} title="Go to {track.artist}">{track.artist}</button>{/if}
          </div>
        {/each}
      {:else}
        {#each section.items as item (item.type + ':' + item.id)}
          <div class="card" class:artist={item.type === 'artist'}>
            <button class="card-play" onclick={() => openCard(item, section.items)} aria-label="Open {item.title}"><Cover src={item.thumbnail} size={132} radius={item.type === 'artist' ? 66 : 18} icon={item.type === 'artist' ? 'user' : 'music'} /><strong class="clamp">{item.title}</strong></button>
            {#if item.type === 'album' && item.subtitle}
              <button class="card-artist ellipsis" onclick={() => openArtist({ name: item.subtitle })} title="Go to {item.subtitle}">{item.subtitle}</button>
            {:else if item.subtitle}
              <small class="ellipsis">{item.subtitle}</small>
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  {/each}

  <div class="tail" bind:this={sentinel}>
    {#if F.loading}
      <div class="loading"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>
    {:else if F.failed}
      <p class="empty">Couldn’t load more.<br /><button class="pill" onclick={retryFeed}>Try again</button></p>
    {:else if (S.token || S.registry) && !F.hasMore && F.sections.length}
      <p class="empty">That’s everything for now.</p>
    {/if}
  </div>

  {#if !S.token && !S.registry}
    <p class="empty">Pair this phone with the player to bring in your library.<br /><button class="pill accent" onclick={openPairing}>Pair this phone</button></p>
  {/if}
</div>

<style>
  .body { flex: 1; min-height: 0; padding: 4px var(--m-pad) 24px; }
  .hero { display: flex; align-items: center; gap: 14px; padding: 14px; margin-bottom: 12px; border-radius: var(--r-panel); background-color: rgb(255 255 255 / 0.04); box-shadow: var(--shadow-float); }
  .hero-copy { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .hero .kind { font-size: 11px; font-weight: 650; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
  .hero-art { flex: none; border-radius: 16px; }
  .hero-title { display: block; max-width: 100%; text-align: left; font-size: 18px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.2; font-variation-settings: var(--display); color: var(--text-1); }
  .hero-artist { display: block; max-width: 100%; text-align: left; font-size: 13px; color: var(--text-2); padding: 2px 0; }
  .hero-title:hover, .hero-artist:hover { text-decoration: underline; text-underline-offset: 2px; }
  .hero-artist:hover { color: var(--accent); }
  .hero strong { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.2; font-variation-settings: var(--display); }
  .hero small { font-size: 13px; color: var(--text-2); }
  .hero-play { flex: none; display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; background: var(--accent); color: var(--accent-ink); box-shadow: 0 10px 28px -8px rgb(var(--accent-rgb) / 0.55); transition: transform var(--t-fast) var(--ease-out); }
  .hero-play:active { transform: scale(0.93); }
  .offline { display: flex; align-items: center; gap: 10px; width: 100%; margin-top: 10px; padding: 10px 14px; border-radius: 16px; color: var(--text-2); font-size: 13px; line-height: 1.4; text-align: left; }
  .offline i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #ffb454; }
  .search { display: flex; align-items: center; gap: 10px; width: 100%; height: 48px; padding: 0 16px; border-radius: var(--r-pill); color: var(--text-3); font-size: 15px; }
  .connect { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 60px; margin-top: 10px; padding: 8px 14px; border-radius: 20px; text-align: left; color: var(--text-3); }
  .connect .ring { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; flex: none; background: rgb(var(--accent-rgb) / 0.16); color: var(--accent); }
  .connect .who { flex: 1; min-width: 0; display: grid; gap: 1px; }
  .connect strong { color: var(--text-1); font-size: 15px; font-weight: 650; }
  .connect small { color: var(--text-3); font-size: 12.5px; }
  .shelf { display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; margin: 0 calc(var(--m-pad) * -1); padding: 0 var(--m-pad) 4px; scrollbar-width: none; scroll-padding: 0 var(--m-pad); }
  .shelf::-webkit-scrollbar { display: none; }
  .card { flex: none; width: 132px; display: grid; gap: 2px; text-align: left; scroll-snap-align: start; align-content: start; }
  .card-play { display: grid; gap: 6px; text-align: left; width: 100%; }
  .card-play:active { transform: scale(0.97); }
  .card-artist { color: var(--text-3); font-size: 12px; line-height: 1.3; text-align: left; padding: 2px 0; max-width: 100%; }
  .card-artist:hover { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
  .card strong { font-size: 14px; font-weight: 600; line-height: 1.25; }
  .card small { color: var(--text-3); font-size: 12px; }
  .clamp { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .chips.wrap { flex-wrap: wrap; }
  .saved { display: grid; grid-template-columns: 1fr; gap: 0; width: 100%; min-height: 64px; text-align: left; align-content: center; }
  .saved-play { display: flex; align-items: center; gap: 12px; text-align: left; width: 100%; min-height: 56px; }
  .saved .artist-link { padding-left: 60px; color: var(--text-3); font-size: 13px; text-align: left; max-width: 100%; }
  .saved .artist-link:hover { color: var(--accent); text-decoration: underline; }
  .copy { min-width: 0; display: grid; gap: 2px; }
  .copy strong { font-size: 15px; font-weight: 600; }
  .copy small { color: var(--text-3); font-size: 13px; }
  .card.artist strong, .card.artist small { text-align: center; }
  .blend { position: relative; flex: none; scroll-snap-align: start; }
  .forget { position: absolute; top: 6px; right: 6px; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: rgb(0 0 0 / 0.5); color: #fff; }
  .tail { min-height: 24px; }
  .loading { display: flex; justify-content: center; gap: 6px; padding: 22px 0; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-3); animation: pulse 900ms ease-in-out infinite; }
  .dot:nth-child(2) { animation-delay: 150ms; }
  .dot:nth-child(3) { animation-delay: 300ms; }
  @keyframes pulse { 50% { opacity: 0.25; transform: scale(0.7); } }
</style>
