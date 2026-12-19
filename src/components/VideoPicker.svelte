<script>
  // "Choose video…": pick the music video Riddim plays for a song (theatre,
  // the cover and the moving backdrop all use it). Lists what YouTube has,
  // best match first and the song's linked video marked, plus a box to paste
  // any YouTube link and a "No video" option.
  import { tick } from 'svelte';
  import { videoPick, closeVideoPick, chooseVideo } from '../lib/stores/videopick.svelte.js';
  import { clock } from '../lib/format.js';

  let link = $state('');
  let linkInput = $state();
  let lastTrack = null;

  $effect(() => {
    if (!videoPick.open) { lastTrack = null; return; }
    if (videoPick.track === lastTrack) return;
    lastTrack = videoPick.track;
    link = '';
    tick().then(() => linkInput?.focus());
  });

  function submitLink(e) {
    e.preventDefault();
    const url = link.trim();
    if (!url) { videoPick.error = 'Paste a YouTube link first.'; return; }
    chooseVideo({ url });
  }

  const time = (s) => (Number(s) > 0 ? clock(Number(s)) : '');
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && videoPick.open) { e.preventDefault(); e.stopImmediatePropagation(); closeVideoPick(); } }} />

{#if videoPick.open}
  <div class="backdrop" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) closeVideoPick(); }}>
    <div class="dialog glass" role="dialog" aria-modal="true" aria-label="Choose video">
      <header>
        <h2 class="display">Choose video</h2>
        <p class="sub ellipsis">{videoPick.track?.title}{#if videoPick.track?.artist}{` · ${videoPick.track.artist}`}{/if}</p>
      </header>

      <div class="list scroll" aria-busy={videoPick.loading}>
        {#if videoPick.loading}
          {#each Array(4) as _, i (i)}<div class="row skel"><span class="thumb"></span><span class="lines"><i></i><i></i></span></div>{/each}
        {:else if !videoPick.candidates.length}
          <p class="empty">No videos found for this song. You can still paste a link below.</p>
        {:else}
          {#each videoPick.candidates as c (c.videoId)}
            <button class="row" class:current={c.videoId === videoPick.current} disabled={videoPick.busy}
                    onclick={() => chooseVideo({ video_id: c.videoId })}>
              <span class="thumb">
                {#if c.thumbnail}<img src={c.thumbnail} alt="" loading="lazy" />{/if}
                {#if time(c.duration)}<span class="dur">{time(c.duration)}</span>{/if}
              </span>
              <span class="lines">
                <strong class="ellipsis" title={c.title}>{c.title || 'Untitled video'}</strong>
                <span class="ellipsis">{c.channel || ''}</span>
              </span>
              <span class="tags">
                {#if c.videoId === videoPick.current}<span class="tag on">Playing now</span>{/if}
                {#if c.linked}<span class="tag">Linked</span>{/if}
              </span>
            </button>
          {/each}
        {/if}
      </div>

      <form class="paste" onsubmit={submitLink}>
        <input bind:this={linkInput} bind:value={link} placeholder="Or paste a YouTube link" aria-label="YouTube link" spellcheck="false" autocomplete="off" />
        <button type="submit" class="btn-pill btn-glass" disabled={videoPick.busy}>Use link</button>
      </form>

      {#if videoPick.error}<p class="err" role="alert">{videoPick.error}</p>{/if}

      <footer>
        <button class="btn-pill btn-glass" class:on={videoPick.source === 'manual-none'} disabled={videoPick.busy}
                onclick={() => chooseVideo({ none: true })} title="Show the cover art for this song instead of a video">
          No video
        </button>
        <span class="spacer"></span>
        <button class="btn-pill btn-glass" onclick={closeVideoPick}>Cancel</button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed; inset: 0; z-index: 120;
    display: grid; place-items: center;
    background: rgb(0 0 0 / 0.55);
    animation: fade 180ms var(--ease-out);
  }
  .dialog {
    width: min(620px, calc(100vw - 48px)); max-height: min(720px, calc(100vh - 64px));
    display: flex; flex-direction: column; gap: var(--s3, 12px);
    padding: 22px; border-radius: 22px;
    animation: pop 260ms var(--ease-spring);
  }
  header h2 { margin: 0; font-size: 22px; }
  .sub { margin: 4px 0 0; color: var(--text-2); font-size: 13.5px; }

  .list { flex: 1; min-height: 120px; overflow-y: auto; display: grid; gap: 4px; align-content: start; margin: 0 -8px; padding: 0 8px; }
  .row {
    display: flex; align-items: center; gap: 12px; width: 100%;
    padding: 8px; border-radius: 14px; text-align: left; color: inherit;
    background: transparent; border: 1px solid transparent;
    transition: background var(--t-fast);
  }
  .row:hover:not(:disabled) { background: rgb(255 255 255 / 0.07); }
  .row.current { border-color: rgb(var(--accent-rgb) / 0.55); background: rgb(var(--accent-rgb) / 0.1); }
  .thumb { position: relative; flex: none; width: 128px; aspect-ratio: 16 / 9; border-radius: 9px; overflow: hidden; background: rgb(255 255 255 / 0.06); }
  .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .dur { position: absolute; right: 5px; bottom: 5px; padding: 1px 5px; border-radius: 5px; font-size: 11px; font-weight: 700; background: rgb(0 0 0 / 0.75); }
  .lines { flex: 1; min-width: 0; display: grid; gap: 3px; }
  .lines strong { font-size: 14px; }
  .lines span { font-size: 12.5px; color: var(--text-2); }
  .tags { display: flex; gap: 6px; flex: none; }
  .tag { padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: rgb(255 255 255 / 0.1); }
  .tag.on { background: rgb(var(--accent-rgb) / 0.35); }
  .empty { margin: 24px 0; text-align: center; color: var(--text-2); }

  .skel .thumb, .skel i { animation: shimmer 1.2s ease-in-out infinite alternate; }
  .skel i { display: block; height: 11px; border-radius: 6px; background: rgb(255 255 255 / 0.08); }
  .skel i + i { width: 50%; }

  .paste { display: flex; gap: 8px; }
  .paste input {
    flex: 1; min-width: 0; height: 40px; padding: 0 14px; border-radius: 999px;
    background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.12); color: inherit; font: inherit;
  }
  .paste input:focus { outline: none; border-color: rgb(var(--accent-rgb) / 0.7); }
  .err { margin: 0; color: #ff8a8a; font-size: 13px; }
  footer { display: flex; gap: 8px; align-items: center; }
  .spacer { flex: 1; }
  .btn-pill.on { background: rgb(var(--accent-rgb) / 0.35); }

  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { opacity: 0; transform: scale(0.96) translateY(6px); } }
  @keyframes shimmer { from { opacity: 0.5; } to { opacity: 1; } }
</style>
