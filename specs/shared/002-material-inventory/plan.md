# Implementation Plan: Material Inventory Core

**Spec**: `spec.md` (clarified 2026-07-18) · **Plan status**: Draft 2026-07-18

## Architecture

Everything rides on 001's rails: hosted Supabase + local PostgREST
gateway, version-scoped catalog reads, the same web conventions. New
surface: user data (first ever), written by the web app with a mocked
session until the OAuth feature lands.

```
web (mock session: seeded dev user)
  ├─ InventoryPage: by-location / by-material views, kind filters,
  │    add/edit holdings (material search → quality tier → location → qty)
  ├─ CraftingPage: + have/need per ingredient (the 003 contract)
  └─ lib/api/inventory.ts (TanStack hooks; supabase client)
        ▼
Supabase: users, holdings, holding_changes (+ trigger)  — RLS dev-mode
```

## Data model (migration 00006)

- `users` — id uuid PK (gen_random_uuid), handle text, created_at.
  **Seeded dev user with a fixed uuid** (idempotent insert in the
  migration); the web app's mock session points at it via env.
  Auth feature later maps OAuth identities onto this table — no
  migration of holdings needed.
- `holdings` — id PK; user_id FK→users; **subject**: material_uuid XOR
  item_uuid (edge-table pattern from 001); location_uuid;
  **quality smallint null** (materials: tier index 0–7 per the
  quantization model; items: grade 1–4; null = unspecified); quantity
  numeric > 0; unit; recorded_build text (the game build active when
  recorded, FR-006); created/updated timestamps.
  Merge semantics = UNIQUE NULLS NOT DISTINCT
  (user_id, material_uuid, item_uuid, location_uuid, quality).
- `holding_changes` — append-only: user_id, subject/location/quality
  copy, change (`created|updated|deleted`), quantity_before/after,
  changed_at. **Written by a plain SQL trigger on holdings** — the log
  cannot be bypassed by a buggy client, and it is the event stream the
  desktop sync will consume later (FR-009).

**Soft references by design**: holdings carry catalog uuids +
`recorded_build`, but NO hard FK into the versioned catalog tables —
a `--force` catalog re-sync deletes and rewrites version rows, and a
hard FK would either cascade-wipe user holdings or block the sync.
Strict catalog-only (FR-005) is enforced at the write path in the app
(and later at the API layer), not by FK. Display resolves names against
the selected version, falling back to any version containing the uuid,
flagging the row "legacy" if none (FR-006/SC-004).

**RLS dev-mode** (explicitly temporary, FR-007): anon may SELECT/
INSERT/UPDATE/DELETE rows whose user_id equals the seeded dev user.
The OAuth feature replaces these policies with `auth.uid() = user_id`.
Marked in-migration with a loud comment.

## Web slice

- `lib/session.ts` — mock session: DEV user id from
  `VITE_DEV_USER_ID` (defaults to the seeded uuid). The only place the
  app learns "who am I"; the OAuth feature swaps its internals.
- `lib/api/inventory.ts` — `useHoldings()` (all, with client-side
  grouping), `useUpsertHolding()` (read-merge-write on the unique
  triple; sums quantities on merge), `useDeleteHolding()`,
  `useHaveNeed(blueprintUuid, locationUuid?)` — resolves a recipe's
  ingredients against holdings (raw ≠ refined; surfaces raw as
  "refinable toward" via refines_to, FR-004).
- `useQualityTiers(materialUuid)` — from material_quality_tiers, feeds
  the quality picker (shows the ore's actual constant values).
- `InventoryPage` — master list with by-location/by-material toggle +
  kind filter; add/edit inline form: fuzzy material/item search (reuse
  001 fuzzy), quality-tier picker, fuzzy location search, quantity.
- `CraftingPage` — ingredient rows gain have/need chips (uses
  useHaveNeed); this is the visible 002↔003 contract.
- Query keys: inventory keys are NOT version-scoped (holdings span
  patches) but include the user id.

## Phases

1. Migration 00006 (users + seed, holdings, changes trigger, dev RLS)
   + integration tests in the data-sync pg harness (trigger behavior,
   merge constraint).
2. Web data layer: session stub, inventory hooks + merge logic tests.
3. InventoryPage (both views, add/edit/delete, quality picker).
4. Have/need: hook + CraftingPage integration + unit tests
   (SCU vs count, raw vs refined).
5. Docs/tasks sweep; hosted migration applied via sync `--apply-migrations`.

## Risks / notes

- Quality for refined materials: the quantization table is extracted
  from ore deposit data; whether refined output carries the same tier
  values in-game needs verification — the column accepts it either way.
- The permissive dev RLS means anyone holding the public URL + anon key
  could write dev-user rows. Acceptable pre-launch (URL unshared);
  lockdown is a hard prerequisite of the public-launch/auth feature.
- T21 (least-privilege sync credential) unchanged by this feature but
  grows in importance once user tables exist next to sync tables.

## Per-app breakdown

- `supabase/`: migration 00006.
- `web/`: session stub, hooks, InventoryPage, CraftingPage have/need.
- `tools/data-sync`: none (tests reuse its pg harness only).
- `desktop/`: none — but holding_changes is the future sync inbox.
