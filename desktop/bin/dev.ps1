# Run the desktop app from source — the same as `make dev`, for a
# PowerShell prompt or a shortcut. Works from any folder.
#
# HOST-RUN EXCEPTION (see repo-root CLAUDE.md): the PyQt6 window cannot
# open inside the container, so this runs on the host; `uv` installs
# the project's dependencies there on first use.
#
#   .\bin\dev.ps1              # the app
#   .\bin\dev.ps1 --help       # arguments are passed through

$ErrorActionPreference = 'Stop'

if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    Write-Error 'uv was not found on PATH (https://docs.astral.sh/uv/).'
    exit 1
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    uv run python -m bosun @args
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
