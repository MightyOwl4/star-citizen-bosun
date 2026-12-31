---
title: "Confirm: boxes"
description: "Reviewing a box scan, tile by tile."
sidebar:
  order: 3
---

Reviewing a box scan, tile by tile.

## What this screen is for

When you end a box collection, Bosun reads all the shots together and shows the result here. You check it against what your account holds at that place, correct what was misread, and press **Confirm**. Nothing is written before that.

## The parts of the screen

**Location.** The kiosk does not name where it is, so the window does. With the logbook on, the place comes from it ("from the logbook"). Otherwise the last place you confirmed is filled in amber, "last used — check it is where you are". With no place, the field is red and **Confirm** is greyed until you pick one from the list.

![The box scan review window: Location, one bold row per material and quality with before, scanned and difference, its boxes underneath, and the list of inventory the scan did not show](../../../../../assets/screenshots/desktop-box-scan-review.png)

**The table** has one bold row per material and quality that was scanned:

- **Before** is what your account holds there, **Scanned** is what the scan found, **Δ** is the difference. Without a connection, Before and Δ read "?".
- Open a row to see its boxes: **Boxes / count**, **Capacity** and **Fill**.
- **Amber** is an unsure read, or a number of hovered boxes that does not match the kiosk's tiles ("3 of 4 tiles of q874 hovered"). **Red** cannot be sent; fix it.

**Delete inventory not in the scan.** Below the table: the qualities of the scanned materials that your account holds at this place and the kiosk did not show. The tick box is off until you tick it. The qualities under it start ticked, so one click takes them all, and you can untick single ones.

## What you can do here

- **Edit a box.** Double-click a cell: material, quality, count, capacity or fill. After a change of material or quality the rows regroup.
- **Use the other reading.** Right-click a cell, **Use other reading: …**, or Ctrl+Space.
- **Drop a box** that should not be there, such as a tile read twice: select it and press Del, or right-click, **Drop this box from the scan**.
- **Pick another location.** Before, Δ and the list below are fetched again for that place.
- **Check again.** Asks what your account holds at this place once more and compares the scan against it, keeping your edits, dropped boxes and ticks. Use it when you changed your inventory after the scan was read, for example by collecting an order you had forgotten: Before, Δ and the list below follow, and you do not have to scan again. If the question cannot be asked, the review stays as it was and the line beside Location says why.
- **Confirm**, or Ctrl+Enter, replaces exactly the scanned material and quality pairs at that place and deletes the ticked ones. Everything else there stays. A tray note reads "Bosun — boxes replaced".
- **Cancel** writes nothing.

A scan only speaks for the materials it saw: scanning iron says nothing about the rest of what you hold there. How a quantity relates to its boxes afterwards is explained under [box states](/reference/concepts/box-states/).

## Related guides

- [Scan your boxes](/guides/storage/scan-your-boxes/)
- [Record what you hold](/guides/storage/record-what-you-hold/)
