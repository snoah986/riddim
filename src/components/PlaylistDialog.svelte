<script>
  // Glass dialog for creating, renaming and deleting playlists.
  import { tick } from 'svelte';
  import {
    playlistDialog, closePlaylistDialog, createPlaylist, renamePlaylist, deletePlaylist,
  } from '../lib/stores/library.svelte.js';

  let titleInput = $state();
  let title = $state('');
  let description = $state('');
  let lastKey = '';

  $effect(() => {
    const d = playlistDialog;
    if (!d.open) { lastKey = ''; return; }
    const key = `${d.mode}:${d.playlist?.id || ''}:${d.track?.videoId || ''}`;
    if (key === lastKey) return;
    lastKey = key;
    title = d.mode === 'rename' ? (d.playlist?.title || '') : '';
    description = '';
    if (d.mode !== 'delete') tick().then(() => titleInput?.focus());
  });

  function submit(e) {
    e?.preventDefault();
    if (playlistDialog.busy) return;
    if (playlistDialog.mode === 'delete') {
      deletePlaylist(playlistDialog.playlist);
      return;
    }
    const t = title.trim();
    if (!t) { playlistDialog.error = 'Give the playlist a name first.'; return; }
    if (playlistDialog.mode === 'rename') renamePlaylist(playlistDialog.playlist.id, t, description.trim());
    else createPlaylist(t, description.trim(), playlistDialog.track);
  }

  const heading = $derived(
    playlistDialog.mode === 'delete' ? 'Delete playlist?'
      : playlistDialog.mode === 'rename' ? 'Rename playlist' : 'New playlist');
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && playlistDialog.open) { e.preventDefault(); closePlaylistDialog(); } }} />

{#if playlistDialog.open}
  <div class="backdrop" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) closePlaylistDialog(); }}>
    <div class="dialog glass" role="dialog" aria-modal="true" aria-label={heading}>
    <form class="form" onsubmit={submit}
          onkeydown={(e) => { if (e.key === 'Escape') e.stopPropagation(); }}>
      {#if playlistDialog.mode === 'delete'}
        <h2 class="display">{heading}</h2>
        <p class="copy">“{playlistDialog.playlist?.title}” will be removed from your YouTube Music library. This can’t be undone.</p>
        {#if playlistDialog.error}<p class="err" role="alert">{playlistDialog.error}</p>{/if}
        <div class="actions">
          <button type="button" class="btn-pill btn-glass" onclick={closePlaylistDialog}>Cancel</button>
          <button type="submit" class="btn-pill danger" disabled={playlistDialog.busy}>
            {playlistDialog.busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      {:else}
        <h2 class="display">{heading}</h2>
        {#if playlistDialog.track}
          <p class="copy">“{playlistDialog.track.title}” will be added to the new playlist.</p>
        {/if}
        <label>
          <span>Name</span>
          <input bind:this={titleInput} bind:value={title} type="text" maxlength="120" placeholder="My playlist" spellcheck="false" />
        </label>
        <label>
          <span>Description <small>(optional)</small></span>
          <textarea bind:value={description} rows="3" maxlength="400" placeholder="What’s this for?"></textarea>
        </label>
        {#if playlistDialog.error}<p class="err" role="alert">{playlistDialog.error}</p>{/if}
        <div class="actions">
          <button type="button" class="btn-pill btn-glass" onclick={closePlaylistDialog}>Cancel</button>
          <button type="submit" class="btn-pill btn-accent" disabled={playlistDialog.busy}>
            {playlistDialog.busy ? 'Saving…' : playlistDialog.mode === 'rename' ? 'Save' : 'Create'}
          </button>
        </div>
      {/if}
    </form>
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed; inset: 0; z-index: 120;
    background: rgb(3 3 4 / 0.55);
    display: grid; place-items: center;
    padding: var(--s6);
    animation: fade var(--t-page) var(--ease-out);
  }
  @keyframes fade { from { opacity: 0; } }
  .dialog {
    width: min(460px, 100%);
    padding: var(--s8);
    border-radius: 24px;
    background-color: rgb(16 16 18 / 0.92);
    box-shadow: var(--shadow-float);
    animation: rise 260ms var(--ease-spring);
  }
  .form { display: grid; gap: var(--s4); }
  @keyframes rise { from { opacity: 0; transform: translateY(10px) scale(0.97); } }
  h2 { margin: 0; font-size: 28px; }
  .copy { margin: 0; color: var(--text-2); font-size: 14px; }
  label { display: grid; gap: var(--s2); font-size: 13px; color: var(--text-2); font-weight: 600; }
  label small { font-weight: 400; color: var(--text-3); }
  input, textarea {
    width: 100%; padding: 11px var(--s4);
    border-radius: 14px; border: 1px solid var(--glass-line);
    background: rgb(255 255 255 / 0.06); color: var(--text-1);
    font: inherit; font-size: 14px; font-weight: 400; resize: none;
  }
  textarea { min-height: 84px; line-height: 1.45; }
  input:focus, textarea:focus { outline: none; border-color: rgb(var(--accent-rgb) / 0.6); box-shadow: 0 0 0 4px rgb(var(--accent-rgb) / 0.12); }
  .err { margin: 0; color: var(--danger); font-size: 13px; }
  .actions { display: flex; justify-content: flex-end; gap: var(--s3); margin-top: var(--s2); }
  .btn-pill { height: 42px; padding: 0 var(--s6); }
  .danger { background: var(--danger); color: #1a0505; }
  .danger:hover { filter: brightness(1.06); }
</style>
