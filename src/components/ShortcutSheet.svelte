<script>
  // The `?` sheet: every keyboard shortcut on one glass card. Esc, ? or a click outside closes it.
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { ui } from '../lib/stores/ui.svelte.js';
  import { shortcutGroups } from '../lib/shortcuts.js';

  let card = $state();
  const close = () => (ui.shortcutsOpen = false);
  function onKey(e) {
    if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }
  onMount(() => {
    const before = document.activeElement;
    card?.focus();
    return () => { if (before instanceof HTMLElement) before.focus(); };
  });
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={close}>
  <div class="card glass" role="dialog" aria-modal="true" aria-labelledby="keys-title" tabindex="-1" bind:this={card} onclick={(e) => e.stopPropagation()}>
    <header>
      <h2 id="keys-title" class="display">Keyboard shortcuts</h2>
      <button class="icon-btn" onclick={close} aria-label="Close"><Icon name="close" size={16} /></button>
    </header>
    <div class="groups">
      {#each shortcutGroups as group (group.title)}
        <section>
          <h3>{group.title}</h3>
          <dl>
            {#each group.keys as [k, d] (k)}
              <dt>{#each k.split(' or ') as part, i (part)}{#if i}<span class="or">or</span>{/if}<kbd>{part}</kbd>{/each}</dt>
              <dd>{d}</dd>
            {/each}
          </dl>
        </section>
      {/each}
    </div>
    <p class="foot">Single-letter keys do nothing while you type in a field.</p>
  </div>
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 85; display: grid; place-items: center; background: rgb(0 0 0 / 0.5); animation: fade 180ms var(--ease-out); padding: var(--s6); }
  @keyframes fade { from { opacity: 0; } }
  .card {
    width: min(980px, 100%); max-height: calc(100vh - 48px); overflow: auto;
    padding: var(--s6) var(--s8) var(--s6); border-radius: var(--r-panel);
    background-color: rgb(16 16 18 / 0.92); box-shadow: var(--shadow-float);
    animation: rise var(--t-panel) var(--ease-spring);
  }
  .card:focus-visible { outline: none; }
  @keyframes rise { from { opacity: 0; transform: translateY(10px) scale(0.98); } }
  header { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--s4); }
  h2 { margin: 0; font-size: var(--fs-h2); }
  .groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--s6) var(--s8); }
  h3 { margin: 0 0 var(--s3); font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-3); }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 9px 14px; margin: 0; font-size: 13.5px; align-items: center; }
  dt { margin: 0; display: flex; align-items: center; gap: 6px; white-space: nowrap; }
  dd { margin: 0; color: var(--text-2); }
  kbd { font: inherit; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 7px; border: 1px solid var(--glass-line); background: rgb(255 255 255 / 0.06); }
  .or { color: var(--text-3); font-size: 11.5px; }
  .foot { margin: var(--s6) 0 0; color: var(--text-3); font-size: 12.5px; }
</style>
