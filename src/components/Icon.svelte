<script>
  // Rounded line icons, 1.75px stroke, 24px grid. `fill` swaps to the solid
  // variant where one exists (active states such as a liked heart).
  let { name, size = 20, fill = false, stroke = 1.75, label = undefined } = $props();

  const P = {
    home: '<path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5h-6v5.5H5.5A1.5 1.5 0 0 1 4 19z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
    library: '<path d="M5 4v16M9.5 4v16"/><path d="m14 5 4.5 14.5"/>',
    download: '<path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    play: '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>',
    pause: '<rect x="6.5" y="5" width="3.6" height="14" rx="1.2"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.2"/>',
    next: '<path d="M5.5 6.2v11.6a.8.8 0 0 0 1.25.66L15 12.66a.8.8 0 0 0 0-1.32L6.75 5.54a.8.8 0 0 0-1.25.66z"/><rect x="17.4" y="5" width="2.4" height="14" rx="1.2"/>',
    prev: '<path d="M18.5 6.2v11.6a.8.8 0 0 1-1.25.66L9 12.66a.8.8 0 0 1 0-1.32l8.25-5.8a.8.8 0 0 1 1.25.66z"/><rect x="4.2" y="5" width="2.4" height="14" rx="1.2"/>',
    shuffle: '<path d="M4 7h3.2a4 4 0 0 1 3.3 1.8l3 4.4a4 4 0 0 0 3.3 1.8H20"/><path d="M4 17h3.2a4 4 0 0 0 3.3-1.8l.4-.6M14 9.4l.2-.4A4 4 0 0 1 17.5 7H20"/><path d="m17.5 4.5 2.5 2.5-2.5 2.5M17.5 14.5 20 17l-2.5 2.5"/>',
    repeat: '<path d="M4 11V10a3 3 0 0 1 3-3h12"/><path d="m16 4 3 3-3 3"/><path d="M20 13v1a3 3 0 0 1-3 3H5"/><path d="m8 20-3-3 3-3"/>',
    repeatOne: '<path d="M4 11V10a3 3 0 0 1 3-3h12"/><path d="m16 4 3 3-3 3"/><path d="M20 13v1a3 3 0 0 1-3 3H5"/><path d="m8 20-3-3 3-3"/><path d="M11.5 10.5 12.8 10v4"/>',
    heart: '<path d="M12 19.5s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10z"/>',
    queue: '<path d="M4 6.5h11M4 11.5h11M4 16.5h7"/><path d="M17.5 13.5v6.2"/><circle cx="15.8" cy="19.7" r="1.8"/><path d="M17.5 13.5 20.5 12.5"/>',
    lyrics: '<path d="M7 7.5h10M7 11.5h10M7 15.5h6"/><rect x="3.5" y="3.5" width="17" height="17" rx="5"/>',
    wifiOff: '<path d="M3 3l18 18"/><path d="M8.5 16.2a5 5 0 0 1 6.5-.4M5.2 12.8a9.5 9.5 0 0 1 4.1-2.3M18.8 12.8a9.5 9.5 0 0 0-2.6-1.8M2 9.3a14 14 0 0 1 4.3-2.6M10.5 5.6A14 14 0 0 1 22 9.3"/><circle cx="12" cy="19.5" r="0.6"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.6"/><path d="M11 17.5h2"/>',
    volume: '<path d="M4.5 9.5v5h3l4.5 4V5.5l-4.5 4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    volumeLow: '<path d="M4.5 9.5v5h3l4.5 4V5.5l-4.5 4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/>',
    volumeOff: '<path d="M4.5 9.5v5h3l4.5 4V5.5l-4.5 4z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
    expand: '<path d="M14.5 4.5H19.5V9.5M9.5 19.5H4.5V14.5"/><path d="M19.5 4.5 13.5 10.5M4.5 19.5l6-6"/>',
    back: '<path d="m14.5 6-6 6 6 6"/>',
    forward: '<path d="m9.5 6 6 6-6 6"/>',
    minimize: '<path d="M6 12h12"/>',
    maximize: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    restore: '<rect x="5.5" y="8.5" width="10" height="10" rx="2"/><path d="M8.5 5.5h8a2 2 0 0 1 2 2v8"/>',
    close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
    more: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    listAdd: '<path d="M4 6.5h12M4 11.5h12M4 16.5h7"/><path d="M17.5 14v6M14.5 17h6"/>',
    playNext: '<path d="M4 6.5h8M4 11.5h8M4 16.5h8"/><path d="M15 9.5v7.2a.6.6 0 0 0 .9.5l4.6-3.6a.6.6 0 0 0 0-1l-4.6-3.6a.6.6 0 0 0-.9.5z"/>',
    sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="3.5"/><path d="M9.5 4.5v15"/>',
    music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    wrapped: '<path d="M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    share: '<path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M6 12v6.5A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V12"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
    user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>',
    sound: '<path d="M5 20v-6M5 10V4M12 20v-8M12 8V4M19 20v-4M19 12V4"/><path d="M3 14h4M10 8h4M17 16h4"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    radio: '<circle cx="12" cy="12" r="2"/><path d="M8.2 15.8a5.4 5.4 0 0 1 0-7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.4 18.6a9.3 9.3 0 0 1 0-13.2M18.6 5.4a9.3 9.3 0 0 1 0 13.2"/>',
    party: '<path d="M4 20 8.5 8l7.5 7.5z"/><path d="M14 4.5c0 1.5 1 2 2 2M18.5 9.5c1.5 0 2-1 2-2M19 3.5h.01M21 13h.01M11 3h.01"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
    album: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/>',
    signout: '<path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
    chevronDown: '<path d="m7 10 5 5 5-5"/>',
    trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5"/>',
    edit: '<path d="M5 19h3.5L19 8.5a2 2 0 0 0-3-3L5.5 16z"/><path d="m14.5 7 2.5 2.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    rows: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    computer: '<rect x="3" y="4.5" width="18" height="12" rx="2.5"/><path d="M8 20h8M12 16.5V20"/>',
    qr: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><path d="M14 14h2.5v2.5H14zM19.5 14v2M14 19.5h6"/>',
    unlink: '<path d="m15 7 2-2a3.5 3.5 0 0 1 5 5l-2 2"/><path d="m9 17-2 2a3.5 3.5 0 0 1-5-5l2-2"/><path d="M4 4l16 16"/>',
    grip: '<path d="M8 7h8M8 12h8M8 17h8"/>',
    up: '<path d="m6.5 14.5 5.5-5.5 5.5 5.5"/>',
    down: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>',
    toTop: '<path d="M6 5h12"/><path d="m7 14 5-5 5 5M12 9v10"/>',
    install: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M12 7v7m0 0-2.5-2.5M12 14l2.5-2.5"/>',
  };
  const FILLED = new Set(['play', 'pause', 'next', 'prev']);
  const solid = $derived(fill || FILLED.has(name));
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={solid ? 'currentColor' : 'none'}
  stroke="currentColor"
  stroke-width={solid && FILLED.has(name) ? 0 : stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>{@html P[name] || ''}</svg>

<style>
  .icon { flex: none; display: block; }
</style>
