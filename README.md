<p align="center">
  <img src="docs/bosun-logo-1024.png" alt="The Bosun logo" width="160">
</p>

<p align="center">
  <a href="https://github.com/MightyOwl4/star-citizen-bosun/actions/workflows/test.yml"><img src="https://github.com/MightyOwl4/star-citizen-bosun/actions/workflows/test.yml/badge.svg?branch=main" alt="tests"></a>
  <a href="https://github.com/MightyOwl4/star-citizen-bosun/actions/workflows/codeql.yml"><img src="https://github.com/MightyOwl4/star-citizen-bosun/actions/workflows/codeql.yml/badge.svg?branch=main" alt="CodeQL"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-AGPL--3.0--or--later-blue" alt="Licence: AGPL-3.0-or-later"></a>
  <a href="LICENSE-docs"><img src="https://img.shields.io/badge/docs%20%26%20design-CC%20BY--SA%204.0-lightgrey" alt="Docs and design: CC BY-SA 4.0"></a>
  <a href="https://sc-bosun.space"><img src="https://img.shields.io/badge/site-sc--bosun.space-e0b283" alt="Site: sc-bosun.space"></a>
  <a href="https://discord.gg/T8fceZxsze"><img src="https://img.shields.io/badge/support-Discord-5865F2" alt="Support: Discord"></a>
</p>

# About Bosun

Bosun is a companion for Star Citizen players: a website,
[sc-bosun.space](https://sc-bosun.space), and an optional desktop app
for Windows. It covers the generalist's ordinary day — hauling,
refining, crafting, stashing, trading — as one connected ledger that
remembers what you have, where it is and what it is for. Storage holds
every ore, refined lot and crafted or looted item with its exact
quality. Crafting knows every recipe in the game. The wishlist follows
the builds you want. Fleet and Locker keep ships and gear, Trade keeps
the deals and the balance, and an organisation lets a crew pool stock
and plan together.

The Star Citizen community already has excellent specialised tools —
mining calculators, loadout planners, trade platforms, crafting
databases — and Bosun does not try to beat them at what they do. It
is the ship's bosun instead: the one who keeps the books so you can
fly. It is one player's project, made in spare time, free, and built
in the open. It is an unofficial fan project, not affiliated with
Cloud Imperium Games.

## What Bosun promises

Bosun asks for a lot of trust: it holds your inventory, and its
desktop app looks at your screen and reads the game's log. So it makes
its promises in writing, in one file that ranks above everything else
here.

- **The game is never touched.** No memory reading, no injection, no
  changed game files, no key pressed for you.
- **Nothing is for sale.** No ads, no paid tier, no donations, no
  tracking.
- **Your data is yours.** Only you see it unless you share it; each
  kind of reading is off until you agree; you can delete everything
  yourself.
- **Everything is in the open.** The code, the reasoning behind each
  feature, and how Bosun is made.
- **The ending is written down too.** If the project stops, this
  repository says so, and nobody's data moves anywhere without them.

Read the full text: **[COMMITMENT.md](COMMITMENT.md)**.

## The desktop app

The website is complete without it: everything can be entered by
hand. The desktop app runs on Windows, lives in the tray, and signs
in with the same Discord or Google account as the site.

That said, entering everything by hand is tedious, and not much of an
improvement over the spreadsheet most of us have (or had; I left mine
for Bosun). So while the site works without the app, I can't imagine
playing without it running alongside. OCR takes care of some of the
typing, and what it can pick up from the game's log and telemetry
makes the bookkeeping a bit easier. That part is opt-in, and stays
off until you switch it on.

One more thing I found in my own use (I have been using Bosun since
Star Citizen 4.8): the AI vision helper makes the OCR a lot more
reliable. If you have the RAM or VRAM to spare, turn it on.

What it does:

- **Capture.** Press a hotkey at a refinery terminal. Bosun takes one
  screenshot, works out which screen it is looking at, and reads it on
  your own machine. A review window shows what was read and marks
  every value it is unsure of. Nothing reaches your account until you
  confirm.
- **Box scan** (experimental). At a freight kiosk, hover the box tiles
  and Bosun reads each tooltip into your ledger.
- **Logbook** (only if you agree). Bosun follows the game's own log
  file and its local telemetry stream, and keeps where you are, your
  balance and your trades in your account. It asks once, before
  reading anything, and no answer means no.
- **AI vision helper** (experimental, optional). A small vision model
  on your own machine reads every capture a second time, blind to
  the OCR. Where the two agree the doubt clears; where they differ
  you see both. Nothing is bundled and nothing leaves your machine.

What to expect:

- **It reads a screen, so it can misread.** Lighting, resolution and
  upscaling all matter. Every number is checked against what the game
  allows before the review window vouches for it, and doubtful cells
  are flagged — but the review step is there because it is needed.
- **Run the game borderless or windowed.** Bosun's windows are
  ordinary windows on top of it.
- **The game's screens change with patches.** After a patch a capture
  may stop recognising a screen until Bosun catches up.
- **Windows will warn you.** The build is not signed yet, so
  SmartScreen asks before the first run. Each release publishes the
  file's SHA-256.
- **When something goes wrong** the app writes why to
  `%USERPROFILE%\.bosun\bosun.log`. Bring that file to the
  [support Discord](https://discord.gg/T8fceZxsze).

Builds are published with this repository's
[releases](https://github.com/MightyOwl4/star-citizen-bosun/releases/latest):
`bosun-setup-X.Y.Z.exe` installs for your Windows account only, without
administrator rights; `bosun-X.Y.Z.exe` is the same program without the
installer.

## Downloading an executable from a stranger on the internet — a horror story… or not?

All sorts of bad things can happen. An app running on your PC can do
a lot of damage, and in most cases you simply should not do it.
Period.

So asking you to download a desktop app anyway is a bold ask. What
did I do to make it less of a gamble?

Bosun's code is public above all for this reason. All of it can be
read, audited and objected to by anyone with development experience,
including the build procedure that produces the file you download
(and signs it, once signing is in place).

There is a catch, though: the fact that somebody **can** does not
mean that anybody **did**.

What I can do for all of you, fellow captains, developers or not, is
hand you a ready-made prompt, so that an AI of your choice can do the
audit on your behalf. It asks the AI to check every claim in
[COMMITMENT.md](COMMITMENT.md), plus two questions that deserve an
answer whatever the commitment says:

- Does the desktop app try to touch **anything** that has nothing to
  do with Star Citizen or Bosun?
- Does the desktop app send out any information that you did not
  explicitly ask for and explicitly consent to?

The prompt is in
[docs/check-bosun-with-an-ai.md](docs/check-bosun-with-an-ai.md). Use
any AI you like — preferably one of the top models, they still lead
by a lot in reasoning — and make sure there are no hidden landmines :)

It is a second opinion, not a proof. The same page says what such a
check can and cannot show.

## For developers

- [ARCHITECTURE.md](ARCHITECTURE.md) — the bird's-eye view and the
  hard constraints. [RESEARCH.md](RESEARCH.md) — why each major
  decision was made.
- [`specs/`](specs/) — every feature's specification, plan and task
  list, in order. Development is spec-driven: it follows the
  [Spec Kit](https://github.com/github/spec-kit) pattern (specify,
  clarify, plan, tasks, implement), without its tooling. So the
  documents behind each feature are committed alongside the code.
- `web/` the site, `desktop/` the Windows app, `supabase/` the
  database, `tools/data-sync/` the game-data pipeline, `mcp/` the
  public catalogue server for AI assistants, `extension/` the
  optional browser extension, `admin/` the local moderation console.
- **Running it locally.** A Docker Compose setup at the repository
  root serves the site at `https://bosun.localhost`
  (`certs/generate.sh` once, then `docker compose up`); nothing is
  installed on your machine but Docker. The database is not part of
  it: you need a Supabase project of your own, and the free tier is
  enough. Its address and public key go into `web/.env`
  (`web/.env.example` shows which), and the migrations under
  `supabase/` build the schema. The steps are in the docs:
  [Run Bosun yourself](https://docs.sc-bosun.space/privacy/run-it-yourself/).
- [SECURITY.md](SECURITY.md) — how to report a vulnerability.
  [RELEASING.md](RELEASING.md) — how a release is cut.
- Bosun's code is written with an AI assistant (Claude) under
  MightyOwl4's direction and review. [CLAUDE.md](CLAUDE.md) holds the
  rules it works by.

What Bosun can use from you is your time: testing, and code. Talk to
us on the [Discord](https://discord.gg/T8fceZxsze) first.

## About this repository's history

The history was rebuilt on 2026-12-19, before the code was opened.
Personal names and addresses were replaced by the project's own, a few
values that concerned other people were removed, and the licence file
was put in place from the first commit on. The code, its order and its
dates are as they were written. Commit ids quoted in older
specifications and documents belong to the earlier, private copy and
do not resolve here. [Specification 066](specs/shared/066-one-point-oh/spec.md)
describes what was done and why.

## Licence

The code is free software under the
[GNU Affero General Public License](LICENSE), version 3 or later. The
documentation and the design are under
[CC BY-SA 4.0](LICENSE-docs). [NOTICE](NOTICE) says which is which.

Star Citizen®, Squadron 42® and Cloud Imperium® are registered
trademarks of Cloud Imperium Rights LLC.
