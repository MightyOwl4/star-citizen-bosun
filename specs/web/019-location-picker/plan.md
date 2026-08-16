# 019 — Plan

1. `web/src/lib/locationPicker.ts` — pure logic:
   `parseRecentLocations(csv)`, `pushRecentLocation(csv, uuid)`
   (dedupe → front → cap 5), `buildLocationHits(pool, recents, query)`
   → `{ hits, dividerAfter }`: empty query = recents (pool-resolved,
   MRU order) + divider + rest alphabetical; typed query = matching
   recents pinned (WORD_START_SCORE) + divider + other fuzzy matches
   (limit 8, as before).
2. Preference `recentLocations: string` (CSV): `preferences.ts`
   (field, default '', sanitize → parse/rejoin), `settingsRecord.ts`
   (prefsFromRecord + recordFromPrefs).
3. `Autocomplete.tsx` gains optional `dividerAfter?: number | null`
   (renders a divider `<li>` after that hit index; not focusable,
   keyboard nav untouched) + `.divider` style.
4. New `components/LocationPicker/LocationPicker.tsx` (+ .module.scss:
   `.picked` = btn-ghost chip, `.meta`): props
   `{ locations, picked, onPick(l|null), placeholder, disabled? }`.
   Owns query; records recents via `useSettings().setPref` on pick.
5. Replace all 12 sites: PatchRollDialog, BulkAddDialog (RAF focus
   side effect stays in its onPick), CraftItemDialog,
   WishlistCraftDialog (setCount(-1) side effect), NewTransitDialog ×2
   + TradeDialog ×4 (delete the duplicated `locationPicker` helpers),
   MaterialsPage filter, RefineryOrdersPanel (uuid-state sites resolve
   via their locationsByUuid maps).
6. Tests: `tests/lib/locationPicker.test.ts` (hit matrix, MRU push),
   preferences/settingsRecord sanitize round-trip, Autocomplete
   divider render test.
7. Changelog: section in pending 0.4.7.
