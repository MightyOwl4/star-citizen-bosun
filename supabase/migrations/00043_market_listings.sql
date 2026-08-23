-- Market listings (feature 024): Bosun's own player-market history.
--
-- UEX forgets listing history after ~30 days and its bracket averages
-- are owned by noise at the thin top tiers (storefront placeholders,
-- sold-out listings, per-lot prices, cross-tagged gear). The daily
-- market sync (tools/data-sync/scripts/sync-market.mts) persists the
-- per-listing snapshots and the listings themselves FOREVER (user
-- call 2026-08-23: keep everything; a bounded retention policy only
-- if growth ever bites), classifies every listing, and publishes one
-- compact estimate per (material, exact quality, buy|sell) that the
-- client reads instead of the bracket averages.
--
-- Privacy: seller handles are public UEX usernames but stay
-- server-side — the three tables carrying them have RLS enabled with
-- NO policy (anon/authenticated read nothing; the sync connection
-- owns them). The client gets counts and reasons, never names.

-- ---- listing snapshots: one row per listing per day it was active
-- on UEX (their marketplace_prices_history feed, exact quality and
-- patch version). Append-only; sold-out listings never appear here
-- (UEX drops them at snapshot time).
create table market_listing_snapshots (
  -- UEX's history row id
  uex_history_id bigint primary key,
  id_listing bigint not null,
  uex_item_id integer not null,
  commodity_uuid uuid,
  operation text not null check (operation in ('buy', 'sell')),
  unit text,
  currency text,
  quality integer,
  price numeric not null,
  game_version text,
  star_system_code text,
  seen_on date not null,
  fetched_at timestamptz not null default now()
);
create index market_listing_snapshots_by_commodity
  on market_listing_snapshots (commodity_uuid, seen_on);
create index market_listing_snapshots_by_listing
  on market_listing_snapshots (id_listing);

alter table market_listing_snapshots enable row level security;
create policy "public read" on market_listing_snapshots for select using (true);

-- ---- listings: the latest state of every listing the sync has seen
-- (UEX marketplace_listings: seller, free text, unit, sold-out flag,
-- expiry) plus the derived classification.
create table market_listings (
  id_listing bigint primary key,
  uex_item_id integer not null,
  commodity_uuid uuid,
  -- UEX category; 36 = Commodities. Anything else tagged to a
  -- material is crafted gear riding the material's name.
  id_category integer,
  user_username text,
  operation text not null check (operation in ('buy', 'sell')),
  unit text,
  title text not null default '',
  description text,
  quality integer,
  price numeric not null,
  price_old numeric,
  is_sold_out boolean not null default false,
  -- the day is_sold_out flipped; from then on the listing prices nothing
  sold_out_on date,
  availability text,
  date_added timestamptz,
  date_expiration timestamptz,
  first_seen date not null,
  last_seen date not null,
  -- announced SCU parsed from title/description (lot-priced rows)
  qty_scu numeric,
  -- normalised price per SCU; null = unpriceable
  price_per_scu numeric,
  per_scu_explicit boolean not null default false,
  reliability text not null default 'unclassified'
    check (reliability in ('reliable', 'unclassified', 'unreliable')),
  reason text,
  fetched_at timestamptz not null default now()
);
create index market_listings_by_commodity on market_listings (commodity_uuid);
create index market_listings_by_seller on market_listings (user_username);

alter table market_listings enable row level security;

-- ---- observations: the daily trail per listing the classifier reads
-- (quantity turnover, price cuts, sold-out flips).
create table market_listing_observations (
  id_listing bigint not null,
  seen_on date not null,
  price numeric not null,
  qty_scu numeric,
  is_sold_out boolean not null default false,
  primary key (id_listing, seen_on)
);

alter table market_listing_observations enable row level security;

-- ---- sellers: per-handle profile + the storefront verdict.
-- flagged_manual comes from the curated allow/deny list in the sync
-- config and wins over flagged_auto either way.
create table market_sellers (
  user_username text primary key,
  first_seen date not null,
  last_seen date not null,
  items integer not null default 0,
  listings integer not null default 0,
  live_listings integer not null default 0,
  sold_out_share numeric not null default 0,
  lot_priced_share numeric not null default 0,
  patch_spanning integer not null default 0,
  flagged_auto boolean not null default false,
  flagged_manual boolean,
  note text,
  computed_on date not null
);

alter table market_sellers enable row level security;

-- ---- daily stats: per (material, exact quality, buy|sell, day) after
-- the listing rules — the series behind future history charts.
create table market_daily_stats (
  commodity_uuid uuid not null,
  quality integer not null,
  operation text not null check (operation in ('buy', 'sell')),
  seen_on date not null,
  game_version text,
  median numeric not null,
  p25 numeric not null,
  p75 numeric not null,
  price_min numeric not null,
  price_max numeric not null,
  n_reliable integer not null default 0,
  n_unclassified integer not null default 0,
  n_excluded integer not null default 0,
  primary key (commodity_uuid, quality, operation, seen_on)
);

alter table market_daily_stats enable row level security;
create policy "public read" on market_daily_stats for select using (true);

-- ---- estimates: THE number per (material, exact quality, buy|sell)
-- — patch-aware weighted median with its evidence. Replaced daily.
create table market_price_estimates (
  commodity_uuid uuid not null,
  quality integer not null,
  operation text not null check (operation in ('buy', 'sell')),
  price_per_scu numeric not null,
  -- which blend window produced it: this patch's week/month, or the
  -- previous patch's first week at a boundary
  blend_window text not null check (blend_window in ('week', 'month', 'previous_patch')),
  game_version text,
  n_reliable integer not null default 0,
  n_unclassified integer not null default 0,
  n_storefront integer not null default 0,
  n_sold_out integer not null default 0,
  n_excluded integer not null default 0,
  -- (p75 - p25) / median over the window
  spread numeric,
  unreliable boolean not null default false,
  reason text,
  computed_on date not null,
  primary key (commodity_uuid, quality, operation)
);

alter table market_price_estimates enable row level security;
create policy "public read" on market_price_estimates for select using (true);
