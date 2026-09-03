# 032 — plan

Web only. No migration (holding_changes already logs material rows;
the web query was the only gate).

## Shared pieces

- `components/Segmented/Segmented.tsx` (+ scss) — generic segmented
  group `{ options, value: V | null, onChange(V | null), allowEmpty?,
  ariaLabel }`; clicking the active segment with `allowEmpty` clears
  it. Styles lifted from NewTransitDialog's `.meansSeg` block. New
  usages only; existing hand-rolled segments untouched.
- `lib/holdingKind.ts` (pure, tested) — `HoldingKind`, `KINDS`,
  `KIND_LABEL`, `buildKindContext(materials, items)` (rawForMap +
  gem item→commodity map via `uniqueItemByCommodity`),
  `holdingKindOf(h, ctx)`:
  - gem item rows resolve through their commodity material and take
    the material-side classification (gems display under Materials);
  - other `item_uuid` → `stash`;
  - material: `isCommodity` → `commodity`; `isShopRefined && q ===
    SHOP_QUALITY` → `commodity` (user call — no dual); else
    `material`; unknown material uuid → `material`.

## Transfer box — `pages/NewTransitDialog.tsx`

- New prop `initialKind?: HoldingKind | null`; state `kind`,
  `nameQuery`. Kind context built from the existing
  `materialsByUuid` / `itemsByUuid` props' values.
- Filter row between To and the stock list: `Segmented` (allowEmpty)
  + search input (`fuzzyScore` ≥ `WORD_START_SCORE`).
- Render `[...loadedButExcluded (pinned, divider), ...matching]`;
  `picks` keeps deriving from `takes` over `atOrigin` so hidden loads
  still submit.

## Entry points — storage pages

- `TabStrip.module.scss` `.tabAction` → inline-flex + gap (slot holds
  two buttons).
- MaterialsPage / StashPage / CommoditiesPage: `⇄ Transfer` ghost
  button before Add; local `transitOpen` mounts `NewTransitDialog`
  with `initialKind` material/stash/commodity; add any missing inputs
  (CommoditiesPage: `useItems`; check locations per page).

## History

- `lib/api/history.ts`: select gains `material_uuid`; drop
  `.not('item_uuid','is',null)`; rename `useItemHistory` →
  `useHoldingHistory`. `HoldingChangeRow` gains `material_uuid`.
- `lib/history.ts`: `historyRows` gains materials/kind context;
  `HistoryRow` gains `kind`; material rows resolve names via
  `displayMaterialName` and deltas via `commodityUnit(m)` (count for
  piece goods, else SCU — no unit column on holding_changes);
  `filterHistory` gains `kind`.
- `HistoryPage` passes `useMaterials`; `HistoryView` adds the
  `Segmented` kind switch, `kind` URL param (validated), "Item"
  column → "What", copy updates (items-only wording).

## Tests

- New `tests/lib/holdingKind.test.ts`,
  `tests/pages/NewTransitDialog.test.tsx` (kind switch, deselect,
  name filter, pinned loaded row, submit count).
- Extend `tests/lib/history.test.ts` (material rows: name/kind/SCU
  delta; kind filter) and `tests/pages/HistoryView.test.tsx` (kind
  switch + URL param).

## Verification

`docker compose run --rm web sh -c "npx tsc -b && npx vitest run
tests/lib/holdingKind.test.ts tests/lib/history.test.ts
tests/lib/logistics.test.ts tests/pages/NewTransitDialog.test.tsx
tests/pages/HistoryView.test.tsx tests/pages/LogisticsView.test.tsx"`
(web container stopped for the run); user smoke per tasks.md T07.
