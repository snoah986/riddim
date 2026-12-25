<script>
  // "Combine artists" on the phone: pick 2 to 5 artists, then Create mix.
  import Icon from '../../components/Icon.svelte';
  import Cover from './Cover.svelte';
  import { showToast } from '../lib/app.svelte.js';
  import { F, playMix, blendCard, rememberBlend, suggestedArtists, findArtists } from '../lib/feed.svelte.js';
  import { artistKey } from '../../lib/mixes.js';

  const MAX = 5;
  let open = $state(false);
  let suggested = $state([]);
  let picked = $state([]);
  let query = $state('');
  let results = $state([]);
  let searching = $state(false);
  let loading = $state(false);
  let loaded = false;

  const keyOf = artistKey;
  const isPicked = (a) => picked.some((p) => keyOf(p) === keyOf(a));
  const same = (a, b) => keyOf(a) === keyOf(b);

  async function expand() {
    open = !open;
    if (!open || loaded) return;
    loaded = true;
    loading = true;
    try { suggested = (await suggestedArtists()).slice(0, 24); }
    catch { loaded = false; }
    finally { loading = false; }
  }

  function toggle(a) {
    if (isPicked(a)) { picked = picked.filter((p) => keyOf(p) !== keyOf(a)); return; }
    if (picked.length >= MAX) { showToast(`Up to ${MAX} artists`); return; }
    picked = [...picked, a];
  }

  let timer;
  let req = 0;
  function onInput() {
    clearTimeout(timer);
    const q = query.trim();
    if (q.length < 2) { results = []; searching = false; return; }
    searching = true;
    const id = ++req;
    timer = setTimeout(async () => {
      try { const found = await findArtists(q); if (id === req) results = found; }
      catch { if (id === req) results = []; }
      finally { if (id === req) searching = false; }
    }, 350);
  }

  function add(a) {
    if (!isPicked(a)) toggle(a);
    if (!suggested.some((s) => same(s, a))) suggested = [a, ...suggested];
    query = ''; results = [];
  }

  async function create() {
    if (picked.length < 2) return;
    const card = blendCard(picked);
    if (await playMix(card)) { rememberBlend(card); showToast('Playing ' + card.title); }
  }
</script>

<section class="mixer glass" class:open>
  <button class="head" onclick={expand} aria-expanded={open}>
    <span class="icon"><Icon name="shuffle" size={20} /></span>
    <span class="copy"><strong>Combine artists</strong><small>Mix 2 to {MAX} artists into one queue</small></span>
    <Icon name={open ? 'close' : 'plus'} size={18} />
  </button>

  {#if open}
    <div class="picked">
      {#each picked as a (keyOf(a))}
        <button class="chip on" onclick={() => toggle(a)} title="Remove {a.name}">
          {#if a.thumbnail}<Cover src={a.thumbnail} size={22} radius={11} icon="user" />{/if}
          {a.name} <Icon name="close" size={12} />
        </button>
      {/each}
      {#if picked.length < 2}<span class="hint">Pick {2 - picked.length} more</span>{/if}
      {#if picked.length}<button class="clear" onclick={() => (picked = [])}>Clear</button>{/if}
    </div>

    <label class="find">
      <Icon name="search" size={16} />
      <input placeholder="Find an artist" bind:value={query} oninput={onInput} enterkeyhint="search"
             onkeydown={(e) => { if (e.key === 'Enter' && query.trim().length >= 2) add(results[0] || { id: null, name: query.trim(), thumbnail: null }); }} />
    </label>
    {#if query.trim().length >= 2}
      <div class="results">
        {#if searching && !results.length}<span class="hint">Searching…</span>{/if}
        {#each results as r (keyOf(r))}
          <button class="row" onclick={() => add(r)} aria-pressed={isPicked(r)}>
            <Cover src={r.thumbnail} size={36} radius={18} icon="user" />
            <span class="ellipsis">{r.name}</span>
            {#if isPicked(r)}<Icon name="check" size={16} />{/if}
          </button>
        {/each}
        {#if !searching && !results.length}
          <button class="row" onclick={() => add({ id: null, name: query.trim(), thumbnail: null })}><span class="plus">+</span><span class="ellipsis">Add “{query.trim()}”</span></button>
        {/if}
      </div>
    {/if}

    {#if loading && !suggested.length}<span class="hint">Loading artists…</span>{/if}

    {#if suggested.length}
      <div class="suggest">
        {#each suggested as a (keyOf(a))}
          {#if !isPicked(a)}
            <button class="chip" onclick={() => toggle(a)}>
              {#if a.thumbnail}<Cover src={a.thumbnail} size={22} radius={11} icon="user" />{/if}
              {a.name}
            </button>
          {/if}
        {/each}
      </div>
    {/if}

    <button class="pill accent go" disabled={picked.length < 2 || !!F.busy} onclick={create} title={picked.length < 2 ? 'Pick at least 2 artists' : 'Create mix'}>
      {F.busy && F.busy.startsWith('blend:') ? 'Mixing…' : 'Create mix'}
    </button>
  {/if}
</section>

<style>
  .mixer { margin-top: 18px; border-radius: 22px; padding: 12px; display: grid; gap: 10px; }
  .head { display: flex; align-items: center; gap: 12px; text-align: left; width: 100%; }
  .icon { width: 42px; height: 42px; border-radius: 14px; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); flex: none; }
  .copy { flex: 1; display: grid; gap: 2px; min-width: 0; }
  .copy strong { font-size: 16px; font-weight: 700; }
  .copy small { color: var(--text-3); font-size: 13px; }
  .picked, .suggest { display: flex; flex-wrap: wrap; gap: 8px; }
  .suggest { max-height: 128px; overflow-y: auto; }
  .chip.on { background: var(--accent); color: var(--accent-ink); border-color: transparent; display: inline-flex; align-items: center; gap: 4px; }
  .hint { color: var(--text-3); font-size: 13px; align-self: center; }
  .clear { color: var(--text-3); font-size: 13px; text-decoration: underline; margin-left: auto; align-self: center; }
  .find { display: flex; align-items: center; gap: 8px; height: 42px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--glass-line); color: var(--text-3); }
  .find input { flex: 1; min-width: 0; background: none; border: 0; color: var(--text-1); font: inherit; font-size: 16px; outline: none; }
  .results { display: grid; gap: 2px; }
  .row { display: flex; align-items: center; gap: 10px; min-height: 44px; text-align: left; font-weight: 600; }
  .plus { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--glass-strong, rgb(255 255 255 / 0.1)); }
  .go { width: 100%; justify-content: center; }
</style>
