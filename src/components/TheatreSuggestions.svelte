<script>
  // Theatre mode: scroll down to pull up recommended songs, like YouTube's
  // full-screen feed. The sheet covers the lower part of the video; scroll up
  // at the top of the list to go back. Tap a song to play it and the rest of
  // the list becomes the queue. Each row can also go to the queue or a playlist.
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { get } from '../lib/api.js';
  import { art, clock, toTrack } from '../lib/format.js';
  import { addToQueue, playQueue } from '../lib/stores/player.svelte.js';
  import { openPlaylistPicker } from '../lib/stores/library.svelte.js';
  import { openArtist } from '../lib/nav.js';

  /** @type {{ track: any, open?: boolean, onclose?: () => void }} */
  let { track, open = false, onclose = () => {} } = $props();

  const MAX = 20;
  let items = $state([]);
  let loading = $state(false);
  let failed = $state(false);
  let added = $state({});
  const timers = new Map();
  let token = 0;
  let loadedFor = '';
  let listEl = $state();

  async function load(t, mine) {
    loading = true; failed = false; items = [];
    added = {};
    if (listEl) listEl.scrollTop = 0;
    try {
      const res = await get(`/api/mix/${encodeURIComponent(t.videoId)}`, null, { timeout: 30000 });
      if (mine !== token) return;
      const seen = new Set([t.videoId]);
      items = (res?.tracks || [])
        .map(toTrack)
        .filter((x) => { if (!x || seen.has(x.videoId)) return false; seen.add(x.videoId); return true; })
        .slice(0, MAX);
      failed = !items.length;
      if (failed) loadedFor = '';
    } catch {
      if (mine === token) { failed = true; loadedFor = ''; }   // reopening tries again
    } finally {
      if (mine === token) loading = false;
    }
  }

  // Fetch when the sheet opens, and again if the song changes while it is open.
  $effect(() => {
    if (!open) return;
    const t = track;
    const id = t?.videoId || '';
    if (!id || loadedFor === id) return;
    const mine = ++token;
    loadedFor = id;
    untrack(() => load(t, mine));
  });

  function retry() {
    if (!track?.videoId || loading) return;
    const mine = ++token;
    loadedFor = track.videoId;
    load(track, mine);
  }

  function playNow(index) {
    if (!items.length) return;
    playQueue(items, index);
  }

  function queue(item) {
    addToQueue(item);
    added = { ...added, [item.videoId]: true };
    clearTimeout(timers.get(item.videoId));
    timers.set(item.videoId, setTimeout(() => {
      added = { ...added, [item.videoId]: false };
      timers.delete(item.videoId);
    }, 1600));
  }

  // Inside the sheet the wheel scrolls the list. A wheel up at the very top
  // goes back to the video. Stop the event so the stage does not also react.
  function onWheel(e) {
    e.stopPropagation();
    if (e.deltaY < -6 && (!listEl || listEl.scrollTop <= 0)) onclose();
  }
</script>

{#if track}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <aside class="tsuggest" class:open aria-label="Recommended songs" aria-hidden={!open} onwheel={onWheel}>
    <div class="grip" aria-hidden="true"><span></span></div>
    <header>
      <div class="head-copy">
        <h4>Recommended songs</h4>
        <p class="ellipsis">More like “{track.title}”{#if track.artist}{' · '}{track.artist}{/if}</p>
      </div>
      <button class="up-btn" onclick={onclose} aria-label="Back to video" title="Back to video (scroll up)">
        <Icon name="up" size={16} /> Back to video
      </button>
    </header>

    {#if loading}
      <div class="state"><span class="spin"></span>Finding songs like this…</div>
    {:else if failed || !items.length}
      <div class="state">
        <span>{failed ? 'Couldn’t find recommendations right now.' : 'No recommendations for this song yet.'}</span>
        <button class="retry" onclick={retry}>Try again</button>
      </div>
    {:else}
      <ul class="list" bind:this={listEl}>
        {#each items as item, i (item.videoId)}
          <li class="srow">
            <button class="main" onclick={() => playNow(i)} aria-label="Play {item.title} now" title="Play now">
              <span class="num">{i + 1}</span>
              <span class="cover">
                {#if item.thumbnail}<img src={art(item.thumbnail, 160)} alt="" loading="lazy" decoding="async" />{/if}
                <span class="hoverplay"><Icon name="play" size={16} /></span>
              </span>
              <span class="copy">
                <strong class="ellipsis" title={item.title}>{item.title}</strong>
                <span class="ellipsis">{#if item.artist}<button class="link-btn ellipsis" onclick={(e) => { e.stopPropagation(); openArtist({ id: item.artistId, name: item.artist }); }} title="Go to {item.artist}">{item.artist}</button>{/if}</span>
              </span>
              {#if item.duration}<span class="dur">{clock(item.duration)}</span>{/if}
            </button>
            <div class="acts">
              <button class="act" class:on={!!added[item.videoId]} onclick={() => queue(item)}
                      aria-label="Add {item.title} to queue" title="Add to queue">
                <Icon name={added[item.videoId] ? 'check' : 'plus'} size={15} />
                {added[item.videoId] ? 'Added' : 'Queue'}
              </button>
              <button class="act" onclick={(e) => openPlaylistPicker(e, item)}
                      aria-label="Add {item.title} to playlist" title="Add to playlist">
                <Icon name="listAdd" size={15} /> Playlist
              </button>
            </div>
          </li>
        {/each}
        <li class="end">Scroll up to go back to the video.</li>
      </ul>
    {/if}
  </aside>
{/if}

<style>
  .tsuggest {
    position: absolute; z-index: 6; left: 50%; bottom: 0;
    top: clamp(72px, 21vh, 220px);
    width: min(1120px, calc(100% - 32px));
    display: flex; flex-direction: column;
    border-radius: 28px 28px 0 0;
    border: 1px solid var(--glass-line); border-bottom: 0;
    background-color: rgb(10 10 12 / 0.88);
    backdrop-filter: blur(22px);
    box-shadow: 0 -24px 70px rgb(0 0 0 / 0.55);
    overflow: hidden;
    visibility: hidden;
    transform: translate(-50%, 104%);
    transition: transform 420ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 420ms;
  }
  .tsuggest.open {
    visibility: visible;
    transform: translate(-50%, 0);
    transition: transform 420ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s;
  }
  .grip { display: grid; place-items: center; padding: 10px 0 0; flex: none; }
  .grip span { width: 46px; height: 5px; border-radius: 999px; background: rgb(255 255 255 / 0.28); }
  header {
    display: flex; align-items: center; gap: 12px; flex: none;
    padding: 10px 22px 14px;
    border-bottom: 1px solid rgb(255 255 255 / 0.07);
  }
  .head-copy { flex: 1; min-width: 0; }
  h4 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.01em; color: var(--text-1); }
  .head-copy p { margin: 3px 0 0; font-size: 13px; font-weight: 500; color: var(--text-3); }
  .up-btn {
    display: inline-flex; align-items: center; gap: 6px; flex: none;
    height: 34px; padding: 0 14px; border-radius: 999px;
    font-size: 12.5px; font-weight: 650; color: var(--text-2);
    background: rgb(255 255 255 / 0.08); border: 1px solid var(--glass-line);
    transition: background var(--t-fast), color var(--t-fast);
  }
  .up-btn:hover { background: rgb(255 255 255 / 0.14); color: var(--text-1); }
  .state {
    display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
    padding: 28px 24px; color: var(--text-3); font-size: 13.5px;
  }
  .spin {
    width: 13px; height: 13px; border-radius: 50%;
    border: 2px solid rgb(255 255 255 / 0.25); border-top-color: var(--accent);
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .retry {
    height: 30px; padding: 0 14px; border-radius: 999px;
    font-size: 12.5px; font-weight: 650; color: var(--text-1);
    background: rgb(var(--accent-rgb) / 0.22); border: 1px solid rgb(var(--accent-rgb) / 0.5);
  }
  .retry:hover { background: rgb(var(--accent-rgb) / 0.32); }
  .list {
    list-style: none; margin: 0; padding: 8px 12px 190px;
    flex: 1; min-height: 0; overflow-y: auto;
    overscroll-behavior: contain;
    display: grid; gap: 2px; align-content: start;
  }
  .srow {
    display: flex; align-items: center; gap: 8px;
    padding: 6px 4px; border-radius: 14px;
    transition: background var(--t-fast);
  }
  .srow:hover { background: rgb(255 255 255 / 0.06); }
  .main {
    flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px;
    padding: 4px; border-radius: 10px; text-align: left; color: inherit;
  }
  .num {
    flex: none; width: 22px; text-align: right;
    font-size: 12px; color: var(--text-3); font-variant-numeric: tabular-nums;
  }
  .cover {
    position: relative; flex: none; width: 56px; height: 56px;
    border-radius: 10px; overflow: hidden; background: rgb(255 255 255 / 0.07);
  }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .hoverplay {
    position: absolute; inset: 0; display: grid; place-items: center;
    background: rgb(0 0 0 / 0.45); color: #fff; opacity: 0;
    transition: opacity var(--t-fast);
  }
  .main:hover .hoverplay, .main:focus-visible .hoverplay { opacity: 1; }
  .copy { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .copy strong { font-size: 14.5px; font-weight: 650; color: var(--text-1); }
  .copy span { font-size: 12.5px; color: var(--text-3); }
  .dur {
    flex: none; padding-right: 4px; font-size: 12px; color: var(--text-3);
    font-variant-numeric: tabular-nums;
  }
  .acts { display: flex; gap: 6px; flex: none; }
  .act {
    display: inline-flex; align-items: center; gap: 5px;
    height: 30px; padding: 0 11px; border-radius: 999px;
    font-size: 12px; font-weight: 650; color: var(--text-2);
    background: rgb(255 255 255 / 0.07); border: 1px solid var(--glass-line);
    transition: background var(--t-fast), color var(--t-fast);
  }
  .act:hover { background: rgb(255 255 255 / 0.13); color: var(--text-1); }
  .act.on { background: rgb(var(--accent-rgb) / 0.2); color: var(--text-1); border-color: rgb(var(--accent-rgb) / 0.5); }
  .end { padding: 16px 8px 6px; text-align: center; color: var(--text-3); font-size: 12px; }

  @media (max-width: 700px) {
    .tsuggest { width: calc(100% - 12px); top: 64px; border-radius: 22px 22px 0 0; }
    header { padding: 8px 14px 12px; }
    .list { padding: 6px 8px 170px; }
    .num, .dur { display: none; }
    .act { padding: 0 9px; font-size: 11px; }
    .copy strong { font-size: 13.5px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .tsuggest, .tsuggest.open { transition: none; }
  }
</style>
