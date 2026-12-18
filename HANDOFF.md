# Riddim front-end rebuild — HANDOFF (read this first)

> **Up to date summary of everything built so far (PRs #2-#22, storage keys, phone surface, publishing the phone site, open issues): [`docs/RIDDIM-SPEC.md`](docs/RIDDIM-SPEC.md).**

You are continuing a half-finished rebuild. **Stage 1 (playback shell) is done and verified.** Your job: Stages 2–6 + polish.
Read `docs/DESIGN-SPEC.md` (approved by the owner — it is the source of truth for every visual/UX decision). This file tells you where things are and what is left.

## Hard rules (from the owner)
- Stack: **Svelte 5 (runes) + Vite 7 + Tauri 2**. Vite dev on **port 5193** (strictPort). Flask API on **127.0.0.1:5178**.
- **Do not rewrite backend routes.** If an endpoint is missing, ASK the owner before adding one. (Already approved & added: `GET /api/downloads/list`, `DELETE /api/downloads/<id>`, best-bitrate download format, intro/break-aware cadence lyrics, `backend/locale_guard.py`.)
- UK English (colour, favourite, centre), GBP, Europe/London time. App name **Riddim**. Contact: teerose017@gmail.com.
- No ads, no public charts, no "download from YouTube" feature. Highest-quality streams.
- Desktop first (Windows, 6K-wide monitor AND a laptop). Must feel native: correct scrolling, click, double-click, right-click menus everywhere; no text-select/drag of UI chrome.
- **Never show raw `Errno`/exception text in the UI.** Use `friendly()` in `src/lib/api.js`.
- Dark only. OLED black `#050506`, glass surfaces, album-tinted accent (fallback ice blue `#5CC8FF`), full ambient colour wash from the cover while playing.
- After each working stage: run `npm run build`, check in a browser, tell the owner what works and how to run it.

## Run it
```
npm install
python -m venv backend/.venv && backend/.venv/Scripts/pip install -r backend/requirements.txt   (Windows)
npm run dev            # Vite on 5193, proxies /api and /media -> 127.0.0.1:5178 (changeOrigin:false — backend's local_only checks loopback Host)
python backend/app.py  # or run from repo root as: python -m backend.app (app.py supports both import styles)
npm run tauri dev      # desktop app; Rust spawns the backend itself (debug: python backend/app.py, honours RIDDIM_PYTHON)
```
One-click: `scripts/Start-Riddim.ps1`; `scripts/Install-RiddimShortcut.ps1` makes Desktop/Start Menu shortcuts. Release backend: `scripts/build-backend.ps1` (PyInstaller onedir -> `backend-dist/`, bundled via `src-tauri/tauri.release.conf.json`).
Tests: `cd backend && python -m pytest tests` (35 pass; 2 failures are PRE-EXISTING in the original code: `test_search_requires_a_query` and `test_phone_page_and_web_copy_are_identical` which needs a missing `web/public/index.html`).
In Tauri, `API_BASE` = `http://127.0.0.1:5178` (CORS allows tauri.localhost). In dev it's '' (proxy).

## What exists (Stage 1 — done)
- `src/App.svelte` — layout grid (title bar / sidebar / main / side panel / floating player), global keyboard map, contextmenu+dragstart prevention, <1280px auto-collapse sidebar, side panel overlays below 2400px and pins at ≥2400px, listens for Tauri `tray-command` events.
- `src/lib/api.js` — fetch helpers + `friendly()` error mapper. Add new endpoint helpers here.
- `src/lib/audio/engine.js` — dual-deck Web Audio engine: true gapless + equal-power crossfade (1–12s). Verified: join level ≥98%. Events: advance, ended, time, buffer, state, waiting, deckerror, playerror. `bassLevel()` drives the beat pulse. Has master gain + analyser — **insert EQ / levelling nodes between deck gains and master** for Stage 4.
- `src/lib/stores/player.svelte.js` — queue, shuffle (keeps original order), repeat off/all/one, stream URL cache (30 min), preload next 40s before end, listen POST after 30s, likes, MediaSession (media keys/Windows overlay). Prefs in localStorage `riddim.player`.
- `src/lib/stores/ui.svelte.js` — router (`go(route, params)`, back/forward with scroll restore), sidebar collapse (Ctrl+B), panel open/tab (queue|lyrics|now), toasts, context menu.
- `src/lib/stores/session.svelte.js` — boot/offline/welcome/app phases, Chrome sign-in live steps, skip sign-in, sign out.
- `src/lib/stores/theme.svelte.js` — `applyArtwork()` extracts palette (`src/lib/color/palette.js`), sets CSS vars `--accent --accent-rgb --accent-ink --wash-1/2/3`, saves palette to backend.
- `src/lib/stores/search.svelte.js` — debounced search, tabs, recents; falls back to SoundCloud when signed out.
- `src/lib/menus.js` — `trackMenu()` right-click items. Items for later stages show a "arrives in Stage N" toast — **replace those with real actions**.
- `src/lib/format.js` — `toTrack()` normaliser (USE IT for every backend track), `art(url,size)`, `clock`, `bytes`, London `greeting()`.
- Components: TitleBar, Sidebar, SearchField, AvatarMenu, Player (+Sound popover with gapless/crossfade), ScrubBar, SidePanel (queue drag-reorder/undo), TrackRow, Ambient, ContextMenu, Toasts, Icon.
- Pages: Welcome (done — DO NOT rebuild, spec §12), Search (done), Home (Stage 1 hero only), Soon (placeholder for unbuilt routes).
- Styles: `src/styles/tokens.css` + `global.css` (classes: `glass btn-pill btn-accent btn-glass icon-btn scroll skeleton display`). Font: Inter variable (opsz) — "Inter Display" = `font-variation-settings:'opsz' 32` via `.display`.
- `tools/engine-test.html` — gapless/crossfade self-test (open via Vite, read `window.__result`).
- `src-tauri/` — frameless window, tray (play/pause/next/prev/open/quit), X quits by default (setting `keepInTray` hides to tray instead), backend stopped as a process tree on quit, autostart (`--hidden`), single instance. `cargo check --target x86_64-pc-windows-gnu` passes.

## Backend route map (all in `backend/app.py` — read the handler for exact JSON)
Home: `GET /api/home/quick-picks` → {title,tracks} · `GET /api/home/shelves?page=N` → {page,has_more,shelves:[{id,title,items}]} · `GET /api/home/recommendations` · `GET /api/home/stats-rotation` → {tracks} · `GET /api/stats/recent-history` → {tracks[+playedAt]} · `GET /api/stats/forgotten-gems` → {tracks[+plays,seconds]} · `GET /api/recommendations/smart-mix` → {mix:[…], discovery:[…]} (check key names) · `GET /api/recommendations/discover?seed_track_id=` → {recommendations} · `GET /api/artists/favorites` → {artists:[{id,name,thumbnail}]} · `POST /api/artists/favorite` {id,name,thumbnail} toggles · `GET /api/ytm/feed` · `GET /api/discover`, `/api/discover/artists` · `GET /api/moods`, `/api/moods/playlists` (mood rows HIDDEN by default per spec).
Library: `GET /api/playlists` → plain list [{id,title,count,thumbnail,owned}] + auto playlists, OR {cached:true,playlists} on auth failure (handle both) · `GET /api/playlists/recent` · `GET /api/playlist/<pid>` · `GET /api/album/<browse_id>` · `GET /api/artist/<browse_id>` · `GET /api/album/resolve`, `/api/artist/resolve` (name → id) · `GET /api/library/favorites` · `POST /api/library/favorites/toggle` · `GET /api/liked` · `GET /api/auto-playlists` · smart playlists `/api/playlists/smart*`.
Playlist editing: `POST /api/playlist/create|delete|edit|add-track|remove-track`, `GET /api/playlist/membership` (read bodies in app.py).
Playback: `GET /api/stream/<track_id>` · `/api/proxy/<video_id>` · `/api/soundcloud/audio/<id>` · `GET /api/mix/<video_id>` (autoplay/radio) · `POST /api/queue/artist-mix` · `POST /api/mix/compile` · `POST /api/track/listen`, `/api/track/rate`, `/api/stats/event`, `/api/scrobble`.
Lyrics/Video: `GET /api/karaoke-lyrics?…` → {source:'netease_yrc'(precise:true)|'cadence'(precise:false), lines:[{start,end,text,words:[{text,start,end}],gapAfter}]} · `GET /api/lyrics` (plain) · `GET /api/track-video/<id>`, `/api/video-stream/<id>`, `/api/video-url/<id>`, `/api/stream-video/<id>`, `/api/video-proxy/<id>` · `GET/POST /api/video-offset` · `/media/backdrop`-style loop fallback (grep `backdrop`).
Stats/Profile: `GET /api/stats/analytics?range=7|30|180|all` · `/api/stats/recap` · `/api/stats/monthly-top` → {month,totalMinutes,monthly,heavyRotation} · `/api/stats/export`.
Settings/system: `GET/POST /api/settings` · `POST /api/settings/cache/clear` · `GET /api/downloads`, `/api/downloads/list`, `DELETE /api/downloads/<id>` · `GET /api/diagnostics/report` · `GET /api/account` · `POST /api/auth/logout`.
Phone/remote: `GET /api/remote/access`, `POST /api/remote/access/start|code|pause|lock`, `POST /api/remote/pair|resume`, `GET/POST /api/remote/state`, `GET /api/remote/wait`, `POST /api/remote/command`, `/api/remote/commands/ack`, `/api/system/network-info`, `/api/system/public-url`. Served pages: `/mobile`, `/remote` (backend/static/mobile.html).
Party: `GET /api/party/state|queue`, `POST /api/party/create|close|join|request|vote|approve|reject|role|kick|settings|played|skip`. Page `/party`.

## Remaining work, in order
### Stage 2 — Browse & Library
1. **Home** (`src/pages/Home.svelte`): keep the time-aware hero (greeting + hero content change with London time of day). Shelves in this order: Quick picks (row grid, 4 cols) → Recently played → Mixes (16:9 cards, from smart-mix + /api/mix seeds) → Forgotten favourites → Your playlists → Discover → Top artists (circles, `/api/artists/favorites` or derive from history) → New releases (from `/api/home/shelves` / `/api/ytm/feed`). Horizontal shelves with snap scrolling, arrow buttons, wheel→horizontal only when shift. Skeletons while loading; hide empty shelves silently.
2. **Cards**: square glass cards, 20–24px radius, album-glow hover (box-shadow tinted from the card's own art), play button fades in bottom-right; right-click → menu; double-click plays.
3. **Album / Playlist / Artist pages**: full-bleed artwork header fading into the wash, big Inter Display title, Play / Shuffle / Like / ⋯ buttons, TrackRow list. Artist: top songs, albums, singles, favourite-artist toggle. Add routes in App.svelte routing (`ui.route` values `album`, `playlist`, `artist`).
4. **Library** page: filter chips (Playlists, Albums, Artists, Songs/Liked, Downloads) over a card grid; sort menu.
5. **Sidebar playlists** list + create/rename/delete (glass dialog) + "Add to playlist" submenu in `trackMenu()` using `/api/playlist/add-track` and `/api/playlist/membership`.
### Stage 3 — Lyrics, Now Playing, Theatre
1. Lyrics tab in SidePanel + full lyrics in Now Playing: auto-scroll active line, **word-by-word fill in the album tint** (CSS gradient `background-clip:text`, progress per word from engine time at rAF), click a word → `player.seek(word.start)`. For `precise:false` show a small "estimated timing" hint; respect `gapAfter` (show ••• breathing dots during instrumental gaps).
2. **Now Playing** (F or click artwork): cinematic full-screen — huge artwork left, lyrics right, wash behind, controls bottom. Esc closes.
3. **Theatre mode** inside Now Playing (T / F11 toggles, Esc exits): muted video synced to audio (`/api/track-video` + `/api/video-stream`, apply `/api/video-offset`), loop/backdrop fallback when no video. No pop-out window.
### Stage 4 — Sound, Settings, Profile, Downloads, Phone
1. **Sound sheet** (expand existing Sound popover into a compact glass sheet that fits without scrolling): Gapless/Crossfade (exists), volume levelling (DynamicsCompressor + per-track gain), 10-band EQ with presets (BiquadFilter chain; bypass when off), sleep timer (15/30/45/60/end of track, fade out), speed 0.5–2× (`preservesPitch=true`), autoplay toggle (when queue ends fetch `/api/mix/<lastId>`), smart shuffle (mix in recommendations).
2. **Settings**: glass modal sheet with side tabs (Playback, Appearance, Downloads, Phone & Remote, Account, Window, About). Appearance: density Comfortable/Compact, text size, Living ambient drift toggle, beat pulse toggle. Window: close to tray, start with Windows (`@tauri-apps/plugin-autostart` JS API — add the npm package). Persist via `/api/settings` + localStorage.
3. **Profile** page (avatar menu → Profile): stats from `/api/stats/analytics`, `/api/stats/recap`, `/api/stats/monthly-top`; range chips 7/30/180/all; top artists/tracks, minutes listened. No PIN.
4. **Downloads** page: list from `/api/downloads/list` (format badge Opus/AAC, size, saved date), remove (DELETE), clear all (`/api/settings/cache/clear`), disk usage bar. "Save for offline" in trackMenu.
5. **Phone pairing**: top-bar phone icon popover (status, QR of pairing URL — use backend/static/jsQR.js? no: that's a reader; add `qrcode` npm package to render), start/pause/lock, code; same controls in Settings › Phone & Remote.
### Stage 5 — Phone app ✅ done
Second Vite entry: `mobile.html` (repo root) + `src/mobile/main.js` + `src/mobile/MobileApp.svelte`. `npm run build:mobile` (`vite.mobile.config.js`, `vite-plugin-singlefile`) writes ONE self-contained file to `backend/static/mobile.html` (JS, CSS and Inter Latin inlined; `emptyOutDir:false`, so `jsQR.js`, `mobile-sw.js`, the manifest and icons are untouched). **Rebuild it after any change under `src/mobile/` or the shared code it uses, and commit the built file** — Flask serves it as is at `/mobile`, `/remote`, `/party`. Dev: `npm run dev`, open `http://127.0.0.1:5193/mobile.html` (helpers proxied to Flask).
- `src/mobile/lib/app.svelte.js` is the old page's engine ported line by line (pairing, registry/published host, remote state + long-poll, local playback with crossfade, lock screen + `mirror-audio`, backdrop loop). `downloads.svelte.js` (offline queue), `party.svelte.js` (guest, `guest_token` on every call), `lyrics.js`, `library.svelte.js`, `search.svelte.js`, `theme.svelte.js`, `storage.js` (all `myriddim.*` keys, cookie and IndexedDB names unchanged).
- Shared with desktop: tokens/global CSS, `Icon`, `WordLyrics` (now takes `clock` and `onseek` props; `LyricsPanel` passes the desktop player's), `lib/lyrics.js` (`finishLines` exported), `color/palette.js`, `format.js`. The desktop player store is NOT imported on the phone (it binds media keys at import).
- Old page backed up at `docs/legacy/mobile.html`; parity checklist in `docs/MOBILE-PARITY.md`; screenshots in `docs/stage5-screens/`.
- Open question for the owner: the missing `web/public/index.html` copy (test). Resolved in the polish pass: manifest is now "Riddim" and served per page (`?app=/remote|/party`), the service worker takes each page's own scope, and paired phones (plus Party guests, for search) reach `/api/search`, `/api/lyrics`, `/api/karaoke-lyrics` over the tunnel.
### Stage 6 — Party mode ✅ done
- `src/lib/stores/party.svelte.js`: mode flag (`riddim.party.mode`) and open room (`riddim.party.room` = code + host token) in localStorage. Polls `/api/party/state` every 2s while Party mode is on; approved requests go into the player queue via `appendTracks` (priority ones moved next with `moveItem`), tagged `requestedBy`; party songs still waiting are reordered by the room's order (priority, then votes); every song change is reported with `/api/party/played`; a passed guest skip vote calls `next()`. No player store changes, no backend changes.
- Toggle: avatar menu, `Ctrl+Shift+P`, Settings › Party. Turning off with connected guests shows `PartyConfirm` and then closes the room. When off nothing renders (sidebar item, pill, page, route all gated on `party.enabled`).
- `pages/Party.svelte` (start with Open/Approval + songs per guest; join code, QR, link, phone-link hint; requests; party queue with votes and skip votes; guests with role select and remove; rules), `components/PartyPill.svelte` (player pill + quick approval sheet), `components/PartyRequests.svelte` (shared list). Queue rows in the side panel show the guest's name.
- Guests reach `/party` through the phone link (tunnel) when it's on; otherwise the invite is the LAN address, which only works if the backend is bound to the LAN (`YTM_BIND_HOST`). Vite dev proxies `/party` to Flask.
### Polish ✅ done (see README: Screen sizes, Keyboard, Build the installer)
Responsive order from spec, 6K layout (max content width + bigger grids), Compact density, keyboard map complete (see spec shortcut table), focus rings, empty/offline states, performance (no live CSS blur on big areas — wash uses a pre-blurred 48px image), update README, `npm run build`, tauri build.

## Known facts / gotchas
- Search and most YT routes need sign-in; signed-out falls back to SoundCloud (provider not configured on the owner's machine yet).
- No search-suggestions endpoint and no "videos" search filter exist — ask before adding.
- Windows 11 Snap Layouts flyout doesn't appear with a custom title bar (accepted).
- Palette POST may fail if no listens row yet — ignore silently.
- Svelte 5: use `untrack()` inside effects that write state they read (Ambient had an infinite loop from this).
- `jsconfig.json` has checkJs false on purpose.
- Verify UI with Playwright + mocked `/api/*` routes (YouTube hosts may be unreachable in CI).
