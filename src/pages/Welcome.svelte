<script>
  import Icon from '../components/Icon.svelte';
  import { session, startConnect, cancelConnect, skipSignIn } from '../lib/stores/session.svelte.js';
  import { toast } from '../lib/stores/ui.svelte.js';

  const steps = [
    'Opening Chrome',
    'Sign in to YouTube in the Chrome window',
    'Checking your account',
    'Bringing in your playlists and likes',
  ];
  const c = $derived(session.connect);
</script>

<div class="welcome" data-tauri-drag-region>
  <div class="blobs" aria-hidden="true"><i></i><i></i><i></i><i></i></div>

  <section class="card glass" class:done={c.step === 5} aria-live="polite">
    <header>
      <div class="brand"><img src="/riddim-mark.svg" alt="" width="34" height="34" /><span class="display">Riddim</span></div>
      <button class="icon-btn" aria-label="Settings" onclick={() => toast('Settings arrive in Stage 4')}><Icon name="settings" /></button>
    </header>

    {#if c.step === 5}
      <div class="hello">
        <div class="avatar">
          {#if session.account?.photo}<img src={session.account.photo} alt="" referrerpolicy="no-referrer" />{:else}<Icon name="user" size={30} />{/if}
        </div>
        <h1 class="display">Welcome back{c.welcomeName ? `, ${c.welcomeName.split(' ')[0]}` : ''}</h1>
      </div>
    {:else if c.active}
      <h1 class="display">Connecting…</h1>
      <ol class="steps">
        {#each steps as label, i}
          {@const n = i + 1}
          <li class:now={c.step === n} class:ok={c.step > n}>
            <span class="mark">{#if c.step > n}<Icon name="check" size={14} stroke={2.4} />{:else if c.step === n}<span class="spin"></span>{/if}</span>
            <span>{label}</span>
          </li>
        {/each}
      </ol>
      {#if c.step === 2}<p class="hint">Already signed in to YouTube there? Just wait a moment.</p>{/if}
      <div class="actions"><button class="btn-pill btn-glass" onclick={cancelConnect}>Cancel</button></div>
    {:else}
      <h1 class="display">Let’s get your music in here</h1>
      <p class="lede">One button. Chrome opens, you sign in to YouTube if you are not already, and your home feed, playlists, likes and lyrics appear here. Nothing to copy, nothing to paste.</p>
      {#if c.error}<p class="error" role="alert">{c.error}</p>{/if}
      <div class="actions">
        <button class="btn-pill btn-accent big" onclick={startConnect}>{c.error ? 'Try again' : 'Connect with Chrome'}</button>
        <button class="skip" onclick={skipSignIn}>{c.error ? 'Continue without signing in' : 'Skip for now'}</button>
      </div>
    {/if}

    <footer>Chrome or Edge · everything stays on this computer · <button onclick={() => toast('Settings arrive in Stage 4')}>Settings</button></footer>
  </section>
</div>

<style>
  .welcome {
    position: fixed; inset: 0; z-index: 50;
    display: grid; place-items: center;
    background: var(--bg);
    overflow: hidden;
    /* the welcome screen always uses the ice-blue fallback */
    --accent: var(--accent-fallback); --accent-rgb: 92 200 255; --accent-ink: #04131c;
  }
  .blobs { position: absolute; inset: -20%; filter: blur(90px) saturate(1.2); opacity: 0.75; }
  .blobs i { position: absolute; width: 46vmax; height: 46vmax; border-radius: 50%; mix-blend-mode: screen; animation: drift 38s ease-in-out infinite alternate; }
  .blobs i:nth-child(1) { background: #1f5f8c; left: 5%; top: 10%; }
  .blobs i:nth-child(2) { background: #6a2a6f; right: 0%; top: 0%; animation-duration: 46s; animation-delay: -12s; }
  .blobs i:nth-child(3) { background: #8a4a1d; left: 25%; bottom: -5%; animation-duration: 52s; animation-delay: -20s; }
  .blobs i:nth-child(4) { background: #1d6b5a; right: 15%; bottom: 5%; animation-duration: 41s; animation-delay: -7s; }
  @keyframes drift {
    0% { transform: translate(0, 0) scale(1); }
    50% { transform: translate(6vmax, -4vmax) scale(1.12); }
    100% { transform: translate(-5vmax, 5vmax) scale(0.94); }
  }
  @media (prefers-reduced-motion: reduce) { .blobs i { animation: none; } }

  .card {
    position: relative;
    width: min(560px, calc(100vw - 48px));
    padding: var(--s8);
    border-radius: 32px;
    background-color: rgb(12 12 14 / 0.55);
    box-shadow: 0 40px 120px -20px rgb(0 0 0 / 0.7);
    display: grid; gap: var(--s5);
    animation: rise 700ms var(--ease-spring) both;
  }
  .card.done { animation: dissolve 1200ms var(--ease-out) both; }
  @keyframes rise { from { opacity: 0; transform: translateY(16px) scale(0.98); } }
  @keyframes dissolve { 70% { opacity: 1; transform: none; filter: none; } 100% { opacity: 0; transform: scale(1.03); filter: blur(8px); } }
  header { display: flex; justify-content: space-between; align-items: center; }
  .brand { display: flex; align-items: center; gap: var(--s3); }
  .brand span { font-size: 22px; }
  h1 { margin: var(--s4) 0 0; font-size: clamp(34px, 3.4vw, 46px); }
  .lede { margin: 0; color: var(--text-2); font-size: 16px; line-height: 1.55; }
  .error { margin: 0; padding: var(--s3) var(--s4); border-radius: 14px; background: rgb(255 107 107 / 0.12); color: #ffb3b3; font-size: 14px; }
  .actions { display: flex; align-items: center; gap: var(--s5); margin-top: var(--s2); }
  .big { height: 52px; padding: 0 var(--s8); font-size: 16px; }
  .skip { color: var(--text-2); font-weight: 550; }
  .skip:hover { color: var(--text-1); text-decoration: underline; text-underline-offset: 3px; }
  footer { color: var(--text-3); font-size: 12.5px; padding-top: var(--s2); }
  footer button { color: var(--text-2); font-size: inherit; }
  footer button:hover { color: var(--text-1); }

  .steps { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s3); }
  .steps li { display: flex; align-items: center; gap: var(--s3); color: var(--text-3); transition: color var(--t-fast); }
  .steps li.now { color: var(--text-1); font-weight: 600; }
  .steps li.ok { color: var(--text-2); }
  .mark { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; border: 1.5px solid rgb(255 255 255 / 0.18); flex: none; }
  .ok .mark { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .now .mark { border-color: transparent; }
  .spin { width: 22px; height: 22px; border-radius: 50%; border: 2px solid rgb(255 255 255 / 0.15); border-top-color: var(--accent); animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .hint { margin: 0; color: var(--text-3); font-size: 13.5px; }

  .hello { display: grid; justify-items: start; gap: var(--s4); padding: var(--s4) 0; }
  .avatar { width: 72px; height: 72px; border-radius: 50%; overflow: hidden; display: grid; place-items: center; background: rgb(var(--accent-rgb) / 0.2); box-shadow: 0 0 0 4px rgb(var(--accent-rgb) / 0.25); }
  .avatar img { width: 100%; height: 100%; object-fit: cover; }
</style>
