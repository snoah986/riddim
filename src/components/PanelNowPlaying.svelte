<script>
  // Side panel › Now Playing tab: the cover, details, the line being sung and
  // quick ways into full screen and theatre.
  import { onMount } from 'svelte';
  import { player, current, engine } from '../lib/stores/player.svelte.js';
  import { lyrics, ensureLyrics } from '../lib/stores/lyrics.svelte.js';
  import { openNowPlaying } from '../lib/stores/nowplaying.svelte.js';
  import { openMenu } from '../lib/stores/ui.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { lineAt } from '../lib/lyrics.js';
  import { art } from '../lib/format.js';
  import { openArtist, openAlbum } from '../lib/nav.js';

  const track = $derived(current());
  const nextUp = $derived(player.queue[player.index + 1] || null);
  $effect(() => { ensureLyrics(track); });

  const lines = $derived(lyrics.trackId === track?.videoId && lyrics.data?.lines?.length ? lyrics.data.lines : []);
  let sung = $state('');
  onMount(() => {
    let raf = 0;
    const loop = () => {
      if (lines.length) {
        const i = lineAt(lines, engine.el?.currentTime ?? player.position);
        const text = i >= 0 ? lines[i].text : '';
        if (text !== sung) sung = text;
      } else if (sung) sung = '';
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
</script>

<div class="body scroll">
  {#if track}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="cover" onclick={() => openNowPlaying()} oncontextmenu={(e) => openMenu(e, trackMenu(track, { inPlayer: true }))} title="Open full screen (F)">
      {#key track.videoId}<img src={art(track.thumbnail, 720)} alt="" />{/key}
    </div>
    <h3 class="display">{track.title}</h3>
    <p class="sub">{#if track.artist}<button class="link-btn ellipsis" onclick={() => openArtist({ id: track.artistId, name: track.artist })} title="Go to {track.artist}">{track.artist}</button>{/if}{#if track.album}<br /><button class="link-btn ellipsis" onclick={() => openAlbum({ id: track.albumId, title: track.album, artist: track.artist })} title="Go to album {track.album}">{track.album}</button>{/if}</p>
    {#if sung}{#key sung}<p class="sung">“{sung}”</p>{/key}{/if}
    <div class="btns">
      <button class="btn-pill btn-glass" onclick={() => openNowPlaying()}>Full screen <kbd>F</kbd></button>
      <button class="btn-pill btn-glass" onclick={() => openNowPlaying({ theatre: true })}>Theatre <kbd>T</kbd></button>
    </div>
    {#if nextUp}
      <div class="next">
        <span class="label">Up next</span>
        <div class="nrow">
          <img src={art(nextUp.thumbnail, 96)} alt="" />
          <div><strong class="ellipsis">{nextUp.title}</strong><span class="ellipsis">{nextUp.artist}</span></div>
        </div>
      </div>
    {/if}
  {:else}
    <p class="empty">Nothing is playing.</p>
  {/if}
</div>

<style>
  .body { flex: 1; padding: var(--s2) var(--s4) var(--s5); display: flex; flex-direction: column; }
  .cover { width: 100%; aspect-ratio: 1; border-radius: 20px; overflow: hidden; cursor: pointer; box-shadow: 0 24px 50px -16px rgb(0 0 0 / 0.7), 0 0 80px -30px rgb(var(--accent-rgb) / 0.6); transition: transform 400ms var(--ease-spring); }
  .cover:hover { transform: scale(1.015); }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  h3 { margin: var(--s4) 0 4px; font-size: 22px; font-weight: 800; letter-spacing: -0.01em; line-height: 1.15; }
  .sub { margin: 0; color: var(--text-2); font-size: 14px; font-weight: 600; line-height: 1.45; }
  .sub span { color: var(--text-3); font-weight: 500; }
  .sung { margin: var(--s3) 0 0; font-size: 15px; font-weight: 700; color: color-mix(in oklab, var(--accent) 55%, white); animation: rise 400ms var(--ease-out); }
  @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
  .btns { display: flex; gap: var(--s2); margin-top: var(--s4); }
  .btns button { flex: 1; justify-content: center; }
  kbd { font: inherit; font-size: 11px; opacity: 0.55; margin-left: 6px; padding: 1px 6px; border-radius: 6px; border: 1px solid var(--glass-line); }
  .next { margin-top: var(--s5); }
  .label { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-3); }
  .nrow { display: flex; align-items: center; gap: var(--s3); margin-top: var(--s2); min-width: 0; }
  .nrow img { width: 44px; height: 44px; border-radius: 10px; object-fit: cover; flex: none; }
  .nrow div { display: flex; flex-direction: column; min-width: 0; }
  .nrow strong { font-size: 14px; }
  .nrow span { font-size: 12.5px; color: var(--text-2); }
  .empty { color: var(--text-3); text-align: center; margin-top: 40%; }
</style>
