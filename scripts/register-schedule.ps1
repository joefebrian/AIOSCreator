# The PC stays on. No hibernate and no wake clock.
# Run once: powershell -ExecutionPolicy Bypass -File .\register-schedule.ps1

$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$start = Join-Path $here "start-stack.ps1"
$names = @(
  "CreatorOS-Sleep-0300",
  "CreatorOS-Sleep-0400",
  "CreatorOS-Sleep-0400-today",
  "CreatorOS-Wake-0800",
  "CreatorOS-Sleep-Weekend-0300",
  "CreatorOS-Wake-Weekend-2200"
)
foreach ($name in $names) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}

$startup = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Startup\CreatorOS-stack.cmd"
@(
  "@echo off",
  "powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$start`""
) | Set-Content -Path $startup -Encoding ASCII

Get-ScheduledTask | Where-Object { $_.TaskName -like "CreatorOS-*" } | Format-Table TaskName,State
Write-Host "Startup: $startup"
Write-Host "No sleep or wake schedule. The PC stays on. The stack still starts at login."
