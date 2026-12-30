<script>
  // Riddim Wrapped on the phone: this week or this year, from the computer's
  // history, with cards to share straight to Stories or a chat.
  import Icon from '../../components/Icon.svelte';
  import Cover from '../components/Cover.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { S, request, getBase, withToken, playList, openPairing, showToast, openArtist, backDetail } from '../lib/app.svelte.js';
  import { art } from '../../lib/format.js';
  import { CARD_KINDS, renderCard, canvasBlob, cardFileName, bitmapFrom, changeLine, hourLabel, plays } from '../../lib/wrapped/cards.js';

  let period = $state('week');
  let offset = $state(0);
  let data = $state(null);
  let status = $state('loading');   // loading | ready | error
  let cards = $state([]);
  let index = $state(0);
  let making = $state(false);
  let loadId = 0;
  const fmt = new Intl.NumberFormat('en-GB');

  function close() { if (S.drawer === 'wrapped') S.drawer = null; else backDetail(); }

  async function load() {
    const id = ++loadId;
    if (!S.token) { status = 'unpaired'; return; }
    status = 'loading';
    try {
      const next = await request(`/api/stats/wrapped?period=${period}&offset=${offset}`);
      if (id !== loadId) return;
      data = next; status = 'ready';
      makeCards(next, id);
    } catch { if (id === loadId) status = 'error'; }
  }
  $effect(() => { period; offset; S.token; load(); });

  function setPeriod(p) { if (p !== period) { period = p; offset = 0; } }

  async function loadImage(url) {
    const res = await fetch(`${getBase()}/api/stats/wrapped/art?u=${encodeURIComponent(art(url, 600))}`, withToken({ cache: 'force-cache' }));
    return bitmapFrom(res);
  }

  async function makeCards(d, id) {
    for (const c of cards) URL.revokeObjectURL(c.url);
    cards = []; index = 0;
    if (!d || d.empty) return;
    making = true;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#5CC8FF';
    const made = [];
    for (const kind of CARD_KINDS) {
      try {
        const canvas = await renderCard(kind.id, d, { loadImage, accent });
        const blob = await canvasBlob(canvas);
        if (id !== loadId) return;
        made.push({ ...kind, blob, url: URL.createObjectURL(blob) });
        cards = [...made];
      } catch { /* skip a card that fails to draw */ }
    }
    making = false;
  }

  function onScroll(event) {
    const el = event.currentTarget;
    const w = el.firstElementChild?.getBoundingClientRect().width || 1;
    index = Math.max(0, Math.min(cards.length - 1, Math.round(el.scrollLeft / (w + 12))));
  }

  async function share() {
    const card = cards[index];
    if (!card || !data) return;
    const file = new File([card.blob], cardFileName(data, card.id), { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My Riddim Wrapped' }); } catch { /* cancelled */ }
      return;
    }
    save();
  }

  function save() {
    const card = cards[index];
    if (!card || !data) return;
    const a = document.createElement('a');
    a.href = card.url;
    a.download = cardFileName(data, card.id);
    document.body.append(a); a.click(); a.remove();
    showToast('Card saved.');
  }

  const songs = $derived(data?.topSongs || []);
  const change = $derived(data ? changeLine(data) : '');
</script>

<section class="page">
  <header class="top">
    <button class="round" onclick={close} aria-label="Close Wrapped"><Icon name="close" size={20} /></button>
    <div class="seg" role="tablist" aria-label="Period">
      <button role="tab" aria-selected={period === 'week'} class:sel={period === 'week'} onclick={() => setPeriod('week')}>Week</button>
      <button role="tab" aria-selected={period === 'year'} class:sel={period === 'year'} onclick={() => setPeriod('year')}>Year</button>
    </div>
    <span class="nav">
      <button class="round" aria-label="Earlier" disabled={!data?.hasPrevious || status !== 'ready'} onclick={() => offset++}><Icon name="back" size={18} /></button>
      <button class="round" aria-label="Later" disabled={!offset} onclick={() => (offset = Math.max(0, offset - 1))}><Icon name="forward" size={18} /></button>
    </span>
  </header>

  <div class="m-scroll body">
    <div class="head">
      <small><Icon name="wrapped" size={12} /> Riddim Wrapped</small>
      <h1>{data?.title || (period === 'week' ? 'This week' : 'This year')}</h1>
      {#if data && status === 'ready'}<p>{period === 'week' ? data.label : offset === 0 ? `1 January to today` : data.label}</p>{/if}
    </div>

    {#if status === 'unpaired'}
      <p class="empty">Pair this phone with Riddim on your computer to see your Wrapped.<br /><button class="pill accent" onclick={openPairing}>Pair this phone</button></p>
    {:else if status === 'error'}
      <p class="empty">Couldn’t load your Wrapped.<br />The player did not answer in time.<br /><button class="pill" onclick={load}>Try again</button></p>
    {:else if status === 'loading' && !data}
      <Skeleton rows={6} />
    {:else if data?.empty}
      <p class="empty">{offset === 0 ? `Nothing played yet this ${period}. Your Wrapped fills in as you listen.` : `Nothing played that ${period}.`}
        {#if data.hasPrevious}<br /><button class="pill" onclick={() => offset++}>See the {period} before</button>{/if}</p>
    {:else if data}
      <div class="hero glass" class:dim={status === 'loading'}>
        <strong class="tnum">{fmt.format(data.totals.minutes)}</strong>
        <span>minutes listened</span>
        {#if change}<small class:up={data.change.percent > 0}>{change}</small>{/if}
      </div>
      <div class="stats">
        <div class="glass"><strong class="tnum">{fmt.format(data.totals.plays)}</strong><span>plays</span></div>
        <div class="glass"><strong class="tnum">{fmt.format(data.totals.songs)}</strong><span>songs</span></div>
        <div class="glass"><strong class="tnum">{fmt.format(data.totals.artists)}</strong><span>artists</span></div>
      </div>

      {#if cards.length || making}
        <h2 class="section-title">Share</h2>
        <div class="cards" onscroll={onScroll}>
          {#each cards as c (c.id)}<img src={c.url} alt="{c.label} share card" />{/each}
          {#if making}{#each CARD_KINDS.slice(cards.length) as k (k.id)}<div class="ph skeleton"></div>{/each}{/if}
        </div>
        {#if cards.length}
          <div class="dots" aria-hidden="true">{#each cards as c, i (c.id)}<span class:on={i === index}></span>{/each}</div>
          <div class="acts">
            <button class="pill accent" onclick={share}><Icon name="share" size={17} />Share {cards[index]?.label.toLowerCase()}</button>
            <button class="round" onclick={save} aria-label="Save card"><Icon name="download" size={19} /></button>
          </div>
        {/if}
      {/if}

      <h2 class="section-title">Top artists</h2>
      {#each data.topArtists as a, i (a.artist)}
        <button class="row linkrow" onclick={() => openArtist({ name: a.artist, thumbnail: a.thumbnail })} title="Go to {a.artist}"><span class="rank" class:first={i === 0}>{i + 1}</span><Cover src={a.thumbnail} size={48} radius={24} />
          <span class="copy"><strong class="ellipsis">{a.artist}</strong><small class="ellipsis">{plays(a.plays)} · {fmt.format(Math.round(a.seconds / 60))} min</small></span></button>
      {/each}

      <h2 class="section-title">Top songs</h2>
      {#each songs as t, i (t.videoId)}
        <div class="row">
          <button class="row-play" onclick={() => playList(songs, i)} aria-label="Play {t.title}"><span class="rank" class:first={i === 0}>{i + 1}</span><Cover src={t.thumbnail} size={48} /><span class="copy"><strong class="ellipsis">{t.title}</strong></span></button>
          {#if t.artist}<button class="artist-link ellipsis" onclick={() => openArtist({ id: t.artistId, name: t.artist, thumbnail: t.thumbnail })} title="Go to {t.artist}">{t.artist} · {plays(t.plays)}</button>{/if}
        </div>
      {/each}

      <div class="facts">
        {#if data.vibe}<div class="fact vibe glass"><span>Your vibe</span><strong>{data.vibe.name}</strong><small>{data.vibe.line}</small></div>{/if}
        {#if data.peakDay}<div class="fact glass"><span>Biggest day</span><strong>{data.peakDay.weekday}</strong><small>{fmt.format(data.peakDay.minutes)} min</small></div>{/if}
        {#if data.peakHour}<div class="fact glass"><span>Favourite hour</span><strong>{hourLabel(data.peakHour.hour)}</strong><small>{plays(data.peakHour.plays)}</small></div>{/if}
        {#if data.streak > 1}<div class="fact glass"><span>Streak</span><strong>{data.streak} days</strong><small>in a row</small></div>{/if}
        {#if data.totals.newArtists}<div class="fact glass"><span>New to you</span><strong>{data.totals.newArtists}</strong><small class="ellipsis">{data.newArtists.join(', ')}</small></div>{/if}
      </div>
    {/if}
  </div>
</section>

<style>
  .page { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; background: rgb(5 5 6 / 0.6); backdrop-filter: blur(30px); -webkit-backdrop-filter: blur(30px); animation: push-in var(--t-page) var(--ease-out); }
  @keyframes push-in { from { opacity: 0; transform: translateX(24px); } }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: calc(var(--safe-top) + 6px) var(--m-pad) 0; }
  .nav { display: flex; gap: 6px; }
  .round:disabled { opacity: 0.3; }
  .seg { display: flex; padding: 3px; border-radius: var(--r-pill); background: rgb(255 255 255 / 0.07); }
  .seg button { height: 32px; padding: 0 16px; border-radius: var(--r-pill); font-size: 14px; font-weight: 650; color: var(--text-2); }
  .seg button.sel { background: var(--text-1); color: #050506; }
  .body { flex: 1; min-height: 0; padding: 0 var(--m-pad) 32px; }
  .head { padding: 14px 0 12px; }
  .head small { display: inline-flex; align-items: center; gap: 5px; color: var(--accent); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
  h1 { font-size: 34px; font-weight: 800; letter-spacing: -0.035em; font-variation-settings: var(--display); margin-top: 4px; }
  .head p { color: var(--text-3); font-size: 14px; margin-top: 2px; }
  .hero { display: grid; gap: 2px; padding: 18px 20px; border-radius: 24px; background: linear-gradient(135deg, rgb(var(--accent-rgb) / 0.32), rgb(var(--accent-rgb) / 0.05)); }
  .hero.dim { opacity: 0.6; }
  .hero strong { font-size: 56px; font-weight: 850; letter-spacing: -0.04em; line-height: 1; }
  .hero span { color: var(--text-2); font-size: 15px; font-weight: 600; }
  .hero small { color: var(--text-3); font-size: 13px; font-weight: 600; }
  .hero small.up { color: var(--accent); }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
  .stats div { display: grid; padding: 12px 14px; border-radius: 18px; }
  .stats strong { font-size: 24px; font-weight: 800; }
  .stats span { color: var(--text-3); font-size: 12.5px; }
  .cards { display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; margin: 0 calc(var(--m-pad) * -1); padding: 0 var(--m-pad) 4px; scrollbar-width: none; scroll-padding: 0 var(--m-pad); }
  .cards::-webkit-scrollbar { display: none; }
  .cards img, .cards .ph { flex: none; width: 62vw; max-width: 280px; aspect-ratio: 9 / 16; border-radius: 18px; scroll-snap-align: start; object-fit: cover; box-shadow: 0 20px 40px -20px rgb(0 0 0 / 0.9); }
  .dots { display: flex; justify-content: center; gap: 6px; margin: 10px 0 4px; }
  .dots span { width: 6px; height: 6px; border-radius: 50%; background: rgb(255 255 255 / 0.25); }
  .dots span.on { background: var(--accent); }
  .acts { display: flex; justify-content: center; align-items: center; gap: 10px; margin-top: 6px; }
  .row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 62px; text-align: left; }
  .rank { width: 18px; text-align: center; font-weight: 800; color: var(--text-3); font-size: 15px; flex: none; }
  .rank.first { color: var(--accent); }
  .copy { min-width: 0; display: grid; gap: 2px; }
  .copy strong { font-size: 15px; font-weight: 600; }
  .copy small { color: var(--text-3); font-size: 13px; }
  .linkrow { color: inherit; }
  .linkrow:hover strong { color: var(--accent); }
  .row-play { flex: 1 1 100%; display: flex; align-items: center; gap: 12px; min-width: 0; text-align: left; color: inherit; }
  .row .artist-link { display: block; margin: -20px 0 0 78px; padding: 0 0 4px; border: 0; background: none; color: var(--text-3); font-size: 13px; text-align: left; max-width: calc(100% - 90px); }
  .row .artist-link:hover { color: var(--accent); text-decoration: underline; }
  .facts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 18px; }
  .fact { display: grid; gap: 2px; padding: 14px 16px; border-radius: 20px; min-width: 0; }
  .fact span { color: var(--text-3); font-size: 12.5px; font-weight: 600; }
  .fact strong { font-size: 22px; font-weight: 800; }
  .fact small { color: var(--text-3); font-size: 12.5px; }
  .fact.vibe { grid-column: span 2; background: linear-gradient(135deg, rgb(var(--accent-rgb) / 0.28), rgb(var(--accent-rgb) / 0.04)); }
  .fact.vibe strong { font-size: 30px; color: var(--accent); }
</style>
