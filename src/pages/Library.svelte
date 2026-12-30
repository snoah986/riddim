<script>
  import Icon from '../components/Icon.svelte';
  import MediaCard from '../components/MediaCard.svelte';
  import { api } from '../lib/api.js';
  import { art, bytes, toTrack } from '../lib/format.js';
  import { session, showWelcome } from '../lib/stores/session.svelte.js';
  import { go, toast, openMenu } from '../lib/stores/ui.svelte.js';
  import { current, player, playQueue } from '../lib/stores/player.svelte.js';
  import {
    library, loadPlaylists, loadFavoriteArtists, openCreatePlaylist, openRenamePlaylist, openDeletePlaylist,
  } from '../lib/stores/library.svelte.js';
  import { openPlaylist, openAlbum, openArtist, isAlbumId } from '../lib/nav.js';
  import { trackMenu } from '../lib/menus.js';

  const chips = [
    ['all', 'All'], ['playlists', 'Playlists'], ['albums', 'Albums'],
    ['artists', 'Artists'], ['liked', 'Liked'], ['downloads', 'Downloads'],
  ];
  const sorts = [
    ['recent', 'Recent'], ['az', 'A–Z'], ['plays', 'Most played'], ['added', 'Date added'],
  ];

  let chip = $state('all');
  let sort = $state('recent');
  let view = $state('grid');
  let sortOpen = $state(false);

  const data = $state({
    liked: { loading: true, ok: false, count: 0, thumbnail: null },
    favorites: { loading: true, tracks: [] },
    recent: { loading: true, tracks: [] },
    downloads: { loading: true, tracks: [] },
  });

  function uniqueTracks(list) {
    const seen = new Set();
    return (list || []).map(toTrack).filter((t) => t && !seen.has(t.videoId) && seen.add(t.videoId));
  }

  let loadedFor = null;
  $effect(() => {
    const key = session.phase === 'app' ? (session.authenticated ? 'auth' : 'guest') : null;
    if (!key || loadedFor === key) return;
    loadedFor = key;
    loadAll();
  });

  function loadAll() {
    loadPlaylists();
    loadFavoriteArtists();
    loadLiked();
    loadFavorites();
    loadRecent();
    loadDownloads();
  }

  async function loadLiked() {
    if (!session.authenticated) { data.liked = { loading: false, ok: false, count: 0, thumbnail: null }; return; }
    try {
      const res = await api.liked();
      const tracks = res?.tracks || [];
      data.liked = {
        loading: false, ok: true,
        count: Number(res?.count) || tracks.length,
        thumbnail: res?.thumbnail || tracks[0]?.thumbnail || null,
      };
    } catch {
      data.liked = { loading: false, ok: false, count: 0, thumbnail: null };
    }
  }

  async function loadFavorites() {
    if (!session.authenticated) { data.favorites = { loading: false, tracks: [] }; return; }
    try {
      const res = await api.libraryFavorites();
      data.favorites = { loading: false, tracks: uniqueTracks(res?.tracks) };
    } catch { data.favorites = { loading: false, tracks: [] }; }
  }

  async function loadRecent() {
    try {
      const res = await api.recentHistory();
      data.recent = { loading: false, tracks: uniqueTracks(res?.tracks) };
    } catch { data.recent = { loading: false, tracks: [] }; }
  }

  async function loadDownloads() {
    try {
      const res = await api.downloadsList();
      const tracks = (res?.tracks || []).filter((d) => d && d.videoId);
      data.downloads = { loading: false, tracks };
    } catch { data.downloads = { loading: false, tracks: [] }; }
  }

  // ---- derived card lists ----------------------------------------------------
  function sortItems(list) {
    const arr = [...list];
    if (sort === 'az') return arr.sort((a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' }));
    if (sort === 'plays') return arr.sort((a, b) => (Number(b.plays) || Number(b.count) || 0) - (Number(a.plays) || Number(a.count) || 0));
    if (sort === 'added') return arr.reverse();
    return arr;
  }

  const playlists = $derived.by(() => {
    const list = library.playlists.map((p) => ({
      kind: 'playlist', key: p.id, id: p.id,
      title: p.title || 'Untitled playlist',
      subtitle: `${p.count} ${p.count === 1 ? 'song' : 'songs'}`,
      image: p.thumbnail || null,
      owned: !!p.owned, auto: !!p.auto, count: p.count,
    }));
    return sortItems(list);
  });

  const albums = $derived.by(() => {
    const map = new Map();
    for (const t of [...data.recent.tracks, ...data.favorites.tracks]) {
      if (!t?.album) continue;
      const key = `${t.album.toLowerCase()}|${(t.artist || '').toLowerCase()}`;
      const cur = map.get(key);
      if (cur) { cur.plays += 1; if (!cur.image && t.thumbnail) cur.image = t.thumbnail; continue; }
      map.set(key, {
        kind: 'album', key, id: t.albumId || null,
        title: t.album, artist: t.artist || '',
        subtitle: t.artist || 'Album',
        image: t.thumbnail || null, plays: 1,
      });
    }
    return sortItems([...map.values()]);
  });

  const artists = $derived.by(() => {
    const map = new Map();
    const add = (name, id, thumbnail) => {
      const key = (name || '').trim().toLowerCase();
      if (!key) return;
      const cur = map.get(key);
      if (cur) {
        cur.plays += 1;
        if (!cur.image && thumbnail) cur.image = thumbnail;
        if (!cur.id && id) cur.id = id;
        return;
      }
      map.set(key, {
        kind: 'artist', key, id: id || null, name: name.trim(),
        title: name.trim(), subtitle: 'Artist', image: thumbnail || null,
        plays: 1, favorite: false,
      });
    };
    for (const a of library.favoriteArtists) {
      add(a.name, a.id, a.thumbnail);
      const cur = map.get((a.name || '').trim().toLowerCase());
      if (cur) cur.favorite = true;
    }
    for (const t of data.recent.tracks) if (t.artist) add(t.artist, t.artistId, t.thumbnail);
    const list = [...map.values()];
    const favs = list.filter((a) => a.favorite);
    const rest = sortItems(list.filter((a) => !a.favorite));
    return [...favs, ...rest];
  });

  const downloads = $derived.by(() => {
    const list = data.downloads.tracks.map((d) => {
      const track = {
        videoId: d.videoId, title: d.title || d.videoId, artist: d.artist || '',
        album: d.album || '', thumbnail: d.thumbnail || null, duration: 0, source: 'youtube',
      };
      return {
        kind: 'download', key: d.videoId, id: d.videoId,
        title: d.title || 'Saved song',
        subtitle: [d.artist, d.format, bytes(d.bytes)].filter(Boolean).join(' · '),
        image: d.thumbnail || null, track,
        savedAt: d.savedAt || '', plays: 0,
      };
    });
    return sortItems(list);
  });

  const likedVisible = $derived((chip === 'all' || chip === 'liked') && (session.authenticated || data.liked.ok));
  const likedCount = $derived(data.liked.count || library.playlists.find((p) => p.id === 'LM')?.count || 0);

  const visible = $derived.by(() => {
    if (chip === 'playlists') return playlists;
    if (chip === 'albums') return albums;
    if (chip === 'artists') return artists;
    if (chip === 'downloads') return downloads;
    if (chip === 'liked') return [];
    return [...playlists, ...albums, ...artists, ...downloads];
  });

  const busy = $derived(
    (library.playlistsLoading && !library.playlistsLoaded)
    || data.liked.loading || data.favorites.loading || data.recent.loading || data.downloads.loading,
  );

  const emptyAction = $derived.by(() => {
    if (!session.authenticated) {
      if (chip === 'downloads') return null;
      return { label: 'Connect YouTube', icon: 'link', run: showWelcome };
    }
    if (chip === 'playlists' || chip === 'all') return { label: 'New playlist', icon: 'plus', run: () => openCreatePlaylist() };
    return null;
  });

  const emptyMessage = $derived.by(() => {
    if (chip === 'playlists') return session.authenticated ? 'No playlists yet. Create one to start collecting songs.' : 'Connect YouTube to see your playlists.';
    if (chip === 'albums') return 'Albums from your liked songs and listening history show up here.';
    if (chip === 'artists') return 'Favourite artists and artists from your listening history show up here.';
    if (chip === 'liked') return session.authenticated ? 'No Liked songs yet. Press L while a song plays to like it.' : 'Connect YouTube to see your Liked songs.';
    if (chip === 'downloads') return 'Nothing saved on this PC yet. Songs save automatically as you play them.';
    return 'Your library is empty. Search for something and start listening.';
  });

  // ---- actions -----------------------------------------------------------------
  function openItem(item) {
    if (item.kind === 'playlist') openPlaylist(item.id);
    else if (item.kind === 'album') openAlbum({ id: item.id, title: item.title, artist: item.artist });
    else if (item.kind === 'artist') openArtist({ id: item.id, name: item.name });
    else playItem(item);
  }

  async function playItem(item) {
    try {
      if (item.kind === 'download') { playQueue([item.track], 0); return; }
      if (item.kind === 'playlist') {
        const res = item.id === 'LM' ? await api.liked() : await api.playlist(item.id);
        const tracks = uniqueTracks(res?.tracks);
        if (!tracks.length) { toast('Nothing to play in there yet.'); return; }
        playQueue(tracks, 0);
        return;
      }
      if (item.kind === 'album') {
        const res = isAlbumId(item.id) ? await api.album(item.id) : await api.albumResolve(item.title, item.artist);
        const tracks = uniqueTracks(res?.tracks);
        if (!tracks.length) { toast('Nothing to play in there yet.'); return; }
        playQueue(tracks, 0);
        return;
      }
      if (item.kind === 'artist') {
        const res = /^UC[A-Za-z0-9_-]{8,}$/.test(item.id || '') ? await api.artist(item.id) : await api.artistResolve(item.name);
        const tracks = uniqueTracks(res?.songs);
        if (!tracks.length) { toast('Nothing to play for that artist yet.'); return; }
        playQueue(tracks, 0);
      }
    } catch (err) {
      toast(err?.message || 'Couldn’t play that right now.');
    }
  }

  function cardMenu(item) {
    if (item.kind === 'download') return trackMenu(item.track);
    if (item.kind === 'playlist') {
      return [
        { label: 'Open', icon: 'play', run: () => openPlaylist(item.id) },
        { label: 'Play', icon: 'play', run: () => playItem(item) },
        item.owned && !item.auto && { divider: true },
        item.owned && !item.auto && { label: 'Rename…', icon: 'edit', run: () => openRenamePlaylist(item) },
        item.owned && !item.auto && { label: 'Delete…', icon: 'trash', run: () => openDeletePlaylist(item) },
      ].filter(Boolean);
    }
    if (item.kind === 'album') {
      return [
        { label: 'Open album', icon: 'album', run: () => openItem(item) },
        { label: 'Play', icon: 'play', run: () => playItem(item) },
        item.artist && { label: 'Go to artist', icon: 'user', run: () => openArtist({ name: item.artist }) },
      ].filter(Boolean);
    }
    if (item.kind === 'artist') {
      return [
        { label: 'Open artist', icon: 'user', run: () => openItem(item) },
        { label: 'Play top songs', icon: 'play', run: () => playItem(item) },
      ];
    }
    return [];
  }

  function likedMenu() {
    return [
      { label: 'Open liked songs', icon: 'heart', run: () => openPlaylist('LM') },
      { label: 'Play', icon: 'play', run: () => playItem({ kind: 'playlist', id: 'LM' }) },
    ];
  }
  function pickSort(id) { sort = id; sortOpen = false; }
</script>

<svelte:window onclick={() => (sortOpen = false)} />

<div class="page cols">
  <header class="top">
    <h1 class="display">Library</h1>
    <div class="tools">
      <div class="sortwrap">
        <button class="btn-pill btn-glass sm" onclick={(e) => { e.stopPropagation(); sortOpen = !sortOpen; }} aria-haspopup="menu" aria-expanded={sortOpen}>
          <Icon name="rows" size={16} />
          <span>Sort: {sorts.find(([id]) => id === sort)?.[1] || 'Recent'}</span>
          <Icon name="chevronDown" size={15} />
        </button>
        {#if sortOpen}
          <div class="sortmenu glass" role="menu" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => { if (e.key === 'Escape') sortOpen = false; }}>
            {#each sorts as [id, label] (id)}
              <button role="menuitem" class:active={sort === id} onclick={() => pickSort(id)}>
                <span>{label}</span>
                {#if sort === id}<Icon name="check" size={15} />{/if}
              </button>
            {/each}
          </div>
        {/if}
      </div>
      <div class="viewseg" role="group" aria-label="View">
        <button class:sel={view === 'grid'} onclick={() => (view = 'grid')} aria-label="Grid view" title="Grid view"><Icon name="grid" size={16} /></button>
        <button class:sel={view === 'list'} onclick={() => (view = 'list')} aria-label="List view" title="List view"><Icon name="rows" size={16} /></button>
      </div>
    </div>
  </header>

  <div class="chips" role="tablist" aria-label="Library filters">
    {#each chips as [id, label] (id)}
      <button role="tab" class="chip" class:sel={chip === id} aria-selected={chip === id} onclick={() => (chip = id)}>{label}</button>
    {/each}
  </div>

  {#if busy && !likedVisible && !visible.length}
    <div class="grid">
      {#each Array(8) as _, i (i)}<div class="skeleton skcard" aria-hidden="true"></div>{/each}
    </div>
  {:else if !visible.length && !likedVisible}
    <div class="empty glass">
      <Icon name={chip === 'downloads' ? 'download' : chip === 'artists' ? 'user' : chip === 'liked' ? 'heart' : 'library'} size={28} />
      <p>{emptyMessage}</p>
      {#if emptyAction}
        <button class="btn-pill btn-accent sm" onclick={emptyAction.run}><Icon name={emptyAction.icon} size={17} />{emptyAction.label}</button>
      {/if}
    </div>
  {:else if view === 'grid'}
    <div class="grid">
      {#if likedVisible}
        <button class="liked-card" onclick={() => openPlaylist('LM')} oncontextmenu={(e) => openMenu(e, likedMenu())}
                onkeydown={(e) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) openMenu(e, likedMenu()); }}>
          <div class="liked-art"><Icon name="heart" fill size={40} /></div>
          <div class="text">
            <span class="t ellipsis">Liked songs</span>
            <span class="s ellipsis">{likedCount} {likedCount === 1 ? 'song' : 'songs'}</span>
          </div>
        </button>
      {/if}
      {#each visible as item (item.kind + ':' + item.key)}
        <MediaCard
          title={item.title} subtitle={item.subtitle} image={item.image}
          round={item.kind === 'artist'}
          playing={item.kind === 'download' && current()?.videoId === item.track.videoId && player.playing}
          onopen={() => openItem(item)}
          onplay={item.kind === 'download' ? () => playQueue([item.track], 0) : () => playItem(item)}
          track={item.kind === 'download' ? item.track : null}
          onartist={item.kind === 'download' && item.track?.artist ? () => openArtist({ id: item.track.artistId, name: item.track.artist }) : item.kind === 'album' && item.artist ? () => openArtist({ name: item.artist }) : null}
          menu={() => cardMenu(item)} />
      {/each}
    </div>
  {:else}
    <div class="rows">
      {#if likedVisible}
        <button class="lrow" onclick={() => openPlaylist('LM')} oncontextmenu={(e) => openMenu(e, likedMenu())}>
          <span class="l-art liked-art"><Icon name="heart" fill size={20} /></span>
          <span class="l-meta"><span class="t ellipsis">Liked songs</span><span class="s ellipsis">{likedCount} {likedCount === 1 ? 'song' : 'songs'}</span></span>
        </button>
      {/if}
      {#each visible as item (item.kind + ':' + item.key)}
        <button class="lrow" onclick={() => openItem(item)} ondblclick={() => playItem(item)}
                oncontextmenu={(e) => openMenu(e, cardMenu(item))}
                onkeydown={(e) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) openMenu(e, cardMenu(item)); }}>
          {#if item.image}
            <img class="l-art" class:round={item.kind === 'artist'} src={art(item.image, 96)} alt="" loading="lazy" />
          {:else}
            <span class="l-art ph"><Icon name={item.kind === 'artist' ? 'user' : item.kind === 'download' ? 'download' : 'music'} size={18} /></span>
          {/if}
          <span class="l-meta">
            <span class="t ellipsis">{item.title}</span>
            <span class="s ellipsis">{item.subtitle}</span>
          </span>
          <span class="l-kind">{item.kind === 'download' ? '' : item.kind}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s5); align-content: start; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); flex-wrap: wrap; }
  h1 { margin: var(--s2) 0 0; font-size: var(--fs-h1); }
  .tools { display: flex; align-items: center; gap: var(--s3); }
  .btn-pill.sm { height: 38px; padding: 0 var(--s4); font-size: 13.5px; }
  .sortwrap { position: relative; }
  .sortmenu {
    position: absolute; right: 0; top: calc(100% + 8px); z-index: 30;
    min-width: 190px; padding: 6px; border-radius: 16px;
    background-color: rgb(18 18 20 / 0.94); box-shadow: var(--shadow-float);
    display: grid; gap: 1px;
    animation: pop 180ms var(--ease-out);
  }
  @keyframes pop { from { opacity: 0; transform: translateY(-4px) scale(0.97); } }
  .sortmenu button {
    display: flex; align-items: center; justify-content: space-between; gap: var(--s3);
    height: 36px; padding: 0 var(--s3); border-radius: 10px;
    color: var(--text-2); font-size: 13.5px; text-align: left;
  }
  .sortmenu button:hover, .sortmenu button.active { background: rgb(255 255 255 / 0.09); color: var(--text-1); }
  .viewseg { display: flex; gap: 2px; padding: 3px; border-radius: var(--r-pill); background: rgb(255 255 255 / 0.07); border: 1px solid var(--glass-line); }
  .viewseg button { width: 34px; height: 30px; border-radius: var(--r-pill); display: grid; place-items: center; color: var(--text-3); }
  .viewseg button:hover { color: var(--text-1); }
  .viewseg button.sel { background: var(--accent); color: var(--accent-ink); }

  .chips { display: flex; flex-wrap: wrap; gap: var(--s2); }
  .chip {
    height: 36px; padding: 0 var(--s4); border-radius: var(--r-pill);
    background: rgb(255 255 255 / 0.08); border: 1px solid var(--glass-line);
    font-weight: 600; font-size: 13.5px; color: var(--text-2);
    transition: background var(--t-fast), color var(--t-fast);
  }
  .chip:hover { background: rgb(255 255 255 / 0.13); color: var(--text-1); }
  .chip.sel { background: var(--text-1); color: #050506; border-color: transparent; }

  .grid { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: var(--s5) var(--s4); }
  .skcard { aspect-ratio: 1; border-radius: var(--r-card); }
  .liked-card {
    display: grid; gap: var(--s2); text-align: left; min-width: 0; border-radius: var(--r-card);
  }
  .liked-art {
    aspect-ratio: 1; border-radius: var(--r-card);
    display: grid; place-items: center;
    background:
      radial-gradient(120% 120% at 15% 10%, rgb(var(--accent-rgb) / 0.55), transparent 70%),
      linear-gradient(140deg, rgb(var(--accent-rgb) / 0.9), rgb(var(--accent-rgb) / 0.28));
    color: var(--accent-ink);
    border: 1px solid rgb(var(--accent-rgb) / 0.35);
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.25);
    transition: transform var(--t-page) var(--ease-spring), box-shadow var(--t-page) var(--ease-out);
  }
  .liked-card:hover .liked-art {
    transform: translateY(-4px);
    box-shadow: 0 18px 40px rgb(0 0 0 / 0.5), 0 10px 46px rgb(var(--accent-rgb) / 0.34);
  }
  .text { display: grid; min-width: 0; gap: 1px; }
  .t { font-weight: 600; font-size: 14px; }
  .s { font-size: 13px; color: var(--text-2); }

  .rows { display: grid; gap: 2px; }
  .lrow {
    display: flex; align-items: center; gap: var(--s3);
    padding: 6px var(--s3); border-radius: var(--r-row);
    text-align: left; min-width: 0; transition: background var(--t-fast);
  }
  .lrow:hover, .lrow:focus-visible { background: rgb(255 255 255 / 0.07); }
  .l-art { flex: none; width: 46px; height: 46px; border-radius: 10px; object-fit: cover; overflow: hidden; }
  .l-art.round { border-radius: 50%; }
  span.l-art { display: grid; place-items: center; }
  span.liked-art { color: var(--accent-ink); background: linear-gradient(140deg, rgb(var(--accent-rgb) / 0.9), rgb(var(--accent-rgb) / 0.28)); }
  .l-art.ph { background: rgb(255 255 255 / 0.06); color: var(--text-3); }
  .l-meta { display: grid; min-width: 0; flex: 1; }
  .l-kind { flex: none; color: var(--text-3); font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600; }

  .empty { display: grid; justify-items: center; gap: var(--s3); padding: var(--s10) var(--s6); border-radius: 28px; color: var(--text-2); text-align: center; background-color: rgb(255 255 255 / 0.03); }
  .empty p { margin: 0; max-width: 52ch; }
</style>
