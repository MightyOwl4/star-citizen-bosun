---
title: "What Bosun promises"
description: "The commitment in short, and where the full text is."
sidebar:
  order: 3
---

Bosun holds your inventory, and its desktop app looks at your screen and reads the game's log. So its promises are in writing, in one file that ranks above everything else in the project.

**The binding text is [COMMITMENT.md](https://github.com/MightyOwl4/star-citizen-bosun/blob/main/COMMITMENT.md).** It has been in force since 2026-12-20, with Bosun 1.0. This page is a summary. Where this page and that file disagree, the file is right.

The commitment binds the site at sc-bosun.space and the builds published from the Bosun repository. Someone who runs their own copy makes their own promises.

## The game is never touched

- Bosun never reads the game's memory, never injects into or hooks the game's process, never changes the game's files, and never presses a key or moves the mouse for you.
- The desktop app looks only at what you let it look at. It captures the screen when you press its hotkey, or during a scan you started. It reads the game's log and the game's telemetry stream only after you switched each on.
- The telemetry stream is opened only with the passphrase you paste into Bosun's settings. Bosun reads from it and never sends the game a command.
- Bosun is independent. Cloud Imperium Games neither makes, endorses nor supports it.

## Nothing is for sale

- Bosun is free: the website, the desktop app and the data service behind them.
- There are no ads, no sponsors, no paid tier and no paywall, and nothing of yours is for sale.
- Bosun takes no money from anyone, donations included.
- What you can give it is your time: testing, and code.

## Your data stays yours

- **No tracking.** No analytics, no profiling, no tracking pixels, no third-party cookies. One outside service hears from your browser: the error reporter, when something breaks, and it is told neither your account, your handle nor your e-mail address.
- **Yours alone.** What you enter or capture is visible only to your account. Another player sees some of it only through something you switched on yourself (a lens, an organisation, a share link, an AI connection), and each of those can be switched off again.
- **Consent per kind.** Each kind of reading the desktop app can send is off until you agree to it, and you are asked before anything is read. A new kind of reading is a new question; an old yes never covers it.
- **To your account and nowhere else.** What the desktop app sends is never pooled across players, never passed to anyone, never sold.
- **Other players.** Bosun collects nothing about other players, except the names that appear in your own dealings: the player on the other side of a transfer, the owner of a ship you board, and names you type yourself.
- **Deleting.** You can delete your account and everything under it yourself, at any time, and it is gone from the service at once. Backups are kept for 45 days and then destroyed.
- **The operator.** Bosun is run by one person, MightyOwl4, and whoever controls a system has full access to its data. The operator's console shows counts and dates and the links shared in public; it does not show what you hold. An account's own data is opened only when that player asks for help, to act on something shared in public, or to repair a record that an error report points at. Never to play or trade with it, never out of curiosity. No account on the site has more rights than another. The one way around the operator is to [run Bosun yourself](/privacy/run-it-yourself/).
- **AI.** Bosun sends none of your data to an AI provider. An AI chat reads your ledger only if you connect it yourself, read-only, until you revoke it. The desktop app's vision helper runs on your own machine.

More on these: [What Bosun reads](/privacy/what-bosun-reads/) and [Your data](/privacy/your-data/).

## Everything in the open

- The source is public in the [Bosun repository](https://github.com/MightyOwl4/star-citizen-bosun), under the GNU Affero General Public License, version 3 or later. The site shows which commit it is running.
- What Bosun reads, keeps and sends is written down where the app is offered, in plain words. A change to it is named in the release notes of the release that brings it.
- Bosun says how it is made: its code is written with an AI assistant (Claude) under MightyOwl4's direction and review, and the commits say so.
- The reasoning is public as well as the result. Every feature starts as a written specification, and they are in the repository.

You do not have to read code to check this. See [Check Bosun without being a developer](/privacy/check-bosun-with-an-ai/).

## If it ends

- If MightyOwl4 stops, the top of the Bosun repository says so, and points to the copy that carries on, if there is one.
- Your data moves to no other instance except by your own hand.
- Before the site is switched off, it says so for at least 30 days, and you can take your data with you in a file.

## How the promises change

- A promise may be added or made stricter at any time.
- A promise is weakened or removed only after the site and the changelog have said so for at least 30 days. The change never reaches back: data collected under the old promise stays under it unless you agree again.
- A feature that would break a promise is not built.
- Where a promise can be checked by a test, there is one, and the commitment names it. It also names what no test can hold and rests on the operator's word: that no money is taken, that the operator does not look, that backups are destroyed after 45 days, and that the site you are on is built from the repository's code.
