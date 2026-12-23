---
title: "Refinement log"
description: "Every refinery order the desktop app captured."
sidebar:
  order: 5
---

The Refinement log is the fifth tab of **Storage**: a record of every refinery order the desktop app has captured, newest first.

## What this screen is for

It is the memory of what your refineries produced: which station, which order, which materials at which quality and how much. Orders stay here after you have collected them. Collecting itself happens in the **Refinery orders** panel on the [Materials](/reference/web/screens/materials/) tab.

Orders arrive here when the desktop app sends a scanned refinery screen. There is no button on this tab to add one by hand.

## The parts of the screen

**The filter bar.**

- **from** and **to**: a date range.
- **q** with **min** and **max**: a [quality](/reference/concepts/quality/) range, 0 to 1000.
- **+ material…**: add one or more materials; an order matches when it has any of them. Click a material's chip to remove it.
- **clear ✕** removes the filters.

An order stays in the list when one of its yields matches. Its other yields are dimmed, so the match stands out.

**The list.** One entry per order: the date and time it was captured, the station, the order number (shown as "WO" and the number), and its status: **processing** until you collect it, then **transferred**. Under it, one line per yield: material, quality and quantity in SCU. The list shows 20 orders per page.

## What you can do here

- Look up what an order gave you, and when.
- Find every order that produced a material or a quality range.

Nothing on this tab changes your holdings.

## Related guides

- [Scan a refinery screen](/guides/storage/scan-a-refinery-screen/)
- [Collect a refinery order](/guides/storage/collect-a-refinery-order/)
