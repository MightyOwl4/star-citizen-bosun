# Bosun's commitment to the players who use it

> **In force since 2026-12-20, with Bosun 1.0.**

Bosun is a companion for Star Citizen players: a website and an
optional desktop app. This file says what Bosun will and will not do
to the people who use it. It is short on purpose.

Two names are used below, and they always mean the same thing:

- **The Bosun repository** is the original,
  github.com/MightyOwl4/star-citizen-bosun, and never a copy or a
  fork of it.
- **MightyOwl4** is the handle of the person who makes these
  promises: who publishes Bosun and runs sc-bosun.space, and is
  github.com/MightyOwl4 and `mightyowl4` on Discord.

This file ranks above everything else in the Bosun repository. The
privacy page, the terms, the documentation and the code follow it;
where one of them disagrees with this file, this file is right and
the other is a bug.

It binds the site at sc-bosun.space and the builds published from the
Bosun repository. A copy or a fork carries this file along, but the
promises remain those of the original. Someone who runs their own
copy of Bosun makes their own promises, and should say whether they
keep these.

## 1. The game

1. Bosun never reads the game's memory, never injects into or hooks
   the game's process, never changes the game's files, and never
   presses a key or moves the mouse for you.
2. The desktop app looks only at what you let it look at. It captures
   the screen when you press its hotkey, or during a scan you started.
   It reads the game's log and the game's telemetry stream only after
   you switched each on.
3. The telemetry stream is opened only with the passphrase you paste
   into Bosun's settings. Bosun reads from it and never sends the game
   a command.
4. Bosun is independent. Cloud Imperium Games neither makes, endorses
   nor supports it.

## 2. Money

1. Bosun is free: the website, the desktop app and the data service
   behind them.
2. There are no ads, no sponsors, no paid tier and no paywall, and
   nothing of yours is for sale.
3. Bosun takes no money from anyone, donations included. Nothing
   commercial is ever attached to Bosun or to the handle MightyOwl4.
4. What you can give it is your time: testing, and code.

## 3. Your data

1. **No tracking.** No analytics, no profiling, no tracking pixels, no
   third-party cookies. One outside service hears from your browser:
   the error reporter, when something breaks, and it is told neither
   your account, your handle nor your e-mail address.
2. **Yours alone.** What you enter or capture is visible only to your
   account. Another player sees some of it only through something you
   switched on yourself — a lens, an organisation, a share link, an AI
   connection — and each of those can be switched off again.
3. **Consent per kind.** Each kind of reading the desktop app can send
   is off until you agree to it, and you are asked before anything is
   read. A new kind of reading is a new question; an old yes never
   covers it.
4. **To your account and nowhere else.** What the desktop app sends
   goes to your own account. It is never pooled across players, never
   passed to anyone, never sold.
5. **Other players.** Bosun collects nothing about other players,
   except the names that appear in your own dealings: the player on
   the other side of a transfer, the owner of a ship you board, and
   names you type yourself.
6. **Deleting.** You can delete your account and everything under it
   yourself, at any time, and it is gone from the service at once.
   Backups are kept for 45 days and then destroyed. Every deletion is
   also written to a log that is copied out of the database every
   hour and kept apart from the backups. It names an account by its
   number only. If a backup ever has to be restored, the deletions in
   that log are carried out again before the service comes back.
7. **The operator and the admin console.** In MightyOwl4's own words:

   > The admin console did not exist until ship and lens sharing did.
   > It is there for one thing: basic moderation, in case sharing is
   > abused for something inappropriate or offensive. It is
   > rudimentary by design. I do not want to look into other people's
   > records, and I do not want convenient tools for doing so.
   >
   > That said, whoever controls the system has full access to its
   > data. The only way around that is to run Bosun yourself: locally
   > through the Docker setup, or as your own deployed copy, alone or
   > with a group. Both are possible. The steps are in the docs:
   > [Run Bosun yourself](https://docs.sc-bosun.space/privacy/run-it-yourself/).

   What follows from that:

   - The operator's console shows counts and dates — how much an
     account holds, when it last signed in — and the links it shared
     in public. It does not show what you hold.
   - MightyOwl4 opens an account's own data only when that player
     asks for help, to act on something shared in public, or to
     repair a record that an error report points at.
   - Never to play or trade with it, never out of curiosity, and
     never to show it to anyone else. MightyOwl4 is a player too, and
     plays with what any other player can see.
   - Bosun holds no password of yours: sign-in is Discord's or
     Google's. Of an AI connection it keeps a fingerprint, not the
     key.
   - Anyone else who is ever given this access is named in the Bosun
     repository and bound by this section. Today there is no one
     else.
   - The admin console is never deployed anywhere. It runs only on
     MightyOwl4's own machine and answers to that machine alone.
   - No account on the site has more rights than another: there is no
     administrator account. Breaking into one account opens that
     account and nothing more.
   - The keys that do open everything are the database's own. They
     are kept on MightyOwl4's machine, in the Bosun repository's
     release secrets and with the two server functions that need
     them. None is in the website or in the desktop app.
8. **AI.** Bosun sends none of your data to an AI provider. An AI chat
   reads your ledger only if you connect it yourself, read-only, until
   you revoke it. The desktop app's vision helper runs on your own
   machine.

## 4. In the open

1. The source is public in the Bosun repository, under the GNU Affero
   General Public License, version 3 or later. The site shows which
   commit it is running.
2. What Bosun reads, keeps and sends is written down where the app is
   offered, in plain words. A change to it is named in the release
   notes of the release that brings it.
3. Bosun says how it is made: its code is written with an AI
   assistant (Claude) under MightyOwl4's direction and review, and the
   commits say so.
4. The reasoning is public as well as the result. Every feature
   starts as a written specification — what it is for and why — and
   goes on to a plan and a task list. They are in the Bosun
   repository under `specs/`, and development keeps working that
   way.

## 5. If it ends

1. If MightyOwl4 stops, the top of the Bosun repository says so, and
   points to the copy that carries on, if there is one.
2. Your data moves to no other instance except by your own hand.
3. Before the site is switched off, it says so for at least 30 days,
   and you can take your data with you in a file.

## 6. How this file changes

1. A promise may be added or made stricter at any time.
2. A promise is weakened or removed only after the site and the
   changelog have said so for at least 30 days. The change never
   reaches back: data collected under the old promise stays under it
   unless you agree again.
3. Every change is dated in the history below.
4. Every feature's specification says how it stands toward this file.
   A feature that would break a promise is not built; the promise is
   changed first, by the rule above, or the feature is dropped.
5. Where a promise can be checked by a test, there is one, and it is
   named here.

## Checks

Where a promise can be tested, a test holds it, and a change that
breaks one fails before it is released. Each line names the promise,
then the test file.

- **No memory reading, no injection, no input sent** — the desktop
  app's code names no call that sends keys or clicks, opens another
  process or touches its memory, and requires no package made for
  that: `desktop/tests/test_commitment_guards.py`.
- **The telemetry stream is only read** — one call to the game is
  named in the code, the stream; and the passphrase comes from your
  paste alone, never from the game's files, never into the log:
  `desktop/tests/logbook/test_telemetry_passphrase.py`.
- **Nothing is read before you agree, and off means off** — without
  consent no file and no connection is opened; a kind switched off is
  dropped; turning the logbook off stops it at once:
  `desktop/tests/logbook/test_service.py`.
- **A test universe is not kept** — `desktop/tests/logbook/`
  (`test_parse.py`, `test_service.py`).
- **No tracking, no advertising, nothing for sale** — the web app is
  built from a closed, reviewed list of packages, loads nothing from
  another site, and names no tracker, advertiser or payment service:
  `web/tests/lib/commitment.test.ts`.
- **Your data is yours alone** — every table is closed unless a rule
  opens it; what a signed-in or anonymous visitor may read, write or
  call is a reviewed list, checked exactly:
  `tools/data-sync/tests/rls-audit.test.ts`.
- **No administrator account** — an account carries nothing that
  could give it more rights than another: the same file.
- **Your data in a file** — the export holds the caller's rows and
  nobody else's, carries no key, and no table that hangs on an
  account can stay out of it unnoticed:
  `tools/data-sync/tests/export-my-data.test.ts`.
- **Deleting** — a deleted account leaves nothing behind
  (`tools/data-sync/tests/audit-066.test.ts`); every deletion is
  written to the log in its own transaction, by account number only,
  and a restore carries it out again
  (`tools/data-sync/tests/deletion-log.test.ts`).

What no test can hold, and rests on the code being open to read and
on MightyOwl4's word: that no money is taken, that the operator does
not look, that backups are destroyed after 45 days (a setting of the
storage, shown in `docs/backup-runbook.md`), and that the site you
are on is built from this repository's code.

## History

- 2026-12-20 — the first version, in force with Bosun 1.0.
- 2026-12-26 — the guide for running Bosun yourself is written, and
  the operator's note links it where it used to promise it. No
  promise changed.
