<script>
  import { clock } from '../../lib/format.js';
  import { S, beginSeek, scrubTo, endSeek } from '../lib/app.svelte.js';

  const value = $derived(S.local ? S.localTime : S.shown);
  const max = $derived(S.local ? S.localDuration : (Number(S.rs.duration) || 0));
  const pct = $derived(max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0);
</script>

<div class="scrub" style:--seek="{pct.toFixed(2)}%">
  <input
    type="range" min="0" max={max || 0} step="0.1" value={Math.min(value || 0, max || 0)} aria-label="Seek"
    onpointerdown={beginSeek} ontouchstart={beginSeek}
    oninput={(e) => scrubTo(e.currentTarget.value)}
    onpointerup={endSeek} ontouchend={endSeek} onchange={endSeek}
  />
  <div class="times tnum"><span>{clock(value)}</span><span>{clock(max)}</span></div>
</div>

<style>
  .scrub { --track: 5px; }
  input { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 28px; margin: 0; background: transparent; touch-action: none; }
  input::-webkit-slider-runnable-track { height: var(--track); border-radius: 3px; background: linear-gradient(90deg, var(--accent) var(--seek), rgb(255 255 255 / 0.18) var(--seek)); }
  input::-moz-range-track { height: var(--track); border-radius: 3px; background: linear-gradient(90deg, var(--accent) var(--seek), rgb(255 255 255 / 0.18) var(--seek)); }
  input::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #fff; margin-top: calc((var(--track) - 14px) / 2); box-shadow: 0 2px 8px rgb(0 0 0 / 0.4); transition: transform 150ms; }
  input::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; }
  input:active::-webkit-slider-thumb { transform: scale(1.35); }
  .times { display: flex; justify-content: space-between; color: var(--text-3); font-size: 12px; font-weight: 600; margin-top: -2px; }
</style>
