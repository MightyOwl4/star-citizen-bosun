---
title: "Game build and channel"
description: "Which version of the game a piece of data describes."
sidebar:
  order: 9
---

The game changes with every patch, so every piece of data in Bosun says which version of the game it describes.

## What it means

- **A build** is one exact version of the game, written like `4.10.3-LIVE.13165946`. The short form is the patch, `4.10.3`.
- **A channel** is the kind of server the build runs on. LIVE is the real game. PTU, EPTU and Tech Preview are test servers.

Bosun's game data (materials, recipes, places, ships) is a snapshot taken from one build. The website follows the most recent LIVE build only. There is nothing to switch: when a new build ships, Bosun follows by itself. Crafting data is refreshed between builds, so it can be newer than the build's name suggests.

Your own records carry a build too. Each lot is stamped with the game version it was recorded under. That is how Bosun knows, after a patch, which records may no longer match the game.

## Where you meet it

- **The version chip** at the top of the website, for example "PU 4.10.3". Click it for the full build string.
- **The patch banner**: "Patch … is live — roll your Bosun profile to catch up", when the game is ahead of the version Bosun tracks for you.
- **Settings → Account → Patch day**: "Tracked version", and **Roll the patch…** to run the dialog again.
- **The Stash**: a line recorded under an earlier patch carries a patch badge, because its quality may have changed.
- **An AI chat you connected**: every answer names the build it describes.

## Rules that never bend

- A snapshot is never changed after the fact. A recipe or value that differs between two builds is a patch change, not an error.
- A test universe is not kept. The desktop app's logbook is of the live universe only, and says so when the game you run is a test build.
- Bosun's record cannot bring back what a patch took away.

## Related

- [After a patch](/guides/more/after-a-patch/)
- [Ask your AI](/guides/more/ask-your-ai/)
