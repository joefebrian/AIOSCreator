# One-shot runner for the 08:20 Adult 18+ thumbnail task.
# Waits until Comfy and the web app answer, then generates only missing thumbs.

$ErrorActionPreference = "Continue"
$web = Split-Path $PSScriptRoot -Parent
$logDir = Join-Path $env:LOCALAPPDATA "CreatorOS\logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir "adult-thumbs.log"

function Log($msg) {
  $line = "{0} {1}" -f (Get-Date).ToString("s"), $msg
  Add-Content -Path $log -Value $line -Encoding UTF8
  Write-Host $line
}

Set-Location $web
Log "adult thumbs waiting for Comfy and the web app"
$deadline = (Get-Date).AddMinutes(25)
$ready = $false
while ((Get-Date) -lt $deadline) {
  $comfy = $false
  $site = $false
  try {
    $null = Invoke-WebRequest -Uri "http://127.0.0.1:8188/queue" -UseBasicParsing -TimeoutSec 4
    $comfy = $true
  } catch {}
  try {
    $null = Invoke-WebRequest -Uri "http://127.0.0.1:3000/" -UseBasicParsing -TimeoutSec 4
    $site = $true
  } catch {}
  if ($comfy -and $site) { $ready = $true; break }
  Start-Sleep -Seconds 15
}
if (-not $ready) {
  Log "adult thumbs aborted: Comfy or the web app was not up"
  exit 1
}
Log "adult thumbs starting"
npx tsx .\scripts\adult-preset-thumbs.ts
exit $LASTEXITCODE
