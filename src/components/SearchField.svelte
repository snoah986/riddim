<script>
  import Icon from './Icon.svelte';
  import { search, setQuery, remember, forget, clearRecent, toggleSource } from '../lib/stores/search.svelte.js';
  import { ui, go } from '../lib/stores/ui.svelte.js';
  import { playTrack } from '../lib/stores/player.svelte.js';
  import { art } from '../lib/format.js';
  import { songMenu } from '../lib/songMenu.js';

  let input = $state();
  let focused = $state(false);
  let active = $state(-1);

  const quick = $derived((search.results?.songs || search.soundcloud?.songs || []).slice(0, 3));
  const showRecent = $derived(focused && !search.query.trim() && search.recent.length > 0);
  const showQuick = $derived(focused && search.query.trim() && quick.length > 0);
  const open = $derived(showRecent || showQuick);
  const options = $derived(showRecent ? search.recent.map((q) => ({ kind: 'recent', q })) : quick.map((t) => ({ kind: 'track', t })));

  export function focus() { input?.focus(); input?.select(); }

  function onInput(e) {
    const q = e.currentTarget.value;
    setQuery(q);
    active = -1;
    if (q.trim() && ui.route.name !== 'search') go('search');
  }

  function choose(opt) {
    if (!opt) return;
    if (opt.kind === 'recent') { setQuery(opt.q, { immediate: true }); go('search'); remember(opt.q); }
    else { playTrack(opt.t); remember(search.query); input.blur(); }
  }

  function onKey(e) {
    if (e.key === 'ArrowDown' && open) { e.preventDefault(); active = (active + 1) % options.length; }
    else if (e.key === 'ArrowUp' && open) { e.preventDefault(); active = (active - 1 + options.length) % options.length; }
    else if (e.key === 'Enter') {
      if (active >= 0) choose(options[active]);
      else if (search.query.trim()) { remember(search.query); setQuery(search.query, { immediate: true }); go('search'); input.blur(); }
    } else if (e.key === 'Escape') {
      if (search.query) setQuery(''); else input.blur();
    }
  }
</script>

<div class="field" class:focused>
  <span class="glyph"><Icon name="search" size={18} /></span>
  <input
    bind:this={input}
    data-search-input
    type="text"
    spellcheck="false"
    autocomplete="off"
    placeholder={search.source === 'soundcloud' ? 'Search SoundCloud' : 'Search songs, artists, albums'}
    value={search.query}
    oninput={onInput}
    onkeydown={onKey}
    onfocus={() => (focused = true)}
    onblur={() => setTimeout(() => (focused = false), 120)}
    aria-label="Search"
    aria-expanded={open}
    aria-controls="search-dropdown"
    role="combobox"
  />
  {#if search.query}
    <button class="clear icon-btn" aria-label="Clear search" onmousedown={(e) => e.preventDefault()} onclick={() => { setQuery(''); input.focus(); }}><Icon name="close" size={15} /></button>
  {:else}
    <kbd>Ctrl K</kbd>
  {/if}
  <button class="src" class:sc={search.source === 'soundcloud'}
          title={search.source === 'soundcloud' ? 'Searching SoundCloud. Click for YouTube.' : 'Searching YouTube. Click for SoundCloud.'}
          aria-label={search.source === 'soundcloud' ? 'Search YouTube instead' : 'Search SoundCloud instead'}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => { toggleSource(); if (search.query.trim() && ui.route.name !== 'search') go('search'); }}>
    {search.source === 'soundcloud' ? 'SoundCloud' : 'YouTube'}
  </button>

  {#if open}
    <div class="dropdown glass" id="search-dropdown" role="listbox">
      {#if showRecent}
        <div class="head"><span>Recent searches</span><button onmousedown={(e) => e.preventDefault()} onclick={clearRecent}>Clear all</button></div>
        {#each search.recent as q, i (q)}
          <div class="opt" class:active={i === active} role="option" aria-selected={i === active} tabindex="-1"
               onmousedown={(e) => e.preventDefault()} onclick={() => choose({ kind: 'recent', q })} onkeydown={() => {}}>
            <Icon name="search" size={16} />
            <span class="ellipsis">{q}</span>
            <button class="x icon-btn" aria-label="Remove {q}" onclick={(e) => { e.stopPropagation(); forget(q); }}><Icon name="close" size={13} /></button>
          </div>
        {/each}
      {:else}
        <div class="head"><span>Quick play</span></div>
        {#each quick as t, i (t.videoId)}
          <div class="opt track" class:active={i === active} role="option" aria-selected={i === active} tabindex="-1" use:songMenu={t}
               onmousedown={(e) => e.preventDefault()} onclick={() => choose({ kind: 'track', t })} onkeydown={() => {}}>
            {#if t.thumbnail}<img src={art(t.thumbnail, 96)} alt="" />{/if}
            <span class="meta"><span class="ellipsis">{t.title}</span><small class="ellipsis">{t.artist}</small></span>
            <Icon name="play" size={14} />
          </div>
        {/each}
      {/if}
    </div>
  {/if}
</div>

<style>
  .field {
    position: relative;
    width: 100%;
    height: 40px;
    display: flex; align-items: center; gap: var(--s2);
    padding: 0 var(--s2) 0 var(--s4);
    border-radius: var(--r-pill);
    background: rgb(255 255 255 / 0.07);
    border: 1px solid var(--glass-line);
    transition: background var(--t-fast), border-color var(--t-fast), box-shadow var(--t-fast);
  }
  .field:hover { background: rgb(255 255 255 / 0.1); }
  .field.focused { background: rgb(255 255 255 / 0.12); border-color: rgb(var(--accent-rgb) / 0.55); box-shadow: 0 0 0 4px rgb(var(--accent-rgb) / 0.12); }
  .glyph { color: var(--text-3); display: grid; }
  input {
    flex: 1; min-width: 0; height: 100%;
    background: none; border: 0; color: var(--text-1);
    font: inherit; font-size: 14px;
  }
  input::placeholder { color: var(--text-3); }
  input:focus-visible { outline: none; } /* the whole field shows focus instead */
  kbd {
    font: 600 11px var(--font); color: var(--text-3);
    padding: 3px 8px; border-radius: 8px; border: 1px solid var(--glass-line);
    margin-right: var(--s1);
  }
  .clear { width: 28px; height: 28px; }
  .src {
    flex: none; height: 28px; padding: 0 var(--s3); border-radius: var(--r-pill);
    font: 650 12px var(--font); color: var(--text-2);
    background: rgb(255 255 255 / 0.08); border: 1px solid var(--glass-line);
    transition: background var(--t-fast), color var(--t-fast);
  }
  .src:hover { background: rgb(255 255 255 / 0.14); color: var(--text-1); }
  .src.sc { background: #ff5500; border-color: transparent; color: #fff; }

  .dropdown {
    position: absolute; top: calc(100% + 8px); left: 0; right: 0;
    border-radius: 18px; padding: var(--s2);
    box-shadow: var(--shadow-float);
    background-color: rgb(16 16 18 / 0.86);
    animation: drop var(--t-page) var(--ease-out);
  }
  @keyframes drop { from { opacity: 0; transform: translateY(-4px) scale(0.99); } }
  .head { display: flex; justify-content: space-between; padding: var(--s2) var(--s3); color: var(--text-3); font-size: var(--fs-caption); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }
  .head button { color: var(--text-2); font-size: var(--fs-caption); text-transform: none; letter-spacing: 0; }
  .head button:hover { color: var(--text-1); }
  .opt {
    display: flex; align-items: center; gap: var(--s3);
    padding: var(--s2) var(--s3); border-radius: 12px;
    color: var(--text-2); font-size: 14px;
  }
  .opt:hover, .opt.active { background: rgb(255 255 255 / 0.08); color: var(--text-1); }
  .opt span.ellipsis { flex: 1; }
  .opt .x { width: 26px; height: 26px; opacity: 0; }
  .opt:hover .x { opacity: 1; }
  .track img { width: 36px; height: 36px; border-radius: 8px; object-fit: cover; }
  .meta { flex: 1; display: grid; min-width: 0; }
  .meta small { color: var(--text-3); font-size: var(--fs-caption); }
</style>
