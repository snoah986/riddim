<script>
  // Party guest view: the room's queue with upvotes, the cooldown ring and
  // quota, and search to request songs. Transport stays with the host.
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import { P, partyActive, voteTrack, requestTrack, partySearch, requestsBlocked } from '../lib/party.svelte.js';
  import { openArtist } from '../lib/app.svelte.js';

  let text = $state('');
  const party = $derived(P.party);
  const quota = $derived(party?.quota);
  const used = $derived(party?.unplayed_count || 0);
  const canVote = $derived(party?.settings?.democratic_upvoting !== false || ['dj', 'co_dj'].includes(P.guest?.role));
  const blocked = $derived(requestsBlocked());
  function submit(event) { event.preventDefault(); partySearch(text); document.activeElement?.blur?.(); }
</script>

<header class="m-head">
  <div><small>Party</small><h1>Room {party?.code || P.guest?.code || ''}</h1></div>
  <span class="ring" class:idle={P.cooldown <= 0} style:--cd={P.cooldown} aria-label="Cooldown">{P.cooldown > 0 ? P.cooldown : ''}</span>
</header>
<div class="m-scroll body">
  {#if !partyActive()}
    <p class="empty">Party is not active. Open the invite link or enter a room code.</p>
  {:else}
    <p class="status">
      {#if quota}Requests left this round: <b>{Math.max(0, quota - used)}</b> / {quota}{:else}No request limit{/if}
      · {#if P.cooldown > 0}Cooldown: <b>{P.cooldown}s</b>{:else}Ready to request{/if}
      {#if party?.skip_threshold}<br />Skip votes: <b>{party.skip_votes || 0}/{party.skip_threshold}</b>{/if}
    </p>

    <h2 class="section-title">Up next</h2>
    {#each party?.queue || [] as item (item.videoId || item.title)}
      {@const voted = P.voted.includes(item.videoId)}
      <div class="row">
        <Cover src={item.thumbnail} size={48} />
        <span class="copy"><strong class="ellipsis">{item.title || 'Untitled'}</strong>{#if item.artist}<button class="artist-link ellipsis" onclick={() => openArtist({ id: item.artistId, name: item.artist, thumbnail: item.thumbnail })} title="Go to {item.artist}">{item.artist}</button>{/if}<small class="ellipsis">by {item.requested_by || 'Guest'}</small></span>
        <button class="vote" class:voted disabled={!canVote} onclick={() => voteTrack(item.videoId)} aria-label="Upvote">▲ {item.votes || 0}</button>
      </div>
    {:else}
      <p class="empty">No requests yet — add the first song.</p>
    {/each}

    <h2 class="section-title">Request a song</h2>
    <form class="field glass" onsubmit={submit}>
      <Icon name="search" size={19} />
      <input bind:value={text} placeholder="Search YouTube Music" autocomplete="off" enterkeyhint="search" aria-label="Search songs to request" />
    </form>
    <label class="opt"><input type="checkbox" bind:checked={P.playNext} /> Request as Play Next <span>Host approval may still apply</span></label>
    {#if P.searching}
      <p class="empty">Searching…</p>
    {:else if P.searchError}
      <p class="empty">{P.searchError}</p>
    {:else}
      {#each P.results as item (item.videoId)}
        {@const added = P.added.includes(item.videoId)}
        <div class="row req" class:added>
          <button class="req-tap" disabled={blocked} onclick={() => requestTrack(item.videoId)} aria-label="Request {item.title}">
            <Cover src={item.thumbnail} size={48} />
            <span class="copy"><strong class="ellipsis">{item.title}</strong></span>
          </button>
          {#if item.artist}<button class="artist-link ellipsis" onclick={() => openArtist({ id: item.artistId, name: item.artist, thumbnail: item.thumbnail })} title="Go to {item.artist}">{item.artist}</button>{/if}
          <button class="req-add" disabled={blocked} onclick={() => requestTrack(item.videoId)} aria-label={added ? 'Requested' : 'Request song'}><Icon name={added ? 'check' : 'plus'} size={19} /></button>
        </div>
      {/each}
    {/if}
  {/if}
</div>

<style>
  .body { flex: 1; min-height: 0; padding: 4px var(--m-pad) 24px; }
  .status { color: var(--text-2); font-size: 14px; line-height: 1.6; padding: 12px 14px; border-radius: 16px; background: var(--glass); border: 1px solid var(--glass-line); }
  .status b { color: var(--text-1); }
  .ring { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; margin-bottom: 4px; font-weight: 750; font-size: 14px; color: var(--accent);
    background: conic-gradient(var(--accent) calc(var(--cd) / 30 * 100%), var(--glass-strong) 0); -webkit-mask: radial-gradient(circle, transparent 15px, #000 16px); mask: radial-gradient(circle, transparent 15px, #000 16px); }
  .ring.idle { background: var(--glass-strong); }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; width: 100%; min-height: 64px; text-align: left; }
  .copy { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .copy .artist-link { display: inline-block; margin: 0; }
  .copy strong { font-size: 15px; font-weight: 600; }
  .copy small { color: var(--text-3); font-size: 13px; }
  .vote { min-width: 56px; height: 36px; padding: 0 12px; border-radius: var(--r-pill); background: var(--glass); border: 1px solid var(--glass-line); font-weight: 700; font-size: 13px; color: var(--text-2); }
  .vote.voted { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
  .vote:disabled { opacity: 0.4; }
  .req { color: var(--text-2); gap: 8px; }
  .req.added { color: var(--accent); }
  .req-tap { flex: 1 1 55%; display: flex; align-items: center; gap: 12px; min-width: 0; text-align: left; color: inherit; }
  .req-tap:disabled { opacity: 0.45; }
  .req-add { display: grid; place-items: center; width: 40px; height: 44px; color: inherit; flex: none; }
  .req-add:disabled { opacity: 0.45; }
  .artist-link { flex: 1 1 100%; order: 3; display: block; margin: -22px 0 0 60px; padding: 0; border: 0; background: none; color: var(--text-3); font-size: 13px; font-weight: 600; max-width: calc(100% - 100px); text-align: left; }
  .artist-link:hover { color: var(--accent); text-decoration: underline; }
  .row > .cover { flex: none; }
  .copy .artist-link { margin: 0; order: initial; max-width: 100%; font-weight: 500; }
  .field { display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 16px; border-radius: var(--r-pill); color: var(--text-3); }
  .field input { flex: 1; min-width: 0; height: 100%; background: none; border: 0; outline: 0; color: var(--text-1); font: inherit; font-size: 16px; }
  .opt { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 12px 4px 4px; font-size: 14px; color: var(--text-2); }
  .opt input { width: 20px; height: 20px; accent-color: var(--accent); }
  .opt span { color: var(--text-3); font-size: 12px; flex-basis: 100%; padding-left: 28px; margin-top: -6px; }
</style>
