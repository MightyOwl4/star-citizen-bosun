# 024 — Market listings: plan

## Schema (supabase/migrations/00043_market_listings.sql)

Five real tables (no views — the RLS audit forbids them). All written
by the sync connection only. RLS enabled everywhere; **only the
nameless tables get `public read`** — `market_listings`,
`market_listing_observations` and `market_sellers` carry seller
handles and get RLS with *no* policy (reads denied to anon/authenticated;
the sync connection is the owner and bypasses).

- `market_listing_snapshots (uex_history_id bigint pk, id_listing
  bigint, uex_item_id int, commodity_uuid uuid null, operation text,
  unit text, currency text, quality int null, price numeric,
  game_version text null, star_system_code text null, seen_on date,
  fetched_at timestamptz default now())` — index `(commodity_uuid,
  seen_on)`, `(id_listing)`. RLS, no policy (public read until 00089,
  2026-11-23 — the raw trail feeds the aggregates, nothing public
  ever read it).
- `market_listings (id_listing bigint pk, uex_item_id int,
  commodity_uuid uuid null, id_category int null, user_username text
  null, operation text, unit text, title text, description text null,
  quality int null, price numeric, price_old numeric null,
  is_sold_out bool, sold_out_on date null, availability text null,
  date_added timestamptz null, date_expiration timestamptz null,
  first_seen date, last_seen date, qty_scu numeric null,
  price_per_scu numeric null, per_scu_explicit bool default false,
  reliability text check in (reliable|unclassified|unreliable),
  reason text null, fetched_at)` — index `(commodity_uuid)`,
  `(user_username)`. RLS, no policy.
- `market_listing_observations (id_listing bigint, seen_on date,
  price numeric, qty_scu numeric null, is_sold_out bool,
  pk (id_listing, seen_on))`. RLS, no policy.
- `market_sellers (user_username text pk, first_seen date, last_seen
  date, items int, listings int, live_listings int, sold_out_share
  numeric, lot_priced_share numeric, patch_spanning int,
  flagged_auto bool, flagged_manual bool null, note text null,
  computed_on date)`. RLS, no policy.
- `market_daily_stats (commodity_uuid uuid, quality int, operation
  text, seen_on date, game_version text null, median numeric, p25
  numeric, p75 numeric, price_min numeric, price_max numeric, n_reliable int,
  n_unclassified int, n_excluded int, pk (commodity_uuid, quality,
  operation, seen_on))`. public read (charts later).
- `market_price_estimates (commodity_uuid uuid, quality int,
  operation text, price_per_scu numeric, blend_window text
  (week|month|previous_patch), game_version text null, n_reliable int,
  n_unclassified int, n_storefront int, n_sold_out int, n_excluded int,
  spread numeric null, unreliable bool, reason text null, computed_on
  date, pk (commodity_uuid, quality, operation))`. public read — the
  only table the client needs.

Migration goes to hosted immediately (memory rule).

## Pipeline (tools/data-sync)

`src/market.ts` — pure, tested:

- `mapHistoryRows(data, resolveUuid)` → snapshot rows; `mapListingRows`
  → listing rows (zod tolerant schemas like `uex.ts`).
- `parseQuantityScu(title, description)` → `{ qty: number | null,
  perScu: boolean }` — regex `(\d+(?:[.,]\d+)?)\s*scus?` (first match,
  comma decimal), `per\s*scu|/\s*scu` → perScu.
- `titleLooksCrossTagged(title, materialName)` → boolean (stopword list
  + equipment vocabulary). `COMMODITIES_CATEGORY = 36`.
- `classifyListing(listing, observations, ctx)` → `{ reliability,
  reason, pricePerScu }` where ctx = `{ today, flaggedSellers,
  referencePerScu (item+bracket), patchStarts }`. Order: sold-out →
  storefront → cross-tag (category, title) → unit normalisation +
  sanity band `[0.25×, 4×]` of the reference → placeholder (flat ≥ 20
  days; patch-spanning flat) → reliable signals (qty change either
  direction = `qty_turnover`; gone/sold-out ≤ 7 days = `quick_sale`;
  price cut = `price_cut`) → unclassified.
- `profileSellers(listings, patchStarts)` → seller rows + `flagged_auto`
  (≥ 5 items AND ≥ 10 listings; or sold_out_share ≥ 0.9 with ≥ 10
  listings; or any patch-spanning flat listing). `applySellerOverrides`
  with `market-sellers.json` `{ allow: [], deny: [] }`.
- `dailyStats(observations)` per (uuid, quality, op, day) — weighted
  median/p25/p75/min/max/counts. Class weights: reliable 2.5,
  unclassified 1.
- `estimate(obsByDay, patchStarts, today)` → the blend: W1 = last 7
  days of the current patch (weight ×2), W2 = last 30 days of the
  current patch (×1); weighted median over W1 ∪ W2. Empty → previous
  patch's first 7 days (`window = previous_patch`). Unreliable when
  kept count < 3, spread (p75−p25)/median > 0.6, or window =
  previous_patch; reason text built from the counts.
- `writeMarketDay(pool, …)` — one transaction: insert snapshots (on
  conflict do nothing), upsert listings, upsert observations, replace
  sellers, upsert daily stats for today, replace estimates.

`scripts/sync-market.mts` — the daily job: resolve material item ids
from `commodities` (reuse `mapCommodities` + `buildUuidResolver`),
throttle at ~100 calls/min, per item fetch history (`date_start` =
yesterday) and listings, fail-soft per item (log, continue), load
`pu_versions`, run the pure pipeline, write. Skips when
`UEX_API_TOKEN` is unset. `.github/workflows/market.yml` cron
`23 1 * * *` + dispatch, same secrets as prices.yml.

## Web

- `types/trade.ts`: `MarketEstimateRow`. `lib/api/prices.ts`:
  `useMarketEstimates()` (fetchAllPages, ordered by
  commodity_uuid, quality, operation). Query key `prices.estimates`.
- `lib/trade.ts`: `PriceBook` gains `estimateSell/estimateBuy: Map<uuid,
  MarketEstimateRow[]>` (sorted by quality). `resolvePrice` prefers
  the nearest-quality estimate in the same UEX bracket, then the
  confident bracket average, then terminal, then weak average;
  `ResolvedPrice` gains `unreliable` + `reason`. `tradeSignal` uses
  the same market resolution, computes `worth` whenever both units
  exist (no confidence gate), and returns `{ kioskUnit, uexUnit,
  kioskTotal, uexTotal, worth, unreliable, reason }`.
- `TierTable`: `TierCell.trade` type widened; a cell with
  `quantity === 0` renders the per-SCU pair; `uexMuted` becomes
  neutral (no opacity); a `⚠` glyph (`styles.warnMark`, `--warning`)
  with `title={reason}` when `unreliable`.
- `TradeMarketView`: every tier of a held row gets a cell — the best
  estimate quality in the bracket, else the bracket average — with
  `quantity 0`; "show unheld" switch adds priced, unheld materials.
  `TradeCellCard` shows the reason + counts line.
- `changelog.ts`: 0.5.0 entry.

## Tests

- tools: `tests/market.test.ts` — quantity parsing, cross-tag
  heuristic, classification order, seller flagging + overrides, blend
  windows across a patch boundary, sold-out cut-off, write round-trip
  on a fresh DB; `rls-audit` stays green.
- web: `tests/lib/trade.test.ts` extended (estimate preferred, nearest
  quality, worth without confidence, unreliable reason), TierTable
  glyph + per-SCU cell, TradeMarketView all-tiers + switch.
