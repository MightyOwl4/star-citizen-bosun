---
title: "Page key"
description: "The key that tells Bosun you scrolled the warehouse."
sidebar:
  order: 5
---

The key that tells Bosun you scrolled the warehouse.

## What it does

A warehouse with more boxes than fit on the screen is scanned in pages. Scroll the kiosk, tap the page key, and go on hovering. Bosun reads the grid of tiles afresh, adds its tiles to the total, and the [collecting window](/reference/desktop/windows/collect-window/) shows a line such as "— page 2 —". The **Next page** button in that window does the same.

Bosun does not know how far you scrolled. Never hover the same tile on two pages: it would be counted twice.

## Default

`rshift`, the right Shift key.

## Where to find it

Settings window, tab **Scanning**, group **Box scan**, list **Page key**. The list offers the same key names as the [snapshot key](/reference/desktop/settings/snapshot-key/), and `none`.

## When to change it

Change it when Right Shift is awkward to reach or does something in the game you do not want. With `none` you turn pages with the **Next page** button only. It must differ from the snapshot key. The change takes effect when Bosun starts again.

## Related guides

- [Scan your boxes](/guides/storage/scan-your-boxes/)
