# 010 — SCMDB Sync Sink receiver

## What & why

SCMDB (scmdb.net) tracks mission progress, reputation, and blueprint
awards — territory Bosun deliberately never enters. Players who hunt
rep/BPs keep SCMDB open anyway, and mark blueprints "owned" there
(manually, via their Log Watcher, or on BP-mission completion).

SCMDB offers **Sync Sinks**: up to 5 user-configured HTTPS endpoints
that SCMDB *pushes* activity to ("Mirror your SCMDB activity to
external tools… Each sink is an HTTPS URL you control — SCMDB never
reads back"). This is a sanctioned, user-controlled export channel —
no scraping, no ToS concerns.

Bosun should be able to act as such a sink: a user pastes a
Bosun-issued URL into their SCMDB profile, and their owned-blueprint
marks flow into Bosun's `blueprint_flags` (feature shipped with the
crafting polish session, 2026-07-20) automatically.

## Requirements

### Integrations framework (Settings)

- Settings gains an **Integrations** tab listing every integration
  (only SCMDB for now) with its enabled/disabled status.
- Each integration has a dedicated page (`/settings/integrations/scmdb`)
  with verbose, screenshot-illustrated instructions — average Joe with
  zero tech knowledge must be able to complete the setup.
- Track whether the user has *ever* used the integration (a row exists
  once enabled, kept on disable). If never used, the crafting library
  shows an info panel on top pointing to the integration — including a
  good word on how SCMDB's mission/BP tracking is superior to ours.
  The panel never shows again once the user has enabled it, even
  after disabling — they know, and they know where to find it.

### Replica mode (integration enabled)

- Bosun acts strictly as a replica **for owned marks**: shown but not
  modifiable; the disabled control carries the tooltip "Governed by
  your selection on scmdb.net — we copy any changes you make there."
- Favorites are NOT part of the sync (verified 2026-07-20: SCMDB's
  sink exports no favorites — profile events carry identity fields
  only) and stay locally editable at all times.
- Enabling warns that local owned markings will be discarded in favor
  of SCMDB's — but only if the user actually has any (no need to
  scare them if they don't). Favorites are untouched.
- Disabling asks whether to keep the mirrored owned marks or wipe
  them clean; favorites survive either choice.

### Sink plumbing

- Enabling mints a personal sink URL containing an opaque secret
  token; the page shows it with a copy button and instructions (check
  only the **Blueprints** push event). Disabling deactivates the URL.
- Incoming `blueprint.owned.added` / `blueprint.owned.removed` events
  set/clear the `owned` flag on the matching blueprint.
- `blueprint.snapshot` (fired on initial sync or manual resync)
  reconciles the full owned set — the recovery path, since delivery is
  fire-and-forget with no retries.
- Events must be deduplicated by `event_id` and may arrive out of
  order (`ts` decides).
- Blueprint matching: SCMDB sends its `tag` (same game-data extraction
  as our `blueprints.key`, e.g. `BP_CRAFT_AMRS_LaserCannon_S1`) plus
  `product_name` as fallback. Unmatched tags are kept (logged) so a
  later catalog sync can resolve them, not dropped.
- Favorite flags are Bosun-only (SCMDB blueprint events cover owned;
  nothing else is exported through their sink).

## Out of scope

- Mission/rep/profile events (Bosun never touches mission progress).
- Pushing Bosun changes back to SCMDB (their design is one-way).

## Resolved questions (live-verified 2026-07-20 on the dev sandbox)

- Profile push carries identity only (`display_name`, `rsi_handle`,
  `orgs`, all privacy-gated) — **no favorites**. Consequence: replica
  mode governs owned only; favorites stay locally editable.
- Live `tag` values match our `blueprints.key` — the first real
  snapshot resolved 86/86 owned blueprints.
- Receiver is a Supabase Edge Function (`scmdb-sink`, deployed
  `--no-verify-jwt`); real deliveries landed fine.

## Wire format (captured 2026-07-20 from scmdb.net/docs/sync-sink-schema.md)

- POST, `Content-Type: text/plain` (CORS workaround — body is JSON).
- Auth: the URL itself is the credential (opaque token in path);
  "Treat as a secret — anyone with this URL can write to that
  endpoint as you."
- Any 2xx accepted, response body ignored; no retries.
- Only LIVE/HOTFIX activity is pushed; PTU stays local.
- Envelope: `{ schema: 1, event_id, event, user: { id, handle }, ts,
  payload }` — `user.id` is their Supabase UUID (join key), `schema`
  bumps only on breaking changes.
- `blueprint.snapshot` payload: `{ owned: [{ tag, product_name }] }`.
- `blueprint.owned.added` payload: `{ tag, product_name, source }`
  with source ∈ manual | watcher | auto-bp-complete.
- `blueprint.owned.removed` payload: `{ tag, product_name }`.
- Tag → metadata enrichment via their public dumps
  (`scmdb.net/data/latest.json` manifest) — the same source our
  catalog sync already consumes.
