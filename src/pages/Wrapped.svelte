<script>
  // Riddim Wrapped: this week's or this year's listening, with share cards.
  //   /api/stats/wrapped?period=week|year&offset=N  (UK time, weeks Mon–Sun)
  import Icon from '../components/Icon.svelte';
  import TrackRow from '../components/TrackRow.svelte';
  import { apiUrl, get } from '../lib/api.js';
  import { art, toTrack } from '../lib/format.js';
  import { openArtist } from '../lib/nav.js';
  import { session } from '../lib/stores/session.svelte.js';
  import { playQueue } from '../lib/stores/player.svelte.js';
  import { toast } from '../lib/stores/ui.svelte.js';
  import { trackMenu } from '../lib/menus.js';
  import { CARD_KINDS, renderCard, canvasBlob, cardFileName, bitmapFrom, changeLine, hourLabel, plays } from '../lib/wrapped/cards.js';

  let period = $state('week');
  let offset = $state(0);
  let data = $state(null);
  let loading = $state(true);
  let error = $state('');
  let cards = $state([]);          // [{ id, label, url, blob }]
  let picked = $state('summary');
  let making = $state(false);
  let loadId = 0;

  const fmt = new Intl.NumberFormat('en-GB');

  async function load() {
    const id = ++loadId;
    loading = true; error = '';
    try {
      const next = await get('/api/stats/wrapped', { period, offset });
      if (id !== loadId) return;
      data = next;
      makeCards(next, id);
    } catch (err) {
      if (id !== loadId) return;
      error = err?.message || 'Couldn’t load your Wrapped.';
      data = null;
    }
    if (id === loadId) loading = false;
  }
  $effect(() => { period; offset; load(); });

  function setPeriod(p) { if (p !== period) { period = p; offset = 0; } }

  async function loadImage(url) {
    const res = await fetch(apiUrl(`/api/stats/wrapped/art?u=${encodeURIComponent(art(url, 600))}`));
    return bitmapFrom(res);
  }

  async function makeCards(d, id) {
    for (const c of cards) URL.revokeObjectURL(c.url);
    cards = [];
    if (!d || d.empty) return;
    making = true;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#5CC8FF';
    const name = session.account?.name || '';
    const made = [];
    for (const kind of CARD_KINDS) {
      try {
        const canvas = await renderCard(kind.id, d, { loadImage, accent, name });
        const blob = await canvasBlob(canvas);
        if (id !== loadId) return;
        made.push({ ...kind, blob, url: URL.createObjectURL(blob) });
        cards = [...made];
      } catch { /* skip a card that fails to draw */ }
    }
    making = false;
  }

  const card = $derived(cards.find((c) => c.id === picked) || cards[0]);

  async function copyCard() {
    if (!card) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': card.blob })]);
      toast('Card copied. Paste it into any chat.');
    } catch { toast('Couldn’t copy the card. Try Save image instead.'); }
  }

  function saveCard() {
    if (!card || !data) return;
    const a = document.createElement('a');
    a.href = card.url;
    a.download = cardFileName(data, card.id);
    document.body.append(a);
    a.click();
    a.remove();
    toast('Saved to your Downloads folder.');
  }

  const songs = $derived((data?.topSongs || []).map((t) => ({ ...toTrack(t), plays: t.plays })).filter((t) => t.videoId));
  const artists = $derived(data?.topArtists || []);
  const timeline = $derived(data?.timeline || []);
  const peak = $derived(Math.max(1, ...timeline.map((d) => d.minutes || 0)));
  const hours = $derived(Math.floor((data?.totals?.minutes || 0) / 60));
  const change = $derived(data ? changeLine(data) : '');
  const emptyText = $derived(period === 'week'
    ? (offset === 0 ? 'Nothing played yet this week. Your Wrapped fills in as you listen.' : 'Nothing played that week.')
    : (offset === 0 ? 'Nothing played yet this year.' : 'Nothing played that year.'));
</script>

<div class="page cols">
  <header class="hero">
    <div>
      <span class="kicker"><Icon name="wrapped" size={14} /> Riddim Wrapped</span>
      <h1 class="display">{data?.title || (period === 'week' ? 'This week' : 'This year')}</h1>
      {#if data}<p class="sub">{period === 'week' ? data.label : offset === 0 ? `1 January to today, ${data.label}` : `Your ${data.label} in music`}</p>{/if}
    </div>
    <div class="controls">
      <div class="seg" role="tablist" aria-label="Period">
        <button role="tab" aria-selected={period === 'week'} class:sel={period === 'week'} onclick={() => setPeriod('week')}>Week</button>
        <button role="tab" aria-selected={period === 'year'} class:sel={period === 'year'} onclick={() => setPeriod('year')}>Year</button>
      </div>
      <button class="icon-btn" aria-label={period === 'week' ? 'Previous week' : 'Previous year'} disabled={!data?.hasPrevious} onclick={() => offset++}><Icon name="back" size={18} /></button>
      <button class="icon-btn" aria-label={period === 'week' ? 'Next week' : 'Next year'} disabled={!offset} onclick={() => (offset = Math.max(0, offset - 1))}><Icon name="forward" size={18} /></button>
    </div>
  </header>

  {#if error}
    <div class="empty"><p>{error}</p><button class="btn-pill btn-glass" onclick={load}>Try again</button></div>
  {:else if data?.empty}
    <div class="empty glass"><Icon name="wrapped" size={36} /><p>{emptyText}</p>
      {#if data.hasPrevious}<button class="btn-pill btn-glass" onclick={() => offset++}>See the {period} before</button>{/if}</div>
  {:else if data}
    <section class="tiles" aria-busy={loading}>
      <div class="tile big glass">
        <span class="num tnum">{fmt.format(data.totals.minutes)}</span>
        <span class="cap">minutes listened{hours >= 2 ? ` · about ${fmt.format(hours)} hours` : ''}</span>
        {#if change}<span class="chg" class:up={data.change.percent > 0}>{change}</span>{/if}
      </div>
      <div class="tile glass"><span class="num tnum">{fmt.format(data.totals.plays)}</span><span class="cap">plays</span></div>
      <div class="tile glass"><span class="num tnum">{fmt.format(data.totals.songs)}</span><span class="cap">different songs</span></div>
      <div class="tile glass"><span class="num tnum">{fmt.format(data.totals.artists)}</span><span class="cap">artists</span></div>
      <div class="tile glass"><span class="num tnum">{fmt.format(data.totals.days)}</span><span class="cap">{data.totals.days === 1 ? 'day' : 'days'} with music</span></div>
    </section>

    <div class="two">
      <section class="card glass">
        <h2>Top artists</h2>
        <ol class="artists">
          {#each artists as a, i (a.artist)}
            <li>
              <button class="artist" onclick={() => openArtist({ name: a.artist })} title="Open {a.artist}">
                <span class="rank tnum" class:first={i === 0}>{i + 1}</span>
                {#if a.thumbnail}<img src={art(a.thumbnail, 160)} alt="" loading="lazy" />{:else}<span class="ph">{a.artist.slice(0, 1)}</span>{/if}
                <span class="am"><strong class="ellipsis">{a.artist}</strong><small class="ellipsis">{a.topSong ? `Most played: ${a.topSong}` : ''}</small></span>
                <span class="plays tnum">{plays(a.plays)}<br /><small>{fmt.format(Math.round(a.seconds / 60))} min</small></span>
              </button>
            </li>
          {/each}
        </ol>
      </section>

      <section class="card glass">
        <div class="head"><h2>Top songs</h2>{#if songs.length}<button class="btn-pill btn-glass sm" onclick={() => playQueue(songs, 0)}><Icon name="play" size={14} />Play</button>{/if}</div>
        <div class="rows">
          {#each songs as t, i (t.videoId)}
            <TrackRow track={t} index={i} compact showAlbum={false} onplay={() => playQueue(songs, i)} menuItems={trackMenu(t)}>
              <span class="plays tnum">{t.plays}×</span>
            </TrackRow>
          {/each}
        </div>
      </section>
    </div>

    <section class="card glass">
      <h2>{period === 'week' ? 'Minutes each day' : 'Minutes each month'}</h2>
      <div class="chart" role="img" aria-label={period === 'week' ? 'Minutes listened each day' : 'Minutes listened each month'}>
        {#each timeline as d (d.label)}
          <div class="col" title="{d.label}: {fmt.format(d.minutes)} min">
            <span class="val tnum">{d.minutes ? fmt.format(d.minutes) : ''}</span>
            <span class="bar" class:zero={!d.minutes} style:height="{Math.max(2, (d.minutes / peak) * 100)}%"></span>
            <span class="lbl">{d.label}</span>
          </div>
        {/each}
      </div>
    </section>

    <section class="facts">
      {#if data.vibe}
        <div class="fact vibe glass"><span class="cap">Your vibe</span><strong class="display">{data.vibe.name}</strong><p>{data.vibe.line}</p></div>
      {/if}
      {#if data.peakDay}<div class="fact glass"><span class="cap">Biggest day</span><strong>{data.peakDay.weekday}</strong><p>{data.peakDay.label.replace(`${data.peakDay.weekday} `, '')} · {fmt.format(data.peakDay.minutes)} minutes</p></div>{/if}
      {#if data.peakHour}<div class="fact glass"><span class="cap">Favourite hour</span><strong>{hourLabel(data.peakHour.hour)}</strong><p>{plays(data.peakHour.plays)} started then</p></div>{/if}
      {#if data.streak > 1}<div class="fact glass"><span class="cap">Longest streak</span><strong>{data.streak} days</strong><p>of music in a row</p></div>{/if}
      {#if data.topAlbum}<div class="fact glass album">
        {#if data.topAlbum.thumbnail}<img src={art(data.topAlbum.thumbnail, 160)} alt="" />{/if}
        <div><span class="cap">Top album</span><strong class="ellipsis">{data.topAlbum.album}</strong><p class="ellipsis">{data.topAlbum.artist} · {plays(data.topAlbum.plays)}</p></div></div>{/if}
      {#if data.newArtists?.length}<div class="fact glass"><span class="cap">New to you</span><strong>{fmt.format(data.totals.newArtists)} {data.totals.newArtists === 1 ? 'artist' : 'artists'}</strong><p class="ellipsis">{data.newArtists.join(', ')}</p></div>{/if}
    </section>

    <section class="card glass share">
      <div class="head"><h2>Share your Wrapped</h2>
        {#if card}<div class="acts">
          <button class="btn-pill btn-glass sm" onclick={copyCard}><Icon name="copy" size={14} />Copy image</button>
          <button class="btn-pill btn-accent sm" onclick={saveCard}><Icon name="download" size={14} />Save image</button>
        </div>{/if}
      </div>
      <div class="cards">
        {#each cards as c (c.id)}
          <button class="thumb" class:sel={card?.id === c.id} onclick={() => (picked = c.id)} aria-label="{c.label} card">
            <img src={c.url} alt="{c.label} share card" />
            <span>{c.label}</span>
          </button>
        {/each}
        {#if making}{#each CARD_KINDS.slice(cards.length) as k (k.id)}<div class="thumb skeleton" aria-hidden="true"></div>{/each}{/if}
      </div>
      <p class="note">Cards are 1080 × 1920, the size Stories and chat apps show full screen. Times are in UK time.</p>
    </section>
  {:else if loading}
    <section class="tiles"><div class="tile big skeleton"></div><div class="tile skeleton"></div><div class="tile skeleton"></div><div class="tile skeleton"></div><div class="tile skeleton"></div></section>
  {/if}
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s5); align-content: start; max-width: 1600px; }
  .hero { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--s5); flex-wrap: wrap; }
  .kicker { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: var(--accent); }
  h1 { margin: 4px 0 0; font-size: clamp(40px, 3.8vw, 72px); font-weight: 800; letter-spacing: -0.02em; }
  .sub { margin: 6px 0 0; color: var(--text-2); }
  .controls { display: flex; align-items: center; gap: 8px; }
  .seg { display: flex; padding: 3px; border-radius: 999px; background: rgb(255 255 255 / 0.06); }
  .seg button { height: 32px; padding: 0 18px; border-radius: 999px; font-size: 13px; font-weight: 650; color: var(--text-2); }
  .seg button.sel { background: var(--text-1); color: #050506; }
  .icon-btn:disabled { opacity: 0.3; pointer-events: none; }

  .tiles { display: grid; grid-template-columns: 1.6fr repeat(4, 1fr); gap: var(--s3); }
  .tiles[aria-busy='true'] { opacity: 0.6; }
  .tile { padding: 20px 22px; border-radius: 22px; display: flex; flex-direction: column; gap: 4px; min-height: 120px; justify-content: flex-end; }
  .tile.big { background: linear-gradient(135deg, rgb(var(--accent-rgb) / 0.32), rgb(var(--accent-rgb) / 0.06)); }
  .num { font-size: clamp(30px, 2.4vw, 46px); font-weight: 800; letter-spacing: -0.02em; }
  .big .num { font-size: clamp(44px, 3.6vw, 72px); }
  .cap { color: var(--text-2); font-size: 13px; }
  .chg { font-size: 12.5px; font-weight: 650; color: var(--text-3); }
  .chg.up { color: var(--accent); }

  .card { padding: 20px 22px; border-radius: 22px; min-width: 0; }
  h2 { margin: 0 0 14px; font-size: 18px; font-weight: 750; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .head h2 { margin-bottom: 10px; }
  .sm { height: 30px; font-size: 12px; padding: 0 12px; gap: 6px; }
  .acts { display: flex; gap: 8px; }
  .two { display: grid; grid-template-columns: 1fr 1.2fr; gap: var(--s3); }

  .artists { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .artist { width: 100%; display: grid; grid-template-columns: 24px 52px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 6px 8px; border-radius: 14px; text-align: left; }
  .artist:hover { background: rgb(255 255 255 / 0.06); }
  .artist img, .ph { width: 52px; height: 52px; border-radius: 50%; object-fit: cover; }
  .ph { display: grid; place-items: center; background: rgb(var(--accent-rgb) / 0.25); font-weight: 800; font-size: 20px; }
  .rank { color: var(--text-3); font-size: 14px; font-weight: 800; text-align: center; }
  .rank.first { color: var(--accent); }
  .am { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .am strong { font-size: 14.5px; }
  .am small { font-size: 12px; color: var(--text-3); }
  .plays { font-size: 12.5px; color: var(--text-3); text-align: right; }
  .rows { display: grid; gap: 2px; }

  .chart { display: flex; align-items: stretch; gap: 8px; height: 200px; }
  .col { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; }
  .bar { width: 100%; max-width: 72px; border-radius: 8px 8px 3px 3px; background: linear-gradient(var(--accent), rgb(var(--accent-rgb) / 0.45)); }
  .bar.zero { background: rgb(255 255 255 / 0.08); }
  .val { font-size: 11.5px; color: var(--text-3); min-height: 14px; }
  .lbl { font-size: 12px; color: var(--text-2); font-weight: 600; }

  .facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--s3); }
  .fact { padding: 18px 20px; border-radius: 22px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .fact strong { font-size: 22px; font-weight: 800; letter-spacing: -0.01em; }
  .fact p { margin: 0; color: var(--text-3); font-size: 13px; }
  .fact.vibe { grid-column: span 2; background: linear-gradient(135deg, rgb(var(--accent-rgb) / 0.28), rgb(var(--accent-rgb) / 0.04)); }
  .fact.vibe strong { font-size: 34px; color: var(--accent); }
  .fact.album { flex-direction: row; align-items: center; gap: 14px; }
  .fact.album img { width: 64px; height: 64px; border-radius: 12px; object-fit: cover; flex: none; }
  .fact.album div { display: flex; flex-direction: column; gap: 4px; min-width: 0; }

  .cards { display: grid; grid-template-columns: repeat(4, minmax(0, 200px)); gap: var(--s3); }
  .thumb { display: flex; flex-direction: column; gap: 8px; align-items: center; border-radius: 18px; padding: 6px; }
  .thumb img { width: 100%; aspect-ratio: 9 / 16; border-radius: 14px; object-fit: cover; box-shadow: 0 16px 40px -18px rgb(0 0 0 / 0.8); transition: transform 300ms var(--ease-spring); }
  .thumb:hover img { transform: translateY(-3px); }
  .thumb.sel { background: rgb(var(--accent-rgb) / 0.18); box-shadow: inset 0 0 0 2px var(--accent); }
  .thumb span { font-size: 12.5px; font-weight: 650; color: var(--text-2); }
  .thumb.skeleton { aspect-ratio: 9 / 16; }
  .note { margin: 12px 0 0; font-size: 12px; color: var(--text-3); }
  .empty { display: grid; justify-items: center; gap: 12px; padding: 60px 24px; color: var(--text-3); border-radius: 22px; text-align: center; }
  .empty p { margin: 0; max-width: 420px; }
  .tile.skeleton { min-height: 120px; }

  @container (max-width: 1100px) { .tiles { grid-template-columns: repeat(3, 1fr); } .tile.big { grid-column: span 3; } }
  @container (max-width: 1000px) { .two { grid-template-columns: 1fr; } .cards { grid-template-columns: repeat(2, minmax(0, 200px)); } }
  @container (max-width: 640px) { .tiles { grid-template-columns: 1fr 1fr; } .tile.big { grid-column: span 2; } .fact.vibe { grid-column: auto; } }
</style>
