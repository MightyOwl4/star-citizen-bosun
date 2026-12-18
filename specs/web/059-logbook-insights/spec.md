# 059 — Logbook section (insights)

Status: shipped in web 0.26.0 (2026-12-14). Scope: web, with one migration.

## What and why

The logbook (056) and the two older logs — refinery orders and the
trade log — already hold a player's history. Until now the only place
to look at the logbook was a plain event list inside Settings. This
gives it its own section: a few light-hearted summaries of what the
account already holds, and the event list with filters.

No new data is collected. Nothing here needs a new consent, a new
event kind or a desktop release.

## The section

- **Logbook** is an entry in the account menu and a standalone screen
  with tabs, like Settings: `/logbook/<tab>`. The header chip opens it.
- Settings → Logbook keeps what Settings is for: what is sent, the
  current state, the counts per kind, and deleting it. The event list
  leaves Settings; a line there points to the new section.

### Tabs

1. **Wealth monitor** — the aUEC balance as daily candles (opening
   = the previous close, low, high, closing; a dashed line across
   days not played), 7, 30 or 90 days at a time. The balance comes from the game's telemetry only, so the graph
   starts the day telemetry was first read; imported past sessions
   carry no balance.
   The shorter views draw finer candles (owner, 2026-12-18: seven
   daily candles are underwhelming): an hour each on 7 days, six
   hours on 30; 90 days stays daily. A finer candle is a stretch of
   the player's CLOCK (buckets from local midnight), not of the
   session's day — an hour is an hour — and the x axis is marked at
   midnights. The estimate (061) is drawn the same way, dot and all.
   The table under the chart stays by day.
2. **Most loved ship** — ships by how many times they were boarded: a
   pie of the top ships (the rest as "Other") and a table of all of
   them. A ride in someone else's ship counts; the owner is not shown.
3. **Home sweet home** — places by how many times you arrived there,
   same shape.
4. **Most mined ore** — refined SCU per material across all qualities,
   from the refinery orders Bosun holds. It is what the refineries
   produced: ore sold raw never appears.
5. **Top earners** — aUEC earned per item from the trade log's sales,
   with what was spent buying the same item beside it. It is revenue,
   not profit: mined material has no cost in the trade log.
6. **Raw data** — the event list, newest first, with a kind filter, a
   date range and pages.

Tabs 4 and 5 have a period switch: the last 90 days (the default, to
match the logbook tabs) or all time.

### Counts, not time

Ships and places are ranked by **count** (boardings, arrivals). Time
aboard or at a place cannot be measured from what is held: nothing
marks the game closing, and long quiet stretches (a mining run) write
no events. Time would need a session started/ended event from the
desktop app — a separate feature with its own consent step.

### When there is nothing to show

- No logbook at all (nothing was ever sent): tabs 1–3 and 6 say the
  logbook starts in the desktop app, with links to Settings → Logbook
  and the Capture page.
- A logbook without any balance: the Wealth monitor says the game's
  telemetry has not been read, and that the desktop app's Settings
  shows whether it is on and can set it.
- Tabs 4 and 5 work without the logbook; with no orders or sales they
  say so.

## Privacy

Unchanged from 056: owner-only, in no lens, organisation, share link
or AI connection. The summaries are computed for the signed-in player
from their own rows. Ship owners and transfer counterparties appear
only in Raw data, as they did in Settings.

## Out of scope

- Time-based figures (see above).
- Rebuilding a balance history from trades: refuel, claims, refinery
  fees, crafting and mission pay move the balance with no log line.
- Text search in Raw data.
