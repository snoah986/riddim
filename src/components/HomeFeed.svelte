<script>
  // The endless part of Home: as the bottom comes into view, the next page of
  // GET /api/home/feed adds a few more shelves (YouTube Music shelves, mixes,
  // "Because you listen to", genre shelves, older history).
  import { onMount } from 'svelte';
  import Shelf from './Shelf.svelte';
  import MediaCard from './MediaCard.svelte';
  import MixCard from './MixCard.svelte';
  import Icon from './Icon.svelte';
  import { api } from '../lib/api.js';
  import { toTrack } from '../lib/format.js';
  import { appendSections } from '../lib/mixes.js';
  import { playMixCard } from '../lib/playMix.js';
  import { player, current, playQueue } from '../lib/stores/player.svelte.js';
  import { toast } from '../lib/stores/ui.svelte.js';
  import { openPlaylist, openAlbum, openArtist } from '../lib/nav.js';
  import { trackMenu } from '../lib/menus.js';

  let { skipTitles = [], resetKey = '' } = $props();

  let sections = $state([]);
  let page = $state(0);
  let hasMore = $state(true);
  let loading = $state(false);
  let failed = $state(false);
  let busyMix = $state(null);
  let sentinel = $state();
  let visible = false;
  let waitUntil = 0;
  let ctl;

  const shown = $derived(sections.filter((s) => !(s.source === 'youtube' && skipTitles.includes(s.title))));

  // Start over when the account changes (guest <-> signed in).
  let lastKey = null;
  $effect(() => {
    if (resetKey === lastKey) return;
    lastKey = resetKey;
    ctl?.abort();
    sections = []; page = 0; hasMore = true; failed = false; loading = false;
    queueMicrotask(() => { if (visible) loadMore(); });
  });

  async function loadMore() {
    if (loading || !hasMore || failed || Date.now() < waitUntil) return;
    loading = true;
    ctl = new AbortController();
    const signal = ctl.signal;
    try {
      const res = await api.homeFeed(page, signal);
      sections = appendSections(sections, (res?.sections || []).map(normalize));
      hasMore = !!res?.has_more;
      page += 1;
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (err?.status === 429) {
        const wait = Math.min(15, Number(err.body?.retry_after) || 5);
        waitUntil = Date.now() + wait * 1000;
        setTimeout(() => { if (visible) loadMore(); }, wait * 1000 + 50);
        return;
      }
      failed = true;
    } finally {
      if (!signal.aborted) loading = false;
    }
    // Still looking at the bottom (a tall screen, or short sections)? Keep going.
    if (visible && hasMore) requestAnimationFrame(() => loadMore());
  }

  function retry() { failed = false; loadMore(); }
  async function refresh() {
    sections = []; page = 0; hasMore = true; failed = false;
    loadMore();
  }

  onMount(() => {
    if (!sentinel || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible) loadMore();
    }, { rootMargin: '0px 0px 1400px 0px' });
    io.observe(sentinel);
    return () => { io.disconnect(); ctl?.abort(); };
  });

  // Each section's items get a uniform card shape.
  function normalize(section) {
    if (section.kind === 'tracks') {
      const seen = new Set();
      const tracks = (section.items || []).map(toTrack).filter((t) => t && !seen.has(t.videoId) && seen.add(t.videoId));
      return { ...section, items: tracks };
    }
    if (section.kind === 'cards') {
      const items = (section.items || []).map(feedCard).filter(Boolean);
      return { ...section, items, songs: items.filter((x) => x.kind === 'song').map((x) => x.track) };
    }
    return section;
  }

  function feedCard(item) {
    if (!item?.id || !item.title) return null;
    if (item.type === 'song') {
      const t = toTrack(item);
      return t ? { kind: 'song', id: t.videoId, title: t.title, subtitle: t.artist, image: t.thumbnail, track: t } : null;
    }
    if (['album', 'playlist', 'artist'].includes(item.type)) {
      return { kind: item.type, id: item.id, title: item.title, subtitle: item.subtitle || (item.type[0].toUpperCase() + item.type.slice(1)), image: item.thumbnail };
    }
    return null;
  }

  async function playMix(card) {
    if (busyMix) return;
    busyMix = card.id;
    await playMixCard(card);
    busyMix = null;
  }

  async function playPlaylist(id) {
    try {
      const res = await api.playlist(id);
      const seen = new Set();
      const tracks = (res?.tracks || []).map(toTrack).filter((t) => t && !seen.has(t.videoId) && seen.add(t.videoId));
      if (!tracks.length) { toast('That playlist has no songs yet.'); return; }
      playQueue(tracks, 0);
    } catch (err) { toast(err?.message || 'Couldn’t play that playlist.'); }
  }

  function playSong(list, track) {
    const i = list.findIndex((t) => t.videoId === track.videoId);
    playQueue(list, Math.max(0, i));
  }
  const isPlaying = (t) => current()?.videoId === t.videoId && player.playing;
</script>

{#each shown as section (section.id)}
  <div class="feed-item">
    {#if section.kind === 'mixes'}
      <Shelf title={section.title}>
        {#each section.items as card (card.id)}
          <MixCard {card} busy={busyMix === card.id} onplay={() => playMix(card)} />
        {/each}
      </Shelf>
    {:else if section.kind === 'tracks'}
      <Shelf title={section.title}>
        {#each section.items as t (t.videoId)}
          <MediaCard title={t.title} subtitle={t.artist} image={t.thumbnail} playing={isPlaying(t)} onartist={() => openArtist({ id: t.artistId, name: t.artist })}
            onopen={() => playSong(section.items, t)} onplay={() => playSong(section.items, t)}
            track={t} menu={() => trackMenu(t)} />
        {/each}
      </Shelf>
    {:else if section.kind === 'cards'}
      <Shelf title={section.title}>
        {#each section.items as item (item.kind + ':' + item.id)}
          {#if item.kind === 'song'}
            <MediaCard title={item.title} subtitle={item.subtitle} image={item.image} playing={isPlaying(item.track)} onartist={item.track?.artist ? () => openArtist({ id: item.track.artistId, name: item.track.artist }) : null}
              onopen={() => playSong(section.songs, item.track)} onplay={() => playSong(section.songs, item.track)}
              track={item.track} menu={() => trackMenu(item.track)} />
          {:else if item.kind === 'album'}
            <MediaCard title={item.title} subtitle={item.subtitle} image={item.image}
              onopen={() => openAlbum({ id: item.id, title: item.title, artist: item.subtitle })}
              menu={() => [{ label: 'Open album', icon: 'album', run: () => openAlbum({ id: item.id, title: item.title, artist: item.subtitle }) }]} />
          {:else if item.kind === 'playlist'}
            <MediaCard title={item.title} subtitle={item.subtitle} image={item.image}
              onopen={() => openPlaylist(item.id)} onplay={() => playPlaylist(item.id)}
              menu={() => [
                { label: 'Open', icon: 'play', run: () => openPlaylist(item.id) },
                { label: 'Play', icon: 'play', run: () => playPlaylist(item.id) },
              ]} />
          {:else if item.kind === 'artist'}
            <MediaCard round title={item.title} subtitle="Artist" image={item.image}
              onopen={() => openArtist({ id: item.id, name: item.title })}
              menu={() => [{ label: 'Open artist', icon: 'user', run: () => openArtist({ id: item.id, name: item.title }) }]} />
          {/if}
        {/each}
      </Shelf>
    {/if}
  </div>
{/each}

<div class="tail" bind:this={sentinel}>
  {#if loading}
    <Shelf title=" " loading />
  {:else if failed}
    <div class="end glass">
      <span>Couldn’t load more of your feed.</span>
      <button class="btn-pill btn-glass" onclick={retry}><Icon name="repeat" size={16} />Try again</button>
    </div>
  {:else if !hasMore && sections.length}
    <div class="end glass">
      <span>You’ve reached the end of your feed for now.</span>
      <button class="btn-pill btn-glass" onclick={refresh}><Icon name="repeat" size={16} />Refresh</button>
    </div>
  {/if}
</div>

<style>
  .feed-item { animation: rise 420ms var(--ease-spring) both; min-width: 0; }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
  .tail { min-height: 40px; display: grid; }
  .end { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); padding: var(--s4) var(--s6); border-radius: 20px; color: var(--text-2); flex-wrap: wrap; }
</style>
