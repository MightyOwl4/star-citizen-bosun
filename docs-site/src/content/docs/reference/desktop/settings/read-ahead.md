---
title: "Read ahead while collecting"
description: "Whether the vision helper reads your shots while you are still taking them."
sidebar:
  order: 25
---

Whether the vision helper reads your shots while you are still taking them.

## What it does

A box scan is read twice: at once by the built-in reading, so that the [collecting window](/reference/desktop/windows/collect-window/) can say what it saw, and by the [vision helper](/reference/desktop/settings/vision-helper/), which checks every box.

With this setting on, the helper does not wait for **Done**. It reads a shot two seconds after its result showed in the collecting window, on the assumption that you have moved on to the next tile. When you press Done, most of its work is finished and the review opens sooner.

- A shot you take again within those two seconds is not read; the new one is.
- A shot you take again later is read again, and the earlier answer is dropped.
- A shot that was read only in part goes to the front of the helper's queue, so the missing value appears on its line while you are still at the kiosk.

The review you get is the same as with the setting off. Only the moment of the work changes.

While the helper is reading you hear its hum, the one with the slow sonar sweep. It pauses for the shutter and the ping and stops when the helper has caught up.

The setting does nothing without the vision helper. If the helper stops answering during a scan, the collecting window says so and the scan goes on with the built-in reading alone.

## Default

On.

## Where to find it

Settings window, tab **Scanning**, group **Box scan**, tick box **Read ahead while collecting**.

## When to change it

Switch it off if the game stutters while you collect boxes: the helper then uses the graphics card only after Done, as it did before. The change takes effect when Bosun starts again.

## Related guides

- [Scan your boxes](/guides/storage/scan-your-boxes/)
