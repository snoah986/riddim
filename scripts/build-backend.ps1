# Build the Flask backend into a folder the Tauri installer bundles.
# Run from the repo root in PowerShell:  ./scripts/build-backend.ps1
#
# --collect-data ytmusicapi ships ytmusicapi's translation files. Leaving them
# out is what caused "No translation file found for domain: 'base'" (Errno 2)
# at sign-in. backend/locale_guard.py is a safety net if they are ever missing.
$ErrorActionPreference = 'Stop'
python -m pip install -r backend/requirements.txt pyinstaller
python -m PyInstaller backend/app.py `
  --name riddim-backend `
  --noconfirm --clean --onedir --noconsole `
  --distpath backend-dist `
  --paths backend `
  --collect-data ytmusicapi `
  --collect-submodules providers `
  --add-data "backend/static;static"
Write-Host "Backend built to backend-dist/riddim-backend"
