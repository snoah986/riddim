// Right-click menus for tracks, cards and sidebar items.
import { playNext, addToQueue, playTrack, toggleLike, startRadio, player } from './stores/player.svelte.js';
import { toast } from './stores/ui.svelte.js';
import { playlistSubmenuItems } from './stores/library.svelte.js';
import { openArtist, openAlbum } from './nav.js';
import { openVideoPick } from './stores/videopick.svelte.js';

export function trackMenu(track, { inPlayer = false } = {}) {
  const liked = player.liked.has(track.videoId);
  const isYouTube = (track.source || 'youtube') === 'youtube';
  return [
    !inPlayer && { label: 'Play', icon: 'play', run: () => playTrack(track) },
    !inPlayer && { label: 'Play next', icon: 'queue', run: () => playNext(track) },
    !inPlayer && { label: 'Add to queue', icon: 'plus', run: () => addToQueue(track) },
    isYouTube && { label: 'Start radio', icon: 'radio', run: () => startRadio(track) },
    !inPlayer && { divider: true },
    isYouTube && { label: liked ? 'Remove from Liked' : 'Like', icon: 'heart', run: () => toggleLike(track) },
    isYouTube && { label: 'Add to playlist', icon: 'library', submenu: () => playlistSubmenuItems(track) },
    isYouTube && { label: 'Saved automatically when played', icon: 'download', disabled: true },
    { divider: true },
    track.artist && { label: 'Go to artist', icon: 'user', run: () => openArtist({ id: track.artistId, name: track.artist }) },
    track.album && { label: 'Go to album', icon: 'album', run: () => openAlbum({ id: track.albumId, title: track.album, artist: track.artist }) },
    isYouTube && { label: 'Choose video…', icon: 'video', run: () => openVideoPick(track) },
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
