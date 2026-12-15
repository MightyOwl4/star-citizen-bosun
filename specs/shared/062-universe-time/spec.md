# 062 — Time in the universe

Status: shipped in web 0.28.1 and desktop 0.5.4 (2026-12-15); owner field check open

## What & why

060 counts a play session from the game's start to its close. The
owner leaves the game at the menu for hours; over 116 kept logs the
game ran 208.6 h and 27.3 h of that was the menu. The log says when
the player enters the universe (`Join PU`) and when they leave it
(`CDisciplineServiceExternal::EndSession`), on LIVE, PTU and HOTFIX
alike. Playtime should be the time in the universe.

The same fact fixes the event overlay, which attached to the splash
and the short windowed boot: it has no purpose outside the universe.

## Rules

- A **session** stays what it is (game started → game closed) and
  still decides the day (060).
- **Playtime** is the time in the universe inside a session: from
  each entry to the leave that follows it, or to the session's end
  when the game closed or crashed in the universe. Menu time counts
  for nothing; a session never in the universe is no playtime and no
  played day.
- Sessions recorded before the app knew the universe (started before
  the account's first entry event, and holding none) keep counting
  whole, so nothing reads zero until the past is imported again.
- The desktop app sends two more session phases, `joined` and `left`.
  That widens the consent item ("…and when you entered and left the
  universe"), so the app asks again (consent version 3), and
  "Import past sessions" reads old logs once more.
- The **overlay** shows only while the player is in the universe AND
  the game window is in front.
- Overlay, capture lines: a scan Bosun sent to the account is a green
  `sent` line saying what went ("sent to Bosun · place · boxes"); a
  failed send is red. Reading and dismissing stay blue `local`.
  ("local" on a sent scan read as "nothing left the machine", which
  was false — owner, 2026-12-15.)

## Out of scope

Arena Commander and other modes (not the universe; they count as
menu). A screenshot-friendly overlay (capture tools take the game
window only).
