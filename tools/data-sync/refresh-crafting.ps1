# Crafting refresh between wiki builds (optional since the scmdb public
# mirror feeds CI directly; keeps within-build recipe tweaks fresh).
# Schedule (daily 07:30, runs only when the machine is on). Run the
# registration from THIS directory so the task points at this clone:
#   schtasks /Create /TN "Bosun crafting refresh" /SC DAILY /ST 07:30 /RL LIMITED ^
#     /TR "powershell -NoProfile -ExecutionPolicy Bypass -File \"$PWD\refresh-crafting.ps1\""
# Logs land in $env:LOCALAPPDATA\Bosun\crafting-refresh.log.
# The script itself is location-independent ($PSScriptRoot below).
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$log = Join-Path $env:LOCALAPPDATA 'Bosun\crafting-refresh.log'
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
"=== $(Get-Date -Format s)" | Out-File $log -Append -Encoding utf8
foreach ($envFile in @('.env.hosted', '.env.dev')) {
  if (-not (Test-Path $envFile)) { continue }
  $url = (Get-Content $envFile | Where-Object { $_ -match '^DATABASE_URL=' }) -replace '^DATABASE_URL=', ''
  "--- $envFile" | Out-File $log -Append -Encoding utf8
  docker compose run --rm -e "DATABASE_URL=$url" tools npm run sync:crafting 2>&1 | Out-File $log -Append -Encoding utf8
}
