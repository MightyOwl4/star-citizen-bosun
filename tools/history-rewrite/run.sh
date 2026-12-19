#!/usr/bin/env bash
# 066, stage C: rehearse (or do) the history rewrite on a throw-away copy.
#
#   tools/history-rewrite/run.sh <source repository> <work folder> [--relicense]
#
# <source repository>  a clone to read from (never written to)
# <work folder>        an EMPTY folder outside any repository; the copy
#                      is made in it as <work folder>/repo.git
#
# Steps: copy the three branches (no tags, no pull-request refs) into a
# new bare repository; scan it; rewrite it; scan it again; compare the
# tip's tree with the source's. Nothing is pushed anywhere — the copy
# has no remote, and the container has no network.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="${1:?source repository}"; work="${2:?work folder}"; shift 2
values="$here/values.local.json"
[ -f "$values" ] || { echo "no values.local.json beside this script (see rewrite.py for its shape)" >&2; exit 1; }
[ -e "$work/repo.git" ] && { echo "$work/repo.git exists — give an empty folder" >&2; exit 1; }
mkdir -p "$work"

pick() { git -C "$src" rev-parse -q --verify "refs/remotes/origin/$1" >/dev/null && echo "refs/remotes/origin/$1" || echo "refs/heads/$1"; }
git init -q --bare "$work/repo.git"
for b in dev main release; do
  git -C "$work/repo.git" fetch -q --no-tags "$src" "+$(pick "$b"):refs/heads/$b"
done
git -C "$work/repo.git" symbolic-ref HEAD refs/heads/dev
for b in dev main release; do
  echo "$b $(git -C "$work/repo.git" rev-parse "$b") $(git -C "$work/repo.git" rev-parse "$b^{tree}") $(git -C "$work/repo.git" rev-list --count "$b")"
done > "$work/before.txt"

docker build -q -t bosun-history-rewrite "$here" >/dev/null
box() { MSYS_NO_PATHCONV=1 docker run --rm --network none -v "$work/repo.git:/work" -v "$here:/tool:ro" bosun-history-rewrite "$@"; }

echo "== before"
box python /tool/scan.py --values /tool/values.local.json > "$work/scan-before.txt" || true
tail -n +1 "$work/scan-before.txt"
echo "== rewrite"
box python /tool/rewrite.py --values /tool/values.local.json "$@"
box git reflog expire --expire=now --all
box git gc -q --prune=now
echo "== the licence, commit by commit"
first="$(git -C "$work/repo.git" rev-list --max-parents=0 dev | head -n 1)"
echo "first commit holds LICENSE: $(git -C "$work/repo.git" cat-file -e "$first:LICENSE" 2>/dev/null && echo yes || echo no)"
without=0; other=0; tipid="$(git -C "$work/repo.git" rev-parse dev:LICENSE)"
for c in $(git -C "$work/repo.git" rev-list dev main release); do
  id="$(git -C "$work/repo.git" rev-parse -q --verify "$c:LICENSE" || true)"
  if [ -z "$id" ]; then without=$((without + 1)); elif [ "$id" != "$tipid" ]; then other=$((other + 1)); fi
done
echo "commits without a LICENSE: $without; with a LICENSE other than the tip's: $other"
echo "== after"
status=0
box python /tool/scan.py --values /tool/values.local.json --show 3 > "$work/scan-after.txt" || status=$?
cat "$work/scan-after.txt"
echo "== tips (a tip whose tree changed held a listed value)"
while read -r b old oldtree oldcount; do
  new="$(git -C "$work/repo.git" rev-parse "$b")"; newtree="$(git -C "$work/repo.git" rev-parse "$b^{tree}")"
  [ "$oldtree" = "$newtree" ] && same="tree identical" || same="TREE CHANGED"
  echo "$b: ${old:0:9} -> ${new:0:9}  $same  ($oldcount commits before, $(git -C "$work/repo.git" rev-list --count "$b") after)"
done < "$work/before.txt"
exit "$status"
