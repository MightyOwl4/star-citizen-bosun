# 033 — plan

Web only, no migration. Key code facts: TradeDialog.tsx (812 l) holds
both modes; sell rows already carry item_uuid (subjectName/priceUuids
resolve items; UEX gear brackets are item-keyed so prefill works); buy
is material-only (`BuyRow.material`, `item_uuid: null` hardcoded);
`useRecordSell`/`useRecordBuy`/`mergeIntoTransitCargo` are
subject-agnostic. `trade_lines` check: material lines are unit='scu'
(piece display is derived via `commodityUnit`, never stored), item
lines unit='count'.

## Helpers

- `lib/holdingKind.ts` += `materialKindOf(m, rawFor): 'material' |
  'commodity'` (craftingFamilyFor !== null → material) — the buy-pool
  splitter; tested.
- `lib/stash.ts` += `tradableItems(items)` — extract StashPage's
  `addableItems` rule (no '(unnamed)', no PLACEHOLDER, no gem twins);
  StashPage reuses it; tested.

## TradeDialog

- Props: `mode` → `initialMode: 'sell' | 'buy' | null`; new
  `initialKind?: HoldingKind | null`, `commodityMaterials:
  MaterialRow[]`, `pieceUuids: Set<string>`. Internal `mode` state;
  null renders the chooser screen (two large Sell… / Buy… buttons).
- Sell: kind switch (Segmented allowEmpty) + name filter
  (fuzzyScore ≥ WORD_START_SCORE) over sellRows, both sources; pin
  rule + `.pinnedSep` exactly like NewTransitDialog; `sellPicks`
  stays derived from `takes` over the full row set.
- Buy: `BuyRow` gains `item: ItemRow | null` (xor material). Picker
  hits per kind: material → `resources` (unchanged), commodity →
  `commodityMaterials` (auto quality '0', disabled input, SCU lines;
  qty placeholder 'pcs' when in `pieceUuids`), stash →
  `tradableItems(items)` (fixed q500 chip, count lines, price per
  piece), null → merged. Kiosk q0 forcing applies to material rows
  only. `buyValidated` emits item lines `{item_uuid, quality: 500,
  unit: 'count'}`.

## Entry points

- `pages/TradeLauncher.tsx` (new): self-contained ghost `Trade`
  button + dialog — gathers the same hooks TradePage does (holdings,
  transits, prices → buildPriceBook, materials/items/tiers/locations,
  aggregateCraftingMaterials, aggregateCommodities) and mounts
  `TradeDialog initialMode={null} initialKind={...}`.
- MaterialsPage / StashPage / CommoditiesPage: `<TradeLauncher
  initialKind=… />` in the TabStrip action slot beside ⇄ Transfer.
- TradePage: pass-through updates (`initialMode={dialog}`, the two
  new props).

## Tests

- holdingKind.test.ts: `materialKindOf`; stash.test.ts:
  `tradableItems`.
- New `tests/pages/TradeDialog.test.tsx` (mock `@/lib/api/trade`
  mutations + LocationPicker): chooser swaps to a mode; sell kind
  switch narrows + entered take pins when filtered out; buy stash
  mode picks an item → fixed q500, payload `{item_uuid, quality:
  500, unit: 'count'}`; commodity pick auto-q0.

## Verification

`docker compose run --rm web sh -c "npx tsc -b && npx vitest run
tests/lib/trade.test.ts tests/lib/holdingKind.test.ts
tests/lib/stash.test.ts tests/pages/TradeDialog.test.tsx
tests/pages/TradeMarketView.test.tsx
tests/pages/NewTransitDialog.test.tsx"` (web stopped, pipefail);
user smoke per tasks.md T07.
