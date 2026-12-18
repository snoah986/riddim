<script>
  // Home: greeting, search shortcut, quick picks from Liked (or the first
  // playlist), moods, your playlists and songs saved on this phone. Paints
  // from the phone's cache at once, then refreshes from the player.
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

  // Load on open, and again once the phone pairs.
  $effect(() => { S.token; load(); });

  async function load() {
    const cached = await cacheGet('playlists');
    if (Array.isArray(cached)) items = cached;
    saved = (await idbAll('tracks').catch(() => [])).slice(-6).reverse().map(({ blob, ...rest }) => rest);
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
  <div><small>{hello}</small><h1>Riddim</h1></div>
  <div class="m-actions"><button class="round" onclick={() => (S.drawer = 'wrapped')} aria-label="Your Wrapped"><Icon name="wrapped" size={20} /></button><button class="round" onclick={openPairing} aria-label="Pairing code"><Icon name="qr" size={20} /></button></div>
</header>
<div class="m-scroll body">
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
  .copy { min-width: 0; display: grid; gap: 2px; }
  .copy strong { font-size: 15px; font-weight: 600; }
  .copy small { color: var(--text-3); font-size: 13px; }
</style>
