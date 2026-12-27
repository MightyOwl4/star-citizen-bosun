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

Bosun's game data (materials, recipes, places, ships) is a snapshot taken from one build. The website follows the most recent LIVE build only. There is nothing to switch: when a new build ships, Bosun follows by itself.

The data does not all arrive at once after a patch. It comes in three parts:

- **Crafting** (blueprints, recipes, quality curves, where a blueprint comes from) is read from [SCMDB](https://scmdb.net), usually within hours of a patch.
- **Items and ships**, and **mining**, come from the Star Citizen Wiki, which describes a new build about a week later.

So for some days after a patch, the recipes are the new patch's while item stats, ships and mining are still the previous build's. The version chip shows this.

Your own records carry a build too. Each lot is stamped with the game version it was recorded under. That is how Bosun knows, after a patch, which records may no longer match the game.

## Where you meet it

- **The version chip** at the top of the website, for example "PU 5.0". It shows the version the live game is on. The bar along its bottom edge has three equal parts, for crafting, items and ships, and mining; a part is lit when Bosun's data for it describes that version. Click the chip to see each part's build and the snapshot's full build string.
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
