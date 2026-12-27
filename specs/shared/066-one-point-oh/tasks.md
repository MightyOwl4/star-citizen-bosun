# 066 — tasks

Stage A of `plan.md` (closing the audit's findings). Stages B to E get
their tasks when A is through and the open questions are answered.
F-numbers are from `docs/security-audit-2026-12-18.md`.

## Done, committed (d75bf49) and applied to dev and production (2026-12-19)

- [x] T01 Migration `00117_audit_fixes.sql`: account deletion order,
      nullable `org_wishlist.created_by`, orphaned `holding_changes`
      removed, `orgs` owner-update rule, caps as triggers and on moves,
      invite insert columns, missing-caller guards, `mcp_read` named
      columns (F-07, F-08, F-09, F-11, F-23, F-24, F-26, F-27, part of
      F-28).
- [x] T02 `tools/data-sync/tests/audit-066.test.ts` (11 cases); rules
      audit whitelists updated; one org-lens expectation follows the new
      error text.
- [x] T03 Admin console delete runs the same four deletes in one
      transaction; `docs/moderation-runbook.md` corrected (the dashboard
      route does not cascade).
- [x] T04 `mcp/src/ledger.ts`: `carrier` leaves the transit type.
- [x] T05 Web: `parseSharedStats` at the two org-pool reads and the
      public share read, with unit tests (F-18, first half).
- [x] T06 Root `.gitignore` rules for secrets, keys and certificates
      (F-34).
- [x] T06a Handles (F-10, decided 2026-12-18): migration
      `00118_handles.sql` — `handle_chosen`, the read rule, the sign-up
      trigger, the two share functions; four more cases in
      `audit-066.test.ts`. Web: `lib/handle`, `lib/api/profile`,
      `components/HandlePrompt`, the Settings field, the menu; tests.
- [x] T07 Committed together with the research note, this spec folder
      and the audit document.
- [x] T08 00117 and 00118 applied to dev and to production, recorded
      in `_migrations`, verified from the catalogue: the new rules and
      triggers are there, five production handles wait to be chosen, no
      orphaned `holding_changes`, the three public functions unchanged.
- [x] T09 A web release carrying the handle prompt and the stats check
  — web 0.30.0 "Your handle", 2026-12-19, the last release cut from
  the old repository.
      **Owner's request.** 00118 may be applied before it: the web app
      that is live keeps working, and its users are simply not asked yet.

## Next, no decision needed

- [x] T10 Web: `app/boundaries` — a quiet boundary around each
      app-level worker, and one around the routed page inside the layout
      (F-18, second half).
- [x] T11 Migration `00119_pool_stats_form.sql`: `shared_stats_ok` and
      the constraint on `org_contributions.stats` (F-18). Applied to dev
      and production 2026-12-19.
- [x] T12 Web: Sentry keeps an allow-list of the SDK's defaults (no
      session ping), paths leave as route patterns, the referrer and
      navigation crumbs are scrubbed (F-19). No report call carried a
      slug.
- [x] T13 Web: `lib/pageLink` — a token fragment is taken out before
      the sign-in client reads the address; copied links and the sign-in
      return address are origin, path and query (F-20).
- [x] T14 Web: "New link" on the SCMDB page (F-21).
- [ ] T15 Web: content policy (F-17). Done: the third image host and
      the dev project are on the list. Open: enforcing it, as its own
      release, after a pass in a browser on a preview build — a report
      address is not an option, the browser would send the page address
      with its slug.
- [x] T16 Desktop: Tesseract is found and started by full path, never
      from the working folder or the exe's folder (F-36). Tests pass in
      the container; **not yet run on Windows.**
- [x] T17 Desktop: every grab goes through one foreground test
      (`capture/game_window`); no panel, no helper call; a collecting
      session ends after five idle minutes; captures get an age limit
      (30 days, asked once before anything is deleted) and Settings a
      delete button (F-37). **Not yet run on Windows.**
- [ ] T18 Desktop (F-38). Done: Tesseract runs below normal priority
      on one thread; RapidOCR is capped at two threads; the settings
      broadcast is gone. Open: the in-process OCR worker's priority — it
      shares the interpreter lock with the keyboard hook, so the clean
      form is OCR in its own low-priority child process, a change of its
      own size. The thread cap's cost in read time needs measuring on
      the real machine.
- [x] T19 Desktop: "live universe only" holds events until the log
      names its universe; tests feed the real line order, confirmed
      against the logs on this machine (F-39, DSK-12).
- [x] T20 Desktop: log hygiene, tokens bound to their server and https
      only, server-side sign-out, logbook off at once, helper client
      without the system proxy, plain text labels, sign-in listener on
      both loopback addresses (F-39). Left: exclusive port bind, a
      warning for a helper endpoint that is not on this machine, and
      DSK-7, -13, -14, -15.
- [x] T20a Desktop: one run on Windows with the game — the list is in
      the audit document, section 6. Nothing above is released before it.
      Confirmed by the owner on the dev build with 5.0 (2026-12-19/20):
      the pasted passphrase is accepted and the balance arrives; the
      stream comes with the old Windows variable removed, the game's
      option alone; box scans go through with the collecting window on
      top and the game keeping the focus. Closed 2026-12-26 on the
      owner's word: many sessions since, on the dev build and on the
      released 1.0.0, without the list being walked item by item.
      Item 9 read on this machine the same day: the 833 lines
      `bosun.log` has taken since 2026-12-20 hold no request address,
      no account id, no token and no Windows user name (older lines
      in the same file still do; the file is never rewritten).
- [x] T21 Workflows: tag name and ancestry checks, migrate and promote
      as two jobs in two environments, `--ignore-scripts`, the desktop
      release environment, locked uv (F-29, F-30). **Unproven until the
      next release runs them.**
- [x] T22 `harbor-update.sh`: only a `web-X.Y.Z` tag on `origin/main`,
      tags pruned (F-31). Reaches the box with the next web release;
      nothing to run there.
- [x] T23 Compose (F-32). Done and running locally: each service mounts
      its own package and what it imports, never `.git`; secrets files
      inside a mounted package read as empty; the proxy answers for the
      admin host to this machine only; loopback ports. The secrets
      files stay in the tree (owner, 2026-12-26): every `.env*` is
      git-ignored and meant for the local environment, the containers
      cannot read them, and moving them out would bring no practical
      benefit.
- [x] T24 `CODEOWNERS`, `SECURITY.md`, MCP argument caps and one fixed
      failure sentence, `refresh-crafting.ps1` removed (F-33, F-34). The
      MCP change is live: deployed 2026-12-19 on the owner's
      request (107 tests, the runbook's smoke, an oversized argument is
      refused).

## Waits for the owner

- [x] T30 Production sign-in settings (F-16): site URL is
      `https://sc-bosun.space` and the `localhost:5173` entry is gone
      (owner, 2026-12-19; read back through the API). A local build
      gets real data through `tools/data-sync/bin/pull-my-data.sh`
      instead (tested on two local databases; the first rehearsal
      against the real pair is still to do).
- [x] T30a The desktop entry is `http://localhost:8734/callback*`
      (owner, 2026-12-19; read back through the API): the app's
      return address carries `?state=…` (038), and the exact entry
      had been enough only while the site URL's host was
      `localhost`. Still to see: one fresh desktop sign-in.
- [x] T31 Handles, the rest. Done: the ship share dialog, the lens share
      section and the invite page say which name will be shown. The
      desktop window shows the Bosun handle, read from the player's
      own `users` row (`bosun/profile.py`, 2026-12-26), never the
      sign-in provider's name; "no handle chosen yet" when it is not
      chosen. In the code, unreleased: goes out with the next desktop
      release, and has not been seen on Windows.
- [x] T32 Privacy page, delete dialog, Capture page wording (F-12 to
      F-14) — done 2026-12-20 with T44, the terms step apart.
- [x] T33 `sec.env`: renew what is still valid, remove the file (F-35).
      The file is gone (owner, 2026-12-26), with the history
      rewrite's private values list and the old root `scratchpad/`.
      Renewing whatever in it was still valid: taken by the owner,
      outside this list (2026-12-26).
- [x] T34 Clean tip (Stage B), begun 2026-12-19 with the owner, who
      reviews `docs/` in parallel. Done outside `docs/`: `LICENSE` is
      the AGPL-3.0 text, `LICENSE-docs` the CC BY-SA 4.0 text, `NOTICE`
      carries the copyright line (the handle) and says which licence
      covers what; every package names `AGPL-3.0-or-later` (owner, 2026-12-19: version 3
      or later); the two seller
      names and the listing ids in the market test are invented ones;
      the owner's player, ship, inventory and account ids in the
      logbook test lines are invented ones; the first name is no
      longer a test handle; the "MIT / private" and "no user data"
      statements are corrected. F-04 was no finding: the forum
      fixture's nickname has been a placeholder since its first
      commit. The release commit is stamped with the handle and the
      project's own address (owner, 2026-12-19: that address
      everywhere). Open:
      the five screenshots (question 2); the footer line (with the
      source link, at 1.0); a root readme. All three closed: the
      footer's Source link and the root readme came with 1.0, and the
      five refinery fixtures stay as they are (owner, 2026-12-26: the
      handle is the project's stated owner everywhere, the pictures
      are fine). `docs/` (owner's review,
      2026-12-19: the mock pages moved to `docs/design-mocks/`, the
      video scripts removed, the rest stays and is corrected): the
      seller's name, listing ids and word-for-word titles are out of
      the market study, repository ids and the bucket name out of the
      backup runbook, the owner's entity ids out of the telemetry
      research, the older audit says where its open actions stand.

## Stage C — the move

- [x] T35 The rewrite as a script, rehearsed (2026-12-19):
      `tools/history-rewrite/` — a throw-away copy of the three
      branches, no tags; identities, the values list over files and
      messages, the old licence file replaced; every object scanned
      before and after. Second rehearsal: 835 commits, 51 files and
      1 message changed, 1521 identities mapped, scan clean, the only
      identities left are the project's and GitHub's, `dev`'s tree
      identical. A sweep beyond the list found no other personal
      address and no user folder. `main` and `release` differ until
      the freeze puts all three on one tree. The values list is kept
      out of git (`values.local.json`).
- [x] T36 Owner's calls before the real run (2026-12-19): the AGPL
      from the first commit on — the script puts the tip's `LICENSE`
      into the first commit, replaces the earlier file, and corrects
      the two places that named it; rehearsed on a fresh clone from
      GitHub: every one of the commits holds the tip's `LICENSE`, none
      dropped, `dev`'s tree identical. Version 3 or later. The
      screenshots stay as they are (reviewed). Ids quoted in documents
      will be the archive's; the readme will say so, and will carry a
      commitment to users (mission, and how the telemetry terms are
      kept) — written after the rewrite, also into `CLAUDE.md`.
- [x] T37 The freeze and the real run (2026-12-19). The old repository
  was renamed `…-archive` and stays private; a new private repository
  took its name. The rewrite ran on a fresh clone of the frozen tips:
  scan clean, 840 commits before and after, all three tips with the
  same files as the old ones, the AGPL in every commit. On the owner's
  word the three branches were pushed; the same day they were replaced
  once, by a variant in which 19 commits of late August also carry the
  Claude co-author line their neighbours carry (736 of 743 non-merge
  commits carry it; the other seven are the owner's own and the release
  job's stamp). Commit ids quoted in specs, docs and notes written
  before this date are the archive's.
  - Re-pointed by the owner: secrets and variables, both deploy keys
    (`web-release` with write, the sync box's read-only one), the
    Vercel Git link, the backup role's trust rule (the new repository
    id), Actions off in the archive, the Actions allow-list (five
    actions, full-length commit ids required) on the new one.
  - Proven: the backup workflow, the test workflow under the
    allow-list, and web 0.30.1 — the first release from the new
    repository: `migrate`, `promote`, `announce` green, Vercel deployed
    the new `release` tip, the banner is off.
  - Retired: the token that published desktop builds to the downloads
    repository, which is private now. The Capture page keeps the
    download paused (`lib/maintenance`, `downloadsPaused`) until 1.0
    gives it a public home (stage D).
- [x] T38 After the move: the readme — logo and badges, about, the
  commitment in short with a link, the desktop app and what to expect
  of it (the owner's own account of using it), "Downloading an
  executable from a stranger" leading to the AI check, a developers'
  section with the local stack, the note on old commit ids
  (2026-12-19, written with the owner).

## The commitment

`COMMITMENT.md`, worked out with the owner on 2026-12-19: a draft, in
force from 1.0. `CLAUDE.md` makes it binding on every spec. What it
promises and is not yet true or not yet built:

- [x] T40 The text, and the rule in `CLAUDE.md`.
- [x] T41 Backups live 45 days, not 90: the bucket's lifecycle rule
  is `expire-45d` (owner, 2026-12-19); the runbook and the workflow's
  comment say so. The rule runs once a day, so the dumps older than
  45 days go within a day or two.
- [x] T42 The deletion log. **Built 2026-12-19, on dev and
  production:** migration `00120_deletion_log.sql` — triggers write
  an account that goes, a share link taken down (lens or ship, by
  its owner or from the admin console, or gone with its lens, ship
  or account) and a cleared logbook into `deletion_log` in the
  deletion's own transaction: account number, kind, time, a link's
  slug. No API role reads it; rows are forgotten after 60 days;
  `deletion_log_replay` carries an exported log out again after a
  restore and skips rows older than the backup. Nine tests
  (`deletion-log.test.ts`), the whole tools suite green.
  `scripts/export-deletion-log.mts`, `bin/harbor-deletion-log.sh`
  and its timer copy the whole log hourly to `deletions/prod/` in
  the backup bucket (`latest.json` and one per day); the backup
  runbook has the replay step, tried on a test database.
  **Done on the box 2026-12-26 (owner):** an instance role that may
  write under `deletions/` only, the bucket's name in the box's own
  file, the timer (HARBOR.md §9). Read back the same day: the timer
  is enabled and active, its first run ended with "copied: 1 rows".
  Not read back: the object in the bucket itself — the role cannot
  list or read, by design. The box was moved onto the new history
  by hand the same day (owner): it had stayed on web 0.29.2, because
  the rewritten history is not a descendant of its old checkout and
  the update script will not move sideways. It runs web 0.30.1, and
  nothing of the old history is left on it (read back: no local
  branch, no old tag, only the project's and GitHub's identities).
- [x] T43 A player's own data as a file, from Settings: one JSON
  download (owner, 2026-12-19). Built 2026-12-20: `export_my_data()`
  (00121, on dev and production) gathers the caller's rows from every
  table that hangs on an account, by account number, without the
  three keys; a test fails when a new such table is neither in the
  file nor named as left out (the organisation's own rows are).
  Settings → Account → "Download my data"; the file is made in the
  browser. Goes out with the next web release.
- [ ] T44 The Privacy page and the Terms say what the commitment
  says: the deletion sentence (backups, the log), the date, a link.
  **Done 2026-12-20** (the owner reads the wording): the Privacy
  page links the commitment and names every way data is shown to
  others, who else is involved and where (Supabase in Stockholm,
  Vercel, AWS, Cloudflare, Sentry in the US, the three picture
  hosts), the sellers and other players' names, what the operator
  sees, the file, and deleting with the 45 days and the log; the
  Terms and the delete dialog say the same. **Read by the owner
  2026-12-20,** both pages approved; from that read the Terms'
  "No warranty" says open-source, what is done to keep data (daily
  backups, 45 days, the download) and that a patch could wipe, and
  "Availability" says use past what was foreseen may be limited —
  never a paid tier, own data, download and deletion stay.
  **Open:** the terms step below.
  With it T32, and the owner's answers of 2026-12-19 (the audit's
  questions 3 to 5): seller names are kept as UEX shows them; the
  terms step at sign-in with its two paths, once the parent's yes
  and "no age stored" are settled.
- [x] T45 The checks (2026-12-19): a test per promise that can be
  tested, each named in the file's "Checks" section, with what no
  test can hold said beside them. New: the desktop app's code is
  read as code (comments may name what is forbidden) for calls that
  send input, open another process or touch its memory, and for
  packages made for that; the web app's packages are a closed,
  reviewed list, the page loads nothing from another site and no
  file names a tracker, advertiser or payment service; an account
  carries no mark of rank. With the two telemetry guards of T49.
- [ ] T46 The guide for running Bosun yourself (locally through the
  Docker setup), linked from the operator section. Written
  2026-12-26: the docs page "Run Bosun yourself" (code, database,
  game data, sign-in, the site, the desktop app), linked from the
  docs' commitment page and the readme. **Open:** nobody has walked
  it on an empty project; the `uex` function's deployment is not in
  it. `COMMITMENT.md` links the guide (owner, 2026-12-26: the
  sentence that promised it now points at it).
- [x] T47 "Check Bosun without being a developer": a prompt for any
  AI assistant under `docs/`, the readme section that leads to it,
  and a short explanation in the web app. Written 2026-12-19:
  `docs/check-bosun-with-an-ai.md` (the check is pinned to a version:
  the tag of the installed app, and the file matched by its SHA-256)
  and the readme section; the Capture page's "Don't take our word
  for it" says the code is open and leads to the check (2026-12-19,
  goes out with the next web release). The same page is on the
  documentation site (privacy/check-bosun-with-an-ai), and the
  Capture page links there (2026-12-26, with the next web release).
  The 1.0 desktop release must be tagged here with its bare version
  number and publish its `.sha256`, or the check has nothing to read.
- [x] T48 With 1.0: the draft mark comes off, the history gets its
  first date. **Prepared on `dev` 2026-12-20** for the 1.0 release
  the owner asked for: the commitment reads "in force since
  2026-12-20", the home page's "alpha" badge and the Capture page's
  "early build" are out, the download is back (`MAINTENANCE` is
  `null`) and names the installer, the footer has its Source link,
  both changelogs carry 1.0.0. **Released 2026-12-20:** desktop
  1.0.0 (installer and exe on this repository's release, the first
  run of `publish`) and web 1.0.0, both seen through; the
  date follows the release day if it slips.
- [x] T49 Desktop, 5.0: the telemetry passphrase (2026-12-19).
  `logbook/passphrase` — pasted in Settings, sealed for the Windows
  user in its own file, never logged, never read from the game's
  profile. The reader sends it, opens nothing without one, shows a
  refusal and tries again once a minute, drops the stream the moment
  the passphrase is replaced or removed. The Windows variable of
  before 5.0 is offered only for removal. Tested against a loopback
  gRPC server that refuses as the game does; two guards: no code
  names the profile's passphrase entry, and no call but the stream
  is named or made. **Not yet run on Windows** — goes on T20a's
  list, with one measurement: the stream with the game's option on
  and the old variable removed. No desktop release before 1.0
  (owner): tried as a development build.
- [x] T50 The documentation site (part 6), first step: a wireframe —
  the page tree with titles and placeholder text — served by the
  root compose stack at https://docs.bosun.localhost (2026-12-19).
  `docs-site/`, Astro Starlight (VitePress's stable line was a year
  and a half without a release), Bosun's palette and fonts, 94
  pages: a Welcome page, 25 guides in eight groups, 58 reference
  pages (words, web screens, web settings, one page per desktop
  option, desktop windows), privacy and help. The built site calls
  no outside host. **Waits for the owner's taste**: the tree, the
  titles, the look.
- [x] T52 The desktop release path and the installer (2026-12-20).
  **Tried by the owner the same day** (trial builds of 0.0.0 from
  `main` and from `dev`): installs without an administrator prompt,
  starts from the Start menu on the existing `~/.bosun`, shows in
  Installed apps, uninstalls and leaves `~/.bosun`; run over an
  installed Bosun, the first page says so. The publish job runs for
  the first time with the 1.0 tag. The two artifact actions are on
  the repository's allow-list. **As written:** `release-win.yml` builds in one job
  (no secret, read-only) and publishes in another (no project code,
  behind `desktop-release`) to this repository's own releases with
  the workflow's token — `bosun-releases` and its personal token are
  out; the tag stays `X.Y.Z`; the installer (`desktop/installer/
  bosun.iss`, Inno Setup from the runner image) installs per user,
  without administrator rights, and touches neither the game nor
  `~/.bosun`; the exe carries its product name and version; the
  site's button goes to the repository's latest release, which web
  releases leave alone (`--latest=false`). A trial run (Run
  workflow) builds 0.0.0 and publishes nothing — possible once the
  file is on `main`. **Open:** that trial and the owner's try of the
  installer; at 1.0 the Capture page's download comes back
  (`MAINTENANCE` to `null`) and its "early build" wording goes;
  signing (SignPath Foundation, applied for after 1.0 is out).
- [x] T50a After that: the writing, page by page, with screenshots;
  the public host (docs.sc-bosun.space) and its deployment; the
  "edit this page" link's wording; the help buttons in the app that
  open a screen's reference page. Live since 2026-12-23 (a Vercel
  project of its own off `release`, so the docs go out with each web
  release); the app links it since web 1.0.3 (footer, a help button
  on every screen); the link under a page reads "Suggest a change to
  this page (on GitHub)" (2026-12-26). Pages for what came after 1.0
  (067 to 072) and picture retakes are ordinary docs work from here.
- [ ] T51 Tested screens (part 5): deferred past 1.0; a research
  turn first, on reading the kept captures in an automated suite
  that does not run on GitHub's runners.
- [x] T39a Before going public (2026-12-19, the owner moved the day
  forward: public before 1.0, the readme and the draft mark say where
  things stand). The SCMDB sink of 2026-11-07 is deployed on dev and
  prod (version 3; it had never been deployed, and the audit of
  November describes what the old one lacked). The catalogue server
  is deployed. The backup's role and bucket are secrets, so run logs
  mask them. `github/codeql-action/*@*` is on the Actions allow-list.
  Checked: only the project's and GitHub's identities on the three
  branches, no secret file tracked or in history, no workflow trigger
  that hands secrets to a fork, a read-only default workflow token.
- [x] T39b **Public since 2026-12-19** (the owner's switch). On, read
  back through the API: private vulnerability reporting, secret
  scanning with push protection, Dependabot alerts. First CodeQL run
  on `main`: 12 findings, no secret-scanning or Dependabot alert. Two
  were real and are fixed on `dev` — the backup job named its secret
  through the matrix, which hands a job every secret (now named one by
  one, a missing one stays empty); the release-notes script stripped
  HTML comments in one pass. Ten are not defects here and wait for the
  owner's word to be dismissed with their reason: eight "no rate
  limiting" on the admin console (local only, never deployed), one in
  a test file, one on the script whose purpose is to post release
  notes to the project's own Discord webhook. **Open:** the rulesets
  and environment reviewers (T39), fork pull requests need approval
  only from first-time contributors (the default).
- [x] T39c The scan is clean (2026-12-19): all twelve findings closed
  on `main` after pull request 3 — the admin console's API has a rate
  limit, the catalogue page's test matches the address as a whole
  word, and the two fixes of T39b. The Discord script's finding closed
  with them although the script still does what it is for. The same
  day a red `tools` check turned out to be a race between test files
  for the cluster-wide roles; a one-time setup creates them first.
  Rulesets (tag, `main`, `release`) and the environments' reviewers
  and tag rules are applied by the owner; the deploy key lives in
  `production-deploy` only. **Open:** the other secrets behind
  environments (the scheduled jobs and the backup have none yet; the
  backup's needs the AWS trust rule changed in the same sitting).
- [x] T39 On going public: `docs/github-rulesets.md` sections 1 to 3
  (tag rule, branch rules, environment reviewers) applied by the
  owner 2026-12-19; `github/codeql-action/*@*` on the Actions
  allow-list, the first `codeql` run seen through, its badge in the
  readme. Carried on below: section 4 (T39d) and the latest-release
  badge (with 1.0, T48).
- [x] T39d The other secrets behind environments (section 4): the
  four scheduled jobs (an environment limited to `main`, no
  reviewer), the backup (its own environment — the AWS trust rule's
  subject changes with it, in the same sitting), the two `announce`
  jobs (an environment limited to release tags). Workflow lines from
  Claude; moving the values is the owner's. 2026-12-26: the
  workflow lines are on `dev`; the owner made the environments
  `scheduled`, `backup` (both branch `main`) and `announce` (release
  tags) with their secrets, put the admin string into `production`
  too, and added the `environment:backup` subject to the AWS trust
  rule — names and rules read back through the API. The lines reached
  `main` the same day by a pull request with no tag; the owner
  deleted the seven repository secrets and ran `pu-version`,
  `prices` and `db-backup` by hand on `main`, all green. Not yet
  exercised: `announce` and the admin string in `production`, both
  first used at the next web release. Left for the owner: the two
  old `ref:` subjects in the AWS trust rule, which match nothing
  now.
- [x] T39e Fork pull requests: approval for all outside contributors
  (the owner's setting); check Vercel's protection for fork builds.
  Done 2026-12-26 (owner): Vercel's Git Fork Protection is on for
  both projects, the site's and the docs'; GitHub requires approval
  for all external contributors (read back through the API).
