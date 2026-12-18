# Riddim

Personal desktop music player: Svelte 5 + Vite front end, Tauri 2 shell, Flask backend.

| Part | Where | Port |
|---|---|---|
| Front end | `src/` | Vite on **5193** |
| Phone app | `src/mobile/` → `backend/static/mobile.html` | served by Flask at `/mobile` |
| Desktop shell | `src-tauri/` | — |
| Backend | `backend/` | Flask on **5178** |
| Design spec | `riddim-design-spec.md` (one level up) | — |

## One-click button

Run this once from the Riddim folder in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\Install-RiddimShortcut.ps1
```

It puts a **Riddim** button on your Desktop and in the Start menu. Clicking it
installs anything missing (first run only), then opens Riddim. Right-click the
button and choose *Pin to taskbar* if you want it there too.

## Run it (Windows, development)

You need Node 20+, Rust (stable, MSVC), Python 3.11+, and Chrome or Edge (for sign-in).

```powershell
npm install
python -m pip install -r backend/requirements.txt
npm run tauri dev
```

`npm run tauri dev` starts Vite, opens the Riddim window, and the shell starts the
backend for you (`python backend/app.py`; set `RIDDIM_PYTHON` if your Python
has another name). To run the parts separately instead:

```powershell
python backend/app.py      # terminal 1
npm run dev                # terminal 2, then open http://127.0.0.1:5193
```

## Phone app

The phone page is the same Svelte codebase (`mobile.html` + `src/mobile/`),
built into one self-contained file that Flask serves at `/mobile`, `/remote`
and `/party`:

```powershell
npm run build:mobile       # writes backend/static/mobile.html
```

Run it again after changing anything under `src/mobile/` (or shared code it
uses) and commit the new `backend/static/mobile.html`. While developing, open
`http://127.0.0.1:5193/mobile.html` with `npm run dev` and the backend running.

On a real phone: in Riddim open **Settings → Phone & Remote**, turn phone
control on, then scan the QR code with the phone's camera (or open the link
and type the six-digit code). Add it to the home screen for the app version.
The old page is kept at `docs/legacy/mobile.html`; `docs/MOBILE-PARITY.md`
lists every behaviour it had and where it lives now.

## Check gapless and crossfade

With the dev server running, open `http://127.0.0.1:5193/tools/engine-test.html`
and press **Run**. It plays two tones through Riddim's real audio engine and
reports the lowest level at each join (100% = no dip). It should say PASS.

## Backend tests

```powershell
cd backend
python -m pip install pytest
python -m pytest -q tests
```

Two tests fail for reasons that predate the rebuild: `test_search_requires_a_query`
(search returns 502 when signed out) and `test_phone_page_and_web_copy_are_identical`
(needs `web/public/index.html`, which wasn't recovered).

## Build the installer

One command, from the repo root in PowerShell (needs Node, Python and Rust):

```powershell
./scripts/build-installer.ps1
```

It builds the phone page, the backend (PyInstaller) and the desktop app, and
leaves `Riddim_<version>_x64-setup.exe` in `src-tauri/target/release/bundle/nsis/`.
The installer is per-user, so it needs no admin rights.

No Rust on this PC? GitHub builds the same installer: open the repo's
**Actions** tab, pick **Windows installer**, press **Run workflow**, and
download `Riddim-windows-installer` from the finished run.

The backend build uses `--collect-data ytmusicapi`, which fixes the sign-in
error `No translation file found for domain: 'base'`.

## Keyboard

Press `?` anywhere in the app for the full list. The main ones: `Space`
play/pause, `←/→` seek, `Ctrl+←/→` previous/next, `↑/↓` volume, `Q` queue,
`Y` lyrics, `F` Now Playing, `T` theatre, `V` layout, `Ctrl+K` search,
`Ctrl+B` sidebar, `Ctrl+Shift+P` Party mode. In a song list, `↑/↓` move
between songs and `Enter` plays.

## Screen sizes

Cards per row follow the width the page actually has (2 in a narrow window,
up to 9 on a 6K screen), and on very wide screens the page stops at 3200px
and centres. Under 1280px the sidebar becomes an icon rail, the volume slider
moves behind its button and song tables drop the Album column; under 900px
the player shrinks and the side panel's tabs become a dropdown. Compact
density lives in **Settings → Appearance**.
