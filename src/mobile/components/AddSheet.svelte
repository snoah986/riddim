<script>
  // The phone's quick-add sheet: Play next and Add to queue on the computer,
  // then your playlists (recent first) with a check where the song already is.
  // Type a new name and tap Create to make a playlist with the song in it.
  import Icon from '../../components/Icon.svelte';
  import { S, closeSheet, openArtist } from '../lib/app.svelte.js';
  import { P, ownedPlaylists, inPlaylist, togglePlaylist, createWithTrack, queueNext, queueLast, canEditPlaylists } from '../lib/playlists.svelte.js';

  const track = $derived(S.sheetTrack);
  const youtube = $derived(!!track && (track.source || 'youtube') === 'youtube');
  const paired = $derived(canEditPlaylists());
  let query = $state('');
  let naming = $state(false);
  const all = $derived(ownedPlaylists());
  const q = $derived(query.trim().toLowerCase());
  const shown = $derived(q ? all.filter((p) => String(p.title || '').toLowerCase().includes(q)) : all);
  const exact = $derived(!!q && all.some((p) => String(p.title || '').toLowerCase() === q));
  const known = $derived(!!track && !!P.membership[String(track.videoId || track.id || '')]);

  function next() { const t = track; closeSheet(); queueNext(t); }
  function last() { const t = track; closeSheet(); queueLast(t); }
  async function create() {
    if (!q) { naming = true; return; }
    if (await createWithTrack(query, track)) { query = ''; naming = false; }
  }
</script>

<div class="sheet add" role="dialog" aria-label="Add song">
  <div class="handle"></div>
  {#if track}
    <div class="song">
      {#if track.thumbnail}<img src={track.thumbnail} alt="" />{/if}
      <span class="copy">
        <strong class="ellipsis">{track.title}</strong>
        {#if track.artist}<button class="artist-link ellipsis" onclick={() => { const t = track; closeSheet(); openArtist({ id: t.artistId, name: t.artist, thumbnail: t.thumbnail }); }} title="Go to {track.artist}">{track.artist}</button>{/if}
      </span>
    </div>
  {/if}

  {#if paired && track?.source !== 'soundcloud'}
    <div class="queue">
      <button class="qbtn" onclick={next}><Icon name="playNext" size={19} />Play next</button>
      <button class="qbtn" onclick={last}><Icon name="queue" size={19} />Add to queue</button>
    </div>
  {/if}

  {#if !paired}
    <p class="note">Pair this phone with your computer to add songs to playlists.</p>
  {:else}
    <p class="sheet-title">Add to playlist</p>
    {#if !youtube}<p class="note sc">SoundCloud songs stay in Riddim only. They are not added to your YouTube playlist.</p>{/if}
    {#if all.length > 6 || naming}
      <div class="find">
        <Icon name={naming ? 'plus' : 'search'} size={16} />
        <!-- svelte-ignore a11y_autofocus -->
        <input bind:value={query} type="text" placeholder={naming ? 'New playlist name' : 'Find or name a playlist'}
               autofocus={naming} spellcheck="false" autocomplete="off" enterkeyhint="done"
               onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!shown.length || naming) create(); } }} />
      </div>
    {/if}
    <div class="list m-scroll">
      {#if P.loading && !all.length}<p class="note">Loading your playlists…</p>{/if}
      {#if !naming}
        {#each shown as p (p.id)}
          {@const has = inPlaylist(track, p.id)}
          <button class="sheet-row pl" class:active={has} disabled={P.busy === p.id} onclick={() => togglePlaylist(track, p)}>
            {#if p.thumbnail}<img src={p.thumbnail} alt="" />{:else}<span class="ph"><Icon name="library" size={17} /></span>{/if}
            <span class="grow ellipsis">{p.title}</span>
            <span class="mark" class:dim={!known && !has}>
              {#if P.busy === p.id}<span class="spin"></span>{:else}<Icon name={has ? 'check' : 'plus'} size={20} stroke={has ? 2.6 : 1.75} />{/if}
            </span>
          </button>
        {/each}
      {/if}
    </div>
    <button class="sheet-row create" disabled={P.busy === 'new'} onclick={create}>
      <span class="ph accent"><Icon name="plus" size={18} /></span>
      <span class="grow ellipsis">{q && !exact ? `Create “${query.trim()}”` : naming ? 'Type a name' : 'New playlist'}</span>
      {#if P.busy === 'new'}<span class="spin"></span>{/if}
    </button>
  {/if}
</div>

<style>
  .add { display: flex; flex-direction: column; max-height: min(78vh, 640px); }
  .artist-link { padding: 0; border: 0; background: none; color: var(--text-3); font-size: 13px; text-align: left; max-width: 100%; }
  .artist-link:hover { color: var(--accent); text-decoration: underline; }
  .song { display: flex; align-items: center; gap: 12px; padding: 2px 12px 10px; }
  .song img { width: 44px; height: 44px; border-radius: 10px; object-fit: cover; }
  .copy { display: grid; min-width: 0; gap: 2px; }
  .copy strong { font-size: 15px; font-weight: 650; }
  .copy small { color: var(--text-3); font-size: 13px; }
  .queue { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 0 6px 8px; }
  .qbtn {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    min-height: 48px; border-radius: 16px; font-size: 15px; font-weight: 600;
    background: rgb(255 255 255 / 0.08);
  }
  .qbtn:active { background: var(--glass-hover); transform: scale(0.98); }
  .find {
    display: flex; align-items: center; gap: 10px; margin: 0 6px 6px; padding: 0 14px; min-height: 44px;
    border-radius: 14px; border: 1px solid var(--glass-line); color: var(--text-3); background: rgb(255 255 255 / 0.05);
  }
  .find input { flex: 1; min-width: 0; background: none; border: 0; color: var(--text-1); font: inherit; font-size: 16px; outline: none; }
  .list { overflow-y: auto; min-height: 0; flex: 1 1 auto; }
  .pl img, .ph { width: 36px; height: 36px; border-radius: 9px; object-fit: cover; flex: none; }
  .ph { display: grid; place-items: center; background: rgb(255 255 255 / 0.08); color: var(--text-3); }
  .ph.accent { background: rgb(var(--accent-rgb) / 0.18); color: var(--accent); }
  .mark { display: grid; place-items: center; width: 28px; color: var(--text-3); }
  .active .mark { color: var(--accent); }
  .mark.dim { opacity: 0.6; }
  .create { border-top: 1px solid var(--glass-line); border-radius: 0 0 16px 16px; margin-top: 4px; }
  .note { padding: 6px 14px 12px; color: var(--text-3); font-size: 14px; }
  .spin {
    width: 18px; height: 18px; border-radius: 50%;
    border: 2px solid rgb(255 255 255 / 0.2); border-top-color: var(--accent);
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
