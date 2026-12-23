---
title: "Logbook"
description: "Your balance, playtime, ships, places, ore and earnings, and the events behind them."
sidebar:
  order: 14
---

The Logbook adds up what the desktop app has read from the game's own log and local telemetry, with your consent. It is yours alone: it is not part of any lens, organisation, share link or AI connection.

## What this screen is for

Seeing your balance over time, how long you played, and which ships, places, ores and goods come up most. Nothing on this screen changes anything. Turning the logbook on or off happens in the desktop app; deleting it is in [Settings → Logbook](/reference/web/settings/logbook/).

## Where to find it

Account menu → **Logbook**. Once the desktop app has sent something, a chip in the top bar shows your last known place and balance; it opens the Logbook too.

If the logbook is not on, the page says "The logbook is not on." and points to the desktop app.

## The parts of the screen

Seven tabs:

- **Wealth monitor**: your balance as one candle per day, with **Now**, the change, **Highest** and **Lowest**, and a table by day (**Opened**, **Low**, **High**, **Closed**, **Change**). Choose **7 d**, **30 d** or **90 d**. A dot under a candle marks an estimate: before the first reading, the balance is worked back from what the logbook saw move. Mission payouts, fees and fines are not in the log, so an estimate drifts the further back it goes.
- **Playtime**: how long you were in the universe, one bar per day, with sessions, days played and the longest session. **7 d**, **30 d** or **90 d**.
- **Most loved ship**: ships by how many times you boarded them, over the **Last 30 days** or the **Last 90 days**. It counts boardings, not hours. A ride in someone else's ship counts too.
- **Home sweet home**: places by how many times you arrived there, over the **Last 30 days** or the **Last 90 days**. Arrivals, not hours.
- **Most mined ore**: refined SCU per material, from the refinery orders Bosun holds. Ore sold raw does not show. **Last 90 days** or **All time**.
- **Top earners**: aUEC earned per item from the sales in your trade log, beside what buying the same item cost. This is revenue, not profit. **Last 90 days** or **All time**.
- **Raw data**: every event, newest first, a page at a time. Filter by **kind** (default **All events**) and a date range. Columns: **When (UTC)**, **Kind**, **What**.

![The Wealth monitor on 30 days: tiles for the balance now, the change, the highest and the lowest, the candle chart with dots under estimated days, and the table by day](../../../../../assets/screenshots/logbook-wealth.png)

![The Playtime tab on 30 days: totals for 7, 30 and 90 days, the longest session, a bar per day, and the tables by period and by day](../../../../../assets/screenshots/logbook-playtime.png)

![Most loved ship: a ring chart of boardings per ship and the table with the share, rides in someone else's ship and the last boarding](../../../../../assets/screenshots/logbook-ships.png)

![Most mined ore: a ring chart of refined SCU per material and the table behind it](../../../../../assets/screenshots/logbook-mined.png)

![Top earners: a ring chart of aUEC earned per item, sets and bundle prices as their own rows, and the table with sold, earned, bought, spent and net](../../../../../assets/screenshots/logbook-earners.png)

A session, and the balance read during it, counts for the day it started in your time zone, shown in [Settings → Account](/reference/web/settings/account/).

Bosun keeps 90 days of logbook history. Refinery orders and the trade log are kept apart from it, which is why two tabs offer **All time**.

## Related guides

- [Turn on the logbook and telemetry](/guides/setup/turn-on-the-logbook/)
- [Read your logbook](/guides/logbook/read-your-logbook/)
- [Switch the logbook off, or delete it](/guides/logbook/delete-your-logbook/)
