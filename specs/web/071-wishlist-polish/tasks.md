# 071 Wishlist polish — tasks

No plan.md: the spec's five items map one to one onto the work below.

- [x] T1 Migration 00127: `note`, `uex`, `uex_min_stock` on `wishlist_entries` (checks: note 1–60, minimum 0–9999). The AI connection's whole-row pin (audit-066) names the three columns.
- [x] T2 API: the row type and select, the per-wish patch, `useSetSetMeta` (one value over every open piece of a set).
- [x] T3 `lib/uexWishes.ts` (pure): craftable per wish from its own reservation, the quality window for the minimum, sets as complete sets on their Stash set, the shortfall list. Tests in `tests/lib/uexWishes.test.ts`.
- [x] T4 Feeds: `feedWantedList` adds the craftable count to piece feeds of the exact line; `useUexWishes` supplies it; the reconciler and the lens page wait for it; a craftable line is a match candidate with none held. Tests in `tests/lib/uex.test.ts`, `tests/app/UexFeedSync.test.tsx`.
- [x] T5 Restock notice, site-wide, summed over all wishes (`RestockBanner`).
- [x] T6 Wishlist page: the note line, the UEX switch with minimum and status, sets that fold (remembered in a preference), "show UEX wishes" at the tabs' right end.
- [x] T7 Preset names: 30 characters, counted and refused in words on rename and on save-as-new; the typed text is kept.
- [x] T8 Docs: wishlist, crafting and UEX integration reference pages; release notes name the change in what is sent to UEX.
- [ ] T9 Seen on screen by the owner (cards, set header, notice, both themes).
