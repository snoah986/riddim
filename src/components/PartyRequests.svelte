<script>
  // Guest requests waiting for the host: approve or turn down. Used on the
  // Party page and in the player's Party pill sheet.
  import Icon from './Icon.svelte';
  import { party, approve, reject, approveAll } from '../lib/stores/party.svelte.js';
  import { art } from '../lib/format.js';
  import { songMenu } from '../lib/songMenu.js';

  /** @type {{ compact?: boolean }} */
  let { compact = false } = $props();

  const pending = $derived(party.state?.pending || []);
  const reason = (e) => (e.approval_reason === 'play_next' ? 'Wants it next' : e.approval_reason === 'over_duration' ? 'Long song' : '');
  let busy = $state(new Set());

  async function act(fn, entry) {
    busy = new Set(busy).add(entry.videoId);
    await fn(entry);
    const b = new Set(busy); b.delete(entry.videoId); busy = b;
  }
</script>

{#if pending.length}
  <ul class="reqs" class:compact>
    {#each pending as e (e.videoId + e.requested_by)}
      <li use:songMenu={e}>
        <span class="art">{#if e.thumbnail}<img src={art(e.thumbnail, 96)} alt="" loading="lazy" />{/if}</span>
        <div class="meta">
          <strong class="ellipsis">{e.title}</strong>
          <span class="ellipsis">{e.artist}</span>
          <span class="by">
            <Icon name="user" size={12} />{e.requested_by}
            {#if reason(e)}<em>{reason(e)}</em>{/if}
          </span>
        </div>
        <div class="acts">
          <button class="icon-btn no" disabled={busy.has(e.videoId)} onclick={() => act(reject, e)} aria-label="Turn down {e.title}" title="Turn down"><Icon name="close" size={16} /></button>
          <button class="icon-btn yes" disabled={busy.has(e.videoId)} onclick={() => act(approve, e)} aria-label="Approve {e.title}" title="Approve"><Icon name="check" size={16} /></button>
        </div>
      </li>
    {/each}
  </ul>
  {#if pending.length > 1}
    <button class="all btn-pill btn-glass" onclick={approveAll}>Approve all {pending.length}</button>
  {/if}
{:else}
  <p class="none">No requests waiting.{#if !party.state?.settings?.require_approval} Requests go straight into the queue unless a song is long or a guest asks for it next.{/if}</p>
{/if}

<style>
  .reqs { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  li {
    display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; align-items: center; gap: 12px;
    padding: 8px 10px; border-radius: 14px; background: rgb(255 255 255 / 0.04);
    animation: in 320ms var(--ease-spring);
  }
  @keyframes in { from { opacity: 0; transform: translateY(4px); } }
  .compact li { grid-template-columns: 40px minmax(0, 1fr) auto; padding: 6px 8px; }
  .art { width: 48px; height: 48px; border-radius: 10px; overflow: hidden; background: rgb(255 255 255 / 0.06); }
  .compact .art { width: 40px; height: 40px; }
  .art img { width: 100%; height: 100%; object-fit: cover; }
  .meta { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
  .meta strong { font-size: 14px; }
  .meta > span { font-size: 12.5px; color: var(--text-2); }
  .meta .by { display: flex; align-items: center; gap: 5px; font-size: 12px; color: var(--accent); }
  em { font-style: normal; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: rgb(255 255 255 / 0.08); color: var(--text-2); }
  .acts { display: flex; gap: 6px; }
  .yes { background: var(--accent); color: var(--accent-ink); }
  .yes:hover { background: var(--accent); filter: brightness(1.08); }
  .no { background: rgb(255 255 255 / 0.08); }
  .all { margin-top: 8px; height: 32px; font-size: 12.5px; justify-self: start; }
  .none { margin: 0; color: var(--text-3); font-size: 13px; line-height: 1.5; }
</style>
