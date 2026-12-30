---
title: "OCR priority"
description: "Whether a read or the game goes first while Bosun reads a screenshot."
sidebar:
  order: 24
---

Whether a read or the game goes first while Bosun reads a screenshot.

## What it does

Reading a screenshot is a short burst of work for the processor, and the game wants the same processor. This setting tells Windows which of the two goes first during that burst.

- **low — the game goes first.** The read takes what the game leaves. On a busy machine a read takes longer, and Bosun's hotkeys may answer late while one runs.
- **normal.** Bosun and the game stand level, and Windows shares the processor between them.
- **high — the read goes first.** The result arrives sooner. The game can lose a few frames while the read runs.

The setting holds only while a screenshot is being read: a refinery read, or each shot of a box scan. Between reads Bosun runs at normal priority whatever is chosen here. **high** is Windows' "above normal" level, not its "high" level, which can make the mouse and keyboard stutter.

It changes the priority of Bosun's own program and nothing else. The game is not touched. The [vision helper](/reference/desktop/settings/vision-helper/) is a program of its own and is not covered by it.

## Default

**normal**.

## Where to find it

Settings window, tab **Scanning**, group **Reading**, list **OCR priority**.

## When to change it

Choose **high** if you wait for a scan to confirm before you do anything else in the game, and reads feel slow while the game is busy. Choose **low** if you keep playing while Bosun reads and would rather keep every frame. If the machine has no processor time to spare, **high** makes the game stutter during a read: go back to **normal**. The change takes effect when Bosun starts again.

## Related guides

- [Scan your boxes](/guides/storage/scan-your-boxes/)
