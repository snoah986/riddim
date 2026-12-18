// Self-update. Riddim checks GitHub in the background; when there's something
// new an Update pill shows in the title bar and Settings › About. One click:
// the backend pulls, installs what changed, restarts itself if its own code
// changed, and the window reloads, picking up the song where it was.
//
// Source checkouts (Sami's setup) update through /api/system/update.
// The future installer build reports mode "packaged"; it will use the Tauri
// updater plugin instead (see the TODO in startUpdate).
import { get, post, apiUrl } from '../api.js';
import { toast } from './ui.svelte.js';
import { player, engine, restoreSession } from './player.svelte.js';

const FIRST_CHECK_MS = 15_000;
const CHECK_EVERY_MS = 3 * 60 * 60 * 1000;
const RESUME_KEY = 'riddim.resume-after-update';

export const update = $state({
  mode: 'source',     // source | packaged
  checking: false,
  available: false,
  canUpdate: false,
  behind: 0,
  commits: [],
  message: '',
  current: '',
  latest: '',
  checkedAt: 0,
  running: false,
  step: '',
  error: '',
});

let announced = '';
let timer = null;

export async function checkForUpdates({ quiet = true } = {}) {
  if (update.checking || update.running) return;
  update.checking = true;
  try {
    const r = await get('/api/system/update/check', null, { timeout: 60000 });
    update.mode = r.mode || 'source';
    update.available = !!r.available;
    update.canUpdate = !!r.can_update;
    update.behind = r.behind || 0;
    update.commits = r.commits || [];
    update.message = r.message || '';
    update.current = r.current || '';
    update.latest = r.latest || '';
    update.checkedAt = Date.now();
    update.error = '';
    if (update.canUpdate && announced !== update.latest) {
      announced = update.latest;
      toast('A Riddim update is ready', { action: 'Update', onAction: startUpdate, duration: 8000 });
    } else if (!quiet) {
      toast(update.message || 'Checked for updates.');
    }
  } catch (err) {
    if (!quiet) toast(err?.message || 'Couldn’t check for updates.');
  } finally {
    update.checking = false;
  }
}

export function initUpdates() {
  restoreAfterUpdate();
  clearTimeout(timer);
  timer = setTimeout(function tick() {
    checkForUpdates();
    timer = setTimeout(tick, CHECK_EVERY_MS);
  }, FIRST_CHECK_MS);
}

export async function startUpdate() {
  if (update.running) return;
  if (update.mode === 'packaged') {
    // TODO(installer): use @tauri-apps/plugin-updater here (check → downloadAndInstall → relaunch).
    toast('This install updates through the Riddim installer.');
    return;
  }
  update.running = true;
  update.error = '';
  update.step = 'Starting';
  try {
    const before = await get('/api/system/update/status');
    const { nonce } = await post('/api/system/update/nonce');
    const res = await fetch(apiUrl('/api/system/update'), {
      method: 'POST', headers: { 'X-Update-Nonce': nonce },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 409) throw new Error(body?.message || 'The update couldn’t start.');
    await follow(before.commit);
  } catch (err) {
    update.running = false;
    update.step = '';
    update.error = err?.message || 'The update failed.';
    toast(update.error, { duration: 6000 });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function follow(startCommit) {
  let restarting = false;
  for (let i = 0; i < 1200; i++) {          // up to ~20 minutes (npm install can be slow)
    await sleep(1000);
    let st;
    try { st = await get('/api/system/update/status', null, { timeout: 4000 }); }
    catch { continue; }                     // the backend is restarting
    if (restarting && st.state === 'restarting') continue; // the old backend, still leaving
    // A fresh backend on the new commit means the restart is over, even if we never saw it start.
    if (st.state === 'idle' && st.commit && st.commit !== startCommit) restarting = true;
    update.step = st.step || update.step;
    if (st.state === 'failed') throw new Error(st.message || 'The update failed.');
    if (st.state === 'restarting') { restarting = true; update.step = 'Restarting'; continue; }
    if (restarting || st.state === 'done') {
      if (st.state === 'done' && !st.reload) {
        update.running = false; update.step = ''; update.available = false; update.canUpdate = false;
        toast(st.message || 'Riddim is up to date.');
        return;
      }
      if (st.message && !/^Updated to/.test(st.message)) {
        toast(st.message, { duration: 10000 });
        await sleep(2500);
      }
      reloadKeepingMusic();
      return;
    }
  }
  throw new Error('The update is taking too long. Restart Riddim to finish.');
}

// ---- keep the music across the reload ---------------------------------------
function reloadKeepingMusic() {
  update.step = 'Reloading';
  try {
    if (player.queue.length && player.index >= 0) {
      sessionStorage.setItem(RESUME_KEY, JSON.stringify({
        queue: $state.snapshot(player.queue),
        index: player.index,
        position: engine.el?.currentTime || player.position || 0,
        playing: player.playing,
        at: Date.now(),
      }));
    }
  } catch { /* storage full: reload anyway */ }
  location.reload();
}

function restoreAfterUpdate() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(RESUME_KEY) || 'null'); } catch { /* ignore */ }
  sessionStorage.removeItem(RESUME_KEY);
  if (!saved || Date.now() - (saved.at || 0) > 5 * 60 * 1000) return;
  toast('Riddim updated');
  restoreSession(saved).catch(() => {});
}
