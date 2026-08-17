# Feature 019 — Location picker with recents

**Scope:** web · **Status:** implemented · **Created:** 2026-08-16

## Why

Every location pick in Bosun (12 sites: bulk add, trade buy/sell,
transits, craft dialogs, patch roll, filters) is a bare autocomplete
that shows nothing until you type, and knows nothing about habit. A
player parks in the same two or three places for a whole patch
(user report: Everus Harbor, Ruin Station, MIC-L5), yet picking
MIC-L5 means typing "L5" and still wading through four stations —
every single time, in every dialog.

Preselecting the last location was considered and rejected: an
unnoticed wrong default gets *saved* (unforced errors). The user's
call: **explicit selection always, but make it the fastest thing on
the screen.**

## What

- The dropdown opens on click/focus with an empty query — no typing
  required. Content: the recent locations first (most recently used
  on top), a separator, then the full location pool alphabetically.
- **Recents** = the last 5 picked locations, stored as user data
  (synced preference `recentLocations`, CSV of uuids, MRU order).
  Every explicit pick in any location picker records it.
- While typing, recents that match the query stay pinned above the
  other matches (same separator) — "L5" puts the habitual MIC-L5
  first even though four stations match.
- Never preselect. The chip/clear interaction stays as-is.

## Ubiquitous language

- **Recents** — the up-to-5 most recently picked locations, per user,
  shared by every location picker site-wide.

## Decisions

- One shared `LocationPicker` component replaces the 12 hand-rolled
  copies (2 of which were byte-identical private helpers). It owns
  the query state and the picked-chip, and records recents on pick.
- Recents are recorded from every picker, filters included — a pick
  is a pick.
- Recents that don't resolve in the current pool (other game version,
  storage flag changed) are silently hidden, not deleted — they may
  resolve again.
- The trade-log location `<select>` (ledger-derived pool, URL state)
  stays out of scope.

## Storage

Preference `recentLocations`: comma-joined uuids, most recent first,
capped at 5. Rides the 014 settings sync (one user_settings row);
anonymous users keep it in localStorage like every preference.
