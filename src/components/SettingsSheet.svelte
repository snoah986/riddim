<script>
  // Settings: a glass modal sheet with side tabs. Esc or the backdrop closes it.
  import { onMount } from 'svelte';
  import { shortcuts } from '../lib/shortcuts.js';
  import Icon from './Icon.svelte';
  import PhoneControls from './PhoneControls.svelte';
  import Diagnostics from './Diagnostics.svelte';
  import {
    TABS, settingsUi, closeSettings, prefs, setPref, autostart, loadAutostart, setAutostart,
    backend, loadBackendSettings, saveBackendSetting,
  } from '../lib/stores/settings.svelte.js';
  import { sound, setAutoplay, setSmartShuffle, setLevelling } from '../lib/stores/sound.svelte.js';
  import { player, setTransition, setDjRadio } from '../lib/stores/player.svelte.js';
  import { session, signOut, showWelcome } from '../lib/stores/session.svelte.js';
  import { go, toast } from '../lib/stores/ui.svelte.js';
  import { post } from '../lib/api.js';
  import { bytes } from '../lib/format.js';
  import { party, setPartyMode } from '../lib/stores/party.svelte.js';
  import { update, checkForUpdates, startUpdate } from '../lib/stores/update.svelte.js';

  const version = '0.1.0';
  const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  let confirmSignOut = $state(false);
  let confirmClear = $state(false);

  onMount(() => { loadBackendSettings(); loadAutostart(); if (!update.checkedAt) checkForUpdates(); });

  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeSettings(); } }

  const GB = 1024 ** 3;
  const limits = [1, 2, 5, 10, 20, 50].map((g) => g * GB);

  async function clearCache() {
    confirmClear = false;
    try { await post('/api/settings/cache/clear'); toast('Downloads cleared'); loadBackendSettings(); }
    catch (err) { toast(err?.message || 'Couldn’t clear downloads.'); }
  }

</script>

{#snippet toggle(on, set, label)}
  <button class="switch" class:on role="switch" aria-checked={on} aria-label={label} onclick={() => set(!on)}><span></span></button>
{/snippet}

{#snippet seg(options, value, set)}
  <div class="seg">
    {#each options as [v, label] (v)}
      <button class:sel={value === v} onclick={() => set(v)}>{label}</button>
    {/each}
  </div>
{/snippet}

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={closeSettings}>
  <div class="sheet glass" role="dialog" aria-modal="true" aria-label="Settings" tabindex="-1" onclick={(e) => e.stopPropagation()}>
    <nav>
      <h2 class="display">Settings</h2>
      {#each TABS as t (t.id)}
        <button class:sel={settingsUi.tab === t.id} onclick={() => (settingsUi.tab = t.id)}>{t.label}</button>
      {/each}
    </nav>

    <section class="content scroll">
      <button class="icon-btn close" onclick={closeSettings} aria-label="Close settings" title="Close (Esc)"><Icon name="close" size={18} /></button>

      {#if settingsUi.tab === 'playback'}
        <h3>Playback</h3>
        <div class="item">
          <div><strong>Stream quality</strong><small>High uses the best stream YouTube offers (usually Opus ~160 kbps).</small></div>
          {@render seg([['high', 'High'], ['medium', 'Medium'], ['low', 'Data saver']], backend.quality, (v) => saveBackendSetting({ quality: v }))}
        </div>
        <div class="item">
          <div><strong>Song transitions</strong><small>Gapless joins albums seamlessly; crossfade blends songs; DJ mix finds the beat and mixes on the bar.</small></div>
          {@render seg([['gapless', 'Gapless'], ['crossfade', 'Crossfade'], ['dj', 'DJ mix']], player.transition, (v) => setTransition(v))}
        </div>
        <div class="item">
          <div><strong>DJ mix on radio</strong><small>Radio stations always beat-match from one song into the next.</small></div>
          {@render toggle(player.djRadio, setDjRadio, 'DJ mix on radio')}
        </div>
        <div class="item">
          <div><strong>Autoplay</strong><small>Play any song on its own and similar songs keep coming, without end.</small></div>
          {@render toggle(sound.autoplay, setAutoplay, 'Autoplay')}
        </div>
        <div class="item">
          <div><strong>Smart shuffle</strong><small>Shuffle mixes in a few suggestions you might like.</small></div>
          {@render toggle(sound.smartShuffle, setSmartShuffle, 'Smart shuffle')}
        </div>
        <div class="item">
          <div><strong>Volume levelling</strong><small>Evens out loud and quiet songs.</small></div>
          {@render toggle(sound.levelling, setLevelling, 'Volume levelling')}
        </div>
        <p class="note">EQ, speed and the sleep timer are in the Sound sheet on the player.</p>

      {:else if settingsUi.tab === 'appearance'}
        <h3>Appearance</h3>
        <div class="item">
          <div><strong>Density</strong><small>Compact fits more on smaller screens.</small></div>
          {@render seg([['comfortable', 'Comfortable'], ['compact', 'Compact']], prefs.density, (v) => setPref('density', v))}
        </div>
        <div class="item">
          <div><strong>Interface size</strong><small>Scales text and controls together.</small></div>
          {@render seg([[0.9, '90%'], [1, '100%'], [1.1, '110%'], [1.25, '125%']], prefs.uiScale, (v) => setPref('uiScale', v))}
        </div>
        <div class="item">
          <div><strong>Living ambient</strong><small>The colour wash drifts slowly while you listen.</small></div>
          {@render toggle(prefs.living, (v) => setPref('living', v), 'Living ambient')}
        </div>
        <div class="item">
          <div><strong>Beat pulse</strong><small>The background breathes with the bass.</small></div>
          {@render toggle(prefs.pulse, (v) => setPref('pulse', v), 'Beat pulse')}
        </div>
        <div class="item">
          <div><strong>Video backdrop</strong><small>The song’s music video plays softly behind the colour wash.</small></div>
          {@render toggle(prefs.videoBackdrop, (v) => setPref('videoBackdrop', v), 'Video backdrop')}
        </div>

      {:else if settingsUi.tab === 'downloads'}
        <h3>Downloads</h3>
        <p class="note">Songs are saved on this PC as you play them, in the original best-quality stream, so they start instantly next time.</p>
        <div class="item">
          <div><strong>Saved on this PC</strong><small>{backend.cache ? `${backend.cache.count} songs · ${bytes(backend.cache.size_bytes)}` : '—'}</small></div>
          <button class="btn-pill btn-glass" onclick={() => { closeSettings(); go('downloads'); }}>Open Downloads</button>
        </div>
        <div class="item">
          <div><strong>Storage limit</strong><small>The oldest songs are removed when this fills up.</small></div>
          <select value={backend.cacheLimit} onchange={(e) => saveBackendSetting({ cache_limit_bytes: Number(e.currentTarget.value) })}>
            {#each limits as l (l)}<option value={l}>{bytes(l)}</option>{/each}
            {#if backend.cacheLimit && !limits.includes(backend.cacheLimit)}<option value={backend.cacheLimit}>{bytes(backend.cacheLimit)}</option>{/if}
          </select>
        </div>
        <div class="item">
          <div><strong>Clear downloads</strong><small>Deletes every saved song. They download again when played.</small></div>
          {#if confirmClear}
            <div class="row"><button class="btn-pill btn-glass" onclick={() => (confirmClear = false)}>Cancel</button><button class="btn-pill danger" onclick={clearCache}>Clear all</button></div>
          {:else}
            <button class="btn-pill btn-glass" onclick={() => (confirmClear = true)}>Clear…</button>
          {/if}
        </div>

      {:else if settingsUi.tab === 'phone'}
        <h3>Phone &amp; Remote</h3>
        <p class="note">Pair your phone to control Riddim. Nothing is reachable from the internet until you turn this on.</p>
        <PhoneControls />

      {:else if settingsUi.tab === 'party'}
        <h3>Party</h3>
        <div class="item">
          <div><strong>Party mode</strong><small>Adds a Party page and a Party pill on the player so friends can request songs from their phones. Off: nothing party-related shows.</small></div>
          {@render toggle(party.enabled, setPartyMode, 'Party mode')}
        </div>
        {#if party.enabled}
          <div class="item">
            <div><strong>{party.room ? `Party ${party.room.code} is on` : 'No party running'}</strong><small>Codes, guests, requests and rules live on the Party page.</small></div>
            <button class="btn-pill btn-glass" onclick={() => { closeSettings(); go('party'); }}>Open Party page</button>
          </div>
        {/if}
        <p class="note">Shortcut: Ctrl + Shift + P. Turning Party mode off ends a running party.</p>

      {:else if settingsUi.tab === 'account'}
        <h3>Account</h3>
        <div class="item">
          <div><strong>{session.account?.name || 'Not signed in'}</strong><small>{session.authenticated ? 'Connected to YouTube Music' : 'YouTube not connected'}</small></div>
          {#if session.authenticated}
            {#if confirmSignOut}
              <div class="row"><button class="btn-pill btn-glass" onclick={() => (confirmSignOut = false)}>Cancel</button><button class="btn-pill danger" onclick={() => { confirmSignOut = false; closeSettings(); signOut(); }}>Sign out</button></div>
            {:else}
              <button class="btn-pill btn-glass" onclick={() => (confirmSignOut = true)}>Sign out…</button>
            {/if}
          {:else}
            <button class="btn-pill btn-accent" onclick={() => { closeSettings(); showWelcome(); }}>Connect YouTube</button>
          {/if}
        </div>
        <p class="note">Signing out keeps your downloads, history and stats on this PC.</p>

      {:else if settingsUi.tab === 'window'}
        <h3>Window</h3>
        <div class="item">
          <div><strong>Keep playing in the tray</strong><small>Off: closing the window quits Riddim. On: it keeps playing in the system tray; quit from the tray icon.</small></div>
          {@render toggle(prefs.keepInTray, (v) => setPref('keepInTray', v), 'Keep playing in the tray when closed')}
        </div>
        <div class="item">
          <div><strong>Start with Windows</strong><small>{isTauri ? 'Riddim starts quietly in the tray when you sign in.' : 'Available in the desktop app.'}</small></div>
          {#if autostart.available}{@render toggle(autostart.enabled, setAutostart, 'Start with Windows')}{/if}
        </div>

      {:else}
        <h3>About</h3>
        <div class="about">
          <img src="/riddim-mark.svg" alt="" width="56" height="56" />
          <div><strong class="display">Riddim</strong><small>Version {version}{update.current ? ` · build ${update.current}` : ''}</small></div>
        </div>
        <div class="item">
          <div>
            <strong>Updates</strong>
            <small>{update.running ? `${update.step || 'Updating'}… Riddim reloads by itself when it’s done.`
              : update.checking ? 'Checking GitHub…'
              : update.checkedAt ? update.message
              : 'Riddim checks for updates in the background.'}</small>
          </div>
          {#if update.canUpdate || update.running}
            <button class="btn-pill btn-accent" disabled={update.running} onclick={startUpdate}>{update.running ? 'Updating…' : 'Update now'}</button>
          {:else}
            <button class="btn-pill btn-glass" disabled={update.checking} onclick={() => checkForUpdates({ quiet: false })}>Check for updates</button>
          {/if}
        </div>
        {#if update.commits.length && update.canUpdate}
          <ul class="changes">
            {#each update.commits as c (c.id)}<li>{c.title}</li>{/each}
          </ul>
        {/if}
        <Diagnostics />
        <p class="note">Contact: teerose017@gmail.com</p>
        <h4>Keyboard shortcuts</h4>
        <dl class="keys">
          {#each shortcuts as [k, d] (k)}<dt><kbd>{k}</kbd></dt><dd>{d}</dd>{/each}
        </dl>
      {/if}
    </section>
  </div>
</div>

<style>
  .backdrop {
    position: fixed; inset: 0; z-index: 70;
    display: grid; place-items: center;
    background: rgb(0 0 0 / 0.45);
    animation: fade 240ms var(--ease-out);
  }
  @keyframes fade { from { opacity: 0; } }
  .sheet {
    width: min(920px, calc(100vw - 48px)); height: min(640px, calc(100vh - 80px));
    border-radius: 28px; overflow: hidden;
    display: grid; grid-template-columns: 220px 1fr;
    background-color: rgb(16 16 18 / 0.88);
    box-shadow: var(--shadow-float);
    animation: rise 420ms var(--ease-spring);
  }
  @keyframes rise { from { opacity: 0; transform: translateY(16px) scale(0.98); } }
  nav { padding: 24px 12px; display: flex; flex-direction: column; gap: 2px; border-right: 1px solid var(--glass-line); background: rgb(255 255 255 / 0.02); }
  nav h2 { margin: 0 12px 14px; font-size: 24px; font-weight: 800; }
  nav button { text-align: left; height: 38px; padding: 0 12px; border-radius: 12px; font-size: 14px; font-weight: 600; color: var(--text-2); }
  nav button:hover { background: rgb(255 255 255 / 0.05); color: var(--text-1); }
  nav button.sel { background: rgb(var(--accent-rgb) / 0.16); color: var(--text-1); }
  .content { position: relative; padding: 28px 32px; overflow-y: auto; }
  .close { position: absolute; top: 16px; right: 16px; }
  h3 { margin: 0 0 18px; font-size: 22px; font-weight: 800; }
  h4 { margin: 22px 0 10px; font-size: 14px; color: var(--text-2); }
  .item { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 14px 0; border-bottom: 1px solid rgb(255 255 255 / 0.06); }
  .item > div:first-child { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .item strong { font-size: 14.5px; }
  .item small { font-size: 12.5px; color: var(--text-3); }
  .note { font-size: 13px; color: var(--text-3); margin: 14px 0; line-height: 1.5; }
  .row { display: flex; gap: 8px; }
  .seg { display: flex; padding: 3px; gap: 2px; border-radius: 999px; background: rgb(255 255 255 / 0.06); flex: none; }
  .seg button { height: 30px; padding: 0 14px; border-radius: 999px; font-size: 12.5px; font-weight: 600; color: var(--text-2); }
  .seg button.sel { background: var(--accent); color: var(--accent-ink); }
  .switch { width: 44px; height: 26px; border-radius: 999px; background: rgb(255 255 255 / 0.15); position: relative; flex: none; transition: background 200ms; }
  .switch span { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: transform 280ms var(--ease-spring); }
  .switch.on { background: var(--accent); }
  .switch.on span { transform: translateX(18px); }
  select { height: 34px; padding: 0 12px; border-radius: 12px; background: rgb(255 255 255 / 0.08); color: var(--text-1); border: 1px solid var(--glass-line); font: inherit; font-size: 13px; }
  select option { background: #151517; }
  .danger { background: rgb(255 107 107 / 0.18); color: #ffb3b3; }
  .about { display: flex; align-items: center; gap: 16px; }
  .about div { display: flex; flex-direction: column; }
  .about strong { font-size: 24px; font-weight: 800; }
  .about small { color: var(--text-3); }
  .changes { margin: 10px 0 0; padding-left: 18px; font-size: 13px; color: var(--text-2); line-height: 1.6; }
  .keys { display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; margin: 0; font-size: 13px; }
  .keys dt { margin: 0; }
  .keys dd { margin: 0; color: var(--text-2); }
  kbd { font: inherit; font-size: 12px; padding: 2px 8px; border-radius: 7px; border: 1px solid var(--glass-line); background: rgb(255 255 255 / 0.05); white-space: nowrap; }
  @media (max-width: 760px) {
    .sheet { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }
    nav { flex-direction: row; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--glass-line); padding: 12px; }
    nav h2 { display: none; }
  }
</style>
