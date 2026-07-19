-- Trade (feature 008): UEX pricing snapshots + the user trade ledger.
--
-- Price tables are world-readable game data written only by the
-- scheduled sync (cron connection owns them; no client role gets
-- write grants). Latest values only — UEX's own week/month rolling
-- windows carry the trend; history tables are a recorded follow-up.

-- ---- player marketplace: per (item, UEX quality bracket, buy|sell).
-- UEX brackets 0-7 (0=Q0, 1=Q1-499, 2=Q500-599, 3=Q600-699,
-- 4=Q700-799, 5=Q800-899, 6=Q900-949, 7=Q950-1000) — close to but NOT
-- the in-game tiers; map from quality VALUES, never tier indices.
create table market_price_averages (
  item_uuid uuid not null,
  uex_item_id integer not null,
  quality_tier smallint not null check (quality_tier between 0 and 7),
  operation text not null check (operation in ('buy', 'sell')),
  -- active listings behind the average — the confidence signal
  -- (deal-level stats are not public in the UEX API)
  listings_count integer not null default 0,
  price_avg numeric,
  price_avg_week numeric,
  price_avg_month numeric,
  currency text,
  unit text,
  game_version text,
  fetched_at timestamptz not null default now(),
  primary key (item_uuid, quality_tier, operation)
);

-- ---- commodity terminals: every terminal's price, kept from day one
-- so the where-to-sell advisor (F3) costs nothing later.
-- PK is UEX's own row id: a (commodity, terminal) pair may carry
-- multiple rows (the source has a per-row quality field).
create table terminal_commodity_prices (
  uex_price_id integer primary key,
  uex_commodity_id integer not null,
  commodity_uuid uuid,
  commodity_name text not null,
  uex_terminal_id integer not null,
  terminal_name text not null,
  quality smallint check (quality between 0 and 1000),
  price_buy numeric,
  price_sell numeric,
  scu_sell_stock numeric,
  fetched_at timestamptz not null default now()
);

create index terminal_prices_by_commodity
  on terminal_commodity_prices (uex_commodity_id, uex_terminal_id);

-- ---- per-commodity baseline averages (assessment fallback).
create table commodity_price_averages (
  uex_commodity_id integer primary key,
  commodity_uuid uuid,
  commodity_name text not null,
  price_buy_avg numeric,
  price_sell_avg numeric,
  price_sell_min numeric,
  price_sell_max numeric,
  fetched_at timestamptz not null default now()
);

alter table market_price_averages enable row level security;
alter table terminal_commodity_prices enable row level security;
alter table commodity_price_averages enable row level security;
create policy "public read" on market_price_averages for select using (true);
create policy "public read" on terminal_commodity_prices for select using (true);
create policy "public read" on commodity_price_averages for select using (true);

-- ==================================================== trade ledger ===
-- One trade = one deal at one facility, possibly many lines.

create table trades (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  direction text not null check (direction in ('buy', 'sell')),
  facility text not null check (facility in ('commodity', 'uex', 'discord')),
  peer_handle text not null default '',
  -- where the goods changed hands (buys land holdings here); null for
  -- sells drawn from a transit
  location_uuid uuid,
  -- set when the sell drew from a transit's cargo
  transit_id bigint references transits (id) on delete set null,
  traded_at timestamptz not null default now()
);

create index trades_by_user on trades (user_id, traded_at desc);

create table trade_lines (
  id bigint generated always as identity primary key,
  trade_id bigint not null references trades (id) on delete cascade,
  material_uuid uuid,
  item_uuid uuid,
  quality smallint check (quality between 0 and 1000),
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('scu', 'count')),
  -- aUEC per unit and the line total as agreed in the deal
  unit_price numeric not null check (unit_price >= 0),
  amount numeric not null check (amount >= 0),
  check (
    (material_uuid is not null and item_uuid is null and unit = 'scu')
    or (item_uuid is not null and material_uuid is null and unit = 'count')
  )
);

alter table trades enable row level security;
create policy "own rows" on trades
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on trades to authenticated;

alter table trade_lines enable row level security;
create policy "own rows" on trade_lines
  for all to authenticated
  using (exists (
    select 1 from trades t
    where t.id = trade_id and t.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from trades t
    where t.id = trade_id and t.user_id = (select auth.uid())
  ));
grant select, insert, update, delete on trade_lines to authenticated;
