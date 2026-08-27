# 030 — Inventory edit & delete · empty ports

**Status**: approved 2026-08-27 · **Scope**: web (+ one migration) ·
touches Materials (002b), Stash (021), Commodities (023), Fleet (027).

## Why

Bosun records what the game does, but the game also loses, eats and
mislabels things; until now a wrong row could only be fixed by the
bulk-add merge or by hand in SQL. And a ship port could never be
*empty*: unequipping restored the stock part, which the game does not
do once you have pulled a component.

## Rules (user call, 2026-08-27)

- **Edit** never goes beyond: **quantity** for items (Stash) and
  commodities; **quantity and quality** for crafting materials. No
  location edits (Logistics moves things), no identity edits (delete
  and re-add), no item quality edits (a crafted part's quality is a
  fact).
- **Delete** always confirms (a popup). Deleting a holding that is
  equipped on a ship also un-equips it: the port is left **empty**,
  never silently loose.
- **Empty port**: unequipping leaves the port empty. Stock can be
  restored on purpose from the equip dialog ("Stock · <name>").

## Ubiquitous language

- **Holding** — one inventory row: subject × location × quality.
- **Empty port** — a port with nothing on it (a `fleet_loadout` row
  with no item). Distinct from **stock** (no row: the hull's default
  part) and from **loose** (a library part, no inventory link).

## Where

- The *by location* dialogs stay read-only (they get crowded). Each
  row gains a **pencil** next to the location pin → the **Edit
  holdings** dialog: one line per holding (place · quantity, + quality
  for materials), inline. A line goes dirty as you type and grows a
  Save button (icon + "Save"); a bin icon per line is always there
  (confirm popup). Footer: **Save all**, disabled until at least one
  line is dirty. A Stash line equipped on a ship says so, and the
  confirm warns the port will be left empty.
- Quality edits merge: setting a material row to a quality that
  already exists at that location folds the two rows into one (the
  merge-on-entry key, server-side).
- Quantity 0 is not an edit — use delete.

## Non-goals

- No moves between locations here (Logistics).
- No editing of slot mixes on crafted items.
