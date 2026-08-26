# 029 — Craft log: plan

## Schema — `supabase/migrations/00054_craft_log.sql`

- `craft_log (id identity, user_id, blueprint_uuid, item_uuid, quality
  smallint null, slots jsonb not null default '[]' — [{ordinal,
  quality, material_uuid?}], location_uuid uuid null, recorded_build
  text null, wishlist_entry_id bigint null references
  wishlist_entries on delete set null, deducted boolean not null,
  backfilled boolean not null default false, crafted_at timestamptz
  not null default now())`. RLS own rows; grant select + insert to
  authenticated (delete only through `undo_craft`). rls-audit
  AUTH_WRITE += craft_log.
- `wishlist_entries.archived_at timestamptz null`.
- `craft_item(...)`: `p_slot_qualities` elements may carry
  `material_uuid`; after the product merge, insert the log row
  (`deducted = jsonb_array_length(p_deductions) > 0`, slots =
  `p_slot_qualities` verbatim). Returns the holding id as before.
- `undo_craft(p_log_id bigint, p_refunds jsonb)`: own row, not
  backfilled; one unit off the holding matching (user, item, location,
  quality) at the log's location — refuse with a message when none
  (traded / moved / equipped); when `deducted`, upsert each refund
  `{material_uuid, quality, quantity, unit}` at that location through
  the holdings merge key (the client derives refunds from the versioned
  recipe — the DB stays catalog-agnostic, same stance as roll_patch's
  gem lists); `crafted_count - 1` (floor 0) on the linked entry;
  delete the log row. Returns a receipt `{unit_removed, refunded}`.
- `roll_patch(..., p_archive_fulfilled boolean default true)`: sets
  `archived_at = now()` on fulfilled, unarchived entries; receipt +=
  `archived`.
- Backfill (one-off in the migration): for every fulfilled entry
  without log rows, `crafted_count` rows at the preset's per-slot
  qualities (average = round(mean)), item from the latest complete
  LIVE blueprint, `crafted_at = last_crafted_at`, `deducted = true`,
  `backfilled = true`, location null, build null.
- Apply to hosted (prod + dev) immediately.

## Web

### Data
- `types`/`lib/api/craftLog.ts`: `CraftLogRow`, `useCraftLog()`
  (own rows, newest first, fetchAllPages), `useUndoCraft()`,
  `useArchiveWishlistEntry()` / `useRestoreWishlistEntry()` (plain
  updates of `archived_at`). Query key `craftLog(userId)`.
- `lib/api/wishlist.ts`: `useWishlist` fetches `archived_at is null`
  only (reservations follow for free); `useArchivedWishlist()` for
  the log's group headers.
- `lib/api/stash.ts` `useCraftItem`: slot entries pass `materialUuid`
  when the plan knows it; invalidate `craftLog`.
- `lib/api/patch.ts`: `archiveFulfilled` flag; receipt `archived`.

### Pure
- `lib/craftLog.ts`: `craftIngredients(row, slotOptions, materials)`
  → `[{ordinal, materialUuid, name, quality, quantity, unit}]` from
  `blueprint_slot_options` (the option matching the recorded
  `material_uuid`, else the slot's first resource option) — used for
  the expand table AND as the refund list for undo. `groupByEntry(rows)`
  for the archived-entry headers. Tests.

### UI
- Route `/wishlist/:tab?` → `WishlistPage` gains a tab nav like Trade
  (`Wishlist | Log`); `/wishlist` = wishlist tab.
- `CraftLogView`: rows (product link, quality pill with mix tooltip —
  reuse the stash pill, location via `placeLabel`, patch, date with
  "est." on backfilled), patch separators, text filter + patch chips,
  expand → ingredients table + rumour-voiced aUEC via the price book,
  **Undo craft** (confirm dialog; hidden on backfilled) and, on an
  archived-entry header, **Restore to wishlist**.
- WishlistPage fulfilled rows: **Archive** button beside +1 / ✕.
- PatchRollDialog: "archive fulfilled wishlist entries" (default on);
  ticking "reset craft progress" unticks it and vice versa.
- Changelog entry (0.6.5 "Paper Trail").

## Tests
- tools: rls-audit (AUTH_WRITE), db round-trip unchanged.
- web: `craftLog.test.ts` (ingredients from options incl. chosen
  material; refund shape), `patchRoll` unchanged, `WishlistPage`
  smoke (tab nav, Archive button on a fulfilled row), `CraftLogView`
  smoke (row, expand, undo hidden on backfilled).

## Verification
Full web suite with pipefail; rls-audit; migration on both hosted
projects; then in the app: craft one item from the wishlist → log row
with the mix; undo it → unit gone, materials back, count stepped down;
archive a fulfilled entry → gone from the wishlist, header in the log;
restore it.
