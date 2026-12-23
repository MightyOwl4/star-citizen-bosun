# 069 — Amend a transit under way

Status: clarified 2026-12-22 — ready to plan.

## Why

A transit is a closed box once started: it can only be completed whole
at its destination or discarded as lost. Real hauling is not like
that — you stop at a midpoint and leave part of the load, you pick
something up on the way, you change your mind about where you are
going. The workarounds (complete at the wrong place and start again,
or move stock by hand) are more work than the trip itself.

This reverses a decision recorded twice ("a transit closes whole":
007, and 043 clarification 5). This spec replaces it.

## What

On an active transit, beside Complete and Discard:

- **Unload here.** Pick a place — any place, pre-set to where the
  logbook last saw you when it knows — and what to leave there: everything,
  or some lines, or part of a line (by quantity, or by box when the
  line has boxes). What is left lands in Materials/Stash at that place
  at once; the rest stays aboard. A transit unloaded to nothing is
  closed as delivered at the place of that last unload.
- **Load more.** Pick a place (pre-set the same way) and stock held
  there; it joins the cargo
  (merging with a line of the same material and quality). The place
  need not be the transit's origin.
- **Change destination.** The transit keeps its cargo and heads
  somewhere else.

Each of these is one step that either happens whole or not at all,
and each is written in History like the moves that exist today. The
transit's own line keeps showing origin → destination and what is
aboard now; it does not list its stops (not for now).

Complete keeps its meaning: everything still aboard lands at the
destination.

## What stays as it is

- Cargo in transit stays out of lenses, the wishlist and the UEX feed
  (021); stock unloaded at a stop counts again from that moment.
- Discard marks the whole transit lost.
- Trades into and out of a transit (008) work as today.

## Out of scope

- A planned route with stops entered in advance.
- Showing the stops on the transit line.
- Renaming the carrier or swapping the ship of a transit under way.
- Marking part of a load lost.
- The patch roll's handling of transits.

## Found on the way (to fix with this)

- Deleting a purchase that was made into a NEW transit looks for the
  stock at the origin instead of in the transit (read in the code,
  not run).
- Discard does not check the transit is still under way.

## Commitment

- **Data stays yours:** only the player's own stock records move, on
  their own click; nothing new is read, kept or sent. The moves are in
  the export (transit rows and History).
- No other promise is touched.
