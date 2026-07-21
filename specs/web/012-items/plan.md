# Feature 012 — Items · plan

## Ground truth (audited 2026-07-21)

- **No migration needed.** `holdings` already accepts item rows
  (`item_uuid` XOR `material_uuid`, `unit='count'`, quality 0–1000 since
  00007 — whose comment literally anticipated blended fabricator
  output). RLS, grants, the `holding_changes` audit trigger, transit
  cargo, and `trade_lines` all already model items.
- The sole holdings reader is `useHoldings()` (`lib/api/materials.ts`);
  all downstream consumers are in-memory. Sell dialog, transits,
  logistics view, trade log, and every mutation (merge keys, rollback)
  are **already item-safe** — they carry `item_uuid`/`unit` through and
  resolve names from the items catalog.
- Gem holdings are ALREADY stored as item rows and surface in Materials
  via `items.commodity_uuid → material`. The Items context must exclude
  commodity-mapped items.
- Breakages to fix while adding the feature:
  - `assessHoldings` (`lib/trade.ts:122`) would count item value in the
    Trade-Market grand total with no visible row → exclude non-gem item
    rows there (valuation is stage 2).
  - Buy side of `TradeDialog` hardcodes `material_uuid`/`'scu'`
    (`TradeDialog.tsx:322-329`) → gains the Items mode.
- Query keys: reuse `queryKeys.materials.holdings(userId)` — Items reads
  the same cache; every existing mutation already invalidates it.

## Modules

### 1. `lib/itemBrackets.ts` (+ tests)
UEX bracket ladder as data: `[{key, label, min, max}]` for ≤499,
500–599, 600–699, 700–799, 800–899, 900–949, 950+ (matching
`market_price_averages.quality_tier` 1–7 semantics; q0 folds into ≤499
for display). `bracketFor(quality|null)` — null/unspecified counts as
500 (the loot default rationale). Pure, tested.

### 2. `lib/craftConsumption.ts` (+ tests)
`planCraftConsumption(holdings, ingredients, locationUuid, units)` →
`{ decrements: [{holdingId, take}], shortfalls: [{name, required,
tracked}] }`. Ingredient = `{material_uuid|item_uuid, name, qtyPerUnit,
quality}` from blueprint slots × configurator slot qualities.
Draw order per ingredient at the location: exact-quality rows first,
then null-quality rows; **never** other-quality rows (they count as
untracked → shortfall warning). Pure, tested.

### 3. `pages/ItemsPage.tsx` + `.module.scss`
- Route `/items` (RequireAuth, same pattern as `/trade`,
  `App.tsx:63-67`); NavLink in `Layout.tsx` after Materials.
- Data: `useHoldings()` filtered to `item_uuid` rows whose catalog item
  has **no** `commodity_uuid`; joined with `useItems` (names, taxonomy)
  and locations.
- Table: dense crafting-library styling. Row per item: name (+ muted
  type/subtype), 7 bracket count columns (muted n/a-style empties,
  ≤499 column de-emphasized), total count.
- Row expands to entries: quality (`q###` mono), location, count, edit
  quantity / delete via existing `useSetHoldingQuantity` /
  `useDeleteHolding`.
- `FilterBar` facets over taxonomy (type/subtype/class) + search, same
  `lib/facets.ts` machinery as the crafting library.
- Header actions: **Add item** (dialog below) and **Craft** (link to
  `/crafting` — the actual craft action lives on the detail page).
- Empty state explains the cherry-picking philosophy in one line.

### 4. `AddItemDialog` (loot/manual path)
Search-filtered item picker (excluding commodity-mapped items),
quality input default **500**, count, location select. Creates via
`useUpsertHolding` (`unit:'count'`). Disabled-submit reason hints per
the established dialog convention.

### 5. Craft on `CraftingDetailPage`
- **Craft** button beside Reset in the modeBar. Enabled in precise mode
  only; in range mode disabled with reason "switch to precise quality
  to craft".
- `CraftDialog`: units (default 1), output quality prefilled with the
  plain-mean quality (editable — game may disagree), fabricator
  location select, consumption preview table (ingredient, required =
  slot qty × units, tracked-at-location, shortfall warning rows),
  tolerate-shortfall copy. Confirm runs decrements (by holding id,
  reusing the sell-style decrement pattern) + upserts the output entry,
  then invalidates `materials.holdings`.
- New mutation `useRecordCraft` in `lib/api/items.ts` (decrements +
  output upsert; no new tables).

### 6. Trade integration
- `TradeDialog` buy: mode toggle Materials | Items. Items buy line:
  item picker (non-commodity items), quality (default 500), count,
  unit price. `BuyLine` grows the item variant; `useRecordBuy` already
  lands cargo unit-aware via `mergeCargoIntoHoldings`.
- `TradeDialog` sell: section headers Materials / Items in the stock
  picker (rows already item-safe).
- `assessHoldings`: skip non-gem item rows with a stage-2 comment.
- `TradeLogView`: verify item lines render (audit says they do:
  name from catalog, `×count` unit) — no change expected.

## Testing
Targeted only (per cadence): `itemBrackets.test.ts`,
`craftConsumption.test.ts`, plus a small aggregation test for the
Items page grouping if extracted as a pure helper. Full suite before
wrap-up.

## Risks / notes
- Gems: excluded from Items by `commodity_uuid` — single authoritative
  rule, used by page, picker, and buy mode alike.
- Craft in range mode intentionally unsupported (a range is a plan,
  not a run).
- Item ingredients in blueprints (if any slot is item-kind) consume
  item holdings by the same planner — the planner is subject-agnostic.
