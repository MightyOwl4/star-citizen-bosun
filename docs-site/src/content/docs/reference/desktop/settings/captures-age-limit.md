---
title: "Captures' age limit"
description: "After how many days a screenshot is deleted."
sidebar:
  order: 7
---

After how many days a screenshot is deleted.

## What it does

A capture older than this many days is deleted from `%USERPROFILE%\.bosun\captures`, whatever the [number kept](/reference/desktop/settings/captures-kept/) says. Bosun checks when it starts and with every new capture, so old screenshots also go when you have stopped scanning.

A frame of the game can show other players' names and chat. The limit is there so that none lies on your disk for good.

## Default

**30 days**. At `0` the field reads "no age limit" and only the number kept decides.

## Where to find it

Settings window, tab **Scanning**, group **Captures**, field **…and none older than**.

## When to change it

Shorten it if you want screenshots gone sooner. Set it to `0` if you keep captures on purpose, for example as examples of misreads.

If Bosun starts and finds captures that are already older than the limit, it asks before it deletes any: **Delete the old ones**, **Keep all, no age limit** (this sets the limit to none) or **Ask me later**. A change you make in Settings takes effect when Bosun starts again.

## Related guides

- [What Bosun reads](/privacy/what-bosun-reads/)
- [Your data](/privacy/your-data/)
