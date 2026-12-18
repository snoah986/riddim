<script>
  // A mix from the Home feed or the artist mixer: art when the mix has some,
  // otherwise a coloured tile with the artists' initials. Same .card shape as
  // MediaCard, so shelves size it the same way.
  import Icon from './Icon.svelte';
  import { art } from '../lib/format.js';
  import { openMenu } from '../lib/stores/ui.svelte.js';
  import { mixHue, mixInitials } from '../lib/mixes.js';

  let { card, busy = false, onplay = null, menu = null } = $props();
  const hue = $derived(mixHue(card?.title));
  const initials = $derived(mixInitials(card));
  const kind = $derived(card?.type === 'radio' ? 'Radio' : card?.type === 'genre' ? 'Mix' : 'Blend');

  function key(e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onplay?.(); }
    else if (menu && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) openMenu(e, menu());
  }
</script>

<div class="card mix" role="button" tabindex="0" style:--h={hue}
     onclick={() => onplay?.()} onkeydown={key}
     oncontextmenu={(e) => { if (menu) openMenu(e, menu()); }} aria-label="Play {card.title}" aria-busy={busy}>
  <div class="art">
    {#if card.thumbnail}
      <img src={art(card.thumbnail, 360)} alt="" loading="lazy" decoding="async" draggable="false" />
    {/if}
    <div class="wash" class:solid={!card.thumbnail}>
      {#if !card.thumbnail}
        <div class="initials">{#each initials as letter, i (i)}<span>{letter}</span>{/each}</div>
      {/if}
      <span class="tag">{kind}</span>
    </div>
    <span class="playbtn" aria-hidden="true">
      {#if busy}<span class="spin"></span>{:else}<Icon name="play" size={20} />{/if}
    </span>
  </div>
  <div class="text">
    <span class="t ellipsis">{card.title}</span>
    {#if card.subtitle}<span class="s ellipsis">{card.subtitle}</span>{/if}
  </div>
</div>

<style>
  .card { display: grid; gap: var(--s2); text-align: left; min-width: 0; cursor: pointer; border-radius: var(--r-card); }
  .art {
    position: relative; aspect-ratio: 1; border-radius: var(--r-card); overflow: hidden;
    border: 1px solid var(--glass-line);
    background: hsl(var(--h) 45% 22%);
    transition: transform var(--t-page) var(--ease-spring), box-shadow var(--t-page) var(--ease-out);
  }
  .art img { width: 100%; height: 100%; object-fit: cover; }
  .wash {
    position: absolute; inset: 0; display: grid; align-content: space-between; padding: var(--s3);
    background: linear-gradient(160deg, hsl(var(--h) 70% 50% / 0.55), hsl(calc(var(--h) + 40) 60% 18% / 0.85));
  }
  .wash.solid { background: linear-gradient(150deg, hsl(var(--h) 72% 52%), hsl(calc(var(--h) + 50) 62% 22%)); }
  .initials { display: flex; gap: 2px; font-size: clamp(30px, 3.2vw, 56px); font-weight: 750; letter-spacing: -0.04em; color: rgb(255 255 255 / 0.92); line-height: 1; }
  .initials span + span::before { content: '+'; opacity: 0.5; margin: 0 2px; font-weight: 500; }
  .tag {
    justify-self: start; align-self: end;
    font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
    padding: 3px 8px; border-radius: 999px; background: rgb(0 0 0 / 0.35); color: #fff;
  }
  .card:hover .art, .card:focus-visible .art { transform: translateY(-4px); box-shadow: 0 18px 40px rgb(0 0 0 / 0.5), 0 10px 46px hsl(var(--h) 70% 50% / 0.35); }
  .card:focus-visible { outline: none; }
  .card:focus-visible .art { outline: 2px solid var(--accent); outline-offset: 3px; }
  .playbtn {
    position: absolute; right: var(--s3); bottom: var(--s4);
    width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center;
    background: var(--accent); color: var(--accent-ink);
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.45);
    opacity: 0; transform: translateY(8px) scale(0.92);
    transition: opacity var(--t-fast), transform var(--t-page) var(--ease-spring);
  }
  .card:hover .playbtn, .card:focus-within .playbtn, .card[aria-busy='true'] .playbtn { opacity: 1; transform: none; }
  .spin { width: 18px; height: 18px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 700ms linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .text { display: grid; min-width: 0; gap: 1px; }
  .t { font-weight: 600; font-size: 14px; }
  .s { font-size: 13px; color: var(--text-2); }
</style>
