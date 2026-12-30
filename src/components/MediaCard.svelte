<script>
  // Square / circle / 16:9 glass card with an album-tinted glow on hover.
  // Single click opens (after a short delay when double-click also plays),
  // double-click plays, right-click opens the context menu.
  import Icon from './Icon.svelte';
  import { openMenu } from '../lib/stores/ui.svelte.js';
  import { art } from '../lib/format.js';
  import { extractPalette } from '../lib/color/palette.js';
  import { openPlaylistPicker } from '../lib/stores/library.svelte.js';
  import { addToQueue } from '../lib/stores/player.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { warmOnHover } from '../lib/warm.js';

  let {
    title = '', subtitle = '', image = null, round = false, wide = false,
    onopen = null, onplay = null, onartist = null, menu = null, playing = false, playTitle = 'Play',
    // A song card: shows Add to playlist / Add to queue on hover.
    track = null,
  } = $props();

  function stop(e) { e.stopPropagation(); clearTimeout(clickTimer); clickTimer = null; }

  let tint = $state(null);
  let requesting = false;
  const tintCache = new Map();
  let clickTimer = null;

  function hexToRgb(h) {
    const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
  }

  async function ensureTint() {
    if (tint || !image || requesting) return;
    if (tintCache.has(image)) { tint = tintCache.get(image); return; }
    requesting = true;
    try {
      const p = await extractPalette(art(image, 160));
      const rgb = hexToRgb(p?.accent);
      if (rgb) tintCache.set(image, rgb);
      if (rgb) tint = rgb;
    } catch { /* cross-origin or offline art: fall back to the live accent */ }
    finally { requesting = false; }
  }

  function open() {
    if (!onopen) { onplay?.(); return; }
    if (!onplay) { onopen(); return; }
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => { clickTimer = null; onopen(); }, 220);
  }
  function dbl(e) {
    e.stopPropagation();
    clearTimeout(clickTimer);
    clickTimer = null;
    if (onopen && onplay) onplay();
    else onopen?.();
  }
  function key(e) {
    if (e.key === 'Enter') { clearTimeout(clickTimer); clickTimer = null; onopen ? onopen() : onplay?.(); }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) context(e);
    else if (e.key === ' ' && onplay) { e.preventDefault(); onplay(); }
  }
  // A song card always gets the song menu, even where the page gave none.
  function context(e) {
    if (menu) openMenu(e, menu());
    else if (track) openMenu(e, trackMenu(track));
  }
  const hover = warmOnHover(() => track);
</script>

<div
  class="card"
  class:round
  class:wide
  role="button"
  tabindex="0"
  style:--card-rgb={tint || 'var(--accent-rgb)'}
  onclick={open}
  ondblclick={dbl}
  onpointerenter={() => { ensureTint(); if (track) hover.enter(); }}
  onpointerleave={hover.leave}
  onkeydown={key}
  oncontextmenu={context}
>
  <div class="art">
    {#if image}
      <img src={art(image, 360)} srcset="{art(image, 360)} 360w, {art(image, 720)} 720w" sizes="(min-width: 2400px) 340px, 230px"
           alt="" loading="lazy" decoding="async" draggable="false" />
    {:else}
      <span class="ph"><Icon name={round ? 'user' : 'music'} size={26} /></span>
    {/if}
    {#if onplay}
      <button class="playbtn" aria-label={playTitle} title={playTitle} tabindex="-1"
              onclick={(e) => { e.stopPropagation(); clearTimeout(clickTimer); clickTimer = null; onplay(); }}>
        <Icon name={playing ? 'pause' : 'play'} size={20} />
      </button>
    {/if}
    {#if track}
      <span class="quick">
        <button class="qb" aria-label="Add to playlist" title="Add to playlist" tabindex="-1"
                onclick={(e) => { stop(e); openPlaylistPicker(e, track); }} ondblclick={stop}><Icon name="listAdd" size={17} /></button>
        <button class="qb" aria-label="Add to queue" title="Add to queue" tabindex="-1"
                onclick={(e) => { stop(e); addToQueue(track); }} ondblclick={stop}><Icon name="queue" size={17} /></button>
      </span>
    {/if}
  </div>
  {#if title}
    <div class="text">
      <button class="t link-btn ellipsis" onclick={(e) => { stop(e); if (onopen) onopen(); else onplay?.(); }}
              ondblclick={stop} title={title}>{title}</button>
      {#if subtitle}
        {#if onartist}
          <button class="s link-btn ellipsis" onclick={(e) => { stop(e); onartist(); }} ondblclick={stop} title={subtitle}>{subtitle}</button>
        {:else}
          <span class="s ellipsis">{subtitle}</span>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .card { display: grid; gap: var(--s2); text-align: left; min-width: 0; cursor: default; border-radius: var(--r-card); }
  .art {
    position: relative; aspect-ratio: 1; border-radius: var(--r-card); overflow: hidden;
    background: rgb(255 255 255 / 0.05);
    border: 1px solid var(--glass-line);
    transition: transform var(--t-page) var(--ease-spring), box-shadow var(--t-page) var(--ease-out), border-color var(--t-fast);
  }
  .round .art { border-radius: 50%; }
  .wide .art { aspect-ratio: 16 / 9; }
  .art img { width: 100%; height: 100%; object-fit: cover; }
  .ph { position: absolute; inset: 0; display: grid; place-items: center; color: var(--text-3); }
  .card:hover .art, .card:focus-visible .art {
    transform: translateY(-4px);
    border-color: rgb(var(--card-rgb) / 0.35);
    box-shadow: 0 18px 40px rgb(0 0 0 / 0.5), 0 0 0 1px rgb(var(--card-rgb) / 0.3), 0 10px 46px rgb(var(--card-rgb) / 0.34);
  }
  .card:focus-visible { outline: none; }
  .card:focus-visible .art { outline: 2px solid var(--accent); outline-offset: 3px; }
  .card:focus-visible .t { color: var(--accent); }
  .playbtn {
    position: absolute; right: var(--s3); bottom: var(--s4);
    width: 46px; height: 46px; border-radius: 50%;
    display: grid; place-items: center;
    background: var(--accent); color: var(--accent-ink);
    box-shadow: 0 10px 26px rgb(var(--card-rgb) / 0.4), 0 4px 12px rgb(0 0 0 / 0.45);
    opacity: 0; transform: translateY(8px) scale(0.92);
    transition: opacity var(--t-fast), transform var(--t-page) var(--ease-spring);
  }
  .card:hover .playbtn, .card:focus-within .playbtn { opacity: 1; transform: none; }
  .playbtn:hover { filter: brightness(1.08); }
  .playbtn:active { transform: scale(0.94); }
  .quick {
    position: absolute; top: var(--s2); right: var(--s2);
    display: flex; gap: 4px;
    opacity: 0; transform: translateY(-4px);
    transition: opacity var(--t-fast), transform var(--t-fast);
  }
  .card:hover .quick, .card:focus-within .quick { opacity: 1; transform: none; }
  .qb {
    width: 32px; height: 32px; border-radius: 50%;
    display: grid; place-items: center; color: #fff;
    background: rgb(10 10 12 / 0.62);
    backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    border: 1px solid rgb(255 255 255 / 0.14);
  }
  .qb:hover { background: rgb(10 10 12 / 0.82); }
  .qb:active { transform: scale(0.92); }
  @media (hover: none) { .quick { display: none; } }
  .text { display: grid; min-width: 0; gap: 1px; }
  .t { font-weight: 600; font-size: 14px; }
  .s { font-size: 13px; color: var(--text-2); }
</style>
