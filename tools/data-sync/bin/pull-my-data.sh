#!/usr/bin/env bash
# Copy your own account's data from production into dev, so the dev
# site (https://bosun.localhost) shows a real dataset. The direction is
# fixed here — production is only ever read — and without --apply the
# copy is rehearsed and rolled back.
#
#   bin/pull-my-data.sh --from <handle> [--to <handle on dev>] [--apply]
#   bin/pull-my-data.sh --email <sign-in address> [--apply]
#
# Your rows on dev are REPLACED. Credentials, share links, UEX feeds
# and organisations never travel (src/transferUserData.ts).
# The connection files are read here, on the host: inside the container
# they are empty on purpose (docker-compose.yml).
set -euo pipefail
cd "$(dirname "$0")/.."

url() {
  local file="$1"
  [ -f "$file" ] || { echo "pull-my-data: $file is missing" >&2; exit 1; }
  grep -E '^DATABASE_URL=' "$file" | head -n 1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//'
}

SOURCE_DATABASE_URL="$(url .env.hosted)"
TARGET_DATABASE_URL="$(url .env.dev)"
export SOURCE_DATABASE_URL TARGET_DATABASE_URL
[ -n "$SOURCE_DATABASE_URL" ] && [ -n "$TARGET_DATABASE_URL" ] || { echo "pull-my-data: DATABASE_URL is not set in .env.hosted or .env.dev" >&2; exit 1; }

MSYS_NO_PATHCONV=1 docker compose run --rm --no-deps \
  -e SOURCE_DATABASE_URL -e TARGET_DATABASE_URL \
  tools npx tsx scripts/transfer-user-data.mts "$@"
