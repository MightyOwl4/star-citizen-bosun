---
title: "Wishlist"
description: "What you want to build, and what it reserves."
sidebar:
  order: 9
---

The Wishlist is your crafting plan: the items you mean to build, how many, and at which qualities. It checks every entry against your stock and reserves what the plan needs.

## What this screen is for

Each entry is a blueprint, a count and a saved preset from [Crafting](/reference/web/screens/crafting/). The Wishlist shows what you have and what you still need for it, what the missing materials would cost to buy, and what the finished item is worth.

All entries draw on the same stock. Higher entries claim their materials first. A range preset counts stock inside its range, and leaves material above the range's maximum alone. Material below the minimum counts only as a top-up: when it completes the ingredient and the whole mix still averages inside the range. What the Wishlist reserves shows as locked in [Materials](/reference/web/screens/materials/), and never reaches a [lens](/reference/concepts/lens/).

## The parts of the screen

**Two tabs:** **Wishlist** and **Craft log**. At the right end of the tabs is the switch **show UEX wishes**, on by default.

**Three sections** on the Wishlist tab, in order of importance: **must have**, **desired**, **nice to have**. Each heading sums the cost of what its entries are missing. A fourth section, **Crafted**, lists entries that are fulfilled.

**An entry** shows:

- the item and its preset, both of which open the blueprint in Crafting with that preset loaded, and a warning mark when you do not own the blueprint;
- a counter with − and +, and a chip for how many are crafted so far;
- a picker to move it between the three sections, arrows to reorder it, and a remove button;
- a **note**, when you gave it one: one short line under the header;
- one line per ingredient with have and need at each quality;
- **missing ≈ … aUEC**, or **fully stocked**; and **product ≈ … aUEC**;
- **buying crafted beats buying mats**, when the missing materials cost more than the item's market price;
- the **UEX** switch, and with it on a **min** field and the finished items in your Stash, such as **1 in stock** (hover it for how many the wish can craft, and at which quality);
- **material priorities ▾**, to set which entry claims a material first within its section;
- **⚒ Craft**.

**A set** (every piece of an armour set, wishlisted together) has one header with a quantity for all pieces, **Craft set**, **Break up** and **Remove**. The note, the **UEX** switch and the minimum of a set are on this header too: one of each for the whole set. Click the set's name to fold its pieces away; sets start open, and a folded set stays folded on your next visit and on your other devices.

![The Wishlist's must have section with two entries: quality ladders per ingredient, what is stocked and missing, and the cost of what is missing](../../../../../assets/screenshots/wishlist.png)

## What you can do here

- **Add an entry:** on a blueprint's page in Crafting, save a preset and press **+ Wishlist**.
- **Craft from an entry:** **⚒ Craft** opens a dialog. Pick the **Location**; only materials at that place count. Where a slot has several qualities in stock you can choose which to use. **Craft ×N** records the items in the Stash and deducts the materials. Materials are always deducted here.
- **Write a note:** **+ note** in an entry's header (or a set's) opens one line of up to 60 characters, such as "for my Guardian" or "for trade on UEX". Enter saves it. Click the note to change it; empty it to remove it.
- **Mark a wish as made for UEX:** turn its **UEX** switch on. The items its reserved materials can make are then counted as available on the UEX listing fed by that item at the quality the craft comes out at. See [what counts as available](/reference/web/settings/integrations-uex/#items-you-can-craft).
- **Keep a minimum in stock:** with **UEX** on, type a whole number in **min**. When your Stash holds fewer finished items than that and the wish can craft some, a notice appears at the top of every page with what to craft, never more than the materials allow. It sums every such wish. Empty means no minimum.
- **Hide the UEX wishes:** turn **show UEX wishes** off. Their cards leave the page and one line says how many are hidden. They still reserve materials, feed their listings and warn.
- **Clear a fulfilled entry:** **Archive** in the **Crafted** section moves it out of the list. Its crafts stay in the Craft log.
- **Read the Craft log:** every craft, newest first, grouped into batches, with a filter (**filter by product or material…**). Expand a batch for what it consumed. **Undo…**, then **Undo craft**, takes one craft back; it is refused if the item is no longer there.

## Related guides

- [Plan with the wishlist](/guides/crafting/plan-with-the-wishlist/)
- [Craft an item](/guides/crafting/craft-an-item/)
- [Read the market prices](/guides/trade/read-market-prices/)
