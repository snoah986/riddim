<script>
  // Full-screen Now Playing (F). Layouts cycle with V: Lyrics · Cinematic · Cover.
  // Theatre (T) shows the muted music video, or a looping backdrop. Esc steps out.
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import ScrubBar from './ScrubBar.svelte';
  import LyricsPanel from './LyricsPanel.svelte';
  import Theatre from './Theatre.svelte';
  import TheatreSuggestions from './TheatreSuggestions.svelte';
  import BackdropVideo from './BackdropVideo.svelte';
  import CoverVideo from './CoverVideo.svelte';
  import QueueList from './QueueList.svelte';
  import {
    player, current, togglePlay, next, previous, toggleShuffle, cycleRepeat, toggleLike,
  } from '../lib/stores/player.svelte.js';
  import { menu, openMenu } from '../lib/stores/ui.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { art } from '../lib/format.js';
  import { openArtist, openAlbum } from '../lib/nav.js';
  import {
    np, closeNowPlaying, toggleTheatre, cycleLayout, toggleFullscreen, fullscreen, exitFullscreen, toggleTheatreQueue,
  } from '../lib/stores/nowplaying.svelte.js';

  const track = $derived(current());
  const liked = $derived(track ? player.liked.has(track.videoId) : false);
  const layoutName = { lyrics: 'Lyrics', cinematic: 'Cinematic', cover: 'Cover' };

  // Controls fade after 3s without the mouse in theatre and cinematic.
  let idle = $state(false);
  let timer = 0;
  const fades = $derived(np.theatre || np.layout === 'cinematic');
  function wake() {
    idle = false;
    clearTimeout(timer);
    timer = setTimeout(() => { idle = true; }, 3000);
  }
  onMount(() => { wake(); return () => clearTimeout(timer); });

  function onKey(e) {
    if (menu.open) return;
    const t = e.target;
    if (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (fullscreen.on) exitFullscreen();
      else if (suggestOpen) suggestOpen = false;
      else if (np.theatre) toggleTheatre();
      else closeNowPlaying();
    } else if (e.key === 'F11') {
      e.preventDefault(); toggleFullscreen();
    } else if ((e.key === 'v' || e.key === 'V') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      cycleLayout(); wake();
    }
    wake();
  }

  // Theatre: scrolling down brings in the similar-songs panel; scrolling up closes it.
  let suggestOpen = $state(false);
  function onWheel(e) {
    if (!np.theatre || !track) return;
    if (e.target instanceof Element && e.target.closest('.tqueue')) return;   // the queue scrolls on its own
    if (e.deltaY > 6) suggestOpen = true;
    else if (e.deltaY < -6 && !(e.target instanceof Element && e.target.closest('.tsuggest'))) suggestOpen = false;
    if (suggestOpen) wake();
  }
  $effect(() => { if (!np.theatre) suggestOpen = false; });

  // The Queue chip shows the queue beside the video again, even when the
  // recommended-songs sheet was covering it.
  function showTheatreQueue() {
    suggestOpen = false;
    if (!np.theatreQueue) toggleTheatreQueue();
  }

  const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="np layout-{np.layout}"
  class:theatre={np.theatre}
  class:suggest-open={suggestOpen}
  class:idle={idle && fades && !suggestOpen}
  role="dialog"
  aria-modal="true"
  aria-label="Now Playing"
  tabindex="-1"
  onmousemove={wake}
  onpointerdown={wake}
  onwheel={onWheel}
>
  <!-- Background -->
  {#if np.theatre}
    <Theatre {track} />
  {:else if track}
    {#key track.videoId}
      {#if np.layout === 'cinematic'}
        <img class="bg sharp" src={art(track.thumbnail, 1200)} alt="" />
      {:else}
        <!-- Blurred on a 1/8-size layer, then scaled up: no 60px blur over a 6K window. -->
        <div class="bg soft"><img src={art(track.thumbnail, 120)} alt="" /></div>
      {/if}
    {/key}
    <!-- The song's music video over the cover, once it's playing in step. -->
    <BackdropVideo dim={np.layout !== 'cinematic'} />
  {/if}
  <div class="shade"></div>

  <!-- Top bar -->
  <header data-tauri-drag-region={isTauri ? '' : undefined}>
    <button class="icon-btn" onclick={closeNowPlaying} aria-label="Close Now Playing" title="Close (Esc)">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    <div class="spacer" data-tauri-drag-region={isTauri ? '' : undefined}></div>
    {#if !np.theatre}
      <button class="chip" onclick={cycleLayout} title="Change layout (V)">{layoutName[np.layout]}</button>
    {/if}
    {#if np.theatre}
      <button class="chip" class:on={suggestOpen} onclick={() => (suggestOpen = !suggestOpen)} aria-pressed={suggestOpen} title="Recommended songs (scroll down)">
        <Icon name="music" size={15} />
        For you
      </button>
      <button class="chip" class:on={np.theatreQueue && !suggestOpen} onclick={showTheatreQueue} aria-pressed={np.theatreQueue && !suggestOpen} title="Queue (Q)">
        <Icon name="queue" size={15} />
        Queue
      </button>
    {/if}
    <button class="chip" class:on={np.theatre} onclick={toggleTheatre} aria-pressed={np.theatre} title="Theatre (T)">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M10 9.5v5l4.5-2.5z" fill="currentColor" /></svg>
      Theatre
    </button>
    <button class="icon-btn" onclick={toggleFullscreen} aria-label={fullscreen.on ? 'Exit full screen' : 'Full screen'} title="Full screen (F11)">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        {#if fullscreen.on}<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />{:else}<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />{/if}
      </svg>
    </button>
  </header>

  <!-- Content -->
  {#if !track}
    <div class="empty"><p>Nothing is playing.</p></div>
  {:else if !np.theatre}
    {#if np.layout === 'lyrics'}
      <section class="split">
        <div class="art-col">
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="cover big" oncontextmenu={(e) => openMenu(e, trackMenu(track, { inPlayer: true }))}>
            <CoverVideo {track} size={900} />
          </div>
          <div class="meta">
            <h1 class="display ellipsis" title={track.title}>{track.title}</h1>
            <p class="ellipsis">{#if track.artist}<button class="link-btn ellipsis" onclick={() => openArtist({ id: track.artistId, name: track.artist })} title="Go to {track.artist}">{track.artist}</button>{/if}{#if track.album}<span class="dot">·</span><button class="link-btn ellipsis" onclick={() => openAlbum({ id: track.albumId, title: track.album, artist: track.artist })} title="Go to album {track.album}">{track.album}</button>{/if}</p>
          </div>
        </div>
        <div class="lyr-col"><LyricsPanel size="stage" /></div>
      </section>
    {:else if np.layout === 'cover'}
      <section class="centre">
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="cover huge" oncontextmenu={(e) => openMenu(e, trackMenu(track, { inPlayer: true }))}>
          <CoverVideo {track} size={1200} />
        </div>
        <h1 class="display ellipsis">{track.title}</h1>
        <p class="ellipsis">{#if track.artist}<button class="link-btn ellipsis" onclick={() => openArtist({ id: track.artistId, name: track.artist })} title="Go to {track.artist}">{track.artist}</button>{/if}</p>
      </section>
    {/if}
  {/if}

  <!-- Theatre: scroll down for songs similar to the one playing. -->
  {#if np.theatre && track}
    <TheatreSuggestions {track} open={suggestOpen} onclose={() => (suggestOpen = false)} />
  {/if}

  <!-- Theatre: the queue stays in view beside the video (hidden while the
       recommended-songs sheet covers it). -->
  {#if np.theatre && track && np.theatreQueue && !suggestOpen}
    <aside class="tqueue glass scroll" aria-label="Queue">
      <QueueList showNow={false} limit={30} />
    </aside>
  {/if}

  <!-- Controls -->
  {#if track}
    <footer class:corner={np.layout === 'cinematic' || np.theatre}>
      {#if np.layout === 'cinematic' || np.theatre}
        <div class="mini">
          <div class="cover small">{#key track.videoId}<img src={art(track.thumbnail, 240)} alt="" />{/key}</div>
          <div class="mini-meta">
            <strong class="display ellipsis">{track.title}</strong>
            {#if track.artist}<button class="link-btn ellipsis" onclick={() => openArtist({ id: track.artistId, name: track.artist })} title="Go to {track.artist}">{track.artist}</button>{/if}
          </div>
        </div>
      {/if}
      <div class="controls glass">
        <div class="row">
          <button class="icon-btn" class:on={liked} onclick={() => toggleLike()} aria-label={liked ? 'Unlike' : 'Like'} title="Like (L)"><Icon name="heart" fill={liked} size={19} /></button>
          <span class="gap"></span>
          <button class="icon-btn" class:on={player.shuffle} onclick={toggleShuffle} aria-pressed={player.shuffle} aria-label="Shuffle" title="Shuffle (S)"><Icon name="shuffle" size={18} /></button>
          <button class="icon-btn" onclick={previous} aria-label="Previous" title="Previous (Ctrl+←)"><Icon name="prev" size={20} /></button>
          <button class="play" onclick={togglePlay} aria-label={player.playing ? 'Pause' : 'Play'} title="Play/pause (Space)">
            <Icon name={player.playing ? 'pause' : 'play'} size={24} />
          </button>
          <button class="icon-btn" onclick={next} aria-label="Next" title="Next (Ctrl+→)"><Icon name="next" size={20} /></button>
          <button class="icon-btn" class:on={player.repeat !== 'off'} onclick={cycleRepeat} aria-label="Repeat: {player.repeat}" title="Repeat (R)"><Icon name={player.repeat === 'one' ? 'repeatOne' : 'repeat'} size={18} /></button>
          <span class="gap"></span>
          <button class="icon-btn" onclick={(e) => openMenu(e, trackMenu(track, { inPlayer: true }))} aria-label="More" title="More"><Icon name="more" size={19} /></button>
        </div>
        <ScrubBar />
      </div>
    </footer>
  {/if}
</div>

<style>
  .np {
    position: fixed; inset: 0; z-index: 60;
    display: flex; flex-direction: column;
    background: #050506;
    overflow: hidden;
    animation: open 520ms var(--ease-spring);
    color: var(--text-1);
  }
  @keyframes open { from { opacity: 0; transform: scale(0.97) translateY(14px); } }
  .np.idle { cursor: none; }

  .bg { position: absolute; animation: fade 900ms var(--ease-out); }
  .bg.soft { inset: -8%; overflow: hidden; transform: scale(calc(1.04 + var(--pulse, 0) * 0.02)); }
  .bg.soft img {
    width: 12.5%; height: 12.5%; object-fit: cover;
    transform: scale(8); transform-origin: 0 0;
    filter: blur(7.5px) saturate(1.4) brightness(0.55);
  }
  .bg.sharp { inset: 0; width: 100%; height: 100%; object-fit: cover; filter: saturate(1.1) brightness(0.8); }
  @keyframes fade { from { opacity: 0; } }
  .shade {
    position: absolute; inset: 0; pointer-events: none;
    background:
      radial-gradient(120% 90% at 30% 40%, transparent 40%, rgb(0 0 0 / 0.55) 100%),
      linear-gradient(transparent 55%, rgb(0 0 0 / 0.55));
  }
  .layout-cinematic .shade { background: radial-gradient(110% 80% at 50% 45%, transparent 35%, rgb(0 0 0 / 0.75) 100%), linear-gradient(transparent 50%, rgb(0 0 0 / 0.7)); }
  .theatre .shade { background: linear-gradient(rgb(0 0 0 / 0.45), transparent 18%, transparent 72%, rgb(0 0 0 / 0.65)); }

  header {
    position: relative; z-index: 5;
    display: flex; align-items: center; gap: var(--s2);
    height: 56px; padding: 0 var(--s4);
    transition: opacity 500ms var(--ease-out);
  }
  .spacer { flex: 1; align-self: stretch; }
  .chip {
    display: inline-flex; align-items: center; gap: 6px;
    height: 32px; padding: 0 14px; border-radius: 999px;
    font-size: 12.5px; font-weight: 650; color: var(--text-2);
    background: rgb(255 255 255 / 0.08); border: 1px solid var(--glass-line);
    backdrop-filter: blur(12px);
    transition: background var(--t-fast), color var(--t-fast);
  }
  .chip:hover { background: rgb(255 255 255 / 0.14); color: var(--text-1); }
  .chip.on { background: rgb(var(--accent-rgb) / 0.25); color: var(--text-1); border-color: rgb(var(--accent-rgb) / 0.5); }

  .split {
    position: relative; z-index: 2; flex: 1; min-height: 0;
    display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    gap: clamp(32px, 5vw, 120px);
    padding: var(--s4) clamp(32px, 6vw, 160px) 0;
    max-width: 2600px; width: 100%; margin: 0 auto;
  }
  .art-col { display: flex; flex-direction: column; justify-content: center; gap: var(--s5); min-width: 0; padding-bottom: 170px; }
  .lyr-col { min-height: 0; height: 100%; padding-bottom: 150px; }
  .cover { position: relative; overflow: hidden; background: rgb(255 255 255 / 0.06); flex: none; }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; animation: fade 500ms var(--ease-out); }
  .cover.big {
    width: min(100%, 56vh); aspect-ratio: 1; border-radius: 28px;
    box-shadow: 0 40px 90px -20px rgb(0 0 0 / 0.75), 0 0 120px -30px rgb(var(--accent-rgb) / 0.6);
    transform: scale(calc(1 + var(--pulse, 0) * 0.012));
  }
  .meta h1 { margin: 0; font-size: clamp(30px, 2.8vw, 64px); line-height: 1.05; font-weight: 800; letter-spacing: -0.02em; }
  .meta p { margin: 10px 0 0; font-size: clamp(16px, 1.2vw, 24px); color: var(--text-2); font-weight: 600; }
  .dot { margin: 0 0.45em; opacity: 0.6; }

  .centre {
    position: relative; z-index: 2; flex: 1; min-height: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: var(--s3); padding: 0 var(--s6) 170px; text-align: center;
  }
  .cover.huge { width: min(62vh, 70vw); aspect-ratio: 1; border-radius: 32px; box-shadow: 0 50px 110px -20px rgb(0 0 0 / 0.8), 0 0 160px -30px rgb(var(--accent-rgb) / 0.6); margin-bottom: var(--s3); }
  .centre h1 { margin: 0; font-size: clamp(30px, 3vw, 64px); font-weight: 800; letter-spacing: -0.02em; max-width: 80vw; }
  .centre p { margin: 0; color: var(--text-2); font-size: clamp(16px, 1.3vw, 24px); font-weight: 600; max-width: 70vw; }

  footer {
    position: absolute; left: 0; right: 0; bottom: 0; z-index: 7;
    display: flex; justify-content: center; align-items: flex-end; gap: var(--s4);
    padding: 0 var(--s5) var(--s5);
    transition: opacity 500ms var(--ease-out), transform 500ms var(--ease-out);
  }
  footer.corner { justify-content: space-between; }
  .controls {
    width: min(720px, 100%);
    padding: var(--s3) var(--s4) var(--s2);
    border-radius: 26px;
    background-color: rgb(14 14 16 / 0.45);
  }
  .row { display: flex; align-items: center; justify-content: center; gap: var(--s2); margin-bottom: 4px; }
  .row .gap { flex: 1; }
  .icon-btn.on { color: var(--accent); }
  .play {
    width: 54px; height: 54px; border-radius: 50%;
    display: grid; place-items: center;
    background: var(--text-1); color: #050506;
    transition: transform 300ms var(--ease-spring);
    margin: 0 var(--s2);
  }
  .play:hover { transform: scale(1.06); }
  .play:active { transform: scale(0.95); }

  .mini { display: flex; align-items: flex-end; gap: var(--s4); min-width: 0; max-width: 46vw; }
  .cover.small { width: clamp(96px, 9vw, 180px); aspect-ratio: 1; border-radius: 20px; box-shadow: 0 20px 50px -10px rgb(0 0 0 / 0.7); }
  .mini-meta { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding-bottom: 6px; }
  .mini-meta strong { font-size: clamp(24px, 2.4vw, 52px); font-weight: 800; letter-spacing: -0.02em; line-height: 1.05; }
  .mini-meta span { font-size: clamp(15px, 1.1vw, 22px); color: var(--text-2); font-weight: 600; }
  .corner .controls { width: min(560px, 46vw); }
  /* With the recommended-songs sheet up, the controls sit centred over it and
     the big corner title steps out of the list's way. */
  .np.suggest-open footer { justify-content: center; }
  .np.suggest-open .mini { display: none; }

  .np.idle header, .np.idle footer { opacity: 0; pointer-events: none; }
  .np.idle footer { transform: translateY(12px); }

  .tqueue {
    position: absolute; z-index: 4; right: var(--s5); top: 68px; bottom: 150px;
    width: clamp(340px, 28vw, 520px);
    padding: 0 var(--s2) var(--s3);
    border-radius: 24px;
    background-color: rgb(10 10 12 / 0.5);
    overflow-y: auto;
    animation: fade 400ms var(--ease-out);
    transition: opacity 500ms var(--ease-out);
  }
  /* Stays visible when the controls hide, just a little quieter. */
  .np.idle .tqueue { opacity: 0.72; }
  .np.idle .tqueue:hover { opacity: 1; }
  .empty { flex: 1; display: grid; place-items: center; color: var(--text-3); position: relative; z-index: 2; }

  @media (max-width: 900px) {
    .split { grid-template-columns: 1fr; grid-template-rows: auto 1fr; padding: var(--s2) var(--s4) 0; gap: var(--s3); }
    .art-col { flex-direction: row; align-items: center; padding-bottom: 0; }
    .cover.big { width: 96px; border-radius: 16px; }
    .meta h1 { font-size: 24px; }
    footer.corner { flex-direction: column; align-items: stretch; }
    .corner .controls, .mini { width: 100%; max-width: none; }
    .tqueue { top: 64px; bottom: auto; max-height: 36vh; left: var(--s4); right: var(--s4); width: auto; }
  }
  @media (prefers-reduced-motion: reduce) { .np { animation: none; } }
</style>
