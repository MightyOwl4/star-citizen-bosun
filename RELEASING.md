# Releasing Bosun

How a web or desktop release is cut. The owner may do it by hand or
ask Claude to; either way it is done exactly like this.

**A release starts with the owner asking for one** and naming it (a
version, or "a patch" / "a minor" for web, desktop, or both). Nothing
below is started on Claude's own initiative, and one request covers
one release.

## What a release is

| | Tag | Ships | Notes come from |
|---|---|---|---|
| Web | `web-X.Y.Z` on `main` | `web-release.yml`: prod migrations, then the `release` branch → Vercel prod, then Discord | `web/src/changelog.ts` |
| Desktop | `X.Y.Z` on `main` | `release-win.yml`: the exe → public `bosun-releases`, then Discord | `desktop/CHANGELOG.md` |

Tags are created through a GitHub release (never a bare `git tag`
push), so the notes live on the release too. `main` only ever moves by
a dev → main pull request. Nobody pushes `main` or `release` directly.

## Steps

1. **Notes, on `dev`.**
   - Web: add the version's entry at the top of `web/src/changelog.ts`
     (today's date; a title for a minor). Write the same text to
     `docs/changelog-X.Y.Z.md` — git-ignored, it becomes the release
     body.
   - Desktop: add `## X.Y.Z` at the top of `desktop/CHANGELOG.md`.
   - Written for players: what changed for them, not how. Everything
     user-visible on `dev` since the last tag is covered, and nothing
     that is not shipping is promised.
2. **Check `dev`.** Typecheck (`tsc -b`) and the tests of what
   changed. Read `git log origin/main..dev`: every commit in it is
   about to ship — say so if something in there should not.
3. **Migrations.** List new files under `supabase/migrations/` since
   the last web tag. They must already be on dev's database; prod gets
   them from the release workflow. A release with migrations is called
   out to the owner before the tag.
4. **Push `dev`, open the pull request** dev → main, titled
   `web X.Y.Z — <title>` (or `desktop X.Y.Z`), body listing what ships
   and what merely rides along.
5. **Wait for CI** on the pull request: `web`, `desktop`, `tools` all
   green. Red CI stops the release.
6. **Merge** with a merge commit (`gh pr merge N --merge`). `dev` is
   never deleted.
7. **Cut the release(s)** on `main`:
   - `gh release create web-X.Y.Z --target main --title "X.Y.Z" --notes-file docs/changelog-X.Y.Z.md`
   - `gh release create X.Y.Z --target main --title "X.Y.Z" --notes-file <the CHANGELOG section>`
8. **Watch the workflows to the end** and check the result:
   - Web: `promote` and `announce` green; sc-bosun.space serves a new
     bundle; new migrations are on prod.
   - Desktop: `build-and-release` and `announce` green; the public
     release has the exe and its `.sha256`.
9. **Report** what shipped, what was verified and what was not (the
   Discord rendering and a click-through on prod are the owner's).

## Stop and ask

- CI is red, or a workflow job fails. Never re-tag, delete a tag or
  re-run a failed release job without the owner.
- `main` has commits `dev` lacks.
- A migration is destructive, or not yet on dev's database.
- The notes would have to describe something unfinished.
- Anything done ON the box (`tools/data-sync/HARBOR.md`): commands
  there are the owner's to run.

## The harbor box follows web releases

The box moves itself to the newest `web-*` tag within the hour and
rebuilds when `tools/data-sync` or `shared` changed (HARBOR.md §6). So
a web release IS the box's deploy: when a release changes that code,
say so in the pull request, and after the release check that the
`harbor is up (web-X.Y.Z-0-g…)` notice arrived and the heartbeat is
still green.
