# 018 — Tasks (dependency order)

1. [x] Migration 00041: `kind` column, widened tier_index check,
   pairing check.
2. [x] normalize.ts: `kind` on QualityTierRow, special-tier constants,
   `extractSpecialQualityTiers` pass.
3. [x] cli.ts: catalogUuids on both branches, pass wiring + log line.
4. [x] db.ts: kind in insert, tierSig, dbFingerprints.
5. [x] Pipeline tests: special-tier extraction (q500 fixture set, q0
   catalog coverage, blacklist overlap warn, gradation coexistence);
   db round-trip incl. -1/-2 rows.
6. [x] Web types + hooks select `kind`.
7. [x] `web/src/lib/specialTiers.ts` shared builder + detectors.
8. [x] BulkAddDialog + TradeDialog on the shared builder.
9. [x] CraftingDetailPage gradation-only map + 500 stop.
10. [x] wishlistResolve `{stops, t3}` contract + 500 stop; callers.
11. [x] Display guards: aggregateCraftingMaterials, ElementCard,
    CraftingMaterialsView gradation filters.
12. [x] Web tests: specialTiers matrix; wishlistResolve, materials
    aggregate, wishlistAllocation updates; bulkAdd regression run.
13. [x] Apply 00041 to hosted dev + prod, record in `_migrations`.
14. [x] Dev-DB sync smoke: kind counts, Ranta Dung q0-only, Agricium
    -1 row; web smoke (pickers, wishlist stop, Carinite polyfill).
