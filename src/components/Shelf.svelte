<script>
  // Horizontal shelf with snap scrolling, hover arrow buttons and Shift+wheel
  // scrolling. A normal wheel keeps scrolling the page vertically.
  import Icon from './Icon.svelte';
  import { onMount, tick } from 'svelte';

  let {
    title = '', children, loading = false, skeletonCount = 6,
    grid = false, wide = false,
  } = $props();

  let scroller = $state();
  let canLeft = $state(false);
  let canRight = $state(false);

  function update() {
    if (!scroller) return;
    canLeft = scroller.scrollLeft > 4;
    canRight = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 6;
  }

  function scrollByDir(dir) {
    if (!scroller) return;
    scroller.scrollBy({ left: dir * Math.round(scroller.clientWidth * 0.82), behavior: 'smooth' });
  }

  function onwheel(e) {
    if (!e.shiftKey || !scroller) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    scroller.scrollLeft += delta;
    update();
  }

  onMount(() => {
    update();
    let ro;
    if (scroller && 'ResizeObserver' in window) {
      ro = new ResizeObserver(() => update());
      ro.observe(scroller);
    }
    window.addEventListener('resize', update);
    return () => { ro?.disconnect(); window.removeEventListener('resize', update); };
  });

  $effect(() => {
    loading;
    tick().then(update);
  });
</script>

<section class="shelf cols">
  {#if title}
    <header>
      <h2 class="display">{title}</h2>
      {#if !grid && !loading}
        <div class="arrows" class:hidden={!canLeft && !canRight}>
          <button class="arrow" onclick={() => scrollByDir(-1)} disabled={!canLeft} aria-label="Scroll {title} left" title="Scroll left">
            <Icon name="back" size={18} />
          </button>
          <button class="arrow" onclick={() => scrollByDir(1)} disabled={!canRight} aria-label="Scroll {title} right" title="Scroll right">
            <Icon name="forward" size={18} />
          </button>
        </div>
      {/if}
    </header>
  {/if}

  {#if loading}
    {#if grid}
      <div class="skgrid">
        {#each Array(skeletonCount) as _, i (i)}<div class="skeleton skrow" aria-hidden="true"></div>{/each}
      </div>
    {:else}
      <div class="track" class:wide aria-hidden="true">
        {#each Array(skeletonCount) as _, i (i)}<div class="skeleton skcard" class:wide></div>{/each}
      </div>
    {/if}
  {:else if grid}
    <div class="gridwrap">{@render children?.()}</div>
  {:else}
    <div class="track" class:wide bind:this={scroller} onscroll={update} onwheel={onwheel}>
      {@render children?.()}
    </div>
  {/if}
</section>

<style>
  .shelf { display: grid; gap: var(--s3); min-width: 0; }
  header { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); min-height: 34px; }
  :global([data-density='compact']) h2 { font-size: 18px; }
  h2 { margin: 0; font-size: 21px; font-weight: 650; letter-spacing: -0.02em; }
  .arrows { display: flex; gap: var(--s1); transition: opacity var(--t-fast); }
  .arrows.hidden { opacity: 0; pointer-events: none; }
  .arrow {
    width: 32px; height: 32px; border-radius: 50%;
    display: grid; place-items: center; color: var(--text-2);
    background: var(--glass); border: 1px solid var(--glass-line);
    transition: background var(--t-fast), color var(--t-fast), transform var(--t-fast);
  }
  .arrow:hover:not(:disabled) { background: var(--glass-hover); color: var(--text-1); }
  .arrow:active:not(:disabled) { transform: scale(0.92); }
  .arrow:disabled { opacity: 0.3; }

  .track {
    display: flex; gap: var(--s5);
    overflow-x: auto; overflow-y: hidden;
    padding: 4px 2px 10px;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .track::-webkit-scrollbar { display: none; }
  /* Card width comes from the shelf's own width (see .cols in global.css):
     exactly --cols cards fit, so a row never ends on a sliver. */
  .track { --card-w: calc((100cqi - 4px - (var(--cols) - 1) * var(--s5)) / var(--cols)); }
  .track.wide { --card-w: calc((100cqi - 4px - (var(--cols-wide) - 1) * var(--s5)) / var(--cols-wide)); }
  .track :global(.card) {
    flex: none;
    width: var(--card-w);
    scroll-snap-align: start;
  }

  .skcard {
    flex: none; width: var(--card-w);
    aspect-ratio: 1; border-radius: var(--r-card);
  }
  .skcard.wide { aspect-ratio: 16 / 9; }
  .skgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s2) var(--s4); }
  .skrow { height: 56px; border-radius: var(--r-row); }
  .gridwrap { min-width: 0; }
</style>
