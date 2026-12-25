---
title: "Collecting window"
description: "What you see during a box scan."
sidebar:
  order: 4
---

What you see during a box scan.

## What this screen is for

The collecting window opens when you start a box scan with the [box-scan chord](/reference/desktop/settings/box-scan-chord/) or the **Collect boxes** button. It lists each shot as it is read, so that you can glance over and see that a box was taken.

It stays on top of the game and never takes the keyboard. The game remains the window in front, which matters: a shot is taken only while it is. You can click the window's buttons all the same.

## The parts of the screen

**The list** has one line per shot, for example `3 ✓ IRON · q970 · 1 SCU · full`. The sign after the number tells what the shot was:

![The collecting window after fourteen shots: one line per box read, one red line for a shot that caught half a tooltip, and the tile counts per quality at the bottom](../../../../../assets/screenshots/desktop-collecting-boxes.png)

- `✓` a box was read
- `∅` an empty container; it is skipped and counted
- `–` the tooltip of something that is not a box
- `?` no tooltip was read. The line is marked red. Hover the tile again.

**The progress line** counts hovered boxes against the tiles the kiosk shows per quality, for example "q874: 1 of 4 tiles". If you tap the [snapshot key](/reference/desktop/settings/snapshot-key/) while another window is in front, this line says that the shot was not taken and why.

**The summary** under it counts the shots, and shows "reading…" while a shot is still being read.

**The buttons** are **Next page**, **Cancel** and **Done — review & push**. With no box read yet, the last one reads **Done (nothing to push)**.

## What you can do here

- **Take shots.** Hover a box tile and tap the snapshot key, or hold still in the dwell [scan mode](/reference/desktop/settings/scan-mode/). A shutter click means the shot was taken, a ping that a box was read, a buzz that nothing was.
- **Turn a page** after scrolling the warehouse: **Next page**, or the [page key](/reference/desktop/settings/page-key/). The list shows "— page 2 —". Never hover the same tile on two pages; it would be counted twice.
- **Finish.** **Done**, or the chord again, ends the collection and opens the [Confirm: boxes](/reference/desktop/windows/confirm-boxes/) window.
- **Give up.** **Cancel**, or closing the window, discards the shots. Nothing is written.

A collection with no shot for five minutes ends by itself. What was collected goes to the review, and a tray note says so.

The window remembers its size and position. It does not appear in the **hold** scan mode.

## Related guides

- [Scan your boxes](/guides/storage/scan-your-boxes/)
