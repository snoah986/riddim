<#
  Start-Riddim.ps1 - one-click launcher for Riddim.

  What it does, every time you click the Riddim shortcut:
    1. If an installed/built Riddim exists, opens that and stops.
    2. If Riddim is already running (or hidden in the tray), shows its window.
       A click while it is still starting is ignored.
    3. Otherwise checks Node, Python and Rust are installed.
    4. Installs or updates dependencies only when they changed
       (npm packages, and a private Python environment in backend\.venv).
    5. Starts Riddim (npm run tauri dev). The Riddim window opens and the
       backend starts with it.

  A log of each run is kept in scripts\riddim-launch.log.
#>
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Log = Join-Path $PSScriptRoot 'riddim-launch.log'
Set-Location $Root
Start-Transcript -Path $Log -Force | Out-Null

function Fail($message) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show($message, 'Riddim', 'OK', 'Error') | Out-Null
    Stop-Transcript | Out-Null
    exit 1
}

function Need($command, $name, $url) {
    if (-not (Get-Command $command -ErrorAction SilentlyContinue)) {
        Fail "$name isn't installed (or isn't on PATH).`n`nInstall it from $url, then click Riddim again."
    }
}

function Hash($path) { (Get-FileHash -Algorithm SHA256 -Path $path).Hash }

# 1. Prefer a built app: instant start, no console.
$built = @(
    (Join-Path $env:LOCALAPPDATA 'Riddim\Riddim.exe'),
    (Join-Path $Root 'src-tauri\target\release\riddim.exe')
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($built) {
    Write-Host "Opening $built"
    Start-Process -FilePath $built
    Stop-Transcript | Out-Null
    exit 0
}

# 2. Running from source. If Riddim is already open (or hidden in the tray),
#    just bring its window back instead of restarting it: a restart rebuilds
#    and takes up to a minute, which looks like the click did nothing.
function Listening($port) {
    try { return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop) } catch { return $false }
}
$running = Get-Process riddim -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1
if ($running -and (Listening 5193)) {
    # Starting the same exe again hands over to the running copy (single
    # instance), which shows and focuses its window, then exits.
    Write-Host "Riddim is already running; showing its window."
    Start-Process -FilePath $running.Path
    Stop-Transcript | Out-Null
    exit 0
}

# One start at a time: a second click while Riddim is still starting would
# otherwise stop the first start half way through.
$launchLock = New-Object System.Threading.Mutex($false, 'Local\RiddimLauncher')
$haveLock = $false
try { $haveLock = $launchLock.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $haveLock = $true }
if (-not $haveLock) {
    Write-Host 'Riddim is already starting; this click is ignored.'
    Stop-Transcript | Out-Null
    exit 0
}

# 3. Tools needed to run from source.
Need 'node'   'Node.js' 'https://nodejs.org'
Need 'npm'    'npm (comes with Node.js)' 'https://nodejs.org'
Need 'cargo'  'Rust' 'https://rustup.rs'
# (Written for Windows PowerShell 5.1 too, so no ?? / ?. operators.)
$python = Get-Command 'py' -ErrorAction SilentlyContinue
if (-not $python) { $python = Get-Command 'python' -ErrorAction SilentlyContinue }
if (-not $python) { Fail "Python isn't installed.`n`nInstall Python 3.11 or newer from https://python.org (tick 'Add to PATH'), then click Riddim again." }

$stamp = Join-Path $Root '.riddim-deps'
New-Item -ItemType Directory -Force -Path $stamp | Out-Null

# 4a. npm packages, only when package-lock.json changed.
$lock = Join-Path $Root 'package-lock.json'
$npmStamp = Join-Path $stamp 'npm.sha'
if (-not (Test-Path (Join-Path $Root 'node_modules')) -or -not (Test-Path $npmStamp) -or (Get-Content $npmStamp) -ne (Hash $lock)) {
    Write-Host 'Installing app packages (first run takes a minute)...'
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { Fail "Installing the app's packages failed. See $Log" }
    Hash $lock | Set-Content $npmStamp
}

# 4b. Python environment for the backend, only when requirements.txt changed.
$venv = Join-Path $Root 'backend\.venv'
$venvPy = Join-Path $venv 'Scripts\python.exe'
$req = Join-Path $Root 'backend\requirements.txt'
$pyStamp = Join-Path $stamp 'python.sha'
if (-not (Test-Path $venvPy)) {
    Write-Host 'Creating the backend Python environment...'
    if ($python.Name -eq 'py.exe') { & py -3 -m venv $venv } else { & python -m venv $venv }
    if ($LASTEXITCODE -ne 0) { Fail "Creating the Python environment failed. See $Log" }
}
if (-not (Test-Path $pyStamp) -or (Get-Content $pyStamp) -ne (Hash $req)) {
    Write-Host 'Installing backend packages...'
    & $venvPy -m pip install --upgrade pip --quiet
    & $venvPy -m pip install -r $req --quiet
    if ($LASTEXITCODE -ne 0) { Fail "Installing the backend's packages failed. See $Log" }
    Hash $req | Set-Content $pyStamp
}

# 5. Run. The desktop shell starts the backend with this Python.
$env:RIDDIM_PYTHON = $venvPy
# A previous run that didn't shut down cleanly can leave the dev server (5193)
# or backend (5178) holding its port. Stop only processes listening on those ports.
foreach ($port in 5193, 5178) {
    try {
        Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop |
            Select-Object -ExpandProperty OwningProcess -Unique |
            ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
    } catch { }
}
Get-Process riddim -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

Write-Host 'Starting Riddim...'
npm run tauri dev
$code = $LASTEXITCODE
$launchLock.ReleaseMutex()
Stop-Transcript | Out-Null
if ($code -ne 0) { Fail "Riddim stopped with an error. See $Log" }
