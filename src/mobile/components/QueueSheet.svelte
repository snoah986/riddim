<script>
  // Up next: the phone's own queue while it plays, otherwise the computer's.
  // Drag the grip to move a song, tap ✕ to drop it, tap a row to play it.
  import Icon from '../../components/Icon.svelte';
  import Cover from './Cover.svelte';
  import { S, editQueue, playQueueItem, suppressClicks, stopRadio } from '../lib/app.svelte.js';

  const items = $derived(S.local ? S.localQueue : (S.rs.queue || []));
  const playingId = $derived(String((S.local || S.rs.current_track || {}).videoId || (S.local || S.rs.current_track || {}).id || ''));
  let dragIndex = $state(-1);
  let dragY = $state(0);
  let rowEls = [];

  function startDrag(event, index) {
    event.preventDefault();
    if (items.length < 2) return;
    const row = rowEls[index];
    const startY = event.clientY;
    const step = Math.max(36, (rowEls[1]?.getBoundingClientRect().top || 0) - (rowEls[0]?.getBoundingClientRect().top || 0));
    let target = index;
    dragIndex = index; dragY = 0;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* older browsers */ }
    const grip = event.currentTarget;
    const move = (e) => {
      dragY = e.clientY - startY;
      target = Math.max(0, Math.min(items.length - 1, index + Math.round(dragY / step)));
    };
    const end = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      dragIndex = -1; dragY = 0;
      suppressClicks(350);
      if (target !== index) editQueue('move', { from: index, to: target });
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    void row;
  }
</script>

{#if S.drawer === 'queue'}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="sheet-scrim" onclick={() => { S.drawer = null; }}></div>
  <section class="sheet queue" aria-label="Up next">
    <div class="handle"></div>
    <div class="head"><h2>Up next</h2><button class="done" onclick={() => { S.drawer = null; }}>Done</button></div>
    {#if S.local && S.radio}
      <div class="radio"><Icon name="radio" size={17} /><span class="grow ellipsis">Radio · {S.radio.title || 'Station'}</span><button class="stop" onclick={stopRadio}>Stop</button></div>
    {/if}
    <div class="m-scroll list">
      {#each items as item, index (String(item.videoId || item.id) + ':' + index)}
        {@const id = String(item.videoId || item.id || '')}
        <div class="qrow" class:current={id === playingId} class:dragging={dragIndex === index} bind:this={rowEls[index]} style:transform={dragIndex === index ? `translateY(${dragY}px)` : undefined}>
          <button class="grip" onpointerdown={(e) => startDrag(e, index)} aria-label="Move song"><Icon name="grip" size={18} /></button>
          <button class="tap" onclick={() => playQueueItem(items, index)}>
            <Cover src={item.thumbnail} size={44} radius={9} />
            <span class="copy"><strong class="ellipsis">{item.title || 'Untitled'}</strong><small class="ellipsis">{item.artist || ''}</small></span>
          </button>
          <button class="del" onclick={(e) => { e.stopPropagation(); editQueue('remove', id); }} aria-label="Remove from queue"><Icon name="close" size={16} /></button>
        </div>
      {:else}
        <p class="empty">Your queue is empty.</p>
      {/each}
      {#if items.length}<button class="pill clear" onclick={() => editQueue('clear', null)}>Clear queue</button>{/if}
    </div>
  </section>
{/if}

<style>
  .radio { display: flex; align-items: center; gap: 10px; margin: 0 16px 8px; padding: 10px 14px; border-radius: 14px; background: color-mix(in srgb, var(--accent) 18%, transparent); font-size: 14px; font-weight: 650; }
  .radio .grow { flex: 1; min-width: 0; }
  .radio .stop { font-weight: 700; opacity: 0.8; padding: 4px 6px; }
  .queue { z-index: 61; max-height: 78svh; display: flex; flex-direction: column; }
  .head { display: flex; align-items: center; justify-content: space-between; padding: 0 8px 6px 14px; }
  h2 { font-size: 20px; font-weight: 700; font-variation-settings: var(--display); }
  .done { height: 40px; padding: 0 12px; color: var(--accent); font-weight: 700; }
  .list { min-height: 0; flex: 1; padding: 0 4px 8px; }
  .qrow { display: flex; align-items: center; gap: 2px; min-height: 60px; border-radius: 14px; background: transparent; }
  .qrow.current { background: rgb(var(--accent-rgb) / 0.12); }
  .qrow.current strong { color: var(--accent); }
  .qrow.dragging { position: relative; z-index: 2; background: var(--glass-hover); box-shadow: var(--shadow-float); }
  .grip { display: grid; place-items: center; width: 40px; height: 48px; color: var(--text-3); touch-action: none; }
  .tap { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; text-align: left; }
  .copy { min-width: 0; display: grid; gap: 1px; }
  strong { font-size: 15px; font-weight: 600; }
  small { color: var(--text-3); font-size: 13px; }
  .del { display: grid; place-items: center; width: 44px; height: 44px; color: var(--text-3); }
  .clear { width: 100%; margin-top: 8px; }
</style>
