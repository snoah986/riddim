<script>
  import Icon from './Icon.svelte';
  import ScrubBar from './ScrubBar.svelte';
  import {
    player, current, togglePlay, next, previous, toggleShuffle, cycleRepeat,
    setVolume, toggleMute, toggleLike, setTransition,
  } from '../lib/stores/player.svelte.js';
  import { ui, togglePanel, toast, openMenu } from '../lib/stores/ui.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { art } from '../lib/format.js';
  import { openNowPlaying } from '../lib/stores/nowplaying.svelte.js';

  const track = $derived(current());
  const liked = $derived(track ? player.liked.has(track.videoId) : false);
  const volIcon = $derived(player.muted || player.volume === 0 ? 'volumeOff' : player.volume < 0.5 ? 'volumeLow' : 'volume');
  let soundOpen = $state(false);

  function wheelVolume(e) { e.preventDefault(); setVolume(player.volume + (e.deltaY < 0 ? 0.05 : -0.05)); }
</script>

<svelte:window onclick={() => (soundOpen = false)} />

<div class="player glass" class:empty={!track}>
  <!-- Now playing -->
  <div class="np">
    {#if track}
      <button class="cover" title="Now Playing (F)" onclick={() => openNowPlaying()}
              oncontextmenu={(e) => openMenu(e, trackMenu(track, { inPlayer: true }))}>
        {#key track.videoId}<img src={art(track.thumbnail, 160)} alt="" />{/key}
      </button>
      <div class="meta" oncontextmenu={(e) => openMenu(e, trackMenu(track, { inPlayer: true }))} role="group">
        <span class="title ellipsis">{track.title}</span>
        <span class="artist ellipsis">{track.artist}</span>
      </div>
      <button class="icon-btn like" class:on={liked} onclick={() => toggleLike()} aria-pressed={liked} aria-label={liked ? 'Unlike' : 'Like'} title="Like (L)">
        <Icon name="heart" fill={liked} size={19} />
      </button>
    {:else}
      <div class="cover placeholder"><Icon name="music" size={22} /></div>
      <div class="meta"><span class="title idle">Nothing playing</span><span class="artist">Search for something to start</span></div>
    {/if}
  </div>

  <!-- Transport -->
  <div class="transport">
    <div class="buttons">
      <button class="icon-btn" class:on={player.shuffle} onclick={toggleShuffle} aria-pressed={player.shuffle} aria-label="Shuffle" title="Shuffle (S)"><Icon name="shuffle" size={18} /></button>
      <button class="icon-btn" onclick={previous} disabled={!track} aria-label="Previous" title="Previous (Ctrl+←)"><Icon name="prev" size={18} /></button>
      <button class="play" onclick={togglePlay} disabled={!track} aria-label={player.playing ? 'Pause' : 'Play'} title="Play/pause (Space)">
        {#if player.waiting && track}<span class="spin"></span>{/if}
        <Icon name={player.playing ? 'pause' : 'play'} size={20} />
      </button>
      <button class="icon-btn" onclick={next} disabled={!track} aria-label="Next" title="Next (Ctrl+→)"><Icon name="next" size={18} /></button>
      <button class="icon-btn" class:on={player.repeat !== 'off'} onclick={cycleRepeat} aria-label="Repeat: {player.repeat}" title="Repeat (R)">
        <Icon name={player.repeat === 'one' ? 'repeatOne' : 'repeat'} size={18} />
      </button>
    </div>
    <ScrubBar />
  </div>

  <!-- Tools -->
  <div class="tools">
    <div class="sound-wrap">
      <button class="icon-btn" class:on={soundOpen} onclick={(e) => { e.stopPropagation(); soundOpen = !soundOpen; }} aria-label="Sound" title="Sound"><Icon name="sound" size={18} /></button>
      {#if soundOpen}
        <div class="sound glass" role="dialog" aria-label="Sound" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
          <span class="label">Transition</span>
          <div class="seg">
            <button class:sel={player.transition === 'gapless'} onclick={() => setTransition('gapless')}>Gapless</button>
            <button class:sel={player.transition === 'crossfade'} onclick={() => setTransition('crossfade')}>Crossfade</button>
          </div>
          {#if player.transition === 'crossfade'}
            <label class="fade">
              <input type="range" min="1" max="12" step="1" value={player.crossfadeSeconds}
                     oninput={(e) => setTransition('crossfade', Number(e.currentTarget.value))} />
              <span class="tnum">{player.crossfadeSeconds}s</span>
            </label>
          {/if}
          <small>Levelling, EQ, sleep timer and speed join this sheet in Stage 4.</small>
        </div>
      {/if}
    </div>
    <button class="icon-btn" class:on={ui.panelOpen && ui.panelTab === 'queue'} onclick={() => togglePanel('queue')} aria-label="Queue" title="Queue (Q)"><Icon name="queue" size={19} /></button>
    <button class="icon-btn" class:on={ui.panelOpen && ui.panelTab === 'lyrics'} onclick={() => togglePanel('lyrics')} aria-label="Lyrics" title="Lyrics (Y)"><Icon name="lyrics" size={19} /></button>
    <div class="volume" onwheel={wheelVolume}>
      <button class="icon-btn" onclick={toggleMute} aria-label={player.muted ? 'Unmute' : 'Mute'} title="Mute (M)"><Icon name={volIcon} size={19} /></button>
      <input type="range" min="0" max="1" step="0.01" value={player.muted ? 0 : player.volume}
             style:--v="{(player.muted ? 0 : player.volume) * 100}%"
             oninput={(e) => setVolume(Number(e.currentTarget.value))} aria-label="Volume" />
    </div>
    <button class="icon-btn" onclick={() => openNowPlaying()} aria-label="Expand" title="Now Playing (F)"><Icon name="expand" size={18} /></button>
  </div>
</div>

<style>
  .player {
    height: var(--player-h);
    border-radius: var(--r-panel);
    display: grid;
    grid-template-columns: minmax(200px, 1fr) minmax(320px, 1.6fr) minmax(200px, 1fr);
    align-items: center;
    gap: var(--s6);
    padding: 0 var(--s4) 0 var(--s3);
    box-shadow: var(--shadow-float);
    background-color: rgb(14 14 16 / 0.55);
  }
  .np { display: flex; align-items: center; gap: var(--s3); min-width: 0; }
  .cover { width: 60px; height: 60px; border-radius: 14px; overflow: hidden; flex: none; background: rgb(255 255 255 / 0.06); box-shadow: 0 6px 18px rgb(0 0 0 / 0.4); }
  .cover img { width: 100%; height: 100%; object-fit: cover; animation: fadein 420ms var(--ease-out); }
  .cover.placeholder { display: grid; place-items: center; color: var(--text-3); box-shadow: none; }
  @keyframes fadein { from { opacity: 0; transform: scale(1.04); } }
  .meta { display: grid; min-width: 0; gap: 1px; }
  .title { font-weight: 600; font-size: 14.5px; }
  .title.idle { color: var(--text-2); }
  .artist { font-size: 13px; color: var(--text-2); }
  .like { flex: none; }

  .transport { display: grid; gap: 2px; justify-items: center; }
  .buttons { display: flex; align-items: center; gap: var(--s3); }
  .play {
    position: relative;
    width: 42px; height: 42px; border-radius: 50%;
    display: grid; place-items: center;
    background: #fff; color: #050506;
    transition: transform var(--t-fast) var(--ease-out), background var(--t-fast);
  }
  .play:hover { transform: scale(1.06); }
  .play:active { transform: scale(0.94); }
  .play:disabled { opacity: 0.4; }
  .spin { position: absolute; inset: -4px; border-radius: 50%; border: 2px solid transparent; border-top-color: var(--accent); animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .tools { display: flex; align-items: center; justify-content: flex-end; gap: var(--s1); }
  .volume { display: flex; align-items: center; gap: var(--s1); }
  .volume input { width: 96px; }

  input[type='range'] { -webkit-appearance: none; appearance: none; height: 18px; background: none; }
  input[type='range']::-webkit-slider-runnable-track {
    height: 4px; border-radius: 4px;
    background: linear-gradient(to right, var(--text-1) var(--v, 50%), rgb(255 255 255 / 0.16) var(--v, 50%));
  }
  input[type='range']::-webkit-slider-thumb {
    -webkit-appearance: none; width: 12px; height: 12px; margin-top: -4px; border-radius: 50%;
    background: #fff; box-shadow: 0 1px 6px rgb(0 0 0 / 0.5);
    transform: scale(0); transition: transform var(--t-fast) var(--ease-out);
  }
  .volume:hover input::-webkit-slider-thumb, .fade input::-webkit-slider-thumb { transform: scale(1); }

  .sound-wrap { position: relative; }
  .sound {
    position: absolute; bottom: calc(100% + 18px); right: -60px;
    width: 300px; padding: var(--s4); border-radius: 22px;
    display: grid; gap: var(--s3);
    background-color: rgb(16 16 18 / 0.9);
    box-shadow: var(--shadow-float);
    transform-origin: bottom right;
    animation: pop var(--t-panel) var(--ease-spring);
  }
  @keyframes pop { from { opacity: 0; transform: translateY(6px) scale(0.96); } }
  .label { font-size: var(--fs-caption); color: var(--text-3); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }
  .seg { display: grid; grid-template-columns: 1fr 1fr; padding: 3px; border-radius: var(--r-pill); background: rgb(255 255 255 / 0.07); }
  .seg button { height: 34px; border-radius: var(--r-pill); color: var(--text-2); font-weight: 600; font-size: 13px; transition: background var(--t-fast), color var(--t-fast); }
  .seg button.sel { background: var(--accent); color: var(--accent-ink); }
  .fade { display: flex; align-items: center; gap: var(--s3); font-size: 13px; color: var(--text-2); }
  .fade input { flex: 1; --v: 50%; }
  .sound small { color: var(--text-3); font-size: var(--fs-caption); }

  @media (max-width: 1280px) {
    .volume input { display: none; }
  }
  @media (max-width: 900px) {
    .player { grid-template-columns: minmax(0, 1fr) auto; gap: var(--s3); }
    .transport :global(.scrub), .tools > :not(.volume):not(:last-child) { display: none; }
    .buttons .icon-btn:first-child, .buttons .icon-btn:last-child, .buttons .icon-btn:nth-child(2) { display: none; }
  }
</style>
