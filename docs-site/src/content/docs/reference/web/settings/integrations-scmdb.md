---
title: "Integration: SCMDB"
description: "The link that lets SCMDB send your blueprints."
sidebar:
  order: 4
---

[SCMDB](https://scmdb.net) tracks your missions and blueprint awards while you play. If you mark your blueprints as owned there, Bosun can mirror those marks into its crafting library, so you do not keep the same list twice.

## Where to find it

Account menu → **Settings** → **Integrations**. The row **SCMDB blueprint sync** shows **enabled** or **disabled**, with **Set up ›** or **Manage ›**. It is **disabled** until you turn it on.

## How the sync works

The sync goes one way: SCMDB sends, Bosun listens. Nothing about your Bosun account is sent to SCMDB.

While the sync is enabled, your **owned** marks are governed by SCMDB and cannot be edited in Bosun. Favourite stars are not part of the sync and stay yours to edit.

## Each part of the page

- **Enable SCMDB sync** turns it on. If you already have owned marks made in Bosun, Bosun warns that enabling discards them, and asks you to confirm with **Discard mine & enable**. Favourite stars are untouched.
- **Step 1 — copy your personal link.** The link is yours alone. Anyone who has it can write your blueprint list, so treat it like a password. **Copy** puts it on the clipboard.
- **New link** replaces the link when it has ended up somewhere it should not be. Confirm with **Make a new link**. The old link stops working at once, and SCMDB keeps sending to it until you paste the new one there.
- **Step 2 — add it on SCMDB.** On scmdb.net, open your profile, find **Sync Sinks**, press **Add**, give it a label, paste the link into **URL**, and under **Push events** keep only **Blueprints** checked.
- **Step 3 — done.** A blueprint marked owned on SCMDB shows up in Bosun within moments. SCMDB also sends your whole collection when the sink is added.
- **Disable SCMDB sync…** stops the link at once. You choose what happens to the mirrored marks: **Keep them (editable again)** or **Wipe them clean**. Remove the sink on SCMDB's side too, so it stops sending.

## Related guides

- [Tell Bosun which blueprints you own](/guides/crafting/blueprints-you-own/)
