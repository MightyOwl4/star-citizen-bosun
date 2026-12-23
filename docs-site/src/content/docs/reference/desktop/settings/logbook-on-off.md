---
title: "Logbook on and off"
description: "The one question, and how to change the answer."
sidebar:
  order: 15
---

The one question, and how to change the answer.

## What it does

With the logbook on, Bosun reads two things the game itself puts out, the game's log file and its local telemetry stream, and keeps a logbook from them in your Bosun account. With it off, neither is opened and nothing is read.

Bosun asks once, in a window titled "Bosun — keep a logbook?", the first time it starts. Only **Agree** turns the logbook on. **No**, Escape and closing the window all mean No. After **Agree** a second question offers to [import past sessions](/reference/desktop/settings/import-past-sessions/).

**Sent to your account**

- location changes (arriving at and leaving stations, cities, outposts)
- your aUEC balance when it changes
- boarding and leaving a ship; calling and storing your ships
- items moved in or out of an inventory; cargo taken down a freight elevator
- purchases and sales at shops, commodity trades, ore sold at a refinery
- aUEC you sent or received
- when the game was started and closed, and when you entered and left the universe

**Never sent**

- anything about other players, with two exceptions: the other side of an aUEC transfer, and the owner of a ship you board
- the log file or the telemetry stream themselves; only the events above
- what you type into a kiosk's search box; your health, position or flight data
- your own handle or account ids

Your account keeps 90 days. Your machine keeps everything until you [clear it](/reference/desktop/settings/clear-local-logbook/). Play on the test universe (PTU) is not recorded.

## Default

Off. Without an answer nothing is read.

## Where to find it

Settings window, group **Logbook**, first line. It reads "Off — nothing is read." with the button **Turn on…**, or "On — Bosun reads the game's log and telemetry and keeps your logbook." with the button **Turn off**.

## When to change it

**Turn off** acts at once: Bosun stops reading and sends nothing more. What is already in your account stays until you delete it on the website. **Turn on…** shows the question again and, after **Agree**, the logbook starts with the next start of Bosun.

When a new version adds something to the list of what is sent, Bosun asks again, and reads nothing until you answer.

## Related guides

- [Turn on the logbook](/guides/setup/turn-on-the-logbook/)
- [Delete your logbook](/guides/logbook/delete-your-logbook/)
- [What Bosun reads](/privacy/what-bosun-reads/)
