<script>
  import Icon from './Icon.svelte';
  import { menu, closeMenu } from '../lib/stores/ui.svelte.js';
  import { tick } from 'svelte';

  let el = $state();
  let pos = $state({ x: 0, y: 0 });
  let active = $state(-1);

  $effect(() => {
    if (!menu.open) return;
    active = -1;
    pos = { x: menu.x, y: menu.y };
    tick().then(() => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      pos = {
        x: Math.min(menu.x, window.innerWidth - r.width - 8),
        y: menu.y + r.height > window.innerHeight - 8 ? Math.max(8, menu.y - r.height) : menu.y,
      };
      el.focus();
    });
  });

  const actionable = $derived(menu.items.map((it, i) => (!it.divider && !it.disabled ? i : -1)).filter((i) => i >= 0));

  function run(item) {
    if (item.disabled || item.divider) return;
    closeMenu();
    item.run?.();
  }
  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const at = actionable.indexOf(active);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      active = actionable[(at + step + actionable.length) % actionable.length];
    } else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); run(menu.items[active]); }
  }
</script>

<svelte:window onpointerdown={(e) => menu.open && !el?.contains(e.target) && closeMenu()} onblur={closeMenu} onresize={closeMenu} />

{#if menu.open}
  <div class="menu glass" bind:this={el} role="menu" tabindex="-1" style:left="{pos.x}px" style:top="{pos.y}px"
       onkeydown={key} oncontextmenu={(e) => e.preventDefault()}>
    {#each menu.items as item, i}
      {#if item.divider}<hr />
      {:else}
        <button role="menuitem" class:active={i === active} disabled={item.disabled}
                onpointerenter={() => (active = item.disabled ? -1 : i)} onclick={() => run(item)}>
          {#if item.icon}<Icon name={item.icon} size={17} />{/if}
          <span>{item.label}</span>
        </button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .menu {
    position: fixed; z-index: 100;
    min-width: 220px; padding: 6px; border-radius: 16px;
    background-color: rgb(18 18 20 / 0.9);
    box-shadow: var(--shadow-float);
    display: grid; gap: 1px;
    animation: pop 220ms var(--ease-spring);
    transform-origin: top left;
  }
  @keyframes pop { from { opacity: 0; transform: scale(0.96); } }
  button {
    display: flex; align-items: center; gap: var(--s3);
    height: 36px; padding: 0 var(--s3); border-radius: 10px;
    color: var(--text-2); font-size: 13.5px; text-align: left; white-space: nowrap;
  }
  button.active { background: rgb(255 255 255 / 0.09); color: var(--text-1); }
  button:disabled { color: var(--text-3); }
  hr { border: 0; border-top: 1px solid var(--glass-line); margin: 4px 6px; }
</style>
