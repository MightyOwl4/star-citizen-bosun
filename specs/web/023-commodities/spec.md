# 023 — Commodities (Storage tab)

**Status**: approved 2026-08-20 · **Scope**: web

## Why

A large slice of the catalog is invisible in the app: materials with no
quality ladder, no refine link, and no crafting use — the things you
gather, buy, haul, and sell as-is. The gap was first noticed as the
"Ranta Dung club" (27 forage/vice/food gatherables, parked 2026-08-12)
and widened on un-parking (2026-08-20) to the full tradeable-commodity
universe (~130 materials): gases, halogens, alloys, synthetics,
processed goods (Quantum Fuel, Medical Supplies…), food, vice,
organics, waste, ship-ammo bulk supplies. None of these can even be
ADDED today — the Materials view's aggregation gate drops them and the
bulk-add pool is built from its rows.

Storage (020) planned for this: "the tab appears when the Ranta-club
feature lands." Special quality tiers (018) reserved the data shape:
every commodity carries a synced q0 "shop" tier row, and the spec
explicitly named the club as the future "fits neither gradation" set.

## What

A fifth Storage tab, **Commodities** (`/storage/commodities`):

- **One row per commodity, no quality columns** — quality is
  non-existent for this set; the Materials-style tier split is
  senseless here (user decision).
- **Per-location breakdown in the row**: fixed-width cells
  `{location} {qty}`, ordered by quantity DESC left→right, per row.
  At most 5 location cells; overflow folds into
  "and {X} scu at {Y} other locations".
- **Total** column next-to-last; the last column opens the full
  per-location table (dialog, same idiom as Materials/Stash).
- **Full catalog listed** (name A→Z) with the shared "meaningful rows
  only" toggle hiding zero rows (user decision: Materials-style, not
  held-only).
- **Add flow**: a commodities add dialog (location + rows of
  commodity × quantity, SCU/cSCU). No quality control anywhere.

## Membership (decisions folded in)

A catalog material is a commodity when ALL hold:
1. It is not a Materials-view row (not mineral-family, not a
   harvestable gem) — the shared family gate decides.
2. `kind !== 'refined'` (refined encodes refine-linked OR
   blueprint-consumed — those belong to the crafting pipeline).
3. Its base display name is non-blank (drops the source's junk
   " (CleanAir)" / " (Organic)" / " (ProcessedGoods)" rows).
4. Its category is not a source placeholder (HeatPlaceholder,
   PowerPlaceholder, LifeSupportPlaceholder).

**Inert Materials and Mixed Mining are INCLUDED** (user decision
2026-08-20): the earlier veto was about the crafting Materials view;
sellable refinery byproducts belong on this shelf. They remain
excluded from Materials.

## Data model

**No schema change.** Commodity holdings are ordinary `holdings` rows
at **`quality = 0`** — 018's synced shop-tier fact ("shop/hauling/quest
commodity stock") is the canonical quality for this set. The 00032
quality-required constraint stands untouched; `upsert_holding()` (00042)
merges on the standard key. The holdings XOR check forces the nominal
`'scu'` label on material rows, but **hand-gathered goods count in
pieces** (user call 2026-08-20): pieces = the wiki's `has_harvestables`
flag OR the curated `shared/vocab/commodity-units.json` list (seeded
with Ranta Dung, whose harvest data the wiki lacks). For those, the
row's quantity MEANS pieces — the gem precedent; the UI (cells, tail,
totals, the add dialog's "pcs" field and cSCU bypass) decides per
material. Aggregation ignores quality when summing, so any stray
non-q0 row still counts.

## Non-goals

- **Prices / UEX coverage** — haulers likely want full sell/buy/
  availability per location; undecided whether to build that or
  delegate to UEX (user, 2026-08-20). No price column ships. The data
  is already synced (`terminal_commodity_prices`) if this un-parks.
- Per-location trade shortcuts from the table.
- Desktop capture of commodities.
- A Trade-side commodity market view. (Selling held commodities through
  the existing Trade sell flow works already — it picks holdings rows.)

## Ubiquitous language

**Commodities** — the trading kiosks' own word; the flat sell-or-hold
goods, vs **Materials** = the quality-laddered gather→refine→craft
pipeline. Types are named `CommodityStockRow` etc. to avoid colliding
with the existing `commodity_uuid` (gem bridge) and `CommodityAvgRow`
(UEX baselines) meanings.

## Addendum 023b — shop-refined metals sit on both shelves (2026-08-21)

Shops sell refined metals (Aluminum, Titanium, Copper…) as flat q0
stock. Before: addable on Materials at "q0 (shop)" but bucketed into
the T0 column as fake graded stock; absent from Commodities. Decisions:

- **Dual membership** — "sections are views, not boxes". The refined
  side of the ore pipeline (`isShopRefined`: mineral family, target of
  a refine link) also lists on Commodities with `scope: 'shop'`: only
  its q0 holdings count there. Ores and hand gems stay Materials-only.
  (Every catalog material carries a synced shop tier row, so the tier
  table cannot define this set.)
- **Materials excludes q0 of those materials completely** — not in a
  tier cell, not in the total. Crafting stock is graded stock.
- **Materials bulk-add no longer offers q0**; the Commodities add
  dialog records it (fixed stamp, no quality control at all — not even
  on the blank trailing row). The Trade dialog keeps q0: buying at a
  kiosk is how shop stock legitimately enters, and it lands on the
  Commodities row.
