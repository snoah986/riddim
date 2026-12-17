<script>
  import Icon from '../../components/Icon.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { S } from '../lib/app.svelte.js';
  import { Q, runSearch, switchSource } from '../lib/search.svelte.js';

  let text = $state(Q.query);
  const sc = $derived(S.searchSource === 'soundcloud');
  function submit(event) { event.preventDefault(); runSearch(text); document.activeElement?.blur?.(); }
  $effect(() => { if (Q.query && Q.query !== text) text = Q.query; });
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
    <p class="empty">{#if Q.source === 'soundcloud'}SoundCloud unavailable.<br />Switch back to YouTube and try again.{:else}Search failed.<br />Check the connection and try again.{/if}</p>
  {:else if Q.status === 'done' && !Q.results.length}
    <p class="empty">No songs found on {Q.source === 'soundcloud' ? 'SoundCloud' : 'YouTube'}.</p>
  {:else if Q.status === 'done'}
    {#each Q.results as item (item.videoId || item.id)}
      <TrackRow {item} list={Q.results} download saved={Q.saved.includes(item.videoId || item.id)} />
    {/each}
  {:else}
    <p class="empty">Find a song, then tap it to play.<br />Long-press a song for more.</p>
  {/if}
</div>

<style>
  .body { flex: 1; min-height: 0; padding: 4px var(--m-pad) 24px; display: block; }
  .field { display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 6px 0 16px; margin: 12px 0 8px; border-radius: var(--r-pill); color: var(--text-3); }
  .field input { flex: 1; min-width: 0; height: 100%; background: none; border: 0; outline: 0; color: var(--text-1); font: inherit; font-size: 16px; }
  .field input::placeholder { color: var(--text-3); }
  .clear { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; color: var(--text-2); }
</style>
