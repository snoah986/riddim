// Spec §17 keyboard map, grouped for the `?` sheet and Settings › Keyboard.
// App.svelte (global keys) and NowPlaying.svelte (Esc, F11, V) do the work.
export const shortcutGroups = [
  {
    title: 'Playback',
    keys: [
      ['Space', 'Play / pause'],
      ['← →', 'Back / forward 5 seconds (Shift: 15)'],
      ['Ctrl ← →', 'Previous / next song'],
      ['↑ ↓', 'Volume'],
      ['M', 'Mute'],
      ['S', 'Shuffle'],
      ['R', 'Repeat'],
      ['L', 'Like'],
    ],
  },
  {
    title: 'Views',
    keys: [
      ['Q', 'Queue (beside the video in Theatre)'],
      ['Y', 'Lyrics'],
      ['F', 'Now Playing'],
      ['T', 'Theatre'],
      ['V', 'Now Playing layout'],
      ['F11', 'Full screen (in Now Playing)'],
      ['Esc', 'Close the top sheet or panel'],
    ],
  },
  {
    title: 'Getting around',
    keys: [
      ['Ctrl K or /', 'Search'],
      ['Alt ← →', 'Back / forward'],
      ['Ctrl B', 'Collapse sidebar'],
      ['Ctrl ,', 'Settings'],
      ['Ctrl Shift P', 'Party mode'],
      ['↑ ↓ in a list', 'Move between songs'],
      ['Enter', 'Play the focused song'],
      ['Menu or Shift F10', 'Right-click menu'],
      ['?', 'This list'],
    ],
  },
];

export const shortcuts = shortcutGroups.flatMap((g) => g.keys);
