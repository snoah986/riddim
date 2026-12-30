<script>
  import Icon from '../components/Icon.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import { search, setTab, setQuery, setSource } from '../lib/stores/search.svelte.js';
  import { session, showWelcome } from '../lib/stores/session.svelte.js';
  import { playQueue, playTrack } from '../lib/stores/player.svelte.js';
  import { toast, openMenu } from '../lib/stores/ui.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { art, toTrack } from '../lib/format.js';
  import { openAlbum, openArtist, openPlaylist } from '../lib/nav.js';

  const tabs = [['all', 'All'], ['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists']];
  const sources = [['youtube', 'YouTube'], ['soundcloud', 'SoundCloud']];

  const yt = $derived(search.shown === 'youtube');
  const r = $derived(yt ? search.results : null);
  const songs = $derived(yt ? (r?.songs || []) : (search.soundcloud?.songs || []));
  const top = $derived(r?.top);
  const topTrack = $derived(top?.type === 'song' ? toTrack(top) : null);

  function playFrom(list, i) { playQueue(list, i); }
  function openItem(item) {
    if (!item) return;
    if (item.type === 'album') openAlbum({ id: item.id, title: item.title, artist: item.artist });
    else if (item.type === 'artist') openArtist({ id: item.id, name: item.title });
    else if (item.type === 'playlist') openPlaylist(item.id);
    else if (item.type === 'song') { const t = toTrack(item); if (t) playTrack(t); }
    else toast('That item can’t be opened yet.');
  }
</script>

{#snippet sourceSwitch()}
  <div class="source glass" role="radiogroup" aria-label="Search on">
    {#each sources as [id, label] (id)}
      <button role="radio" class:sel={search.source === id} aria-checked={search.source === id}
              onclick={() => setSource(id)}>{label}</button>
    {/each}
  </div>
{/snippet}

<div class="page cols">
  {#if !search.query.trim()}
    <div class="head">
      <h1 class="display">Search</h1>
      {@render sourceSwitch()}
    </div>
    {#if search.recent.length}
      <h3>Recent searches</h3>
      <div class="chips">
        {#each search.recent as q (q)}
          <button class="chip" onclick={() => setQuery(q, { immediate: true })}>{q}</button>
        {/each}
      </div>
    {:else}
      <p class="muted">Type in the search bar above. Results appear as you type.</p>
    {/if}
  {:else}
    <div class="bar">
      {@render sourceSwitch()}
      {#if search.source === 'youtube'}
        <div class="tabs" role="tablist">
          {#each tabs as [id, label] (id)}
            <button role="tab" class="chip" class:sel={search.tab === id} aria-selected={search.tab === id} onclick={() => setTab(id)}>{label}</button>
          {/each}
        </div>
      {/if}
    </div>

    {#if search.note}
      <p class="note">{search.note}</p>
    {/if}

    {#if !session.authenticated && yt && search.source === 'youtube'}
      <div class="banner glass">
        <span>You’re searching YouTube signed out. Connect YouTube to use your own playlists and likes.</span>
        <button class="btn-pill btn-accent" onclick={showWelcome}>Connect</button>
      </div>
    {/if}

    {#if search.error}
      <p class="muted">{search.error}</p>
    {:else if search.loading && !songs.length}
      <div class="sk-wrap">{#each Array(6) as _}<div class="skeleton sk"></div>{/each}</div>
    {:else}
      {#if yt && search.tab === 'all' && top}
        <div class="top-grid">
          <div class="top glass" role="button" tabindex="0"
               onclick={() => (topTrack ? playTrack(topTrack) : openItem(top))}
               onkeydown={(e) => e.key === 'Enter' && (topTrack ? playTrack(topTrack) : openItem(top))}
               oncontextmenu={(e) => topTrack && openMenu(e, trackMenu(topTrack))}>
            <img class:round={top.type === 'artist'} src={art(top.thumbnail, 320)} alt="" />
            <div class="top-meta">
              <span class="kind">Top result · {top.type}</span>
              <strong class="display ellipsis">{top.title}</strong>
              {#if top.artist && top.type !== 'artist'}<button class="muted link-btn ellipsis" onclick={(e) => { e.stopPropagation(); openArtist({ id: top.artistId, name: top.artist }); }} title="Go to {top.artist}">{top.artist}</button>{/if}
            </div>
            <span class="bigplay"><Icon name="play" size={22} /></span>
          </div>
          <div class="list">
            {#each songs.slice(0, 4) as t, i (t.videoId)}
              <TrackRow track={t} compact showAlbum={false} onplay={() => playFrom(songs, i)} />
            {/each}
          </div>
        </div>
      {/if}

      {#if !yt || search.tab === 'all' || search.tab === 'songs'}
        {@const list = yt && search.tab === 'all' && top ? songs.slice(4) : songs}
        {#if list.length}
          {#if yt && search.tab === 'all'}<h3>Songs</h3>{/if}
          <div class="rows">
            {#each list as t, i (t.videoId + i)}
              <TrackRow track={t} onplay={() => playFrom(list, i)} />
            {/each}
          </div>
        {/if}
      {/if}

      {#each [['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists']] as [kind, label] (kind)}
        {#if yt && (search.tab === 'all' || search.tab === kind) && r?.[kind]?.length}
          <h3>{label}</h3>
          <div class="cards" class:wrap={search.tab === kind}>
            {#each r[kind] as item (item.id)}
              <div class="card" role="button" tabindex="0" onclick={() => openItem(item)}
                   onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openItem(item); } }}>
                <div class="art" class:round={kind === 'artists'}>
                  <img src={art(item.thumbnail, 320)} alt="" loading="lazy" />
                </div>
                <span class="ellipsis t">{item.title}</span>
                {#if item.artist && kind !== 'artists'}
                  <button class="ellipsis s link-btn" onclick={(e) => { e.stopPropagation(); openArtist({ id: item.artistId, name: item.artist }); }} title="Go to {item.artist}">{item.artist}</button>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      {/each}

      {#if !search.loading && !songs.length && !(r && (r.albums.length || r.artists.length || r.playlists.length))}
        <div class="noresults">
          <p class="muted">No results for “{search.query}”. Check the spelling or try fewer words.</p>
          <button class="btn-pill btn-glass" onclick={() => { setQuery(''); document.querySelector('[data-search-input]')?.focus(); }}>Clear search</button>
        </div>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s4); align-content: start; }
  h1 { font-size: var(--fs-h1); margin: var(--s4) 0 var(--s2); }
  h3 { margin: var(--s6) 0 0; font-size: var(--fs-h3); font-weight: 650; }
  .muted { color: var(--text-2); }
  .chips, .tabs { display: flex; flex-wrap: wrap; gap: var(--s2); }
  .head { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); flex-wrap: wrap; }
  .bar { display: flex; align-items: center; gap: var(--s4); flex-wrap: wrap; }
  .source { display: inline-flex; padding: 3px; border-radius: var(--r-pill); gap: 2px; }
  .source button {
    height: 32px; padding: 0 var(--s4); border-radius: var(--r-pill);
    font-weight: 650; font-size: 13.5px; color: var(--text-2);
    transition: background var(--t-fast), color var(--t-fast);
  }
  .source button:hover { color: var(--text-1); }
  .source button.sel { background: var(--accent); color: var(--accent-ink); }
  .note { margin: 0; color: var(--text-2); font-size: 13.5px; }
  .chip {
    height: 36px; padding: 0 var(--s4); border-radius: var(--r-pill);
    background: rgb(255 255 255 / 0.08); border: 1px solid var(--glass-line);
    font-weight: 600; font-size: 13.5px; color: var(--text-2);
    transition: background var(--t-fast), color var(--t-fast);
  }
  .chip:hover { background: rgb(255 255 255 / 0.13); color: var(--text-1); }
  .chip.sel { background: var(--text-1); color: #050506; border-color: transparent; }

  .banner { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); padding: var(--s3) var(--s3) var(--s3) var(--s5); border-radius: 18px; }
  .banner .btn-pill { height: 38px; }

  .sk-wrap { display: grid; gap: var(--s2); }
  .sk { height: 56px; }

  .top-grid { display: grid; grid-template-columns: minmax(280px, 1fr) minmax(0, 1.4fr); gap: var(--s6); margin-top: var(--s2); }
  .top {
    position: relative; display: grid; gap: var(--s4); padding: var(--s5); border-radius: var(--r-card);
    background-color: rgb(255 255 255 / 0.05);
    transition: background var(--t-fast), transform var(--t-fast) var(--ease-out);
  }
  .top:hover { background-color: rgb(255 255 255 / 0.09); }
  .top img { width: 112px; height: 112px; border-radius: 16px; object-fit: cover; box-shadow: 0 12px 30px rgb(0 0 0 / 0.45); }
  .top img.round { border-radius: 50%; }
  .top-meta { display: grid; min-width: 0; gap: 2px; }
  .top-meta strong { font-size: 30px; }
  .kind { font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-3); font-weight: 600; }
  .bigplay {
    position: absolute; right: var(--s5); bottom: var(--s5);
    width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center;
    background: var(--accent); color: var(--accent-ink);
    box-shadow: 0 10px 28px rgb(var(--accent-rgb) / 0.35);
    opacity: 0; transform: translateY(8px); transition: opacity var(--t-fast), transform var(--t-page) var(--ease-spring);
  }
  .top:hover .bigplay { opacity: 1; transform: none; }
  .noresults { display: grid; justify-items: start; gap: var(--s3); }
  .list, .rows { display: grid; gap: 2px; align-content: start; }

  .cards { display: grid; grid-auto-flow: column; grid-auto-columns: calc((100cqi - (var(--cols) - 1) * var(--s5)) / var(--cols)); gap: var(--s5); overflow-x: auto; padding-bottom: var(--s2); scroll-snap-type: x proximity; scrollbar-width: none; }
  .cards.wrap { grid-auto-flow: row; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); overflow: visible; }
  .card { display: grid; gap: var(--s2); text-align: left; scroll-snap-align: start; cursor: pointer; border-radius: var(--r-card); }
  .art { aspect-ratio: 1; border-radius: var(--r-card); overflow: hidden; background: rgb(255 255 255 / 0.05); transition: transform var(--t-page) var(--ease-spring), box-shadow var(--t-page); }
  .art.round { border-radius: 50%; }
  .art img { width: 100%; height: 100%; object-fit: cover; }
  .card:hover .art { transform: translateY(-4px); box-shadow: 0 16px 36px rgb(0 0 0 / 0.5), 0 0 0 1px rgb(var(--accent-rgb) / 0.25), 0 10px 40px rgb(var(--accent-rgb) / 0.18); }
  .t { font-weight: 600; font-size: 14px; }
  .s { font-size: 13px; color: var(--text-2); }

  @container (max-width: 1000px) { .top-grid { grid-template-columns: 1fr; } }
</style>
