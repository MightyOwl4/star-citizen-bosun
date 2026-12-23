---
title: "After a patch or a wipe"
description: "What Bosun offers when the game takes your inventory away."
sidebar:
  order: 2
---

A new game version may wipe part of what you own and move the rest to your home location. Bosun cannot see what the game did to you, so it asks, and then changes your ledger to match in one step.

## Before you start

Log in to the game first and look at what is left. Wipes differ from patch to patch, and point releases can wipe too: one patch took the ore, a later one left the ore and took crafted guns. Tick only what happened to you.

## 1. The banner

When the live game version is newer than the one your Bosun profile tracks, a banner appears under the top bar: "Patch … is live — roll your Bosun profile to catch up." Where Cloud Imperium's release notes say something about Long Term Persistence, the banner quotes it and links the notes. That line is what they state, not a promise about your items.

![The patch banner with its Roll the patch button](../../../../assets/screenshots/patch-banner.png)

Click **Roll the patch…**. The banner stays until you roll or choose **Leave as is**. For what "version" means here, see [game build and channel](/reference/concepts/build-and-channel/).

## 2. The patch roll

![The Roll the patch dialog](../../../../assets/screenshots/roll-the-patch.png)

1. Pick your **Home location**. Only primary residences are offered. Everything that survives is moved there.
2. Tick what the patch did:
   - **materials are lost** — ores and refined stock are deleted. Off by default.
   - **gems too** — off by default; gems normally survive.
   - **items survive and move home** — crafted and shop items. Always on.
   - **parts aboard ships and worn gear stay put** — shown when you have any. On by default; untick it if yours turned up in the home inventory.
   - **archive fulfilled wishes** — they leave the wishlist; their crafts stay in the craft log. On by default.
   - **reset wishlist craft progress** — plans stay, progress restarts. Only if crafted gear was wiped.
3. Read the "this roll:" line. It counts what will be deleted, moved and merged.
4. Click **Roll to …**. Nothing changes until you do.

Bosun then lists what it did. Every change is also written to the audit log of your holdings.

If the patch changed nothing for you, click **Leave as is**: your profile takes the new version and no row is touched.

Transits in progress are not touched by the roll. Resolve them in [Logistics](/reference/web/screens/logistics/).

## 3. If you missed it

The game wiped or moved things and Bosun missed it, or you chose **Leave as is** too early? Open [Settings → Account](/reference/web/settings/account/), find **Patch day** and click **Roll the patch…**. The same dialog opens again.

## The desktop app after a patch

The game's screens change with patches. A capture may stop recognising a screen until Bosun catches up; tell us on the [Discord](https://discord.gg/T8fceZxsze) when it does.

## What next

- [Record what you hold](/guides/storage/record-what-you-hold/), for what the roll could not know.
- [Plan with the wishlist](/guides/crafting/plan-with-the-wishlist/).
