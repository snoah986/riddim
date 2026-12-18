<script>
  // Quick-add popover opened from the hover buttons on any song row or card:
  // Play next / Add to queue, then every playlist you own (recent first) with a
  // check on the ones that already hold the song. Type to filter; Enter on a
  // name nobody has yet creates that playlist with the song in it.
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { playNext, addToQueue } from '../lib/stores/player.svelte.js';
  import { session } from '../lib/stores/session.svelte.js';
  import {
    library, picker, closePlaylistPicker, pickerPlaylists, inPlaylist, toggleTrackInPlaylist,
    createPlaylistWithTrack, openCreatePlaylist,
  } from '../lib/stores/library.svelte.js';

  let el = $state();
  let input = $state();
  let query = $state('');
  let active = $state(0);
  let busy = $state('');        // playlist id (or 'new') being saved
  let pos = $state({ x: -9999, y: -9999 });

  const track = $derived(picker.track);
  const youtube = $derived((track?.source || 'youtube') === 'youtube');
  const signedIn = $derived(session.authenticated);
  const all = $derived(picker.open && signedIn ? pickerPlaylists() : []);
  const q = $derived(query.trim().toLowerCase());
  const shown = $derived(q ? all.filter((p) => p.title.toLowerCase().includes(q)) : all);
  const exact = $derived(!!q && all.some((p) => p.title.toLowerCase() === q));
  const canCreate = $derived(signedIn && youtube && !!q && !exact);
  // Keyboard rows: playlists, then the create row.
  const rows = $derived([...shown.map((p) => ({ kind: 'pl', p })), ...(signedIn && youtube ? [{ kind: 'new' }] : [])]);
  const loading = $derived(signedIn && !library.playlistsLoaded);
  const membershipKnown = $derived(!!track && !!library.membership[track.videoId]);

  $effect(() => {
    if (!picker.open) return;
    picker.track;
    query = ''; active = 0; busy = '';
    pos = { x: -9999, y: -9999 };
    tick().then(place);
  });

  function place() {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const a = picker.anchor;
    let x = Math.min(picker.x - r.width, window.innerWidth - r.width - 8);
    x = Math.max(8, x);
    let y = picker.y;
    if (y + r.height > window.innerHeight - 8) y = Math.max(8, (a ? a.top - 6 : picker.y) - r.height);
    pos = { x, y };
    (input || el).focus({ preventScroll: true });
  }

  function queue(next) {
    if (!track) return;
    closePlaylistPicker();
    if (next) playNext(track); else addToQueue(track);
  }

  async function toggle(p) {
    if (!track || busy) return;
    busy = p.id;
    try { await toggleTrackInPlaylist(track, p); }
    finally { busy = ''; }
  }

  async function create() {
    if (!track || busy) return;
    if (!q) { closePlaylistPicker(); openCreatePlaylist(track); return; }
    busy = 'new';
    const id = await createPlaylistWithTrack(query, track);
    busy = '';
    if (id) closePlaylistPicker();
  }

  function choose(row) {
    if (!row) return;
    if (row.kind === 'pl') toggle(row.p); else create();
  }

  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePlaylistPicker(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!rows.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
      el?.querySelector(`[data-row="${active}"]`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      // A typed name nobody has yet: Enter makes it, whatever is highlighted.
      if (canCreate && !shown.length) create();
      else choose(rows[active]);
    }
  }

  $effect(() => { q; active = 0; });
</script>

<svelte:window
  onpointerdown={(e) => picker.open && !el?.contains(e.target) && closePlaylistPicker()}
  onresize={() => picker.open && closePlaylistPicker()}
  onblur={() => picker.open && closePlaylistPicker()} />

{#if picker.open && track}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="picker glass" bind:this={el} role="dialog" aria-label="Add “{track.title}”" tabindex="-1"
       style:left="{pos.x}px" style:top="{pos.y}px" onkeydown={key} oncontextmenu={(e) => e.preventDefault()}>
    <div class="song">
      <span class="t ellipsis">{track.title}</span>
      <span class="a ellipsis">{track.artist}</span>
    </div>
    <div class="queue">
      <button class="qbtn" onclick={() => queue(true)}><Icon name="playNext" size={17} />Play next</button>
      <button class="qbtn" onclick={() => queue(false)}><Icon name="queue" size={17} />Add to queue</button>
    </div>

    {#if !youtube}
      <p class="note">Only YouTube Music songs can go in playlists.</p>
    {:else if !signedIn}
      <p class="note">Connect YouTube to save songs to playlists.</p>
    {:else}
      <div class="find">
        <Icon name="search" size={15} />
        <input bind:this={input} bind:value={query} type="text" placeholder="Find or name a playlist"
               spellcheck="false" autocomplete="off" aria-label="Find or name a playlist" />
      </div>
      <div class="list" role="listbox" aria-label="Playlists">
        {#if loading && !all.length}
          <p class="note">Loading your playlists…</p>
        {/if}
        {#each shown as p, i (p.id)}
          {@const has = inPlaylist(track.videoId, p.id)}
          <button class="pl" class:active={i === active} data-row={i} role="option" aria-selected={has}
                  disabled={busy === p.id} onpointerenter={() => (active = i)} onclick={() => toggle(p)}
                  title={has ? `Remove from ${p.title}` : `Add to ${p.title}`}>
            {#if p.thumbnail}<img src={p.thumbnail} alt="" loading="lazy" />{:else}<span class="ph"><Icon name="library" size={15} /></span>{/if}
            <span class="name ellipsis">{p.title}</span>
            <span class="mark" class:on={has} class:unknown={!membershipKnown && !has}>
              {#if busy === p.id}<span class="spin"></span>{:else}<Icon name={has ? 'check' : 'plus'} size={16} stroke={has ? 2.4 : 1.75} />{/if}
            </span>
          </button>
        {/each}
        {#if q && !shown.length && !canCreate}
          <p class="note">No playlist called that.</p>
        {/if}
      </div>
      <button class="pl create" class:active={active === shown.length} data-row={shown.length}
              disabled={busy === 'new'} onpointerenter={() => (active = shown.length)} onclick={create}>
        <span class="ph accent"><Icon name="plus" size={16} /></span>
        <span class="name ellipsis">{canCreate ? `Create “${query.trim()}”` : 'New playlist…'}</span>
        {#if busy === 'new'}<span class="spin"></span>{/if}
      </button>
    {/if}
  </div>
{/if}

<style>
  .picker {
    position: fixed; z-index: 110;
    width: 300px; max-height: min(480px, calc(100vh - 16px));
    padding: 8px; border-radius: 18px;
    background-color: rgb(18 18 20 / 0.94);
    box-shadow: var(--shadow-float);
    display: flex; flex-direction: column; gap: 6px;
    animation: pop 200ms var(--ease-spring);
    outline: none;
  }
  @keyframes pop { from { opacity: 0; transform: translateY(-4px) scale(0.97); } }
  .song { display: grid; padding: 4px 8px 2px; min-width: 0; }
  .song .t { font-weight: 600; font-size: 13.5px; }
  .song .a { font-size: 12.5px; color: var(--text-3); }
  .queue { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .qbtn {
    display: flex; align-items: center; justify-content: center; gap: 7px;
    height: 36px; border-radius: 11px; font-size: 13px; color: var(--text-1);
    background: rgb(255 255 255 / 0.07);
  }
  .qbtn:hover { background: rgb(255 255 255 / 0.12); }
  .find {
    display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 10px;
    border-radius: 11px; border: 1px solid var(--glass-line); color: var(--text-3);
    background: rgb(255 255 255 / 0.04);
  }
  .find:focus-within { border-color: rgb(var(--accent-rgb) / 0.6); }
  .find input { flex: 1; min-width: 0; background: none; border: 0; color: var(--text-1); font: inherit; font-size: 13.5px; outline: none; }
  .list { overflow-y: auto; min-height: 0; display: grid; gap: 1px; scrollbar-width: thin; }
  .pl {
    display: flex; align-items: center; gap: 10px; height: 42px; padding: 0 8px;
    border-radius: 10px; text-align: left; color: var(--text-2); font-size: 13.5px; width: 100%;
  }
  .pl.active { background: rgb(255 255 255 / 0.09); color: var(--text-1); }
  .pl img, .ph { width: 30px; height: 30px; border-radius: 7px; object-fit: cover; flex: none; }
  .ph { display: grid; place-items: center; background: rgb(255 255 255 / 0.07); color: var(--text-3); }
  .ph.accent { background: rgb(var(--accent-rgb) / 0.16); color: var(--accent); }
  .name { flex: 1; min-width: 0; }
  .mark { display: grid; place-items: center; width: 24px; height: 24px; color: var(--text-3); flex: none; }
  .mark.on { color: var(--accent); }
  .mark.unknown { opacity: 0.6; }
  .create { border-top: 1px solid var(--glass-line); border-radius: 0 0 10px 10px; padding-top: 2px; }
  .note { margin: 4px 8px; font-size: 12.5px; color: var(--text-3); }
  .spin {
    width: 14px; height: 14px; border-radius: 50%;
    border: 2px solid rgb(255 255 255 / 0.2); border-top-color: var(--accent);
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
