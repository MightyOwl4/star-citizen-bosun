# Security and privacy audit — 2026-12-18

Whitebox audit of the whole repository and the hosted setup, done before
the move to 1.0 and to an open repository (spec 066). It follows
`docs/security-audit-2026-11-04.md`; items fixed there are not repeated
unless they came back.

**Do not publish this file while findings in it are open.** It names
unfixed weaknesses. Once the fixes are in, it can go out as disclosure,
like the November one.

## Verdict

- **No way was found for one account to read or change another
  account's data**, and no way for an anonymous visitor to reach user
  data beyond the three intended doors. No secret is in the tree or in
  any commit.
- **Three things are broken today and matter most:**
  1. Account deletion fails for some accounts and leaves a copy of the
     stock behind for the rest (F-07, F-08, F-09).
  2. A Google sign-in's real name becomes the public handle, every
     signed-in account can list all handles, and nobody can rename
     (F-10).
  3. Publishing the repository as it stands would publish the owner's
     name and address, and a real third person named as a flagged
     seller (F-01, F-02). That cannot be undone after the first push.
- Next in line: production sign-in settings that still point at
  localhost (F-16), the release chain where one tag is the whole gate
  (F-29 to F-31), and two desktop items (F-36, F-37).

Scale, for judging severity: production has 13 accounts, no
organisations, 3 lens share links and 3 ship share links.

## Status of the fixes

Migrations 00117 to 00119 were committed and applied to the dev and
production databases on 2026-12-19, and checked there from the
catalogue. The web changes reach players with the next web release;
until then the site that is live is the old one. "Done" below means
written and tested, not yet released, unless it says otherwise.

| Finding | Fixed by | State |
|---|---|---|
| F-07, F-08, F-09 | migration 00117; admin console delete; moderation runbook | done, tested |
| F-11 | 00117: trades and transits leave by named columns; a test pins the columns of every table the door sends whole | done, tested |
| F-23, F-26, F-27 | 00117 | done, tested |
| F-24 | 00117: three caps become triggers; share links and rules lose the update that moved them; pool and wishlist caps fire on a move | done, tested |
| F-28 | 00117 covers one item: an org owner can no longer re-sign a share link | rest open |
| F-10 | migration 00118 and the web app: a handle is chosen, not taken from the sign-in (owner's decision, 2026-12-18: ask, and suggest the in-game name or a nickname). Only Discord's name is taken at sign-up; the accounts whose handle is their Google name are asked at the next visit and keep it until they answer; share pages name no owner until the handle is chosen; a handle is readable by its owner and org-mates only; Settings has a handle field | done, tested, on production; the share dialogs and the invite page say which name will show; the desktop window still shows the sign-in's name |
| F-01 to F-05 | clean tip, 2026-12-19: licence files and fields; invented seller names, listing ids and game ids in tests and in `docs/`; the first-name test handle; the stale "MIT / private" and "no user data" statements; repository ids and the bucket name out of the backup runbook. F-04 was no finding: the forum fixture's nickname was a placeholder from its first commit | the release commit's name and address in `web-release.yml`; the five screenshots; history itself, which only the rewrite cleans |
| F-16 | the reason for the localhost entry — a local build pointed at production data — has a replacement: `tools/data-sync/bin/pull-my-data.sh` copies one account's data from production into dev | done on production 2026-12-19: site URL `https://sc-bosun.space`, the `localhost:5173` entry removed. The desktop entry got its trailing `*` the same day; a fresh desktop sign-in is still to be seen |
| F-18 | web: stats are shape-checked where they are read (org pool rows, the public share page); a quiet boundary around each app-level worker and one around the routed page, so a crash keeps the header; migration 00119 refuses malformed stats on the way in | done, tested; the lock-out itself was never reproduced in a browser |
| F-17 | the third image host and the dev project are on the policy's lists | enforcing open: its own release, after a browser pass on a preview |
| F-19 | Sentry keeps an allow-list of the SDK's defaults (the session ping is out — confirmed in the installed SDK, 11.23.0: `integrations: []` leaves every default on); paths leave as route patterns; referrer and navigation crumbs scrubbed | done, tested |
| F-20 | a token fragment is removed before the sign-in client reads the address; copied links and the sign-in return address carry no fragment | done, tested |
| F-21 | "New link" on the SCMDB page replaces the token | done; the token is still stored as plain text and travels in the path |
| F-29, F-30 | both release workflows refuse a tag that is not `X.Y.Z`-shaped or not on `main`; the web release is two jobs in two environments (migrate: the owner connection and npm with `--ignore-scripts`; promote: the deploy key, git and jq only); the desktop release has its own environment and locked dependencies | written, linted; unproven until the next release. The secrets are still repository secrets: moving them into the environments is the owner's (`docs/github-rulesets.md`) |
| F-31 | the box follows only a `web-X.Y.Z` tag that is on `origin/main`, and drops tags deleted on GitHub | done, tested on a throw-away clone; reaches the box with the next web release |
| F-32 | each dev container mounts its own package and what it imports; `.git` and other packages' secrets are in none; secrets files inside a mounted package read as empty; the proxy answers for the admin host to the machine only (a separate network alone did not stop the web container: it could ask the proxy); loopback ports | done, running locally and checked there. The secrets files still sit in the tree |
| F-33 | `.github/CODEOWNERS` | binds once the `main` ruleset requires a code-owner review |
| F-34 | root ignore rules for `.env*`, keys, certificates, `.dev.vars`, `harbor.env`; `SECURITY.md`; MCP tools cap their arguments and answer a failure with one fixed sentence (live since the deploy of 2026-12-19); `refresh-crafting.ps1` removed (it was not registered as a task on this machine) | rest open |
| F-36 | Tesseract is found and started by its full path; the working folder and the exe's folder are never searched | done, tested in the container; not yet run on Windows |
| F-37 | every grab passes one foreground test; with no panel found the helper is not asked; an idle collecting session ends; captures have an age limit (asked once before anything is deleted) and a delete button | done, tested in the container; not yet run on Windows. A cloud reader set by hand still gets the whole frame |
| F-38 | Tesseract runs below normal priority on one thread, RapidOCR on two; the settings broadcast is gone (the setting now takes a Windows sign-out to be seen) | the in-process OCR worker's priority is open |
| F-39 | DSK-4, -5, -6, -8, -9 (proxy), -10, -11 (but the exclusive bind), -12 | done, tested in the container; DSK-7, -13, -14, -15 open |
| everything else | — | open; see `specs/shared/066-one-point-oh/plan.md` |

Tests: `tools/data-sync/tests/audit-066.test.ts` (15 cases; the eleven
for 00117 were each first shown failing against the old rules); the full data-sync suite passes
(274 tests); web unit tests for the stats check pass and the web
typecheck is clean.

## How it was done

Six reviewers read the code in parallel, read-only: database access
rules, database functions and edge functions, web, desktop, services and
CI, and product privacy. Their reports were then checked, and each
finding below carries how far that went:

| Mark | Meaning |
|---|---|
| **Proven** | Reproduced on a fresh local database built from the 116 migrations, or read from the production catalogue |
| **Checked** | The code, file or setting was read again by the lead after the reviewer reported it |
| **Reported** | One reviewer's reading only; not re-checked |

Also run:

- gitleaks 8.30.1 over all 760 commits, and a second pattern scan of
  every added line in history.
- Read-only catalogue queries on both hosted databases (in a `READ ONLY`
  transaction; counts and catalogue facts only). Dev and production
  agree on every rule; they differ only in row counts.
- The sign-in settings of both hosted projects, through the management
  API.
- The GitHub repository's settings: environments, Actions permissions,
  secret names.
- A throwaway test that tries ten of the claimed database flaws. It
  lives outside the repository; its cases become regression tests with
  the fixes.

Columns below: **Sev** is severity at today's scale. **Gate** is when it
must be closed: **P** before the repository is public, **R** before the
1.0 release, **L** can follow later.

---

## 1. What publishing the repository would expose

| ID | Sev | Gate | Finding | How verified |
|---|---|---|---|---|
| F-01 | High | P | Owner's name and personal address in the tree and in history; the former org's name in history | Checked |
| F-02 | High | P | A real marketplace seller is named, with a negative verdict | Reported, places checked |
| F-03 | Low | P | Owner's own game identity in fixtures | Reported |
| F-04 | Low | P | A CIG staff forum nickname, 200 times, in a fixture | Reported |
| F-05 | Low | P | Infrastructure identifiers and stale statements in documents | Checked in part |
| F-06 | — | — | No secret in the tree or in history | Proven |

**F-01.** (SVC-1, PRV-2)
- `LICENSE` line 3 holds the name, and the file is still MIT; `mcp/package.json` says MIT too.
- `.github/workflows/web-release.yml:72` sets the personal address as the release commit identity. Its comment says the address "is already public on every commit", which is now the opposite of what is wanted.
- About 790 commits carry the personal address as author, two carry the real name, and one annotated tag carries the address.
- The former org's name is in `web/FRONTEND_ARCHITECTURE.md` from the first commit until `007e270`, and in that commit's subject.
- The Windows account name is in the history of `tools/data-sync/refresh-crafting.ps1` between 2026-08-28 and 2026-11-07.
- The owner's first name is a test handle in `web/tests/pages/OrgsPage.test.tsx:90,92` (Reported).
- Fix: the history rewrite into a new repository, as decided in 066. Author and committer go through a mail map, commit messages are rewritten too, pull-request refs and old tags are not carried over. The release workflow gets an address that Vercel accepts and that is not personal.

**F-02.** (PRV-1)
- `docs/uex-marketplace-history.md` names a real UEX username as a storefront, with listing counts, a query URL with the name, real listing ids and two listing titles quoted word for word.
- `tools/data-sync/tests/market.test.ts` uses the same name as its example of a flagged seller, and a second name that looks real beside a listing id.
- The person never dealt with Bosun. Replace with invented names and ids; the tests only need them to agree with each other.
- The rewrite must take these out of history as well, so they join the scrub list in 066.
- `tools/data-sync/market-sellers.json` is tracked and empty today. A curated deny list would publish names; it belongs in an ignored file or a private table.

**F-03.** (PRV-19, DSK info) Five refinery screenshots under `desktop/fixtures/` show the owner's handle and balance. `desktop/tests/logbook/lines.py:183` and about 15 more lines carry the owner's RSI account id and character id. The handle is also in `desktop/src/bosun/extract/local_ocr/layout.py:123`, `extract/validate.py:310` and two test files. The handle is public by decision (it is on the copyright line). The account and character ids should be replaced; the balance is the owner's call.

**F-04.** (PRV §5) `tools/data-sync/fixtures/spectrum-threads.json` holds one staff nickname on public forum posts. Only the staff badge is read (`src/patchwatch.ts:136`), so a placeholder does the same job.

**F-05.** (SVC table)
- `docs/backup-runbook.md` holds the dev project ref, the bucket name and region, and the numeric owner and repository ids.
- `docs/security-audit-2026-11-04.md:394-406` lists owner actions still open, which tells a reader what may be unconfigured.
- `tools/data-sync/HARBOR.md` and `tools/data-sync/src/images.ts:14` name the old repository slug.
- `.github/workflows/release-win.yml:69-71` tells users the project is MIT and private.
- `mcp/README.md:5` says "no account, no user data", which the signed-in tools contradict.
- The production project ref is in four tracked files. That one is public by design: it is in every page load.

**F-06.** One hit in gitleaks: the Supabase publishable key in `mcp/wrangler.jsonc`, which is meant to be public. Database URLs in history are local defaults or placeholders. No `.env` file was ever committed; only `.env.example` files.

---

## 2. Account deletion and identity

| ID | Sev | Gate | Finding | How verified |
|---|---|---|---|---|
| F-07 | High | R | Deletion is refused when the account has an open wish on a named preset | Proven |
| F-08 | High | R | Deletion is refused for the author of an org wishlist entry in an org that lives on | Proven |
| F-09 | High | R | Deletion leaves the account's stock trail behind | Proven |
| F-10 | High | R | The handle is the sign-in provider's display name, listable by any account, public on share pages, and cannot be changed | Proven |
| F-11 | Medium | R | The AI connection door returns the trade partner's in-game name | Proven |
| F-12 | Medium | R | The privacy page is behind the product | Checked |
| F-13 | Medium | R | Other people's data is kept with no notice and partly for ever | Reported |
| F-14 | Low | R/L | Smaller privacy gaps (list below) | Reported |
| F-15 | — | — | The 90-day logbook deletion works | Proven |

**F-07.** (FN-3)
- `delete_account()` deletes the `users` row and lets the cascade do the rest. The cascade reaches `craft_presets` before `wishlist_entries`, and the guard trigger from `00060_wishlist_preset_guard.sql` refuses to delete a preset that an open wish points at.
- Local run: `preset "My build" is the live target of open wishlist entries — remove those wishes first`.
- Production has the same trigger order, and 4 of the 13 accounts have a wish tied to a preset.
- Fix: delete the caller's wishlist entries first inside `delete_account()`.

**F-08.** (DB-3, FN-2, PRV-4)
- `org_wishlist.created_by` is `not null` with `on delete set null` (`00071_org_wishlist_pledges.sql:28`). Deleting the user tries to null a column that refuses nulls, and the whole deletion aborts.
- Local run: `null value in column "created_by" … violates not-null constraint`.
- Production: no account is affected today (there are no organisations).
- Fix: make the column nullable.

**F-09.** (FN-1, PRV-5)
- `delete_account()` clears `holding_changes` first and deletes the user second. The cascade then deletes each holding, and the audit trigger writes one new `deleted` row per holding: owner id, what, where, quality, quantity.
- Local run: 2 holdings, account gone, 2 rows left.
- Production: 10 such rows are there now, from one deleted account.
- The admin console's delete (`admin/server/index.ts:293-295`) does not clear the table at all.
- `docs/moderation-runbook.md:86-88` says deleting the sign-in user in the Supabase dashboard cascades the same way. It does not: `public.users` has no foreign key to `auth.users` (checked on production), so that route leaves all the data.
- Fix: clear `holding_changes` after the user row goes; remove the existing orphans; same in admin; correct the runbook.

**F-10.** (DB-1, WEB-2, PRV-3)
- The sign-up trigger takes the handle from the provider's `global_name`, `full_name` or `name` (`00078_security_hardening.sql:300-322`). For Google that is normally the person's real name.
- Production: 6 of 13 accounts have a Google sign-in, and 5 handles contain a space.
- The handle goes to anonymous visitors on lens and ship share pages ("by …"), to every member of an org, and to **any signed-in account**: the `users` read rule is `using (true)` with a grant on `id, handle`. Local run: an unrelated account reads all users.
- Nothing in the web app writes the handle, although the grant to do so exists.
- The privacy page says what you put in is "visible only to your account".
- Fix: a rename field in Settings; a handle chosen at first sign-in or first share, never the Google name by default; handles served only to people who share an org with you; the share dialog says which name will show. The five existing handles need a decision (question 1 at the end).

**F-11.** (DB-7, FN-7, PRV-7)
- `mcp_read` builds a trade as "the whole row minus `user_id` and `peer_handle`" (`00103_mcp_read_blueprints.sql:150`). `trades.peer_ign` was added later (`00108`), so it comes out. So does `logbook_event_id`.
- Local run: the output's keys include `peer_ign`.
- Bosun's own server drops the field before the AI sees it, but anyone holding a connection token can call the door directly.
- The site promises that an AI connection "never includes … the names of players you traded with".
- Fix: build every section from named columns, so a new column stays in until someone lets it out; a test that fails when a column appears.

**F-12.** (WEB-6, PRV-6, PRV-10, PRV-12) `web/src/pages/PrivacyPage.tsx`, last updated 2026-08-14.
- "Visible only to your account" is untrue once a lens is shared, attached to an org or fed to UEX.
- Not mentioned at all: share links, organisations, the UEX integration and its stored key, the SCMDB link, Vercel, Cloudflare, AWS (backups and the sync box), the image hosts, and what the operator can see.
- "Immediately and permanently" for deletion: daily backups keep everything for 90 days.
- The browser contacts parties the page does not name. Catalogue images are loaded straight from three outside hosts, also on anonymous share pages. For UEX users the browser calls UEX directly with their UEX username.
- Sentry's region (US) is not given; nothing has a region.
- The delete dialog names only "holdings, refinery orders, presets".

**F-13.** (PRV-8, DB-15)
- UEX sellers: `market_listings` keeps username, title and free-text description for ever; `market_sellers` is a profile per username with a storefront verdict. No API role can read them and no page shows them, but they are in the backups.
- Other players: transfer counterparties and ship owners sit in `logbook_events` (90 days), in `logbook_state.ship_owner` (never cleared), in `trades.peer_handle` and `peer_ign` (until deletion), and in the desktop's local file (for ever).
- The site tells the account holder about the two logbook exceptions. Nothing covers the sellers.
- Fix options: hash or drop seller names after classification, a retention limit for listings, clear `ship_owner` when its event ages out, a paragraph on the privacy page.

**F-14.** Smaller items.
- No export of one's own data exists, while the Terms promise "enough notice to export what's yours" (PRV-15). 066 already lists this to be checked.
- No age or terms step at sign-in; the Terms say "old enough to hold an account", and CIG's telemetry terms ask for 18+ (PRV-16).
- Logbook consent is one answer plus two group switches, kept only on the machine. Events of a kind switched off later are still sent from the backlog (PRV-13). The decision of 2026-12-18 rests on "consent per kind"; today it is per group.
- Place sightings are stored per account and reviewed across accounts by the owner; the privacy page says "in your account" (PRV-17).
- A share link shows the Discord identity by default when the account has one (PRV-18), and the identity is whatever the client sends: any Discord id can be claimed (DB-10, WEB-7, FN-14).
- A leaver's delivered pledges stay with their id (PRV-19). `integration_events` is never pruned.
- Vercel previews of `main` run against the production database (`ARCHITECTURE.md:81-86`).

**F-15.** (PRV-9) The reviewer could not tell whether the daily deletion runs. On production the sync role holds the right to run it, and of 7,074 events none is older than 91 days.

---

## 3. Sign-in and the web app

| ID | Sev | Gate | Finding | How verified |
|---|---|---|---|---|
| F-16 | Medium | R | Production sign-in settings still point at localhost | Proven |
| F-17 | Medium | R | The content policy is report-only, reports go nowhere, and its image list is out of date | Checked |
| F-18 | Medium | R | A member can crash the org Gear page for everyone, and can lock owners out of the app | Checked |
| F-19 | Low | R | Sentry gets more than the site says | Checked in part |
| F-20 | Low | L | Session tokens can be left in the address bar and copied by the link buttons | Reported |
| F-21 | Low | L | The SCMDB link cannot be renewed | Reported |

**F-16.** Production project, read through the management API.
- Site URL is `http://localhost:5173`. A sign-in whose return address is missing or refused lands there.
- `http://localhost:5173/**` is on the allowed return list.
- Either way, sign-in tokens can be delivered to whatever listens on that port on the player's own machine. A crafted sign-in link is enough to start it.
- Fix: site URL `https://sc-bosun.space`; drop the localhost entry from production (the dev project keeps its own). The desktop's `http://localhost:8734/callback` stays.
- Also there: minimum password length 6 and no leaked-password check. Neither matters while e-mail sign-in is off.

**F-17.** (WEB-3) `web/vercel.json:44-45`.
- The header is `Content-Security-Policy-Report-Only` with no report address, so "enforce after a few quiet days" can never be shown.
- `img-src` allows two hosts. The catalogue uses three: `media.starcitizen.tools` (13,220 rows), `cstone.space` (2,483) and `cdn.star-citizen.wiki` (1,013). Enforcing the policy as written would break a thousand images.
- `connect-src` names only the production project, so a preview built against dev would break.
- Until it is enforced, nothing limits where scripts, requests and images may go, and the session sits in `localStorage`.

**F-18.** (WEB-1)
- `org_contributions.stats` is written by each member's client and read by every other member. The database checks its size, not its shape; the web app trusts the shape (`web/src/lib/stashLens.ts:346-351`).
- One row with `stats: {}` makes every member's Gear tab show the error panel.
- With a live org share link on a gear lens, a second malformed shape throws inside the app-level sync component, which sits under the single top-level error boundary. Owners then see the error panel on every page and cannot reach the kick button. That second part is from reading; it needs a browser test.
- Production has no organisations today.
- Fix: validate the shape where it is read; give the app-level sync components their own silent error boundary; a shape check in the database.

**F-19.** (WEB-4, PRV-11) `web/src/lib/report.ts`.
- The route tag is the real path, so share slugs and invite codes reach Sentry (checked: `setRoute` sends the pathname). Those are the keys to the shared page or to joining an org.
- `integrations: []` keeps the SDK's defaults. The reviewer read in the installed SDK that these include one that sends a ping per page load, which is not an error (Reported).
- Navigation breadcrumbs and the Referer header keep query strings the page says are never sent (Reported).
- The "no account id, handle or e-mail" claim holds in code.

**F-20.** (WEB-5) A sign-in link without a code challenge makes the server answer with tokens in the address fragment. The app refuses them but leaves them in the address bar, and the "Link" buttons copy `window.location.href`. Fix: strip such a fragment at start-up and build copied links from origin, path and query.

**F-21.** (WEB-8, FN-13) The link's token survives disable and enable and has no "new link" button, while the page says to treat it like a password. It is stored as plain text and travels in the URL path.

Smaller (WEB-10): the UEX key and a fresh connection token stay in the query library's memory until the component unmounts; the public gear page's Copy button puts owner-written text on the visitor's clipboard.

---

## 4. Database rules

| ID | Sev | Gate | Finding | How verified |
|---|---|---|---|---|
| F-23 | Medium | R | An org owner cannot rename or edit their own org | Proven |
| F-24 | Medium | R | Row caps can be walked past | Proven |
| F-25 | Medium | L | No ceiling on what one account can store | Reported |
| F-26 | Low | R | An org owner can mint an invite that never expires | Proven |
| F-27 | Low | R | Three org functions let a caller with no identity through | Proven (latent) |
| F-28 | Low | L | Smaller items (list below) | Reported |

**F-23.** (DB-2)
- The owner-update rule on `orgs` (`00078:158-167`) asks that the default lead be a member of the org, but the unqualified `id` inside the subquery binds to `org_members.id`. Production's stored rule reads `m.org_id = m.id`.
- So the check passes only when some membership row happens to have the same number as its org. That is true for the very first org on a database, which is why every test passes.
- Local run with a second org: `new row violates row-level security policy for table "orgs"` on a plain rename.
- `create_org` always sets a lead, so this hits every org but the first. Production has none yet.
- The rule it was meant to enforce is still enforced where it matters (`confirm_pledge` checks membership itself).
- Fix: `m.org_id = orgs.id`.

**F-24.** (DB-4, FN-4)
- Three caps are counted inside the insert rule: 50 open pledges, 10 live invites, 5 org lenses per kind. A count there does not see rows the same statement is adding. Local run: 500 open pledges in one insert.
- The other caps are triggers on insert only, and four tables let the capped parent be changed by update. Local run: 20 share links on one lens against a cap of 10. Same move for lens rules, org contributions and org wishlist entries.
- The trigger caps do hold against a bulk insert (local run: refused at ten).
- Fix: move the three counts into triggers; fire cap triggers on update of the parent column, or take the parent column out of the update grant.

**F-25.** (DB-5, FN-5, FN-9, DB-12)
- The logbook allows 200,000 events of 4 KiB per account, about 0.8 GB.
- No row cap on holdings, boxes, trades, transits, ships, settings, presets, wishlist and others. `fleet_share` serves an owner-written blob of up to 64 KiB per ship to anonymous visitors, ships uncapped.
- Unbounded columns: `lens_rules.subject_uuids`, `user_settings.key`, the two `slot_key` columns, `recorded_build`, `craft_log.slots`.
- `mcp_read` returns whole sections with no limit.
- Several functions loop over whatever array is sent. The statement timeouts (3 s anonymous, 8 s signed in, checked on production) are the only brake.
- Ten length checks from the November fixes are still marked not validated on production.

**F-26.** (DB-6, FN-10) The client may set `created_at` and `uses` on an invite. Local run: an invite stored with `created_at` in 2099 and `uses` at minus 100,000. Fix: insert grant on four columns only.

**F-27.** (FN-8) `detach_lens`, `hand_over_pledge` and `confirm_pledge` compare with `<>`, which says nothing when the caller has no id. Today only signed-in callers may run them. On hosted, anonymous callers could until migration 00102 (2026-12-12). Local run with the right granted back: an anonymous caller handed over a pledge. Production has never had a pledge, so that window did no harm there. Fix: refuse a missing id at the top of every such function.

**F-28.**
- Delivered pledges are permanent, uncapped and survive a kick; the owner has no delete for them (DB-8, FN-11).
- A kick is not a ban: any still-valid code lets the member back in (DB-9).
- An org owner can rewrite `lens_shares.user_id` (DB-11).
- Check-then-act races: two owners demoting each other leave an org with none; caps can be overshot by parallel requests (FN-12).
- The UEX relay's `ping` and `check` are unthrottled and spend Bosun's own UEX token; the daily push cap is not atomic (FN-6).
- The SCMDB sink's duplicate key is global, so one user could block another's events if ids are guessable; the body is parsed before the token is checked (FN-13).
- A deleted share link's slug can be registered again by anyone (FN-14).
- `org_live_invite_count` and `org_contributor_count` answer for any org id (FN-15).
- Hosted default privileges: new functions made by the migration role are still executable by signed-in users unless revoked by name, and anything created through the dashboard gets full grants for both API roles. Every migration since 00102 revokes by name; the local test cannot see this.

---

## 5. Release chain, CI and the local setup

| ID | Sev | Gate | Finding | How verified |
|---|---|---|---|---|
| F-29 | Medium | P | One tag is the whole release gate, and nothing ties it to `main` | Checked |
| F-30 | Medium | P | The deploy key and the production owner connection sit in the same step as `npm ci` | Checked |
| F-31 | Medium | P | The sync box runs whatever the highest `web-*` tag points at | Checked |
| F-32 | Medium | P | "Dependencies only run in Docker" contains little: every dev container mounts the whole repository | Checked |
| F-33 | Medium | P | An outside pull request can carry instructions for the owner's AI sessions | Reported |
| F-34 | Low | P/L | Smaller items (list below) | Reported, part checked |
| F-35 | — | now | Two values from `sec.env` were printed during this audit | — |

**F-29.** (SVC-2, DSK-3)
- `web-release.yml` fires on any `web-[0-9]*` tag, runs every migration on production with the owner connection, then force-pushes `release`, which Vercel deploys. `release-win.yml` fires on any `[0-9]*` tag and publishes an exe. Neither checks that the tagged commit is on `main`.
- GitHub settings, read 2026-12-18: all seven secrets are repository-level; the two environments have no protection rule and no secrets; rulesets are not available on a private repository on this plan, so none is in force; Actions may run any action and full-SHA pinning is not required. The default token is read-only and cannot approve pull requests, which is right.
- Any workflow file on any branch pushed with write access can read every secret.
- The desktop build writes the tag name into Python source unquoted (`desktop/bin/build-win.sh:26-30`).
- Today only the owner can push, so this is a matter of the owner's own token being stolen. It becomes serious with a second writer.
- Fix: tag and branch rulesets once public; a `production` environment with a required reviewer holding the owner connection, deploy key and releases token; an ancestry check as the first step of both release jobs; a version pattern check on the tag.

**F-30.** (SVC-3) `web-release.yml:38-59`. Every install script of every dependency in `tools/data-sync` runs with the production owner connection in its environment and a write deploy key on disk. `docs/github-rulesets.md:84-91` lets that key bypass rules on `main` as well as `release`. Fix: two jobs, one that migrates without the key, one that pushes without npm; `npm ci --ignore-scripts`.

**F-31.** (SVC-4) `tools/data-sync/bin/harbor-update.sh:77-93` checks only that the tag descends from the current checkout. The script replaces itself and runs hourly as a user in the `docker` group. A bad tag deleted on GitHub stays on the box. Fix: require the tag to be an ancestor of `origin/main`; prune tags. The box must also be re-pointed at the new repository.

**F-32.** (SVC-5, WEB-9)
- `docker-compose.yml:27,38`, `mcp/docker-compose.yml:10` and `tools/data-sync/docker-compose.yml:47` mount the repository root. Inside, every ignored secrets file is readable: `admin/.env` (owner connections), `tools/data-sync/.env.hosted`, `mcp/.env`, `web/.env.sentry`, `sec.env`, `certs/*.key`.
- `.git/` is writable from inside, so a hook planted there runs on the Windows host at the next git command.
- The web container can call the admin API directly on the compose network.
- Two ports are bound on all interfaces: `54321` (data-sync stack) and `8787` (MCP dev).
- Once outside pull requests exist, checking one out and starting the stack is enough.
- Fix: secrets outside the tree; mount only what each service needs, never `.git`; admin on its own network; outside pull requests reviewed in a clone with no secrets.

**F-33.** (SVC-6) `CLAUDE.md`, `.claude/skills/`, `.specify/scripts/` are tracked and loaded by an AI session; `.claude/settings.json` is neither tracked nor ignored. The working clone has production credentials and a GitHub login that may cut releases. Fix: the same rule as F-32, plus code owners and required review on those paths and on `.github/`.

**F-34.**
- Third-party data is stored unbounded: the wiki's image URL is stored as given, strings have no length caps, and the crafting mirror is read at a moving branch. Those names are passed on to AI clients by the MCP tools (SVC-7).
- Backups: the "write-only" role can overwrite existing dumps unless the bucket has versioning; the workflow prints each dump's key, and Actions logs of a public repository are public; the trust rule pins the repository id, which changes with the new repository, so backups stop until it is rewritten (SVC-8).
- `tools/data-sync/refresh-crafting.ps1` runs the checked-out branch against production with the owner connection, as a daily task (SVC-9). The mirror feed has replaced it.
- The admin console talks to production without verifying the certificate (SVC-10; accepted in November, unchanged).
- Ignore rules (checked): a root `.env`, `supabase/.env`, `desktop/.env`, `.dev.vars`, `tools/data-sync/harbor.env`, `*.pem` and `*.pfx` are **not** ignored. That matters with a signing certificate planned.
- The MCP Worker has no rate limit and no length caps on its arguments, and passes 300 characters of database error text to the client (SVC-12).
- Build hardening: no provenance for the exe; the checksum travels with the exe; PyInstaller's own dependencies float; base images are moving tags; `certs/generate.sh` does not mark the certificate as not-a-CA (SVC-13, DSK-3).
- No `CODEOWNERS`; `SECURITY.md` offers only a Discord message.

**F-35.** While listing key names, one reviewer's command masked `KEY=value` lines but printed comment lines. Two commented-out values from `sec.env` (repository root, ignored, never tracked, last changed 2026-07-19) went into the reviewer's output. One has the shape of a Google OAuth client secret; the other is an unlabelled credential-like string. They are not repeated here or anywhere else, but they are in this session's stored transcript. If either is still valid it should be renewed, and the file removed from the tree either way.

---

## 6. Desktop app

| ID | Sev | Gate | Finding | How verified |
|---|---|---|---|---|
| F-36 | Medium | R | Tesseract is started by bare name | Checked |
| F-37 | Medium | R | A capture grabs the primary screen whatever is in front | Checked |
| F-38 | Medium | R | The "low priority, capped threads" rule for OCR is written down but not built | Checked |
| F-39 | Low | R/L | Smaller items (list below) | Reported |

**F-36.** (DSK-1) `desktop/src/bosun/extract/local_ocr/engine.py:16-32`. When `tesseract` is found on the search path the function returns without telling pytesseract the full path, so pytesseract starts the bare name. On Windows that looks in the exe's own folder and the working folder first. A `tesseract.exe` dropped beside `bosun.exe` (typically Downloads) would run hidden with the player's rights at the next uncertain digit. The search order inside the packaged exe needs a runtime test. Fix: always resolve to a full path, leaving out the working folder and the exe's folder.

**F-37.** (DSK-2, PRV-14)
- `capture/hotkey.py:44-51` grabs monitor 1 with no check that the game is in front. Press the hotkey over a browser or Discord and the frame is written to `~/.bosun/captures`.
- When OCR finds no refinery panel, the **whole frame** goes to the helper endpoint (`extract/helper/pipeline.py:156-157`). A cloud provider set by hand always gets the whole frame.
- In collecting mode every Left-Shift tap grabs the screen, with no time limit.
- Captures are pruned by count only (200). In-game frames show other players' names and chat.
- The Capture page says "everything local … nothing leaves your machine".
- Fix: grab only when the game is the foreground window (the overlay already has that test); never send a whole frame when no panel was found; end an idle collecting session; an age limit and a "delete captures" button; qualify the claim on the page.

**F-38.** (DSK EULA check) The project's own hard rule says OCR runs "in short bursts at low process priority". No priority call and no thread cap exists anywhere in `desktop/src`. Every other EULA rule holds: no input is sent, no process is opened, game files are opened read-only, and the only telemetry call is the stream. One thing to flag: `logbook/telemetry_setting.py:54-63` broadcasts a settings-changed message to every top-level window, the game's included if it runs. It is a notification and not input, it fires only from a Settings button, and dropping it costs nothing because the launcher must be restarted anyway.

**F-39.**
- `bosun.log` records every request URL, 187 of them with the account id, plus the Windows user name in paths and the start-up command line; users are asked to post the log on Discord (DSK-4). No token or key value is in it.
- Tokens are not bound to the server that issued them: an edited `config.json` or an environment variable can point the app at another server, and the next refresh hands over the refresh token. `http://` is accepted (DSK-5).
- Sign-out deletes the local file only; the server session lives on (DSK-6).
- Logbook events and consent belong to the machine, not the account: a second account on the same Windows profile gets the first one's unsent events (DSK-7).
- Turning the logbook off takes effect only after a restart (DSK-8).
- The helper endpoint: on by default at `127.0.0.1:11434`, any `http(s)` host accepted without a warning, and the system proxy may be used for those calls (DSK-9).
- Text from the helper reaches labels that auto-detect rich text (DSK-10).
- Sign-in loopback: the redirect says `localhost` while the listener binds `127.0.0.1`; the port is not bound exclusively; one stalled connection blocks sign-in for three minutes (DSK-11). The code-challenge and state handling are correct.
- **The uncommitted "live universe only" change has a gap** (DSK-12): in real `Game.log` files the session-start line comes before the Environment line, so a test-universe log still emits a session start, and its end is then dropped. The test passes because it feeds the lines in the reverse order.
- Any local program listening on the telemetry port while the game is closed can feed balances (DSK-13).
- Dropped files are decoded by content, not by suffix (DSK-14).
- A player-named chat channel might forge a "ship boarded" row; needs an in-game test (DSK-15).

---

### The run on Windows the desktop fixes still need

The fixes for F-36 to F-39 were written and tested in the Linux test
container. `app.py`'s wiring is exercised by no test. Before a desktop
release, with the game running:

1. Packaged exe: Tesseract is found in `Program Files\Tesseract-OCR`; a `tesseract.exe` beside `bosun.exe` is ignored; no console window flashes; Task Manager shows it below normal priority.
2. Read time of a refinery scan with RapidOCR on two threads.
3. The foreground test with the hotkey, the snapshot key, dwell and hold-sweep: borderless and fullscreen, and after clicking Bosun's own collect window or a confirm dialog (the game is then not in front until clicked).
4. A collecting session left alone ends after five minutes and lands in the review.
5. The captures age question at first start, all three answers; Settings → Delete captures.
6. Sign-in through both providers; an `auth.json` from before this change still counts as signed in (worst case: one forced sign-in).
7. Sign-out ends the session on the server while the web app stays signed in.
8. Logbook "Turn off" stops reading and sending without a restart.
9. `bosun.log` after a session: no request addresses, no account id, no Windows user name.
10. A PTU session leaves nothing in the logbook; a LIVE one after it does.
11. The telemetry passphrase (5.0, added 2026-12-19): with none, Settings says "no passphrase" and the overlay too; pasted from the game's options, the balance arrives without a restart; Regenerate in the game turns the state to "refused", the new one pasted brings it back; Forget stops the stream; `~/.bosun/telemetry.json` and `bosun.log` do not show the passphrase.
12. The Windows variable of before 5.0: Settings offers "Remove" where it is set. After removing it and signing in to Windows again, does the stream still come with only the game's option on? (CIG's documentation says so; not yet measured here.)

---

## Checked and found sound

**Database.** Row-level security is on for every table; anonymous visitors hold no write grant; every user-data rule is for signed-in users and bound to the caller's id or an owned parent. Non-members read nothing of an org. `org_members` gives clients no insert and only `position` to update (checked on production, where the reviewer could not). The encrypted UEX key and the connection token hash cannot be read. No table is published to realtime, no storage bucket exists, no view exists. Anonymous may run exactly three functions; all 34 elevated functions pin their search path; no function has a second overload; trigger functions are executable by no API role. No dynamic SQL takes user input.

**Web.** No HTML or script injection sink anywhere; all user and third-party text is rendered as text. Links are pattern-checked or in-app. Sign-in uses a code challenge, refuses tokens in the fragment, and has no "return to" parameter. No secret is in the bundle. Hosting headers are in place (frame denial, HSTS, referrer policy, no indexing of share pages). No analytics, no ad code, fonts bundled.

**Desktop.** Tokens and provider keys are sealed with DPAPI. Code-challenge sign-in with per-login state. All SQLite access is parameterised. The log parser is a closed list that fails closed, and the player's own handle is compared, never sent. No update check, no crash reporter, no listening socket apart from the three-minute sign-in callback. The lock file has hashes for every package.

**Services and CI.** No MCP tool argument reaches a database URL; the connection token is format-checked, hashed at rest, never logged or cached. The admin console's browser-side guards hold, all its SQL is parameterised, and it is published on 127.0.0.1 only. The image fetch is HTTPS-only, host-listed and size-capped. The sync role can write catalogue and market tables only. No workflow uses a trigger that hands secrets to forks; every third-party action is pinned to a commit.

**November items.** All re-verified in place except two that did not hold: L2 (now F-09) and M5 (now F-24). L3 was half done (F-10).

## Could not be determined

- Vercel: fork protection, build variables on previews, who can deploy.
- Cloudflare: the Worker's plan, rate rules, logging, and the scope of the API token in `mcp/.env`.
- AWS: bucket versioning and public-access block, the live trust rule, the box's instance role and firewall.
- Sentry: whether it stores addresses, and its retention.
- Whether the edge functions are deployed with the right token-checking flags (no `config.toml` in the repository).
- UEX's own rate limits; whether SCMDB event ids are guessable.
- Whether the crafting refresh is registered as a scheduled task, and whether the local certificate is in the Windows trust store.
- The runtime tests named in F-18, F-20, F-36 and F-39.
- `docs/research-telemetry.md` and the feasibility documents were pattern-scanned for identifiers, not read line by line. `docs/lenses-orgs-feasibility.pdf` was not opened.
- The larger ledger functions (`roll_patch`, `stow_worn`, `equip_kit`, `equip_port`, `craft_set`) were checked for access rules only, not for arithmetic.

## Before the repository goes public — settings checklist

1. **New repository, new history** (F-01, F-02). No old Actions logs, no stale dependency branches, no old pull requests.
2. **Rulesets**: tags `web-*` and `[0-9]*` creatable by the owner only; `main` by pull request with the three checks and no deploy-key bypass; `release` force-push by the deploy key only.
3. **Environments**: `production` with a required reviewer and a tag rule; one for the desktop release; the owner connection, deploy key, releases token and later the signing key as environment secrets, repository copies deleted.
4. **Actions**: approval required for outside contributors' pull requests; only the actions in use allowed, full-SHA pinning required.
5. **GitHub security features**: secret scanning with push protection, dependency alerts, private vulnerability reporting.
6. **After the repository exists**: rewrite the backup trust rule (new repository id), re-point the sync box, the Vercel link, Actions secrets and variables, the slugs in documents.
7. **Vercel**: fork protection on; no secret build variable on previews.
8. **Cloudflare**: a rate rule on the Worker.
9. **Renew** after the change: the deploy key, and the releases token (or retire it with the downloads repository).

## Additions to the rewrite's scrub list (066)

Beyond the owner's list (name, personal address, the former org's name):

- The Windows account name (history of `refresh-crafting.ps1`).
- The real seller name, the second name, the listing ids and quoted titles (F-02).
- The RSI account id and character id in the logbook test lines (F-03).
- The staff nickname in the forum fixture (F-04).
- The owner's first name as a test handle.
- The old "MIT" and "private" statements, and the personal address in the workflow, at the tip.

## Questions for the owner

1. **Handles (F-10).** Answered 2026-12-18: ask, and suggest the in-game name or a nickname instead of the real one. Built as migration 00118 and the "Choose your handle" prompt.
2. **Fixtures (F-03).** Keep the handle and balance visible in the five screenshots, or blur?
3. **Sellers (F-13).** Keep UEX usernames as they are, or hash them once a listing is classified, and how long to keep listings? Answered 2026-12-19: keep them as they are. UEX is a public site and a removed listing leaves its traces there anyway (negotiations, feedback). What a player's own records name (a trade partner) is the player's own log and goes when the profile goes; nothing is pruned earlier. The Privacy page says so.
4. **Age and terms (F-14).** A one-time "I have read the terms" step at sign-in, and which age? Answered 2026-12-19: the terms step, yes. No wall against children: the owner's own play from the age of six or seven, and "many sites kick youngsters just because". Two paths — 14 and over, and 10 to 13 with a short, friendly version of the terms in the owner's own voice. Still to settle before it is built: a parent's yes for the younger path (the law asks for it below the age of consent, 14 where the owner lives, 13 to 16 elsewhere), and that only "accepted, which version, when" is stored, never an age.
5. **Export (F-14).** Which form: one JSON download from Settings? Answered 2026-12-19: yes.
6. **`sec.env` (F-35).** Are the two values still valid?
7. **This document and November's.** Publish both once the findings are closed? Both are in the public tree since 2026-12-19.
