<script>
  // "Combine artists": pick 2 to 5 artists (suggested from your listening, or
  // found by name) and Riddim deals their songs round-robin into one queue
  // (POST /api/mix/compile). Each blend is remembered for "Your blends".
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { api } from '../lib/api.js';
  import { art } from '../lib/format.js';
  import { session } from '../lib/stores/session.svelte.js';
  import { library } from '../lib/stores/library.svelte.js';
  import { toast } from '../lib/stores/ui.svelte.js';
  import { playMixCard } from '../lib/playMix.js';
  import { blendCard, rememberBlend } from '../lib/stores/blends.svelte.js';
  import { artistKey } from '../lib/mixes.js';

  let { seeds = [] } = $props();

  const MAX = 5;
  let suggested = $state([]);
  let picked = $state([]);
  let query = $state('');
  let results = $state([]);
  let searching = $state(false);
  let busy = $state(false);
  let loaded = false;

  const keyOf = artistKey;
  const isPicked = (a) => picked.some((p) => keyOf(p) === keyOf(a));

  // Suggestions: the backend's artist list, topped up from favourites and Home's top artists.
  $effect(() => {
    if (session.phase !== 'app' || loaded) return;
    loaded = true;
    api.discoverArtists()
      .then((res) => merge(res?.artists || []))
      .catch(() => { /* fall back to what Home already has */ });
  });
  $effect(() => { const list = [...library.favoriteArtists, ...seeds]; untrack(() => merge(list)); });

  function merge(list) {
    const seen = new Set(suggested.map(keyOf));
    const add = [];
    for (const a of list) {
      const name = (a?.name || a?.title || '').trim();
      const item = { id: a?.id || null, name, thumbnail: a?.thumbnail || null };
      const key = keyOf(item);
      if (!name || seen.has(key)) continue;
      seen.add(key);
      add.push(item);
    }
    if (add.length) suggested = [...suggested, ...add].slice(0, 30);
  }

  function toggle(a) {
    if (isPicked(a)) { picked = picked.filter((p) => keyOf(p) !== keyOf(a)); return; }
    if (picked.length >= MAX) { toast(`A blend takes up to ${MAX} artists.`); return; }
    picked = [...picked, a];
  }

  let timer;
  let ctl;
  function onInput() {
    clearTimeout(timer);
    ctl?.abort();
    const q = query.trim();
    if (q.length < 2) { results = []; searching = false; return; }
    searching = true;
    timer = setTimeout(async () => {
      ctl = new AbortController();
      try {
        const res = await api.search(q, 'artists', ctl.signal);
        results = (res?.results || []).filter((r) => r.type === 'artist' && r.title)
          .slice(0, 6).map((r) => ({ id: r.id || null, name: r.title, thumbnail: r.thumbnail || null }));
      } catch (err) {
        if (err?.name !== 'AbortError') results = [];
      } finally { searching = false; }
    }, 300);
  }

  function addResult(a) {
    if (!isPicked(a)) toggle(a);
    merge([a]);
    query = ''; results = [];
  }

  function clear() {
    picked = [];
  }

  function onKey(e) {
    if (e.key === 'Enter' && results[0]) { e.preventDefault(); addResult(results[0]); }
    else if (e.key === 'Enter' && query.trim().length >= 2) {
      e.preventDefault(); addResult({ id: null, name: query.trim(), thumbnail: null });
    } else if (e.key === 'Escape') { query = ''; results = []; }
  }

  async function create() {
    if (picked.length < 2 || busy) return;
    busy = true;
    const card = blendCard(picked);
    const ok = await playMixCard(card);
    busy = false;
    if (ok) { rememberBlend(card); toast(`Playing ${card.title}`); }
  }
</script>

<section class="mixer glass cols" aria-labelledby="mixer-title">
  <header>
    <div>
      <h2 id="mixer-title" class="display">Combine artists</h2>
      <p>Pick 2 to {MAX} artists and Riddim mixes their songs into one queue.</p>
    </div>
    <div class="actions">
      {#if picked.length}<button class="btn-pill" onclick={clear} disabled={busy}>Clear</button>{/if}
      <button class="btn-pill btn-accent" disabled={picked.length < 2 || busy} onclick={create}>
        {#if busy}<span class="spin"></span>Mixing…{:else}<Icon name="shuffle" size={18} />Create mix{/if}
      </button>
    </div>
  </header>

  <div class="picked" aria-live="polite">
    {#each picked as a (keyOf(a))}
      <button class="pick on" onclick={() => toggle(a)} title="Remove {a.name}">
        {#if a.thumbnail}<img src={art(a.thumbnail, 96)} alt="" />{:else}<span class="ini">{a.name[0]}</span>{/if}
        <span class="ellipsis">{a.name}</span><Icon name="close" size={14} />
      </button>
    {/each}
    {#each Array(Math.max(0, 2 - picked.length)) as _, i (i)}
      <span class="slot">Artist {picked.length + i + 1}</span>
    {/each}
    <div class="find">
      <Icon name="search" size={16} />
      <input placeholder="Add any artist" bind:value={query} oninput={onInput} onkeydown={onKey}
             aria-label="Find an artist to add" disabled={picked.length >= MAX} />
      {#if query.trim().length >= 2}
        <div class="results glass" role="listbox">
          {#if searching && !results.length}<span class="hint">Searching…</span>{/if}
          {#each results as r (keyOf(r))}
            <button role="option" aria-selected={isPicked(r)} onclick={() => addResult(r)}>
              {#if r.thumbnail}<img src={art(r.thumbnail, 96)} alt="" />{:else}<span class="ini">{r.name[0]}</span>{/if}
              <span class="ellipsis">{r.name}</span>
            </button>
          {/each}
          {#if !searching && !results.length}
            <button onclick={() => addResult({ id: null, name: query.trim(), thumbnail: null })}>
              <span class="ini">+</span><span class="ellipsis">Add “{query.trim()}”</span>
            </button>
          {/if}
        </div>
      {/if}
    </div>
  </div>

  {#if suggested.length}
    <div class="suggest">
                {#each suggested as a (keyOf(a))}
            {#if !isPicked(a)}
              <button class="pick" onclick={() => toggle(a)} title="Add {a.name}">
            {#if a.thumbnail}<img src={art(a.thumbnail, 96)} alt="" loading="lazy" />{:else}<span class="ini">{a.name[0]}</span>{/if}
            <span class="ellipsis">{a.name}</span><Icon name="plus" size={14} />
          </button>
        {/if}
      {/each}
    </div>
  {/if}
</section>

<style>
  .mixer { border-radius: 24px; padding: var(--s6); display: grid; gap: var(--s4); }
  header { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); flex-wrap: wrap; }
  h2 { margin: 0; font-size: 21px; font-weight: 650; letter-spacing: -0.02em; }
  header p { margin: 4px 0 0; color: var(--text-2); font-size: 14px; }
  header .actions { display: flex; align-items: center; gap: var(--s2); }
  header .btn-pill:disabled { opacity: 0.45; pointer-events: none; }
  .picked, .suggest { display: flex; flex-wrap: wrap; gap: var(--s2); align-items: center; }
  .suggest { max-height: 92px; overflow: hidden; mask-image: linear-gradient(#000 70%, transparent); }
  .pick, .slot {
    display: inline-flex; align-items: center; gap: var(--s2); height: 40px; max-width: 240px;
    padding: 0 var(--s3) 0 4px; border-radius: 999px;
    background: var(--glass-strong); border: 1px solid var(--glass-line); font-weight: 600; font-size: 14px;
    transition: background var(--t-fast), transform var(--t-fast);
  }
  .pick:hover { background: var(--glass-hover); }
  .pick:active { transform: scale(0.96); }
  .pick.on { background: rgb(var(--accent-rgb) / 0.22); border-color: rgb(var(--accent-rgb) / 0.55); }
  .slot { padding: 0 var(--s4); color: var(--text-3); border-style: dashed; background: none; font-weight: 500; }
  .pick img, .ini, .results img { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; flex: none; }
  .ini { display: grid; place-items: center; background: rgb(var(--accent-rgb) / 0.3); font-weight: 700; }
  .find { position: relative; display: inline-flex; align-items: center; gap: var(--s2); height: 40px; padding: 0 var(--s3); border-radius: 999px; border: 1px solid var(--glass-line); color: var(--text-3); min-width: 200px; flex: 1; max-width: 320px; }
  .find input { flex: 1; min-width: 0; background: none; border: 0; color: var(--text-1); font: inherit; font-size: 14px; outline: none; }
  .results { position: absolute; z-index: 20; top: calc(100% + 6px); left: 0; right: 0; border-radius: 16px; padding: 6px; display: grid; gap: 2px; box-shadow: 0 18px 50px rgb(0 0 0 / 0.5); }
  .results button { display: flex; align-items: center; gap: var(--s2); padding: 4px 8px 4px 4px; border-radius: 10px; text-align: left; color: var(--text-1); font-weight: 600; font-size: 14px; }
  .results button:hover { background: var(--glass-hover); }
  .hint { padding: 8px; color: var(--text-3); font-size: 13px; }
  .spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 700ms linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
