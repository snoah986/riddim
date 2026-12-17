<script>
  // Mini player above the tabs. Tap or swipe up to open the full player.
  import Icon from '../../components/Icon.svelte';
  import Cover from './Cover.svelte';
  import { S, nowTrack, isPlaying, togglePlayback, openPlayer } from '../lib/app.svelte.js';
  import { swipe } from '../lib/actions.js';

  const track = $derived(nowTrack());
  const playing = $derived(isPlaying());
  const pct = $derived(S.local ? (S.localDuration ? S.localTime / S.localDuration : 0) : (S.rs.duration ? S.shown / S.rs.duration : 0));
  let lift = $state(0);
</script>

{#if track && (track.videoId || track.id)}
  <div
    class="mini glass" role="button" tabindex="0" aria-label="Open the player"
    style:transform="translateY({Math.min(0, lift)}px)"
    onclick={openPlayer} onkeydown={(e) => e.key === 'Enter' && openPlayer()}
    use:swipe={{ onmove: (dy) => { lift = Math.max(-80, dy); }, onend: (dy, v) => { lift = 0; if (dy < -40 || v < -0.4) openPlayer(); } }}
  >
    <Cover src={track.thumbnail} size={44} radius={10} />
    <span class="copy"><strong class="ellipsis">{track.title || 'Untitled'}</strong><small class="ellipsis">{track.artist || ''}</small></span>
    <button class="toggle" onclick={(e) => { e.stopPropagation(); togglePlayback(); }} aria-label={playing ? 'Pause' : 'Play'} data-no-swipe>
      <Icon name={playing ? 'pause' : 'play'} size={22} />
    </button>
    <i class="progress" style:width="{Math.min(100, pct * 100)}%"></i>
  </div>
{/if}

<style>
  .mini {
    position: relative; display: flex; align-items: center; gap: 12px;
    margin: 0 8px 6px; height: var(--mini-h); padding: 0 6px 0 10px; border-radius: 20px; overflow: hidden;
    box-shadow: var(--shadow-float); transition: transform 300ms var(--ease-spring);
    animation: rise-in 300ms var(--ease-out);
  }
  .copy { flex: 1; min-width: 0; display: grid; gap: 1px; }
  strong { font-size: 15px; font-weight: 650; }
  small { color: var(--text-2); font-size: 13px; }
  .toggle { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; flex: none; }
  .toggle:active { background: var(--glass-hover); }
  .progress { position: absolute; left: 0; bottom: 0; height: 2px; background: var(--accent); border-radius: 0 2px 2px 0; }
</style>
