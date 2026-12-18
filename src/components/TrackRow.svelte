<script>
  import Icon from './Icon.svelte';
  import { player, current, togglePlay } from '../lib/stores/player.svelte.js';
  import { openMenu } from '../lib/stores/ui.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { art, clock } from '../lib/format.js';

  // onplay: double-click / play button. Rows never start playback on a single click.
  let { track, index = null, onplay, compact = false, showAlbum = true, menuItems = null, children = undefined } = $props();

  const isCurrent = $derived(current()?.videoId === track.videoId);
  const liked = $derived(player.liked.has(track.videoId));
  const items = () => menuItems ?? trackMenu(track);

  function play(e) {
    e?.stopPropagation();
    if (isCurrent) togglePlay(); else onplay?.();
  }
</script>

<div
  class="row"
  class:compact
  class:current={isCurrent}
  role="row"
  tabindex="0"
  ondblclick={() => onplay?.()}
  onkeydown={(e) => {
    if (e.key === 'Enter') onplay?.();
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) openMenu(e, items());
  }}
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
  {#if track.thumbnail}<img class="thumb" src={art(track.thumbnail, 96)} alt="" loading="lazy" />{/if}
  <div class="meta">
    <span class="title ellipsis">{track.title}</span>
    <span class="artist ellipsis">{track.artist}</span>
  </div>
  {#if showAlbum && !compact}<span class="album ellipsis">{track.album}</span>{/if}
  {#if liked}<span class="liked"><Icon name="heart" fill size={15} /></span>{/if}
  <span class="dur tnum">{track.duration ? clock(track.duration) : ''}</span>
  {@render children?.()}
  <button class="icon-btn more" onclick={(e) => openMenu(e, items())} aria-label="More" tabindex="-1"><Icon name="more" size={18} /></button>
</div>

<style>
  .row {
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
</style>
