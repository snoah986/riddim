<script>
  // Downloads: every song saved on this PC, with format, size and storage used.
  import { onMount } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import { get, del, post } from '../lib/api.js';
  import { art, bytes, toTrack } from '../lib/format.js';
  import { playQueue, current, player } from '../lib/stores/player.svelte.js';
  import { openArtist, openAlbum } from '../lib/nav.js';
  import { openMenu, toast } from '../lib/stores/ui.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { openSettings } from '../lib/stores/settings.svelte.js';

  let dl = $state({ loading: true, error: '', tracks: [], cache: null, limit: 0, disk: null });
  let sort = $state('recent');
  let confirmClear = $state(false);

  async function load() {
    try {
      const r = await get('/api/downloads/list');
      dl.tracks = r.tracks || [];
      dl.cache = r.cache || null;
      dl.limit = r.limit_bytes || 0;
      dl.disk = r.disk || null;
      dl.error = '';
    } catch (err) { dl.error = err?.message || 'Couldn’t load your downloads.'; }
    dl.loading = false;
  }
  onMount(load);

  const sorted = $derived.by(() => {
    const list = [...dl.tracks];
    if (sort === 'size') list.sort((a, b) => (b.bytes || 0) - (a.bytes || 0));
    else if (sort === 'title') list.sort((a, b) => String(a.title).localeCompare(String(b.title), 'en-GB'));
    else list.sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    return list;
  });
  const used = $derived(dl.tracks.reduce((n, t) => n + (t.bytes || 0), 0));
  const pct = $derived(dl.limit ? Math.min(100, (used / dl.limit) * 100) : 0);
  const playable = $derived(sorted.map((t) => toTrack(t)).filter(Boolean));

  function when(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(+d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
  }

  async function remove(t) {
    try {
      await del(`/api/downloads/${encodeURIComponent(t.videoId)}`);
      dl.tracks = dl.tracks.filter((x) => x.videoId !== t.videoId);
      toast(`Removed “${t.title}” from this PC`);
    } catch (err) { toast(err?.message || 'Couldn’t remove that song.'); }
  }

  async function clearAll() {
    confirmClear = false;
    try { await post('/api/settings/cache/clear'); toast('Downloads cleared'); await load(); }
    catch (err) { toast(err?.message || 'Couldn’t clear downloads.'); }
  }

  function play(i) { playQueue(playable, i); }
  const playingId = $derived(current()?.videoId);
</script>

<div class="page">
  <header>
    <div>
      <h1 class="display">Downloads</h1>
      <p class="sub">Songs saved on this PC as you play them, in the original best-quality stream.</p>
    </div>
    <div class="acts">
      <button class="btn-pill btn-accent" disabled={!playable.length} onclick={() => play(0)}><Icon name="play" size={16} />Play all</button>
      <button class="btn-pill btn-glass" onclick={() => openSettings('downloads')}>Storage settings</button>
    </div>
  </header>

  <div class="usage glass">
    <div class="bar" aria-hidden="true"><span style:width="{pct}%"></span></div>
    <div class="stats">
      <span><strong>{dl.tracks.length}</strong> songs · <strong>{bytes(used)}</strong>{#if dl.limit} of {bytes(dl.limit)} limit{/if}</span>
      {#if dl.disk?.free_bytes}<span class="muted">{bytes(dl.disk.free_bytes)} free on this drive</span>{/if}
      <span class="spacer"></span>
      {#if dl.tracks.length}
        {#if confirmClear}
          <button class="btn-pill btn-glass sm" onclick={() => (confirmClear = false)}>Cancel</button>
          <button class="btn-pill danger sm" onclick={clearAll}>Delete all {dl.tracks.length}</button>
        {:else}
          <button class="btn-pill btn-glass sm" onclick={() => (confirmClear = true)}>Clear all…</button>
        {/if}
      {/if}
    </div>
  </div>

  {#if dl.loading}
    {#each Array(6) as _, i (i)}<div class="skeleton row-sk"></div>{/each}
  {:else if dl.error}
    <div class="empty"><p>{dl.error}</p><button class="btn-pill btn-glass" onclick={load}>Try again</button></div>
  {:else if !dl.tracks.length}
    <div class="empty"><Icon name="download" size={30} /><p>Nothing saved yet. Songs save here automatically as you play them.</p></div>
  {:else}
    <div class="sortbar">
      {#each [['recent', 'Recently saved'], ['title', 'Title'], ['size', 'Size']] as [v, l] (v)}
        <button class="chip" class:sel={sort === v} onclick={() => (sort = v)}>{l}</button>
      {/each}
    </div>
    <ul class="list">
      {#each sorted as t, i (t.videoId)}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <li class:playing={playingId === t.videoId}
            ondblclick={() => play(i)}
            oncontextmenu={(e) => { const tr = toTrack(t); if (tr) openMenu(e, trackMenu(tr)); }}>
          <button class="art" onclick={() => play(i)} aria-label="Play {t.title}">
            {#if t.thumbnail}<img src={art(t.thumbnail, 96)} alt="" loading="lazy" />{/if}
            <span class="ov"><Icon name={playingId === t.videoId && player.playing ? 'pause' : 'play'} size={16} /></span>
          </button>
          <div class="meta">
            <button class="title link-btn ellipsis" onclick={() => play(i)} title="Play {t.title || t.videoId}">{t.title || t.videoId}</button>
            <span class="sub ellipsis">{#if t.artist}<button class="link-btn ellipsis" onclick={() => openArtist({ id: t.artistId, name: t.artist })} title="Go to {t.artist}">{t.artist}</button>{/if}{#if t.album}<span> · </span><button class="link-btn ellipsis" onclick={() => openAlbum({ id: t.albumId, title: t.album, artist: t.artist })} title="Go to album {t.album}">{t.album}</button>{/if}</span>
          </div>
          <span class="fmt">{t.format || t.container || '—'}</span>
          <span class="size tnum">{bytes(t.bytes)}</span>
          <span class="date">{when(t.savedAt)}</span>
          <button class="icon-btn rm" onclick={() => remove(t)} aria-label="Remove {t.title} from this PC" title="Remove from this PC"><Icon name="close" size={15} /></button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s5); align-content: start; }
  header { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--s4); flex-wrap: wrap; }
  h1 { margin: 0; font-size: var(--fs-h1); }
  .sub { margin: 6px 0 0; color: var(--text-2); font-size: 14px; }
  .acts { display: flex; gap: var(--s2); }
  .usage { padding: 16px 18px; border-radius: 20px; display: grid; gap: 12px; }
  .bar { height: 8px; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
  .bar span { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 600ms var(--ease-out); }
  .stats { display: flex; align-items: center; gap: 14px; font-size: 13px; color: var(--text-2); flex-wrap: wrap; }
  .stats strong { color: var(--text-1); }
  .muted { color: var(--text-3); }
  .spacer { flex: 1; }
  .sm { height: 30px; font-size: 12px; padding: 0 12px; }
  .danger { background: rgb(255 107 107 / 0.18); color: #ffb3b3; }
  .sortbar { display: flex; gap: 6px; }
  .chip { height: 30px; padding: 0 13px; border-radius: 999px; font-size: 12.5px; font-weight: 600; color: var(--text-2); background: rgb(255 255 255 / 0.06); }
  .chip.sel { background: var(--text-1); color: #050506; }
  .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  li {
    display: grid; grid-template-columns: 48px minmax(0, 1fr) 70px 80px 110px 36px; align-items: center; gap: 14px;
    padding: 6px 10px; border-radius: 14px; transition: background var(--t-fast);
  }
  li:hover { background: rgb(255 255 255 / 0.05); }
  li.playing strong { color: var(--accent); }
  .art { position: relative; width: 48px; height: 48px; border-radius: 10px; overflow: hidden; background: rgb(255 255 255 / 0.06); }
  .art img { width: 100%; height: 100%; object-fit: cover; }
  .ov { position: absolute; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / 0.45); opacity: 0; transition: opacity var(--t-fast); }
  li:hover .ov, li.playing .ov { opacity: 1; }
  .meta { display: flex; flex-direction: column; min-width: 0; gap: 2px; }
  .meta strong, .meta .title { font-size: 14px; }
  .meta .sub { display: flex; align-items: baseline; gap: 2px; min-width: 0; font-size: 12.5px; color: var(--text-2); }
  .meta .sub .link-btn { font-size: inherit; color: inherit; display: inline-block; }
  .meta span { font-size: 12.5px; color: var(--text-2); }
  .fmt { justify-self: start; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; padding: 3px 8px; border-radius: 999px; background: rgb(var(--accent-rgb) / 0.16); color: var(--text-1); }
  .size, .date { font-size: 12.5px; color: var(--text-3); }
  .rm { opacity: 0; }
  li:hover .rm { opacity: 1; }
  .row-sk { height: 56px; border-radius: 14px; }
  .empty { display: grid; justify-items: center; gap: 12px; padding: 60px 0; color: var(--text-3); text-align: center; }
  @media (max-width: 1100px) { li { grid-template-columns: 48px minmax(0, 1fr) 64px 70px 36px; } .date { display: none; } }
</style>
