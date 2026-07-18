# 003 — Mining & scan data (shared)

## What & why

Players deciding *where to mine* and *what a scanned rock is worth* need
the numbers the game exposes indirectly: scan signatures, ore handling
characteristics (instability, resistance, volatility, density), where
each ore spawns and at what odds/quality, and what rocks are made of.
Community tools (Strata's ore reference, orefinder-style maps) prove the
value; Bosun's vision item #7 calls for exactly this.

Discovery (2026-07-18): the SC Wiki API commodity **details we already
fetch every sync** carry all of it — per-commodity scalars
(`signature`, `density_g_per_cc`, `instability`, `resistance`,
`volatility`, `volatility_health_decay_per_second`) and a `locations[]`
tree with spawn probabilities, per-location quality ranges, and rock
archetypes (`resources[]`) including cluster shapes and per-material
composition percentages. Today we parse only quality quantization out of
that tree and discard the rest. This feature stores it.

## Requirements

- FR-020: materials carry the six mining/scan scalars (nullable — most
  commodities have none).
- FR-021: per (material, location) spawn odds: group probability,
  relative probability, quality min/max. Versioned like all catalog data.
- FR-022: deposit (rock archetype) catalog: cluster shape/probability,
  rock-level signature, and ordered constituent list with quality stats
  and min/max composition percentages. A material may appear twice in
  one rock (primary + secondary slot) — ordinal, not uuid, keys the row.
- FR-023: deposit placements: which locations spawn which archetypes.
- FR-024: ingestion is part of the existing sync (6-hourly cron) — no
  new endpoints, no extra fetches, no scraping.
- FR-025: rows referencing locations/materials absent from the snapshot
  are dropped and counted in the sync log, never inserted dangling.

## Non-goals (this cut)

- No UI beyond what exists (feature food for ore-reference/orefinder
  pages later).
- No change-report (sync_changes) entries for odds/deposit rows — they
  are bulk analytics; the material fingerprint does gain the new scalars
  so material-level changes still surface.
- `areas`, `harvestable_setup`, and `methods` payload branches: deferred.

## Clarifications

- User direction (2026-07-18): "their cards do contain good mining
  information — scan signatures, instability, resist, density,
  composition. We should really expand this to a sync task and ingest it
  somewhat regularly." Regularity = existing cron cadence.
