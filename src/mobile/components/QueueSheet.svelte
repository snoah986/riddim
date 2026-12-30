<script>
  // Up next: the phone's own queue while it plays, otherwise the computer's.
  // Big rows that are easy to edit: drag the grip to move a song (the list
  // scrolls at its edges), ⤒ plays it next, ✕ drops it, tap a row to play it.
  import Icon from '../../components/Icon.svelte';
  import Cover from './Cover.svelte';
  import { S, editQueue, playQueueItem, suppressClicks, stopRadio, openArtist } from '../lib/app.svelte.js';

  const items = $derived(S.local ? S.localQueue : (S.rs.queue || []));
  const playingId = $derived(String((S.local || S.rs.current_track || {}).videoId || (S.local || S.rs.current_track || {}).id || ''));
  const playingIndex = $derived(S.local ? S.localIndex : items.findIndex((it) => String(it.videoId || it.id || '') === playingId));
  const upCount = $derived(Math.max(0, items.length - 1 - Math.max(-1, playingIndex)));
  let drag = $state(null);   // { from, to, dy }
  let rowEls = [];
  let listEl = $state();
  const ROW = 72;

  function startDrag(event, index) {
    event.preventDefault();
    if (items.length < 2) return;
    const startY = event.clientY;
    const startScroll = listEl ? listEl.scrollTop : 0;
    let lastY = startY, raf = 0;
    drag = { from: index, to: index, dy: 0 };
    try { navigator.vibrate?.(8); } catch { /* ignore */ }
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* older browsers */ }
    const grip = event.currentTarget;
    const update = () => {
      const dy = lastY - startY + ((listEl ? listEl.scrollTop : 0) - startScroll);
      const to = Math.max(0, Math.min(items.length - 1, index + Math.round(dy / ROW)));
      drag = { from: index, to, dy };
    };
    const edge = () => {
      if (!drag || !listEl) return;
      const box = listEl.getBoundingClientRect();
      const speed = lastY < box.top + 56 ? -9 : lastY > box.bottom - 56 ? 9 : 0;
      if (speed) { listEl.scrollTop += speed; update(); }
      raf = requestAnimationFrame(edge);
    };
    raf = requestAnimationFrame(edge);
    const move = (e) => { lastY = e.clientY; update(); };
    const end = () => {
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      const d = drag;
      drag = null;
      suppressClicks(350);
      if (d && d.to !== d.from) editQueue('move', { from: d.from, to: d.to });
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }

  function shiftFor(i) {
    if (!drag || i === drag.from) return 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -ROW;
    if (drag.from > drag.to && i < drag.from && i >= drag.to) return ROW;
    return 0;
  }

  function playNext(index) {
    const to = playingIndex + 1;
    if (index <= to) return;
    editQueue('move', { from: index, to });
  }
</script>

{#if S.drawer === 'queue'}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="sheet-scrim" onclick={() => { S.drawer = null; }}></div>
  <section class="sheet queue" aria-label="Up next">
    <div class="handle"></div>
    <div class="head">
      <h2>Up next{#if upCount}<span class="count">{upCount}</span>{/if}</h2>
      <button class="done" onclick={() => { S.drawer = null; }}>Done</button>
    </div>
    {#if S.local && S.radio}
      <div class="radio"><Icon name="radio" size={17} /><span class="grow ellipsis">Radio · {S.radio.title || 'Station'}</span><button class="stop" onclick={stopRadio}>Stop</button></div>
    {/if}
    {#if upCount}
      <div class="tools">
        {#if S.local && upCount > 1}<button class="chip" onclick={() => editQueue('shuffle', null)}><Icon name="shuffle" size={16} />Shuffle</button>{/if}
        <button class="chip" onclick={() => editQueue('clear', null)}><Icon name="trash" size={16} />Clear</button>
        <span class="tip">Hold ≡ and drag to move</span>
      </div>
    {/if}
    <div class="m-scroll list" bind:this={listEl} class:dragging={!!drag}>
      {#each items as item, index (String(item.videoId || item.id) + ':' + index)}
        {@const id = String(item.videoId || item.id || '')}
        <div
          class="qrow"
          class:current={id === playingId}
          class:lifted={drag?.from === index}
          bind:this={rowEls[index]}
          style:transform={drag ? `translateY(${drag.from === index ? drag.dy : shiftFor(index)}px)` : undefined}
        >
          <button class="grip" onpointerdown={(e) => startDrag(e, index)} aria-label="Move song"><Icon name="grip" size={22} /></button>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="tap" role="button" tabindex="0" onclick={() => playQueueItem(items, index)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playQueueItem(items, index); } }}>
            <Cover src={item.thumbnail} size={52} radius={10} />
            <span class="copy">
              <strong class="ellipsis">{item.title || 'Untitled'}</strong>
              <small class="ellipsis">{#if item.artist}<button class="artist-link" onclick={(e) => { e.stopPropagation(); openArtist({ id: item.artistId, name: item.artist, thumbnail: item.thumbnail }); }} title="Go to {item.artist}">{item.artist}</button>{/if}</small>
            </span>
          </div>
          {#if index > playingIndex + 1}
            <button class="act" onclick={(e) => { e.stopPropagation(); playNext(index); }} aria-label="Play next"><Icon name="toTop" size={20} /></button>
          {/if}
          {#if id !== playingId}
            <button class="act del" onclick={(e) => { e.stopPropagation(); editQueue('remove', id); }} aria-label="Remove from queue"><Icon name="close" size={20} /></button>
          {/if}
        </div>
      {:else}
        <p class="empty">Your queue is empty.</p>
      {/each}
    </div>
  </section>
{/if}

<style>
  .radio { display: flex; align-items: center; gap: 10px; margin: 0 16px 8px; padding: 10px 14px; border-radius: 14px; background: color-mix(in srgb, var(--accent) 18%, transparent); font-size: 14px; font-weight: 650; }
  .radio .grow { flex: 1; min-width: 0; }
  .radio .stop { font-weight: 700; opacity: 0.8; padding: 4px 6px; }
  .queue { z-index: 61; height: 90svh; max-height: 90svh; display: flex; flex-direction: column; }
  .head { display: flex; align-items: center; justify-content: space-between; padding: 0 8px 6px 14px; }
  h2 { font-size: 22px; font-weight: 700; font-variation-settings: var(--display); display: flex; align-items: center; gap: 8px; }
  .count { font-size: 13px; font-weight: 700; padding: 2px 9px; border-radius: 999px; background: var(--glass-hover); color: var(--text-2); }
  .done { height: 44px; padding: 0 12px; color: var(--accent); font-weight: 700; font-size: 16px; }
  .tools { display: flex; align-items: center; gap: 8px; padding: 0 14px 10px; }
  .tools .chip { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; }
  .tip { margin-left: auto; font-size: 12px; color: var(--text-3); }
  .list { min-height: 0; flex: 1; padding: 0 4px 16px; overscroll-behavior: contain; }
  .list.dragging { touch-action: none; }
  .qrow { display: flex; align-items: center; gap: 2px; height: 72px; border-radius: 16px; background: transparent; transition: transform 160ms ease-out; }
  .qrow.current { background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .qrow.current strong { color: var(--accent); }
  .qrow.lifted { position: relative; z-index: 2; transition: none; background: var(--glass-hover); box-shadow: var(--shadow-float); }
  .grip { display: grid; place-items: center; width: 48px; height: 64px; color: var(--text-2); touch-action: none; }
  .tap { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; text-align: left; height: 100%; cursor: pointer; }
  .copy { min-width: 0; display: grid; gap: 2px; }
  .artist-link { display: inline; padding: 0; border: 0; background: none; color: var(--text-3); font: inherit; font-size: 14px; max-width: 100%; vertical-align: bottom; }
  .artist-link:hover { color: var(--accent); text-decoration: underline; }
  strong { font-size: 16px; font-weight: 600; }
  small { color: var(--text-3); font-size: 14px; }
  .act { display: grid; place-items: center; width: 46px; height: 52px; color: var(--text-2); flex: none; }
  .del { color: var(--text-3); }
  .empty { padding: 24px 14px; color: var(--text-3); }
</style>
