---
title: "About Bosun"
description: "What Bosun is, who makes it and why."
sidebar:
  order: 2
---

## What it is

Bosun is a companion for Star Citizen players: a website, [sc-bosun.space](https://sc-bosun.space), and an optional desktop app for Windows. It covers an ordinary day in the game — hauling, refining, crafting, stashing, trading — as one connected ledger that remembers what you have, where it is and what it is for.

- **Storage** holds every ore, refined lot and crafted or looted item with its exact [quality](/reference/concepts/quality/).
- **Crafting** knows every recipe in the game.
- **Wishlist** follows the builds you want.
- **Fleet** and **Locker** keep your ships and your gear.
- **Trade** keeps the deals and the running balance.
- **Orgs** lets a crew pool stock and plan together.

The website is complete without the desktop app: everything can be entered by hand. The desktop app saves the typing. Press a hotkey at a refinery terminal and it reads the screen on your own machine; you check what it read, and only then does it reach your account. If you agree to it, it also keeps a logbook from the game's own log file and telemetry stream.

## Who it is for

The Star Citizen community already has excellent specialised tools: mining calculators, loadout planners, trade platforms, crafting databases. Bosun does not try to beat them at what they do. It is for the generalist who does a bit of everything and wants one place that keeps the books.

## Who makes it

Bosun is one player's project, made in spare time. The player goes by MightyOwl4, on GitHub and on Discord. It is an unofficial fan project: Cloud Imperium Games neither makes, endorses nor supports it.

## Free, and why

Bosun is free: the website, the desktop app and the data service behind them. There are no ads, no sponsors, no paid tier and no paywall, and nothing of yours is for sale. Bosun takes no money from anyone, donations included. What you can give it is your time: testing, and code.

Bosun holds your inventory, and its desktop app looks at your screen. That asks for trust, so the promises are in writing. Read them on [What Bosun promises](/privacy/the-commitment/), and see [What Bosun reads](/privacy/what-bosun-reads/) for what leaves your machine.

## How it is built

- **In the open.** The source is public at [github.com/MightyOwl4/star-citizen-bosun](https://github.com/MightyOwl4/star-citizen-bosun), under the GNU Affero General Public License, version 3 or later. The documentation and the design are under CC BY-SA 4.0.
- **Spec first.** Every feature starts as a written specification — what it is for and why — and goes on to a plan and a task list. They are in the repository beside the code.
- **With an AI assistant.** The code is written with an AI assistant (Claude) under MightyOwl4's direction and review, and the commits say so.
- **Without touching the game.** Bosun never reads the game's memory, never injects into or hooks the game's process, never changes the game's files, and never presses a key or moves the mouse for you.

You do not have to take this on trust, and you do not have to be a developer to check it: see [Check Bosun without being a developer](/privacy/check-bosun-with-an-ai/). You can also [run Bosun yourself](/privacy/run-it-yourself/).

Questions go to the [Discord](https://discord.gg/T8fceZxsze).
