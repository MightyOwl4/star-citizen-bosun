---
title: "Game log"
description: "Which Game.log Bosun follows."
sidebar:
  order: 17
---

Which Game.log Bosun follows.

## What it does

The game writes a file named `Game.log` while it runs. With the [logbook on](/reference/desktop/settings/logbook-on-off/), Bosun follows that file and takes the logbook's events from it. It only reads the file; it never changes it. A line is looked at only as far as its type, and a type that is not on the logbook's list is not read further.

This field tells Bosun where the file is when it cannot find it by itself.

## Default

Empty: Bosun finds the file. It looks on every drive in the usual install folders, `Roberts Space Industries\StarCitizen` and `Program Files\Roberts Space Industries\StarCitizen`, and follows the `Game.log` that was written to most recently.

## Where to find it

Settings window, group **Logbook**, field **Game log**. The **Now** lines below it show which file is followed and when the last event came from it.

## When to change it

Fill it in when the game is installed somewhere else and the **Now** line reads "Log: not followed". Give the folder that holds `Game.log` (for the live game, the `LIVE` folder of your install), or the file itself. Bosun refuses a path that does not exist.

Press **Save**. The change takes effect when Bosun starts again.

Only the live universe is recorded. When the game you run is a test universe (PTU), the **Now** lines say so and nothing of that session is kept.

## Related guides

- [Turn on the logbook](/guides/setup/turn-on-the-logbook/)
- [Troubleshooting](/help/troubleshooting/)
