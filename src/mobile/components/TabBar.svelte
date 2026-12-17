<script>
  import Icon from '../../components/Icon.svelte';
  import { S, showScreen } from '../lib/app.svelte.js';
  import { partyActive } from '../lib/party.svelte.js';
  import { D } from '../lib/downloads.svelte.js';

  const tabs = $derived([
    ['home', 'Home', 'home'],
    ['search', 'Search', 'search'],
    ['playlists', 'Library', 'library'],
    ['downloads', 'Offline', 'download'],
    ...(partyActive() ? [['party', 'Party', 'party']] : []),
  ]);
</script>

<nav class="tabbar" aria-label="Sections">
  {#each tabs as [key, label, icon] (key)}
    <button class:active={S.screen === key} class:busy={key === 'downloads' && D.busy} onclick={() => showScreen(key)} aria-label={label}>
      <Icon name={icon} size={23} fill={S.screen === key && key === 'home'} /><span>{label}</span>
    </button>
  {/each}
</nav>

<style>
  .tabbar {
    display: grid; grid-auto-flow: column; grid-auto-columns: 1fr;
    padding: 6px 8px var(--safe-bottom);
    background: linear-gradient(rgb(5 5 6 / 0), rgb(5 5 6 / 0.85) 30%);
  }
  button { position: relative; display: grid; justify-items: center; gap: 3px; min-height: 50px; padding-top: 4px; color: var(--text-3); font-size: 11px; font-weight: 650; }
  button.active { color: var(--text-1); }
  button.active :global(.icon) { color: var(--accent); }
  button.busy::after { content: ''; position: absolute; top: 4px; right: calc(50% - 18px); width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
</style>
