# Riddim: full spec of the codebase and the work done so far

For Freebuff, working on Sami's Windows PC. Written 18 December 2026 against
`snoah986/riddim` **main = `17894b9`** (PR #22, "Backdrop clips that actually get made, diagnostics, lyrics on first open").
Read this first, then `HANDOFF.md` (route map and stage notes) and
`docs/DESIGN-SPEC.md` (the approved visual and UX source of truth).

---

## 1. What Riddim is

A personal music player for Sami: YouTube Music (plus SoundCloud) as the
catalogue, a native-feeling Windows desktop app, and a phone app that works as
a remote for the PC, as a standalone player, and as a Party guest view.

| Part | Where | Runs on |
|---|---|---|
| Desktop front end | `src/` (Svelte 5 runes + Vite 7) | Vite dev server **5193** (strictPort) |
| Desktop shell | `src-tauri/` (Tauri 2, Rust) | frameless WebView2 window, tray |
| Phone app | `mobile.html` + `src/mobile/` → built to **`backend/static/mobile.html`** | served by Flask at `/mobile`, `/remote`, `/party` |
| Backend | `backend/` (Flask, Python 3.11+) | **127.0.0.1:5178** |
| Published phone site | Freebuff Desktop project (not in this repo) | `https://myriddim-remote-as394t.freebuff.site` |

Sami's checkout: `%USERPROFILE%\Downloads\riddim`, PowerShell, on branch `main`
tracking `origin/main`.

---

## 2. House rules (follow these)

- **UK English** everywhere in UI and docs (colour, favourite, centre), GBP,
  Europe/London time. App name is **Riddim** (old name "myriddim" survives only
  in storage keys, which must not change).
- **Ask Sami before merging anything to `main`.** Work on a branch. Sami
  sometimes asks to hold several PRs and merge them together at the end.
- **Do not rewrite backend routes.** Adding a route or widening the phone
  surface needs Sami's OK (all the ones listed in this document were approved).
- Never show raw `Errno` or exception text in the UI: use `friendly()` from
  `src/lib/api.js`.
- Dark only: OLED black `#050506`, glass surfaces, album-tinted accent
  (fallback ice blue `#5CC8FF`), ambient colour wash from the cover.
- No ads, no public charts, no "download from YouTube" feature. Highest
  quality streams.
- Desktop first (6K monitor and a laptop). Native feel: right-click menus
  everywhere, double-click plays, no text selection or dragging of UI chrome.
- Use `toTrack()` (`src/lib/format.js`) for every track the backend returns.
- Svelte 5: use `untrack()` in effects that write state they also read.
- **After any change under `src/mobile/` or shared code it imports, run
  `npm run build:mobile` and commit `backend/static/mobile.html`.** Flask
  serves that file as is.
- **Never redeploy the published phone site's worker.** See section 9.
- Freebuff on Sami's PC cannot push to GitHub from its cloud chat. If it works
  in a cloud chat, return a patch made with `git format-patch main --stdout`
  (applied with `git am`). In Freebuff Desktop the changes are already on disk.

---

## 3. Running, building, testing

```powershell
cd "$env:USERPROFILE\Downloads\riddim"
npm install
python -m venv backend/.venv; backend/.venv/Scripts/pip install -r backend/requirements.txt
npm run tauri dev          # Vite 5193 + Riddim window; the shell starts the backend
```

Run parts separately: `python backend/app.py` (or `python -m backend.app`) and
`npm run dev`, then open `http://127.0.0.1:5193` (phone page in dev:
`http://127.0.0.1:5193/mobile.html`). Vite proxies `/api`, `/media`, `/party`
to Flask with `changeOrigin:false` (the backend's `local_only` checks a loopback
Host header). In Tauri, `API_BASE` is `http://127.0.0.1:5178`; in dev it is `''`.

| Command | What |
|---|---|
| `npm run build` | desktop front end → `dist/` |
| `npm run build:mobile` | phone app → single file `backend/static/mobile.html` (`vite.mobile.config.js`, `vite-plugin-singlefile`, `emptyOutDir:false`) |
| `npm run test:js` | Node tests in `tests/js/` (beat grid, DJ planner, radio rules); 17 pass |
| `cd backend; python -m pytest -q tests` | backend tests |
| `npm run check` | svelte-check; **known to fail** on a TypeScript 7 "contentMappers" tooling error (not our code) |
| `./scripts/build-installer.ps1` | phone page + PyInstaller backend + Tauri NSIS → `src-tauri/target/release/bundle/nsis/Riddim_<ver>_x64-setup.exe` (per-user) |
| GitHub Actions "Windows installer" | same installer on a Windows runner (manual, `v*` tags, or PRs touching the shell); artifact `Riddim-windows-installer` |
| `tools/engine-test.html` | gapless/crossfade self-test (open via Vite, press Run, should say PASS) |

Env vars: `RIDDIM_PYTHON` (Python name for the shell), `YTM_BACKEND_PORT`
(5178), `YTM_BIND_HOST` (127.0.0.1; `0.0.0.0` only for trusted-LAN Party),
`YTM_DATA_DIR`, `YTM_REMOTE_SITE` (published site origin),
`YTM_ALLOW_SECOND`, `RIDDIM_SHELL_PID` (set by the shell).

Data: credentials and history live **outside the repo** in
`%APPDATA%\ytm-player\` (`stats.db` SQLite, etc.).

**Known test state on main:** backend 122 pass + **1 known failure**,
`test_phone_page_and_web_copy_are_identical` (needs `web/public/index.html`,
the published-site copy, which is not in the repo). `test_search_requires_a_query`
used to fail and was fixed in PR #11.

The cloud sessions that built this cannot reach YouTube, SoundCloud, NetEase,
Musixmatch or Google image hosts, so **every live-service path is untested
until run on Sami's PC** (see section 11).

---

## 4. Code map

### Desktop (`src/`)
- `App.svelte`: layout grid (title bar, sidebar, main, side panel, floating
  player), global keyboard map, routing, context-menu and drag prevention,
  Tauri `tray-command` events.
- `main.js`: mounts the app, wires `lib/imageFallback.js`.
- **Stores** (`src/lib/stores/`):
  `player.svelte.js` (queue, shuffle, repeat, stream cache, preload, listen
  reporting, likes, MediaSession, `restoreSession`, `next(opts)`, `playQueue`
  opts), `ui.svelte.js` (router `go(route, params)`, back/forward, panel,
  toasts, context menu), `session.svelte.js` (boot, offline, welcome, sign-in),
  `theme.svelte.js` (palette → CSS vars `--accent --accent-rgb --accent-ink
  --wash-1/2/3`), `search.svelte.js`, `library.svelte.js`, `settings.svelte.js`,
  `sound.svelte.js`, `lyrics.svelte.js`, `lyricsync.svelte.js`,
  `nowplaying.svelte.js`, `backdrop.svelte.js`, `party.svelte.js`,
  `phone.svelte.js`, `remote.svelte.js` (phone bridge), `radio.svelte.js`,
  `blends.svelte.js`, `connection.svelte.js`, `update.svelte.js`.
- **Audio**: `lib/audio/engine.js` (dual-deck Web Audio, gapless, equal-power
  crossfade 1-12 s, `dj` mode, bus node with EQ/levelling/rate),
  `beatgrid.js` (tempo, phase, downbeat, intro/outro, silence),
  `djplan.js` (beatmatch / phrase / cut planner).
- Other libs: `api.js` (fetch + `friendly()`), `format.js` (`toTrack`, `art`,
  `clock`, `bytes`, `greeting`), `lyrics.js` (`finishLines`), `menus.js`
  (`trackMenu`), `songMenu.js` (`use:songMenu` action), `radio.js`,
  `mixes.js`, `playMix.js`, `shortcuts.js`, `theatre.js`, `warm.js`,
  `nav.js`, `diag.js` (diagnostics event log), `color/palette.js`, `wrapped/cards.js`.
- **Pages** (`src/pages/`): Welcome (done, do not rebuild), Home, Search,
  Library, Album, Artist, Playlist, Profile, Downloads, Party, Wrapped, Soon.
- **Components** (`src/components/`): TitleBar, Sidebar, SearchField,
  AvatarMenu, Player, ScrubBar, SoundSheet, SidePanel, QueueList, TrackRow,
  MediaCard, MixCard, Shelf, HomeFeed, ArtistMixer, NowPlaying,
  PanelNowPlaying, Theatre, TheatreBackdrop, Ambient, BackdropVideo,
  CoverVideo, LyricsPanel, WordLyrics, LyricNudge, PlaylistDialog,
  PlaylistPicker, SettingsSheet, ShortcutSheet, PhoneButton, PhoneControls,
  PartyPill, PartyRequests, PartyConfirm, UpdatePill, ConnectionBanner,
  ContextMenu, Toasts, PageHeader, Diagnostics, Icon.
- Styles: `src/styles/tokens.css`, `global.css`, `appearance.css`. Font Inter
  variable; "Inter Display" = `.display` (`opsz 32`).

### Phone (`src/mobile/`)
- `MobileApp.svelte`, `main.js`, `mobile.css`, `fonts.css`.
- `lib/app.svelte.js`: the old 3,206-line page's engine ported line by line
  (pairing, registry/published-host mode, remote state + long-poll, local
  playback with crossfade, lock screen keeper, backdrop loop). Keep its
  behaviour; it is what keeps already-paired phones working.
- `lib/`: `storage.js`, `downloads.svelte.js`, `party.svelte.js`,
  `library.svelte.js`, `playlists.svelte.js`, `search.svelte.js`,
  `feed.svelte.js`, `lyrics.js`, `listens.js`, `theme.svelte.js`,
  `actions.js`, `scan.js`.
- `screens/`: Home, Search, Library, PlaylistView, Offline, Party, Wrapped.
- `components/`: TabBar, MiniPlayer, FullPlayer, QueueSheet, AddSheet,
  Sheets, PairOverlay, JoinOverlay, ArtistMixer, MixTile, Cover, Scrubber,
  Ambient, TrackRow, Skeleton.
- Shared with desktop: tokens/global CSS, `Icon`, `WordLyrics` (takes `clock`
  and `onseek` props), `lib/lyrics.js`, `color/palette.js`, `format.js`.
  **The desktop player store is not imported on the phone** (it binds media
  keys on import).
- Old page kept at `docs/legacy/mobile.html`; parity checklist
  `docs/MOBILE-PARITY.md`.

### Backend (`backend/`)
- `app.py` (~7,000 lines): every route; see `HANDOFF.md` for the route map.
- `wrapped.py` (Wrapped routes, registered from app.py), `updater.py`
  (self-update), `lyrics_yrc.py` (NetEase YRC + Musixmatch word timing),
  `party.py`, `remote_access.py` (pairing, tokens), `tunnel.py` (phone link),
  `registry.py`, `radio.py`, `matcher.py`, `media_engine.py`,
  `chrome_login.py` + `browser_auth.py` (sign-in via Chrome), `locale_guard.py`,
  `providers/soundcloud.py`.
- `static/`: `mobile.html` (built), `mobile-sw.js`, `mobile-manifest.webmanifest`,
  `mobile-icon.svg`, `jsQR.js`.
- `tests/`: one file per feature (api security, home feed, instant play,
  locale guard, lyrics and downloads, party guest tokens, phone surface,
  placeholder listens, playlist edits, remote access, search reliability,
  updater, word timing sources, wrapped).

### Shell (`src-tauri/`)
Frameless window, tray (play/pause/next/prev/open/quit), single instance,
autostart (release builds only), X quits by default (`keepInTray` setting
hides to tray instead), backend killed as a process tree on quit,
`RIDDIM_SHELL_PID` passed to the backend, WebView2 arg
`--enable-features=HardwareMediaKeyHandling` added in `tauri.conf.json`
`additionalBrowserArgs` (it **must keep** Tauri's default
`--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection`, because
setting the arg replaces the default). Release backend bundled from
`backend-dist/` via `tauri.release.conf.json`.

### Scripts
`scripts/Start-Riddim.ps1` (one-click launcher; log `scripts/riddim-launch.log`),
`Install-RiddimShortcut.ps1` (Desktop + Start menu shortcut),
`build-backend.ps1` (PyInstaller onedir, `--collect-data ytmusicapi`),
`build-installer.ps1`. `paste-me.ps1.txt` is an old helper with a hard-coded
path; ignore it.

---

## 5. Phone access model (important for any backend change)

The tunnel and the desktop both reach Flask from loopback, so the **Host
header** separates the trusted desktop from remote callers. Anything not
local gets the phone surface only:

- `REMOTE_PUBLIC_PREFIXES` (no token): `/remote`, `/mobile`, `/party`,
  manifest, SW, icons, `jsQR.js`, `/api/party/` (party guests use
  `guest_token`).
- `REMOTE_TOKEN_PATHS` (paired device token): remote state/command/ack/wait,
  `/api/video-offset`, `/api/search`, `/api/lyrics`, `/api/karaoke-lyrics`,
  `/api/stream/warm`, `/api/home/feed`, `/api/home/recommendations`,
  `/api/discover/artists`, `/api/stats/recent-history`,
  `/api/playlists/recent`, `/api/stats/wrapped`, `/api/stats/wrapped/art`,
  `/api/track/listen`, `/api/track/listen/progress`,
  `/api/playlist/add-track|remove-track|move-track|create`.
- `REMOTE_TOKEN_PREFIXES`: `/api/proxy/`, `/api/stream-cache/`, `/api/tracks/`,
  `/api/downloads`, `/api/auto-playlists`, `/api/media/`, `/media/`,
  `/api/soundcloud/`, `/api/mix/`.
- Renaming and deleting playlists stay desktop-only. Updates
  (`/api/system/update`) are local-only plus a nonce.
- Phone library reads are cached per key (`PHONE_CACHE`); `?refresh=1` skips.

Several PRs added entries to these sets; when merging branches, conflicts here
are expected and every entry must survive.

---

## 6. Storage keys (never rename)

**Desktop localStorage (`riddim.*`):** `riddim.player` (player prefs),
`riddim.prefs` (settings incl. `keepInTray`, density, video backdrop),
`riddim.sound` (EQ, levelling, speed, sleep), `riddim.searchSource`,
`riddim.recentSearches`, `riddim.recentPlaylists`, `riddim.skippedSignIn`,
`riddim.showRemaining`, `riddim.np.layout`, `riddim.np.theatreQueue`,
`riddim.np.coverVideo`, `riddim.lyricNudge` (per-song lyric offset),
`riddim.beatgrid` (beat grid cache), `riddim.blends` (Combine artists),
`riddim.party.mode`, `riddim.party.room` (code + host token),
`riddim.resume-after-update`.

**Phone (`myriddim.*`, shared with the old page):** `myriddim.remoteBase`,
`myriddim.remoteToken`, `myriddim.device`, `myriddim.playTarget`,
`myriddim.lastState`, `myriddim.syncTag`, `myriddim.partyGuest`,
`myriddim.searchSource`, `myriddim.recentPlaylists`, `myriddim.blends`,
`myriddim.crossfade`, `myriddim.dj`. Cookie `myriddim_remote`. IndexedDB
`myriddim-offline` v3 (stores `tracks`, `playlists`, `cache`, `auth`, `queue`).

**Backend SQLite (`stats.db`):** listens (with real listened seconds since
PR #15), `track_palettes` (song colours, since PR #20), plus existing tables.

---

## 7. History: stages and PRs

All merged to `main`. Dates are 17-18 December 2026.

| PR | What | Key files |
|---|---|---|
| Stage 1 | Playback shell (engine, player, router, search, Welcome) | see HANDOFF.md |
| Stage 2-3 | Browse & Library; Lyrics, Now Playing, Theatre | pages, LyricsPanel, NowPlaying, Theatre |
| #2 | **Stage 4**: Sound sheet (gapless/crossfade, 0.5-2× speed with pitch kept, levelling, Autoplay, Smart shuffle, sleep timer with 8 s fade, 10-band EQ), Settings sheet (`Ctrl+,`), Profile, Downloads page, phone pairing popover + QR | `engine.js` (bus, `setEq/setLevelling/setRate`), SoundSheet, SettingsSheet, Profile, Downloads, PhoneButton; deps `@tauri-apps/plugin-autostart`, `qrcode` |
| #3 | **Stage 5**: phone app rebuilt in Svelte, built single-file | `src/mobile/**`, `vite.mobile.config.js`, `backend/static/mobile.html` |
| #4 | Video backdrop from the music video, letter-by-letter lyrics (superseded by #12 and #18) | Ambient, BackdropVideo |
| #5 | **Stage 6**: Party mode (host) | `stores/party.svelte.js`, `pages/Party.svelte`, PartyPill, PartyRequests, PartyConfirm |
| #6 | Desktop shortcut reliably opens Riddim (reuse running instance, launcher mutex, no autostart in debug) | `Start-Riddim.ps1`, `src-tauri/src/lib.rs` |
| #7 | **Polish**: screen sizes (2-9 cards, 3200 px max, rail under 1280, compact under 900), keyboard map + `?` sheet, offline/empty states, performance, Windows installer + Actions, phone fixes (manifest "Riddim", per-page manifest `?app=`, SW scope per page, phone search/lyrics over tunnel, guest search) | `shortcuts.js`, ConnectionBanner, `build-installer.ps1`, workflow, `test_phone_surface.py` |
| #8 | X really quits; backend tree killed with `taskkill /T /F`; `keepInTray` setting | `lib.rs`, settings, TitleBar |
| #9 | **Update button** (section 8) | `backend/updater.py`, UpdatePill, `stores/update.svelte.js` |
| #10 | Broken album art: `artwork()` no longer adds `?w=&h=&resize=fit`, `art()` strips them, `no-referrer` meta, image fallback | `app.py`, `format.js`, `index.html`, `imageFallback.js` |
| #11 | Reliable YouTube/SoundCloud search and playback, PC source switch | `ytdlp_options()`, `providers/soundcloud.py`, `test_search_reliability.py` |
| #12 | Lyrics: Apple Music style sweep; Musixmatch rich sync; syllable `parts` | `WordLyrics.svelte`, `lyrics_yrc.py` |
| #13 | Media keys + Windows overlay, phone lock screen card, **phone remote bridge restored** | `tauri.conf.json`, `stores/remote.svelte.js`, phone `app.svelte.js` |
| #14 | Endless Home feed, mixes, Combine artists, Jump back in | `/api/home/feed`, HomeFeed, ArtistMixer, `blends.svelte.js`, phone `feed.svelte.js` |
| #15 | Riddim Wrapped (week/year, share cards) and real listen time | `backend/wrapped.py`, `pages/Wrapped.svelte`, `wrapped/cards.js`, phone Wrapped, `listens.js` |
| #16 | Quick add to playlist/queue from any song, playlist editing, phone Add sheet + Edit | PlaylistPicker, AddSheet, `/api/playlist/move-track` |
| #17 | Smart radio, DJ transitions, queue in Theatre | `beatgrid.js`, `djplan.js`, `radio.js`, `radio.svelte.js`, QueueList |
| #18 | Lyrics in sync (latency, intro offset, nudge), 4K looping backdrop, Music video on the cover | `lyricsync.svelte.js`, LyricNudge, `/api/media/backdrop`, CoverVideo, BackdropVideo |
| #19 | Bigger, editable queue (PC and phone) | QueueList, SidePanel, phone QueueSheet |
| #20 | Song right-click menu everywhere; "Unknown artist" fix | `songMenu.js`, `track_palettes`, `repair_placeholder_listens` |
| #21 | Instant play: warm streams before the click | `/api/stream/warm`, `src/lib/warm.js` |
| #22 | Backdrop clips really get cut (yt-dlp in-process), diagnostics, lyrics on first open | `backend/media_engine.py`, `src/lib/diag.js`, `Diagnostics.svelte`, `lib/lyrics.js`, `stores/lyrics.svelte.js`, `stores/backdrop.svelte.js` |
| #23 | This spec | `docs/RIDDIM-SPEC.md` |

---

## 8. Feature details

### Playback engine and Sound
- Two decks with gain nodes → bus (EQ, levelling, rate, only inserted while
  on) → master gain + analyser. True gapless (join ≥98%) and equal-power
  crossfade. `bassLevel()` drives the beat pulse.
- Modes: Gapless, Crossfade, **DJ mix** (PR #17). "DJ mix on radio" (on by
  default) makes radio stations always mix like a DJ while albums stay gapless.
- Stream URLs cached 30 min front end; next song preloaded 40 s before the end.
- Listens: POST `/api/track/listen` after 30 s, then
  `/api/track/listen/progress` every minute and on song change.

### DJ transitions and smart radio (PR #17)
- `beatgrid.js` decodes each song, finds tempo, beat phase, downbeat (kick
  energy), intro/outro, leading/trailing silence; cached in `riddim.beatgrid`.
- `djplan.js`: **beatmatch** if tempos within 8% (half/double count): next
  song plays at outgoing tempo, downbeats aligned on a bar, bass swap halfway,
  then tempo glides back. **phrase**: equal-power blend on a bar, skipping
  silence. **cut**: iPhones (no page volume control) drop in on the downbeat.
- Engine `dj` mode starts the next song silently 1.2 s early, phase-locks with
  a silent seek, then tiny rate nudges (pitch kept). Measured 2.2 ms median.
- Radio: a lone song (nothing queued) becomes an endless station, gated by
  **Autoplay** (on by default). "Start radio" in every song menu. Top-ups from
  `/api/mix/<id>`; skips played/queued songs and alternate uploads; no artist
  twice in a row, max two per batch; an artist skipped in the first 30 s rests
  for 15 songs; seed rotates (liked on station / current / original every third).
  Queue shows "Radio · Song" with Stop. Phone has the same (`S.radio`, `S.dj`,
  "DJ transitions" switch in the Play on sheet).
- Fixed: pausing or seeking during a crossfade left the old song playing.

### Queue (PRs #17, #19)
- `QueueList.svelte` shared by side panel and Theatre. Panel widens to ~480 px
  on the Queue tab; Theatre queue 340-520 px, toggled by chip or `Q`.
- 64 px rows: cover click plays, pointer drag with auto-scroll, Play next,
  Move up/down, Remove. Alt+↑/↓, Delete, Enter, ↑/↓. Shuffle up next, Clear
  with Undo (autoplay waits until the next song after a clear). "radio" tag.
- Phone sheet 90% tall, 72 px rows, haptics, Play next, Shuffle, Clear.

### Search (PR #11)
- All yt-dlp calls use `ytdlp_options()` (Deno/Node/Bun JS runtimes,
  `remote_components ejs:github`, retries/timeouts). `yt-dlp-ejs==0.8.0` pinned.
  Audio ladder has a last `android_vr` pass. (The old `js_engine` option was
  never real.)
- `/api/search` order: account → signed-out YT Music → fresh signed-out client
  → yt-dlp `ytsearch`. Stale cache up to 30 min, else 503 + retryable. Limit
  24 per 10 s. **Search works signed out.**
- SoundCloud: client id auto-scraped and refreshed on 401/403; retries on
  429/5xx; streams progressive → HLS MP3 → HLS AAC with correct MIME;
  `track_authorization` sent; `/api/soundcloud/audio` joins HLS in parallel,
  caches 4 songs, supports Range; encrypted-only answers 410.
- PC: YouTube/SoundCloud switch on Search + source button in the search bar;
  falls back to the other source with a note. GETs retry once on 429/5xx;
  player retries a stream once before skipping.
- Phone searches `filter=songs` only; the published page falls back to its own
  `/api/yt`, `/api/sc`.

### Instant play (PR #21)
- `POST /api/stream/warm {ids}` (max 8), 2 workers, dedupe, skips cached or
  unavailable, resolve only. Results go into the 3-hour `audio_stream_cache`.
  `_cached_stream_url` holds a per-song lock so a click during warm-up waits.
- Launch warms the last 3 played. PC warms on 120 ms hover, top 3 results,
  next 3 queue songs. Phone (paired) warms top 3 results and next 2.

### Lyrics (PRs #4, #12, #18)
- `/api/karaoke-lyrics` → `{source, precise, lines:[{start,end,text,
  words:[{text,start,end,parts?}],gapAfter}], duration, duration_delta}`.
  Word-timing order: **NetEase YRC → Musixmatch rich sync → cadence estimate**
  (Sami chose Musixmatch; it uses the unofficial desktop-app anonymous token,
  quiet failures, 10 min backoff on captcha/rate limit, cached per song, same
  title/artist check as NetEase). Tokens with no space join into one word with
  timed `parts` (syllables); CJK stays per character.
- `finishLines` gives each word a `letters` array (vowels 2.2×, consonants 1×,
  punctuation 0, CJK 1.6×).
- `WordLyrics.svelte`: one soft-edged sweep per word at the measured x of the
  letter being sung, near-white fill, sung words rise and glow. Letter
  positions measured once per active line (and on resize).
- Sync (PR #18): clock subtracts `AudioContext.baseLatency + outputLatency`
  (cap 0.6 s). If the upload is >2.5 s longer than the matched recording,
  `/api/video-offset` finds where the song starts and everything shifts. Nudge
  control ‹ +0.2s › in 0.1 s steps per song (`riddim.lyricNudge`); tap to reset.
- `precise:false` shows "Estimated timing"; `gapAfter` shows breathing dots.
- Loading (PR #22): `/api/lyrics` and `/api/karaoke-lyrics` are fetched in
  parallel; line lyrics show first, word timing replaces them when ready
  (35 s timeout). The intro shift runs afterwards and never blocks showing
  lyrics. One quiet retry before an error; a result whose word timing errored
  isn't cached. `LyricsPanel` reads the store status untracked (it used to
  re-run the load on every status change, the first-open bug).

### Now Playing, Theatre, backdrop (PRs #4, #18)
- Now Playing (`F`, or click artwork): layouts Lyrics / Cover / Cinematic
  (`V` cycles). Theatre (`T`/F11): muted video synced to audio
  (`/api/track-video`, `/api/video-stream`, `/api/video-offset`) with queue.
- **Backdrop (current approach, PR #18):** looping 14 s clip cut by the backend:
  `/api/media/backdrop?quality=max` → yt-dlp `bestvideo` up to 2160p VP9,
  fallback 1080p H.264, from 0:30 (or start for short videos), cached as
  `<id>-v2-max.mp4`. Uses the official video if `/api/track-video` finds one,
  else the track's own video. Front end polls while it's being cut. Now
  Playing plays it full-size (dimmed in Lyrics/Cover) with the album colour
  blended over; Ambient shows it softly when Now Playing is closed. Plays and
  pauses with the music. Setting: Appearance › Video backdrop.
  Phone: v2 clip ≤1080p H.264, cache cap 24 MB.
  (PR #4's approach failed because `/api/video-stream` serves progressive
  files, mostly 360p or none.)
- **Clip cutting (PR #22, `backend/media_engine.py`):** yt-dlp runs
  in-process with `ytdlp_options()` (it used to call a `yt-dlp` program on
  PATH, which a pip install usually doesn't have, so clips were never made).
  With ffmpeg: 14 s from 0:30, up to 4K. Without ffmpeg: picks an MP4 video
  stream (up to 2160p for `quality=max`) and fetches the first ~14 s in 8 MB
  byte ranges; players jump back to 0 at `clipSeconds`. `/api/media/backdrop`
  reports `status`, `step`, `error` per job; `GET /api/media/diagnostics`
  gives yt-dlp version, ffmpeg path, last 15 jobs, cached clip count. Front end
  polls up to ~4 minutes and stops early on `failed`. The first clip for a
  song can take a minute or two.
- **Diagnostics:** Settings › About › **Copy diagnostics** copies a report
  (current track, backdrop and lyrics state, tools, clip jobs, last 120
  backdrop/lyrics events from `src/lib/diag.js`). Nothing is sent anywhere.
  Ask Sami for this report when the backdrop or lyrics misbehave.
- **Music video on the cover:** when there is an official video, a "Music
  video" button on the cover plays it muted and synced in the cover's place;
  remembered in `riddim.np.coverVideo`.

### Home (Stage 2 + PR #14)
- Time-aware hero (London time), then shelves: Quick picks, **Jump back in**
  (recent playlists then songs), Mixes, Forgotten favourites, Your playlists,
  Discover, Top artists, New releases.
- Endless feed: `GET /api/home/feed?page=N` (40 pages, ≤2 provider searches a
  page, 5 min cache, 429s waited out): YT Music home shelves, mix cards,
  "Because you listen to …", genre shelves, older history.
  `_normalize_ytm_home()` shared with `/api/ytm/feed`.
- Mixes (artist blends, song radios, genre mixes) are built only on tap via
  `/api/mix/compile`, `/api/mix/<id>`, `/api/home/recommendations?genre=`.
- Combine artists: pick 2-5 artists, Create mix; saved under "Your blends"
  (`riddim.blends` / `myriddim.blends`).

### Song actions (PRs #16, #20)
- Hover bar on rows (Add to playlist, Play next, Add to queue) and on song
  cards. `PlaylistPicker`: recent first, check if already in, type to filter,
  Enter creates a new playlist. Duplicate → "Already in …" + Add again; Undo.
- Own playlists: drag reorder, × remove with Undo, Alt+↑/↓, Delete, Move to
  top/bottom. Optimistic, rolls back if YouTube refuses.
- Backend: `POST /api/playlist/move-track`; rows carry `setVideoId`;
  `add-track` returns 409 `{duplicate:true}` unless `allow_duplicate`.
- Right-click menu everywhere (`use:songMenu`): Play, Play next, Add to queue,
  Start radio, Like, Add to playlist, Go to artist, Go to album, Copy link.
- "Unknown artist" fix: `POST /api/palette/<id>` used to insert fake listens;
  colours now in `track_palettes`; start-up repair
  (`repair_placeholder_listens`) deletes fakes and fixes stand-in names;
  `toTrack()` reads `artists` lists, `{name}` objects, uploader/channel.

### Wrapped (PR #15)
- `GET /api/stats/wrapped?period=week|year&offset=N` (weeks Mon-Sun, UK time,
  BST rule written out so no tzdata on Windows), `GET /api/stats/wrapped/art?u=`
  (cover proxy for the canvas; Google/YouTube/SoundCloud hosts, https, 3 MB),
  `POST /api/track/listen/progress`.
- Desktop page with Week/Year, tops, highlights, four 1080×1920 share cards
  (Copy/Save image). Phone: Home button, swipeable cards, native Share.

### Party mode (Stage 6, PR #5)
- Toggle: avatar menu, `Ctrl+Shift+P`, Settings › Party. When off nothing
  renders. Turning off with guests asks first, then closes the room.
- Polls `/api/party/state` every 2 s; approved requests appended via
  `appendTracks` tagged `requestedBy`, priority moved next; waiting songs
  reorder by priority then votes; `/api/party/played` on every change; passed
  guest skip vote calls `next()`. No backend changes.
- Guests reach `/party` via the tunnel phone link; otherwise LAN address
  (needs `YTM_BIND_HOST`).

### Phone remote bridge and media controls (PR #13)
- `src/lib/stores/remote.svelte.js`: desktop publishes `/api/remote/state` on
  every change (and every 5 s while playing), long-polls
  `/api/remote/wait?since=`, runs all `REMOTE_ACTIONS` (including
  `play_next`) and acks. The rebuilt desktop had lost this until #13.
- Windows media keys, headset buttons and the media overlay work through
  MediaSession via the WebView2 flag (section 4).
- Phone card: end of list pauses on the last song instead of clearing.
  iOS: muted-song keeper, no seek handlers (they replace prev/next).
  Android: unmuted 10 s silent loop following desktop play/pause.

### Update button (PR #9)
- Checks 15 s after opening and every 3 h. Update pill in the title bar plus
  Settings › About (Check / Update now, incoming changes).
- `backend/updater.py`: `git pull --ff-only` (refuses hand-edited tracked
  files or diverged history; untracked files are fine), then only what
  changed needs: `npm install`, `pip install -r backend/requirements.txt`
  (backend's own Python), `npm run build` (only if `dist/` exists); writes the
  launcher's `.riddim-deps` stamps. Backend restarts itself if `backend/`
  changed; window reloads and resumes the song (`riddim.resume-after-update`).
- Routes: `GET /api/system/update/check`, `GET /api/system/update/status`,
  `POST /api/system/update` (local-only + nonce from `/api/system/update/nonce`).
- Installer builds report `mode: "packaged"`; TODO for
  `@tauri-apps/plugin-updater` in `stores/update.svelte.js`.
- Known: `npm install` can fail while Vite holds esbuild on Windows; the UI
  then says quit and reopen from the shortcut.
- **Implication for Freebuff:** never leave hand-edited tracked files in
  Sami's checkout, or the Update button refuses to run.

### Launcher (PRs #6, #8)
- Shortcut → `scripts/Start-Riddim.ps1` → `npm run tauri dev`. If `riddim.exe`
  is running and 5193 is up, it starts the exe again and the single-instance
  plugin focuses the window. A named mutex ignores clicks during a start.
- Debug builds don't register start-at-sign-in (and remove old entries).
- X quits by default and kills the backend tree (venv launcher, tunnel
  helpers, Chrome login).

### Polish (PR #7)
- Cards per row from actual width (2 to 9), content max 3200 px centred;
  under 1280 px icon rail, volume behind button, no Album column; under 900 px
  compact player, panel tabs become a dropdown. Compact density.
- Keyboard: `?` sheet; Space play/pause, ←/→ seek, Ctrl+←/→ prev/next, ↑/↓
  volume, `Q` queue, `Y` lyrics, `F` Now Playing, `T` theatre, `V` layout,
  `Ctrl+K` search, `Ctrl+B` sidebar, `Ctrl+,` settings, `Ctrl+Shift+P` party.
- Performance: blur a 1/8-size image instead of big live CSS blurs;
  `content-visibility` on long lists; `srcset`; animations pause when hidden.

---

## 9. Published phone site (freebuff.site)

- URL `https://myriddim-remote-as394t.freebuff.site`. Its **worker source
  (routes `/api/registry/*`, `/api/yt/*`, `/api/sc/*`, `/api/debug/sync`,
  `/api/media/backdrop`) is not in this repo**; it lives only in the local
  Freebuff Desktop project (id `desktop-194bacae…867`).
- A Sites deploy replaces the whole site, worker included, so **updates must
  come from that Desktop project only. Never deploy it from a fresh chat or
  another project.**
- Update procedure every time `backend/static/mobile.html` changes:
  1. `git pull` main and check the commit and the sha256 of
     `backend/static/mobile.html` (the publish prompt gives both).
  2. Replace `web/public/index.html` in the Desktop project with that file,
     byte for byte. Do not rebuild.
  3. Bump the cache name in the site's own `mobile-sw.js` by one
     (e.g. `myriddim-remote-v7` → `v8`). Change nothing else.
  4. Leave the worker, manifest, `mobile-icon.svg`, `jsQR.js` alone.
  5. Redeploy; check the page title "Riddim", `/mobile-sw.js` shows the new
     cache name, `/api/registry/health` answers `{"ok": true}`.
- Last publish prompt: `/mnt/project-files/prompts/freebuff-publish-batch2.md`
  (main `472d796`, mobile.html 390,136 bytes, sha256 `6e3c9913…077b`).
  Since then PR #22 changed the page again (see section 10 for its hash).
  Earlier: `freebuff-publish-batch.md`, `-polish.md`, `-stage5.md`.
- Worth checking in that worker (from PR #11): SoundCloud client-id refresh on
  401/403, `track_authorization` on transcoding URLs, and real 429/5xx (not
  200) on failure so the page retries.
- `web/public/index.html` is also what the failing backend test wants; the
  repo has no copy.

---

## 10. Most recent work

PR #22 (merged 18 December, 03:03 UTC) fixed why the 4K backdrop never
appeared and why lyrics only loaded on the second open, and added the
Copy diagnostics report (details in section 8). It is **not yet confirmed on
Sami's PC**: if the backdrop still doesn't show, get the diagnostics report
first rather than guessing. The phone page changed in #22, so the published
site needs the section 9 update (main `17894b9`, `backend/static/mobile.html`
390,242 bytes, sha256 `9f9360e4…ecf13d`).

---

## 11. Open issues and untested items

Known broken or open:
- 4K backdrop and lyrics first-open fixes (PR #22) not yet confirmed on
  Sami's PC; use Copy diagnostics if either still fails.
- `test_phone_page_and_web_copy_are_identical` fails (no `web/public/index.html`).
- `npm run check` fails on the TS 7 tooling error.
- Packaged installer builds can't self-update yet (plugin-updater TODO).

Built and tested only with mocked APIs; **needs checking on Sami's PC or
phones:**
- Anything hitting YouTube, YT Music, SoundCloud, NetEase, Musixmatch, Google
  image hosts: search fallbacks, SoundCloud HLS, Musixmatch token, backdrop
  clip cutting, `/api/video-offset`, instant-play warm-up timing, album art fix.
- DJ transitions on real songs.
- Windows-only behaviour: launcher fixes, X quits and kills the backend tree,
  media keys/overlay, Start with Windows, the installer.
- Real phones: pairing over the tunnel, play on phone/computer, iOS audio,
  lock screen card (iOS removes it after the paused PWA is suspended; Android
  card swipeable only while paused), phone queue sheet, Add sheet, Wrapped share.
- 6K monitor layout.

---

## 12. Working checklist for Freebuff

1. `git status` must be clean and `git log -1` should be `17894b9` or later
   on `main`. Make a branch for your work.
2. Read the files you touch end to end; keep existing behaviour and storage
   keys.
3. If you touch `src/mobile/` or shared code (`WordLyrics`, `lib/lyrics.js`,
   `format.js`, `palette.js`, tokens/global CSS, `Icon`), run
   `npm run build:mobile` and commit `backend/static/mobile.html`.
4. Run `npm run build`, `npm run test:js`, backend pytest (expect only the one
   known failure), and try it in the real app.
5. Report what works, what you could not test, and ask Sami before merging.
   If the phone page changed, the published site needs the section 9 update.
