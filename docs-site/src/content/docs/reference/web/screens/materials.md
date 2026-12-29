---
title: "Materials"
description: "Your raw and refined materials, by quality and place."
sidebar:
  order: 1
---

Materials is the first tab of **Storage**. It answers "do I have that, and in what quality?" for everything you mine, refine or gather for crafting.

![The Materials table: one row per material, one column per quality tier, and a Total](../../../../../assets/screenshots/materials-table.png)

## What this screen is for

One table of all crafting materials, with what you hold in each quality tier, summed over every place. From here you add stock, correct it, move it, trade it, and collect refinery orders.

## The parts of the screen

**The tab bar.** Materials, Stash, Commodities, Logistics, Refinement log, History, Lenses. On the right of the bar: **⇄ Transfer**, **Trade** and **+ Add**.

**Refinery orders.** When the desktop app has sent a refinery order that is not collected yet, a **Refinery orders** panel sits above the table: station, order number, time left or **ready**, and the yields. Each order has **Transfer…** and **Discard…**.

**The filter bar.**

- **Material name…** narrows the table to one material.
- **Location…** shows only what sits at one [place](/reference/concepts/place/).
- **q ≥** and **q ≤** limit the [quality](/reference/concepts/quality/) range.
- **clear ✕** removes the filters.
- **meaningful rows only** hides materials you hold nothing of under the current filters. Its starting position is set in [Preferences](/reference/web/settings/preferences/).
- **free stock only** subtracts what your wishlist has reserved, so you see what is free to spend.

**The table.** Two groups: **Minerals (refined ship-mining output)** and **Harvestables (hand & ROC)**. Columns run from T7 down to T0, highest quality first, then **Total**. Hover a tier heading for its quality range. A cell shows the quantity and the exact quality held; a second line with a lock shows the part your plans have reserved.

**The lens row.** On the first group's title line, one chip per saved [lens](/reference/concepts/lens/). Click a chip to see your stock as that lens exposes it; click again to return. The aperture icon opens the [Lenses](/reference/web/screens/lenses/) tab.

## What you can do here

- **Add stock:** **+ Add** opens **Add materials**: one location, then a row per material with quality and quantity, in SCU or cSCU.
- **See where it is:** the **inventory per location** button on a row opens the same tier grid by location.
- **See boxes and claims:** click a stocked cell, or a Total, for a list per location with **held**, **boxes**, **locked**, **bound**, **free** and **leaves**. See [box states](/reference/concepts/box-states/).
- **Correct a holding:** the **edit holdings** button on a row opens a dialog: quantity and quality per location, the **Boxes** of each holding, **Save all**, and delete. Rows run best quality first, then by place. A box is 0.125, 1, 2, 4, 8, 16, 24 or 32 SCU; the 0.125 one is the small crate hand-gathered ore comes in. Deleting changes only what Bosun believes you hold.
- **Move stock:** **⇄ Transfer** opens **New transit**. See [Logistics](/reference/web/screens/logistics/).
- **Record a buy or a sell:** **Trade**. See [Trade](/reference/web/screens/trade/).
- **Collect a refinery order:** **Transfer…** on the order, then **to storage** or **to transit**, a destination, and **Confirm**.

![The Add materials dialog: the location, the SCU / cSCU switch, and one row filled with a material, its quality and quantity](../../../../../assets/screenshots/add-materials-dialog.png)

## Related guides

- [Record what you hold](/guides/storage/record-what-you-hold/)
- [Scan your boxes](/guides/storage/scan-your-boxes/)
- [Collect a refinery order](/guides/storage/collect-a-refinery-order/)
- [Move materials between places](/guides/storage/move-materials/)
