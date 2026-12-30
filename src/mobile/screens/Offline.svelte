<script>
  // Offline: songs and playlists saved on this phone, and the download queue.
  import { onMount } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import { S, playSavedPlaylist, playSavedTrack, forgetPairing, installApp, isStandalone, openPairing, openArtist } from '../lib/app.svelte.js';
  import { openSavedPlaylist } from '../lib/library.svelte.js';
  import { D, refreshDownloads, queueToggle, queueRetryFailed, queueClear, deleteSavedPlaylist } from '../lib/downloads.svelte.js';
  import { formatBytes } from '../lib/storage.js';
  import { startScanFlow } from '../lib/scan.js';

  onMount(refreshDownloads);

  const bytes = $derived(D.tracks.reduce((sum, item) => sum + (Number(item.size) || 0), 0));
  const active = $derived(D.queue.find((item) => item.status === 'active'));
  const waiting = $derived(D.queue.filter((item) => item.status === 'queued'));
  const failed = $derived(D.queue.filter((item) => item.status === 'failed'));
  const total = $derived(D.tracks.length + waiting.length + (active ? 1 : 0));
  const pct = $derived(total ? Math.round((D.tracks.length / total) * 100) : 100);
  const status = $derived(active ? `Saving ${active.title || 'song'}…` : waiting.length ? `${waiting.length} waiting` : failed.length ? `${failed.length} failed — tap Retry` : 'All downloads finished');
  const view = $derived(D.view || (D.queue.length ? 'queue' : 'saved'));
  const savedIds = $derived(new Set(D.tracks.map((t) => t.id)));
  const loose = $derived(D.tracks.filter((track) => !D.playlists.some((item) => (item.tracks || []).some((entry) => entry.videoId === track.id))));
  const standaloneApp = isStandalone();

  function unpair() { if (confirm('Unpair this phone? You will need a new code.')) forgetPairing('This phone has been unpaired.'); }
</script>

<header class="m-head"><h1>Offline</h1>{#if D.busy}<span class="busy" aria-label="Downloading"></span>{/if}</header>
<div class="m-scroll body">
  <div class="seg" role="tablist" aria-label="Offline view">
    <button role="tab" class:active={view === 'saved'} onclick={() => { D.view = 'saved'; }}>Saved · {D.tracks.length}</button>
    <button role="tab" class:active={view === 'queue'} onclick={() => { D.view = 'queue'; }}>Downloading{D.queue.length ? ` · ${D.queue.length}` : ''}</button>
  </div>

  {#if D.status === 'error'}
    <p class="empty">Saved songs are unavailable.</p>
  {:else if view === 'queue'}
    <div class="card glass">
      <div class="top"><b>Downloads</b><span>{D.tracks.length} saved · {formatBytes(bytes)}</span></div>
      <div class="bar"><i style:width="{pct}%"></i></div>
      <p class="sub">{status}</p>
      <div class="acts">
        {#if D.queue.length}<button class="pill" onclick={queueToggle}>{D.paused ? 'Resume' : 'Pause'}</button>{/if}
        {#if failed.length}<button class="pill" onclick={queueRetryFailed}>Retry {failed.length}</button>{/if}
        {#if D.queue.length}<button class="pill" onclick={queueClear}>Clear</button>{/if}
      </div>
    </div>
    {#if D.queue.length}
      <p class="head">In the queue <b>{D.queue.length}</b></p>
      {#each D.queue.slice(0, 12) as item (item.id)}
        <div class="row">
          <Cover src={item.thumbnail} size={48} />
          <span class="copy"><strong class="ellipsis">{item.title || 'Song'}</strong><small class="ellipsis">{item.artist || ''}{item.error ? ' · ' + item.error : ''}</small></span>
          <span class="state {item.status}">{item.status === 'active' ? 'Saving' : item.status === 'failed' ? 'Failed' : 'Waiting'}</span>
        </div>
      {/each}
    {:else}
      <p class="empty">Nothing is downloading now.<br />Open a playlist and tap the download icon on a song, or Download all.</p>
    {/if}
  {:else}
    {#if D.playlists.length}
      <p class="head">Playlists <b>{D.playlists.length}</b></p>
      {#each D.playlists as item (item.id)}
        {@const held = item.tracks || []}
        {@const done = held.filter((track) => savedIds.has(track.videoId)).length}
        <div class="row">
          <button class="row-open" onclick={() => openSavedPlaylist(item.id)} aria-label="Open {item.title || 'Playlist'}">
            <Cover src={held[0]?.thumbnail} size={48} />
            <span class="copy"><strong class="ellipsis">{item.title || 'Playlist'}</strong><small class:pending={!done}>{#if done}<Icon name="check" size={13} stroke={3} />{/if}{done}/{held.length} saved</small></span>
          </button>
          <button class="act" onclick={() => playSavedPlaylist(item.id, 0)} aria-label="Play playlist"><Icon name="play" size={18} /></button>
          <button class="act" onclick={() => deleteSavedPlaylist(item.id)} aria-label="Delete from this phone"><Icon name="trash" size={18} /></button>
        </div>
      {/each}
    {/if}
    {#if loose.length}
      <p class="head">Songs <b>{loose.length}</b></p>
      {#each loose.slice(0, 100) as track (track.id)}
        <div class="row">
          <button class="row-open" onclick={() => playSavedTrack(track.id)} aria-label="Play {track.title || 'Track'}">
            <Cover src={track.art || track.thumbnail} size={48} />
            <span class="copy"><strong class="ellipsis">{track.title || 'Track'}</strong></span>
          </button>
          {#if track.artist}<button class="artist-link ellipsis" onclick={() => openArtist({ id: track.artistId, name: track.artist, thumbnail: track.thumbnail })} title="Go to {track.artist}">{track.artist} · {formatBytes(track.size)}</button>{/if}
          <button class="act" onclick={() => playSavedTrack(track.id)} aria-label="Play song"><Icon name="play" size={18} /></button>
        </div>
      {/each}
    {/if}
    {#if !D.playlists.length && !loose.length && D.status === 'done'}
      <p class="empty">No songs saved yet.<br />Open a playlist and tap the download icon, or Download all.</p>
    {/if}
    <p class="note"><Icon name="download" size={18} /><span>Saved songs play on this phone with no connection. The desktop player is not needed.</span></p>
    <div class="tools">
      <button class="pill" onclick={startScanFlow}><Icon name="qr" size={18} />Scan QR code</button>
      {#if !standaloneApp}<button class="pill" onclick={installApp}><Icon name="install" size={18} />Install app</button>{/if}
      {#if S.token || (S.device && S.device.id)}
        <button class="pill danger" onclick={unpair}><Icon name="unlink" size={18} />Unpair this phone</button>
      {:else}
        <button class="pill" onclick={openPairing}><Icon name="phone" size={18} />Pair this phone</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .body { flex: 1; min-height: 0; padding: 4px var(--m-pad) 24px; }
  .busy { width: 10px; height: 10px; border-radius: 50%; background: var(--accent); margin-bottom: 12px; animation: pulse 1.4s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.3; } }
  .card { margin: 14px 0 6px; padding: 16px; border-radius: var(--r-card); }
  .top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .top b { font-size: 17px; }
  .top span { color: var(--text-3); font-size: 13px; }
  .bar { height: 6px; border-radius: 3px; background: var(--glass-strong); margin: 12px 0 8px; overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--accent); border-radius: 3px; transition: width 400ms var(--ease-out); }
  .sub { color: var(--text-2); font-size: 14px; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
  .acts:empty { display: none; }
  .head { display: flex; justify-content: space-between; color: var(--text-3); font-size: 13px; font-weight: 650; margin: 18px 0 4px; text-transform: uppercase; letter-spacing: 0.05em; }
  .row { display: flex; align-items: center; gap: 12px; min-height: 64px; }
  .row-open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; text-align: left; }
  .row-open .copy small { white-space: normal; }
  .artist-link { padding: 0; border: 0; background: none; color: var(--text-3); font-size: 13px; text-align: left; max-width: 42%; flex: none; }
  .artist-link:hover { color: var(--accent); text-decoration: underline; }
  .copy { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .copy strong { font-size: 15px; font-weight: 600; }
  .copy small { color: var(--text-3); font-size: 13px; display: flex; align-items: center; gap: 4px; }
  .copy small:not(.pending) :global(.icon) { color: var(--accent); }
  .state { font-size: 12px; font-weight: 700; color: var(--text-3); }
  .state.active { color: var(--accent); }
  .state.failed { color: var(--danger); }
  .act { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--text-2); flex: none; }
  .act:active { background: var(--glass-hover); }
  .note { display: flex; gap: 10px; align-items: flex-start; color: var(--text-3); font-size: 13px; line-height: 1.45; margin: 22px 0 14px; }
  .tools { display: grid; gap: 10px; }
  .tools .pill { justify-content: flex-start; }
</style>
