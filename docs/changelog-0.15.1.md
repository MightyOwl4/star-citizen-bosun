# Bosun 0.15.1 — Tidy rows

*2026-11-19* · patch on 0.15.0

## Boxes

- Fix: in the Sell dialog and the transfer box a boxed row's box icon
  has a column of its own, so its take and price fields line up with
  the unboxed rows instead of wrapping onto a second line (broken
  since 0.14.0, when the icon joined a row grid that had no slot for
  it). The strip of chosen boxes no longer spills into the row either:
  the icon lights up and names them on hover.
- Fix: selling or loading whole boxes failed with "the holding does
  not have 2 × 2 SCU at 2" when a scan had written two identical boxes
  as two rows (it records the shelf as read, one row per box). The
  server now collapses such rows before it takes from them, and before
  a transit stacks arriving boxes onto them; rows already written are
  collapsed once by migration 00085.

## Fleet

- A ship card with a live share link carries the same link icon as
  the Lenses page's share rows: a click copies the link without
  opening the ship. A stopped share shows nothing.

## Under the hood

- Signed out, the app no longer mounts its share and org reconcilers:
  for a visitor they read `lens_shares` and `org_members` with the
  anon key, which has no grant, and logged "permission denied" to
  Sentry on every visit to the front page (BOSUN-B, BOSUN-C, and the
  older BOSUN-8). The gate was the acting user id, which is the nil
  uuid when signed out — a truthy string. A permission denial without
  a session is now treated as session state, not a bug.
