// Right-click menus. Items that belong to later stages say so instead of
// silently doing nothing.
import { playNext, addToQueue, playTrack, toggleLike, player } from './stores/player.svelte.js';
import { toast } from './stores/ui.svelte.js';

export function trackMenu(track, { inPlayer = false } = {}) {
  const liked = player.liked.has(track.videoId);
  const isYouTube = (track.source || 'youtube') === 'youtube';
  return [
    !inPlayer && { label: 'Play', icon: 'play', run: () => playTrack(track) },
    !inPlayer && { label: 'Play next', icon: 'queue', run: () => playNext(track) },
    !inPlayer && { label: 'Add to queue', icon: 'plus', run: () => addToQueue(track) },
    !inPlayer && { divider: true },
    isYouTube && { label: liked ? 'Remove from Liked' : 'Like', icon: 'heart', run: () => toggleLike(track) },
    { label: 'Add to playlist…', icon: 'library', run: () => toast('Playlists arrive in Stage 2') },
    isYouTube && { label: 'Saved automatically when played', icon: 'download', disabled: true },
    { divider: true },
    track.artist && { label: 'Go to artist', icon: 'user', run: () => toast('Artist pages arrive in Stage 2') },
    track.album && { label: 'Go to album', icon: 'album', run: () => toast('Album pages arrive in Stage 2') },
    { label: 'Copy link', icon: 'link', run: () => copyLink(track) },
  ].filter(Boolean);
}

async function copyLink(track) {
  const url = (track.source || 'youtube') === 'youtube'
    ? `https://music.youtube.com/watch?v=${track.videoId}`
    : track.permalink || '';
  if (!url) return toast('No link for this song.');
  try { await navigator.clipboard.writeText(url); toast('Link copied'); }
  catch { toast('Couldn’t copy the link.'); }
}
