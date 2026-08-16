# 018 — Plan

## Storage (supabase/migrations/00041_special_quality_tiers.sql)

`material_quality_tiers` gains `kind text not null default 'gradation'`
(`'gradation' | 'dismantle' | 'shop'`). Sentinel tier indices keep the
PK `(game_version_id, material_uuid, tier_index)` untouched:

| kind      | tier_index | quality_value | bracket    |
|-----------|-----------:|--------------:|------------|
| gradation | 0–7        | per bracket   | per bracket|
| dismantle | -1         | 500           | 500/500    |
| shop      | -2         | 0             | 0/0        |

The 00005 inline check (`tier_index between 0 and 7`, auto-named
`material_quality_tiers_tier_index_check`) is dropped and re-added as
`between -2 and 7`, plus a pairing check binding kind ↔ index ↔ value.
No RLS/grant changes (table-level policy covers new columns).

## Pipeline (tools/data-sync)

- `QualityTierRow` gains `kind`; `extractQualityTiers` stamps
  `'gradation'`.
- New pass `extractSpecialQualityTiers(snapshot, catalogUuids)` in
  normalize.ts: q500 rows from distinct resource-kind
  `snapshot.dismantles` (sorted for determinism; warn + count when a
  uuid is also blacklisted, keep the row), q0 rows for each catalog
  uuid present in `snapshot.materials`. Appends to
  `snapshot.qualityTiers`.
- cli.ts: collect `catalogUuids` on both branches; run the pass after
  the enrich/no-enrich branch closes, before `classifyItems` (both
  paths, after `extractCrafting` so the blacklist check sees data).
- db.ts: `kind` in the tier insert, in `tierSig`, and in the
  `dbFingerprints` tier select.

## Web

- `QualityTierRow` type + both tier hooks select `kind`.
- New `web/src/lib/specialTiers.ts`: `versionHasSpecialTiers`,
  `specialsByMaterial`, and `makeQualityChoicesFor` — the shared
  picker-choices builder replacing both dialogs' `tiersFor`. Rules:
  gradation ladder desc → curated polyfill when no gradation rows →
  still empty = `[]` (free entry survives). Legacy version: append 0
  to non-empty ladders, never 500. Modern: insert 500 iff a linked
  uuid has a dismantle row; append 0 iff a shop row.
- BulkAddDialog + TradeDialog swap `tiersFor` for the builder;
  validation self-fixes (offered list drives validity).
- CraftingDetailPage: gradation-only tier map (keeps t3 = index 3);
  500 inserted into stops when dismantle-capable.
- wishlistResolve: `stopsFor` contract becomes
  `{ stops, t3 }` — the T3 baseline stops being positional `stops[3]`
  (inserting 500 would shift it) and is carried explicitly.
  `wishlistAllocation.clickStops` already bounds stops to the slot's
  `[min, max]`, so no change there.
- Non-regression guards: `aggregateCraftingMaterials` and
  ElementCard/CraftingMaterialsView filter to gradation rows so
  specials never pollute per-tier buckets or the polyfill trigger.

## Legacy-snapshot fallback

`versionHasSpecialTiers = allTiers.some(t => t.kind !== 'gradation')`.
False (pre-018 snapshot, backfilled rows all read `'gradation'`) →
today's exact behavior. True → trust the DB rows.
