<script>
  // Full-screen player and remote-control view. Shows the computer's song
  // while it plays there (with its connection state) or this phone's own song.
  // Swipe down to close; the lyrics button swaps the art for word-by-word lyrics.
  import Icon from '../../components/Icon.svelte';
  import WordLyrics from '../../components/WordLyrics.svelte';
  import LyricNudge from '../../components/LyricNudge.svelte';
  import { nudgeFor } from '../../lib/stores/lyricsync.svelte.js';
  import Scrubber from './Scrubber.svelte';
  import StageVideo from './StageVideo.svelte';
  import { art } from '../../lib/format.js';
  import {
    S, nowTrack, isPlaying, standalone, useCloud, togglePlayback, transportStep, toggleShuffle, toggleRepeat, closePlayer,
    openDrawer, downloadCurrent, reconnectNow, setVolume, toggleLyrics, lyricClock, seekLyric, showScreen,
    openArtist, openAlbum,
  } from '../lib/app.svelte.js';
  import { P, partyActive, voteSkip } from '../lib/party.svelte.js';
  import { swipe } from '../lib/actions.js';

  const track = $derived(nowTrack() || {});
  const playing = $derived(isPlaying());
  const conn = $derived(
    S.local ? ['Playing here', true]
    : standalone() || useCloud() ? ['On this phone', true]
    : !S.token ? [S.device?.id ? 'Reconnecting…' : 'Not paired', false]
    : S.offlineTicks > 2 ? ['Reconnecting…', false]
    : S.stateStale ? ['Computer offline', false]
    : ['Connected', true]
  );
  const repeat = $derived(S.rs.repeat || 'off');
  const lyr = $derived(S.lyrics.for === String(track.videoId || track.id || '') ? S.lyrics : null);
  // This song's lyric nudge (saved on the phone): later words = an earlier clock.
  const lyricId = $derived(String(track.videoId || track.id || ''));
  const nudgedClock = () => lyricClock() - nudgeFor(lyricId);
  const nudgedSeek = (seconds) => seekLyric(Math.max(0, seconds + nudgeFor(lyricId)));
  const hint = $derived(lyr?.data && (lyr.data.mode === 'word' || lyr.data.mode === 'line') && lyr.data.precise === false ? 'Estimated timing' : '');
  const volume = $derived(S.local ? S.localVolume : (S.rs.volume ?? 1));
  const fallbackImage = $derived(track.thumbnail ? `url("${art(track.thumbnail, 1080)}")` : 'none');
  let drag = $state(0);
  let stageReady = $state(false);

  // The backdrop clips (4K clips of the song and other versions of it) play
  // while the player is open; they stay on, dimmer and softer, behind the
  // lyrics. Without a clip, the moving cover art is the background instead.
  function search() { closePlayer(); showScreen('search'); }
</script>

<section class="player" class:open={S.playerOpen} aria-hidden={!S.playerOpen} aria-label="Now playing" style:--drag="{Math.max(0, drag)}px">
  <div class="fallback" class:on={!S.stageUrl || !stageReady} style="background-image: {fallbackImage}"></div>
  <StageVideo variant="player" playing={S.playerOpen && playing} dim={S.lyricsView} onready={(value) => { stageReady = value; }} />
  <div class="tint" class:on={!!S.stageUrl && stageReady}></div>
  <div class="veil"></div>

  <div class="grab" use:swipe={{ onmove: (dy) => { drag = dy; }, onend: (dy, v) => { drag = 0; if (dy > 110 || v > 0.6) closePlayer(); } }}>
    <header class="top">
      <button class="round" onclick={closePlayer} aria-label="Close player"><Icon name="chevronDown" size={22} /></button>
      <button class="conn" class:online={conn[1]} onclick={reconnectNow} title="Tap to retry"><i></i><span>{conn[0]}</span></button>
      <button class="round" onclick={() => { S.sheetTrack = null; S.sheet = 'more'; }} aria-label="More options"><Icon name="more" size={22} /></button>
    </header>

    <div class="stage-area">
      {#if S.lyricsView}
        <div class="lyrics" data-no-swipe>
          {#if !lyr || lyr.status === 'loading'}
            <div class="lstate">{#each [78, 62, 88, 54, 70] as w}<span class="skeleton bar" style:width="{w}%"></span>{/each}</div>
          {:else if lyr.data?.mode === 'instrumental'}
            <p class="lstate msg">Instrumental. Enjoy it.</p>
          {:else if !lyr.data || lyr.data.mode === 'none'}
            <p class="lstate msg">Lyrics are unavailable for this track.</p>
          {:else}
            {#if hint}<span class="hint">{hint}</span>{/if}
            {#if lyr.data.mode === 'word' || lyr.data.mode === 'line'}<span class="nudge"><LyricNudge id={lyricId} /></span>{/if}
            <WordLyrics data={lyr.data} size="phone" clock={nudgedClock} onseek={nudgedSeek} />
          {/if}
        </div>
      {:else}
        <div class="art" class:playing class:empty={!track.thumbnail}>
          {#if track.thumbnail}<img src={art(track.thumbnail, 720)} alt="" />{:else}<Icon name="music" size={64} />{/if}
        </div>
      {/if}
    </div>
  </div>

  <div class="meta">
    <div class="titles">
      <h1 class="ellipsis">{track.title || 'No track playing'}</h1>
      <p class="ellipsis">
        {#if track.artist}<button class="meta-link" onclick={() => openArtist({ id: track.artistId, name: track.artist, thumbnail: track.thumbnail })} title="Go to {track.artist}">{track.artist}</button>{:else}{S.token || S.local ? '' : 'Connect your desktop player'}{/if}{track.stream === 'preview' ? ' · 30s preview' : ''}
      </p>
      {#if track.album}
        <button class="meta-link small ellipsis" onclick={() => openAlbum({ id: track.albumId, title: track.album, artist: track.artist, thumbnail: track.thumbnail })} title="Go to album {track.album}">{track.album}</button>
      {:else if S.local}
        <small class="ellipsis">Playing on this phone</small>{/if}
    </div>
    <button class="device" onclick={() => { S.sheet = 'device'; }} aria-haspopup="dialog" aria-label="Choose where songs play">
      <Icon name={S.playTarget === 'desktop' ? 'computer' : 'phone'} size={16} /><span>{S.playTarget === 'desktop' ? 'Computer' : 'This phone'}</span><Icon name="chevronDown" size={14} />
    </button>
  </div>

  <div class="dock">
    <Scrubber />
    <div class="controls">
      <button class="ctl" class:on={!!S.rs.shuffle} onclick={toggleShuffle} aria-label="Toggle shuffle"><Icon name="shuffle" size={22} /></button>
      <button class="ctl big" onclick={() => transportStep(-1)} aria-label="Previous track"><Icon name="prev" size={30} /></button>
      <button class="ctl play" onclick={togglePlayback} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} size={32} /></button>
      <button class="ctl big" onclick={() => transportStep(1)} aria-label="Next track"><Icon name="next" size={30} /></button>
      <button class="ctl" class:on={repeat !== 'off'} onclick={toggleRepeat} aria-label="Toggle repeat"><Icon name={repeat === 'one' ? 'repeatOne' : 'repeat'} size={22} /></button>
    </div>
    {#if partyActive()}
      <button class="pill skip" class:voted={P.skipVoted} onclick={voteSkip} aria-label="Vote to skip">{P.skipVoted ? 'Voted' : 'Vote to skip'}</button>
    {/if}
    <label class="volume"><Icon name="volumeLow" size={18} /><input type="range" min="0" max="1" step="0.01" value={volume} oninput={(e) => setVolume(e.currentTarget.value)} aria-label="Volume" style:--v="{volume * 100}%" /><Icon name="volume" size={18} /></label>
    <div class="tools">
      <button class="tool" class:on={S.lyricsView} onclick={toggleLyrics} aria-label="Lyrics"><Icon name="lyrics" size={21} /></button>
      <button class="tool" onclick={search} aria-label="Search"><Icon name="search" size={21} /></button>
      <button class="tool" onclick={() => downloadCurrent()} aria-label="Download this song"><Icon name="download" size={21} /></button>
      <button class="tool" class:on={S.drawer === 'queue'} onclick={() => openDrawer('queue')} aria-label="Up next"><Icon name="queue" size={21} /></button>
    </div>
  </div>
</section>

<style>
  .player {
    position: fixed; inset: 0; z-index: 40;
    display: flex; flex-direction: column;
    padding: 0 0 var(--safe-bottom);
    background: var(--bg);
    transform: translateY(calc(100% + 10px));
    transition: transform var(--t-panel) var(--ease-spring);
    overflow: hidden;
  }
  .player.open { transform: translateY(var(--drag, 0px)); }
  .player::before {
    content: ''; position: absolute; inset: 0; z-index: 0;
    background:
      radial-gradient(120% 70% at 20% 0%, rgb(var(--wash-1) / 1) 0%, transparent 65%),
      radial-gradient(100% 60% at 100% 45%, rgb(var(--wash-2) / 0.95) 0%, transparent 70%),
      radial-gradient(120% 70% at 30% 105%, rgb(var(--wash-3) / 1) 0%, transparent 70%);
    opacity: var(--wash-opacity); transition: opacity var(--t-wash) var(--ease-out);
  }
  .fallback { position: absolute; inset: -8%; z-index: 0; pointer-events: none; background-position: center; background-size: cover; opacity: 0; filter: blur(30px) saturate(1.25) brightness(0.55); transition: opacity 900ms var(--ease-out); animation: stage-pan 24s ease-in-out infinite alternate; }
  .fallback.on { opacity: 0.75; }
  @keyframes stage-pan {
    from { transform: scale(1.04) translate3d(0, 0, 0); }
    to { transform: scale(1.14) translate3d(-2%, -1.5%, 0); }
  }
  /* Album tint over the video: the clip keeps its light and shade, the cover sets the hue. */
  .tint {
    position: absolute; inset: 0; z-index: 0; pointer-events: none; opacity: 0;
    background:
      radial-gradient(120% 70% at 20% 0%, rgb(var(--wash-1) / 1) 0%, transparent 70%),
      radial-gradient(100% 60% at 100% 45%, rgb(var(--wash-2) / 1) 0%, transparent 75%),
      rgb(var(--accent-rgb) / 1);
    mix-blend-mode: color;
    transition: opacity 900ms var(--ease-out);
  }
  .tint.on { opacity: 0.4; }
  .veil { position: absolute; inset: 0; z-index: 0; background: linear-gradient(rgb(5 5 6 / 0.15), rgb(5 5 6 / 0) 30%, rgb(5 5 6 / 0.55) 75%, rgb(5 5 6 / 0.85)); pointer-events: none; }
  .player > :not(.stage-bg):not(.veil):not(.tint):not(.fallback) { position: relative; z-index: 1; }

  .grab { flex: 1; min-height: 0; display: flex; flex-direction: column; touch-action: pan-x; }
  .top { display: flex; align-items: center; justify-content: space-between; padding: calc(var(--safe-top) + 4px) var(--m-pad) 6px; }
  .top .round { background: rgb(255 255 255 / 0.08); }
  .conn { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 14px; border-radius: var(--r-pill); background: rgb(0 0 0 / 0.25); border: 1px solid var(--glass-line); font-size: 13px; font-weight: 650; color: var(--text-2); }
  .conn i { width: 8px; height: 8px; border-radius: 50%; background: #ffb454; }
  .conn.online i { background: var(--accent); box-shadow: 0 0 10px rgb(var(--accent-rgb) / 0.8); }

  .stage-area { flex: 1; min-height: 0; display: grid; place-items: center; padding: 8px 24px; }
  .art { width: min(100%, 52svh, 420px); aspect-ratio: 1; border-radius: 26px; overflow: hidden; display: grid; place-items: center; background: var(--glass-strong); color: var(--text-3);
    box-shadow: 0 30px 70px -20px rgb(0 0 0 / 0.7), 0 0 0 1px var(--glass-line);
    transform: scale(0.9); transition: transform 600ms var(--ease-spring); }
  .art.playing { transform: none; }
  .art img { width: 100%; height: 100%; object-fit: cover; }
  .lyrics { position: relative; width: 100%; height: 100%; min-height: 0; touch-action: pan-y; }
  .lyrics :global(.lyrics) { height: 100%; padding: 0 4px; }
  .lstate { display: grid; gap: 14px; padding-top: 30%; }
  .lstate .bar { height: 22px; border-radius: 8px; }
  .lstate.msg { text-align: center; color: var(--text-3); font-size: 17px; }
  .nudge { position: absolute; top: -4px; right: 0; z-index: 2; }
  .hint { position: absolute; top: 0; left: 4px; z-index: 2; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-3); }

  .meta { display: flex; align-items: flex-end; gap: 12px; padding: 4px 24px 4px; }
  .titles { flex: 1; min-width: 0; display: grid; gap: 2px; }
  h1 { font-size: 24px; font-weight: 750; letter-spacing: -0.025em; font-variation-settings: var(--display); }
  .titles p { color: var(--text-2); font-size: 17px; font-weight: 500; }
  .titles small { color: var(--text-3); font-size: 13px; }
  .meta-link { display: inline; padding: 0; border: 0; background: none; color: inherit; font: inherit; letter-spacing: inherit; max-width: 100%; text-align: left; vertical-align: bottom; }
  .meta-link.small { display: block; color: var(--text-3); font-size: 13px; }
  .meta-link:hover, .meta-link:focus-visible { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; outline: none; }
  .device { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px; border-radius: var(--r-pill); background: rgb(var(--accent-rgb) / 0.16); color: var(--accent); font-size: 13px; font-weight: 700; margin-bottom: 4px; }

  .dock { padding: 6px 24px 4px; }
  .controls { display: flex; align-items: center; justify-content: space-between; margin: 2px -6px 6px; }
  .ctl { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; color: var(--text-2); }
  .ctl.big { color: var(--text-1); width: 60px; height: 60px; }
  .ctl.on { color: var(--accent); }
  .ctl:active { transform: scale(0.9); }
  .ctl.play { width: 74px; height: 74px; background: var(--text-1); color: #050506; box-shadow: 0 10px 30px -8px rgb(var(--accent-rgb) / 0.55); }
  .skip { width: 100%; margin-bottom: 6px; }
  .skip.voted { background: var(--accent); color: var(--accent-ink); }
  .volume { display: flex; align-items: center; gap: 10px; color: var(--text-3); height: 36px; }
  .volume input { -webkit-appearance: none; appearance: none; flex: 1; height: 24px; background: transparent; margin: 0; }
  .volume input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(90deg, rgb(255 255 255 / 0.85) var(--v), rgb(255 255 255 / 0.18) var(--v)); }
  .volume input::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; border-radius: 50%; background: #fff; margin-top: -6px; }
  .volume input::-moz-range-track { height: 4px; border-radius: 2px; background: rgb(255 255 255 / 0.18); }
  .volume input::-moz-range-thumb { width: 16px; height: 16px; border: 0; border-radius: 50%; background: #fff; }
  .tools { display: flex; justify-content: space-around; padding-top: 4px; }
  .tool { display: grid; place-items: center; width: 48px; height: 44px; border-radius: 14px; color: var(--text-2); }
  .tool.on { color: var(--accent); }
  .tool:active { background: var(--glass-hover); }

  @media (max-height: 700px) {
    .art { width: min(100%, 42svh); }
    .volume { display: none; }
  }
</style>
