-- 008 follow-up: live UEX data showed marketplace COMMODITY rows carry
-- no game uuid (only equipment items do). Identity moves to UEX's own
-- item id; our catalog uuid becomes a nullable column the sync
-- resolves by commodity-name matching against materials. Pure cron
-- data — recreate wholesale, next sync refills.

drop table market_price_averages;

create table market_price_averages (
  uex_item_id integer not null,
  -- resolved against our catalog (equipment: UEX's own uuid; commodities:
  -- name-matched material) — null when nothing matched
  item_uuid uuid,
  quality_tier smallint not null check (quality_tier between 0 and 7),
  operation text not null check (operation in ('buy', 'sell')),
  listings_count integer not null default 0,
  price_avg numeric,
  price_avg_week numeric,
  price_avg_month numeric,
  currency text,
  unit text,
  game_version text,
  fetched_at timestamptz not null default now(),
  primary key (uex_item_id, quality_tier, operation)
);

create index market_prices_by_uuid on market_price_averages (item_uuid);

alter table market_price_averages enable row level security;
create policy "public read" on market_price_averages for select using (true);
