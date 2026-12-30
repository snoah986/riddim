<script>
  // Party page (only reachable in Party mode): start or end a room, share the
  // join code and QR, handle guest requests, see votes, set roles, remove
  // guests and change the room's rules.
  import QRCode from 'qrcode';
  import Icon from '../components/Icon.svelte';
  import PartyRequests from '../components/PartyRequests.svelte';
  import {
    party, ROLES, inviteUrl, refreshAddress, connectedGuests, startParty, closeParty, setRole, kick, updateSettings, setPartyMode,
  } from '../lib/stores/party.svelte.js';
  import { startPhone, phone } from '../lib/stores/phone.svelte.js';
  import { art } from '../lib/format.js';
  import { songMenu } from '../lib/songMenu.js';
  import { toast } from '../lib/stores/ui.svelte.js';
  import { openArtist } from '../lib/nav.js';

  // Rules for a new room (the backend's defaults, editable before starting).
  let setup = $state({ require_approval: false, guest_quota: 3 });

  const s = $derived(party.state);
  const link = $derived(inviteUrl());
  const guests = $derived(s?.guests || []);
  const online = $derived(connectedGuests().length);
  let qr = $state('');
  let confirmEnd = $state(false);
  let confirmKick = $state(null);

  // The phone link (tunnel) gives guests a public address: pick it up when it opens.
  $effect(() => { if (phone.enabled && party.room) refreshAddress(); });

  $effect(() => {
    const url = link;
    if (!url) { qr = ''; return; }
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#050506', light: '#ffffff' } })
      .then((svg) => { qr = svg; }).catch(() => { qr = ''; });
  });

  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); toast(`${what} copied`); } catch { toast(`Couldn’t copy the ${what.toLowerCase()}`); }
  }

  const cooldowns = [[0, 'None'], [15, '15s'], [30, '30s'], [60, '1 min'], [120, '2 min']];
  const lengths = [[300, '5 min'], [420, '7 min'], [600, '10 min'], [1200, '20 min']];
  const set = (k, v) => updateSettings({ [k]: v });
</script>

{#snippet toggle(on, change, label)}
  <button class="switch" class:on role="switch" aria-checked={on} aria-label={label} onclick={() => change(!on)}><span></span></button>
{/snippet}

{#snippet seg(options, value, change)}
  <div class="seg">
    {#each options as [v, label] (v)}
      <button class:sel={value === v} onclick={() => change(v)}>{label}</button>
    {/each}
  </div>
{/snippet}

{#snippet stepper(value, change, min, max, label)}
  <div class="stepper" role="group" aria-label={label}>
    <button class="icon-btn" disabled={value <= min} onclick={() => change(value - 1)} aria-label="Fewer">−</button>
    <span class="tnum">{value}</span>
    <button class="icon-btn" disabled={value >= max} onclick={() => change(value + 1)} aria-label="More">+</button>
  </div>
{/snippet}

<div class="page">
  <header>
    <div>
      <h1 class="display">Party</h1>
      <p class="sub">Friends join from their phones, search and request songs. You stay in charge of what plays.</p>
    </div>
    <div class="acts">
      {#if party.room}
        {#if confirmEnd}
          <span class="ask">End the party{online ? ` for ${online} guest${online === 1 ? '' : 's'}` : ''}?</span>
          <button class="btn-pill btn-glass" onclick={() => (confirmEnd = false)}>Keep going</button>
          <button class="btn-pill danger" onclick={() => { confirmEnd = false; closeParty(); }}>End party</button>
        {:else}
          <button class="btn-pill btn-glass" onclick={() => (confirmEnd = true)}>End party…</button>
        {/if}
      {:else}
        <button class="btn-pill btn-glass" onclick={() => setPartyMode(false)}>Turn off Party mode</button>
      {/if}
    </div>
  </header>

  {#if !party.room}
    <!-- No room yet: quick setup and Start -->
    <section class="start glass">
      <div class="start-icon"><Icon name="party" size={34} /></div>
      <h2 class="display">Start a party</h2>
      <p>You get a join code and a QR code. Guests scan it, type their name and start requesting.</p>
      <div class="rules">
        <div class="item">
          <div><strong>Requests</strong><small>{setup.require_approval ? 'You approve every request first.' : 'Requests go straight into the queue.'}</small></div>
          {@render seg([[false, 'Open'], [true, 'Approval']], setup.require_approval, (v) => (setup.require_approval = v))}
        </div>
        <div class="item">
          <div><strong>Songs per guest</strong><small>How many unplayed requests a guest can have at once.</small></div>
          {@render stepper(setup.guest_quota, (v) => (setup.guest_quota = v), 1, 10, 'Songs per guest')}
        </div>
      </div>
      <button class="btn-pill btn-accent big" disabled={party.starting} onclick={() => startParty({ ...setup })}>
        <Icon name="party" size={18} />{party.starting ? 'Starting…' : 'Start the party'}
      </button>
      {#if party.error}<p class="err">{party.error}</p>{/if}
    </section>
  {:else if !s}
    <div class="skeleton" style="height: 220px; border-radius: 24px"></div>
  {:else}
    <div class="grid">
      <!-- Join -->
      <section class="card glass join">
        <div class="qr" aria-label="QR code to join the party">
          {#if qr}{@html qr}{:else}<span class="muted">Getting the link…</span>{/if}
        </div>
        <div class="join-info">
          <span class="label">Join code</span>
          <button class="code tnum" onclick={() => copy(party.room.code, 'Code')} title="Copy code">{party.room.code}</button>
          <p class="muted">Scan the QR code, or open the link and enter the code.</p>
          {#if link}
            <div class="link-row">
              <span class="ellipsis">{link}</span>
              <button class="icon-btn" onclick={() => copy(link, 'Link')} aria-label="Copy link" title="Copy link"><Icon name="link" size={16} /></button>
            </div>
          {/if}
          {#if !party.publicUrl}
            <p class="hint">
              Guests’ phones reach Riddim through your phone link. Turn it on so the QR code works on their phones.
              <button class="btn-pill btn-glass sm" disabled={phone.busy} onclick={startPhone}>{phone.busy ? 'Opening…' : 'Turn on phone link'}</button>
            </p>
          {/if}
        </div>
      </section>

      <!-- Requests -->
      <section class="card glass">
        <h3>Requests {#if s.pending.length}<span class="count">{s.pending.length}</span>{/if}</h3>
        <PartyRequests />
      </section>

      <!-- Queue with votes -->
      <section class="card glass">
        <h3>Party queue</h3>
        {#if s.active_track?.title}
          <div class="playing"><Icon name="music" size={14} /> Now: <strong class="ellipsis">{s.active_track.title}</strong>
            {#if s.active_track.artist}<button class="link-btn ellipsis now-artist" onclick={() => openArtist({ id: s.active_track.artistId, name: s.active_track.artist })} title="Go to {s.active_track.artist}">{s.active_track.artist}</button>{/if}
            {#if s.skip_votes}<span class="skip">{s.skip_votes}/{s.skip_threshold} want to skip</span>{/if}
          </div>
        {/if}
        {#if s.queue.length}
          <ol class="queue">
            {#each s.queue as e, i (e.videoId + e.requested_by)}
              <li use:songMenu={e}>
                <span class="n tnum">{i + 1}</span>
                <span class="art">{#if e.thumbnail}<img src={art(e.thumbnail, 96)} alt="" loading="lazy" />{/if}</span>
                <div class="meta"><strong class="ellipsis">{e.title}</strong><span class="ellipsis">{#if e.artist}<button class="link-btn ellipsis" onclick={() => openArtist({ id: e.artistId, name: e.artist })} title="Go to {e.artist}">{e.artist}</button>{/if} · <b>{e.requested_by}</b></span></div>
                <span class="votes" class:has={e.votes > 0} title="{e.votes} vote{e.votes === 1 ? '' : 's'}"><Icon name="heart" size={13} fill={e.votes > 0} />{e.votes}</span>
              </li>
            {/each}
          </ol>
          {#if s.settings?.democratic_upvoting}<p class="muted small">Most-voted songs move up.</p>{/if}
        {:else}
          <p class="muted">Nothing requested yet.</p>
        {/if}
      </section>

      <!-- Guests -->
      <section class="card glass">
        <h3>Guests <span class="count">{online}</span></h3>
        <ul class="guests">
          <li class="host"><span class="dot live"></span><strong class="ellipsis">{s.host_name || 'You'}</strong><span class="role-tag">Host</span></li>
          {#each guests as g (g.id)}
            <li>
              <span class="dot" class:live={g.connected} title={g.connected ? 'Connected' : 'Away'}></span>
              <strong class="ellipsis">{g.name}</strong>
              {#if confirmKick === g.id}
                <button class="btn-pill btn-glass sm" onclick={() => (confirmKick = null)}>Cancel</button>
                <button class="btn-pill danger sm" onclick={() => { confirmKick = null; kick(g); }}>Remove</button>
              {:else}
                <select value={g.role} onchange={(e) => setRole(g, e.currentTarget.value)} aria-label="Role for {g.name}">
                  {#each ROLES as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
                </select>
                <button class="icon-btn rm" onclick={() => (confirmKick = g.id)} aria-label="Remove {g.name}" title="Remove from party"><Icon name="close" size={15} /></button>
              {/if}
            </li>
          {:else}
            <li class="muted empty">No guests yet. Share the code.</li>
          {/each}
        </ul>
        <p class="muted small">{ROLES.map((r) => `${r.label}: ${r.hint.toLowerCase()}`).join(' · ')}</p>
      </section>

      <!-- Settings -->
      <section class="card glass settings">
        <h3>Rules</h3>
        <div class="item">
          <div><strong>Requests</strong><small>{s.settings.require_approval ? 'You approve every request.' : 'Open: requests join the queue straight away.'}</small></div>
          {@render seg([[false, 'Open'], [true, 'Approval']], s.settings.require_approval, (v) => set('require_approval', v))}
        </div>
        <div class="item">
          <div><strong>Songs per guest</strong><small>Unplayed requests a guest can have at once.</small></div>
          {@render stepper(s.settings.guest_quota ?? s.settings.max_unplayed_per_guest, (v) => set('guest_quota', v), 1, 10, 'Songs per guest')}
        </div>
        <div class="item">
          <div><strong>Wait between requests</strong><small>Stops one guest filling the queue.</small></div>
          {@render seg(cooldowns, s.settings.cooldown_seconds, (v) => set('cooldown_seconds', v))}
        </div>
        <div class="item">
          <div><strong>Longest song without approval</strong><small>Longer songs wait for you.</small></div>
          {@render seg(lengths, s.settings.max_song_duration_seconds, (v) => set('max_song_duration_seconds', v))}
        </div>
        <div class="item">
          <div><strong>Everyone can vote</strong><small>Off: only DJs and Co-DJs vote songs up.</small></div>
          {@render toggle(s.settings.democratic_upvoting, (v) => set('democratic_upvoting', v), 'Everyone can vote')}
        </div>
        <div class="item">
          <div><strong>Block repeats</strong><small>A song can’t be requested twice while it’s waiting.</small></div>
          {@render toggle(s.settings.block_duplicates, (v) => set('block_duplicates', v), 'Block repeats')}
        </div>
      </section>
    </div>
  {/if}
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s5); align-content: start; }
  header { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--s4); flex-wrap: wrap; }
  h1 { margin: 0; font-size: var(--fs-h1); }
  .sub { margin: 6px 0 0; color: var(--text-2); font-size: 14px; }
  .acts { display: flex; align-items: center; gap: var(--s2); }
  .ask { font-size: 13.5px; color: var(--text-2); }
  .danger { background: rgb(255 107 107 / 0.18); color: #ffb3b3; }
  .sm { height: 30px; font-size: 12px; padding: 0 12px; }
  .muted { color: var(--text-3); font-size: 13px; margin: 0; }
  .small { font-size: 12px; margin-top: 10px; line-height: 1.5; }
  .err { color: var(--danger); font-size: 13px; margin: 0; }

  .start { max-width: 620px; padding: 36px; border-radius: 28px; display: grid; gap: 14px; justify-items: start; }
  .start-icon { width: 64px; height: 64px; border-radius: 20px; display: grid; place-items: center; background: rgb(var(--accent-rgb) / 0.18); color: var(--accent); }
  .start h2 { margin: 4px 0 0; font-size: var(--fs-h2); }
  .start p { margin: 0; color: var(--text-2); font-size: 14.5px; line-height: 1.5; }
  .rules { width: 100%; display: grid; gap: 2px; margin: 6px 0; }
  .big { height: 46px; padding: 0 22px; font-size: 15px; }

  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: var(--s4); align-items: start; }
  .card { padding: 20px; border-radius: 24px; display: grid; gap: 12px; align-content: start; }
  h3 { margin: 0; font-size: 16px; display: flex; align-items: center; gap: 8px; }
  .count { font-size: 12px; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); }

  .join { grid-column: 1 / -1; grid-template-columns: 176px minmax(0, 560px); gap: 24px; align-items: center; }
  .qr { width: 176px; height: 176px; border-radius: 18px; background: #fff; padding: 8px; display: grid; place-items: center; }
  .qr :global(svg) { width: 100%; height: 100%; }
  .join-info { display: grid; gap: 8px; min-width: 0; }
  .label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-3); font-weight: 700; }
  .code { justify-self: start; max-width: 100%; overflow-wrap: anywhere; text-align: left; font-size: 34px; font-weight: 800; letter-spacing: 0.06em; color: var(--text-1); font-variation-settings: var(--display); }
  .code:hover { color: var(--accent); }
  .link-row { display: flex; align-items: center; gap: 6px; padding: 4px 4px 4px 12px; border-radius: 12px; background: rgb(255 255 255 / 0.06); font-size: 12.5px; color: var(--text-2); min-width: 0; }
  .link-row span { flex: 1; min-width: 0; }
  .hint { margin: 0; font-size: 12.5px; color: var(--text-2); line-height: 1.5; display: grid; gap: 8px; justify-items: start; padding: 10px 12px; border-radius: 12px; background: rgb(var(--accent-rgb) / 0.1); }

  .playing { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-2); min-width: 0; }
  .playing strong { color: var(--text-1); min-width: 0; }
  .skip { margin-left: auto; flex: none; font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgb(255 107 107 / 0.16); color: #ffb3b3; }
  .queue { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .queue li { display: grid; grid-template-columns: 20px 40px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 5px 6px; border-radius: 12px; }
  .queue li:hover { background: rgb(255 255 255 / 0.05); }
  .n { font-size: 12px; color: var(--text-3); text-align: right; }
  .art { width: 40px; height: 40px; border-radius: 9px; overflow: hidden; background: rgb(255 255 255 / 0.06); }
  .art img { width: 100%; height: 100%; object-fit: cover; }
  .meta { display: flex; flex-direction: column; min-width: 0; }
  .meta strong { font-size: 13.5px; }
  .meta span { font-size: 12px; color: var(--text-2); }
  .meta b { color: var(--accent); font-weight: 600; }
  .meta .link-btn { display: inline; font-size: inherit; color: inherit; max-width: 100%; }
  .meta .link-btn:hover { color: var(--accent); }
  .now-artist { font-size: 12px; color: var(--text-3); flex: none; max-width: 140px; }
  .now-artist:hover { color: var(--accent); }
  .votes { display: inline-flex; align-items: center; gap: 4px; font-size: 12.5px; font-weight: 700; color: var(--text-3); }
  .votes.has { color: var(--accent); }

  .guests { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .guests li { display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 0 8px; border-radius: 12px; }
  .guests li:hover { background: rgb(255 255 255 / 0.05); }
  .guests strong { flex: 1; font-size: 14px; min-width: 0; }
  .guests .empty { font-size: 13px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: rgb(255 255 255 / 0.2); flex: none; }
  .dot.live { background: #3ddc84; box-shadow: 0 0 8px rgb(61 220 132 / 0.6); }
  .role-tag { font-size: 12px; font-weight: 700; color: var(--accent); padding: 0 10px; }
  select {
    height: 30px; padding: 0 26px 0 10px; border-radius: 999px; border: 1px solid var(--glass-line);
    background: rgb(255 255 255 / 0.06) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23fff' stroke-opacity='.6' fill='none' stroke-width='1.6'/%3E%3C/svg%3E") no-repeat right 10px center;
    color: var(--text-1); font: 600 12.5px var(--font); appearance: none; cursor: pointer;
  }
  select option { background: #141416; }
  .rm { opacity: 0.4; }
  .guests li:hover .rm { opacity: 1; }

  .settings { gap: 2px; }
  .settings h3 { margin-bottom: 8px; }
  .item { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 0; border-top: 1px solid rgb(255 255 255 / 0.06); }
  .settings .item:first-of-type, .rules .item:first-child { border-top: 0; }
  .item > div:first-child { display: grid; gap: 2px; min-width: 0; }
  .item strong { font-size: 14px; }
  .item small { font-size: 12.5px; color: var(--text-3); }
  .seg { display: flex; padding: 3px; border-radius: 999px; background: rgb(255 255 255 / 0.06); flex: none; }
  .seg button { height: 28px; padding: 0 11px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--text-2); white-space: nowrap; }
  .seg button.sel { background: var(--text-1); color: #050506; }
  .stepper { display: flex; align-items: center; gap: 4px; flex: none; }
  .stepper span { min-width: 22px; text-align: center; font-weight: 700; }
  .stepper .icon-btn { font-size: 18px; width: 30px; height: 30px; background: rgb(255 255 255 / 0.06); }
  .switch { width: 40px; height: 24px; border-radius: 999px; background: rgb(255 255 255 / 0.16); position: relative; flex: none; transition: background var(--t-fast); }
  .switch span { position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform var(--t-fast) var(--ease-spring); }
  .switch.on { background: var(--accent); }
  .switch.on span { transform: translateX(16px); }
  @media (max-width: 900px) { .join { grid-template-columns: 1fr; } }
</style>
