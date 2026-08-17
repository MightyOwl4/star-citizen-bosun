# Feature 020 — Storage (nav consolidation)

**Scope:** web · **Status:** implemented · **Created:** 2026-08-16

## Why

The top nav (Materials · Stash · Crafting · Wishlist · Trade · Settings)
is congested and about to grow: Fleet is waiting on its branch, the
omitted-mats "Commodities" section is planned, and both trading and
logistics will eventually span every holding type. Two of the entries —
Materials and Stash — are the same idea (what the player holds) split by
subject kind, each carrying its own sub-surfaces.

## What

One top-level entry **Storage** — the game's own kiosk term (DDD:
ubiquitous language wins) — at `/storage`, with secondary tabs:

- **Materials** (`/storage/materials`) — the tier table, filters, bulk add
  (the old Materials → Holdings tab).
- **Stash** (`/storage/stash`) — crafted/looted gear.
- **Logistics** (`/storage/logistics`) — transits, with the in-transit
  badge on the tab.
- **Refinement log** (`/storage/refinement`).

Every tab is its own route: only the mounted tab's data hooks run (the
old MaterialsPage ran all ~15 hooks on every tab). Old links redirect
forever: `/materials/*` (bare, holdings, unknown tabs → materials;
logistics/refinement → their new homes), `/stash`, and the 2026-07-18
legacy `/inventory` (→ `/storage`).

## Decisions (user, 2026-08-16)

- **Label: Storage** — the kiosk's word, over Inventory/Hold/Holdings.
- **4 tabs now, no Commodities placeholder** — the tab appears when the
  Ranta-club feature lands (a one-line addition).
- **Trade untouched** — mirroring the per-type structure in Trade is its
  own future feature.
- **Fleet stays top-level** when its branch merges — ships are identity
  and loadout, not stock.

## Ubiquitous language

- **Storage** — the section for everything the player holds, wherever it
  sits. Replaces Materials and Stash as top-level nav terms; both live on
  as tab names inside it.

## Accepted behavior changes

- Materials' in-memory filters reset when switching tabs (each tab now
  unmounts; previously the shared page kept them alive). Stash keeps its
  URL-backed facets and deep links.
- Unknown `/storage/xyz` paths 404 instead of forgiving-redirecting —
  explicit routes, explicit dead ends.
