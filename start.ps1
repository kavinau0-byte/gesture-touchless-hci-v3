param(
    [switch]$Dry,
    [ValidateSet('media','slides')]
    [string]$Mode = 'media',
    [int]$Port = 8765,
    [int]$Cam = 0
)

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

if (-not (Test-Path -Path "venv\Scripts\python.exe")) {
    Write-Error "Missing venv\Scripts\python.exe. Run .\setup.ps1 first."
    exit 1
}
if (-not (Test-Path -Path "ui\node_modules")) {
    Write-Error "Missing ui\node_modules. Run .\setup.ps1 first."
    exit 1
}

if (Test-Path Env:ELECTRON_RUN_AS_NODE) {
    Remove-Item Env:ELECTRON_RUN_AS_NODE
}

$engineArgs = @('-m', 'gesture_hci', '--mode', $Mode, '--arm', '--auto-mode', '--ws', "$Port", '--cam', "$Cam")
if ($Dry) {
    $engineArgs += '--dry'
}

Write-Host "Starting engine..."
Start-Process -FilePath (Join-Path $PSScriptRoot "venv\Scripts\python.exe") -ArgumentList $engineArgs -WorkingDirectory $PSScriptRoot

Write-Host "Starting UI..."
$uiCmd = "set `"GHCI_WS_URL=ws://127.0.0.1:$Port`" && npm start"
Start-Process -FilePath "cmd.exe" -ArgumentList @('/c', $uiCmd) -WorkingDirectory (Join-Path $PSScriptRoot "ui")

Write-Host "Started engine and UI."
Write-Host "Engine WS: ws://127.0.0.1:$Port"
Write-Host "Stop: close camera window or press q in it; quit the pill from the tray icon."
