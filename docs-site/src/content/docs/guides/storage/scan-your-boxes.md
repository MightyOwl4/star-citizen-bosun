---
title: "Scan your boxes"
description: "Read the boxes in a freight elevator or warehouse, tile by tile."
sidebar:
  order: 3
---

Read the boxes in a freight elevator or warehouse, tile by tile.

The box scan is experimental. Bring what it gets wrong to the
[Discord](https://discord.gg/T8fceZxsze).

## Before you start

- The desktop app is running and signed in; see
  [Install the desktop app](/guides/setup/install-the-desktop-app/).
- In the game, open the freight kiosk and stand square to it. A skewed
  screen is not read. Filter the kiosk to ore if you like.
- Star Citizen must be the window in front, or no shot is taken.

Each shot is a screenshot, taken where Windows says the cursor is.
Nothing is sent to the game.

## 1. Start collecting

Press **Ctrl+Alt+Z**, the default
[box-scan chord](/reference/desktop/settings/box-scan-chord/), or press
**Collect boxes** in the app's window. The small
[collecting window](/reference/desktop/windows/collect-window/) opens. It
stays on top and does not take the keyboard from the game.

## 2. Hover and snap

Hover a box tile so the game shows its tooltip, then tap **Left Shift**,
the default [snapshot key](/reference/desktop/settings/snapshot-key/).

![The collecting window after fourteen shots: one line per box read, one red line for a shot that caught half a tooltip, and the tile counts per quality at the bottom](../../../../assets/screenshots/desktop-collecting-boxes.png)

- A shutter click means the shot was taken.
- A ping means the tooltip was read. The box appears as a line in the
  window, for example `IRON · q970 · 1 SCU · full`.
- A buzz means no tooltip was read. Hover the tile again.

A shot that was read only in part, or not at all, stays in the list as
a red line that says what is missing.

- With the built-in reading alone, take the shot again. The picture of
  some materials behind the tooltip can confuse the reader, so move the
  pointer a little on the tile first.
- With the [vision helper](/reference/desktop/settings/vision-helper/)
  on, the line is amber, not red: the helper reads the same picture a
  moment later and usually fills in the value. You can go on to the
  next tile. Take the shot again only if the line turns red.

Go on to the next tile. The window counts the tiles you hovered against
the labels on the grid, for example `q874: 1 of 4 tiles`.

If you would sooner not press a key for every box, the
[scan mode](/reference/desktop/settings/scan-mode/) **dwell** also takes
a shot when the cursor rests on a tile.

## 3. Scroll and carry on

A warehouse taller than the screen is scanned in pages. Scroll the
kiosk, then tap **Right Shift** (the default
[page key](/reference/desktop/settings/page-key/)) or press **Next page**
in the window, and hover on.

Never hover the same tile on two pages. Bosun cannot see how far you
scrolled, and counts that box twice.

## 4. Review and save

Press the chord again, or **Done — review & push**. The
[review window](/reference/desktop/windows/confirm-boxes/) opens.
**Cancel** in the collecting window discards the shots.

![The box scan review window: Location, one bold row per material and quality with before, scanned and difference, its boxes underneath, and the list of inventory the scan did not show](../../../../assets/screenshots/desktop-box-scan-review.png)

1. Check the **Location**. The kiosk does not name it. An amber location
   is the one you used last; **Confirm** waits until a location is
   picked.
2. Check the rows: one per material and quality, with **Before** (what
   Bosun holds there), **Scanned** and the difference. Expand a row to
   see its boxes. Double-click a box cell to edit it; Del drops a box
   from the scan.
3. Look at **Delete inventory not in the scan**. It lists qualities of
   the scanned ores that Bosun holds at this place and the kiosk did not
   show. Ticked rows are deleted. Untick what you want to keep.
4. Press **Confirm**.

Confirm replaces exactly the scanned material-and-quality pairs at that
place and deletes the ticked ones. Everything else there stays.
**Cancel** writes nothing.

## What next

- On the website the scanned holdings now carry their boxes; see
  [box states](/reference/concepts/box-states/) for what exact, partial
  and over mean.
- The change is listed under Storage → History as *scanned*; see
  [History](/reference/web/screens/history/).
