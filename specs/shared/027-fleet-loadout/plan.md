# 027 — Fleet loadout: plan

## Context

Fleet has a registry (013) and an importer (025). Next: a **ship detail
page** — hero image, header, base stats on the left, a loadout widget
on the right — where a port can hold either a **Stash holding** (linked:
the holding physically moves aboard) or a **loose catalog item** (no
inventory, no reservation — "no force on Earth" makes anyone track
mining modules just to configure a loadout). Rules from the user:

- A stash item equipped to a ship stays on the Stash grid; its location
  breakdown lists the ship (name/title) as the row.
- A ship with inventory-linked equipment cannot be deleted until those
  parts are unequipped; unequipping asks for a location (physicalised
  components can be handled anywhere in game).
- Equipping offers two pools: your looted/crafted components, and the
  game library.
- Delete and edit live on the ship page, not on the cards.

Findings that shape it: `holdings.location_uuid` has no FK (a ship id is
already a valid "where"); `vehicle_ports` (5,669 rows, editable flag,
size range, stock item) and `vehicle_stats` are synced but unread;
`items` holds only blueprint-derived rows, so the "game library" needs a
catalog pass for the port-relevant types (wiki `/v2/items?filter[type]=`
works, probed 2026-08-23); there is no holding-move mutation and no
shared location-name resolver that knows ships.

## Decisions (v1 scope)

- **Ports in v1**: the editable *component* ports — Shield, Cooler,
  PowerPlant, QuantumDrive, Radar — plus WeaponGun ports. Missiles,
  gimbals/turret bases, armor, paint and the nested mining-laser /
  module ports (not in the wiki port data) are out; listed read-only
  with their stock item.
- **Game library** = full wiki catalog for exactly those item types
  (~1–2k rows), fetched from the list endpoint (no per-item enrich
  needed: name, class, type, sub_type, grade, size, images come with
  the list). Stored in the same `items` table and snapshot.
- **Equip from Stash moves the holding aboard**: one unit leaves its
  location and lands at `location_uuid = ship.id` (the existing
  merge-key semantics make repeat equips of identical parts one
  holding with quantity n). The loadout row links the aboard holding.
- **Unequip** of a linked part asks for a destination location; the
  unit moves there and the port reverts to stock (or empty if the stock
  item was cleared). Loose parts just clear.
- **Delete ship** is refused while any holding sits aboard (linked or
  legacy "equipment aboard"); the page says which.
- Card click → ship page. Rename/delete only there.

## Schema — `supabase/migrations/00045_fleet_loadout.sql`

- `fleet_loadout (ship_id uuid references fleet(id) on delete cascade,
  port_ordinal int, item_uuid uuid not null, holding_id bigint null
  references holdings(id) on delete set null, quality smallint null,
  updated_at timestamptz, pk (ship_id, port_ordinal))`. RLS own-rows via
  `exists (select 1 from fleet f where f.id = ship_id and f.user_id =
  auth.uid())`, grants to authenticated; rls-audit `AUTH_WRITE` +=
  `fleet_loadout`.
- `move_holding(p_holding_id bigint, p_quantity numeric, p_location_uuid
  uuid) returns bigint` — security invoker, checks ownership, raises on
  qty ≤ 0 or > held, decrements (deletes at 0) and upserts the unit at
  the target through the same merge key as `upsert_holding` (00042).
  Returns the destination holding id.
- Apply to hosted immediately.

## Sync — `tools/data-sync`

- `fetch.ts`: `fetchCatalogItems(types: string[])` over
  `/v2/items?filter[type]=T&limit=100&page=N` (page schema in
  `source.ts`: uuid, name, class_name, type, sub_type, grade, size,
  manufacturer.name, images).
- `normalize.ts`: `mergeCatalogItems(snapshot, records)` — adds stubs
  for unknown uuids (type/sub_type/grade/size/image filled from the
  list), never overwrites blueprint-derived rows; a `CATALOG_ITEM_TYPES`
  constant = the v1 port types. Enrich skips these uuids (they are
  complete) — pass the set to `cli.ts`.
- `db.ts`: no change needed (plain insert, Map-deduped; first run emits
  ~2k `sync_changes` `added` rows — fine).
- Tests: fixture page for one type in `fixtures/`, normalize test for
  merge-not-overwrite.

## Web

### Data layer
- `types/crafting.ts`: `VehiclePortRow`, `VehicleStatRow`; `FleetLoadoutRow`.
- `lib/api/crafting.ts`: `useVehiclePorts(versionId, vehicleUuid)`,
  `useVehicleStats(versionId, vehicleUuid)` (server-filtered, enabled
  when both set).
- `lib/api/fleet.ts`: `useLoadout(shipId)`, `useEquipPort` (loose:
  upsert row; from stash: `move_holding` 1 unit → ship, then upsert row
  with `holding_id`), `useUnequipPort({ shipId, port, destination? })`,
  `useRemoveShip` gains the aboard guard (client-side check + the page
  never offers delete while blocked). All holding changes go through
  `holdingsChanged(qc, userId)`.
- `lib/locationNames.ts` (pure): `buildLocationNames(locations, fleet,
  vehicles)` → `Map<uuid, { name, kind: 'location' | 'ship' }>` —
  the one resolver Stash and the ship page share.
- `lib/loadout.ts` (pure, tested): `LOADOUT_PORT_TYPES`, `portAccepts
  (port, item)` (type match incl. WeaponGun ↔ Turret/GunTurret ports,
  size within range), `loadoutView(ports, loadout, items, holdings)`
  → per-port `{ port, stock, equipped: { item, source: 'stash' |
  'loose' | 'stock', holding? } }`, `stashCandidates(port, holdings,
  items, shipId)` (qty > 0, not already aboard), `catalogCandidates
  (port, items)`, `deleteBlockers(shipId, holdings)`.

### Pages
- Route `/fleet/:shipId` → `pages/ShipPage.tsx` (+ scss):
  - **Hero**: the vehicle image full-width (object-fit cover, capped
    height), gradient into the page.
  - **Header row**: model name, inline-editable title (the same
    rename affordance as before, but here), manufacturer · role · size
    · crew · cargo; actions: Rename, Remove (disabled with the reason
    while parts are aboard).
  - **Left — Base stats**: table from `vehicles` + `vehicle_stats`
    (speeds, HP, shield, cargo, insurance claim/expedite) — the stats
    the cards dropped, in one place.
  - **Right — Loadout**: ports grouped by type; each row: port name,
    size, the equipped item (name, q if from stash, source tag:
    "stash" / "loose" / "stock"), actions: Equip…, Unequip. Read-only
    groups for the out-of-scope port types.
  - `EquipDialog`: two sections — *Your stash* (matching holdings with
    quality and quantity, location) and *Game library* (catalog items,
    fuzzy search, size/grade shown) — plus "Stock: <name>" restore.
  - `UnequipDialog`: `LocationPicker` over `storageLocationsOf` (+
    recents) when the part is stash-linked; plain confirm otherwise.
- `FleetPage`: cards navigate to the ship page; "equipment aboard"
  line stays as a summary (count + top items).
- `StashPage` `LocationsDialog`: use `buildLocationNames`; ship rows
  read "aboard <title or model>" with a ship glyph.
- Changelog: one 0.5.x entry ("Fleet — ships get a page") when the
  user lifts the Fleet hold; not added now.

### Tests
- web `tests/lib/loadout.test.ts` (accepts, view, candidates,
  blockers), `tests/lib/locationNames.test.ts`; `ShipPage` smoke test
  (render with mocked hooks: hero, stats, a port row, delete disabled
  with reason).
- tools: catalog-items normalize test; rls-audit green; `db.test.ts`
  round-trip unchanged.

## Order

1. Sync: catalog items for the v1 types → first run on hosted (so the
   library exists before the UI does).
2. Migration 00045 → hosted.
3. Web data layer + pure libs + tests.
4. ShipPage + dialogs + Fleet card navigation + Stash naming.
5. Smoke with the user's Prospector: equip a crafted shield from Stash,
   see it under "aboard Prospector" on Stash, try delete (blocked),
   unequip to a location, delete.

## Verification

`docker compose run --rm tools npm run test:run` (targeted:
normalize, rls-audit, db); `docker compose run --rm web sh -c "npx tsc
-b && npx vitest run tests/lib/loadout.test.ts
tests/lib/locationNames.test.ts tests/pages"`; hosted migration
applied; `npm run sync -- --channel LIVE` once with the catalog types
and a row count check on `items` by type.
