# Build the Riddim Windows installer (NSIS .exe) in one go.
# Run from the repo root in PowerShell:  ./scripts/build-installer.ps1
#
# Needs: Node 20+, Python 3.11+, Rust (rustup, MSVC toolchain) and the
# WebView2 runtime (already on Windows 11).
# Output: src-tauri/target/release/bundle/nsis/Riddim_<version>_x64-setup.exe
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host '1/4  Installing front-end packages' -ForegroundColor Cyan
npm ci

Write-Host '2/4  Building the phone app (backend/static/mobile.html)' -ForegroundColor Cyan
npm run build:mobile

Write-Host '3/4  Building the backend with PyInstaller' -ForegroundColor Cyan
& "$PSScriptRoot/build-backend.ps1"

Write-Host '4/4  Building the desktop app and installer' -ForegroundColor Cyan
npx tauri build --config src-tauri/tauri.release.conf.json

$exe = Get-ChildItem src-tauri/target/release/bundle/nsis/*.exe | Sort-Object LastWriteTime | Select-Object -Last 1
Write-Host "Installer ready: $($exe.FullName)" -ForegroundColor Green
