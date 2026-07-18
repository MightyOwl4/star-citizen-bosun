# Tasks: Crafting Data Foundation

Dependency-ordered. Status legend: [ ] todo · [x] done · [~] in progress.

## Phase 1 — Foundation

- [x] T01 `supabase/migrations/00001_crafting_foundation.sql`: versioned-
      snapshot schema (game_versions; materials/items/blueprints keyed by
      (game_version_id, uuid); ingredients + dismantle returns; sync_runs
      + sync_changes; indexes; RLS public-read).
- [x] T02 `tools/data-sync/` scaffold: TypeScript (strict, ESM), zod +
      pg, vitest; docker-compose with postgres:16 test db; container-only
      execution per repo rules.
- [x] T03 Fixtures: snapshot real API payloads (blueprints page, item
      and commodity samples) into `tools/data-sync/fixtures/` for offline
      tests. Capture the item/commodity detail shape (T-risk #1: images).

## Phase 2 — Pipeline

- [x] T04 Zod source models from fixtures; loud failure on drift.
- [x] T05 Fetch client: paginated blueprint pull + detail pulls,
      mixed-build guard (abort if game_version changes mid-run).
- [x] T06 Normalizer: source records → relational rows (materials from
      resource ingredients + commodity details; items from outputs +
      item-kind ingredients).
- [x] T07 Snapshot writer: single-transaction insert under (channel,
      build); status flip to 'complete' last; re-run on existing complete
      build = no-op.
- [x] T08 Differ: snapshot vs previous build of channel → sync_changes
      (added/changed/removed) + human-readable report to stdout.
- [x] T09 CLI entry: `sync --channel LIVE [--dry-run]`; sync_runs
      bookkeeping (manual|schedule trigger).
- [x] T10 Integration test: migrations applied to postgres container →
      fixture snapshot → idempotency + diff assertions.
- [x] T11 Resolve T-risk #1 (image URLs from item/commodity endpoints)
      and T-risk #2 (grade/tier semantics from full dataset); fold
      findings into spec/schema; adjust migration if needed.

## Phase 3 — Web read path

- [x] T12 Local Supabase stack wired (or plain postgres + PostgREST
      equivalent) so the web app can read a synced snapshot locally;
      generate database.types.ts.
- [x] T13 GameVersionProvider + global version selector in app chrome
      (default: latest complete LIVE); version-scoped query keys.
- [x] T14 lib/api/crafting.ts hooks: useGameVersions, useBlueprintSearch
      (client-side fuzzy over compact name list), useBlueprint,
      useMaterials, useMaterialUsage.
- [x] T15 CraftingSearchPage: search → recipe card (ingredients, craft
      time, unlock source, images + placeholder, patch stamp).
- [x] T16 MaterialsPage: catalog with kind filter → material detail with
      reverse usage.
- [x] T17 Wiki attribution notice component.

## Phase 3b — Locations (FR-014, added 2026-07-18)

- [x] T20 Locations sync: migration 00003 (locations table, versioned,
      hierarchy via parent_uuid, sync_changes extended), zod model +
      paginated fetch with cross-endpoint mixed-build guard, normalizer
      (placeholder-parent scrub), writer + differ + fixtures/tests;
      CLI --force flag for in-place snapshot rewrite.

## Phase 4 — Scheduling & docs

- [~] T18 GitHub Actions: cron + workflow_dispatch running the sync
      container against the hosted Supabase project (secrets).
- [x] T19 Update CLAUDE.md / ARCHITECTURE.md with new dirs (supabase/,
      tools/data-sync/) and commands; update shared/ vocabularies from
      first real sync; sweep leftover desktop/.gitkeep.

## Follow-ups (security)

- [ ] T21 Least-privilege sync credential: migration creating a
      `bosun_sync` role granted INSERT/UPDATE/DELETE + SELECT on the
      nine sync tables only (never future user-data tables); rotate the
      GitHub secret SUPABASE_DB_URL to it; keep DDL (`--apply-migrations`)
      on the owner credential, run manually on schema changes.
