---
title: "Helper timeout"
description: "How long Bosun waits for the helper."
sidebar:
  order: 13
---

How long Bosun waits for the helper.

## What it does

This is the longest Bosun waits for the [vision helper](/reference/desktop/settings/vision-helper/) to answer one read. If the model has not answered by then, Bosun stops waiting and goes on with its own reading for that capture. You still get the confirm window; the cells are only checked by one reader.

## Default

**30 s**. The field takes 1 to 600 seconds.

## Where to find it

Settings window, tab **Scanning**, group **Vision helper**, field **Timeout per read**.

## When to change it

Raise it when the model runs from system memory on the processor and not on the graphics card. A read can then take a minute or more; 180 seconds is a reasonable value. With the default, such a slow model never gets its answer in.

On a graphics card that holds the model, a capture is read in a few seconds and the default is enough. If the helper is slow there, the "vision helper:" line of the main window says "SLOW" and suggests checking the video memory.

The change takes effect when Bosun starts again.

## Related guides

- [Vision helper](/reference/desktop/settings/vision-helper/)
- [Troubleshooting](/help/troubleshooting/)
