---
title: "Extended evidence"
description: "Extra detail kept with a box scan, for hunting a misread."
sidebar:
  order: 9
---

Extra detail kept with a box scan, for hunting a misread.

## What it does

A box scan normally keeps its sharpest frame, one small picture of each box's tooltip, and what was read. With this option on it keeps more:

- a note for every shot: where the cursor was, which page, and the raw text that was read;
- a picture of the area Bosun searched for every shot that read no tooltip, or read only part of one;
- the frames of a collection that ended with no box at all.

All of it goes into the captures folder, `%USERPROFILE%\.bosun\captures`, under the same limits as every other capture. It stays on your machine unless you choose to share it.

## Default

Off.

## Where to find it

Settings window, tab **Scanning**, group **Captures**, tick box **Extended box-scan evidence**.

## When to change it

Turn it on when the box scan keeps missing or misreading boxes and you want to show the problem on the [Discord](https://discord.gg/T8fceZxsze). The extra pictures show what Bosun saw at the moment it failed. Turn it off again afterwards; it takes disk space and nobody needs it in normal use. The change takes effect when Bosun starts again.

## Related guides

- [Scan your boxes](/guides/storage/scan-your-boxes/)
- [Troubleshooting](/help/troubleshooting/)
