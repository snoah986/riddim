<script>
  // One song row: cover, title, source tag, artist and marks; optional
  // download and add buttons. The add button opens the quick-add sheet (play
  // next, queue, playlists); long press opens the song menu.
  import Icon from '../../components/Icon.svelte';
  import { S, showToast, openSheetFor, playFromRow, rememberSource, accountActive, useCloud } from '../lib/app.svelte.js';
  import { queueAdd } from '../lib/downloads.svelte.js';
  import { longpress } from '../lib/actions.js';
  import { openAddSheet } from '../lib/playlists.svelte.js';

  /** @type {{ item: any, list?: any[], download?: boolean, saved?: boolean, offline?: boolean, onplay?: (item:any)=>void, sub?: string }} */
  let { item, list = [], download = false, saved = false, offline = false, onplay = undefined, sub = undefined } = $props();

  const id = $derived(String(item.videoId || item.id || ''));
  const preview = $derived(item.stream === 'preview');
  const missing = $derived(item.stream === 'none');
  const queued = $derived(S.queueAdded.includes(id));
  // SoundCloud songs can join playlists on this phone, and account playlists
  // in Riddim. When the phone only controls a computer, leave the button off.
  const addable = $derived(!offline && (item.source !== 'soundcloud' || accountActive() || useCloud()));
  let busy = $state(false);
  let done = $state(false);

  $effect(() => { rememberSource(item); });

  function play() {
    if (missing) { showToast('Not available on SoundCloud'); return; }
    if (onplay) onplay(item); else playFromRow(item, list);
  }
  async function save() {
    busy = true;
    try { await queueAdd([item]); done = true; }
    catch { showToast('Could not start the download'); }
    finally { busy = false; }
  }
</script>

<div class="row" class:muted={missing} use:longpress={() => openSheetFor(item)}>
  <button class="tap" onclick={play}>
    <span class="cover">{#if item.thumbnail}<img src={item.thumbnail} alt="" loading="lazy" />{:else}<Icon name="music" size={20} />{/if}</span>
    <span class="copy">
      <strong class="ellipsis">{item.title || 'Untitled'}</strong>
      <small class="ellipsis">
        {#if sub !== undefined}{sub}{:else}<em class="tag">{item.source === 'soundcloud' ? 'SC' : 'YT'}</em>{item.artist || ''}{/if}{#if preview}<em class="tag warn">30s preview</em>{:else if missing}<em class="tag off">not available</em>{/if}
      </small>
    </span>
  </button>
  {#if download && !preview && !missing}
    <button class="act" class:on={saved || done} disabled={busy} onclick={save} aria-label="Download" data-no-longpress>
      {#if busy}<span class="dots">…</span>{:else}<Icon name={saved || done ? 'check' : 'download'} size={19} />{/if}
    </button>
  {/if}
  {#if addable && (S.token || S.registry || accountActive())}
    <button class="act" class:on={queued} onclick={() => openAddSheet(item)} aria-label="Add to playlist or queue" data-no-longpress>
      <Icon name={queued ? 'check' : 'listAdd'} size={20} />
    </button>
  {/if}
</div>

<style>
  .row { display: flex; align-items: center; gap: 4px; min-height: 64px; }
  .row.muted { opacity: 0.5; }
  .tap { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 8px 0; text-align: left; border-radius: 12px; }
  .tap:active { opacity: 0.7; }
  .cover { width: 48px; height: 48px; border-radius: 10px; }
  .copy { min-width: 0; display: grid; gap: 2px; }
  strong { font-size: 15px; font-weight: 600; }
  small { color: var(--text-3); font-size: 13px; }
  .act { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--text-2); flex: none; }
  .act:active { background: var(--glass-hover); }
  .act.on { color: var(--accent); }
  .dots { font-weight: 700; }
</style>
