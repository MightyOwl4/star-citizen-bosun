# 003 — plan

Single-app change (tools/data-sync + schema); web consumes later.

1. **Migration `00011_mining_data.sql`** — six nullable numeric columns
   on `materials`; new tables `material_location_odds`,
   `deposits`, `deposit_materials` (PK ..., ordinal), and
   `deposit_locations`; catalog RLS pattern (public read + anon select);
   FKs cascade from both game_versions and the referenced catalog rows.
2. **source.ts** — extend `commoditySchema`: the six scalars; location
   entries gain uuid/probabilities/quality range; resources gain
   key/label/signature/clustering; resource materials gain quality
   stats + percentages. All nullish-tolerant (list payloads omit them).
3. **normalize.ts** — `applyCommodityCatalog` copies the scalars onto
   `MaterialRow`; new `extractMiningData(catalog, snapshot)` builds the
   four row sets, dedupes deposits by key (first wins), drops rows with
   unknown location/material uuids and reports the counts.
4. **db.ts** — insert the new tables inside the snapshot transaction;
   material fingerprints (both sides) include the scalars.
5. **cli.ts** — run extraction in the enrich path; log row counts.
6. Tests: normalize extraction unit test; db round-trip includes odds +
   deposit rows (isolated test DB applies 00011 automatically).
7. Rollout: apply migration to hosted immediately (lesson from 00010),
   then `--force` re-sync in background; REST spot-checks.
