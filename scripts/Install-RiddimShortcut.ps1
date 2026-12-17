<#
  Install-RiddimShortcut.ps1 - adds a "Riddim" button to your Desktop and
  Start menu. Clicking it runs scripts\Start-Riddim.ps1, which sets everything
  up if needed and opens Riddim.

  Run once, from the Riddim folder, in PowerShell:
      powershell -ExecutionPolicy Bypass -File .\scripts\Install-RiddimShortcut.ps1

  Remove the button later with:
      powershell -ExecutionPolicy Bypass -File .\scripts\Install-RiddimShortcut.ps1 -Remove
#>
param([switch]$Remove)
$ErrorActionPreference = 'Stop'

$Root     = Split-Path -Parent $PSScriptRoot
$Launcher = Join-Path $PSScriptRoot 'Start-Riddim.ps1'
$Icon     = Join-Path $Root 'src-tauri\icons\icon.ico'
$Places   = @(
    [Environment]::GetFolderPath('Desktop'),
    (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs')
)

if ($Remove) {
    foreach ($dir in $Places) {
        $lnk = Join-Path $dir 'Riddim.lnk'
        if (Test-Path $lnk) { Remove-Item $lnk; Write-Host "Removed $lnk" }
    }
    exit 0
}

if (-not (Test-Path $Launcher)) { throw "Can't find $Launcher. Run this from inside the Riddim folder." }

# Windows PowerShell 5.1 ships with every Windows 10/11; prefer PowerShell 7 if present.
$pwsh = Get-Command 'pwsh.exe' -ErrorAction SilentlyContinue
if ($pwsh) { $shell = $pwsh.Source } else { $shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe' }

$wsh = New-Object -ComObject WScript.Shell
foreach ($dir in $Places) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $lnk = Join-Path $dir 'Riddim.lnk'
    $s = $wsh.CreateShortcut($lnk)
    $s.TargetPath       = $shell
    # Minimised: the console only holds the dev server; the Riddim window is what you use.
    $s.Arguments        = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File `"$Launcher`""
    $s.WorkingDirectory = $Root
    $s.WindowStyle      = 7   # minimised
    $s.Description      = 'Open Riddim'
    if (Test-Path $Icon) { $s.IconLocation = "$Icon,0" }
    $s.Save()
    Write-Host "Created $lnk"
}
Write-Host "`nDone. Double-click Riddim on your Desktop (or search 'Riddim' in Start). Right-click it > Pin to taskbar for a taskbar button."
