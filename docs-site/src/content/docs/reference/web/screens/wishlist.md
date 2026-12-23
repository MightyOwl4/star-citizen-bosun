---
title: "Wishlist"
description: "What you want to build, and what it reserves."
sidebar:
  order: 9
---

The Wishlist is your crafting plan: the items you mean to build, how many, and at which qualities. It checks every entry against your stock and reserves what the plan needs.

## What this screen is for

Each entry is a blueprint, a count and a saved preset from [Crafting](/reference/web/screens/crafting/). The Wishlist shows what you have and what you still need for it, what the missing materials would cost to buy, and what the finished item is worth.

All entries draw on the same stock. Higher entries claim their materials first. What the Wishlist reserves shows as locked in [Materials](/reference/web/screens/materials/), and never reaches a [lens](/reference/concepts/lens/).

## The parts of the screen

**Two tabs:** **Wishlist** and **Craft log**.

**Three sections** on the Wishlist tab, in order of importance: **must have**, **desired**, **nice to have**. Each heading sums the cost of what its entries are missing. A fourth section, **Crafted**, lists entries that are fulfilled.

**An entry** shows:

- the item, its preset, and a warning mark when you do not own the blueprint;
- a counter with − and +, and a chip for how many are crafted so far;
- a picker to move it between the three sections, arrows to reorder it, and a remove button;
- one line per ingredient with have and need at each quality;
- **missing ≈ … aUEC**, or **fully stocked**; and **product ≈ … aUEC**;
- **buying crafted beats buying mats**, when the missing materials cost more than the item's market price;
- **material priorities ▾**, to set which entry claims a material first within its section;
- **⚒ Craft**.

**A set** (every piece of an armour set, wishlisted together) has one header with a quantity for all pieces, **Craft set**, **Break up** and **Remove**.

![The Wishlist's must have section with two entries: quality ladders per ingredient, what is stocked and missing, and the cost of what is missing](../../../../../assets/screenshots/wishlist.png)

## What you can do here

- **Add an entry:** on a blueprint's page in Crafting, save a preset and press **+ Wishlist**.
- **Craft from an entry:** **⚒ Craft** opens a dialog. Pick the **Location**; only materials at that place count. Where a slot has several qualities in stock you can choose which to use. **Craft ×N** records the items in the Stash and deducts the materials. Materials are always deducted here.
- **Clear a fulfilled entry:** **Archive** in the **Crafted** section moves it out of the list. Its crafts stay in the Craft log.
- **Read the Craft log:** every craft, newest first, grouped into batches, with a filter (**filter by product or material…**). Expand a batch for what it consumed. **Undo…**, then **Undo craft**, takes one craft back; it is refused if the item is no longer there.

## Related guides

- [Plan with the wishlist](/guides/crafting/plan-with-the-wishlist/)
- [Craft an item](/guides/crafting/craft-an-item/)
- [Read the market prices](/guides/trade/read-market-prices/)
