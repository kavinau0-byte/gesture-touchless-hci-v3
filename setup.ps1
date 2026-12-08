$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

Write-Host "Checking Python 3.11..."
$pyOk = $false
try {
    & py -3.11 --version | Out-Host
    if ($LASTEXITCODE -eq 0) { $pyOk = $true }
} catch {
    $pyOk = $false
}
if (-not $pyOk) {
    Write-Error "Python 3.11 was not found. Install Python 3.11 from python.org and tick 'py launcher', then run this script again."
    exit 1
}

Write-Host "Checking Node.js and npm..."
try {
    & node --version | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "node failed" }
} catch {
    Write-Error "Node.js was not found. Install Node.js LTS, then run this script again."
    exit 1
}
try {
    & npm --version | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "npm failed" }
} catch {
    Write-Error "npm was not found. Install Node.js LTS (includes npm), then run this script again."
    exit 1
}

if (-not (Test-Path -Path "venv")) {
    Write-Host "Creating virtual environment (venv) with Python 3.11..."
    & py -3.11 -m venv venv
}

Write-Host "Installing Python dependencies..."
& .\venv\Scripts\python.exe -m pip install --upgrade pip
& .\venv\Scripts\python.exe -m pip install -r requirements.txt

Write-Host "Installing UI dependencies..."
Push-Location ui
try {
    & npm install
} finally {
    Pop-Location
}

Write-Host "Setup complete. Run .\start.ps1"
