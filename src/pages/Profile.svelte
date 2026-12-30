<script>
  // Profile: listening stats from the local history (no PIN).
  //   /api/stats/analytics?range=7|30|180|all -> metrics, topArtists, topTracks, trend, heatmap
  //   /api/stats/monthly-top                  -> month, totalMinutes, monthly, heavyRotation
  import { onMount } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import { get } from '../lib/api.js';
  import { art, toTrack } from '../lib/format.js';
  import { session } from '../lib/stores/session.svelte.js';
  import { playQueue } from '../lib/stores/player.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { songMenu } from '../lib/songMenu.js';
  import { openArtist } from '../lib/nav.js';

  const RANGES = [['7', '7 days'], ['30', '30 days'], ['180', '6 months'], ['all', 'All time']];
  let range = $state('30');
  let data = $state(null);
  let month = $state(null);
  let loading = $state(true);
  let error = $state('');
  let hover = $state(null); // { label, value, x }

  async function load(r) {
    loading = true; error = '';
    try { data = await get('/api/stats/analytics', { range: r }); }
    catch (err) { error = err?.message || 'Couldn’t load your stats.'; data = null; }
    loading = false;
  }
  onMount(() => { get('/api/stats/monthly-top').then((m) => (month = m)).catch(() => {}); });
  $effect(() => { load(range); });

  const name = $derived(session.account?.name || 'You');
  const initials = $derived(name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase());
  const minutes = $derived(Math.round((data?.metrics?.totalSeconds || 0) / 60));
  const hours = $derived(Math.floor(minutes / 60));
  const tracks = $derived((data?.topTracks || []).map((t) => ({ ...toTrack(t), plays: t.plays })).filter((t) => t.videoId));
  const artists = $derived(data?.topArtists || []);
  const topArtistPlays = $derived(Math.max(1, ...artists.map((a) => a.plays || 0)));

  // Trend: minutes per day, one series.
  const trend = $derived((data?.trend || []).map((d) => ({ date: d.date, mins: Math.round((d.seconds || 0) / 60), plays: d.plays || 0 })));
  const trendMax = $derived(Math.max(1, ...trend.map((d) => d.mins)));
  function dayLabel(iso) {
    const d = new Date(iso + 'T12:00:00Z');
    return Number.isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  // Heatmap: day of week × hour (backend: 0 = Sunday). Show Monday first.
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const heat = $derived.by(() => {
    const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
    for (const c of data?.heatmap || []) {
      const row = (Number(c.day) + 6) % 7;
      if (row >= 0 && row < 7 && c.hour >= 0 && c.hour < 24) grid[row][c.hour] = c.intensity || 0;
    }
    return grid;
  });
  const heatMax = $derived(Math.max(1, ...heat.flat()));
  const fmt = new Intl.NumberFormat('en-GB');
</script>

<div class="page cols">
  <header class="hero">
    <div class="avatar">
      {#if session.account?.photo}<img src={session.account.photo} alt="" referrerpolicy="no-referrer" />{:else}<span>{initials || '♪'}</span>{/if}
    </div>
    <div>
      <span class="kicker">Profile</span>
      <h1 class="display">{name}</h1>
      {#if month}<p class="sub">{fmt.format(month.totalMinutes || 0)} minutes this month</p>{/if}
    </div>
  </header>

  <div class="chips" role="tablist" aria-label="Time range">
    {#each RANGES as [v, l] (v)}
      <button role="tab" aria-selected={range === v} class:sel={range === v} onclick={() => (range = v)}>{l}</button>
    {/each}
  </div>

  {#if error}
    <div class="empty"><p>{error}</p><button class="btn-pill btn-glass" onclick={() => load(range)}>Try again</button></div>
  {:else}
    <section class="tiles" aria-busy={loading}>
      <div class="tile glass"><span class="num tnum">{fmt.format(hours >= 10 ? hours : minutes)}</span><span class="cap">{hours >= 10 ? 'hours listened' : 'minutes listened'}</span></div>
      <div class="tile glass"><span class="num tnum">{fmt.format(data?.metrics?.totalTracks || 0)}</span><span class="cap">plays</span></div>
      <div class="tile glass"><span class="num tnum">{fmt.format(data?.metrics?.uniqueArtists || 0)}</span><span class="cap">artists</span></div>
    </section>

    {#if trend.length > 1}
      <section class="card glass">
        <h2>Minutes per day</h2>
        <div class="trend" role="img" aria-label="Minutes listened per day">
          {#each trend as d, i (d.date)}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="col" onmouseenter={() => (hover = { label: dayLabel(d.date), value: `${d.mins} min · ${d.plays} plays`, x: (i + 0.5) / trend.length })} onmouseleave={() => (hover = null)}>
              <span class="bar" style:height="{Math.max(2, (d.mins / trendMax) * 100)}%"></span>
            </div>
          {/each}
          {#if hover}<div class="tip" style:left="{hover.x * 100}%"><strong>{hover.value}</strong><span>{hover.label}</span></div>{/if}
        </div>
        <div class="axis"><span>{dayLabel(trend[0].date)}</span><span>{trendMax} min peak</span><span>{dayLabel(trend[trend.length - 1].date)}</span></div>
      </section>
    {/if}

    <div class="two">
      <section class="card glass">
        <h2>Top artists</h2>
        {#if artists.length}
          <ol class="artists">
            {#each artists as a, i (a.artist)}
              <li>
                <span class="rank tnum">{i + 1}</span>
                <div class="am"><button class="link-btn ellipsis artist-link" onclick={() => openArtist({ name: a.artist })} title="Open {a.artist}">{a.artist}</button>
                  <span class="meter" aria-hidden="true"><span style:width="{(a.plays / topArtistPlays) * 100}%"></span></span></div>
                <span class="plays tnum">{fmt.format(a.plays)} plays</span>
              </li>
            {/each}
          </ol>
        {:else if !loading}<p class="none">Play some music and your top artists show up here.</p>{/if}
      </section>

      <section class="card glass">
        <div class="head"><h2>Top songs</h2>{#if tracks.length}<button class="btn-pill btn-glass sm" onclick={() => playQueue(tracks, 0)}><Icon name="play" size={14} />Play</button>{/if}</div>
        {#if tracks.length}
          <div class="rows">
            {#each tracks as t, i (t.videoId)}
              <TrackRow track={t} index={i + 1} compact showAlbum={false} onplay={() => playQueue(tracks, i)} menuItems={trackMenu(t)}>
                <span class="plays tnum">{t.plays}×</span>
              </TrackRow>
            {/each}
          </div>
        {:else if !loading}<p class="none">Your most played songs show up here.</p>{/if}
      </section>
    </div>

    {#if heat.flat().some((v) => v > 0)}
      <section class="card glass">
        <h2>When you listen</h2>
        <div class="heat" role="img" aria-label="Plays by day of week and hour">
          <span></span>
          {#each Array(24) as _, h (h)}<span class="hh">{h % 6 === 0 ? `${String(h).padStart(2, '0')}:00` : ''}</span>{/each}
          {#each heat as row, d (d)}
            <span class="dd">{DAYS[d]}</span>
            {#each row as v, h (h)}
              <span class="cell" style:--a={v ? 0.15 + 0.85 * (v / heatMax) : 0} title="{DAYS[d]} {String(h).padStart(2, '0')}:00 · {v} plays"></span>
            {/each}
          {/each}
        </div>
        <p class="note">Times are in UK time.</p>
      </section>
    {/if}

    {#if month?.heavyRotation?.length}
      <section>
        <h2>All-time heavy rotation</h2>
        <div class="covers">
          {#each month.heavyRotation.slice(0, 8) as t, i (t.videoId || i)}
            {@const tr = toTrack(t)}
            {#if tr}
              <button class="cover" use:songMenu={tr} onclick={() => playQueue(month.heavyRotation.map(toTrack).filter(Boolean), i)} title="{tr.title} · {tr.artist}">
                <img src={art(tr.thumbnail, 300)} alt="" loading="lazy" />
                <span class="ellipsis">{tr.title}</span>
                <small class="ellipsis">{t.plays} plays</small>
              </button>
            {/if}
          {/each}
        </div>
      </section>
    {/if}
  {/if}
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s5); align-content: start; max-width: 1600px; }
  .hero { display: flex; align-items: center; gap: var(--s5); }
  .avatar { width: 112px; height: 112px; border-radius: 50%; overflow: hidden; display: grid; place-items: center; background: rgb(var(--accent-rgb) / 0.25); font-size: 36px; font-weight: 800; box-shadow: 0 20px 50px -16px rgb(0 0 0 / 0.6), 0 0 60px -20px rgb(var(--accent-rgb) / 0.7); flex: none; }
  .avatar img { width: 100%; height: 100%; object-fit: cover; }
  .kicker { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-3); }
  h1 { margin: 4px 0 0; font-size: clamp(36px, 3.4vw, 64px); font-weight: 800; letter-spacing: -0.02em; }
  .sub { margin: 6px 0 0; color: var(--text-2); }
  .chips { display: flex; gap: 6px; }
  .chips button { height: 34px; padding: 0 16px; border-radius: 999px; font-size: 13px; font-weight: 600; color: var(--text-2); background: rgb(255 255 255 / 0.06); }
  .chips button.sel { background: var(--text-1); color: #050506; }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s3); }
  .tiles[aria-busy='true'] { opacity: 0.6; }
  .tile { padding: 20px 22px; border-radius: 22px; display: flex; flex-direction: column; gap: 4px; }
  .num { font-size: clamp(32px, 2.6vw, 48px); font-weight: 800; letter-spacing: -0.02em; }
  .cap { color: var(--text-2); font-size: 13px; }
  .card { padding: 20px 22px; border-radius: 22px; min-width: 0; }
  h2 { margin: 0 0 14px; font-size: 18px; font-weight: 750; }
  .head { display: flex; align-items: center; justify-content: space-between; }
  .head h2 { margin-bottom: 10px; }
  .sm { height: 30px; font-size: 12px; padding: 0 12px; }
  .two { display: grid; grid-template-columns: 1fr 1.3fr; gap: var(--s3); }

  .trend { position: relative; height: 160px; display: flex; align-items: flex-end; gap: 2px; border-bottom: 1px solid rgb(255 255 255 / 0.1); }
  .col { flex: 1; height: 100%; display: flex; align-items: flex-end; min-width: 2px; cursor: default; }
  .bar { width: 100%; background: var(--accent); border-radius: 4px 4px 0 0; opacity: 0.85; transition: opacity var(--t-fast); }
  .col:hover .bar { opacity: 1; }
  .tip { position: absolute; bottom: calc(100% + 6px); translate: -50% 0; padding: 6px 10px; border-radius: 10px; background: rgb(20 20 22 / 0.95); border: 1px solid var(--glass-line); display: flex; flex-direction: column; font-size: 12px; white-space: nowrap; pointer-events: none; z-index: 2; }
  .tip span { color: var(--text-3); }
  .axis { display: flex; justify-content: space-between; margin-top: 6px; font-size: 11.5px; color: var(--text-3); }

  .artists { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .artists li { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: center; gap: 12px; }
  .rank { color: var(--text-3); font-size: 13px; font-weight: 700; }
  .am { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .am strong { font-size: 14px; }
  .am .artist-link { font-size: 14px; font-weight: 600; }
  .meter { height: 4px; border-radius: 4px; background: rgb(255 255 255 / 0.07); overflow: hidden; }
  .meter span { display: block; height: 100%; border-radius: 4px; background: var(--accent); }
  .plays { font-size: 12.5px; color: var(--text-3); }
  .rows { display: grid; gap: 2px; }
  .none { color: var(--text-3); font-size: 13.5px; margin: 0; }

  .heat { display: grid; grid-template-columns: 36px repeat(24, 1fr); gap: 2px; font-size: 10.5px; color: var(--text-3); }
  .hh { white-space: nowrap; overflow: visible; }
  .dd { align-self: center; }
  .cell { aspect-ratio: 1; border-radius: 4px; background: rgb(var(--accent-rgb) / var(--a)); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.04); }
  .note { margin: 10px 0 0; font-size: 12px; color: var(--text-3); }

  .covers { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: var(--s3); }
  .cover { display: flex; flex-direction: column; gap: 6px; text-align: left; min-width: 0; }
  .cover img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 16px; transition: transform 300ms var(--ease-spring); }
  .cover:hover img { transform: scale(1.03); }
  .cover span { font-size: 13.5px; font-weight: 650; }
  .cover small { font-size: 12px; color: var(--text-3); }
  .empty { display: grid; justify-items: center; gap: 12px; padding: 60px 0; color: var(--text-3); }
  @container (max-width: 1000px) { .two { grid-template-columns: 1fr; } }
  @container (max-width: 640px) { .tiles { grid-template-columns: 1fr; } }
</style>
