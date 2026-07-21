# Feature 013 — Fleet stage 1 · plan

## Probed ground truth (2026-07-21)

- `GET /api/v2/vehicles?page=N&limit=100` → 295 records, LIST payload
  already carries everything: identity, manufacturer, localized labels
  (use `en_EN`), full stats blocks, `insurance {claim_time,
  expedite_time, expedite_cost}`, `ports[]` with `equipped_item_uuid`
  (matches our items catalog uuids), `images[]` (starcitizen.tools
  thumbnails), and a `version` stamp in the same channel-qualified
  format the other endpoints use → the strict mixed-build guard
  extends to vehicles unchanged.
- Game-data table convention (00001): PK (game_version_id, uuid), FK
  game_versions ON DELETE CASCADE, RLS + "public read" policy, no
  client write grants (sync runs as owner).
- `holdings.location_uuid` is FK-free → fleet ship uuids slot in as-is.

## Data model

### Migration 00029_vehicles.sql (game data)
- `vehicles`: game_version_id, uuid, name, slug, class_name,
  manufacturer_name, manufacturer_code, role, career, size_label,
  size_class, production_status, is_spaceship, cargo_capacity (SCU),
  personal_inventory_scu (source `vehicle_inventory` µSCU ÷ 1e6),
  crew_min, crew_max, health, shield_hp, speed_scm, speed_max,
  mass, insurance_claim_time, insurance_expedite_time,
  insurance_expedite_cost, msrp, image_url, source, fetched_at.
  PK (game_version_id, uuid).
- `vehicle_stats`: the deep stat blocks (sizes, speed, agility,
  afterburner, shield, emission, fuel, quantum, weaponry, seating)
  flattened into (grp, dotted key, value) rows — the `item_stats`
  pattern; **no JSONB** (00001 project discipline: plain relational).
  "Pull everything" without 50 columns; the erkul-like stage reads
  from here. PK (game_version_id, vehicle_uuid, grp, key).
- `vehicle_ports`: game_version_id, vehicle_uuid, ordinal, name,
  port_type, sub_type, size_min, size_max, editable,
  equipped_item_uuid, equipped_item_name (denormalized — not every
  default component exists in `items`). PK (game_version_id,
  vehicle_uuid, ordinal). Banked for the loadout stage; no UI yet.

### Migration 00030_fleet.sql (user data)
- `fleet`: id uuid PK default gen_random_uuid(), user_id FK users
  CASCADE, vehicle_uuid (FK-free, catalog-decoupled like holdings),
  name text default '' (custom; display falls back to vehicle name),
  recorded_build, created_at. Own-rows RLS + authenticated grants.
  The `id` doubles as `holdings.location_uuid` for equipment aboard.
- tools rls-audit: AUTH_WRITE += fleet.

## Sync pipeline (tools/data-sync)

- `source.ts`: `vehicleSchema` (strict on consumed fields, passthrough
  otherwise) + port/insurance/manufacturer sub-schemas + page schema.
- `fetch.ts`: `fetchAllVehicles(expectedBuild)` — paginated, throttled,
  MixedBuildError on version drift (same posture as locations).
- `normalize.ts`: `normalizeVehicles(records)` → VehicleRow[] (+ its
  ports), en_EN label extraction, µSCU conversion, first-image
  thumbnail, curated `stats` object.
- `db.ts`: insert both tables in `writeSnapshot`; fingerprints gain a
  `vehicle` record type (identity fields + JSON-stringified stats +
  port signature) so sync_changes tracks vehicle balance changes.
- `cli.ts`: pull after locations (`[sync] pulling vehicles…`); vehicles
  ride BOTH the enrich and no-enrich paths (list payload is complete —
  no detail fetches needed).
- Tests: fixture-based normalize test (captured record), fetch page
  handling if cheap.

## Web

- `lib/api/crafting.ts`: `useVehicles(versionId)` (new query key
  `['crafting', versionId, 'vehicles']`) — uuid, name, manufacturer,
  role, size_label, production_status, crew/cargo/speeds/hp/shield,
  insurance fields, image_url. Ports/stats not fetched in stage 1.
- `lib/api/fleet.ts`: `useFleet(userId)` (`['fleet', userId]`),
  `useAddShip`, `useRenameShip`, `useRemoveShip`. Ship display name
  helper: custom name || vehicle name.
- **FleetPage** (`/fleet`, RequireAuth; nav icon between Items and
  Trade): ship cards — image, vehicle name + manufacturer, custom name
  (inline rename, same ✎ pattern as presets), stat line (crew, cargo
  SCU, SCM/max, HP/shield), insurance line ("claim ~5 min · expedite
  ~2 min · 2,658 aUEC"), equipment aboard (item entries at the ship's
  uuid: name + q + count, remove→ Items page for edits), remove ship
  (confirm when equipment aboard: entries stay, render "(unknown
  ship)").
- **AddShipDialog**: vehicle Autocomplete (flight-ready first, then
  the rest, meta = manufacturer · role), optional custom name.
- **Items integration**:
  - `AddItemDialog`: "Where" picker offers a "your ships" group after
    storage locations; when a ship is picked, show the passive
    insurance reminder with that vehicle's claim/expedite figures.
  - `ItemsPage` entry rows + Fleet equipment list resolve ship uuids
    via the fleet map (fallback stays "(unknown location)" /
    "(unknown ship)").
  - CraftDialog, trade pickers, transit pickers: unchanged (no ships)
    per FR-3.

## Testing
Targeted: tools normalize-vehicles fixture test; web fleet display-name
helper if extracted. Full suites at wrap-up. Dev-sandbox sync run to
verify the pipeline end-to-end before calling it done.

## Risks / notes
- Vehicle `version` may lag other endpoints during wiki updates → the
  strict guard aborts the whole sync; acceptable (same failure mode as
  locations), revisit if it flaps.
- `size` / `production_status` / `type` are localized objects — always
  take `en_EN`.
- Ship uuid collisions with game locations: gen_random_uuid, negligible.
