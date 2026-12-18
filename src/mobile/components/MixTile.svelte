<script>
  // A mix card on the phone: art, or a coloured tile with the artists' initials.
  import Icon from '../../components/Icon.svelte';
  import { mixHue, mixInitials } from '../../lib/mixes.js';
  let { card, busy = false, onplay } = $props();
  const hue = $derived(mixHue(card.title));
  const kind = $derived(card.type === 'radio' ? 'Radio' : card.type === 'genre' ? 'Mix' : 'Blend');
</script>

<button class="mix" style:--h={hue} onclick={onplay} aria-busy={busy}>
  <span class="tile">
    {#if card.thumbnail}<img src={card.thumbnail} alt="" loading="lazy" />{/if}
    <span class="wash" class:solid={!card.thumbnail}>
      {#if !card.thumbnail}<span class="ini">{mixInitials(card).join('+')}</span>{/if}
      <span class="tag">{kind}</span>
    </span>
    <span class="play">{#if busy}<span class="spin"></span>{:else}<Icon name="play" size={16} />{/if}</span>
  </span>
  <strong class="clamp">{card.title}</strong>
  {#if card.subtitle}<small class="ellipsis">{card.subtitle}</small>{/if}
</button>

<style>
  .mix { flex: none; width: 132px; display: grid; gap: 6px; text-align: left; scroll-snap-align: start; }
  .mix:active { transform: scale(0.97); }
  .tile { position: relative; width: 132px; height: 132px; border-radius: 18px; overflow: hidden; background: hsl(var(--h) 45% 22%); }
  .tile img { width: 100%; height: 100%; object-fit: cover; }
  .wash { position: absolute; inset: 0; display: grid; align-content: space-between; padding: 10px; background: linear-gradient(160deg, hsl(var(--h) 70% 50% / 0.5), hsl(calc(var(--h) + 40) 60% 16% / 0.85)); }
  .wash.solid { background: linear-gradient(150deg, hsl(var(--h) 72% 52%), hsl(calc(var(--h) + 50) 62% 22%)); }
  .ini { font-size: 30px; font-weight: 800; letter-spacing: -0.03em; color: rgb(255 255 255 / 0.92); }
  .tag { justify-self: start; align-self: end; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 3px 7px; border-radius: 999px; background: rgb(0 0 0 / 0.35); color: #fff; }
  .play { position: absolute; right: 8px; bottom: 8px; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); }
  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 700ms linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  strong { font-size: 14px; font-weight: 600; line-height: 1.25; }
  small { color: var(--text-3); font-size: 12px; margin-top: -4px; }
  .clamp { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
