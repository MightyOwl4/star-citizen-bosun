---
title: "Tell Bosun which blueprints you own"
description: "By hand, or sent over from SCMDB."
sidebar:
  order: 4
---

By hand, or sent over from SCMDB.

## Before you start

Bosun cannot see which blueprints you have unlocked in the game. You
tell it, in one of two ways: mark them yourself, or let
[SCMDB](https://scmdb.net) send its list. You need to be signed in.

The marks are used in three places. The **Owned** filter narrows the
Crafting library to what you can make. The wishlist puts a **⚠** on a
wish whose blueprint is not marked. And an AI connection you set up can
read the marks; see [Ask your AI](/guides/more/ask-your-ai/).

## 1. Mark a blueprint as owned

In **Crafting**, every row starts with two small buttons: **★** for a
favourite and **✔** for owned. Click **✔** on each blueprint you have.

The same mark is on the recipe's page as the **Owned** button, next to
**★ Favorite**.

Click again to take a mark off.

## 2. Connect SCMDB

SCMDB tracks blueprint awards while you play. If you keep your
blueprints there, Bosun can copy the owned marks, and you maintain one
list instead of two.

1. Open **Settings → Integrations → SCMDB blueprint sync** and press
   **Enable SCMDB sync**. If you have owned marks made in Bosun, you are
   asked first: enabling discards them, and SCMDB's list takes over.
2. Press **Copy** to copy your personal link. Anyone who has this link
   can write your blueprint list, so treat it like a password.
3. On scmdb.net, sign in, open your profile and scroll to
   **Sync Sinks**. Press **Add**, give it a label, paste the link into
   **URL**, and under **Push events** keep only **Blueprints** ticked.
   Press **Add** to save.

From then on a blueprint marked as owned on SCMDB shows up in Bosun
within moments.

While the sync is on:

- Owned marks are read-only in Bosun. Change them on SCMDB.
- Favourites are not part of the sync and stay yours to edit.
- The sync goes one way. SCMDB sends, Bosun listens, and nothing about
  your Bosun account is sent to SCMDB.

A new link, and what happens to the marks when you switch the sync off,
are explained in
[SCMDB integration](/reference/web/settings/integrations-scmdb/).

## What next

- [Craft an item](/guides/crafting/craft-an-item/) from a blueprint you
  own.
- [Plan with the wishlist](/guides/crafting/plan-with-the-wishlist/).
