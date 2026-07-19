# 008 — plan

## Schema (supabase/migrations/00020_trade.sql)

Price tables — world-readable, cron-written (no client writes; NOT in
the audit's AUTH_WRITE set; RLS enabled with public-read policies like
the catalog tables):

```
market_price_averages          -- player marketplace, latest only
  item_uuid uuid, uex_item_id int, quality_tier smallint (UEX 0-7),
  operation text check in ('buy','sell'),
  listings_count int, price_avg numeric, price_avg_week numeric,
  price_avg_month numeric, game_version text, fetched_at timestamptz
  PK (item_uuid, quality_tier, operation)

terminal_commodity_prices      -- per-terminal, latest only
  uex_commodity_id int, commodity_uuid uuid null, uex_terminal_id int,
  terminal_name text, star_system text?, price_buy numeric,
  price_sell numeric, (stock fields as available), fetched_at
  PK (uex_commodity_id, uex_terminal_id)

commodity_price_averages       -- per-commodity baseline
  uex_commodity_id int PK, commodity_uuid uuid null, name text,
  price_buy_avg / price_sell_avg (+min/max), volatility fields,
  fetched_at
```

User tables — own-rows RLS, post-00016 style, added to AUTH_WRITE:

```
trades
  id identity PK, user_id FK users cascade,
  direction text check in ('buy','sell'),
  facility text check in ('commodity','uex','discord'),
  peer_handle text not null default '',
  location_uuid uuid null,          -- where transacted (buy: required)
  transit_id bigint null references transits on delete set null,
  traded_at timestamptz default now()

trade_lines
  id identity PK, trade_id FK trades cascade,
  material_uuid/item_uuid/quality/quantity/unit  -- holdings semantics
  unit_price numeric not null check (>= 0),      -- aUEC per unit
  amount numeric not null                        -- line total
```

## Pipeline (tools/data-sync)

- `src/uex.ts` — thin client: bearer from `UEX_API_TOKEN`,
  fetch marketplace_prices_averages_all, commodities_prices_all,
  commodities (id → uuid/name map). Verify exact field names against
  live responses during implementation.
- `scripts/sync-prices.mts` (`npm run sync:prices`) — fetch → map →
  delete-and-insert (or upsert) the three latest tables in one
  transaction; log row counts.
- `.github/workflows/prices.yml` — cron `0 */12 * * *` +
  workflow_dispatch; secrets DATABASE_URL + UEX_API_TOKEN. Skips
  gracefully (warning, exit 0) while UEX_API_TOKEN is unset.
- Tests: quality value → UEX bracket mapping, payload mapping from
  recorded fixture JSON, upsert round-trip against local pg.

## Web

- `lib/quality.ts` — `uexBracketFor(quality)` (value → 0-7 UEX tier).
- Types + `queryKeys.prices` (global, not user-scoped) +
  `queryKeys.trades(userId)`.
- `lib/api/prices.ts` — useMarketAverages(), useCommodityAverages()
  (+ terminal prices hook when the advisor lands).
- `lib/trade.ts` (pure): bucket price resolution
  (marketplace-if-confident else terminal baseline; threshold const),
  assessment aggregation over holdings, sell-source stock listing
  (location holdings | transit cargo), decrement plans, line/deal
  totals.
- `lib/api/trade.ts` — useTrades(), useRecordSell() (trade + lines,
  decrement holdings OR transit cargo, auto-complete drained transit),
  useRecordBuy() (trade + lines + holdings merge), useDeleteTrade().
- Nav: Trade entry (new icon); routes /trade → /trade/market,
  /trade/:tab (market | log).
- `pages/TradePage.tsx` — tab shell (Materials pattern).
- `pages/TradeMarketView.tsx` — priced holdings table + assessed
  total in header.
- `pages/TradeLogView.tsx` — ledger list, delete-own.
- `pages/TradeDialog.tsx` — sell/buy popup per spec.
- Tests: pure trade lib (resolution, assessment, decrements),
  market view smoke, dialog validation.

## Order

1. Migration + audit whitelist (trades/trade_lines only) → local
   green.
2. Pipeline + workflow (token-gated skip) → tools green.
3. Web data layer + pure lib + tests.
4. UI (nav, tabs, market, log, dialog) → web green.
5. Hosted migration; user registers UEX app → set secrets → first
   sync → live verification.
