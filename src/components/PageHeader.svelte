<script>
  // Full-bleed artwork header for album, playlist and artist pages. A sticky
  // mini-header follows it once the artwork scrolls away.
  import Icon from './Icon.svelte';
  import { art } from '../lib/format.js';

  let {
    image = null, title = '', kind = '', meta = [], round = false, fallbackIcon = 'album',
    children, mini = undefined,
  } = $props();
</script>

<header class="head">
  <div class="bg" style:background-image={image ? `url(${art(image, 640)})` : null}></div>
  <div class="shade"></div>
  <div class="content">
    <div class="cover" class:round>
      {#if image}
        <img src={art(image, 544)} alt="" draggable="false" />
      {:else}
        <span class="ph"><Icon name={fallbackIcon} size={48} /></span>
      {/if}
    </div>
    <div class="info">
      <span class="kind">{kind}</span>
      <h1 class="display">{title}</h1>
      {#if meta?.length}
        <p class="meta">
          {#each meta as m, i (i)}{#if m}{#if i}<span class="dot">·</span>{/if}<span class="ellipsis">{m}</span>{/if}{/each}
        </p>
      {/if}
      <div class="actions">{@render children?.()}</div>
    </div>
  </div>
</header>

<div class="mini">
  <div class="mini-art" class:round>
    {#if image}<img src={art(image, 96)} alt="" />{:else}<Icon name={fallbackIcon} size={18} />{/if}
  </div>
  <div class="mini-text">
    <span class="mini-title ellipsis">{title}</span>
    <span class="mini-kind ellipsis">{kind}</span>
  </div>
  <div class="mini-actions">{@render mini?.()}</div>
</div>

<style>
  .head {
    position: relative;
    min-height: clamp(290px, 46vh, 440px);
    margin: 0 calc(var(--s8) * -1);
    padding: var(--s8) var(--s8) var(--s6);
    display: flex; align-items: flex-end;
    overflow: hidden;
  }
  .bg {
    position: absolute; inset: 0;
    background-color: #101013;
    background-size: cover; background-position: center;
    filter: blur(6px) saturate(1.15) brightness(0.55);
    transform: scale(1.08);
  }
  .shade {
    position: absolute; inset: 0;
    background:
      linear-gradient(to bottom, rgb(5 5 6 / 0.1) 0%, rgb(5 5 6 / 0.28) 42%, rgb(5 5 6 / 0.85) 82%, var(--bg) 100%),
      linear-gradient(to right, rgb(5 5 6 / 0.55), transparent 75%);
  }
  .content {
    position: relative; z-index: 1;
    display: flex; align-items: flex-end; gap: var(--s8);
    min-width: 0; width: 100%;
    animation: rise 420ms var(--ease-spring) both;
  }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
  .cover {
    flex: none;
    width: clamp(140px, 15vw, 208px); aspect-ratio: 1;
    border-radius: 22px; overflow: hidden;
    background: rgb(255 255 255 / 0.08);
    border: 1px solid rgb(255 255 255 / 0.16);
    box-shadow: 0 26px 60px rgb(0 0 0 / 0.6);
    display: grid; place-items: center;
  }
  .cover.round { border-radius: 50%; }
  .cover img { width: 100%; height: 100%; object-fit: cover; }
  .ph { color: var(--text-3); }
  .info { display: grid; gap: var(--s2); min-width: 0; padding-bottom: var(--s1); }
  .kind {
    font-size: var(--fs-caption); font-weight: 650;
    text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-2);
  }
  h1 {
    margin: 0;
    font-size: clamp(32px, 4.2vw, 74px);
    overflow-wrap: anywhere;
    display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
  }
  .meta {
    margin: 0; display: flex; align-items: center; gap: var(--s2);
    color: var(--text-2); font-size: 14px; min-width: 0; flex-wrap: wrap;
  }
  .dot { color: var(--text-3); }
  .actions { display: flex; align-items: center; gap: var(--s3); margin-top: var(--s3); flex-wrap: wrap; }

  .mini {
    position: sticky; top: 0; z-index: 12;
    margin: 0 calc(var(--s8) * -1);
    padding: var(--s2) var(--s8);
    display: flex; align-items: center; gap: var(--s3);
    background: rgb(10 10 12 / 0.72);
    border-bottom: 1px solid var(--glass-line);
    backdrop-filter: blur(22px) saturate(1.3);
    -webkit-backdrop-filter: blur(22px) saturate(1.3);
  }
  .mini-art {
    flex: none; width: 38px; height: 38px; border-radius: 10px; overflow: hidden;
    background: rgb(255 255 255 / 0.07); display: grid; place-items: center; color: var(--text-3);
  }
  .mini-art.round { border-radius: 50%; }
  .mini-art img { width: 100%; height: 100%; object-fit: cover; }
  .mini-text { display: grid; min-width: 0; flex: 1; }
  .mini-title { font-weight: 650; font-size: 14.5px; }
  .mini-kind { font-size: var(--fs-caption); color: var(--text-3); text-transform: uppercase; letter-spacing: 0.07em; font-weight: 600; }
  .mini-actions { display: flex; align-items: center; gap: var(--s2); flex: none; }

  @media (max-width: 900px) {
    .head { padding: var(--s6) var(--s6) var(--s4); }
    .content { flex-direction: column; align-items: flex-start; gap: var(--s4); }
    .cover { width: 120px; }
  }
</style>
