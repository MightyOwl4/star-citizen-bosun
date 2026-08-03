# Feature 015 — Wishlist · plan

## Data

- **00033_wishlist.sql**:
  - `wishlist_entries`: id identity PK, user_id FK users CASCADE,
    blueprint_uuid (FK-free, catalog-decoupled), preset_id bigint FK
    craft_presets ON DELETE SET NULL (live link; null = fall back to
    default preset / T3), count int ≥1, tier smallint 0/1/2
    (must-have/desired/nice-to-have), position int (order within
    tier), created_at. Own-rows RLS + grants.
  - `wishlist_material_offsets`: entry_id FK wishlist_entries CASCADE,
    subject_uuid (material-or-item uuid — they never collide; single
    column keeps the PK sane), offset int DEFAULT 0, PK (entry_id,
    subject_uuid). Own-rows RLS via the entry join (blueprint_flags
    pattern for joined RLS is trade_lines').
- rls-audit AUTH_WRITE += both tables.

## The allocation engine — lib/wishlistAllocation.ts (pure, the heart)

Inputs: resolved entries (per slot: subject uuid/kind, qtyPerUnit ×
count, precise q OR [min,max] + the slot's snap stops), holdings
(material rows all have quality now — 00032; item-kind ingredients may
be null → treated as ineligible for ranges, eligible-at-exact for
precise, same as craft consumption), offsets.

Algorithm:
1. Build claims; group by subject; sort claims per subject by
   (offset DESC, tier ASC, position ASC).
2. Walk claims: precise → take from rows at exact q; range → take from
   rows q∈[min,max], quality DESC. Remaining-stock map shared across
   all claims (no double-spend).
3. Per claim result: reservations [{holdingId, quality, qty}], missing
   qty, blended slot quality (quantity-weighted; missing counts at the
   claim's target quality for projection purposes).
4. Per-click projections for range entries: for stop index k (slots
   aligned by their k-th in-range stop): reserved stock still counts
   (quality ≥ click counts toward it; the blend uses real qualities),
   missing priced AT the click's quality bracket, product value at the
   blended outcome's bracket.

Output: per-entry {slots: [{subject, reserved, missing, blended}],
clicks?: [...]}, plus totals. Heavy unit tests: competing claims,
offset jumps, range greedy fill, blend math, double-spend guard,
click alignment on uneven stop counts (shorter slots clamp to max).

## Pricing

- lib/trade.ts: PriceBook grows `marketBuy` + `terminalBuy` (the
  prices API already fetches both operations; buildPriceBook currently
  drops buys and CommodityAvgRow.price_buy_avg is unused).
  `resolveBuyPrice(book, uuids, quality, prefer?)` mirrors the sell
  resolver. Tests alongside the existing ones.
- Product value: resolveSellPrice on the output item at the blended
  quality's bracket (existing machinery).

## API — lib/api/wishlist.ts

useWishlist (entries + offsets, ['wishlist', userId]), useAddEntry,
useUpdateEntry (count/tier/position/preset), useRemoveEntry,
useSetOffset (0 deletes the row). Position management: append at tier
end; move up/down swaps positions; tier move appends.

## UI

- **WishlistPage** (/wishlist, RequireAuth; nav icon — a star/beacon —
  between Fleet and Trade; --accent-wishlist page accent).
  Three tier sections with headers + per-tier missing-cost subtotal;
  entry cards: product name/image chip, preset name + q/range,
  count stepper, ingredient rows (name, q target, reserved/needed,
  missing, buy cost), footer: missing total vs product market value ×
  count, buy-vs-craft badge; range entries: expandable per-click
  projection table; expandable offsets editor (subject + numeric
  offset). Up/down + tier-move controls (no drag dependency).
- **CraftingDetailPage**: "+ Wishlist" button beside Craft — uses the
  linked preset; unlinked configurator prompts the existing save-first
  flow. Navigates or toasts minimal ("added to wishlist").
- Entries resolve blueprint/slots/presets from existing crafting +
  presets queries; a deleted preset renders the fallback hint.

## Order of work

libs (allocation + buy pricing, tested) → migration + api → page →
detail-page hook-in → suites/build → sandbox migration.
