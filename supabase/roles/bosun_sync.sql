-- bosun_sync — the least-privilege sync credential (001 T21, paid off as 022 T01).
--
-- The CI data-sync must not hold the owner key once accounts publish
-- claims third parties act on (022 orgs). This role can read/write the
-- sync pipeline's tables and NOTHING else — no DDL, no user data, no
-- auth schema. DDL (--apply-migrations) stays on the owner credential,
-- run manually on schema changes.
--
-- Run MANUALLY on the OWNER connection of each project (dev + prod):
--
--   docker run -i --rm -e DATABASE_URL -e PGOPTIONS postgres:16-alpine \
--     sh -c 'psql "$DATABASE_URL" -v sync_password="$SYNC_PASSWORD" -f -' \
--     < supabase/roles/bosun_sync.sql
--
-- Idempotent: re-running rotates the password and re-asserts the grants.
--
-- BYPASSRLS: the sync tables all have RLS enabled with (at most) public
-- read policies; the owner connection bypassed RLS as table owner. The
-- sync role bypasses it by attribute instead of carrying 35 write
-- policies. It is still boxed in by the grants below.

\set ON_ERROR_STOP on

-- \o /dev/null: set_config RETURNS the value — never let psql print it.
\o /dev/null
select set_config('bosun.sync_password', :'sync_password', false);
\o

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'bosun_sync') then
    execute format(
      'alter role bosun_sync with login bypassrls password %L',
      current_setting('bosun.sync_password'));
  else
    execute format(
      'create role bosun_sync login bypassrls password %L',
      current_setting('bosun.sync_password'));
  end if;
end $$;

\o /dev/null
select set_config('bosun.sync_password', '', false);
\o

grant usage on schema public to bosun_sync;

-- The write set: every table the pipeline inserts/updates/deletes
-- (derived from tools/data-sync/src on 2026-10-24 — update this list
-- when the pipeline grows a table, the verify step below will catch a
-- miss as a permission-denied sync failure).
grant select, insert, update, delete on table
  -- run bookkeeping
  game_versions, sync_runs, sync_changes,
  -- wiki game data
  materials, material_quality_tiers, material_location_odds,
  items, item_ports, item_stats,
  vehicles, vehicle_ports, vehicle_stats,
  locations, location_amenities,
  deposits, deposit_materials, deposit_locations,
  -- crafting (scmdb)
  blueprints, blueprint_ingredients, blueprint_dismantle_returns,
  blueprint_slots, blueprint_slot_options, blueprint_slot_modifiers,
  crafting_properties, crafting_meta, dismantle_blacklist,
  blueprint_reward_pools,
  -- market (024)
  market_listings, market_listing_observations, market_listing_snapshots,
  market_sellers, market_daily_stats, market_price_estimates,
  market_price_averages, commodity_price_averages,
  -- native-unit pricing (064)
  market_native_units, market_tier_bids,
  terminal_commodity_prices
to bosun_sync;

-- patch watch (052): the box keeps CIG's patch cycle (and declares
-- releases through the pu_versions grant below).
grant select, insert, update on table patch_cycle to bosun_sync;

-- The patch feed (pu-version.yml) appends newly-seen LIVE versions;
-- nothing ever updates or deletes rows, so the grant says exactly that.
grant select, insert on table pu_versions to bosun_sync;

-- Identity/serial sequences of exactly the granted tables.
do $$
declare s record;
begin
  for s in
    select seq.oid::regclass as seqname
    from pg_class seq
    join pg_depend d on d.objid = seq.oid and d.deptype in ('a', 'i')
    join pg_class tab on tab.oid = d.refobjid
    join pg_namespace n on n.oid = tab.relnamespace
    where seq.relkind = 'S' and n.nspname = 'public'
      and tab.relname = any (array[
        'game_versions', 'sync_runs', 'sync_changes',
        'materials', 'material_quality_tiers', 'material_location_odds',
        'items', 'item_ports', 'item_stats',
        'vehicles', 'vehicle_ports', 'vehicle_stats',
        'locations', 'location_amenities',
        'deposits', 'deposit_materials', 'deposit_locations',
        'blueprints', 'blueprint_ingredients', 'blueprint_dismantle_returns',
        'blueprint_slots', 'blueprint_slot_options', 'blueprint_slot_modifiers',
        'crafting_properties', 'crafting_meta', 'dismantle_blacklist',
        'market_listings', 'market_listing_observations', 'market_listing_snapshots',
        'market_sellers', 'market_daily_stats', 'market_price_estimates',
        'market_price_averages', 'commodity_price_averages',
        'market_native_units', 'market_tier_bids',
        'terminal_commodity_prices'])
  loop
    execute format('grant usage, select on sequence %s to bosun_sync', s.seqname);
  end loop;
end $$;

-- Verify afterwards ON THE NEW CREDENTIAL (not here — set role has its
-- own membership rules): reading game_versions works; `create table`
-- and selecting public.users both fail with insufficient privilege.

select 'bosun_sync ready' as status;

-- 056: the daily logbook prune (history older than 90 days). The role
-- gets the function and nothing on the tables — it cannot read a
-- single event.
grant execute on function logbook_prune (integer) to bosun_sync;

-- The deletion log (00120): read only, for the hourly copy out of the
-- database (docs/backup-runbook.md).
grant select on table deletion_log to bosun_sync;

-- 072: the UEX monitor's feed. The role writes the listings it read
-- and runs the matcher; it has nothing on watches, hits or tiers —
-- it cannot read what any player watches for.
grant select, insert on table uex_feed_listings to bosun_sync;
grant select, update on table uex_feed_state to bosun_sync;
grant usage, select on sequence uex_feed_listings_seq_seq to bosun_sync;
grant execute on function run_uex_watches () to bosun_sync;
