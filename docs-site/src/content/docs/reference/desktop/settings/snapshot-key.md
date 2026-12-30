---
title: "Snapshot key"
description: "The key that takes one shot while collecting."
sidebar:
  order: 4
---

The key that takes one shot while collecting.

## What it does

While a box scan is collecting, a tap of this key takes one screenshot at once, wherever the cursor is. A shutter click says the shot was taken, a ping that a box was read from it, a buzz that nothing was read.

The key only counts while a collection is running and the game is the window in front. Tap it with another window in front and nothing is taken; the [collecting window](/reference/desktop/windows/collect-window/) says "Not taken — Star Citizen is not the window in front. Click into the game and try again." A key combination with the Windows key, such as Win+Shift+S, never counts.

Bosun only reads whether the key is down. The key press still reaches the game as usual, and Bosun sends no input of its own.

## Default

`lshift`, the left Shift key.

## Where to find it

Settings window, tab **Scanning**, group **Box scan**, list **Snapshot key**. The list offers `none`, `lshift`, `rshift`, `lctrl`, `rctrl`, `lalt`, `ralt`, `space`, `capslock` and `tab`.

## When to change it

Change it when Left Shift does something at the kiosk that you do not want. Choose `none` only in the **dwell** [scan mode](/reference/desktop/settings/scan-mode/); in **snap** mode the key is the only way to take a shot. It must differ from the [page key](/reference/desktop/settings/page-key/). The change takes effect when Bosun starts again.

## Related guides

- [Scan your boxes](/guides/storage/scan-your-boxes/)
