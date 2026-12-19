#!/usr/bin/env bash
# The hourly copy of the deletion log out of the database (066 T42;
# COMMITMENT.md, "Your data", point 6) — run by
# bosun-harbor-deletion-log.timer, or by hand.
#
# Reads the log through the harbor image (the sync's own connection:
# it may read this one table of deletions and nothing they name) and
# puts it beside the backups, twice:
#   deletions/prod/latest.json        the copy a restore uses
#   deletions/prod/<UTC date>.json    one per day, should "latest" ever
#                                     be overwritten by something wrong
# Every copy is the whole log (the table keeps 60 days), so a missed
# hour loses nothing. The dated copies go with the bucket's own
# 45-day rule.
#
# Needs on the box: the `aws` command (Amazon Linux has it), an
# instance role that may PutObject under deletions/ and nothing else,
# and the bucket's name in ~/.bosun-harbor/deletion-log.env as
#   BUCKET=<name>
# — the name is not in this repository. See HARBOR.md.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"   # tools/data-sync
STATE="${HARBOR_STATE_DIR:-$HOME/.bosun-harbor}"
COMPOSE=(docker compose -f "$HERE/docker-compose.harbor.yml")
say() { echo "[harbor-deletion-log] $*"; }
fail() { # message — said once a day through the box's reporter
  say "error: $1"
  today="$(date -u +%F)"
  if [ "$(cat "$STATE/deletion-log-said" 2>/dev/null)" != "$today" ]; then
    "${COMPOSE[@]}" run --rm -T harbor npx tsx scripts/harbor-notice.mts \
      error "deletion-log:$today" "harbor: the hourly copy of the deletion log failed — $1" \
      >/dev/null 2>&1 || say "(the notice could not be sent)"
    echo "$today" > "$STATE/deletion-log-said"
  fi
  exit 1
}

mkdir -p "$STATE"
# shellcheck disable=SC1091
[ -f "$STATE/deletion-log.env" ] && . "$STATE/deletion-log.env"
[ -n "${BUCKET:-}" ] || fail "no BUCKET in $STATE/deletion-log.env"

out="$(mktemp)"; trap 'rm -f "$out"' EXIT
"${COMPOSE[@]}" run --rm -T harbor npx tsx scripts/export-deletion-log.mts > "$out" 2>/dev/null \
  || fail "the log could not be read from the database"
# a copy that is not the document we expect never replaces a good one
jq -e '(.exported_at | type == "string") and (.rows | type == "array")' "$out" >/dev/null 2>&1 \
  || fail "what was read is not a deletion log"

for key in "deletions/prod/latest.json" "deletions/prod/$(date -u +%F).json"; do
  aws s3 cp --quiet --content-type application/json "$out" "s3://$BUCKET/$key" \
    || fail "the copy could not be written to the bucket"
done
say "copied: $(jq '.rows | length' "$out") rows"
