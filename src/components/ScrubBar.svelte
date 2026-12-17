<script>
  import { player, seek } from '../lib/stores/player.svelte.js';
  import { clock } from '../lib/format.js';

  let bar = $state();
  let hover = $state(null);       // { x, t }
  let dragging = $state(null);    // seconds while dragging
  let showRemaining = $state(localStorage.getItem('riddim.showRemaining') === '1');

  const dur = $derived(player.duration || 0);
  const pos = $derived(dragging ?? player.position);
  const pct = $derived(dur ? Math.min(100, (pos / dur) * 100) : 0);
  const buf = $derived(dur ? Math.min(100, (player.buffered / dur) * 100) : 0);

  function timeAt(clientX) {
    const r = bar.getBoundingClientRect();
    const x = Math.min(Math.max(0, clientX - r.left), r.width);
    return { x, t: dur * (x / r.width) };
  }
  function down(e) {
    if (!dur) return;
    bar.setPointerCapture(e.pointerId);
    dragging = timeAt(e.clientX).t;
  }
  function move(e) {
    hover = timeAt(e.clientX);
    if (dragging !== null) dragging = hover.t;
  }
  function up() {
    if (dragging !== null) { seek(dragging); dragging = null; }
  }
  function key(e) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); seek(player.position - 5); }
    if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); seek(player.position + 5); }
  }
  function toggleRemaining() {
    showRemaining = !showRemaining;
    localStorage.setItem('riddim.showRemaining', showRemaining ? '1' : '0');
  }
</script>

<div class="scrub">
  <span class="time tnum">{clock(pos)}</span>
  <div
    class="bar"
    class:active={dragging !== null}
    bind:this={bar}
    role="slider"
    tabindex="0"
    aria-label="Seek"
    aria-valuemin="0"
    aria-valuemax={Math.round(dur)}
    aria-valuenow={Math.round(pos)}
    aria-valuetext={clock(pos)}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onpointerleave={() => (hover = null)}
    onkeydown={key}
  >
    <div class="track">
      <div class="buffered" style:width="{buf}%"></div>
      <div class="played" style:width="{pct}%"></div>
    </div>
    <div class="thumb" style:left="{pct}%"></div>
    {#if hover && dur}
      <div class="bubble tnum" style:left="{hover.x}px">{clock(hover.t)}</div>
    {/if}
  </div>
  <button class="time tnum end" onclick={toggleRemaining} title="Show {showRemaining ? 'total' : 'remaining'} time">
    {showRemaining ? '−' + clock(Math.max(0, dur - pos)) : clock(dur)}
  </button>
</div>

<style>
  .scrub { display: flex; align-items: center; gap: var(--s3); width: 100%; }
  .time { font-size: 11.5px; color: var(--text-3); min-width: 38px; }
  .end { text-align: right; }
  .end:hover { color: var(--text-1); }
  .bar { position: relative; flex: 1; height: 18px; display: flex; align-items: center; touch-action: none; }
  .track {
    position: relative; width: 100%; height: 4px; border-radius: 4px;
    background: rgb(255 255 255 / 0.12); overflow: hidden;
    transition: height var(--t-fast) var(--ease-out);
  }
  .bar:hover .track, .bar.active .track { height: 8px; }
  .buffered, .played { position: absolute; inset: 0 auto 0 0; border-radius: inherit; }
  .buffered { background: rgb(255 255 255 / 0.16); }
  .played { background: var(--accent); }
  .thumb {
    position: absolute; top: 50%; width: 14px; height: 14px; margin-left: -7px; margin-top: -7px;
    border-radius: 50%; background: #fff; box-shadow: 0 2px 8px rgb(0 0 0 / 0.4);
    transform: scale(0); transition: transform var(--t-fast) var(--ease-out);
    pointer-events: none;
  }
  .bar:hover .thumb, .bar.active .thumb, .bar:focus-visible .thumb { transform: scale(1); }
  .bubble {
    position: absolute; bottom: 22px; transform: translateX(-50%);
    padding: 3px 8px; border-radius: 8px; font-size: 11.5px;
    background: rgb(20 20 22 / 0.9); border: 1px solid var(--glass-line);
    pointer-events: none; white-space: nowrap;
  }
</style>
