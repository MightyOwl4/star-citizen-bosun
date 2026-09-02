# 032 — Logistics round: a kind-aware transfer box, and history for everything

**Status**: specified 2026-09-02 (decisions agreed in chat) · **Scope**:
web only, no migration · touches Logistics (007), Storage nav (020),
Materials/Commodities (023), Stash (021), Holding history (031).

## Why

The transfer box has grown clumsy. At a busy location it lists every
holding in one flat pile — crafting materials, stash items and
commodities intermixed, with no way to search and no way to narrow.
Loading a transit means scrolling a wall of rows for the three things
you actually want to move.

Separately, 031 recorded the *why* of every holdings change "for every
row anyway (cheap, un-forgeable, may serve later)" while showing only
items. This round is the "later": the History page opens up to
materials and commodities too, with the same storage-division filter
the transfer box gets.

## Rules (user call, 2026-09-02)

- **Kind switch** in the transfer box: three toggle buttons matching
  the storage division — Materials · Stash · Commodities — where the
  active one can be clicked off. **Nothing selected = all** ("strict
  three but optional").
- **Name filter** in the transfer box.
- **Loaded rows never disappear**: any row with a load quantity
  entered stays on screen regardless of the filters — pinned on top of
  the list when a filter would otherwise exclude it.
- **Transfer entry points**: each storage page (Materials, Stash,
  Commodities) gets a Transfer button beside its "+ Add" / "+ Add
  loot" button, opening the transfer box with that section's kind
  preselected.
- **History filters by kind too** — material / stash / commodity —
  and therefore shows material and commodity changes, not just items.
- **Shop-refined q0 metals classify as commodity only** in this
  context. On the shelves they are deliberately dual (023b — "sections
  are views, not boxes"), but a filter position must pick one.

## Ubiquitous language

- **Kind** — which storage shelf a holding belongs to: `material`,
  `stash`, or `commodity`. One classifier, shared by the transfer box
  and History; it mirrors the shelf aggregators except the q0
  shop-refined rule above.
- **Loaded** — a transfer-box row with a non-empty load quantity.

## Functional requirements

- FR-1: The transfer box offers a three-position kind switch
  (deselectable → all) and a name search; both narrow the stock list.
- FR-2: Loaded rows excluded by the active filters render pinned above
  the filtered list, visually separated; loaded rows that match stay
  in place (never duplicated). Submitting always includes every loaded
  row, visible or not.
- FR-3: Materials, Stash and Commodities pages carry a Transfer button
  in the tab-strip action slot that opens the transfer box with their
  kind preselected (still changeable inside the box).
- FR-4: History lists changes to all holdings — material, stash and
  commodity — with a kind switch (same semantics) as a filter, a
  `kind` URL param, and unit-aware deltas (SCU for cargo materials,
  counts for piece goods and items).
- FR-5: No data migration: `holding_changes` already records material
  rows; material history simply begins at 00057's go-live
  (2026-08-30). Older material changes are absent by design.

## Out of scope

- Migrating the existing hand-rolled segmented controls to the new
  shared component (optional later cleanup).
- Any change to transit mechanics, pick validation, or the refinery
  "to transit" path.
- History pagination / retention (fetchAllPages holds for now).
