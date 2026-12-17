<script>
  import Icon from '../components/Icon.svelte';
  import { session, showWelcome } from '../lib/stores/session.svelte.js';
  import { current, togglePlay, player } from '../lib/stores/player.svelte.js';
  import { greeting, art } from '../lib/format.js';

  // Stage 1 Home: greeting + hero only. The shelves (Quick picks, Recently
  // played, Mixes, Forgotten favourites, …) arrive in Stage 2.
  let now = $state(new Date());
  $effect(() => { const t = setInterval(() => (now = new Date()), 60000); return () => clearInterval(t); });
  const hello = $derived(greeting(session.account?.name, now));
  const track = $derived(current());

  function focusSearch() { document.querySelector('[data-search-input]')?.focus(); }
</script>

<div class="page">
  <p class="greet">{hello}</p>

  {#if !session.authenticated}
    <section class="hero glass">
      <div>
        <h1 class="display">Connect YouTube</h1>
        <p>Bring in your home feed, playlists, likes and lyrics. Your saved songs play either way.</p>
      </div>
      <button class="btn-pill btn-accent" onclick={showWelcome}>Connect with Chrome</button>
    </section>
  {:else if track}
    <section class="hero glass playing">
      <img src={art(track.thumbnail, 544)} alt="" />
      <div class="meta">
        <span class="kind">{player.playing ? 'Playing now' : 'Continue where you left off'}</span>
        <h1 class="display ellipsis">{track.title}</h1>
        <p class="ellipsis">{track.artist}</p>
      </div>
      <button class="bigplay" onclick={togglePlay} aria-label={player.playing ? 'Pause' : 'Play'}>
        <Icon name={player.playing ? 'pause' : 'play'} size={26} />
      </button>
    </section>
  {:else}
    <section class="hero glass">
      <div>
        <h1 class="display">Search for something to start</h1>
        <p>Press <kbd>Ctrl K</kbd> or <kbd>/</kbd> and start typing.</p>
      </div>
      <button class="btn-pill btn-accent" onclick={focusSearch}><Icon name="search" size={18} />Search</button>
    </section>
  {/if}

  <p class="soon">Your shelves (Quick picks, Recently played, Mixes, Forgotten favourites and more) arrive in Stage 2.</p>
</div>

<style>
  .page { padding: var(--s6) var(--s8) var(--s12); display: grid; gap: var(--s5); align-content: start; }
  .greet { margin: var(--s4) 0 0; font-size: var(--fs-h2); font-weight: 650; font-variation-settings: var(--display); letter-spacing: -0.02em; }
  .hero {
    position: relative;
    display: flex; align-items: center; justify-content: space-between; gap: var(--s8);
    padding: var(--s10);
    border-radius: 28px;
    min-height: 260px;
    background-color: rgb(255 255 255 / 0.04);
    animation: rise 520ms var(--ease-spring) both;
  }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
  .hero h1 { margin: 0 0 var(--s3); font-size: clamp(36px, 3.6vw, 64px); }
  .hero p { margin: 0; color: var(--text-2); font-size: 16px; max-width: 52ch; }
  .hero.playing { justify-content: flex-start; }
  .hero.playing img { width: 200px; height: 200px; border-radius: 22px; object-fit: cover; box-shadow: 0 24px 60px rgb(0 0 0 / 0.55); flex: none; }
  .meta { display: grid; min-width: 0; gap: var(--s1); flex: 1; }
  .kind { font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-3); font-weight: 650; }
  .bigplay {
    width: 72px; height: 72px; border-radius: 50%; flex: none;
    display: grid; place-items: center;
    background: var(--accent); color: var(--accent-ink);
    box-shadow: 0 14px 40px rgb(var(--accent-rgb) / 0.35);
    transition: transform var(--t-page) var(--ease-spring);
  }
  .bigplay:hover { transform: scale(1.06); }
  .bigplay:active { transform: scale(0.95); }
  kbd { font: 600 12px var(--font); padding: 2px 7px; border-radius: 7px; border: 1px solid var(--glass-line); color: var(--text-1); }
  .soon { color: var(--text-3); font-size: 13.5px; }
</style>
