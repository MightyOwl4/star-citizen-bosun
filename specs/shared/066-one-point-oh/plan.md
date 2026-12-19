# 066 — plan

Drafted 2026-12-18, after the audit (`docs/security-audit-2026-12-18.md`).
Finding numbers (F-nn) refer to that document. The order follows the
spec's "Order" section; this plan fills in steps 2 and 3 in detail and
outlines 4 and 5, whose parts still have open questions.

## Shape of the effort

| Stage | What | Where | Ends with |
|---|---|---|---|
| A | Close the audit's findings | present repository | patch releases, as usual |
| B | Clean the tip for publication | present repository | one last commit before the freeze |
| C | The move: freeze, rewrite, new repository, re-point, prove | both | a patch release from the new repository |
| D | The rest of 066: installer, tested screens, documentation | new repository | planned separately, per part |
| E | 1.0.0, public, the settings checklist | new repository | the announcement |

The site stays in maintenance mode (web 0.29.2 banner) through A to C.

## Where it stands — 2026-12-19

The order changed once: the owner made the repository public on
2026-12-19, before 1.0, so stage E's "public" half is done and its
settings checklist with it. `tasks.md` has the detail.

| Stage | State |
|---|---|
| A | Done but for: enforcing the content policy (T15), OCR in its own process (T18), the desktop's run on Windows (T20a), the handle in the desktop window (T31), the site's wording (T32, now one piece of work with T44), the secrets files in the tree (T23, T33). |
| B | Done. |
| C | Done: web 0.30.1 came from the new repository, the banner is off. |
| — | Public, with rulesets, environments and a clean code scan. Open: the remaining secrets behind environments (T39d). |
| — | The commitment (`COMMITMENT.md`): a draft; T41 to T48 make it true before 1.0 takes the draft mark off. |
| D | Not started. The desktop download is paused until it has a public home. |
| E | 1.0.0 itself: the version, "alpha" out of the wording, the draft mark off. |

Questions the events answered: one announcement or two (the opening
was announced by itself); contributions (the commitment asks for
testing and code, so a contribution page is owed); publishing the
audit documents (they are in the public tree). Player-facing support
links lead to Discord only (owner, 2026-12-19), which replaces "bug
reports move to the repository's issues" in the spec's part 3.

## Stage A — close the findings

Everything gated **R** or **P** in the audit. Each step is shippable by
itself.

### A1. Database fixes that need no decision — migration 00117

**Written and tested 2026-12-18; waits for a commit and for applying to
dev and production.**

Compatible with the web app that is live, so it can go to dev and
production as soon as it is written and tested.

- `delete_account()`: remove the caller's wishlist entries first, delete
  the user, then clear `holding_changes`; refuse a missing caller id
  (F-07, F-09).
- `org_wishlist.created_by` becomes nullable (F-08).
- Remove `holding_changes` rows whose account is gone (F-09; 10 rows on
  production).
- `orgs` owner-update rule: `m.org_id = orgs.id` (F-23).
- `mcp_read`: trades and transits built from named columns; the columns
  of every table the door sends whole are pinned in a test, so a new
  one fails until reviewed (F-11).
- Caps: the three in-rule counts (open pledges, live invites, org lenses
  per kind) become triggers; cap triggers also fire when the parent
  column is updated (F-24).
- `org_invites`: insert grant on `org_id, code, expires_at, max_uses`
  only; `uses >= 0` (F-26).
- `detach_lens`, `hand_over_pledge`, `confirm_pledge`: refuse a missing
  caller id (F-27).
- `lens_shares` org-owner update rule pins `user_id` (F-28, DB-11).
- Tests: `tools/data-sync/tests/audit-066.test.ts`, one case per item
  above, taken from the audit's proof run with the expectations turned
  round.
- Admin console: clear `holding_changes` on delete.
  `docs/moderation-runbook.md`: the dashboard route does not cascade.

### A2. Handles — migration 00118 and a web release

**Decided 2026-12-18: ask, and suggest the in-game name or a nickname
instead of the real one. Written and tested the same day; waits for a
commit, for applying to dev and production, and for a web release.**
The migration and the web change go out together: the prompt needs the
new column, and the narrowed read rule is safe for the web app that is
live (it reads other people's handles only for an org's roster).

- `users.handle_chosen`. Writing the handle is what sets it, so "keep
  the one I have" is the same write.
- `users` read rule: yourself, and people who share an org with you.
- Sign-up: only Discord's name is taken; every other sign-up gets the
  id tail and is asked.
- The accounts whose handle is their Google name (five on production)
  are marked not chosen and keep the name until they answer.
- The two public share functions name no owner until the handle is
  chosen.
- Web: the "Choose your handle" prompt at the next visit (a new handle,
  or keep the present one; no "later"), a handle field in Settings, and
  the menu shows the chosen handle.
- Still open: the share dialog and the org join say which name will be
  shown; the desktop window shows the handle, not the sign-in's name.

### A3. Web hardening — one or two patch releases

- Organisation gear stats: shape checked where read; malformed rows are
  dropped; app-level sync components get their own silent error
  boundary; shape check in the database (F-18).
- Sentry: explicit integration list without the session ping; the route
  tag is the route pattern, not the path; `from` / `to` and Referer
  scrubbed; no slug in invariant reports (F-19).
- Strip a token fragment at start-up; copied links built from origin,
  path and query (F-20).
- "New link" for the SCMDB sink (F-21).
- Content policy: add the third image host, add a report address or
  decide to do without one, then enforce — as its own release, so a
  breakage is easy to tell apart (F-17).

### A4. Sign-in settings on production (F-16)

Site URL to `https://sc-bosun.space`; remove `http://localhost:5173/**`.
A settings change through the management API or the dashboard. Local
development against production stops working with it, which is the
point; dev keeps its own project.

### A5. What the site says (F-12, F-13, F-14)

- Privacy page rewritten against the audit's data inventory: sharing,
  organisations, UEX, the SCMDB link, every outside party with its
  region, backups and their 90 days, what the operator can see, other
  people's names.
- Delete dialog lists what goes. Capture page's "nothing leaves your
  machine" gets its two exceptions.
- This is the same text family as the spec's part 6 page "What Bosun
  reads, and what leaves your machine"; write them together.
- Depends on questions 3, 4 and 5 for sellers, age and export.

### A6. Desktop — next desktop release

- Tesseract resolved to a full path, never the bare name (F-36).
- Capture only when the game is in front; no whole frame to the helper
  when no panel was found; idle collecting sessions end; age limit and a
  delete button for captures (F-37).
- OCR at below-normal priority with capped threads; drop the settings
  broadcast (F-38).
- "Live universe only": hold events until the environment is known, and
  fix the test's line order (F-39, DSK-12) — this is the change already
  waiting uncommitted.
- Log: request URLs off, ids and home folder masked (DSK-4).
- Tokens bound to the issuing server, https only (DSK-5); sign-out
  revokes on the server (DSK-6); logbook off takes effect at once
  (DSK-8); events stamped with the account (DSK-7).
- Helper client ignores the system proxy; labels with outside text are
  plain text (DSK-9, DSK-10); sign-in listener details (DSK-11).
- Consent per kind and a backlog that respects it belong to the post-5.0
  telemetry work, but the backlog fix is small and goes here (F-14).

### A7. Release chain and local setup

- `web-release.yml`: ancestry check first; migrate and push as two jobs;
  `npm ci --ignore-scripts`; the non-personal commit identity (F-29,
  F-30, F-01).
- `release-win.yml`: ancestry check, version pattern on the tag, its own
  environment; `uv run --locked`; build provenance (F-29).
- `harbor-update.sh`: the tag must be on `origin/main`; prune tags
  (F-31). Change on the box goes to the owner as commands.
- Compose files: mount only what each service needs, never `.git`;
  admin on its own network; loopback-only ports. Secrets move out of the
  tree (F-32). `sec.env` goes (F-35).
- `.gitignore`: root `.env*`, keys, certificates, `.dev.vars`,
  `harbor.env` (F-34).
- `CODEOWNERS`, `SECURITY.md` with a private reporting route (F-33).
- MCP Worker: length caps, generic error text; rate rule is a Cloudflare
  setting (F-34). Deploy is owner-run.
- Remove `refresh-crafting.ps1` (F-34).

## Stage B — clean the tip

One commit, last before the freeze:

- `LICENSE` becomes AGPL-3.0 with the handle; a `LICENSE-docs` for CC
  BY-SA 4.0; licence fields in the packages; the site footer wording.
- Real seller names, listing ids and titles replaced in the market
  document and tests (F-02).
- RSI ids in the logbook test lines, the staff nickname in the forum
  fixture, the first name as a test handle (F-03, F-04, F-01).
- Runbook identifiers generalised; stale "MIT / private" and "no user
  data" statements corrected; old slugs updated (F-05).
- Screenshots: per question 2.
- Everything still uncommitted is committed first: the research note,
  this spec folder, the held desktop change.

## Stage C — the move

1. Freeze: a release is out, nothing open, `dev`, `main` and `release`
   on one tree.
2. Rewrite into a fresh clone: authors and committers through a mail
   map; commit messages and file contents through a replacement list
   (the spec's list plus the audit's additions); no tags, no
   pull-request refs.
3. Verify the result: the audit's history scans run again and must find
   none of the listed values; the tree at the tip is byte-identical to
   the frozen tip.
4. Present repository renamed to the archive name by the owner, stays
   private, Actions on until step 7.
5. New private repository under the present name; push `dev`, `main`,
   `release`.
6. Re-point: Vercel's link, Actions secrets and variables (as
   environment secrets, per A7), the backup trust rule (new repository
   id), the sync box's checkout.
7. Prove it: a patch release from the new repository, one night of
   scheduled jobs, one backup. Then Actions off in the archive.
8. Maintenance banner off (`MAINTENANCE = null`).
9. The spec and the readme carry the account of the rewrite.

## Stage D — the rest of 066 (outline)

Parts 2, 4, 5 and 6 of the spec, built in the new repository. Each gets
its own plan section once its open questions are answered: the
installer, the tested-screens list, the documentation and help buttons,
"can be taken over" (runbooks, export, the written ending).

## Stage E — 1.0.0

The first tag of the new repository; the repository turns public with
it; the audit's settings checklist is applied the same hour (rulesets
only become available then). Deploy key and releases token renewed.
The signing certificate is applied for.

## Left for after 1.0

Audit items gated **L**: storage ceilings (F-25), pledge moderation, a
ban list, check-then-act races, the UEX relay's throttle, the sink's
duplicate key, retired-slug tombstones (F-28), admin TLS verification,
backup versioning, pinned base images (F-34), and the low desktop items
not listed in A6.

## Who does what

- Claude: code, migrations, tests, documents; hosted migrations as they
  are written; releases when asked, one request each.
- Owner: answers to the audit's seven questions; anything on the AWS
  box; GitHub, Vercel and Cloudflare settings; the rename; renewing
  credentials; `wrangler deploy`.
