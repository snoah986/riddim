<script>
  import Icon from '../components/Icon.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import { api } from '../lib/api.js';
  import { toTrack } from '../lib/format.js';
  import { playQueue, playShuffled } from '../lib/stores/player.svelte.js';
  import { openMenu, toast } from '../lib/stores/ui.svelte.js';
  import {
    removeTrackFromPlaylist, moveTrackInPlaylist, openRenamePlaylist, openDeletePlaylist,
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

  // ---- editing (owned playlists only) ---------------------------------------
  const editable = $derived(!!d && d.owned && !d.auto && d.id !== 'LM');
  const rowKey = (t) => t.setVideoId || t.videoId;
  // Edits go to YouTube one at a time, in order, so quick drags never cross.
  let chain = Promise.resolve();
  function enqueue(job) { chain = chain.then(job, job); return chain; }

  function setTracks(list) { if (st.data) st.data = { ...st.data, tracks: list }; }

  /** Move the row at `from` so it lands at index `to` (in the list after removal). */
  function move(from, to) {
    if (!editable || !st.data) return;
    const list = [...st.data.tracks];
    if (from < 0 || from >= list.length) return;
    to = Math.max(0, Math.min(list.length - 1, to));
    if (from === to) return;
    const before = [...list];
    const [t] = list.splice(from, 1);
    list.splice(to, 0, t);
    setTracks(list);
    const next = list[to + 1] || null;
    const id = d.id;
    enqueue(async () => {
      const ok = await moveTrackInPlaylist(id, t, next);
      if (!ok && st.data?.id === id) setTracks(before);
    });
  }

  async function removeTrack(t) {
    if (!d) return;
    const id = d.id, title = d.title;
    const list = st.data.tracks;
    const at = list.findIndex((x) => rowKey(x) === rowKey(t));
    const next = list[at + 1] || null;
    setTracks(list.filter((x) => rowKey(x) !== rowKey(t)));
    enqueue(async () => {
      const ok = await removeTrackFromPlaylist(t, { id, title }, { quiet: true });
      if (!ok) { if (st.data?.id === id) setTracks(list); return; }
      toast(`Removed “${t.title}”`, { action: 'Undo', duration: 5000, onAction: () => undoRemove(id, title, t, next) });
    });
  }

  function undoRemove(id, title, t, next) {
    enqueue(async () => {
      let res;
      try { res = await api.playlistAddTrack(id, t.videoId, true); }
      catch (err) { toast(err?.message || 'Couldn’t put that song back.'); return; }
      const back = { ...t, setVideoId: res?.setVideoId || undefined };
      if (back.setVideoId && next) await moveTrackInPlaylist(id, back, next);
      if (st.data?.id !== id) return;
      const list = st.data.tracks.filter((x) => rowKey(x) !== rowKey(back));
      const at = next ? list.findIndex((x) => rowKey(x) === rowKey(next)) : -1;
      list.splice(at < 0 ? list.length : at, 0, back);
      setTracks(list);
    });
  }

  function rowMenu(t) {
    if (!editable) return trackMenu(t);
    const i = tracks.findIndex((x) => rowKey(x) === rowKey(t));
    return [
      ...trackMenu(t),
      { divider: true },
      i > 0 && { label: 'Move to top', icon: 'grip', run: () => move(i, 0) },
      i < tracks.length - 1 && { label: 'Move to bottom', icon: 'grip', run: () => move(i, tracks.length - 1) },
      { label: 'Remove from playlist', icon: 'trash', run: () => removeTrack(t) },
    ].filter(Boolean);
  }

  // Drag and drop: the line shows where the song will land.
  let dragFrom = $state(-1);
  let dropAt = $state(-1);       // insert before this index (tracks.length = end)
  function dragStart(e, i) {
    dragFrom = i;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(i));
  }
  function dragOver(e, i) {
    if (dragFrom < 0) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const r = e.currentTarget.getBoundingClientRect();
    dropAt = e.clientY > r.top + r.height / 2 ? i + 1 : i;
  }
  function drop(e) {
    e.preventDefault();
    if (dragFrom >= 0 && dropAt >= 0) move(dragFrom, dropAt > dragFrom ? dropAt - 1 : dropAt);
    dragFrom = dropAt = -1;
  }
  // Alt+↑/↓ moves the focused song, Delete removes it.
  function editKey(e, i, t) {
    if (!editable) return;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault(); e.stopPropagation();
      const to = i + (e.key === 'ArrowDown' ? 1 : -1);
      move(i, to);
      requestAnimationFrame(() => document.querySelectorAll('.list.editable [role="row"]')[Math.max(0, Math.min(tracks.length - 1, to))]?.focus());
    } else if (e.key === 'Delete' && e.target.getAttribute('role') === 'row') {
      e.preventDefault(); removeTrack(t);
    }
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
        <div class="thead" class:editable aria-hidden="true">
          <span class="c-num">#</span>
          <span class="c-sp"></span>
          <span class="c-title">Title</span>
          <span class="c-album">Album</span>
          <span class="c-dur"><Icon name="clock" size={15} /></span>
          <span class="c-more"></span>
        </div>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="list" class:editable ondragover={(e) => dragFrom >= 0 && e.preventDefault()} ondrop={drop}>
          {#each tracks as t, i (rowKey(t) + ':' + i)}
            {#if editable}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div class="edit-row" draggable="true"
                   class:dragging={dragFrom === i}
                   class:drop-before={dropAt === i && dragFrom !== i && dragFrom !== i - 1}
                   class:drop-after={i === tracks.length - 1 && dropAt === tracks.length && dragFrom !== i}
                   ondragstart={(e) => dragStart(e, i)} ondragover={(e) => dragOver(e, i)}
                   ondragend={() => (dragFrom = dropAt = -1)} onkeydown={(e) => editKey(e, i, t)}>
                <span class="grip" title="Drag to reorder (or Alt+↑/↓)" aria-hidden="true"><Icon name="grip" size={16} /></span>
                <TrackRow track={t} index={i} onplay={() => playQueue(tracks, i)} menuItems={() => rowMenu(t)}>
                  <button class="icon-btn rm" onclick={(e) => { e.stopPropagation(); removeTrack(t); }} ondblclick={(e) => e.stopPropagation()}
                          aria-label="Remove from playlist" title="Remove from playlist" tabindex="-1"><Icon name="close" size={15} /></button>
                </TrackRow>
              </div>
            {:else}
              <TrackRow track={t} index={i} onplay={() => playQueue(tracks, i)} menuItems={() => rowMenu(t)} />
            {/if}
          {/each}
        </div>
        {#if editable}<p class="hint">Drag songs to reorder. Alt+↑/↓ moves the selected song, Delete removes it.</p>{/if}
      {:else}
        <p class="muted">This playlist has no songs yet. Hover any song and press <b>Add to playlist</b>, or right-click it.</p>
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
  .thead.editable .c-more { width: calc(62px + var(--s3)); }
  .list { display: grid; gap: 2px; }
  .edit-row { position: relative; border-radius: var(--r-row); }
  .edit-row.dragging { opacity: 0.4; }
  .edit-row.drop-before::before, .edit-row.drop-after::after {
    content: ''; position: absolute; left: 8px; right: 8px; height: 2px; border-radius: 2px;
    background: var(--accent); box-shadow: 0 0 10px rgb(var(--accent-rgb) / 0.6); z-index: 2;
  }
  .edit-row.drop-before::before { top: -2px; }
  .edit-row.drop-after::after { bottom: -2px; }
  .grip {
    position: absolute; left: -22px; top: 50%; transform: translateY(-50%);
    color: var(--text-3); opacity: 0; cursor: grab; display: grid;
    transition: opacity var(--t-fast);
  }
  .edit-row:hover .grip { opacity: 1; }
  .edit-row :global(.rm) { width: 30px; height: 30px; flex: none; opacity: 0; color: var(--text-3); }
  .edit-row:hover :global(.rm), .edit-row:focus-within :global(.rm) { opacity: 1; }
  .edit-row :global(.rm:hover) { color: var(--danger); }
  .hint { margin: var(--s2) 0 0; font-size: 12.5px; color: var(--text-3); }
  .skrow { height: 56px; border-radius: var(--r-row); }
  .muted { color: var(--text-2); max-width: 60ch; }

  .empty { display: grid; justify-items: center; gap: var(--s3); padding: var(--s12); border-radius: 28px; color: var(--text-2); text-align: center; background-color: rgb(255 255 255 / 0.03); }
  .empty p { margin: 0; max-width: 46ch; }
</style>
