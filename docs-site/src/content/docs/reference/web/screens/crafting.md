---
title: "Crafting"
description: "Blueprints, what they need and what comes out."
sidebar:
  order: 8
---

Crafting is the library of every blueprint in the game, and a calculator for each one. You can use both without signing in. Your own marks, presets, wishlist and crafting from stock need an account.

## What this screen is for

Find a recipe, see what it needs and which stat each ingredient drives, and work out what a given material [quality](/reference/concepts/quality/) does to the finished item.

## The library

**The filter bar.** A search field, **Item name…**, and six pickers: **all types**, **all subtypes**, **all classes**, **all grades**, **all sizes**, **all materials**. Signed in, two more switches: **Owned** and **Favorites**. **clear ✕** removes the filters.

![The Crafting library: the filter bar and the table of blueprints, each row with its ingredients and the stat each one moves](../../../../../assets/screenshots/crafting-library.png)

**Advanced ▾** turns the library around: you start from materials and see what they are used for. Under **Materials**, choose the source: **Picked** (materials you name), **My Materials** (everything you hold that is free to use) or **A lens**. You can narrow to **any use**, **primary stat** or **secondary stat**. With your stock as the source, each row says how many of its slots you can fill.

![The library with Advanced open on My Materials: the stats your materials can move, the recipes each material is used in, and the table with covered ingredients lit](../../../../../assets/screenshots/crafting-advanced-filter.png)

**The table.** Columns: **Name**, **Type**, **Subtype**, **Class**, **Grade**, **Size**, **Ingredient 1** to **Ingredient 4**, **Time**. Under each name, a readout says how far the recipe's main stat can be crafted. Signed in, each row starts with a favourite star and an owned mark. The page help, "Reading a recipe row", explains the marks.

Click a row to open the blueprint.

## A blueprint's page

- **★ Favorite** and **Owned** mark the blueprint. While the [SCMDB integration](/reference/web/settings/integrations-scmdb/) is on, **Owned** follows SCMDB and cannot be changed here.
- **⚒ Craft** opens the craft dialog.
- **slider mode**: **Snap**, **Free**, **Precise** or **Range**, and **Reset**, which returns to the defaults.
- One slider per ingredient, labelled **quality**, with what that quality does to each stat. An ingredient that changes nothing says "moves no stat — any quality".
- **product stats** and **specifications** show the finished item at the qualities you set.
- **presets**: save the slider positions under a name with **Save as new…**. A name is at most 30 characters; the field counts them and says why a name was refused, and keeps what you typed. A preset has **Load**, rename, set as default, delete, and **+ Wishlist**.

![A blueprint's page in Range mode: product stats as ranges, one two-handle slider per ingredient, and a saved range preset with its + Wishlist button](../../../../../assets/screenshots/crafting-blueprint-range-preset.png)

## What you can do here

- **Craft an item:** set the qualities, press **⚒ Craft**, choose **Craft at** (the place where the materials are; the item lands there too), and press **Craft**. **Deduct materials from inventory** takes the materials out of your stock. Switch it off to add an item you made or got before Bosun tracked it. **Patch** records an earlier patch for such an item.
- **Plan a craft:** save a preset and press **+ Wishlist**. Only saved presets can be wishlisted.
- **Mark what you own:** **Owned**, here or in the library.

## Related guides

- [Craft an item](/guides/crafting/craft-an-item/)
- [Tell Bosun which blueprints you own](/guides/crafting/blueprints-you-own/)
- [Plan with the wishlist](/guides/crafting/plan-with-the-wishlist/)
- [Register items you crafted before](/guides/crafting/register-earlier-crafts/)
