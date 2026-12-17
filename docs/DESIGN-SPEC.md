# Riddim — Design Specification (draft for approval)

Status: interview complete (38 questions). Items marked **[verify]** depend on what `backend/app.py` actually returns. They get confirmed once the backend is in this session, before any build starts.

---

## 1. Principles

- **Artwork-led, colour-washed, glass.** Inspired by the *ideas* in Apple Music (artwork as hero, colour taken from the cover), not a copy of its look. Riddim has its own layout, type and icons.
- **Screenshot-worthy whenever a song plays.** The whole UI takes on the current song's colours.
- **Music first.** Highest-quality stream, untouched. No ads. Motion never touches audio.
- **Native, not a web page.** Correct scrolling, clicks and right-click menus everywhere.
- UK English, London time, GBP. App name: **Riddim**. Contact: teerose017@gmail.com.

---

## 2. Design tokens

### Colour
| Token | Value | Use |
|---|---|---|
| `bg` | `#050506` | OLED black base. Pure black when nothing plays |
| `accent` | album-tinted (live) | Taken from the current cover, with brightness and saturation clamped for contrast |
| `accent-fallback` | `#5CC8FF` ice blue | When nothing plays (welcome screen, idle) |
| `glass` | white at 6–10% + backdrop blur, 1px white-12% hairline | Sidebar, player, panels, cards, sheets |
| `text-1 / 2 / 3` | white 100% / 70% / 45% | Primary / secondary / tertiary |
| `danger` | soft red, for destructive confirms only | |

- **Ambient wash (default ON):** a full-window, deep gradient of the cover's 2–3 dominant colours, darkened so text stays readable. Glass surfaces tint with it. It crossfades over about 800ms when the song changes. It's made from a small pre-blurred copy of the art, not a live blur, so a 6K window stays cheap on the GPU.
- **Living ambient (Settings toggle, off):** the gradient drifts slowly. It pauses when the window is hidden.
- **Beat pulse (Settings toggle, on):** the wash breathes gently with the bass, via Web Audio. Off when hidden.
- **Dark only.** No light mode.

### Typography
- **Inter Display** for headings, **Inter** for body text, bundled.
- Fixed-width digits for times, durations and bitrates.
- Scale (px): Display 56–96 (fluid, album/hero titles) · H1 40 · H2 28 · H3 20 · Body 15 · Small 13 · Caption 12.
- Weights: Display/H1 700 with tight letter spacing · H2/H3 600 · Body 400/500.
- Text-size setting: 90–130%.

### Shape, icons, spacing
- Radius: cards 20 · panels, player and sheets 24 · buttons and chips fully round (pills) · artist images are circles.
- Icons: rounded line icons (Lucide-style), 1.75px stroke, filled when active.
- Spacing: 4px base. **Comfortable** (default, airy) and **Compact** density settings.
- Logo: a new Riddim mark, with 2–3 options shown for you to pick.

### Motion
- Fluid spring physics for panels, sheets and Now Playing open/close.
- Page changes: fade-and-rise in 250ms or less.
- Loading: glass skeletons with a soft shimmer. No spinners in content.
- Toasts: glass pill at bottom-centre above the player, 3s, with Undo where it makes sense.
- Empty states: one friendly line plus one action. No illustrations.
- Follows the Windows "Reduce motion" setting. Animation runs on the GPU and pauses when hidden.

---

## 3. App shell

- **Frameless window** with custom minimise, maximise and close, working with Snap layouts and the hover menu on the maximise button.
- **Top bar** (also the drag region): back/forward on the left · **centred glass search** (`Ctrl+K` or `/`) · phone status dot, avatar and window controls on the right. No bell.
- **Sidebar:** about 240px, full, with icons, labels and your playlists listed. `Ctrl+B` collapses it to a 72px icon rail. Items: Home · Search · Library · Downloads · (Party, only in Party mode) · Settings at the bottom.
- **Avatar menu:** Profile · Party mode toggle (`Ctrl+Shift+P`) · Settings · Sign out.
- **Native interaction:**
  - smooth wheel and trackpad scrolling
  - shelves scroll sideways with Shift+wheel, trackpad swipes or hover arrows
  - scroll position is restored when going back
  - no accidental text selection or image dragging
  - single click opens; double-click plays a row
  - Riddim's own glass right-click menu everywhere (also the Menu key or `Shift+F10`): Play next · Add to queue · Add to playlist · Like · Download · Go to artist/album · Copy link

## 4. Welcome / sign-in

- **Cinematic welcome:** a centred glass card over a slowly drifting album-colour wash.
- Card: logo + **Riddim** top-left, Settings gear top-right.
  - Heading: *Let's get your music in here*
  - Body: *One button. Chrome opens, you sign in to YouTube if you are not already, and your home feed, playlists, likes and lyrics appear here. Nothing to copy, nothing to paste.*
  - Button: **Connect with Chrome** (ice blue).
  - Quiet link: **Skip for now**.
  - Footer: *Chrome or Edge · everything stays on this computer · Settings*
- **Live steps while connecting:** Opening Chrome → Sign in to YouTube in the Chrome window → Checking your account → Bringing in your playlists and likes. **Cancel** is always visible. Steps are only ticked when the backend reports them **[verify]**.
- **On success:** avatar and "Welcome back, [name]" for about 1s, then the card dissolves into Home.
- **On failure:** a short plain message, e.g. *"YouTube rejected the sign-in. Sign in again in the Chrome window, then press Connect."*, plus **Try again** and **Continue without signing in**. Raw `Errno` text is never shown.
- **Skip:** Library, downloads and search **[verify that search works signed out]**. Home shows a Connect banner.
- **Sign out:** in Settings, Account, with a confirmation ("Sign out of YouTube? Your downloads stay on this PC."), then back to the welcome screen.
- **Bug fix (backend packaging, not routes):**
  - bundle the gettext/translation files `ytmusicapi` needs and set a default locale, so `gettext.translation('base')` can't fail
  - catch the error and log the real cause
  - plain message in the UI

## 5. Home

- A time-aware greeting (London time): "Good morning, Sami" / "Good evening" / "Late one, Sami?"
- **Hero:** a large glass card over the cover art, chosen by time of day: calm in the morning, energetic in the evening, chill late at night. Falls back to "continue where you left off" **[verify mixes and history]**.
- **Shelves, in order:** Quick picks (small tile grid) → Recently played → Mixes (16:9 cards) → Forgotten favourites → Your playlists → Discover → Top artists (circles) → New releases. Mood rows hidden. **[verify each source; shelves the backend can't fill are left out, not shown empty]**
- **Cards:** square glass, sized to the window so each row shows 6–9. On hover: the card lifts, a glass play button appears, and a glow in the album colour shows.
- **Empty account:** hide empty shelves. The hero becomes Connect (if skipped) or "Search for something to start".

## 6. Search

- Typing opens a glass dropdown with suggestions and 3 quick-play matches. After a short pause the results page updates live underneath. Enter saves the search to history.
- Tabs: All · Songs · Videos · Albums · Artists · Playlists · SoundCloud **[hidden if there's no route]**.
- **All:** a Top result card (big play button) next to the top 4 songs, then shelves of albums, artists, playlists and videos.
- **Rows:** art · title · artist · album · length. Play icon and heart appear on hover, double-click plays, full right-click menu.
- Focusing the empty field shows recent searches, each removable, plus Clear all.

## 7. Player

- **Floating glass player:** a rounded card about 16px above the bottom edge, with the ambient colours showing around it.
  - Left: art · title · artist · like.
  - Centre: shuffle · previous · play/pause · next · repeat, then the scrub bar.
  - Right: Sound · queue · lyrics · phone · volume · expand.
  - In Party mode, a Party pill.
- **Scrub bar:** 4px, growing to 8px on hover, with a time bubble. Played part in the album tint, buffered part as lighter glass. Elapsed time on the left; total or remaining (click to switch) on the right.
- **Sound sheet:** one compact glass card.
  - Transition: **Gapless / Crossfade 0–12s**
  - Volume levelling · Smart shuffle · Autoplay
  - Sleep timer and Speed (0.5–2×, pitch kept natural) chips
  - EQ preset row that expands into 10 bands
  - All audio processing is fully bypassed when off.
- **Gapless and crossfade are must-work:**
  - two audio players hand over to each other
  - the next song is fully buffered before the switch
  - tested on a live album and a DJ mix before the stage counts as done
  - **[verify that stream routes support range requests]**
- **Background playback:** media keys and the Windows media overlay (art and title), also from the tray.

## 8. Right-hand panel

- A glass panel about 360px wide that slides in from the right (`Q` / `Y`). Tabs: **Queue · Lyrics · Now Playing**. It can stay pinned on wide screens.
- **Queue:**
  - Now playing → Up next → Autoplay
  - drag to reorder, remove on hover, Clear queue
  - right-click menu
  - in Party mode, guest songs are tagged with the guest's name

## 9. Full-screen Now Playing (`F`)

- **Cinematic:** the art (or motion art) fills the window, blurred and darkened at the edges. A sharp smaller cover, title and controls sit bottom-left. `V` cycles the layouts.
- **Lyrics mode:**
  - syncs to the song automatically and keeps the current line centred
  - past and future lines dimmed and slightly blurred
  - **word-by-word fill in a brightened album tint**
  - clicking a word seeks to it
  - falls back to line timing, then to unsynced text
  - source: `lyrics_yrc.py` / lyrics routes **[verify the format]**
- **Theatre mode (`T`, inside Now Playing):**
  - muted, visual-only video that follows the audio stream's timing
  - quality adapts to measured connection speed, up to 4K
  - animated loop when offline or no video is available
  - controls fade after 3s of no mouse movement · `F11` full-screen · `Esc` exits

## 10. Album / playlist / artist pages

- **Full-bleed artwork header:** the art fills the top 50–60% and fades into the wash. Title and stats over the art, with big round Play · Shuffle · Like · "…" buttons. It shrinks into a sticky mini-header on scroll.
- **Track table:** # · title with small art · album · plays · length. Rows are draggable in your own playlists. Play icon and heart appear on hover.

## 11. Library

- One grid with glass filter chips: All · Playlists · Albums · Artists · Liked · Local files · Downloaded.
- Sort: Recent / A–Z / Most played / Date added. Grid/list toggle.
- **Liked songs** is pinned first, with a cover in the album tint.
- **+ New playlist** opens a sheet: name, description, cover (auto mosaic / a song's art / your own image). Edit and delete via the right-click menu or the playlist header.

## 12. Downloads (private desktop copy only)

- Saves the **original best stream, untouched** (Opus/M4A as served, with no re-encode), plus the cover art and tags. No MP3 option.
- **Page:**
  - list with art, real format, bitrate and size
  - storage used against free disk space
  - remove/clear controls and Open folder

## 13. Party (hidden unless Party mode is on)

- **Desktop mode (default):** nothing to do with Party shows anywhere.
- **Party mode** (avatar menu or `Ctrl+Shift+P`) adds:
  - **a Party page in the sidebar:** room code and QR, guests with roles (host, DJ, guest), shared queue with pending requests, settings (open vs approval, max songs per guest, kick)
  - **a Party pill on the player:** "4 guests · 2 requests", which opens a quick approval sheet
- Turning Party mode off ends the room, after a confirmation if guests are connected.
- Guests use the phone app's guest view.

## 14. Phone and remote

- **Phone-dot popover:**
  - **not paired:** QR code + 6-digit code with a countdown + copy link
  - **paired:** device name and status, **Play on: This PC / Phone**, mini controls, Disconnect
  - the dot glows in the album tint while connected
- **Settings, Phone & Remote:** PIN change, trusted devices, remote URL, tunnel status and restart.

## 15. Profile

- A header with your avatar and name over the wash.
- A "This month" card: listening time, songs played, top genre.
- Top 5 artists, top songs, a listening-by-hour chart, recently played. **[verify the database fields]**
- Sign-in status and Sign out. No desktop PIN.

## 16. Settings

- A **glass sheet over the app** with side tabs inside. Settings save instantly, and there's a Search settings field.
- **Sections:**
  - **General:** start with Windows (on), close to tray (on)
  - **Appearance:** density, text size, living ambient, beat pulse, motion
  - **Playback & Sound**
  - **Account & YouTube**
  - **Phone & Remote**
  - **Party**
  - **Downloads & Storage**
  - **Keyboard**
  - **About & Updates:** version, contact, logs folder

## 17. Keyboard

`Space` play/pause · `←/→` ±5s (`Shift` ±15s) · `Ctrl+←/→` previous/next · `↑/↓` volume · `M` mute · `S` shuffle · `R` repeat · `L` like · `Q` queue · `Y` lyrics · `F` Now Playing · `T` theatre · `V` layouts · `Ctrl+K` or `/` search · `Ctrl+B` sidebar · `Ctrl+Shift+P` Party · `Alt+←/→` back/forward · `?` shortcut list.

Single-letter keys are ignored while typing. Focus rings in the album tint. Labels for screen readers.

## 18. Responsive

| Width | Behaviour |
|---|---|
| 2400px+ | Everything open, panel can be pinned, up to 9 cards per row |
| 1280–2400px | Panel opens as an overlay, 5–7 cards |
| 900–1280px | Sidebar becomes the icon rail, volume behind a button, table drops Album and Plays |
| <900px | Compact player, single-column Now Playing, tabs become a dropdown |
| Min | ~720 × 560px |

## 19. Phone app

- Shares the desktop app's Svelte codebase as a second entry point: the same tokens, wash, glass, components and API code.
- **Phone layout:**
  - bottom tabs
  - mini player that swipes up into a full-screen player with lyrics
  - remote-control view
  - Party guest view
- Keeps the current `mobile.html` API calls, PIN flow and remote-access behaviour. **[needs the current file]**
- How Flask serves `/mobile` may need a small change. **I'll ask before changing the backend.**

## 20. Tech

- **Svelte 5 + Vite** (port **5193**) · **Tauri 2** shell · Flask API on **5178** (backend routes unchanged).
- State: shared Svelte stores (player, queue, library, theme colour). No extra state library.
- **Tauri:** frameless window, tray, auto-start, media keys, and it launches the bundled Flask backend on open and stops it on Quit.
- Audio: two audio players handing over for gapless/crossfade. Web Audio handles levelling, EQ and the beat pulse, and is fully bypassed when they're off.

## 21. Build order (playback first)

1. **Stage 1:**
   - welcome and sign-in (with the Errno fix)
   - frameless shell and sidebar
   - search
   - floating player with **gapless and crossfade**
   - queue panel, ambient wash and media keys
2. **Stage 2:** Home, album/playlist/artist pages, Library.
3. **Stage 3:** Lyrics (word-by-word), cinematic Now Playing, theatre mode.
4. **Stage 4:** Sound sheet, Settings, Profile, Downloads, tray/auto-start.
5. **Stage 5:** Phone app.
6. **Stage 6:** Party.
7. **Polish pass,** with you using screenshots from your PC.

**Definitions:**
- **Runnable:** each stage works end to end with no fake data.
- **Done:** the whole spec is built, gapless and crossfade are tested, and there are no console errors.
- **Polish:** motion, spacing and edge cases, refined together.

---

## Blocker before building

This cloud session doesn't have the backend. I need `backend/` (`app.py`, `lyrics_yrc.py`, the other modules, `requirements.txt`, `static/mobile.html`), uploaded or in a GitHub repo I can attach. I'll read the routes, resolve every **[verify]** item and report back before writing any code.
