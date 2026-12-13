# 057 — Captures take their location from the logbook

*Scope: desktop (a small addition to the place-code table in
`supabase/`). Status: **agreed 2026-12-13 — the three questions answered and folded
in; built the same day (see `tasks.md`).** Builds on 056 Logbook.*

## What

Both screen captures need to know where the player is standing:

- the **refinery scan** reads the station name from the banner of the
  refinery screen;
- the **box scan** reads it from the kiosk's header strip, which often
  shows only the placeholder `LOCATION`; it then falls back to the
  place remembered from the last scan, or asks.

When the logbook is on (056, the *Location and balance* switch), the
app already knows where the player is — the game wrote it to its log.
A capture uses that location, so the player neither waits for a read
of the name nor corrects it.

## Why

- The station name is the one field of a capture that the game states
  outright elsewhere. Reading it off the screen is the weaker source:
  merged banner words, the `LOCATION` placeholder, a remembered place
  that is no longer true after a flight.
- A wrong location is the costliest mistake a capture can make: the
  whole scan lands in another station's stock.

## What stays

- **The screen read of the name stays**, for players who have not
  turned the logbook on, for a session where the log gives no usable
  location, and as a cross-check (see question 1). Nothing about the
  reading of quantities, qualities or boxes changes.
- The confirm dialogs keep their location field; the player can always
  pick another place.
- No new consent question: the capture uses on the machine what the
  *Location and balance* switch already reads. Nothing more is sent.

## Behaviour

- The logbook's location counts for a capture when the player has
  **arrived and not left** (a "left" with no arrival after it means in
  flight: no location), and the place is one Bosun can name.
- The game names places by its own codes (`RR_HUR_LEO`). A code Bosun
  cannot tie to a location is no location; the capture then behaves as
  it does today.
- The confirm dialog says where the location came from: *from the
  logbook*, *read from the screen*, *remembered*.

## Tying the game's codes to Bosun's locations

Two lists, kept apart on purpose (owner, 2026-12-13):

- **The curated list** — one location per code, confirmed, changed
  only by migration, the same for everyone. It starts with the
  Lagrange and orbital stations of Stanton, the cities, Levski and
  Hurston's mining stations, and every one of the 20 refineries
  (gateways, Checkmate, Orbituary and Ruin Station included).
- **Sightings** — per player, statistical: "while the game said this
  code, I confirmed a capture at this location", with a count of
  hits. One location may collect several codes, and one code may be
  seen at more than one location (a mistake, once). A player's own
  sightings suggest the location for a code the curated list does not
  tie: the one with the most hits; two seen equally often suggest
  nothing.

A sighting is counted only when the place came from somewhere other
than the logbook — read off the screen, or picked by the player — and
only for codes the curated list does not tie. A capture confirmed at
the logbook's own suggestion adds nothing: it would only agree with
itself.

From time to time the owner reviews the sightings, moves what is
clear into the curated list by migration, and wipes the rows that
settled.

## Decisions (owner, 2026-12-13)

1. **Screen and logbook disagree**: the logbook wins, and the confirm
   dialog says what the screen read. Never silent.
2. **How the list grows**: the two lists above. Sightings are kept in
   the account (so they can be reviewed), visible to their player
   only; nothing is shared between players.
3. **A wrong sighting** loses to the right one by hits. Deleting the
   logbook (Settings → Logbook on the web) deletes the player's
   sightings too.

## What is sent

One thing more than 056 sends: the pair *game code + the location of
the confirmed capture*. Both halves already reach the account (the
code in the location event, the location with the scan); the pair
ties them. No new consent question; the privacy page says so.

## Not in this spec

- Tying a capture to the logbook's *events* (which purchase or cargo
  pull explains a change of stock).
- Dropping the screen read of the station name.
