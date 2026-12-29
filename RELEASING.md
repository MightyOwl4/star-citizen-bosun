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
| Web | `web-X.Y.Z` on `main` | `release-web.yml`: prod migrations, then the `release` branch → Vercel prod, then Discord; and the Bosun extension's zip, attached to the release | `web/src/changelog.ts` |
| Desktop | `X.Y.Z` on `main` | `release-win.yml`: the installer and the exe → this repository's release, then Discord | `desktop/CHANGELOG.md` |

Tags are created through a GitHub release (never a bare `git tag`
push), so the notes live on the release too. `main` only ever moves by
a dev → main pull request. Nobody pushes `main` or `release` directly.

Both workflows check the tag before anything else and fail the run
otherwise: the name is exactly `web-X.Y.Z` (web) or `X.Y.Z` (desktop)
— digits and two dots, no suffix — and the tagged commit is on `main`.
`--target main` in step 7 satisfies both; a tag cut from `dev` or from
any other commit does not release. The harbor box applies the same
rule to the tags it follows.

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
   **If a migration creates or replaces a function**, check who can
   execute it on the HOSTED database, dev now and prod after the
   release — hosted Supabase grants EXECUTE on every new function to
   `anon` and `authenticated` by default, `revoke … from public` does
   not remove it, and the RLS audit test (plain Postgres) cannot see
   it:
   ```sql
   select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
   order by 1;
   ```
   The answer must be exactly the audit's `ANON_EXEC` list
   (`tools/data-sync/tests/rls-audit.test.ts`: `shared_ship`,
   `shared_lens`, `mcp_read`). Anything else is a stop-and-ask. A
   migration revokes by name: `from public, anon, authenticated`.
4. **Push `dev`, open the pull request** dev → main, titled
   `web X.Y.Z — <title>` (or `desktop X.Y.Z`), body listing what ships
   and what merely rides along.
5. **Wait for CI** on the pull request: `web`, `desktop`, `tools` all
   green. Red CI stops the release.
6. **Merge** with a merge commit (`gh pr merge N --merge`). `dev` is
   never deleted.
7. **Cut the release(s)** on `main`:
   - `gh release create web-X.Y.Z --target main --title "web X.Y.Z" --latest=false --notes-file docs/changelog-X.Y.Z.md`
   - `gh release create X.Y.Z --target main --title "Bosun desktop X.Y.Z" --notes-file <the CHANGELOG section>`

   `--latest=false` on the web release is not optional: the site's
   download button goes to this repository's "latest release", and
   that must always be the desktop app's.
8. **Watch the workflows to the end** and check the result:
   - Web: `migrate`, `promote` and `announce` green; sc-bosun.space
     serves a new bundle; new migrations are on prod, and the
     anon-execute query of step 3 answers as expected there.
     `extension-build` and `extension-attach` green; the release has
     `bosun-extension.zip` and `bosun-extension.zip.sha256` (the site
     links the zip under its own version, so a web release without
     it leaves that link dead).
   - Desktop: `build`, `publish` and `announce` green; the release
     has `bosun-setup-X.Y.Z.exe`, `bosun-X.Y.Z.exe` and a `.sha256`
     for each, and is marked "Latest". The installer can be tried
     before any tag: Actions → release-win → Run workflow builds it
     as 0.0.0 and publishes nothing.
   - A job that sits in **Waiting** is an environment asking for its
     reviewer (`production`, `production-deploy`, `desktop-release` —
     `docs/github-rulesets.md`). That approval is the owner's click;
     Claude never approves it, by the API or otherwise.
9. **Report** what shipped, what was verified and what was not (the
   Discord rendering and a click-through on prod are the owner's).

## The Bosun extension rides on web releases

The extension (`extension/`, spec 074) has no tag and no release of
its own. Every web release builds it from the tagged commit and
attaches the zip. Its version is the one in `extension/package.json`:
bump it by hand, in the commit that changes the extension, and name
the change in that web release's notes. A sideloaded extension does
not update itself; when the hand-over changes shape, raise the
integration's `protocol` (extension) and `SPVIEWER_PROTOCOL` (web)
together, and the site tells players with an older one to load the
new zip.

## Stop and ask

- CI is red, or a workflow job fails — the tag checks included ("not
  a release tag", "not on main"). Never re-tag, delete a tag or
  re-run a failed release job without the owner.
- `main` has commits `dev` lacks.
- A migration is destructive, or not yet on dev's database.
- A function is executable by `anon` on a hosted database and is not
  on the audit's `ANON_EXEC` list.
- The notes would have to describe something unfinished.
- Anything done ON the box (`tools/data-sync/HARBOR.md`): commands
  there are the owner's to run.

## The harbor box follows web releases

The box moves itself to the newest `web-X.Y.Z` tag on `main` within
the hour and rebuilds when `tools/data-sync` or `shared` changed
(HARBOR.md §6). So
a web release IS the box's deploy: when a release changes that code,
say so in the pull request, and after the release check that the
`harbor is up (web-X.Y.Z-0-g…)` notice arrived and the heartbeat is
still green.
