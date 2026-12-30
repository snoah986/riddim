<script>
  // Up next, big and editable. Used by the side panel and by Theatre mode.
  //   drag the grip (or Alt+↑/↓ on a focused row) to move a song
  //   ⤒ plays it next, ↑/↓ nudge it, ✕ removes it (with Undo)
  //   double-click or Enter plays it now; Delete removes it
  // Shows the radio station and the coming DJ mix when there is one.
  import Icon from './Icon.svelte';
  import TrackRow from './TrackRow.svelte';
  import {
    player, current, jumpTo, removeAt, moveItem, moveToNext, shuffleUpNext, clearUpNext, stopRadio, mixMode,
  } from '../lib/stores/player.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { openMenu } from '../lib/stores/ui.svelte.js';
  import { sound, setAutoplay } from '../lib/stores/sound.svelte.js';
  import { art, clock } from '../lib/format.js';
  import { openArtist } from '../lib/nav.js';

  /** @type {{ limit?: number, showNow?: boolean }} */
  let { limit = 0, showNow = true } = $props();

  const all = $derived(player.queue.slice(player.index + 1).map((t, i) => ({ t, i: player.index + 1 + i })));
  const upNext = $derived(limit ? all.slice(0, limit) : all);
  const first = $derived(player.index + 1);
  const last = $derived(player.queue.length - 1);
  const mixLabel = $derived.by(() => {
    const m = player.nextMix;
    if (mixMode() !== 'dj' || !m) return '';
    if (m.kind === 'beatmatch') return `Next: DJ mix, beat-matched ${m.fromBpm} → ${m.toBpm} BPM`;
    return `Next: DJ blend on the bar (${m.fromBpm} → ${m.toBpm} BPM)`;
  });

  // ---- pointer drag on the grip (mouse, pen and touch) ----------------------
  let listEl = $state();
  let drag = $state(null);   // { from, to, dy }

  function startDrag(e, from) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const rows = [...listEl.querySelectorAll('li')];
    const rects = rows.map((r) => r.getBoundingClientRect());
    if (rects.length < 2) return;
    const startY = e.clientY;
    const startScroll = scroller()?.scrollTop || 0;
    const fromPos = from - first;
    drag = { from, to: from, dy: 0 };
    const grip = e.currentTarget;
    try { grip.setPointerCapture(e.pointerId); } catch { /* older engines */ }
    let raf = 0, lastY = startY;
    const update = () => {
      const sc = scroller();
      const dy = lastY - startY + ((sc?.scrollTop || 0) - startScroll);
      const centre = rects[fromPos].top + rects[fromPos].height / 2 + dy;
      // Target: the row whose centre the dragged row has passed.
      let pos = fromPos;
      while (pos < rects.length - 1 && centre > rects[pos + 1].top + rects[pos + 1].height / 2 ) pos++;
      while (pos > 0 && centre < rects[pos - 1].top + rects[pos - 1].height / 2 ) pos--;
      drag = { from, to: first + pos, dy };
    };
    // Scroll the list when the finger or mouse nears its top or bottom edge.
    const edge = () => {
      const sc = scroller();
      if (!sc || !drag) return;
      const box = sc.getBoundingClientRect();
      const speed = lastY < box.top + 48 ? -10 : lastY > box.bottom - 48 ? 10 : 0;
      if (speed) { sc.scrollTop += speed; update(); }
      raf = requestAnimationFrame(edge);
    };
    raf = requestAnimationFrame(edge);
    const move = (ev) => { lastY = ev.clientY; update(); };
    const end = () => {
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      const d = drag;
      drag = null;
      if (d && d.to !== d.from) moveItem(d.from, d.to);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }

  function scroller() {
    let n = listEl;
    while (n && n !== document.body) {
      const s = getComputedStyle(n);
      if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight) return n;
      n = n.parentElement;
    }
    return null;
  }

  // While dragging, the rows between shift to show where it will land.
  function shiftFor(i) {
    if (!drag || i === drag.from) return 0;
    const h = 64;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -h;
    if (drag.from > drag.to && i < drag.from && i >= drag.to) return h;
    return 0;
  }

  function nudge(i, by) {
    const to = Math.min(last, Math.max(first, i + by));
    if (to !== i) moveItem(i, to);
    // Keep focus on the moved song for repeated Alt+arrow presses.
    requestAnimationFrame(() => listEl?.querySelector(`[data-q="${to}"]`)?.focus());
  }

  function onKey(e, i) {
    if (e.target !== e.currentTarget) return;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); nudge(i, e.key === 'ArrowUp' ? -1 : 1); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); removeAt(i); }
    else if (e.key === 'Enter') { e.preventDefault(); jumpTo(i); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault(); e.stopPropagation();
      listEl?.querySelector(`[data-q="${i + (e.key === 'ArrowUp' ? -1 : 1)}"]`)?.focus();
    }
  }
</script>

<div class="ql">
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
    <h4>Up next{#if all.length} <span class="count">{all.length}</span>{/if}</h4>
    {#if all.length > 1}<button class="text" onclick={shuffleUpNext} title="Shuffle up next"><Icon name="shuffle" size={14} />Shuffle</button>{/if}
    {#if all.length}<button class="text" onclick={clearUpNext} title="Remove everything in up next (Undo in the toast)"><Icon name="trash" size={14} />Clear</button>{/if}
  </div>
  {#if upNext.length}
    <ul bind:this={listEl} class:dragging={!!drag} aria-label="Up next. Alt and arrow keys move a song, Delete removes it.">
      {#each upNext as { t, i } (t.videoId + ':' + i)}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
        <li
          class="qrow"
          class:lifted={drag?.from === i}
          style:transform={drag ? (drag.from === i ? `translateY(${drag.dy}px)` : `translateY(${shiftFor(i)}px)`) : undefined}
          tabindex="0"
          data-q={i}
          ondblclick={() => jumpTo(i)}
          onkeydown={(e) => onKey(e, i)}
          oncontextmenu={(e) => openMenu(e, trackMenu(t, { inPlayer: true }))}
        >
          <button class="grip" onpointerdown={(e) => startDrag(e, i)} aria-label="Drag to move {t.title}" title="Drag to move"><Icon name="grip" size={18} /></button>
          <button class="cover" onclick={() => jumpTo(i)} aria-label="Play {t.title} now" title="Play now">
            {#if t.thumbnail}<img src={art(t.thumbnail, 96)} alt="" loading="lazy" />{/if}
            <span class="playover"><Icon name="play" size={16} /></span>
          </button>
          <div class="copy">
            <button class="title link-btn ellipsis" onclick={(e) => { e.stopPropagation(); jumpTo(i); }} title="Play {t.title}">{t.title}</button>
            <span class="sub ellipsis">{#if t.artist}<button class="link-btn ellipsis" onclick={(e) => { e.stopPropagation(); openArtist({ id: t.artistId, name: t.artist }); }} title="Go to {t.artist}">{t.artist}</button>{/if}{#if t.requestedBy}<span class="guest">· {t.requestedBy}</span>{/if}{#if t.radio || t.autoplay}<span class="tag">radio</span>{/if}</span>
          </div>
          {#if t.duration}<span class="dur tnum">{typeof t.duration === 'number' ? clock(t.duration) : t.duration}</span>{/if}
          <div class="acts">
            <button class="icon-btn" disabled={i === first} onclick={() => moveToNext(i)} aria-label="Play next" title="Play next"><Icon name="toTop" size={16} /></button>
            <button class="icon-btn" disabled={i === first} onclick={() => nudge(i, -1)} aria-label="Move up" title="Move up (Alt+↑)"><Icon name="up" size={16} /></button>
            <button class="icon-btn" disabled={i === last} onclick={() => nudge(i, 1)} aria-label="Move down" title="Move down (Alt+↓)"><Icon name="down" size={16} /></button>
            <button class="icon-btn rm" onclick={() => removeAt(i)} aria-label="Remove {t.title}" title="Remove (Delete)"><Icon name="close" size={16} /></button>
          </div>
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
</div>

<style>
  .ql { container: queue / inline-size; }
  h4 { margin: var(--s4) var(--s3) var(--s2); font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-3); }
  .count { margin-left: 4px; padding: 1px 7px; border-radius: 999px; background: rgb(255 255 255 / 0.08); color: var(--text-2); letter-spacing: 0; }
  .head { display: flex; align-items: center; gap: var(--s3); padding-right: var(--s3); }
  .head h4 { flex: 1; }
  .text { display: inline-flex; align-items: center; gap: 5px; color: var(--text-2); font-size: 12.5px; font-weight: 600; }
  .head .text { margin-top: var(--s2); }
  .text:hover { color: var(--text-1); }

  ul { list-style: none; margin: 0; padding: 0; }
  .qrow {
    position: relative;
    display: flex; align-items: center; gap: 10px;
    height: 64px; padding: 0 6px 0 0;
    border-radius: 14px;
    transition: background var(--t-fast), transform 180ms var(--ease-out);
    outline: none;
  }
  .qrow:hover, .qrow:focus-visible { background: rgb(255 255 255 / 0.06); }
  .qrow:focus-visible { box-shadow: inset 0 0 0 2px rgb(var(--accent-rgb) / 0.6); }
  ul.dragging .qrow { transition: transform 180ms var(--ease-out); }
  .qrow.lifted {
    z-index: 3; transition: none;
    background: rgb(40 40 46 / 0.95); box-shadow: 0 14px 34px -10px rgb(0 0 0 / 0.7);
  }
  .grip {
    display: grid; place-items: center; flex: none;
    width: 30px; height: 52px; color: var(--text-3);
    cursor: grab; touch-action: none;
  }
  .grip:hover { color: var(--text-1); }
  ul.dragging, ul.dragging .grip { cursor: grabbing; }
  .cover {
    position: relative; flex: none;
    width: 48px; height: 48px; border-radius: 10px; overflow: hidden;
    background: rgb(255 255 255 / 0.07);
  }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .playover {
    position: absolute; inset: 0; display: grid; place-items: center;
    background: rgb(0 0 0 / 0.45); color: #fff; opacity: 0; transition: opacity var(--t-fast);
  }
  .cover:hover .playover, .cover:focus-visible .playover { opacity: 1; }
  .copy { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .copy .title { font-size: 14px; font-weight: 650; color: var(--text-1); }
  .copy .sub { display: block; font-size: 12.5px; color: var(--text-3); }
  .copy .sub .link-btn { font-size: inherit; color: inherit; max-width: 100%; }
  .copy strong { font-size: 14px; font-weight: 650; color: var(--text-1); }
  .copy span { font-size: 12.5px; color: var(--text-3); }
  .guest { margin-left: 4px; color: var(--accent); font-weight: 650; }
  .tag { margin-left: 6px; padding: 0 6px; border-radius: 999px; font-size: 10.5px; font-weight: 700; background: rgb(var(--accent-rgb) / 0.16); color: var(--accent); }
  .dur { flex: none; font-size: 12px; color: var(--text-3); }
  .acts { flex: none; display: flex; gap: 0; }
  .acts .icon-btn { width: 30px; height: 30px; color: var(--text-3); }
  .acts .icon-btn:hover:not(:disabled) { color: var(--text-1); }
  .acts .icon-btn:disabled { opacity: 0.25; }
  .acts .rm:hover { color: #ff6b6b !important; }
  /* Narrow rows: the nudge arrows show on hover or focus only, so titles keep room. */
  @container queue (max-width: 380px) {
    .acts .icon-btn:not(.rm):not(:first-child) { display: none; }
    .qrow:hover .acts .icon-btn, .qrow:focus-within .acts .icon-btn { display: grid; }
    .qrow:hover .dur, .qrow:focus-within .dur { display: none; }
  }

  .empty, .note { color: var(--text-3); font-size: 13px; padding: 0 var(--s3); }
  .empty b { color: var(--text-2); }
  .note { margin-top: var(--s6); font-size: 12px; }
  .note.more { margin-top: var(--s2); }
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
