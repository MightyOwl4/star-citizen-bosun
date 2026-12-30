---
title: "Captures kept"
description: "How many screenshots stay on your machine."
sidebar:
  order: 6
---

How many screenshots stay on your machine.

## What it does

Every screen Bosun captures is kept on your machine, in `%USERPROFILE%\.bosun\captures`, together with what was read from it and what you confirmed. It is your evidence when a read goes wrong. The captures stay on your machine; they are not sent to your account.

This option is the most Bosun keeps. When a new capture would go over the number, the oldest ones are deleted. The same check runs each time Bosun starts. The [age limit](/reference/desktop/settings/captures-age-limit/) applies as well: a capture goes when either limit says so.

## Default

The last **200** captures. `0` keeps none.

## Where to find it

Settings window, tab **Scanning**, group **Captures**, field **Keep the last**. The line below it shows how many captures are in the folder now. The main window shows the limit in use.

## When to change it

Lower it to save disk space, or set it to `0` if you want no screenshots kept at all. A frame of the game can show other players' names and chat, which is why none is kept for good. Raise it if you are collecting examples of a misread to bring to the [Discord](https://discord.gg/T8fceZxsze). The change takes effect when Bosun starts again. To remove what is there now, use [Delete captures](/reference/desktop/settings/delete-captures/).

## Related guides

- [Scan a refinery screen](/guides/storage/scan-a-refinery-screen/)
- [What Bosun reads](/privacy/what-bosun-reads/)
