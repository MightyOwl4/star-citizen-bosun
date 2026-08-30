# 031 — Item history · declare lost

**Status**: specified 2026-08-28 (rules agreed in chat) · **Scope**: web
(+ one migration) · touches Stash (021), Fleet (027), Trade (008),
Logistics (007), Craft log (029), Inventory edit (030).

## Why

Items are not consumables. A crafted Helix II or a looted rifle has a
story — crafted here, moved there, sold, equipped, and sometimes just
*gone* when a ship blows up. Today the only ways to make a lost item
disappear are a fake sell (money that never happened) or a plain
delete (indistinguishable from a correction). Logistics already has the
honest verb for cargo — a transit can be declared **lost** — and items
deserve the same: a write-off that says so, and a place to read what
happened to a unit over time.

The ledger has kept that story since 00006: `holding_changes` logs every
holdings insert / update / delete (audit trigger, un-forgeable), it just
records no *why*. This feature decorates the log with a **channel** (and
a note where one makes sense) and surfaces it — for items.

## Rules (user call, 2026-08-28)

- **Items only.** Materials and commodities are consumables: delete
  without a trace is fine for them. The history view lists item
  holdings; the channel decoration is recorded for every row anyway
  (cheap, un-forgeable, may serve later) but no material view is built.
- **Reuse `holding_changes`.** No parallel item-history store. Existing
  rows stay, channel unknown (shown as "edited").
- **Channel** — a closed vocabulary of *why* a holding changed:
  `added` (manual add / bulk add), `edited` (quantity / quality fix, 030),
  `deleted` (a correction), `trade`, `transit` (loaded / delivered /
  transit lost), `craft`, `uncraft` (craft undone, 029), `patch` (patch
  roll), `equip` (moved aboard / ashore, 027), `lost` (declared lost).
- **Note** — free text, optional, kept for `lost` (where / how) and
  available for `deleted`. Other channels link to their record instead
  (trade, transit, craft-log row) — no duplicated prose.

## Ubiquitous language

- **History** — the per-item change log: one line per change to an
  item holding, newest first.
- **Declare lost** — write a unit off with channel `lost` and a note.
  Distinct from **delete** (a correction: it was never really there)
  and from **sell** (money changed hands).
- **Channel** — the why of a change (list above). Rendered as a chip.

## Functional requirements

- **FR-1 Channel on every change.** Each `holding_changes` row records
  its channel. Server-side RPCs (`craft_item`, `undo_craft`,
  `move_holding`, `roll_patch`, `set_holding`, `upsert_holding`, the
  new write-off) stamp their channel; client-side holdings writes
  (trade, transit, bulk add, delete) declare theirs per request. A
  write that declares nothing is `edited`.
- **FR-2 Reference.** A change made by a trade / transit / craft-log row
  carries that row's id, so History can link to the deal, the transit,
  or the craft.
- **FR-3 Declare lost.** From the Edit-holdings dialog (Stash lines) a
  third action beside Save and the bin: **Lost…** → quantity (default
  all) + note → confirm. The units leave the ledger; the change is
  `lost` with the note. A unit equipped on a ship: the port is left
  empty (030 rule), the note pre-fills "with <ship>".
- **FR-4 Lost with ship.** On the ship page, **Declare lost…** writes
  off every stash-linked part aboard in one go (one note, "lost with
  <ship>"), empties those ports, and leaves the hull registered (the
  game gives it back via insurance; stock parts come with it).
- **FR-5 History tab.** `Storage → History` (`/storage/history`): item
  changes newest first — date · item (name, q) · location (or ship) ·
  Δ quantity · channel chip · link (deal / transit / craft) · note.
  Filters: item (search), channel, and a **Lost** quick filter (the MIA
  list). Materials never appear. Paged / capped like the trade log.
- **FR-6 Item drill-down.** From a Stash row, "History" opens the tab
  pre-filtered on that item.

## Non-goals

- No undo of a write-off (re-add the item if it turns up).
- No material / commodity history view.
- No editing of past history rows; the log stays append-only.
- Item trading (017) stays a separate feature — a proper sell remains
  the honest verb when money changed hands.
