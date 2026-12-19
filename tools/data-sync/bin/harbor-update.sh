#!/usr/bin/env bash
# The harbor box updates itself (052) — run hourly by
# bosun-harbor-update.timer, or by hand (same command, same rules).
#
# It follows RELEASES, never main: the checkout moves to the newest
# web-X.Y.Z tag that sits on origin/main, so what runs on the box is
# what was last released, and the release (pull request, green CI) is
# the review. A tag on any other commit is ignored and said. See
# HARBOR.md §6.
#
#   harbor-update.sh            move to the newest tag if behind; rebuild
#                               when the box's code changed; refresh the
#                               base image once a week
#   harbor-update.sh --force    rebuild and restart even if nothing moved
#   harbor-update.sh --dry-run  say what it would do; change nothing
#
# Rules it keeps:
#   - never moves backwards, never touches a checkout with local changes
#   - only ever to a release tag on main; tags deleted on GitHub are
#     dropped here too
#   - builds first, switches second: a failed build leaves the running
#     container alone and puts the checkout back
#   - every move is said: the daemon's own "harbor is up (<tag>)" notice
#     on success, an "update failed" notice otherwise
#
# The whole script is one braced block ending in exit: it replaces
# itself on disk mid-run (git checkout), and bash must not read on.
{
set -euo pipefail

FORCE=0; DRY=0
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    --dry-run) DRY=1 ;;
    *) echo "usage: harbor-update.sh [--force] [--dry-run]" >&2; exit 2 ;;
  esac
done

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"   # tools/data-sync
REPO="$(cd "$HERE/../.." && pwd)"
STATE="${HARBOR_STATE_DIR:-$HOME/.bosun-harbor}"
COMPOSE=(docker compose -f "$HERE/docker-compose.harbor.yml")
BASE_REFRESH_DAYS=7
mkdir -p "$STATE"

say() { echo "[harbor-update] $*"; }

# one run at a time
exec 9>"$STATE/update.lock"
if ! flock -n 9; then say "another run is in progress"; exit 0; fi

# a notice through the box's own reporter (Sentry, environment daemon).
# Best-effort: an image too old to have the script just logs.
notice() { # level key message
  say "$1: $3"
  [ "$DRY" = 1 ] && return 0
  "${COMPOSE[@]}" run --rm -T harbor npx tsx scripts/harbor-notice.mts "$1" "$2" "$3" \
    >/dev/null 2>&1 || say "(the notice could not be sent)"
}

today="$(date -u +%F)"

# a pending reboot is the owner's call — say it once a day
if command -v needs-restarting >/dev/null 2>&1 && ! needs-restarting -r >/dev/null 2>&1; then
  if [ "$(cat "$STATE/reboot-said" 2>/dev/null)" != "$today" ]; then
    notice warning "reboot:$today" "harbor box needs a reboot to finish an OS update (sudo reboot — the daemon comes back by itself)"
    [ "$DRY" = 1 ] || echo "$today" > "$STATE/reboot-said"
  fi
fi

cd "$REPO"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  if [ "$(cat "$STATE/dirty-said" 2>/dev/null)" != "$today" ]; then
    notice warning "update:dirty:$today" "harbor update skipped: the checkout on the box has local changes"
    [ "$DRY" = 1 ] || echo "$today" > "$STATE/dirty-said"
  fi
  exit 0
fi

# origin is the truth about tags: one deleted there goes away here, one
# moved there moves here (audit 2026-12-18, F-31 — a bad tag removed on
# GitHub used to stay on the box for good)
git fetch --quiet --force --tags --prune --prune-tags origin

MAIN=refs/remotes/origin/main
if ! git rev-parse --verify --quiet "$MAIN^{commit}" >/dev/null; then
  notice error "update:no-main:$today" "harbor update: the checkout on the box has no origin/main — no tag can be checked against it, nothing moved"
  exit 1
fi

# A release is a web-X.Y.Z tag ON MAIN: main only moves by a reviewed
# pull request, so a tag on any other commit — a branch, a commit pushed
# for the purpose — is not a release and is never run here. The newest
# tag that is on main wins; newer ones that are not are said once a day.
tag=""; stray=""
while IFS= read -r t; do
  [[ "$t" =~ ^web-[0-9]+\.[0-9]+\.[0-9]+$ ]] || continue
  if git merge-base --is-ancestor "$t^{commit}" "$MAIN"; then tag="$t"; break; fi
  stray="${stray:+$stray, }$t"
done < <(git tag -l 'web-[0-9]*' --sort=-v:refname)
if [ -n "$stray" ] && [ "$(cat "$STATE/stray-said" 2>/dev/null)" != "$today" ]; then
  notice warning "update:stray-tag:$today" "harbor update ignored $stray: not on main, so not a release — delete the tag on GitHub if it is not yours"
  [ "$DRY" = 1 ] || echo "$today" > "$STATE/stray-said"
fi
if [ -z "$tag" ]; then say "no web-X.Y.Z tag on main found"; exit 0; fi
target="$(git rev-list -n 1 "$tag")"
current="$(git rev-parse HEAD)"
# web-0.21.0-0-g0f3e423: the tag, how many commits past it, the commit
rev() { git describe --tags --long --match 'web-[0-9]*' --always "$1"; }

moved=0; rebuild="$FORCE"; pull=0
if [ "$current" != "$target" ]; then
  if ! git merge-base --is-ancestor "$current" "$target"; then
    say "the checkout ($(git rev-parse --short HEAD)) is not behind $tag — leaving it"
    # ahead of the newest release but on main is somebody's hand; off
    # main altogether is not something this script ever does
    if ! git merge-base --is-ancestor "$current" "$MAIN" \
       && [ "$(cat "$STATE/off-main-said" 2>/dev/null)" != "$today" ]; then
      notice warning "update:off-main:$today" "harbor box runs a commit that is not on main ($(git rev-parse --short HEAD)) — check the box"
      [ "$DRY" = 1 ] || echo "$today" > "$STATE/off-main-said"
    fi
  else
    moved=1
    # only what the image is built from
    if ! git diff --quiet "$current" "$target" -- tools/data-sync shared; then rebuild=1; fi
  fi
fi

# the base image (node) gets its security fixes without a release
last_pull="$(cat "$STATE/base-pulled" 2>/dev/null || echo 0)"
if [ $(( $(date +%s) - last_pull )) -ge $(( BASE_REFRESH_DAYS * 86400 )) ]; then pull=1; rebuild=1; fi

if [ "$moved" = 0 ] && [ "$rebuild" = 0 ]; then exit 0; fi   # the quiet, usual case

if [ "$DRY" = 1 ]; then
  say "would: $([ "$moved" = 1 ] && echo "move to $tag; ")$([ "$rebuild" = 1 ] && echo "rebuild$([ "$pull" = 1 ] && echo ' with a fresh base image') and restart" || echo "nothing to rebuild")"
  exit 0
fi

if [ "$moved" = 1 ]; then
  git checkout --quiet --detach "$target"
  say "checkout moved to $(rev "$target")"
fi
if [ "$rebuild" = 0 ]; then say "nothing the box runs changed — no rebuild"; exit 0; fi

build=("${COMPOSE[@]}" build)
[ "$pull" = 1 ] && build+=(--pull)
if ! "${build[@]}"; then
  [ "$moved" = 1 ] && git checkout --quiet --detach "$current"
  notice error "update:failed:$today" "harbor update to $tag failed at the build — still running the previous version"
  exit 1
fi
[ "$pull" = 1 ] && date +%s > "$STATE/base-pulled"

# the daemon says "harbor is up (<rev>)" itself once it starts
if ! HARBOR_REV="$(rev HEAD)" "${COMPOSE[@]}" up -d; then
  notice error "update:failed:$today" "harbor update to $tag built but did not start — check the box"
  exit 1
fi
docker image prune -f >/dev/null 2>&1 || true
say "running $(rev HEAD)"
exit 0
}
