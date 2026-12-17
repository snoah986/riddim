<script>
  import Icon from './Icon.svelte';
  import { menu, closeMenu } from '../lib/stores/ui.svelte.js';
  import { tick } from 'svelte';

  let el = $state();
  let pos = $state({ x: 0, y: 0 });
  let active = $state(-1);
  let sub = $state(-1);
  let subEl = $state();
  let subPos = $state({ x: -9999, y: -9999 });
  let subAnchor = null;

  $effect(() => {
    if (!menu.open) { sub = -1; return; }
    active = -1;
    sub = -1;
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
  const subItems = $derived.by(() => {
    if (sub < 0) return [];
    const item = menu.items[sub];
    if (!item) return [];
    return typeof item.submenu === 'function' ? item.submenu() : (item.submenu || []);
  });

  function hasSub(item) { return !item.divider && !item.disabled && !!item.submenu; }

  function run(item) {
    if (item.disabled || item.divider) return;
    closeMenu();
    item.run?.();
  }

  function showSub(i, item, anchor) {
    if (!hasSub(item)) return;
    sub = i;
    subAnchor = anchor;
    subPos = { x: -9999, y: -9999 };
    tick().then(() => {
      if (!subEl || !subAnchor) return;
      const r = subEl.getBoundingClientRect();
      const a = subAnchor.getBoundingClientRect();
      let x = a.right + 6;
      if (x + r.width > window.innerWidth - 8) x = Math.max(8, a.left - r.width - 6);
      let y = a.top - 6;
      if (y + r.height > window.innerHeight - 8) y = Math.max(8, window.innerHeight - r.height - 8);
      subPos = { x, y };
    });
  }

  function runSub(item) {
    if (!item || item.disabled || item.divider) return;
    closeMenu();
    item.run?.();
  }

  function key(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (sub >= 0) { sub = -1; el?.focus(); } else closeMenu();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sub = -1;
      const at = actionable.indexOf(active);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      active = actionable[(at + step + actionable.length) % actionable.length];
    } else if (e.key === 'ArrowRight' && active >= 0 && hasSub(menu.items[active])) {
      e.preventDefault();
      const anchor = el?.querySelectorAll('button')[active] || null;
      showSub(active, menu.items[active], anchor);
      tick().then(() => subEl?.focus());
    } else if (e.key === 'ArrowLeft' && sub >= 0) {
      e.preventDefault();
      sub = -1;
      el?.focus();
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      const item = menu.items[active];
      if (hasSub(item)) {
        const anchor = el?.querySelectorAll('button')[active] || null;
        showSub(active, item, anchor);
        tick().then(() => subEl?.focus());
      } else run(item);
    }
  }

  function subKey(e) {
    if (e.key === 'Escape' || e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      sub = -1;
      el?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const list = subItems.map((it, i) => (!it.divider && !it.disabled ? i : -1)).filter((i) => i >= 0);
      if (!list.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const cur = list.indexOf(active);
      active = list[(cur + step + list.length) % list.length];
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = subItems[active];
      if (it) runSub(it);
    }
  }
</script>

<svelte:window onpointerdown={(e) => menu.open && !el?.contains(e.target) && !subEl?.contains(e.target) && closeMenu()} onblur={closeMenu} onresize={closeMenu} />

{#if menu.open}
  <div class="menu glass" bind:this={el} role="menu" tabindex="-1" style:left="{pos.x}px" style:top="{pos.y}px"
       onkeydown={key} oncontextmenu={(e) => e.preventDefault()}>
    {#each menu.items as item, i}
      {#if item.divider}<hr />
      {:else}
        <button role="menuitem" class:active={i === active || i === sub} disabled={item.disabled}
                aria-haspopup={hasSub(item) ? 'menu' : undefined}
                aria-expanded={hasSub(item) ? sub === i : undefined}
                onpointerenter={(e) => {
                  active = item.disabled ? -1 : i;
                  if (hasSub(item)) showSub(i, item, e.currentTarget);
                  else if (sub !== -1) sub = -1;
                }}
                onclick={(e) => {
                  if (hasSub(item)) { if (sub === i) sub = -1; else showSub(i, item, e.currentTarget); }
                  else run(item);
                }}>
          {#if item.icon}<Icon name={item.icon} size={17} />{/if}
          <span class="label">{item.label}</span>
          {#if hasSub(item)}<span class="chev"><Icon name="forward" size={14} /></span>{/if}
        </button>
      {/if}
    {/each}
  </div>

  {#if sub >= 0 && subItems.length}
    <div class="menu sub glass" bind:this={subEl} role="menu" tabindex="-1"
         style:left="{subPos.x}px" style:top="{subPos.y}px"
         onkeydown={subKey} oncontextmenu={(e) => e.preventDefault()}>
      {#each subItems as item, i}
        {#if item.divider}<hr />
        {:else}
          <button role="menuitem" class:active={i === active} disabled={item.disabled}
                  onpointerenter={() => (active = item.disabled ? -1 : i)} onclick={() => runSub(item)}>
            {#if item.icon}<Icon name={item.icon} size={17} />{/if}
            <span class="label">{item.label}</span>
          </button>
        {/if}
      {/each}
    </div>
  {/if}
{/if}

<style>
  .menu {
    position: fixed; z-index: 100;
    min-width: 220px; max-width: 340px; padding: 6px; border-radius: 16px;
    background-color: rgb(18 18 20 / 0.9);
    box-shadow: var(--shadow-float);
    display: grid; gap: 1px;
    animation: pop 220ms var(--ease-spring);
    transform-origin: top left;
  }
  .menu.sub { z-index: 101; min-width: 200px; max-width: 320px; max-height: 60vh; overflow-y: auto; scrollbar-width: thin; }
  @keyframes pop { from { opacity: 0; transform: scale(0.96); } }
  button {
    display: flex; align-items: center; gap: var(--s3);
    height: 36px; padding: 0 var(--s3); border-radius: 10px;
    color: var(--text-2); font-size: 13.5px; text-align: left; white-space: nowrap;
  }
  button.active { background: rgb(255 255 255 / 0.09); color: var(--text-1); }
  button:disabled { color: var(--text-3); }
  .label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .chev { display: grid; color: var(--text-3); }
  hr { border: 0; border-top: 1px solid var(--glass-line); margin: 4px 6px; }
</style>
