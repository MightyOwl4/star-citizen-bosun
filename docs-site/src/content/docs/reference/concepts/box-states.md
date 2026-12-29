---
title: "Box states: exact, partial, over"
description: "How Bosun tells what your boxes say from what the quantity says."
sidebar:
  order: 4
---

The game stores a material in boxes. Bosun keeps two things for a lot: the quantity, and, where you gave them, the boxes. The box state says how the two agree.

## What it means

A box is 0.125, 1, 2, 4, 8, 16, 24 or 32 SCU and is filled to some amount, for example "3 × 4 SCU · full" or "1 × 1 SCU · 0.722". The quantity is always the total you hold. The boxes describe that total.

| State | The boxes add up to | What it tells you |
| --- | --- | --- |
| **exact** | the quantity | The description is complete. |
| **partial** | less than the quantity | Stock arrived without boxes: a refinery order collected, a trade in, a transit that landed on stock already there. The boxes Bosun knows are still true. The rest is "undescribed". |
| **over** | more than the quantity | Something left without naming a box: a typed amount taken, a sale, a craft. One of the boxes changed and nobody knows which. The boxes are stale; Bosun goes by quantity until the next scan. |

A lot with no boxes recorded has no state. Its boxes are unknown.

## Where you meet it

In the [Materials](/reference/web/screens/materials/) table, hover a tier cell. The hint lists the boxes per place and adds, where it applies:

- "boxes unknown — scan or enter them"
- "… SCU undescribed — scan to describe it" (partial)
- "boxes stale since …" with the total and what the boxes add up to (over)

A lens share link can show boxes to visitors. Bosun then offers whole boxes only where the boxes are known and not stale.

## Rules that never bend

- The quantity is never changed to fit the boxes.
- The state is worked out from the two numbers each time. You do not set it.
- A box scan you confirm in the desktop app replaces the boxes of the materials and qualities it scanned at that place, and nothing else there.

## Related

- [Scan your boxes](/guides/storage/scan-your-boxes/)
- [Quality](/reference/concepts/quality/)
