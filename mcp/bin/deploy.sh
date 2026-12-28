#!/usr/bin/env bash
# Deploy the Catalog MCP worker: `bin/deploy.sh` from anywhere.
#
# The container sees mcp/.env as empty on purpose (docker-compose.yml),
# so the Cloudflare token is read here, on the host, and handed to this
# one run. It is never printed. Extra arguments go to wrangler
# (`bin/deploy.sh --dry-run`).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "mcp/.env is missing: it holds CLOUDFLARE_API_TOKEN" >&2
  exit 1
fi
CLOUDFLARE_API_TOKEN="$(grep -E '^CLOUDFLARE_API_TOKEN=' .env | head -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//')"
if [ -z "$CLOUDFLARE_API_TOKEN" ]; then
  echo "CLOUDFLARE_API_TOKEN is not set in mcp/.env" >&2
  exit 1
fi
export CLOUDFLARE_API_TOKEN

# MSYS_NO_PATHCONV: Git Bash must not rewrite paths in the arguments
MSYS_NO_PATHCONV=1 docker compose run --rm -e CLOUDFLARE_API_TOKEN mcp npx wrangler deploy "$@"
