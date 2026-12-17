# 064 — plan

Status: signed off 2026-12-17 ("sounds great, let's dive") — the three
calls at the end go as the plan has them.

Sync first (`tools/data-sync`), one migration, and the smallest
change in web and MCP that keeps a label honest. No desktop release.

## What the code does today

- `market.ts` `classifyListing` computes one number, `price_per_scu`:
  the price itself for `scu`/`cscu` or a "per scu" text, else price ÷
  the SCU figure read from the text, else *unpriceable*.
  `snapshotPoint` repeats the rule per history row. Nothing knows what
  the good is counted in.
- `buildReference` (the sanity band's yardstick) is built from
  scu-priced snapshots only, else UEX's bracket average.
- `profileSellers` flags on breadth (5 items and 10 listings), on a
  90 % sold-out habit, or on **any one** patch-spanning listing.
  `classifyListing` also marks a single patch-spanning or 20-day-flat
  listing `placeholder` and drops it.
- Daily stats are recomputed only inside a 45-day window; older days
  are kept as written.
- Readers of `market_price_estimates.price_per_scu`: web
  (`lib/api/prices.ts`, `lib/trade.ts`, `TradeCellCard`, the Trade
  market view, `OrgTrade`, `TradeLauncher`, `WishlistPage`) and MCP
  (`catalog.ts`, `tools.ts` `price_estimate`). No SQL function reads
  it.

Measured on prod, 2026-12-17 (7,910 listings, 98,672 snapshots):

- Units as UEX files them: `unit` 5,311 · `scu` 2,124 · `pack` 142 ·
  `cscu` 114 · `box` 80 · `crate` 56 · `stack` 40 · `set` 37 · others 6.
- On goods with no refine link (the piece goods, roughly): 3,118 are
  listed per `unit`; 51 as pack/set/stack/crate; 14 as scu/cscu. Of
  the 3,118, 951 carry a count in the text ("x33", "10 units") and
  790 say "each" or the like.

## Database (one migration, 00115)

Additive, so the released web app and the deployed MCP worker keep
working through the rollout.

- `market_native_units (commodity_uuid uuid primary key, unit text
  check in ('scu','piece'), rule text, computed_on date)` — the one
  answer per good, written by the sync, public read. `rule` says which
  line of the spec decided it (refinery, gem, harvest, curated,
  default). Stash items are not rows here: the model's answer for an
  item is always `piece`, stated in the sync's function and not
  stored until item listings exist.
- `market_price_estimates`: add `unit text not null default 'scu'`
  and `unit_price numeric`. `price_per_scu` stays for now and carries
  the same number (see Rollout); a later migration drops it.
- `market_daily_stats`: add `unit text not null default 'scu'`.
- `market_listings`: add `qty_pieces numeric`, `unit_price numeric`,
  `native_unit text`. `price_per_scu` stays, filled for SCU goods only.
- `market_listing_observations`: add `qty_pieces numeric` (turnover
  for piece goods reads it the way SCU goods read `qty_scu`).
- `market_sellers`: add `stale_listings integer not null default 0`
  (`patch_spanning` keeps its meaning; breadth columns stay as
  recorded figures).
- `market_tier_bids (commodity_uuid, tier, id_listing, price,
  unit, quality_min, quality_max, first_seen, last_seen, primary key
  (id_listing))` — standing bids for one tier, public read, no seller.
- The `reason` vocabulary gains nothing new: a per-SCU listing of a
  piece good is `unpriceable`.
- Explicit grants on both new tables (anon and authenticated select;
  the sync role's writes added to `supabase/roles/bosun_sync.sql`),
  RLS on, `public read` policy. Applied to dev and prod when written,
  with their `_migrations` rows.

## Sync (`tools/data-sync`)

`src/native-unit.ts` — pure, tested:

- `nativeUnit(material, rawFor, curatedPieces)` → `{ unit, rule }`,
  from what the catalog row already holds: a refine link in either
  direction → `scu`; else a graded material (category `Mineral`, or
  an orphan `Ore`/`Raw_Minerals` — Jaclium, Saldynium) → `piece`;
  else `has_harvestables` or on `shared/vocab/commodity-units.json`
  → `piece`; else `scu`. Carinite (Pure) is checked by name in the
  tests against the spec's list.

`src/market.ts`:

- `parsePieceCount(title, description)` — the announced count for a
  lot: "x33", "33x", "33 units|pcs|pieces|gems", "pack/stack/set of
  33". First figure wins; none → null.
- `classifyListing` takes the good's native unit and returns
  `unit_price`:
  - SCU good: today's code, untouched.
  - Piece good, UEX unit `unit`: the price is the per-piece price. A
    count in the text is read as stock on hand, not as a divisor
    (call 1 below).
  - Piece good, UEX unit `pack`/`box`/`crate`/`stack`/`set`: price ÷
    the announced count; no count → `unpriceable`. `pair`, `hundred`
    and `thousand` are their own count (2, 100, 1000).
  - Piece good, `scu`/`cscu` or "per scu" in the text: `unpriceable`.
- `snapshotPoint` follows the same rule, so history rows price the
  same way their listing does. An orphan snapshot (its listing older
  than the feed's cap) of a piece good prices only when its unit is
  `unit`.
- `buildReference` gets a piece-good branch: the 30-day median of
  per-`unit` snapshots for the (item, UEX bracket). The band stays
  0.25–4×. Gem prices climb steeply inside a bracket (Dolivine q901
  65–100k, q957 500–800k), so the dry run reports how many honest
  rows the band sheds before anything is published (call 2 below).
- Storefront verdict, as the spec has it:
  - `flagged_auto` = (stale listings ≥ 10 and ≥ a third of the
    account's listings) or (≥ 10 listings and ≥ 90 % sold out). The
    breadth test is removed. Constants named
    `STOREFRONT_MIN_STALE` and `STOREFRONT_STALE_SHARE`.
  - A stale listing is one price from before the patch start until
    now (`spansPatch`, as today).
  - `classifyListing` no longer drops a listing as `placeholder` for
    spanning the patch or sitting flat for 20 days. The `placeholder`
    reason is kept in the vocabulary for the rows already stored and
    stops being produced.
- Tier bids: `parseQualityRange(text)` reads "800q–899q", "800-899",
  "q800 to q899". A buy listing whose range lies inside one tier of
  `shared/vocab/quality-tiers.json` becomes a `market_tier_bids` row
  and is left out of the exact-quality cells. A range across tiers,
  or a bare quality with no range, is handled as today.
- `EstimateRow` and `DailyStatRow` carry `unit`; `estimate` and
  `dailyStats` are otherwise unchanged — the blend, the tiers, the
  sold-out rule and the benchmark run on `unit_price` in whatever
  unit the good has.

`src/market-db.ts`, `scripts/sync-market.mts`:

- Load the catalog fields `nativeUnit` needs; write
  `market_native_units` for every catalog material each run.
- **As run, 2026-12-17:** `--recompute-history` restates the piece
  goods only. The preview of a full restatement put Pressurized Ice
  q966 at 800,000,000 per SCU: an old orphan snapshot (8M filed per
  cSCU) judged against today's bracket reference, which two q1000
  buy orders at 80–100M had lifted. An SCU good's stored days were
  each judged with the listings and prices of their own time, so
  they stay; the loosened storefront verdict reaches SCU goods
  through the 45-day window only.
- `--recompute-history`: load **every** stored snapshot for the swept
  materials instead of the 45-day window and replace all their daily
  stats. Run once after the change goes live (98,672 snapshots — one
  pass in memory). The owner runs it; the daily run then carries on
  inside its window. This also restates SCU goods' old days under the
  loosened verdict, which is the only way an SCU estimate may move.
- `--dry-run`: compute and print the summary and a per-material
  before/after of estimates, write nothing.

Tests (`tests/market.test.ts`, `tests/native-unit.test.ts`): each
line of the spec's normalisation list; the three named exceptions;
lots with and without a count; the storefront threshold at 9/30,
10/30 and 10/31; a long-lived listing kept; a one-tier and a
cross-tier buy order; an SCU good's `unit_price` equal to the old
`price_per_scu` for the whole existing fixture set.

## Web

Only the label:

- `lib/api/prices.ts` selects `unit, unit_price`; `MarketEstimateRow`
  gains both; readers use `unit_price`.
- The Trade market view's switch and `TierTable`'s tooltip say "per
  unit" wording that names the row's unit ("per SCU" / "per piece");
  `TradeCellCard` already distinguishes and takes the estimate's unit
  instead of the holding's.
- `WishlistPage`, `OrgTrade`, `TradeLauncher` read the same resolver.
  A gem cell that had no estimate falls back to the bracket average
  today; from the first run it gets the per-piece estimate. Holdings
  of gems are already counted in pieces, so quantity × price is
  right, but this **is** those views adopting per-piece prices, which
  the spec lists as out of scope (call 3 below).
- Tests in `web/tests/`: the resolver with a piece row; the labels.
- Changelog entry, written with the release (the changelog is keyed
  by version).

Found on the way: the web's family gate puts Jaclium (Ore) and
Saldynium (Ore) on the mineral shelf, which the spec now calls piece
goods. The Materials view is not touched here; noted for the follow-up
that moves the web onto `market_native_units`.

## MCP

- `catalog.ts` selects `unit, unit_price`; `price_estimate` answers
  `unit_price` and `unit`, and `long_term_benchmark` with the same
  unit. `price_per_scu` is still answered for SCU goods, so a
  conversation that knows the old field keeps working.
- `guide('market')` gains the native-unit paragraph.
- Tests and fixtures updated. Deploy is owner-run.

## Rollout

1. Migration 00115 to dev and prod. Nothing changes for anyone.
2. Web release and MCP deploy, reading `unit_price` and `unit`. The
   data is still SCU only.
3. The sync change reaches `main` (the daily run and the box use
   it). Dry run on prod first; the owner reads the before/after.
4. `--recompute-history` once on prod. Piece estimates appear.
5. Check the spec's "Done when": Dolivine q886/q901/q957 against the
   hand-read ranges; SCU estimates moved only where the storefront
   verdict returned listings.
6. A later migration drops `price_per_scu` from the estimates.

Through steps 3–5 `price_per_scu` holds the per-piece number for
piece rows, so a browser tab still on the old web build shows the
right figure under an old "per SCU" label until it reloads.

## Calls for the owner

1. **A count in the text of a per-`unit` listing.** 951 of 3,118 such
   listings carry one. Plan: `unit` means per piece and the count is
   stock on hand; only pack/box/crate/stack/set are lots. The band
   catches a lot priced under `unit`. The other reading — any count
   divides unless the text says "each" — would misprice the 790 that
   do say it only if the wording is missed, but would divide many
   honest per-piece prices.
2. **The sanity band for piece goods.** Keep 0.25–4× against the
   bracket's per-piece median and judge by the dry run, or start
   wider for gems.
   **Judged 2026-12-17:** the dry run shed 398 of 3,155 piece
   listings on the band alone (14 per SCU, 14 lots without a count),
   and the owner confirms the climb inside a bracket (q1000 asks at
   100M where the tier below is 20–25M). A wide 0.1–10× band brought
   half back but let lowball cells in. Owner's call: no band for a
   listing priced per `unit` — the cell's median sheds outliers, and
   a lone listing shows as it is under the thin glyph. A lot divided
   by its count keeps 0.25–4×. Cost: a lot filed under `unit` is no
   longer caught where it is the cell's only listing.
3. **Wishlist, org trade and the trade launcher** pick the new
   estimates up through the shared resolver. Let them (plan), or hold
   piece rows back from every view but the Trade market view until
   each adopts them.
