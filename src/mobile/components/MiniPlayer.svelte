<script>
  // Compact player dock in the desktop player's style: cover, title, transport
  // buttons and a progress line. Tap the track to open the full player; swipe
  // up does the same.
  import Icon from '../../components/Icon.svelte';
  import Cover from './Cover.svelte';
  import { S, nowTrack, isPlaying, togglePlayback, openPlayer, transportStep, toggleShuffle, toggleRepeat, openArtist } from '../lib/app.svelte.js';
  import { swipe } from '../lib/actions.js';

  const track = $derived(nowTrack());
  const playing = $derived(isPlaying());
  const pct = $derived(S.local ? (S.localDuration ? S.localTime / S.localDuration : 0) : (S.rs.duration ? S.shown / S.rs.duration : 0));
  const repeat = $derived(S.rs.repeat || 'off');
  let lift = $state(0);
</script>

{#if track && (track.videoId || track.id)}
  <div
    class="mini glass" role="button" tabindex="0" aria-label="Open the player"
    style:transform="translateY({Math.min(0, lift)}px)"
    onclick={openPlayer} onkeydown={(e) => e.key === 'Enter' && openPlayer()}
    use:swipe={{ onmove: (dy) => { lift = Math.max(-80, dy); }, onend: (dy, v) => { lift = 0; if (dy < -40 || v < -0.4) openPlayer(); } }}
  >
    <Cover src={track.thumbnail} size={44} radius={12} />
    <span class="copy">
      <strong class="ellipsis">{track.title || 'Untitled'}</strong>
      {#if track.artist}<button class="artist-link ellipsis" onclick={(e) => { e.stopPropagation(); openArtist({ id: track.artistId, name: track.artist, thumbnail: track.thumbnail }); }} title="Go to {track.artist}">{track.artist}</button>{/if}
    </span>
    <div class="controls" data-no-swipe>
      <button class="ctl only-wide" class:on={!!S.rs.shuffle} onclick={(e) => { e.stopPropagation(); toggleShuffle(); }} aria-label="Shuffle" data-no-swipe><Icon name="shuffle" size={17} /></button>
      <button class="ctl" onclick={(e) => { e.stopPropagation(); transportStep(-1); }} aria-label="Previous" data-no-swipe><Icon name="prev" size={20} /></button>
      <button class="toggle" onclick={(e) => { e.stopPropagation(); togglePlayback(); }} aria-label={playing ? 'Pause' : 'Play'} data-no-swipe>
        <Icon name={playing ? 'pause' : 'play'} size={21} />
      </button>
      <button class="ctl" onclick={(e) => { e.stopPropagation(); transportStep(1); }} aria-label="Next" data-no-swipe><Icon name="next" size={20} /></button>
      <button class="ctl only-wide" class:on={repeat !== 'off'} onclick={(e) => { e.stopPropagation(); toggleRepeat(); }} aria-label="Repeat" data-no-swipe><Icon name={repeat === 'one' ? 'repeatOne' : 'repeat'} size={17} /></button>
    </div>
    <i class="progress" style:width="{Math.min(100, pct * 100)}%"></i>
  </div>
{/if}

<style>
  .mini {
    position: relative; display: flex; align-items: center; gap: 10px;
    margin: 0 10px 6px; height: var(--mini-h); padding: 0 8px 0 10px; border-radius: 24px; overflow: hidden;
    border: 1px solid var(--glass-line);
    background: linear-gradient(var(--glass-tint), var(--glass-tint)), rgb(16 16 19 / 0.78);
    box-shadow: var(--shadow-float); transition: transform 300ms var(--ease-spring);
    animation: rise-in 300ms var(--ease-out);
  }
  .copy { flex: 1; min-width: 0; display: grid; gap: 1px; padding-right: 4px; }
  strong { font-size: 14.5px; font-weight: 650; }
  small { color: var(--text-2); font-size: 12.5px; }
  .artist-link { max-width: 100%; text-align: left; padding: 0; border: 0; background: none; color: var(--text-2); font-size: 12.5px; vertical-align: bottom; }
  .artist-link:hover { color: var(--accent); text-decoration: underline; }
  .controls { display: flex; align-items: center; gap: 2px; flex: none; }
  .ctl { display: grid; place-items: center; width: 38px; height: 48px; border-radius: 50%; color: var(--text-2); flex: none; }
  .ctl:active { background: var(--glass-hover); }
  .ctl.on { color: var(--accent); }
  .only-wide { display: none; }
  .toggle { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; flex: none; background: #fff; color: #050506; box-shadow: 0 6px 16px -4px rgb(0 0 0 / 0.5); }
  .toggle:active { transform: scale(0.93); }
  .progress { position: absolute; left: 0; bottom: 0; height: 2px; background: var(--accent); border-radius: 0 2px 2px 0; }
  @media (min-width: 430px) { .only-wide { display: grid; } }
</style>
