# 060 — Play sessions, the player's day, Playtime

Status: shipped in web 0.27.0 and desktop 0.5.3 (2026-12-14). Scope: shared (desktop, database, web).

## What and why

The Logbook section (059) cuts days at midnight UTC and cannot say
how long anyone played: nothing marked the game starting or closing.
The game's log does — every launch starts a new log file whose first
lines are stamped, and a clean exit writes a quit line. This feature
reads those two moments, and uses them to give a player days that are
theirs and a Playtime tab.

## A session

- **Started**: the log's "Log started on …" line. One per launch.
- **Ended**: the quit line of a clean exit. Where the desktop app can
  see that a log ended without one (an imported old log, or the live
  log being replaced by a new one), it sends the end at the log's last
  line.
- **Fallback, in the summaries**: the next session's start cuts the
  previous one. A session with no end is taken to have ended at the
  last logbook event before the next start (or the last event so far,
  for the one still running).
- A session is the game running — menus and idling included.

It is a new kind on the logbook's closed list (`session`), in the
"location and balance" switch. The consent text grows by one line —
"when the game was started and closed" — and a player who agreed to
the shorter list is asked again; until they answer nothing is read.
Past sessions come in through "import past sessions", which re-reads
the old logs once for this.

## The player's day

- Bosun keeps the browser's time zone in the account's settings: set
  at sign-in, and on the first visit when it is not set yet. The
  desktop app does not send one — it has no need to, and a zone
  taken from the machine without asking would be sneaky.
- A session belongs, whole, to the day it **started** in that time
  zone. A night that runs past midnight is one day.
- A balance reading belongs to the day of the session it was read in.
  A reading outside any known session (older history, or an app that
  does not send sessions yet) belongs to its own local date.
- No time zone saved: UTC, as before.
- Changing time zone re-reads all history in the new zone.

## Playtime (a seventh Logbook tab)

- Top figures like the Wealth monitor's.
- A bar per day: hours played, 7 / 30 / 90 days at a time.
- A summary of the past 7, 30 and 90 days: hours, sessions, days
  played, average per day played, longest session.
- No session yet: says the desktop app (0.5.3 or later) records them,
  and that past sessions can be imported.

## Privacy

- New data: when the game was started and closed. Owner-only like the
  rest of the logbook; 90 days; deleted with it.
- New setting: the time zone name (e.g. "Europe/Sofia"), from the
  browser, in the account's own settings; shown in Settings.
- Privacy page, Settings → Logbook, the Capture page and the desktop
  consent text say both.

## Out of scope

- Time aboard a ship or at a place (now possible; a later step).
- A session per candle. Days stay the unit.
