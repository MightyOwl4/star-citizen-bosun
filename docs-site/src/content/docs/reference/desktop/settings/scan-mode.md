---
title: "Scan mode"
description: "Snap, dwell or hold: how a box scan takes its shots."
sidebar:
  order: 3
---

Snap, dwell or hold: how a box scan takes its shots.

## What it does

A box scan reads the tooltip the game shows when you hover a box tile at a freight kiosk. The scan mode decides when Bosun takes the screenshot of that tooltip.

- **snap — a shot per tap of the snapshot key.** Hover a tile, tap the [snapshot key](/reference/desktop/settings/snapshot-key/). Nothing is taken unless you tap.
- **dwell — also a shot when the cursor rests on a tile.** Hover a tile and hold the mouse still for a moment; Bosun takes the shot by itself. The snapshot key still works.
- **hold — a burst while the chord is held.** Hold the [box-scan chord](/reference/desktop/settings/box-scan-chord/) and move the cursor over the tiles; Bosun takes several frames a second until you let go. There is no collecting window and no per-box feedback in this mode.

In snap and dwell a shot that reads no tooltip is taken again by itself while the cursor stays where it is. In every mode a shot is taken only while the game is the window in front, and Bosun only looks at where the cursor is and whether a key is down. It sends nothing to the game.

## Default

**snap**.

## Where to find it

Settings window, tab **Scanning**, group **Box scan**, list **Scan mode**.

## When to change it

Choose **dwell** if you would rather not tap a key for every box. Stay with **snap** if dwell takes shots you did not mean while you read the screen. **hold** is the earliest way of scanning, kept for players who prefer it. The change takes effect when Bosun starts again.

## Related guides

- [Scan your boxes](/guides/storage/scan-your-boxes/)
