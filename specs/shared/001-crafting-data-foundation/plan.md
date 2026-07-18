# Implementation Plan: Crafting Data Foundation

**Spec**: `spec.md` (clarified 2026-07-18) · **Plan status**: Draft 2026-07-18

**Source ground truth** (probed 2026-07-18): SC Wiki API is live with
1,591 blueprints at `4.9.0-LIVE`, paginated 30/page (54 pages).
Record shape matches RESEARCH.md: `output` (name/class/type/grade),
`craft_time_seconds`, `ingredients[]` with `kind: resource|item` and
`quantity_scu`/`quantity`, dismantle returns, `is_available_by_default`,
`unlocking_missions_count`, `game_version`. **No image URLs in blueprint
payload** — images must come from item/commodity detail endpoints
(`/api/items`, `/api/commodities`) — verify early (T-risk #1). Quality
appears as `grade` on outputs (all "1" in probed sample) — semantics to
be established from real data (T-risk #2).

## Architecture

```
SC Wiki API ──► tools/data-sync (TypeScript, runs in Docker)
                  fetch → normalize → diff vs DB → upsert + change report
                        │                    scheduled: GitHub Actions cron
                        ▼                    manual: same container locally
                Supabase (Postgres, plain relational; RLS: public read,
                service-role write) ◄── migrations in supabase/ (repo root)
                        ▼
                web: lib/api hooks → recipe search / item detail /
                materials catalog pages
```

Key decisions (flagged for review — they add repo structure):

1. **`tools/data-sync/`** — new top-level dir for the pipeline. It's not
   app code (not `web/`) and not a contract (not `shared/`): it's an
   operator tool. TypeScript + supabase-js (service key), Zod-validated
   source parsing, runs via `docker compose run` like everything else.
2. **`supabase/`** at repo root — the Supabase CLI project: SQL
   migrations (the schema IS a cross-app contract, so its home is
   top-level, referenced from shared docs), local dev via
   `supabase start` (Docker). Web and data-sync both point at it.
3. **Scheduling via GitHub Actions cron** + `workflow_dispatch` for
   manual runs — satisfies "scheduled + manual" with zero servers,
   fits the static-hosting posture; secrets hold the service key.

## Data model (migration 0001) — versioned snapshots

Plain relational, no JSONB (project discipline). **Every synced record
is keyed to a game version** (FR-012): each sync writes a complete,
immutable snapshot for one (channel, build); prior versions are never
touched. At ~1.6k blueprints per snapshot, storage is trivial and we
gain history + PTU/LIVE coexistence for free.

- `game_versions` — id PK, channel (`LIVE|PTU|EPTU|TECH-PREVIEW`),
  build (e.g. `4.9.0-LIVE.12232306`), first_synced_at, status
  (`syncing|complete`), UNIQUE(channel, build). "Latest complete LIVE"
  is the app default (FR-013).
- `materials` — PK (game_version_id, uuid); name, kind
  (`raw_resource|refined|gem|component`), unit (`scu|count`), grade
  fields (nullable until tier semantics land), image_url.
- `items` — PK (game_version_id, uuid); name, class, type, sub_type,
  grade, image_url. (Craftable outputs; crafting-relevant per scope.)
- `blueprints` — PK (game_version_id, uuid); key, output_item_uuid,
  craft_time_seconds, is_available_by_default,
  unlocking_missions_count. Composite FK (game_version_id,
  output_item_uuid) → items.
- `blueprint_ingredients` — (game_version_id, blueprint_uuid, ordinal)
  PK; kind (`resource|item`), material_uuid/item_uuid (composite FK
  within the same version), quantity NUMERIC, unit.
- `blueprint_dismantle_returns` — same shape as ingredients.
- `sync_runs` — id, game_version_id FK, started_at, finished_at,
  trigger (`manual|schedule`), status.
- `sync_changes` — run_id FK, record_type, record_uuid, change
  (`added|changed|removed`) — computed by diffing this snapshot against
  the previous build of the same channel.

Provenance: `source`, `fetched_at` on the three record tables. No
retire-in-place logic — immutable snapshots replace it: "removed"
simply means present in build N-1, absent in build N. Snapshot writes
are transactional; `status='complete'` flips last, so readers never see
a partial version (mixed-patch guard). RLS: `SELECT` for `anon`, writes
service-role only.

## Sync pipeline (tools/data-sync)

1. Fetch all blueprint pages; validate each record with Zod (schema
   drift = loud failure, not silent corruption).
2. Collect referenced material/item uuids; fetch their details from
   `/api/commodities` / `/api/items` for kind, grade, and image URLs.
3. Normalize into the relational shape; write a full snapshot under the
   (channel, build) observed in the source; diff against the previous
   build of the same channel → `sync_runs` + `sync_changes`. Re-running
   for an existing complete build is a no-op (idempotency).
4. Mixed-patch guard: if source `game_version` differs mid-run from the
   run's first-seen build, abort; `status='complete'` flips only after
   the whole snapshot lands (readers never see partial versions).
   Channel is a sync parameter (default LIVE) — PTU ingestion needs no
   schema change, only a source that serves PTU data (open item).
5. Fixtures: snapshot one blueprint page + a handful of item payloads
   into `tools/data-sync/fixtures/`; idempotency and diff tests run
   against fixtures offline (same philosophy as the desktop OCR plan).

## Web slice (proves Stories 1 & 3)

- **Global version selector** (FR-013): a `GameVersionProvider` holds
  the selected version (default: latest complete LIVE); a compact
  selector lives in the app chrome next to the patch stamp. All crafting
  hooks take the selected version id from context; query keys include it
  (cache per version).
- `lib/api/crafting.ts` — hooks: `useGameVersions()`,
  `useBlueprintSearch(name)`, `useBlueprint(uuid)`,
  `useMaterials(filter)`, `useMaterialUsage(uuid)` — all version-scoped.
- Search: fetch the compact name list (~1.6k rows), fuzzy-match
  client-side (small data, zero infra); revisit `pg_trgm` only if it
  ever outgrows this.
- Pages: `CraftingSearchPage` (search → recipe card w/ ingredients,
  tiers, craft time, unlock source, images+placeholder),
  `MaterialsPage` (catalog w/ kind filter → detail w/ reverse usage).
- Patch stamp visible on every crafting view (from `game_patches`).
- Wiki attribution notice component (image licensing).

## Phases

1. **Foundation**: `supabase/` init + migration 0001 + local stack up;
   `tools/data-sync` scaffold (Docker, Zod models from probed shapes).
2. **Pipeline**: fetch/normalize/upsert + change report + retire logic +
   fixtures/tests. Resolve T-risk #1 (images) and #2 (grade semantics)
   with real data; fold findings back into spec/schema.
3. **Web read path**: hooks + the two pages + patch stamp + attribution.
4. **Scheduling**: GH Actions cron + workflow_dispatch invoking the
   sync container with repo secrets.

## Risks / open items

- **T-risk #1 — images**: item/commodity endpoints must yield usable
  image URLs; if sparse, fall back to wiki media file lookup by name;
  worst case, placeholders ship first and images become a follow-up.
- **T-risk #2 — grade/tier semantics**: probed blueprints all show
  grade "1"; real tier model (material quality vs output grade) must be
  derived from full dataset + in-game verification; schema keeps grade
  columns nullable until then. Affects wishlist (003) quality features.
- Wiki lag after a patch (spec edge case) — patch stamp + abort guard
  cover correctness; freshness depends on the wiki's own pipeline.
- **T-risk #3 — PTU source**: the wiki API serves one current build;
  whether it (or an alternate source) exposes PTU datasets is unverified.
  The versioned-snapshot model is ready either way; worst case the
  selector shows LIVE builds only until a PTU source exists.
- Supabase project itself doesn't exist yet — local stack suffices for
  all of phases 1–3; hosted project + secrets needed only for phase 4.

## Per-app breakdown

- `supabase/` (new): schema migrations — the cross-app contract.
- `tools/data-sync/` (new): the pipeline + fixtures + tests.
- `web/`: read-side hooks and pages.
- `shared/`: closed-vocabulary docs updated from synced data (ore/
  material lists) once pipeline runs.
- `desktop/`: nothing in this feature.
