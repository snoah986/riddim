# Phone page parity checklist (Stage 5)

Every feature, view, API call, storage key, timer and edge case in the old
`backend/static/mobile.html` (backup: `docs/legacy/mobile.html`), and where it
lives in the Svelte rebuild (`src/mobile/`). `[x]` = ported and checked.

## Storage keys (identical names, so paired phones keep working)
- [x] localStorage `myriddim.remoteBase`, `myriddim.remoteToken`, `myriddim.device` (JSON `{id, secret}`)
- [x] localStorage `myriddim.playTarget` (`phone` | `desktop`, default phone)
- [x] localStorage `myriddim.searchSource` (`youtube` | `soundcloud`, default youtube)
- [x] localStorage `myriddim.lastState` (`{track, duration, time, at}`), read on open for instant restore
- [x] localStorage `myriddim.crossfade` (fallback fade seconds, default 4, max 12)
- [x] localStorage `myriddim.partyGuest` (`{id, token, name, role, code}`)
- [x] sessionStorage `myriddim.syncTag` (`ph-xxxxx`)
- [x] cookie `myriddim_remote` (Path=/, 180 days, SameSite=Lax, Secure on https)
- [x] IndexedDB `myriddim-offline` v3, stores `tracks`, `playlists`, `cache`, `auth`, `queue` (all keyPath `id`), `onversionchange` closes, `onblocked` toast
- [x] `auth` record `{id:'device', token, device, savedAt}`
- [x] `cache` keys: `playlists`, `playlist:<id>`, `art:<id>` (data URL), `lyrics:<id>`, `loop4k:<videoId>` (blob per video, newest 3 kept; old `loop:<id>` clips are replaced)

## Boot, hosts and base URL
- [x] `/api/registry/health` decides registry mode (published host at `/`)
- [x] `resolveBase()`: scanned direct link first, desktop = saved base or own origin, registry = `/api/registry/lookup?device_id&secret`, else last known
- [x] `resolveCode()` via `/api/registry/code?code=` in registry mode
- [x] Hash `#c=123456` (link code) and `#u=<url>` (direct player address)
- [x] Boot order: token → link code pairing → saved device resume loop (every 5 s, registry only) → standalone (registry, no token: play target forced to phone) → pair overlay
- [x] Restore order: localStorage token → `myriddim_remote` cookie → IndexedDB `auth` → resume with device secret
- [x] `hashchange` re-pairs with a new link while the app is open
- [x] `visibilitychange` (visible): reset clock, re-resolve base, sync; no token → restoreAuth
- [x] `online` event: sync or restoreAuth
- [x] `pagehide` clears timers
- [x] 9 s fallback: "Unable to connect to host" box when nothing answered and the phone was never paired; Retry reloads
- [x] `ios` class on `<html>` for iPhone/iPad (incl. iPadOS desktop UA)

## Pairing
- [x] 6-digit code entry (numeric, `one-time-code`, Enter submits), "Pair phone" / "Pairing…"
- [x] `POST /api/remote/pair {code}` → token, device_id, device_secret; `disabled` → "Phone control is off in the player…"
- [x] Five tries 2.2 s apart with "Still connecting… (n/5)"; stops early on "off in the player"
- [x] On success: persist token (localStorage + cookie + IndexedDB), clear hash, stop timers, start polling, toast "Phone paired"
- [x] QR scan: lazy `jsQR.js` (relative path), rear camera, `dontInvert`, reads `#c=` and `?u=` or a bare 6-digit code, "That is not a myriddim code."
- [x] Scanner errors: did not load / no camera access / camera blocked → toasts
- [x] Overlay modes: pair, `pairing` ("Pairing this phone" / "Hold on"), `resume` ("Reconnecting" / "This phone is already paired"), Try again button
- [x] Try again: re-pair with the pending code, or resume; explains "Still offline…" / "Still no answer…"
- [x] `POST /api/remote/resume {device_id, device_secret}`
- [x] Unpair (confirm) → forget token, device, cookie, IndexedDB auth, timers, state
- [x] 401 on a token call → one resume attempt, then "The player was locked. Enter its new code."

## Requests
- [x] Every request sends `X-Remote-Token` when a token exists; audio URLs carry `?token=`
- [x] Timeout 20 s default, GET retries once (500 ms), 5xx retry once (400 ms), 429 waits `retry_after` (0.7–6 s) once
- [x] `/api/debug/sync` diagnostic lines (`<syncTag> …`), never retried, never awaited

## Remote control
- [x] `/api/remote/state` poll every 3 s (skipped while playing locally or while long-polling), 12 s timeout, no retry
- [x] `/api/remote/wait?after=<updated_at>&timeout=9` long-poll, 16 s timeout, 3 misses → offline tick
- [x] Offline ticks: back-off resync (1.2 s × ticks, max 6 s), re-resolve base on a miss, registry reconnect loop every 5 s
- [x] Out-of-order reads dropped (generation), older `updated_at` dropped, 1.5 s scrub hold
- [x] Stale after 12 s without a fresh stamp → "Computer offline"; clock stops
- [x] Steady now-playing row (no-track and late-copy reports keep the committed song)
- [x] Connection badge: Playing here / On this phone / Reconnecting… / Computer offline / Connected / Not paired; tap to reconnect
- [x] `POST /api/remote/command` actions: `set_playing`, `previous`, `next`, `seek` (80 ms debounce), `set_volume`, `toggle_shuffle`, `toggle_repeat`, `play_track`, `queue_track`, `play_next` (new: queue right after the current song), `queue_remove`, `queue_move`, `queue_clear`; commands chained in order; offline toast
- [x] Progress interpolated every 250 ms between reads, never jumps back < 2.5 s
- [x] Optimistic shuffle/repeat flip

## Play on: This phone / Computer
- [x] Device pill + sheet, Computer row hidden when not paired, toasts on change
- [x] Switching to Computer stops local playback
- [x] Taps follow the target (phone = local queue, computer = `play_track`); offline computer falls back to saved/cloud copy

## Local playback
- [x] `local-audio` / `fade-audio` decks, silent-WAV unlock on first touch
- [x] Crossfade: desktop's `crossfade_seconds` when it sends `crossfade:true`, else `myriddim.crossfade`, else 4 s; not on repeat-one or last song; timer-based (works with screen locked); handover deadline
- [x] Preload next song on the idle deck
- [x] Stall watch every 2 s; retry play up to 5 times; "Tap play to start the sound"
- [x] Ended: preview stops ("30s preview ended"), repeat one, repeat all wraps, else next
- [x] Error: skip with toast, cloud refusal wording, stop after 3 errors / single song
- [x] Sources: saved blob → SoundCloud (desktop or cloud parts) → cloud `/api/yt/audio/<id>` → desktop `/api/proxy/<id>?audio=1&token=`
- [x] Local queue edit: move, remove, clear; shuffle reorders the rest
- [x] Stopping local playback hands back to the computer (sync + wait)

## Lock screen / background
- [x] Media Session metadata (https art only, ytimg fallback), handlers play/pause/stop/seekbackward/seekforward/seekto/previoustrack/nexttrack for both modes
- [x] Position state for local and mirrored desktop playback
- [x] `mirror-audio`: muted proxy stream of the desktop song, silent 2 s WAV loop fallback, retry on touch, re-seek when > 3 s off
- [x] Page title mirrors the song while the computer plays
- [x] Backdrop clips from `/api/media/backdrop?trackId=&quality=max` (up to 4K; polls while the desktop cuts each one, cached newest 3 in IndexedDB, max 80 MB each); on Wi-Fi the phone searches for up to 3 more versions of the song and cycles up to 4 clips for as long as the song plays, crossfading each clip into the next; on other networks one clip loops; shown behind the app and full player for every song; standalone/offline/no clip falls back to moving cover art

## Screens
- [x] Bottom tabs: Home, Search, Library, Offline, Now, Party (only in a party)
- [x] Mini player (art, title, artist, play/pause) opens the full player
- [x] Home: greeting, search shortcut, Quick picks (Liked or first playlist), Moods and moments chips, Your playlists, Saved on this phone; cached first
- [x] Search: YouTube / SoundCloud switch, `/api/search`, `/api/soundcloud/search`, cloud `/api/yt/search`, `/api/sc/search`; YT/SC tag, 30s preview / not available tags, add to queue, download; source-specific empty and error lines
- [x] Library: chips All / Playlists / Albums / Downloaded / Recaps, A–Z sort, cached first, warm cache for 8 playlists, saved fallback, retry
- [x] Playlist view: Shuffle, Play all / Play on phone, Download all, per-song download, saved copy fallback
- [x] Offline: Saved / Downloading views, progress card, Pause/Resume, Retry failed, Clear, saved playlists (play, delete keeping shared songs), loose songs, Scan QR code, Install app, Unpair
- [x] Full player: art, title/artist/album, "30s preview" note, scrubber, shuffle/prev/play/next/repeat, volume, search, queue, download, more menu, device pill
- [x] More sheet (also on long-press of any song row, 460 ms, vibrate): Download, Play on this phone, Play on computer, Add to queue, Up next, Lyrics
- [x] Queue drawer: drag grip to move, ✕ to remove, Clear queue, tap to play
- [x] Lyrics: `/api/lyrics` (retry without duration), cached offline (synced, non-estimated only); auto-scroll active line
- [x] Ambient colour from the cover
- [x] Toasts (2.6 s)

## Downloads
- [x] Queue in IndexedDB, two lanes, serialised claims, 3 attempts, `Download stalled`, cloud refusal wording
- [x] Desktop `/api/proxy/<id>?audio=1&file=1`; cloud `/api/yt/file/<id>` (90 s stall), SoundCloud blob
- [x] Saves art (data URL ≤ 400 KB) and synced lyrics with the song
- [x] Resume on boot, watchdog every 8 s, restart on visibility, busy dot on the Offline tab

## Party guest
- [x] `?party=` / `?room=` opens the join overlay (name, max 24)
- [x] `POST /api/party/join` → `myriddim.partyGuest`; saved guest rejoins on open
- [x] `GET /api/party/queue?code&guest_id&guest_token` every 1.5 s; 401 → removed
- [x] `POST /api/party/request` (play next option, cooldown ring, quota, muted role), `/api/party/vote`, `/api/party/skip`
- [x] `guest_token` sent on every guest call
- [x] Party search uses `/api/search`

## Install / service worker
- [x] `beforeinstallprompt` / `appinstalled`, iPhone Share hint
- [x] `/mobile-sw.js`, scope `/mobile` under `/mobile`, else `/`
- [x] Manifest link `/mobile-manifest.webmanifest`, apple touch icon `/mobile-icon.svg`, standalone meta tags

## Deliberate differences
- **Look:** rebuilt on the desktop design system (OLED black, glass, album tint with ice-blue fallback, ambient wash, Inter Display). Title and copy say **Riddim**; storage names keep `myriddim` so existing phones stay paired.
- **Lyrics:** shown inside the full player with word-by-word fill (the desktop's `WordLyrics`). `/api/karaoke-lyrics` is tried first for word timing; where the host refuses it (a tunnel answers 403), the old `/api/lyrics` path runs exactly as before. Unsynced text now shows instead of "unavailable".
- **Playlist view** is a page pushed over the current tab instead of a drawer; the old Discover drawer's content (quick picks, moods, playlists) lives on Home, as it already did.
- **Pair overlay** can be closed when the phone is already paired or runs standalone, and never covers a party guest (the old page had no way to dismiss it, and showed it over the guest view).
- **"Unable to connect" fallback** no longer appears on the published site in standalone mode (no computer is expected there).
- **Add to queue** on a song row only shows while paired (it sends to the computer).

## Checked
- Playwright at 390×844 and 430×932 with mocked `/api/*`: pairing → paired home → remote player → lyrics → Play on sheet → play on phone → search → queue → long-press menu → library → playlist → offline (download saved) → party join and request. No console errors (network 4xx from the mocks aside). Storage after pairing: `myriddim.remoteToken`, `myriddim.device`, `myriddim_remote` cookie, `myriddim.partyGuest`.
- Built file served by Flask at `/mobile`, `/remote`, `/party`: renders, pairing with phone control off shows "Phone control is off in the player…", service worker registers with scope `/mobile`.
