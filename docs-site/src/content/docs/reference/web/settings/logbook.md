---
title: "Logbook"
description: "What the logbook keeps, and deleting it."
sidebar:
  order: 6
---

This tab says what the desktop app sends to your account for the logbook, shows how much is kept, and lets you delete it. It is read-only apart from that one button. The logbook is turned on and off in the desktop app, not here.

![The Logbook tab of Settings: what is sent and what is kept in the account](../../../../../assets/screenshots/logbook-settings.png)

## Where to find it

Account menu → **Settings** → **Logbook**. To read the logbook itself, use the [Logbook screen](/reference/web/screens/logbook/).

## What the tab says

- **What is sent:** location changes, your balance when it changes, ships boarded and called, items and cargo moved, purchases, sales, commodity trades, ore sold at a refinery, aUEC you sent or received, when the game was started and closed, and when you entered and left the universe.
- **Never sent:** anything about other players, with two exceptions: the other side of an aUEC transfer, and the owner of a ship you board. Not the log itself, not what you type into a kiosk, not your health, position or flight data.
- **Who sees it:** you. It is not part of any lens, organisation, share link or AI connection.
- **What Bosun does with it:** a commodity trade it saw, or aUEC moving between you and another player, is offered to you as a pending action: a trade form with what is known filled in. Nothing is added to your trade log or taken from Materials until you save it. A trade you save from a transfer keeps the other player's in-game name in your trade log, where it stays after the logbook's 90 days.
- **Your days:** a session, and the balance read during it, counts for the day it started in your time zone. [Settings → Account](/reference/web/settings/account/) shows the zone.
- **How long:** Bosun keeps 90 days of history. The desktop app keeps its own copy on your machine until you clear it there.

## What is kept

- **Location**, **Balance** and **Ship**: the latest the desktop app read, with the time. Balance shows a dash when the game's telemetry is not enabled or has not been read yet.
- **Kept in your account**: a count per kind of event, such as "Location changes" or "Shop purchases". Kinds with nothing kept are not listed.

Before the desktop app has sent anything, the tab says "Nothing here yet".

## Delete logbook…

Press **Delete logbook…**, then **Delete it**; **Keep** backs out. This deletes the history and the current location and balance from your account. The desktop app's own copy is not touched, and it will send new events unless you turn the logbook off there. See [Logbook on and off](/reference/desktop/settings/logbook-on-off/) and [Clear local logbook](/reference/desktop/settings/clear-local-logbook/).

## Related guides

- [Turn on the logbook and telemetry](/guides/setup/turn-on-the-logbook/)
- [Read your logbook](/guides/logbook/read-your-logbook/)
- [Switch the logbook off, or delete it](/guides/logbook/delete-your-logbook/)
