<script>
  import Icon from '../../components/Icon.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { S, isOffline } from '../lib/app.svelte.js';
  import { Q, runSearch, switchSource } from '../lib/search.svelte.js';

  let text = $state(Q.query);
  const sc = $derived(S.searchSource === 'soundcloud');
  function submit(event) { event.preventDefault(); runSearch(text); document.activeElement?.blur?.(); }
  // Copy a new query into the box, but never overwrite what the user types.
  let synced = Q.query;
  $effect(() => {
    const query = Q.query;
    if (query !== synced) { synced = query; text = query; }
  });
</script>

<header class="m-head"><h1>Search</h1></header>
<div class="m-scroll body">
  <div class="seg" role="group" aria-label="Source">
    <button class:active={!sc} onclick={() => switchSource('youtube')}>YouTube</button>
    <button class:active={sc} onclick={() => switchSource('soundcloud')}>SoundCloud</button>
  </div>
  <form class="field glass" onsubmit={submit}>
    <Icon name="search" size={19} />
    <input bind:value={text} placeholder="Search {sc ? 'SoundCloud' : 'YouTube Music'}" autocomplete="off" enterkeyhint="search" aria-label="Search" />
    {#if text}<button type="button" class="clear" onclick={() => { text = ''; }} aria-label="Clear"><Icon name="close" size={16} /></button>{/if}
  </form>

  {#if Q.status === 'loading'}
    <Skeleton rows={7} />
  {:else if Q.status === 'error'}
    {#if isOffline()}
      <p class="empty">You’re offline.<br />Search needs the internet. Saved songs still play.</p>
    {:else}
      <p class="empty">Neither YouTube nor SoundCloud is answering.<br />Check the connection and try again.</p>
      <button class="retry" onclick={() => runSearch(Q.query)}>Try again</button>
    {/if}
  {:else if Q.status === 'done' && !Q.results.length}
    <p class="empty">No songs found on {Q.source === 'soundcloud' ? 'SoundCloud' : 'YouTube'}.</p>
  {:else if Q.status === 'done'}
    {#if Q.note}<p class="note">{Q.note}</p>{/if}
    {#each Q.results as item (item.videoId || item.id)}
      <TrackRow {item} list={Q.results} download saved={Q.saved.includes(item.videoId || item.id)} />
    {/each}
  {:else}
    <p class="empty">Find a song, then tap it to play.<br />Long-press a song for more.</p>
  {/if}
</div>

<style>
  .note { margin: 4px 2px 10px; color: var(--text-2); font-size: 13.5px; }
  .retry { display: block; margin: 0 auto; height: 40px; padding: 0 20px; border-radius: var(--r-pill); background: rgb(255 255 255 / 0.1); color: var(--text-1); font-weight: 650; }
  .body { flex: 1; min-height: 0; padding: 4px var(--m-pad) 24px; display: block; }
  .field { display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 6px 0 16px; margin: 12px 0 8px; border-radius: var(--r-pill); color: var(--text-3); }
  .field input { flex: 1; min-width: 0; height: 100%; background: none; border: 0; outline: 0; color: var(--text-1); font: inherit; font-size: 16px; }
  .field input::placeholder { color: var(--text-3); }
  .clear { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; color: var(--text-2); }
</style>
