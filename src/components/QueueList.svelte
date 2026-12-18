<script>
  // Up next, with drag to reorder and remove. Used by the side panel and by
  // Theatre mode. Shows the radio station and the coming DJ mix when there is one.
  import Icon from './Icon.svelte';
  import TrackRow from './TrackRow.svelte';
  import {
    player, current, jumpTo, removeAt, moveItem, clearUpNext, stopRadio, mixMode,
  } from '../lib/stores/player.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { sound, setAutoplay } from '../lib/stores/sound.svelte.js';

  /** @type {{ limit?: number, showNow?: boolean }} */
  let { limit = 0, showNow = true } = $props();

  const all = $derived(player.queue.slice(player.index + 1).map((t, i) => ({ t, i: player.index + 1 + i })));
  const upNext = $derived(limit ? all.slice(0, limit) : all);
  const mixLabel = $derived.by(() => {
    const m = player.nextMix;
    if (mixMode() !== 'dj' || !m) return '';
    if (m.kind === 'beatmatch') return `Next: DJ mix, beat-matched ${m.fromBpm} → ${m.toBpm} BPM`;
    return `Next: DJ blend on the bar (${m.fromBpm} → ${m.toBpm} BPM)`;
  });
  let dragFrom = $state(null);
  let dragOver = $state(null);

  function drop(to) {
    if (dragFrom !== null && to !== null) moveItem(dragFrom, to);
    dragFrom = dragOver = null;
  }
</script>

{#if current()}
  {#if showNow}
    <h4>Now playing</h4>
    <TrackRow track={current()} compact showAlbum={false} menuItems={trackMenu(current(), { inPlayer: true })} />
  {/if}
  {#if player.radio}
    <div class="radio">
      <Icon name="radio" size={15} />
      <span class="ellipsis grow">Radio · {player.radio.title || 'Station'}</span>
      <button class="text" onclick={stopRadio} title="Stop adding similar songs">Stop</button>
    </div>
  {/if}
  {#if mixLabel}<p class="mix">{mixLabel}</p>{/if}
  <div class="head">
    <h4>Up next</h4>
    {#if all.length}<button class="text" onclick={clearUpNext}>Clear</button>{/if}
  </div>
  {#if upNext.length}
    <ul>
      {#each upNext as { t, i } (t.videoId + ':' + i)}
        <li
          draggable="true"
          class:over={dragOver === i}
          class:dragging={dragFrom === i}
          ondragstart={(e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
          ondragover={(e) => { e.preventDefault(); dragOver = i; }}
          ondragleave={() => dragOver === i && (dragOver = null)}
          ondrop={(e) => { e.preventDefault(); drop(i); }}
          ondragend={() => (dragFrom = dragOver = null)}
        >
          <TrackRow track={t} compact showAlbum={false} onplay={() => jumpTo(i)}>
            {#if t.requestedBy}<span class="guest ellipsis" title="Requested by {t.requestedBy}">{t.requestedBy}</span>{/if}
            <button class="icon-btn rm" onclick={(e) => { e.stopPropagation(); removeAt(i); }} aria-label="Remove from queue"><Icon name="close" size={14} /></button>
          </TrackRow>
        </li>
      {/each}
    </ul>
    {#if limit && all.length > limit}<p class="note more">+ {all.length - limit} more</p>{/if}
  {:else if player.radio}
    <p class="empty">Finding similar songs…</p>
  {:else}
    <p class="empty">Nothing queued. Right-click a song and choose <b>Play next</b>, <b>Add to queue</b> or <b>Start radio</b>.</p>
  {/if}
  {#if !player.radio}
    <p class="note">{#if sound.autoplay}Autoplay is on: play any song on its own and similar songs keep coming.{:else}Autoplay is off. <button class="text" onclick={() => setAutoplay(true)}>Turn on</button>{/if}</p>
  {/if}
{:else}
  <p class="empty">Your queue is empty. Play something and it shows up here.</p>
{/if}

<style>
  h4 { margin: var(--s4) var(--s3) var(--s2); font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-3); }
  .head { display: flex; align-items: center; justify-content: space-between; padding-right: var(--s3); }
  .text { color: var(--text-2); font-size: 12.5px; font-weight: 600; }
  .head .text { margin-top: var(--s2); }
  .text:hover { color: var(--text-1); }
  ul { list-style: none; margin: 0; padding: 0; }
  li { border-radius: var(--r-row); transition: box-shadow var(--t-fast); }
  li.over { box-shadow: inset 0 2px 0 var(--accent); }
  li.dragging { opacity: 0.4; }
  .rm { width: 28px; height: 28px; opacity: 0; }
  li:hover .rm { opacity: 1; }
  .empty, .note { color: var(--text-3); font-size: 13px; padding: 0 var(--s3); }
  .empty b { color: var(--text-2); }
  .note { margin-top: var(--s6); font-size: 12px; }
  .note.more { margin-top: var(--s2); }
  .guest { max-width: 80px; flex: none; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgb(var(--accent-rgb) / 0.16); color: var(--accent); }
  .radio {
    display: flex; align-items: center; gap: 8px;
    margin: var(--s3) var(--s2) 0; padding: 8px 12px; border-radius: var(--r-row);
    background: rgb(var(--accent-rgb) / 0.14); color: var(--text-1);
    font-size: 12.5px; font-weight: 650;
  }
  .radio :global(svg) { color: var(--accent); flex: none; }
  .grow { flex: 1; min-width: 0; }
  .mix { margin: var(--s2) var(--s3) 0; font-size: 11.5px; font-weight: 600; color: var(--text-3); }
</style>
