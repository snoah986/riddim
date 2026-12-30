<script>
  // The song menu (also on long-press of any song) and the Play on sheet.
  import Icon from '../../components/Icon.svelte';
  import { S, runSheet, closeSheet, setPlayTarget, nowTrack, setDj, openArtist } from '../lib/app.svelte.js';
  import { openAddSheet } from '../lib/playlists.svelte.js';
  import AddSheet from './AddSheet.svelte';

  const MORE = [
    ['download', 'download', 'Download this song'],
    ['phone', 'phone', 'Play on this phone'],
    ['desktop', 'computer', 'Play on computer'],
    ['playlist', 'listAdd', 'Add to playlist'],
    ['radio', 'radio', 'Start radio'],
    ['next', 'playNext', 'Play next'],
    ['queue', 'queue', 'Add to queue'],
    ['upnext', 'queue', 'Up next'],
    ['lyrics', 'lyrics', 'Lyrics'],
  ];
  function pick(target) { closeSheet(); setPlayTarget(target); }
</script>

{#if S.sheet}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="sheet-scrim" onclick={closeSheet}></div>
  {#if S.sheet === 'more'}
    <div class="sheet" role="menu">
      <div class="handle"></div>
      {#if S.sheetTrack}
        <p class="sheet-title ellipsis">{S.sheetTrack.title}</p>
        {#if S.sheetTrack.artist}<button class="sheet-artist ellipsis" onclick={() => { const t = S.sheetTrack; closeSheet(); openArtist({ id: t.artistId, name: t.artist, thumbnail: t.thumbnail }); }} title="Go to {S.sheetTrack.artist}">{S.sheetTrack.artist}</button>{/if}
      {/if}
      {#each MORE as [action, icon, label]}
        {#if action !== 'desktop' || S.token}
          <button class="sheet-row" role="menuitem" onclick={() => (action === 'playlist' ? openAddSheet(S.sheetTrack || nowTrack()) : runSheet(action))}><Icon name={icon} size={21} /><span class="grow">{label}</span></button>
        {/if}
      {/each}
    </div>
  {:else if S.sheet === 'add'}
    <AddSheet />
  {:else if S.sheet === 'device'}
    <div class="sheet" role="dialog" aria-label="Play on">
      <div class="handle"></div>
      <p class="sheet-title">Play on</p>
      <button class="sheet-row" class:active={S.playTarget === 'phone'} role="menuitemradio" aria-checked={S.playTarget === 'phone'} onclick={() => pick('phone')}>
        <Icon name="phone" size={22} /><span class="grow">This phone</span>{#if S.playTarget === 'phone'}<Icon name="check" size={20} stroke={2.6} />{/if}
      </button>
      {#if S.token}
        <button class="sheet-row" class:active={S.playTarget === 'desktop'} role="menuitemradio" aria-checked={S.playTarget === 'desktop'} onclick={() => pick('desktop')}>
          <Icon name="computer" size={22} /><span class="grow">Computer</span>{#if S.playTarget === 'desktop'}<Icon name="check" size={20} stroke={2.6} />{/if}
        </button>
      {/if}
      <button class="sheet-row" role="switch" aria-checked={S.dj} onclick={() => setDj(!S.dj)}>
        <Icon name="radio" size={22} /><span class="grow">DJ transitions<small class="hint">Beat-matched mixes between songs on this phone</small></span>
        <span class="switch" class:on={S.dj}><span></span></span>
      </button>
    </div>
  {/if}
{/if}

<style>
  .sheet-artist { display: block; margin: -8px 14px 10px; padding: 2px 0; border: 0; background: none; color: var(--text-3); font-size: 13px; text-align: left; max-width: calc(100% - 28px); }
  .sheet-artist:hover { color: var(--accent); text-decoration: underline; }
  .hint { display: block; font-size: 12px; font-weight: 500; opacity: 0.6; margin-top: 2px; }
  .switch { width: 42px; height: 25px; border-radius: 999px; background: rgb(255 255 255 / 0.18); position: relative; flex: none; transition: background 200ms; }
  .switch span { position: absolute; top: 3px; left: 3px; width: 19px; height: 19px; border-radius: 50%; background: #fff; transition: transform 240ms; }
  .switch.on { background: var(--accent); }
  .switch.on span { transform: translateX(17px); }
</style>
