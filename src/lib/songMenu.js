// use:songMenu={track} gives any song-shaped element the song right-click
// menu (Play next, Add to queue, Start radio, Add to playlist, Go to artist…).
import { openMenu } from './stores/ui.svelte.js';
import { trackMenu } from './menus.js';
import { toTrack } from './format.js';

export function songMenu(node, track) {
  let current = track;
  const open = (event) => {
    const t = current && (current.videoId && typeof current.artist === 'string' ? current : toTrack(current));
    if (t) openMenu(event, trackMenu(t));
  };
  node.addEventListener('contextmenu', open);
  return {
    update(next) { current = next; },
    destroy() { node.removeEventListener('contextmenu', open); },
  };
}
