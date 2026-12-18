<script>
  import Icon from './Icon.svelte';
  import { ui, togglePanel } from '../lib/stores/ui.svelte.js';
  import LyricsPanel from './LyricsPanel.svelte';
  import QueueList from './QueueList.svelte';
  import PanelNowPlaying from './PanelNowPlaying.svelte';

  const tabs = [
    { id: 'queue', label: 'Queue' },
    { id: 'lyrics', label: 'Lyrics' },
    { id: 'now', label: 'Now Playing' },
  ];

</script>

<aside class="panel glass" class:wide={ui.panelTab === 'queue'} aria-label="Side panel">
  <header>
    {#if ui.windowWidth < 900}
      <!-- Spec §18: in a narrow window the tabs fold into a dropdown. -->
      <select class="tabselect" value={ui.panelTab} onchange={(e) => (ui.panelTab = e.currentTarget.value)} aria-label="Panel">
        {#each tabs as tab (tab.id)}<option value={tab.id}>{tab.label}</option>{/each}
      </select>
    {:else}
      <div class="tabs" role="tablist">
        {#each tabs as tab (tab.id)}
          <button role="tab" aria-selected={ui.panelTab === tab.id} class:sel={ui.panelTab === tab.id} onclick={() => (ui.panelTab = tab.id)}>{tab.label}</button>
        {/each}
      </div>
    {/if}
    <button class="icon-btn" onclick={() => togglePanel()} aria-label="Close panel"><Icon name="close" size={16} /></button>
  </header>

  {#if ui.panelTab === 'queue'}
    <div class="body scroll">
      <QueueList />
    </div>
  {:else if ui.panelTab === 'lyrics'}
    <div class="body lyrics-body"><LyricsPanel /></div>
  {:else}
    <PanelNowPlaying />
  {/if}
</aside>

<style>
  /* The queue gets more room so it's easy to edit. */
  .panel.wide { width: max(var(--panel-w), min(480px, 34vw)); }
  .lyrics-body { min-height: 0; padding: 0 0 var(--s2); }
  .panel {
    width: var(--panel-w); height: 100%;
    transition: width 260ms var(--ease-out);
    border-radius: var(--r-panel);
    display: flex; flex-direction: column;
    background-color: rgb(14 14 16 / 0.5);
    overflow: hidden;
  }
  header { display: flex; align-items: center; gap: var(--s2); padding: var(--s3) var(--s3) var(--s2); }
  .tabs { flex: 1; display: flex; gap: 2px; padding: 3px; background: rgb(255 255 255 / 0.06); border-radius: var(--r-pill); }
  .tabs button { flex: 1; height: 32px; border-radius: var(--r-pill); font-size: 12.5px; font-weight: 600; color: var(--text-2); white-space: nowrap; transition: background var(--t-fast), color var(--t-fast); }
  .tabselect {
    flex: 1; height: 36px; padding: 0 var(--s4); border-radius: var(--r-pill);
    font: inherit; font-size: 13px; font-weight: 600; color: var(--text-1);
    background: rgb(255 255 255 / 0.08); border: 1px solid var(--glass-line);
    color-scheme: dark;
  }
  .tabs button.sel { background: rgb(255 255 255 / 0.14); color: var(--text-1); }
  .body { flex: 1; padding: 0 var(--s2) var(--s4); }
</style>
