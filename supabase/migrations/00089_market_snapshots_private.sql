-- Market listing snapshots go server-side (owner call 2026-11-23).
--
-- 00043 opened market_listing_snapshots to public read alongside the
-- published aggregates. Nothing public ever read it — the web and the
-- MCP consume market_price_estimates (and UEX's own bracket averages);
-- the only reader of the raw per-listing trail is the market sync,
-- which connects as bosun_sync and holds its own grants. Left open,
-- the table made Bosun a free bulk mirror of a history UEX itself
-- forgets after ~30 days.
--
-- From here it sits where market_listings / _observations / _sellers
-- already do (00078): RLS enabled, NO policy, no Data API grant. The
-- raw trail feeds the aggregates and is otherwise nobody's business.
-- market_daily_stats and market_price_estimates stay public — they
-- are the published product.

drop policy if exists "public read" on market_listing_snapshots;

revoke select on market_listing_snapshots from anon, authenticated;
