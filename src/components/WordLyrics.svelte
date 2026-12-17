<script>
  // Synced lyrics. Letter-by-letter fill in a brightened album tint, with the
  // letter being sung lifted and lit; line timing fallback, unsynced text
  // fallback. Click a word (or a line) to seek.
  //
  // Performance: the active line index is reactive, but per-letter fill and the
  // lit letter are written straight to the DOM from one requestAnimationFrame
  // loop, and only for the active line, so nothing re-renders at 60fps.
  import { onMount, tick, untrack } from 'svelte';
  import { lineAt, letterAt, progress, GAP_DOTS_SECONDS } from '../lib/lyrics.js';

  // The clock and the seek action come from the caller, so the phone app can
  // use this component with its own player (LyricsPanel passes the desktop's).
  /** @type {{ data: any, size?: 'panel' | 'stage' | 'phone', clock: () => number, onseek: (seconds: number) => void }} */
  let { data, size = 'panel', clock, onseek } = $props();

  const lines = $derived(data?.lines || []);
  const timed = $derived(data && (data.mode === 'word' || data.mode === 'line'));

  let scroller = $state();
  let active = $state(-1);
  let gap = $state(null); // { after: index, start, end } while an instrumental gap is on
  let userScrolledAt = 0;
  let lineEls = [];
  let hot = null; // the lit letter's element

  function setP(el, value) {
    const v = value.toFixed(3);
    if (el._p !== v) { el._p = v; el.style.setProperty('--p', v); }
  }
  function light(el) {
    if (el === hot) return;
    hot?.classList.remove('hot');
    hot = el;
    el?.classList.add('hot');
  }

  function now() {
    const t = clock();
    return Number.isFinite(t) ? t : 0;
  }

  function centre(i, smooth = true) {
    const el = i < 0 ? null : lineEls[i];
    if (!scroller) return;
    if (!el) { scroller.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' }); return; }
    const top = el.offsetTop - scroller.clientHeight / 2 + el.offsetHeight / 2;
    scroller.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  }

  function paint(t) {
    const i = lineAt(lines, t);
    if (i !== active) {
      active = i;
      if (Date.now() - userScrolledAt > 4000) tick().then(() => centre(i));
    }

    // Breathing dots: before the first line, or in a long gap between lines.
    let g = null;
    if (lines.length && i === -1 && lines[0].start >= GAP_DOTS_SECONDS) g = { after: -1, start: 0, end: lines[0].start };
    else if (i >= 0 && lines[i].gapAfter >= GAP_DOTS_SECONDS && t >= lines[i].end) g = { after: i, start: lines[i].end, end: lines[i].end + lines[i].gapAfter };
    if ((g?.after ?? null) !== (gap?.after ?? null)) gap = g;
    if (g && scroller) scroller.style.setProperty('--gap-p', String(progress(g.start, g.end - 0.25, t)));

    // Letter / line fill for the active line.
    let lit = null;
    if (i >= 0) {
      const el = lineEls[i];
      const line = lines[i];
      if (el && line.words) {
        const spans = el.querySelectorAll('.w');
        for (let j = 0; j < spans.length && j < line.words.length; j++) {
          const w = line.words[j];
          const span = spans[j];
          setP(span, progress(w.start, w.end, t));
          const letters = w.letters;
          if (!letters) continue;
          const cs = span.children;
          if (t >= w.start && t < w.end) {
            const k = letterAt(letters, t);
            if (k >= 0 && cs[k]) lit = cs[k];
          }
          for (let k = 0; k < cs.length && k < letters.length; k++) {
            setP(cs[k], progress(letters[k].start, letters[k].end, t));
          }
        }
      } else if (el) {
        // Line timing only: light the whole line; there's no word timing to sweep.
        el.querySelector('.w')?.style.setProperty('--p', '1');
      }
    }
    light(lit);
  }

  onMount(() => {
    let raf = 0;
    const loop = () => { if (timed && lines.length) paint(now()); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });

  // New lyrics: reset and jump to the right place without animation.
  $effect(() => {
    lines;
    untrack(() => {
      active = -1; gap = null; userScrolledAt = 0; hot = null;
      tick().then(() => { if (timed) { paint(now()); centre(active, false); } });
    });
  });

  function onWheel() { userScrolledAt = Date.now(); }

  function seekTo(e, t) {
    e.stopPropagation();
    onseek(Math.max(0, t - 0.05));
    userScrolledAt = 0;
  }

  function lineState(i) {
    if (i === active) return 'now';
    return i < active ? 'past' : 'future';
  }
</script>

<div class="lyrics scroll {size}" class:timed bind:this={scroller} onwheel={onWheel} ontouchmove={onWheel}>
  {#if data?.mode === 'plain'}
    <div class="plain">
      {#each data.plain.split(/\n{2,}/) as para}
        <p>{#each para.split('\n') as l, k}{#if k}<br />{/if}{l}{/each}</p>
      {/each}
    </div>
  {:else if timed}
    <div class="pad top"></div>
    {#if gap && gap.after === -1}<div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>{/if}
    {#each lines as line, i (i)}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <div
        class="line {lineState(i)}"
        class:words={!!line.words}
        class:near={Math.abs(i - active) === 1}
        bind:this={lineEls[i]}
        role="button"
        tabindex="-1"
        onclick={(e) => seekTo(e, line.start)}
      >
        {#if line.words}
          {#each line.words as w}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <span class="w" onclick={(e) => seekTo(e, w.start)}>{#if w.letters}{#each w.letters as c}<span class="c">{c.ch}</span>{/each}{:else}{w.text}{/if}</span>{' '}
          {/each}
        {:else}
          <span class="w">{line.text}</span>
        {/if}
      </div>
      {#if gap && gap.after === i}<div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>{/if}
    {/each}
    <div class="pad bottom"></div>
  {/if}
</div>

<style>
  .lyrics {
    --fill: color-mix(in oklab, var(--accent) 55%, white);
    --dim: rgb(255 255 255 / 0.32);
    --past: rgb(255 255 255 / 0.5);
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    mask-image: linear-gradient(transparent, #000 14%, #000 80%, transparent);
  }
  .lyrics::-webkit-scrollbar { display: none; }
  .pad.top { height: 38%; }
  .pad.bottom { height: 55%; }

  .line {
    font-weight: 750;
    letter-spacing: -0.01em;
    line-height: 1.22;
    padding: 0.28em 0.35em;
    margin: 0 -0.35em;
    border-radius: 12px;
    cursor: pointer;
    color: var(--dim);
    transform-origin: left center;
    transition: color 400ms var(--ease-out), opacity 400ms var(--ease-out), transform 500ms var(--ease-spring), filter 400ms var(--ease-out);
    text-wrap: balance;
  }
  .line:hover { background: rgb(255 255 255 / 0.05); }
  .line.past { color: var(--past); opacity: 0.75; }
  .line.future { opacity: 0.8; }
  .line.now { transform: scale(1.03); }

  /* Fill: gradient clipped to text; --p drives the sweep. With letter timing
     each letter sweeps on its own, and the letter being sung (.hot) lifts and
     glows; words without letters (line timing) sweep as one. */
  .line .w {
    --p: 0;
    cursor: pointer;
    border-radius: 6px;
  }
  .line .w:has(.c) { white-space: nowrap; }
  .line .w:not(:has(.c)), .line .c {
    background-image: linear-gradient(90deg,
      var(--fill) calc(var(--p) * 100% - 6%),
      var(--dim) calc(var(--p) * 100% + 6%));
    background-size: 100% 100%;
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  .line .c {
    --p: 0;
    display: inline-block;
    transform-origin: 50% 80%;
    transition: transform 160ms var(--ease-out), text-shadow 200ms;
  }
  .line.past .w, .line.past .c { background-image: none; color: var(--past); }
  .line.future .w, .line.future .c { background-image: none; color: var(--dim); }
  .line.now .w:not(:has(.c)) { text-shadow: 0 0 calc(var(--p) * 18px) rgb(var(--accent-rgb) / calc(var(--p) * 0.35)); }
  .line.now .c { text-shadow: 0 0 calc(var(--p) * 14px) rgb(var(--accent-rgb) / calc(var(--p) * 0.3)); }
  .line.now:not(.words) .w { text-shadow: none; }
  .line.now .c:global(.hot) {
    background-image: none;
    color: #fff;
    transform: translateY(-0.07em) scale(1.16);
    text-shadow: 0 0 0.35em rgb(var(--accent-rgb) / 0.95), 0 0 0.9em rgb(var(--accent-rgb) / 0.55);
  }
  .line .w:hover { text-decoration: underline; text-decoration-color: rgb(255 255 255 / 0.25); text-underline-offset: 0.18em; }

  /* Panel size */
  .panel .line { font-size: 21px; }
  .panel { padding: 0 var(--s3); }

  /* Phone size (the phone app's full-screen player) */
  .phone .line { font-size: 27px; padding: 0.22em 0.3em; }
  .phone .line.past, .phone .line.future { filter: blur(0.8px); }
  .phone .line:hover { background: none; }
  .phone .line .w:hover { text-decoration: none; }
  .phone .plain p { font-size: 19px; }
  .phone .pad.top { height: 30%; }

  /* Stage size (Now Playing) */
  .stage .line { font-size: clamp(30px, 2.6vw, 56px); padding: 0.22em 0.3em; }
  .stage .line.past, .stage .line.future { filter: blur(1.4px); }
  .stage .line.near { filter: blur(0.6px); }
  .stage .line:hover { filter: none; }

  .dots { display: flex; gap: 10px; padding: 0.6em 0; }
  .dots i {
    width: 11px; height: 11px; border-radius: 50%;
    background: var(--fill);
    opacity: 0.35;
    animation: breathe 2.4s var(--ease-out) infinite;
  }
  .dots i:nth-child(2) { animation-delay: 0.25s; }
  .dots i:nth-child(3) { animation-delay: 0.5s; }
  .stage .dots i { width: 16px; height: 16px; }
  @keyframes breathe { 0%, 100% { transform: scale(0.8); opacity: 0.3; } 50% { transform: scale(1.15); opacity: 0.9; } }

  .plain { padding: var(--s4) 0 var(--s6); color: var(--text-2); }
  .plain p { margin: 0 0 1.1em; line-height: 1.55; font-weight: 600; }
  .panel .plain p { font-size: 16px; }
  .stage .plain p { font-size: clamp(20px, 1.6vw, 30px); }

  @media (prefers-reduced-motion: reduce) {
    .line, .line .c { transition: none; }
    .line.now .c:global(.hot) { transform: none; }
    .dots i { animation: none; opacity: 0.6; }
  }
</style>
