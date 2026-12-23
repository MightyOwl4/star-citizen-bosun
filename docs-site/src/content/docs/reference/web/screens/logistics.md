---
title: "Logistics"
description: "Materials on the move between places."
sidebar:
  order: 4
---

Logistics is the fourth tab of **Storage**. It holds your transits: cargo that has left one place and has not arrived at the next.

## What this screen is for

Stock in a transit is not counted at any place, so it does not show in Materials, Stash or Commodities until it arrives. The Logistics tab carries a number on its label while transits are under way, as a reminder that stock is on the move.

## The parts of the screen

**In transit.** One card per open transit: the day it started, how it travels (and the carrier, if you named one), the route from origin to destination, and the cargo with quality, quantity and boxes. Each card has **Complete** and **Discard…**.

![The Logistics tab with one transit under way: date, carrier, route and its cargo with quality, quantity and box](../../../../../assets/screenshots/logistics-in-transit.png)

**History.** Closed transits, each marked **delivered** or **lost**. The eight most recent are shown.

**+ New transit** opens the **New transit** dialog:

- **personal storage** or **ship**: how the cargo travels. **ship** is the default.
- **Carrier**: free text, which ship or who carries it. Optional.
- **From** and the destination: two [places](/reference/concepts/place/). Both are required.
- A kind picker (**materials**, **stash**, **commodities**) and a name filter for the stock at the origin.
- The stock list: type how much of each line to load, or click a stock number to load all of it. Where a holding has boxes, you can pick the boxes that go.
- **Start transit** takes the cargo out of the origin.

![The New transit dialog: ship or personal storage, Carrier, From, To, and the stock at the origin with a load field](../../../../../assets/screenshots/new-transit-dialog.png)

The same dialog opens from **⇄ Transfer** on the Materials, Stash and Commodities tabs.

## What you can do here

- **Start a transit:** **+ New transit**, as above.
- **Arrive:** **Complete** adds the cargo to your holdings at the destination.
- **Write off a lost load:** **Discard…**, then **Discard**. The transit is kept as loss history, and the cargo does not come back.
- **Send a refinery order straight into a transit:** on the Materials tab, **Transfer…** on the order, then **to transit**.

## Related guides

- [Move materials between places](/guides/storage/move-materials/)
- [Collect a refinery order](/guides/storage/collect-a-refinery-order/)
