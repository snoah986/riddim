<script>
  // Settings > About: a copyable report of how the video backdrop and lyrics
  // are doing on this PC (tools found, recent clip jobs, recent events).
  import { get } from '../lib/api.js';
  import { diagLines } from '../lib/diag.js';
  import { backdrop } from '../lib/stores/backdrop.svelte.js';
  import { current } from '../lib/stores/player.svelte.js';
  import { lyrics } from '../lib/stores/lyrics.svelte.js';
  import { toast } from '../lib/stores/ui.svelte.js';

  let busy = $state(false);

  async function report() {
    const server = await get('/api/media/diagnostics', null, { timeout: 8000 }).catch((e) => ({ error: String(e?.message || e) }));
    const t = current();
    return [
      `Riddim diagnostics ${new Date().toISOString()}`,
      `Track: ${t ? `${t.videoId} · ${t.title} · ${t.artist} · ${Math.round(t.duration || 0)}s · ${t.source || 'youtube'}` : 'none'}`,
      `Backdrop: src=${backdrop.src || '(none)'} status=${backdrop.status || ''} ${backdrop.step || ''} ${backdrop.error || ''}`,
      `Lyrics: status=${lyrics.status} mode=${lyrics.data?.mode || ''} source=${lyrics.data?.source || ''} precise=${lyrics.data?.precise ?? ''} shift=${lyrics.data?.shift || 0} delta=${lyrics.data?.delta || 0}`,
      `Tools: ${JSON.stringify(server.tools || server.error || {})}`,
      `Cached loops: ${server.cached_loops ?? '?'}`,
      'Clip jobs:',
      ...(server.jobs || []).map((j) => `  ${j.key}: ${j.state} · ${j.step}${j.error ? ` · ${j.error}` : ''}`),
      'Events:',
      ...diagLines().map((l) => '  ' + l),
    ].join('\n');
  }

  async function copy() {
    busy = true;
    try {
      const text = await report();
      await navigator.clipboard.writeText(text);
      toast('Diagnostics copied. Paste them into your message to Claude.');
    } catch {
      toast('Couldn’t copy the diagnostics.');
    } finally { busy = false; }
  }
</script>

<div class="item">
  <div>
    <strong>Diagnostics</strong>
    <small>Copies a short report on the video backdrop and lyrics for this song, to paste into a message.</small>
  </div>
  <button class="btn-pill btn-glass" disabled={busy} onclick={copy}>{busy ? 'Copying…' : 'Copy diagnostics'}</button>
</div>
