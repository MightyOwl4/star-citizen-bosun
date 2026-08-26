# 029 — Craft log: tasks

- [x] T01 Migration 00054: `craft_log` + RLS, `wishlist_entries.archived_at`,
      `craft_item` logs, `undo_craft`, `roll_patch` archives, backfill.
      rls-audit AUTH_WRITE += craft_log. Apply prod + dev.
- [x] T02 Web data: `lib/api/craftLog.ts`, wishlist `archived_at` filter +
      `useArchivedWishlist`, `useCraftItem` slot material + invalidation,
      `useRollPatch` archive flag, query key.
- [x] T03 `lib/craftLog.ts` (ingredients / refunds / grouping) + tests.
- [x] T04 Route `/wishlist/:tab?`, tab nav, `CraftLogView` (rows, expand,
      filter, patch separators, undo dialog, restore).
- [x] T05 Wishlist fulfilled rows: Archive; PatchRollDialog: archive
      toggle (exclusive with reset); receipts.
- [x] T06 Changelog 0.6.5; tests (WishlistPage tab smoke, CraftLogView).
- [ ] T07 Smoke in the app: craft → log → undo → archive → restore.
