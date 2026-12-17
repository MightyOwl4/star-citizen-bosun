-- Native-unit pricing (feature 064): the market prices a good in the
-- unit it is counted in — SCU or piece.
--
-- 024 normalised every listing to a price per SCU and dropped the
-- rest as unpriceable, gems included, though a gem listed per unit is
-- already priced exactly. From here every estimate, daily stat and
-- listing says its unit; the answer per good is kept in one table the
-- sync writes and everyone reads.
--
-- Additive on purpose: market_price_estimates.price_per_scu stays and
-- carries the same number as unit_price until the released web app
-- and the deployed MCP worker read the new columns. A later migration
-- drops it.

-- ---- the one answer per good ------------------------------------
create table market_native_units (
  commodity_uuid uuid primary key,
  unit text not null check (unit in ('scu', 'piece')),
  -- which line of the rule decided: refinery, gem, harvest, curated, cargo
  rule text not null,
  computed_on date not null
);

alter table market_native_units enable row level security;
create policy "public read" on market_native_units for select using (true);
revoke all on market_native_units from public, anon, authenticated;
grant select on market_native_units to anon, authenticated;

-- ---- estimates and daily stats say their unit --------------------
alter table market_price_estimates
  add column unit text not null default 'scu' check (unit in ('scu', 'piece')),
  -- the price in the good's native unit; price_per_scu mirrors it for now
  add column unit_price numeric;
update market_price_estimates set unit_price = price_per_scu;

alter table market_daily_stats
  add column unit text not null default 'scu' check (unit in ('scu', 'piece'));

-- ---- listings: the native-unit normalisation ---------------------
alter table market_listings
  add column native_unit text check (native_unit in ('scu', 'piece')),
  -- announced piece count read from the text (lot-priced piece goods)
  add column qty_pieces numeric,
  -- normalised price in the native unit; null = unpriceable
  add column unit_price numeric;
update market_listings set native_unit = 'scu', unit_price = price_per_scu;

alter table market_listing_observations
  add column qty_pieces numeric;

-- ---- sellers: the loosened storefront verdict counts stale listings
-- (one price from before the patch start until now). Items and
-- listings stay as recorded figures and no longer flag anyone.
alter table market_sellers
  add column stale_listings integer not null default 0;

-- ---- standing bids for one tier ----------------------------------
-- A buy order whose text states a quality range inside ONE tier
-- ("WTB 800q-899q"). Evidence beside the tier's cells, never folded
-- into an exact-quality estimate. No seller handle here.
create table market_tier_bids (
  id_listing bigint primary key,
  commodity_uuid uuid not null,
  tier integer not null check (tier between 0 and 7),
  quality_min integer not null,
  quality_max integer not null,
  price numeric not null,
  unit text not null check (unit in ('scu', 'piece')),
  first_seen date not null,
  last_seen date not null,
  computed_on date not null
);
create index market_tier_bids_by_commodity on market_tier_bids (commodity_uuid, tier);

alter table market_tier_bids enable row level security;
create policy "public read" on market_tier_bids for select using (true);
revoke all on market_tier_bids from public, anon, authenticated;
grant select on market_tier_bids to anon, authenticated;

-- ---- the sync's write set (mirrors supabase/roles/bosun_sync.sql) --
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'bosun_sync') then
    grant select, insert, update, delete on table market_native_units, market_tier_bids to bosun_sync;
  end if;
end $$;
