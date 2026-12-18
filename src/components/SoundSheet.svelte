<script>
  // Compact glass Sound sheet: transition, levelling, autoplay, smart shuffle,
  // speed, sleep timer and a 10-band EQ, all on one sheet without scrolling.
  import { player, setTransition, setDjRadio } from '../lib/stores/player.svelte.js';
  import {
    sound, EQ_BANDS, EQ_PRESETS, SLEEP_OPTIONS,
    setEqOn, setPreset, setBand, setLevelling, setRate, setAutoplay, setSmartShuffle, setSleep, cancelSleep,
  } from '../lib/stores/sound.svelte.js';

  let now = $state(Date.now());
  $effect(() => {
    if (sound.sleep.mode !== 'timer') return;
    now = Date.now();
    const id = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(id);
  });
  const sleepLeft = $derived(sound.sleep.mode === 'timer' ? Math.max(0, Math.ceil((sound.sleep.endsAt - now - 500) / 60000)) : 0);
  const rateLabel = $derived(`${+sound.rate.toFixed(2)}×`);
</script>

{#snippet toggle(label, on, set, hint)}
  <button class="tog" class:on role="switch" aria-checked={on} onclick={() => set(!on)} title={hint}>
    <span class="knob"></span><span class="tl">{label}</span>
  </button>
{/snippet}

<div class="sheet">
  <section class="row2">
    <div>
      <span class="label">Transition</span>
      <div class="seg">
        <button class:sel={player.transition === 'gapless'} onclick={() => setTransition('gapless')}>Gapless</button>
        <button class:sel={player.transition === 'crossfade'} onclick={() => setTransition('crossfade')}>Crossfade</button>
        <button class:sel={player.transition === 'dj'} onclick={() => setTransition('dj')} title="Beat-matched mixes on the bar, like a DJ">DJ mix</button>
      </div>
      <label class="slide" class:dim={player.transition === 'gapless' && !player.radio}>
        <input type="range" min="1" max="12" step="1" value={player.crossfadeSeconds}
               disabled={player.transition === 'gapless' && !player.radio}
               oninput={(e) => setTransition(player.transition, Number(e.currentTarget.value))} aria-label="Mix length" />
        <span class="tnum">{player.crossfadeSeconds}s</span>
      </label>
    </div>
    <div>
      <span class="label">Speed</span>
      <label class="slide">
        <input type="range" min="0.5" max="2" step="0.05" value={sound.rate}
               oninput={(e) => setRate(Number(e.currentTarget.value))} aria-label="Playback speed" />
        <button class="val tnum" onclick={() => setRate(1)} title="Reset to 1×">{rateLabel}</button>
      </label>
      <div class="toggles">
        {@render toggle('Levelling', sound.levelling, setLevelling, 'Evens out loud and quiet songs')}
      </div>
    </div>
  </section>

  <section class="toggles three">
    {@render toggle('Autoplay', sound.autoplay, setAutoplay, 'Keep playing similar songs when the queue ends')}
    {@render toggle('Smart shuffle', sound.smartShuffle, setSmartShuffle, 'Mix suggestions into shuffle')}
    {@render toggle('DJ on radio', player.djRadio, setDjRadio, 'Radio stations always mix songs like a DJ')}
  </section>

  <section>
    <div class="head">
      <span class="label">Sleep timer</span>
      {#if sound.sleep.mode}
        <span class="status">{sound.sleep.mode === 'timer' ? `${sleepLeft} min left` : 'After this song'}
          <button class="link" onclick={cancelSleep}>Cancel</button></span>
      {/if}
    </div>
    <div class="chips">
      {#each SLEEP_OPTIONS as o (o.id)}
        <button class="chip" class:sel={(sound.sleep.mode === 'end' && o.id === 'end') || (sound.sleep.mode === 'timer' && sound.sleep.label === o.label)}
                onclick={() => setSleep(o.id)}>{o.label}</button>
      {/each}
    </div>
  </section>

  <section>
    <div class="head">
      <span class="label">Equaliser</span>
      {@render toggle(sound.eq ? 'On' : 'Off', sound.eq, setEqOn, 'Equaliser')}
    </div>
    <div class="chips presets" class:dim={!sound.eq}>
      {#each Object.keys(EQ_PRESETS) as name (name)}
        <button class="chip" class:sel={sound.preset === name} onclick={() => { setPreset(name); if (!sound.eq) setEqOn(true); }}>{name}</button>
      {/each}
      {#if sound.preset === 'Custom'}<span class="chip sel">Custom</span>{/if}
    </div>
    <div class="bands" class:dim={!sound.eq}>
      {#each EQ_BANDS as band, i (band)}
        <label class="band">
          <span class="db tnum">{sound.gains[i] > 0 ? '+' : ''}{sound.gains[i]}</span>
          <input type="range" min="-12" max="12" step="1" value={sound.gains[i]}
                 ondblclick={() => setBand(i, 0)}
                 oninput={(e) => { setBand(i, Number(e.currentTarget.value)); if (!sound.eq) setEqOn(true); }}
                 aria-label="{band} Hz" />
          <span class="hz">{band}</span>
        </label>
      {/each}
    </div>
  </section>
</div>

<style>
  .sheet { display: flex; flex-direction: column; gap: 14px; width: 400px; }
  section { display: flex; flex-direction: column; gap: 8px; }
  .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .row2 > div { display: flex; flex-direction: column; gap: 8px; }
  .label { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .status { font-size: 12px; color: var(--accent); font-weight: 600; display: flex; gap: 8px; align-items: center; }
  .link { color: var(--text-2); font-size: 12px; text-decoration: underline; text-underline-offset: 2px; }

  .seg { display: flex; padding: 3px; gap: 2px; border-radius: 999px; background: rgb(255 255 255 / 0.06); }
  .seg button { flex: 1; height: 28px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--text-2); }
  .seg button.sel { background: var(--accent); color: var(--accent-ink); }

  .slide { display: flex; align-items: center; gap: 8px; }
  .slide input { flex: 1; accent-color: var(--accent); min-width: 0; }
  .slide .tnum, .val { font-size: 12px; color: var(--text-2); min-width: 34px; text-align: right; font-weight: 600; }
  .val:hover { color: var(--text-1); }
  .dim { opacity: 0.45; }

  .toggles { display: flex; flex-direction: row; gap: 8px; }
  .toggles.three > :global(*) { flex: 1; }
  .tog {
    display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px 0 6px;
    border-radius: 999px; background: rgb(255 255 255 / 0.06); color: var(--text-2);
    font-size: 12px; font-weight: 600; white-space: nowrap;
    transition: background var(--t-fast), color var(--t-fast);
  }
  .tog .knob { width: 26px; height: 18px; border-radius: 999px; background: rgb(255 255 255 / 0.15); position: relative; flex: none; transition: background 200ms; }
  .tog .knob::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: transform 260ms var(--ease-spring); }
  .tog.on { color: var(--text-1); background: rgb(var(--accent-rgb) / 0.16); }
  .tog.on .knob { background: var(--accent); }
  .tog.on .knob::after { transform: translateX(8px); }

  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { height: 26px; padding: 0 11px; border-radius: 999px; font-size: 11.5px; font-weight: 600; color: var(--text-2); background: rgb(255 255 255 / 0.06); border: 1px solid transparent; }
  .chip:hover { color: var(--text-1); background: rgb(255 255 255 / 0.1); }
  .chip.sel { color: var(--text-1); background: rgb(var(--accent-rgb) / 0.2); border-color: rgb(var(--accent-rgb) / 0.45); }

  .bands { display: grid; grid-template-columns: repeat(10, 1fr); gap: 2px; padding: 4px 0 0; }
  .band { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .band input {
    writing-mode: vertical-lr; direction: rtl;
    width: 22px; height: 88px; accent-color: var(--accent); margin: 0;
  }
  .db { font-size: 10px; color: var(--text-2); height: 12px; }
  .hz { font-size: 10px; color: var(--text-3); }
</style>
