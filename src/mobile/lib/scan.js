import { tick } from 'svelte';
import { startScan } from './app.svelte.js';

/** Open the camera scanner; the video element mounts once scanning starts. */
export function startScanFlow() {
  return startScan(async () => { await tick(); return document.getElementById('scan-video'); });
}
