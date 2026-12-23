---
title: "Confirm: refinery order"
description: "Checking what was read before it is saved."
sidebar:
  order: 2
---

Checking what was read before it is saved.

## What this screen is for

After a refinery capture Bosun shows what it read and waits for you. You are the last check: nothing goes to your account until you press **OK**. The window stays on top of the game, and a ping tells you it is up.

## The parts of the screen

**Station.** The refinery the orders belong to, with a list to pick from. With the logbook on, the place comes from it and the note reads "from the logbook"; if the screen read another name, the note says so. "⚠ unresolved — pick the station" means Bosun could not tell, and you must choose.

![The refinery confirm window on top of the game's refinery screen: the station, and one row per yield with its order, material, quality and yield; three yields of order 3 are amber, read with low confidence, and can be compared with the game screen behind](../../../../../assets/screenshots/desktop-refinery-capture.png)

**The line below** says who read the capture: the built-in reading alone, or together with the [vision helper](/reference/desktop/settings/vision-helper/).

**The table** has one row per material of each work order, with the columns **Order**, **Material**, **Quality** and **Yield cSCU**. A line marks where each order starts.

- **Amber** is a read Bosun is not sure of. Check it.
- **Red** is a value that cannot be right, or an order number that is missing. Fix it before OK.
- Hover a cell to see who read it. Hover a yield to see the sum behind it: what is still to do plus what is done must equal the yield.

**Confirm all**, **OK** and **Cancel** are at the bottom.

## What you can do here

- **Correct a cell.** Select it and press Enter, or double-click, then type. An edited cell loses its amber. Opening a cell and closing it with Enter, unchanged, also marks it as checked; Esc leaves it amber.
- **Use the other reading.** Where the two readers disagreed, right-click the cell and choose **Use other reading: …**, or press Ctrl+Space.
- **Confirm all** marks every amber cell as checked in one click. Red cells stay red.
- **Fill in an order number** when you see "⚠ order number unreadable". An order without a number is skipped when you send.
- **OK**, or Ctrl+Enter, sends the orders to your account. A tray note says how many orders and yield rows went. If sending fails, the window stays open and says why, so you can try again.
- **Cancel** sends nothing. The scan log notes the capture as dismissed.

A quality must be one the material can have from a refinery; Bosun names the nearest valid value when it is not. Capturing the same order again does not double it: scroll the terminal, capture again, and the new read joins what is already there.

The window remembers the size and position you leave it in.

## Related guides

- [Scan a refinery screen](/guides/storage/scan-a-refinery-screen/)
- [Collect a refinery order](/guides/storage/collect-a-refinery-order/)
- [Quality](/reference/concepts/quality/)
