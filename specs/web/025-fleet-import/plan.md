# 025 — Fleet import: plan

## Lib (pure, tested) — `web/src/lib/fleetImport.ts`

- `isFlyableHull(v: VehicleRow)` — `production_status === 'flight-ready'`
  and not a reward variant (slug contains `-collector-` / `-btala`, or
  name contains "Wikelo", "PYAM Exec", "Alliance").
- `parseStarJump(text)` → `{ ships: ImportedShip[] } | { error }`;
  `ImportedShip = { shipSlug, variantSlug, label }` from
  `canvasItems[].itemType === 'SHIP'`; `type !== 'starjumpFleetviewer'`
  is an error.
- `normalizeKey(s)` — lowercase, strip everything but `[a-z0-9]`.
- `resolveHull(ship, hulls)` → `{ vehicle } | { reason: 'ambiguous' |
  'unknown' }`; candidates in order variantSlug, shipSlug, label; hull
  keys = name and slug minus the `mfr-` prefix; rank exact > prefix >
  suffix, shortest key wins, equal rank+length with different uuids =
  ambiguous. `'not flyable yet'` when the name matches a non-flyable
  catalog row only.
- `planFleetImport(ships, vehicles, fleet)` → `{ add: Array<{ vehicle,
  title, count }>, present: Array<{ vehicle, count }>, unmatched:
  Array<{ ship, reason }> }`, count-based merge per vehicle uuid;
  title = label when `normalizeKey(label) !== normalizeKey(vehicle.name)`.

## UI

- `AddShipDialog`: `pickable = vehicles.filter(isFlyableHull)`.
- `web/src/pages/ImportFleetDialog.tsx` (+ scss, reusing AddShipDialog
  tokens): file input (`accept=".json"`), source hint with the
  hangar.link → Export path, preview lists, confirm → sequential
  `useAddShip` mutations, close on success; error line on parse failure.
- `FleetPage`: "Import…" button beside "+ Add ship"; `VehicleRow` gains
  `slug` (select list in `useVehicles`).

## Tests

`web/tests/lib/fleetImport.test.ts`: parse (shape + wrong type),
normalisation, ranking (c8r → C8R Pisces Rescue, zeus-mkii-es exact,
prospector suffix, golem exact beats golem-ox), variant hiding,
not-flyable vs unknown, count merge with titles.
