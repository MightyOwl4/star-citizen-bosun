# 066 — Bosun 1.0: out of alpha, in the open

Status: **draft, for the owner's review** (2026-12-18). Nothing is
built. The open questions at the end come before a plan.

## Why

Product-wise Bosun is mostly where it was meant to be (owner,
2026-12-18). Three things still say otherwise:

- **The version and the word.** Web is 0.29, desktop 0.5, and the
  site calls itself alpha. Star Citizen 5.0 is the moment players
  re-read every tool they use; a 1.0 says "this is the product".
- **The code is closed.** Bosun's desktop app captures the screen and
  reads the game's log. "Read the source" is the strongest answer to
  "what does it do with that", and it has been the plan since
  2026-07-19 — postponed until an audit and hardening cycle. Public
  code also makes holes easier to find, so the audit comes first.
  There is a second reason, the owner's (2026-12-18): Bosun is one
  person's work beside a family and a job, and the time it gets will
  not last forever. When it ends, the project survives only if
  someone has adopted it — and that is possible only if the code is
  open and can be run by someone else. Open code does not promise a
  long life; it is the one thing that gives a chance of it.
- **The first minutes.** The desktop app is a bare exe that Windows
  warns about, and what Bosun can do is explained nowhere a player
  can consult: videos were planned, the plans keep shifting, and the
  screens still move. Written documentation is always there, is read
  fast, and can be kept current; a video can come later, beside it.

## What

Six parts, in this order. Each is finished and useful on its own;
the order is fixed by what depends on what.

### 1. Audit and hardening (while the code is still private)

- **What the code and its history give away.** Every commit ever
  made is searched for secrets, not just today's files. Anything
  found is replaced at its source (a new key, a new password), so
  what stays in the history is worthless. The specs, docs and
  runbooks are read for what should not be public: project
  identifiers, infrastructure notes, the harbor box, the local admin
  console's assumptions.
- **What the code makes easier to attack.** A fresh whitebox audit in
  the manner of 038 (2026-11-04), from the seat of someone who can
  read everything: who may read and write what in the database, the
  share links, the UEX key relay, the public MCP server, the desktop
  sign-in, the release pipeline.
- **What a public repository changes.** Strangers can propose
  changes; nothing a stranger proposes may reach a secret, a
  database or a release.
- Everything found is fixed or written down as accepted, with the
  reason. The one item 038 left with the owner (the desktop sign-in
  address on the production project) is closed here.
- Done when: the findings list is empty or signed off by the owner.

### 2. Version 1.0, and no more "alpha"

- Web and desktop both become 1.0.0, and **keep their own version
  numbers from there** (owner, 2026-12-18): the web has far more
  moving parts, and one shared number would force desktop releases
  that change nothing.
- "Alpha" leaves Bosun's own description: the badge and the warning
  on the home page, the sentence in the Terms. The Terms keep saying
  the software comes as it is, without warranty. (Star Citizen's own
  "Alpha 4.7" and the like are the game's words and stay.)
- The changelog entry says what 1.0 means in a few lines: what Bosun
  does, that it is free and stays free, without ads or tracking.

### 3. In the open

- The repository becomes public with the code under AGPL-3.0 and
  the design, the documentation and the screenshots under
  CC BY-SA 4.0 (decided 2026-12-18; it carries MIT today). The
  site's footer names both. Game data from the wiki stays under the
  wiki's own CC BY-SA, as the Thanks page says.
- A reader arriving cold finds: what Bosun is, how to run it, how to
  report a bug, how to report a security problem privately, and what
  kind of contribution is welcome.
- Bug reports move to the repository's issues. Discord stays the
  support place, and stays the privacy contact.
- The site says the code is open and links to it — on the home page,
  the Capture page (where the desktop app is offered) and the privacy
  page (as the answer to "how do I know").
- **The public history is a rewritten one, and says so.** The
  repository's readme carries a short note, and this spec the full
  account: what was changed before publication (the author's name and
  address on every commit, the licence file, and whatever the audit
  found that should not be public — each kind named, not the
  content), what was not (the code, its order, the dates, the commit
  messages except where they held such a thing), that the releases
  and tags from before 1.0 were left behind, and that the original is
  kept, privately. A reader who finds a commit that looks edited is
  told why before they have to ask; nobody is led to think the
  history is untouched.
- **It can be taken over.** Opening the code is also for the day the
  owner steps back, so a stranger must be able to stand up their own
  Bosun from the repository alone: what runs where (the site, the
  database, the scheduled jobs, the patch watch, the catalogue
  server), in what order to set it up, and which outside accounts and
  keys it needs — none of it living only in the owner's head or
  machines. Players can take their own data with them (what exists
  for that today, and what is missing, is to be checked in the plan):
  an adopted Bosun is another instance, and nobody's data moves
  there except by their own hand. And the ending is written down
  now: if the owner stops, this repository says so at the top and
  points to the copy that carries on, if there is one.
- **The separate downloads repository retires.** Desktop releases are
  published from the main repository. The old one keeps a pointer for
  as long as the site's older pages, Discord posts and installed apps
  may still link to it; nothing a player has bookmarked leads nowhere.

### 4. A proper install, and no Windows scare

- The desktop app comes as an **installer** with the usual wizard, as
  Eight Bells has: where to install, a Start-menu entry, an
  uninstaller, start with Windows as a choice.
- What a player already has — settings, the local ledger, the
  logbook — is untouched by moving from the bare exe to the installed
  app, and by uninstalling.
- The installer and the app are **signed**, through a certificate
  given to open-source projects, so Windows names a publisher rather
  than warning of an unknown one. This needs no company behind it.
  Eight Bells is signed the same way.
- Until the certificate exists the installer ships unsigned, with
  the same "why Windows warns" note as today. A new signer's warning
  may take a while to fade even when signed; the download page says
  what to expect.

### 5. Tested screens: reading by resolution and upscaling, said out loud

Everything the desktop app reads off the screen was measured on the
owner's display (5120 × 2160); other sizes are scaled from it. With
wider use this is where the trouble will come from (owner,
2026-12-18), and today neither the player nor we know beforehand
whether a given screen reads well.

- **What is tested is a setup: a resolution group × an upscaling
  method** (owner, 2026-12-18) — "1440p with DLSS", "2160p ultrawide
  without upscaling". Resolution alone is not enough: an upscaled
  frame has the same pixels as a native one and softer text. Both
  are read from what the game itself writes down (its settings file
  and its log), so the player is never asked.
- **A list of tested setups ships with every desktop release.**
  A setup is on it when a kept set of real captures at that
  size — each screen the app reads: the refinery, the freight and
  box kiosks — is read correctly by that very build. The set is
  re-read before every release; a setup that stops passing
  leaves the list, or the release waits.
- **The app knows the list and says where the player stands.** On a
  setup that is not on it, the player is told once, plainly and
  without alarm: this resolution and upscaling have not been tested
  much, reads may
  need more correcting than usual, and samples from it would get it
  tested. Nothing is switched off; the confirm step catches wrong
  reads as it always does.
- **Sending samples is the player's own act.** The app can gather
  what is needed — the captures of a scan and what was read from
  them, with the player's corrections — into one bundle the player
  looks at and sends. Nothing is sent by itself, ever; the bundle
  says what is in it (screenshots of game kiosks, which can show the
  player's handle and holdings).
- **Samples that arrive become the test set.** A setup moves
  onto the list when enough of them read correctly, and the release
  notes name the setups added.
- The list is public: in the release notes and in the documentation,
  with what "tested" means.

### 6. Documentation, and help where you are

- **A documentation site at docs.sc-bosun.space**, apart from the
  app so the app's own screens stay uncluttered. Written for players:
  one page per thing a player does (keeping materials, the refinery
  round, crafting, the wishlist, fleet and loadouts, the locker,
  lenses and organisations, trade and market prices, the logbook, the
  desktop app and what it captures, Ask your AI), each with current
  screenshots, plus a first-steps page and the privacy and data
  questions.
- **A help button on every major screen.** It opens a short "what
  this screen is for and how to use it" — the few lines one needs
  right now — and a link to that screen's page in the documentation.
  The same button, in the same place, on every screen: the in-place
  summary and the full page are two depths of one thing, and say the
  same.
- **A page "What Bosun reads, and what leaves your machine".** In
  plain words, source by source: the screens it captures on a hotkey,
  the game's log file, the game's telemetry stream (opened only with
  the passphrase the player pastes into Bosun's settings — Bosun never
  takes it from the game's files on its own, and never needs the
  game's "Telemetry Actions" switch) — and for each,
  what stays on the computer and what goes to the player's account,
  under which switch. The telemetry rule, as decided 2026-12-18: a
  reading from the stream is synced only behind the player's consent
  for that kind of reading (the balance today; place, contract, ship
  and mode each as their own kind if they come), only ever to the
  player's own account, never pooled across players, never passed to
  anyone else. CIG's Developer Terms ask a tool that connects to the
  game to explain, before installation, what it does and how it uses
  data, with a support and a privacy contact: this page is that
  explanation, linked from where the desktop app is offered and from
  the installer.
- The documentation is part of the open repository: a correction can
  be proposed by anyone.
- Keeping it true: a screen that changes takes its help text and its
  documentation page with it, as part of the same change.
- Videos, if they come, are linked from the pages they belong to.
  They are not part of this.

## What the rewrite removes (owner's list, located 2026-12-18)

The owner's two items, and where they were found; then what the
search turned up beside them. Kinds are named here, not the values.

- **The owner's name.** In the licence file (every commit since
  2026-11-07) and as the author of two commits of 2026-07-22. The
  handle takes its place everywhere.
- **The owner's address.** The author and committer address of
  nearly every commit (four distinct addresses in all, GitHub's and
  the dependency bot's among them — those two stay). Also LIVE, in
  the tree: the web release workflow stamps its promotion commit with
  that address, because the host deploys only commits from an account
  it knows. It needs an address the hosting account recognises and
  the owner is content to show — to be settled before the move, since
  a wrong one stops deployments.
- **The earlier organisation's name.** One file, the frontend
  conventions, from the first commit until the owner removed it on
  2026-12-18 — so it is in every commit's copy of that file — and in
  the message of the commit that removed it.
- **Found beside these: the owner's Windows account name**, in a path
  inside one script that lived from 2026-08-28 to 2026-11-07.

The present tree holds no cloud account numbers and no company name.
Not yet looked at, and part of the audit: secrets anywhere in the
history, and what the images and test fixtures show.

## Order (proposed 2026-12-18)

The move to the new repository is the hinge of this feature, not a
step before or after it:

1. Settle what the rewrite needs: the licence and the name on it.
2. The audit (part 1), with a search for secrets over the WHOLE
   history; whatever is found is replaced, not only cut.
3. At a quiet moment right after a release — nothing open, all
   branches on one tree — freeze, rewrite, create the new repository
   (still private), re-point what hangs on it, and prove it with an
   ordinary patch release, a night of scheduled jobs and a backup.
4. Everything else of this feature is built in the new repository:
   the installer, the tested-screens list, the documentation.
5. 1.0.0 is the first tag the new repository ever carries, and the
   repository turns public with it. The signing certificate is
   applied for as soon as the code is public (the programmes for
   open-source projects ask for a public repository — to be checked
   for the one chosen), so the very first 1.0 installer may still be
   unsigned.

## Not in this

- New product features. Whatever 5.0 itself needs (a wipe, new game
  data, the telemetry passphrase — see `docs/research-telemetry.md`)
  is its own work, even if it lands in the same weeks.
- Automatic updates for the desktop app.
- A Microsoft Store listing.
- Translations of the documentation.
- Money: no sponsorship button, no paid tier, now or with 1.0.

## Open questions

1. **Licence.** DECIDED 2026-12-18: code AGPL-3.0, design,
   documentation and screenshots CC BY-SA 4.0 (see part 3). Why not
   MIT: it lets a changed copy of the site run closed, and the footer
   has said "CC-BY-SA" — share-alike — since the site went up; AGPL
   is that for code. Neither forbids charging. The copyright line
   carries the handle, as Eight Bells' does (decided 2026-12-18).
2. **History.** Publish the full history (about 800 commits, every
   spec and note as it was), or start the public repository from one
   fresh commit? Full history is the stronger trust signal and keeps
   the release tags; a fresh start means nothing old needs reading.
   What weighs for the fresh start (2026-12-18): every commit since
   2026-11-07 carries the MIT file with the owner's full name, so a
   published history hands out the code up to the switch under MIT
   and makes a licence change bind only later work; commits carry a
   personal address; and the audit would have to read 800 commits,
   not one tree. If fresh: a NEW public repository (in the present
   one the 135 pull requests keep the old commits reachable even
   after a rewrite), the present one kept private as the archive.
   What a new repository has to carry over: the Vercel link, Actions
   secrets and variables, the backup role's trust (pinned to the
   repository's id), release tags and the release workflows.
   A third way, the owner's (2026-12-18): REWRITE the history rather
   than drop it — names, addresses and the licence file corrected in
   every commit, anything found by the audit cut out — so the
   development story stays; all pre-1.0 releases and tags go. The
   rewrite itself is sound. Where it is pushed decides what lingers:
   forced over the present repository, GitHub still keeps the old
   commits behind the 135 pull requests (their patches show the old
   address), by their ids until GitHub clears them on request, and
   in 2,224 workflow runs and 94 releases — all of which turn public
   with the repository; pushed to a new repository, none of that
   exists. Old tags must not be pushed again either way: a tag push
   starts the release workflows.
   **Decided 2026-12-18:** the rewritten history goes into a NEW
   repository under the present name; the present one is renamed,
   kept private as the archive, and its Actions switched off at once
   (its scheduled jobs would otherwise run beside the new one's).
3. **One announcement or two.** If the audit is not finished when
   5.0 goes LIVE: ship 1.0 (parts 2, 4-unsigned) on the day and open
   the code when the audit is done, or hold 1.0 for the code?
   ANSWERED by events: the code was opened and announced by itself on
   2026-12-19; 1.0 follows. The desktop app gets no release before
   1.0 (owner, 2026-12-19): what is built meanwhile is tried as a
   development build.
4. **Contributions.** Are code contributions wanted, or is the
   repository "read, report, suggest" with changes made by the owner?
   It decides how much the audit's part on strangers' proposals has
   to cover, and what the contribution page says.
   The take-over reason weighs here: whoever might adopt Bosun one
   day is most likely someone who has already changed its code.
   ANSWERED 2026-12-19 by `COMMITMENT.md`: testing and code are the
   two ways to give to Bosun, so code is welcome and a contribution
   page is owed.
5. **The documentation's voice and depth.** A manual (every control
   described) or a guide (how to get each job done, the rest left to
   the screen)? Proposed: a guide.
   ANSWERED 2026-12-19: both, in two layers. **Guides** carry the
   structure: a Welcome page (the project in short, with "read
   more"), then one topic per job — how to scan, how to craft, how to
   register items crafted before, and so on. **Reference pages** (a
   knowledge base) hold every option and switch, one page each, and
   a guide links to them wherever it mentions one — so the guides
   stay lean and readable. It starts as a wireframe (pages, titles,
   placeholder text) served locally at docs.bosun.localhost, for the
   owner to get the feel of it before the writing begins.
6. **Which screens get the help button first.** Proposed: Materials,
   Stash, Refinement, Crafting, Wishlist, Fleet, Locker,
   Organisations, Trade, Logbook, Capture — and the desktop app's
   main window and confirm screens. Anything to add or drop?
   Questions 7 to 10 (part 5, tested screens) are DEFERRED past 1.0
   (owner, 2026-12-19): the part gets a research turn first — whether
   the kept captures can be read by an automated suite, which cannot
   be GitHub's runners.
7. **What makes a setup "tested".** Proposed: at least one full
   scan of each screen the app reads, from at least one player, read
   without error by the release build. More, or per screen (a
   setup tested for the refinery but not for boxes)?
8. **How setups are grouped.** Decided: resolution group ×
   upscaling. Still to settle: is a resolution group the height
   alone (1080p, 1440p, 2160p) or height and shape (16:9, 21:9,
   32:9) — the kiosks sit differently on an ultrawide; and is
   upscaling the method alone (none, DLSS, FSR, TSR) or the method
   and its quality level, where the game tells us. Proposed: height
   and shape; the method alone until samples show the level matters.
   Field of view, HDR, window mode and language are recorded in
   every sample but are not part of the key.
   Checked 2026-12-18 on the owner's LIVE install: the game writes
   these down where the app may read them, the same way it reads the
   log. Its settings file (`user/client/0/Profiles/default/attributes.xml`)
   holds Width, Height, WindowMode, UpscalingTechnique (a number),
   FOV and the quality levels; `Game.log` says at start
   `Current display mode is 5120x2160x32`, `Change resolution:
   5120x2160 (Borderless at 165.058Hz)`, `Found no active HDR
   display`, `DLSS initialized successfully`, `System language:
   English`. Not found: an upscaling quality level (the file seems to
   hold only what was changed from the default) and an interface
   scale. So a sample can carry all of this without asking the
   player anything.
9. **Where samples go.** An attachment to an issue on the public
   repository is the simplest and the most open, but the screenshots
   are then public. Discord, or an upload to Bosun that only the
   owner sees, keeps them private and costs a place to keep them and
   a line in the privacy page. Which?
10. **Samples in the open repository.** May a player's captures be
    kept in the public test set (with the handle blanked), or do
    they stay private and only their results are published?
11. **Eight Bells' certificate now?** It is public already; applying
   for it first would show how long the process takes before Bosun
   depends on it.
