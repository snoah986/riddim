// Full-screen Now Playing (F), its layouts (V) and theatre mode (T).

export const LAYOUTS = ['lyrics', 'cinematic', 'cover'];
const saved = (() => { try { return localStorage.getItem('riddim.np.layout'); } catch { return null; } })();

export const np = $state({
  open: false,
  theatre: false,
  layout: LAYOUTS.includes(saved) ? saved : 'lyrics',
});

export function openNowPlaying({ theatre = false } = {}) { np.open = true; np.theatre = theatre; }
export function closeNowPlaying() { np.open = false; np.theatre = false; exitFullscreen(); }
export function toggleNowPlaying() { np.open ? closeNowPlaying() : openNowPlaying(); }

export function toggleTheatre() {
  if (!np.open) { openNowPlaying({ theatre: true }); return; }
  np.theatre = !np.theatre;
  if (!np.theatre) exitFullscreen();
}

export function cycleLayout() {
  if (np.theatre) np.theatre = false;
  np.layout = LAYOUTS[(LAYOUTS.indexOf(np.layout) + 1) % LAYOUTS.length];
  try { localStorage.setItem('riddim.np.layout', np.layout); } catch { /* private mode */ }
}

// ---- window full screen (F11) -------------------------------------------
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const fullscreen = $state({ on: false });

export async function toggleFullscreen() {
  const want = !fullscreen.on;
  try {
    if (isTauri) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().setFullscreen(want);
    } else if (want) {
      await document.documentElement.requestFullscreen?.();
    } else if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
    fullscreen.on = want;
  } catch { /* not allowed here; ignore */ }
}

export function exitFullscreen() { if (fullscreen.on) toggleFullscreen(); }

if (typeof document !== 'undefined') {
  document.addEventListener('fullscreenchange', () => { if (!isTauri) fullscreen.on = !!document.fullscreenElement; });
}
