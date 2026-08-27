# 029 — Craft log

**Status**: approved 2026-08-27 (answers folded in) · **Scope**: web
(+ migrations) · builds on 004 (crafting), wishlist (033), craft_item
(036/038), patch roll (016/039/053).

## Why

The crafted *item* is the wrong ledger for craft history: it gets
traded, equipped, merged, or lost to a patch. What the crafter wants
to keep is the fact — "on 8/12 I made a Coda Pistol at q9xx from
these slot qualities" — independent of where the pistol went. Today
the only trace is the wishlist's fulfilled list, which clutters the
wishlist and knows nothing beyond a count.

## Ubiquitous language

- **Craft** — one `craft_item()` call: one unit, one slot mix, at one
  location. One log row. (User call: no batching — one row per craft.)
- **Craft log** — the page listing crafts, newest first: product,
  quality achieved (average, per-slot mix on hover), location, patch,
  and the materials the recipe consumed at those qualities.
- **Archive** — moving a fulfilled wishlist entry off the wishlist.
  The entry is closed, not deleted; archived entries reserve nothing
  and never show on the wishlist. Its crafts are already in the log.
- **Undo** — deleting a log row. A craft is a fact that produced an
  item and consumed materials, so undoing it takes the unit back out
  of the stash and refunds the materials (if they were deducted).
  Append-only otherwise: no editing.

## What gets recorded

`craft_item()` writes one `craft_log` row in the same transaction:
blueprint, product item, product quality (average), the slot mix as
`[{ordinal, quality, material_uuid}]` (the material chosen for the
slot, for recipes that offer options), location, recorded build,
wishlist entry (nullable), `deducted` (whether materials were taken
from the stash), `crafted_at`. **No material quantities are
persisted** (user call): what a craft consumed is *derived* from the
recipe at the recorded slot qualities whenever it is shown — the
recipe is versioned game data and cannot drift for a given build.
The product holding id is NOT stored — the log outlives the item.

## The page

- Under **Wishlist** as a second tab: `/wishlist` (open entries) and
  `/wishlist/log`. Trade's `market | log` pattern; the archive action
  moves things between the two tabs, which keeps it visible.
- One row per craft: product · quality pill (the stash pill: ring,
  mix tooltip) · location · patch · date; expand → the recipe at those
  qualities (material, quality, quantity per slot) and, when a market
  price is known, a rumour-voiced aUEC estimate.
- Patch demarcation like the trade log. Filter: text over product and
  material names; patch chips.
- **Batches are folded in the browser** (no DB entity): the crafts of
  one wishlist entry, else the same recipe at the same slot mix on the
  same day. A batch row reads `×N`; expand → totals invested across
  the units and the units themselves, each undoable.

## Archive

- **Manual**: each fulfilled entry on the wishlist gets **Archive**
  next to the existing ✕ ("forget" — deletes the entry, the log rows
  stay). Sets `archived_at`; the entry leaves the wishlist.
- **Patch roll**: the wizard gains "archive fulfilled wishlist
  entries" (ticked by default). "Reset craft progress" stays for the
  wipe case; the two are mutually exclusive in the UI.
- Not reversible (user call 2026-08-27): wishing again is cheap; the
  entry's crafts stay in the log regardless.

## Undo a craft

From the log row: **Undo craft** — confirm dialog spelling out what
happens: the unit is removed from the stash at `<location>` (one unit
off the holding with the same item + average quality there; the slot
mix rows are untouched because they describe the holding as last
written), the recipe's materials at the recorded slot qualities are
put back at that location (only when `deducted`), the wishlist
entry's `crafted_count` steps down (never below 0), and the log row
is deleted. If the unit is no longer at that location (traded,
moved, equipped), the undo refuses with the reason — the log row
stays. All in one RPC, all through the holdings audit.

## Backfill

The existing fulfilled entries (5 entries, 32 crafts) get one log row
per crafted unit at the entry's preset qualities, dated
`last_crafted_at`, `deducted = true`, flagged `backfilled` (rendered
"est." on the date). Undo is disabled on backfilled rows — Bosun does
not know where those units sit.

## Non-goals

- No cost accounting across trades ("profit per craft") — Trade's
  job later; the log supplies the numbers.
- No editing of past crafts.
