#!/usr/bin/env bash
# Feed the bosun-dev sandbox BY HAND — no cron ever touches it (GH
# Actions syncs prime only; the sandbox has no freshness requirement
# and is allowed to nap on the free tier).
#
# Usage, from tools/data-sync (host git-bash; runs in Docker):
#   ./dev-sync.sh              # migrate + catalog + prices
#   ./dev-sync.sh migrate      # migration chain only
#   ./dev-sync.sh catalog [CH] # game-data snapshot (default channel LIVE)
#   ./dev-sync.sh prices       # UEX price sync
#
# Reads DATABASE_URL from .env.dev and UEX_API_TOKEN from .env.hosted
# (both git-ignored).
set -euo pipefail
cd "$(dirname "$0")"

DEV_DB="$(sed -n 's/^DATABASE_URL=//p' .env.dev)"
[ -n "$DEV_DB" ] || { echo "dev-sync: no DATABASE_URL in .env.dev" >&2; exit 1; }

run() { docker compose run --rm --no-deps -e DATABASE_URL="$DEV_DB" "$@"; }

migrate() { run tools npm run migrate; }
catalog() { run tools npm run sync -- --channel "${1:-LIVE}"; }
prices()  {
  local token
  token="$(sed -n 's/^UEX_API_TOKEN=//p' .env.hosted)"
  [ -n "$token" ] || { echo "dev-sync: no UEX_API_TOKEN in .env.hosted" >&2; exit 1; }
  run -e UEX_API_TOKEN="$token" tools npm run sync:prices
}

case "${1:-all}" in
  migrate) migrate ;;
  catalog) catalog "${2:-}" ;;
  prices)  prices ;;
  all)     migrate; catalog; prices ;;
  *) echo "usage: $0 [migrate|catalog [CHANNEL]|prices|all]" >&2; exit 2 ;;
esac
