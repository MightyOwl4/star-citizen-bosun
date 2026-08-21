# 023 — Commodities: plan

## Lib (pure, tested)

- `web/src/lib/materialFamily.ts` — NEW: `rawForMap(materials)` +
  `craftingFamilyFor(m, rawFor): 'mineral' | 'hand' | null`, extracted
  verbatim from `aggregateCraftingMaterials`'s inline gate (incl. the
  Inert/Mixed EXCLUDED list, which returns null → they fall through to
  Commodities). `aggregateCraftingMaterials` switches to the helpers;
  zero behavior change there.
- `web/src/lib/commodities.ts` — NEW:
  - `isCommodity(m, rawFor)` per spec §Membership.
  - `aggregateCommodities(holdings, materials): CommodityStockRow[]` —
    one row per catalog commodity (held or not), per-location sums
    quality-agnostic, `perLocation` qty DESC, rows name ASC.
  - `LOCATION_CELL_CAP = 5`, `splitLocationCells(perLocation, cap)` →
    `{ shown, restQty, restCount }` (round2 on restQty).

## UI

- `web/src/pages/CommoditiesPage.tsx` + module.scss — thin container
  (MaterialsPage shape): version guard, useMaterials/useLocations/
  useHoldings, StorageTabs with `+ Add` action, name filter
  (Autocomplete, WORD_START_SCORE) + picked-chip, meaningfulOnly
  toggle seeded from `prefs.meaningfulRowsDefault`, CommoditiesView,
  AddCommoditiesDialog. Accent `--accent-ledger`, 1200px shell.
- `web/src/pages/CommoditiesView.tsx` + module.scss — props-driven
  table (rows, locationsByUuid): name · ≤5 fixed-width location cells
  (ellipsis + title) · overflow tail · total · pin → per-location
  dialog (StashPage locRow variant, qty DESC, footer total).
- `web/src/pages/AddCommoditiesDialog.tsx` + module.scss —
  BulkAddDialog shell minus quality: LocationPicker header, rows of
  commodity Autocomplete × quantity, SCU/cSCU switch, writes
  useUpsertHolding at `quality: SHOP_QUALITY` (0), unit 'scu'.

## Wiring

- StorageTabs: `{ to: '/storage/commodities', label: 'Commodities' }`
  after Stash.
- App.tsx: RequireAuth route in the /storage block.
- robots.txt: covered by the existing `/storage` prefix — no change.
- Settings copy: meaningful-rows preference text goes plural
  ("Storage tables…").
- changelog.ts: new head entry 0.4.8 "The Ranta Dung Club".

## Tests

- `tests/lib/commodities.test.ts` — predicate in/out fixtures
  (incl. the Inert un-veto), aggregation ordering/quality-agnostic
  sums/zero rows, splitLocationCells math.
- `tests/pages/CommoditiesView.test.tsx` — plain-render fixtures:
  cell order, tail only on overflow, dialog contents, disabled pin.
- `tests/lib/api/materials.test.ts` must stay green (family
  extraction is behavior-neutral).
