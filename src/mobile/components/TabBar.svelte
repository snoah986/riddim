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
    ['wrapped', 'Wrapped', 'wrapped'],
    ...(partyActive() ? [['party', 'Party', 'party']] : []),
  ]);
  function openWrapped() {
    if (S.screen !== 'home') showScreen('home');
    S.drawer = 'wrapped';
  }
  function pick(key) { if (key === 'wrapped') openWrapped(); else showScreen(key); }
</script>

<nav class="tabbar" aria-label="Sections">
  {#each tabs as [key, label, icon] (key)}
    <button class:active={key === 'wrapped' ? S.drawer === 'wrapped' : S.screen === key} class:busy={key === 'downloads' && D.busy} onclick={() => pick(key)} aria-label={label}>
      <Icon name={icon} size={21} fill={S.screen === key && key === 'home'} /><span>{label}</span>
    </button>
  {/each}
</nav>

<style>
  .tabbar {
    flex: none; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px;
    margin: 2px 10px calc(var(--safe-bottom) + 6px); padding: 6px;
    border-radius: 26px; border: 1px solid var(--glass-line);
    background: linear-gradient(var(--glass-tint), var(--glass-tint)), rgb(16 16 19 / 0.78);
    backdrop-filter: blur(var(--glass-blur)) saturate(1.4);
    -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(1.4);
    box-shadow: var(--shadow-float);
  }
  button { position: relative; display: grid; justify-items: center; align-content: center; gap: 3px; min-height: 50px; padding: 4px 2px; border-radius: 20px; color: var(--text-3); font-size: 10.5px; font-weight: 650; transition: background var(--t-fast), color var(--t-fast); }
  button.active { background: rgb(var(--accent-rgb) / 0.16); color: var(--text-1); }
  button.active :global(.icon) { color: var(--accent); }
  button:active { background: var(--glass-hover); }
  button.busy::after { content: ''; position: absolute; top: 6px; right: calc(50% - 16px); width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
</style>
