<script>
  import { warmOnHover } from '../lib/warm.js';
  import Icon from './Icon.svelte';
  import { player, current, togglePlay, addToQueue, playNext } from '../lib/stores/player.svelte.js';
  import { openPlaylistPicker } from '../lib/stores/library.svelte.js';
  import { openMenu } from '../lib/stores/ui.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { art, clock } from '../lib/format.js';
  import { openArtist, openAlbum } from '../lib/nav.js';

  // onplay: double-click / play button. Rows never start playback on a single click.
  // quick: hover overlay with Add to playlist / Play next / Add to queue.
  let { track, index = null, onplay, compact = false, showAlbum = true, menuItems = null, quick = true, children = undefined } = $props();

  const isCurrent = $derived(current()?.videoId === track.videoId);
  const liked = $derived(player.liked.has(track.videoId));
  const items = () => menuItems ?? trackMenu(track);

  // ↑/↓ walk the list, Home/End jump to its ends; the page's volume keys stay out of it.
  function onKey(e) {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter') { e.preventDefault(); onplay?.(); return; }
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); openMenu(e, items()); return; }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) || e.ctrlKey || e.altKey || e.metaKey) return;
    const scope = e.currentTarget.closest('.scroll, [data-page-scroll], [role="dialog"]') || document;
    const rows = [...scope.querySelectorAll('[role="row"]')];
    const i = rows.indexOf(e.currentTarget);
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1);
    if (to < 0 || to >= rows.length) return;
    e.preventDefault();
    rows[to].focus();
    rows[to].scrollIntoView({ block: 'nearest' });
  }

  function quickQueue(e, next) {
    e.stopPropagation();
    if (next) playNext(track); else addToQueue(track);
  }

  function play(e) {
    e?.stopPropagation();
    if (isCurrent) togglePlay(); else onplay?.();
  }
  const hover = warmOnHover(() => track);
</script>

<div
  class="row"
  class:compact
  class:current={isCurrent}
  role="row"
  tabindex="0"
  aria-label="{track.title}, {track.artist}{isCurrent ? ', playing' : ''}"
  ondblclick={() => onplay?.()}
  onpointerenter={hover.enter}
  onpointerleave={hover.leave}
  onfocus={hover.enter}
  onkeydown={onKey}
  oncontextmenu={(e) => openMenu(e, items())}
>
  <div class="lead">
    {#if index !== null}<span class="num tnum">{index + 1}</span>{/if}
    <button class="playbtn" onclick={play} aria-label={isCurrent && player.playing ? 'Pause' : 'Play'} tabindex="-1">
      <Icon name={isCurrent && player.playing ? 'pause' : 'play'} size={14} />
    </button>
    {#if isCurrent && player.playing}
      <span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
    {/if}
  </div>
  {#if track.thumbnail}<img class="thumb" src={art(track.thumbnail, 96)} alt="" loading="lazy" decoding="async" />{/if}
  <div class="meta">
    <button class="title link-btn ellipsis" onclick={play} ondblclick={(e) => e.stopPropagation()} title={track.title}>{track.title}</button>
    {#if track.artist}
      <button class="artist link-btn ellipsis" onclick={(e) => { e.stopPropagation(); openArtist({ id: track.artistId, name: track.artist }); }}
              ondblclick={(e) => e.stopPropagation()} title="Go to {track.artist}">{track.artist}</button>
    {/if}
  </div>
  {#if showAlbum && !compact && track.album}
    <button class="album link-btn ellipsis" onclick={(e) => { e.stopPropagation(); openAlbum({ id: track.albumId, title: track.album, artist: track.artist }); }}
            ondblclick={(e) => e.stopPropagation()} title="Go to album {track.album}">{track.album}</button>
  {/if}
  {#if liked}<span class="liked"><Icon name="heart" fill size={15} /></span>{/if}
  <span class="dur tnum">{track.duration ? clock(track.duration) : ''}</span>
  {#if quick}
    <!-- Floats over the album / duration columns on hover so the row never reflows. -->
    <span class="quick-anchor">
      <span class="quick" role="group" aria-label="Quick add">
        <button class="qb" onclick={(e) => openPlaylistPicker(e, track)} ondblclick={(e) => e.stopPropagation()}
                aria-label="Add to playlist" title="Add to playlist" tabindex="-1"><Icon name="listAdd" size={17} /></button>
        <button class="qb" onclick={(e) => quickQueue(e, true)} ondblclick={(e) => e.stopPropagation()}
                aria-label="Play next" title="Play next" tabindex="-1"><Icon name="playNext" size={17} /></button>
        <button class="qb" onclick={(e) => quickQueue(e, false)} ondblclick={(e) => e.stopPropagation()}
                aria-label="Add to queue" title="Add to queue" tabindex="-1"><Icon name="queue" size={17} /></button>
      </span>
    </span>
  {/if}
  {@render children?.()}
  <button class="icon-btn more" onclick={(e) => openMenu(e, items())} aria-label="More" tabindex="-1"><Icon name="more" size={18} /></button>
</div>

<style>
  .row {
    /* Long playlists: off-screen rows skip layout and paint until scrolled to. */
    content-visibility: auto; contain-intrinsic-size: auto 56px;
    display: flex; align-items: center; gap: var(--s3);
    padding: 6px var(--s3); border-radius: var(--r-row);
    transition: background var(--t-fast);
  }
  .row.compact { padding: 5px var(--s2); gap: var(--s2); }
  .lead { flex: none; width: 32px; }
  .meta { flex: 2 1 0; }
  .album { flex: 1 1 0; min-width: 0; }
  .liked, .dur, .more { flex: none; }
  .dur { width: 44px; }
  .row:hover, .row:focus-visible { background: rgb(255 255 255 / 0.07); }
  .row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .row.current { background: rgb(var(--accent-rgb) / 0.1); }
  .row.current .title { color: var(--accent); }

  .lead { position: relative; display: grid; place-items: center; height: 32px; }
  .num { color: var(--text-3); font-size: 13px; }
  .playbtn {
    position: absolute; inset: 0; display: grid; place-items: center;
    opacity: 0; color: var(--text-1); border-radius: 50%;
  }
  .row:hover .playbtn { opacity: 1; }
  .row:hover .num, .row:hover .eq { opacity: 0; }
  .eq { position: absolute; display: flex; gap: 2px; align-items: flex-end; height: 14px; }
  .eq i { width: 3px; background: var(--accent); border-radius: 2px; animation: eq 0.9s ease-in-out infinite alternate; }
  .eq i:nth-child(2) { animation-delay: -0.3s; }
  .eq i:nth-child(3) { animation-delay: -0.6s; }
  @keyframes eq { from { height: 3px; } to { height: 14px; } }
  .row:has(.eq) .num { opacity: 0; }

  .thumb { width: 44px; height: 44px; border-radius: 10px; object-fit: cover; }
  .compact .thumb { width: 40px; height: 40px; }
  .meta { display: grid; min-width: 0; }
  .title { font-weight: 560; font-size: 14px; }
  .artist, .album { font-size: 13px; color: var(--text-2); }
  .liked { color: var(--accent); display: grid; }
  .dur { color: var(--text-3); font-size: 13px; text-align: right; }
  .more { opacity: 0; width: 32px; height: 32px; }
  /* Spec §18: under 1280px the song table drops the Album column. */
  @media (max-width: 1280px) { .album { display: none; } }
  :global([data-density='compact']) .row { padding-block: 3px; }
  :global([data-density='compact']) .thumb { width: 38px; height: 38px; border-radius: 8px; }
  .row:hover .more, .row:focus-within .more { opacity: 1; }

  .row { position: relative; }
  .quick-anchor { position: relative; flex: none; width: 0; align-self: stretch; }
  .quick {
    position: absolute; right: 4px; top: 50%;
    display: flex; gap: 2px; padding: 3px;
    border-radius: 999px;
    background: rgb(22 22 25 / 0.88);
    border: 1px solid var(--glass-line);
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.35);
    backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    opacity: 0; pointer-events: none;
    transform: translateY(-50%) translateX(6px);
    transition: opacity var(--t-fast), transform var(--t-fast);
  }
  .row:hover .quick, .row:focus-within .quick { opacity: 1; pointer-events: auto; transform: translateY(-50%); }
  .qb {
    width: 30px; height: 30px; border-radius: 50%;
    display: grid; place-items: center; color: var(--text-2);
  }
  .qb:hover { color: var(--text-1); background: rgb(255 255 255 / 0.1); }
  .qb:active { transform: scale(0.92); }
  @media (hover: none) { .quick { display: none; } }
</style>
