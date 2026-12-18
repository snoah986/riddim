<script>
  import Icon from './Icon.svelte';
  import TrackRow from './TrackRow.svelte';
  import { ui, togglePanel } from '../lib/stores/ui.svelte.js';
  import { player, current, jumpTo, removeAt, moveItem, clearUpNext } from '../lib/stores/player.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import LyricsPanel from './LyricsPanel.svelte';
  import { sound, setAutoplay } from '../lib/stores/sound.svelte.js';
  import PanelNowPlaying from './PanelNowPlaying.svelte';

  const tabs = [
    { id: 'queue', label: 'Queue' },
    { id: 'lyrics', label: 'Lyrics' },
    { id: 'now', label: 'Now Playing' },
  ];

  const upNext = $derived(player.queue.slice(player.index + 1).map((t, i) => ({ t, i: player.index + 1 + i })));
  let dragFrom = $state(null);
  let dragOver = $state(null);

  function drop(to) {
    if (dragFrom !== null && to !== null) moveItem(dragFrom, to);
    dragFrom = dragOver = null;
  }
</script>

<aside class="panel glass" aria-label="Side panel">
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
      {#if current()}
        <h4>Now playing</h4>
        <TrackRow track={current()} compact showAlbum={false} menuItems={trackMenu(current(), { inPlayer: true })} />
        <div class="head">
          <h4>Up next</h4>
          {#if upNext.length}<button class="text" onclick={clearUpNext}>Clear</button>{/if}
        </div>
        {#if upNext.length}
          <ul>
            {#each upNext as { t, i } (t.videoId + ':' + i)}
              <li
                draggable="true"
                class:over={dragOver === i}
                class:dragging={dragFrom === i}
                ondragstart={(e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
                ondragover={(e) => { e.preventDefault(); dragOver = i; }}
                ondragleave={() => dragOver === i && (dragOver = null)}
                ondrop={(e) => { e.preventDefault(); drop(i); }}
                ondragend={() => (dragFrom = dragOver = null)}
              >
                <TrackRow track={t} compact showAlbum={false} onplay={() => jumpTo(i)}>
                  {#if t.requestedBy}<span class="guest ellipsis" title="Requested by {t.requestedBy}">{t.requestedBy}</span>{/if}
                  <button class="icon-btn rm" onclick={(e) => { e.stopPropagation(); removeAt(i); }} aria-label="Remove from queue"><Icon name="close" size={14} /></button>
                </TrackRow>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="empty">Nothing queued. Right-click a song and choose <b>Play next</b> or <b>Add to queue</b>.</p>
        {/if}
        <p class="note">{#if sound.autoplay}Autoplay is on: similar songs keep playing when this runs out.{:else}Autoplay is off. <button class="text" onclick={() => setAutoplay(true)}>Turn on</button>{/if}</p>
      {:else}
        <p class="empty">Your queue is empty. Play something and it shows up here.</p>
      {/if}
    </div>
  {:else if ui.panelTab === 'lyrics'}
    <div class="body lyrics-body"><LyricsPanel /></div>
  {:else}
    <PanelNowPlaying />
  {/if}
</aside>

<style>
  .lyrics-body { min-height: 0; padding: 0 0 var(--s2); }
  .panel {
    width: var(--panel-w); height: 100%;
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
  h4 { margin: var(--s4) var(--s3) var(--s2); font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-3); }
  .head { display: flex; align-items: center; justify-content: space-between; padding-right: var(--s3); }
  .text { color: var(--text-2); font-size: 12.5px; font-weight: 600; margin-top: var(--s2); }
  .text:hover { color: var(--text-1); }
  ul { list-style: none; margin: 0; padding: 0; }
  li { border-radius: var(--r-row); transition: box-shadow var(--t-fast); }
  li.over { box-shadow: inset 0 2px 0 var(--accent); }
  li.dragging { opacity: 0.4; }
  .rm { width: 28px; height: 28px; opacity: 0; }
  li:hover .rm { opacity: 1; }
  .empty, .note { color: var(--text-3); font-size: 13px; padding: 0 var(--s3); }
  .empty b { color: var(--text-2); }
  .note { margin-top: var(--s6); font-size: 12px; }
  .guest { max-width: 80px; flex: none; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgb(var(--accent-rgb) / 0.16); color: var(--accent); }
</style>
