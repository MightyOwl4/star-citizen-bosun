-- 00061: grant hygiene — the migration chain becomes the single
-- source of Data API grant truth (Supabase retires the auto-grant for
-- new tables on 2026-10-30; audit 2026-09-23 found the live grant
-- layer was the permissive default nearly everywhere, inert only
-- because RLS gates rows and PostgREST has no TRUNCATE, while a fresh
-- chain replay left every post-00016 table API-invisible).
--
-- Shape: revoke everything table-level from the API roles, then
-- declare intent per category. service_role is deliberately not
-- referenced — it does not exist on a local replay, and on hosted it
-- keeps its Supabase-managed grants untouched.

revoke all on all tables in schema public from anon, authenticated;

-- Opt into the post-2026-10-30 world early where the auto-grant rides
-- default privileges: tables this (runner) role creates from now on
-- start with NO api-role privileges — every table-creating migration
-- must declare its own grants. No-op where no such defaults exist.
alter default privileges in schema public
  revoke all on tables from anon, authenticated;

-- ---- catalog & global data: read-only through the API -------------
-- (sync writes through its own role; anon needs reads for the public
-- shared-ship page's catalog lookups)
grant select on
  game_versions,
  materials,
  items,
  item_stats,
  item_ports,
  blueprints,
  blueprint_ingredients,
  blueprint_dismantle_returns,
  blueprint_slots,
  blueprint_slot_options,
  blueprint_slot_modifiers,
  crafting_properties,
  crafting_meta,
  dismantle_blacklist,
  locations,
  location_amenities,
  material_quality_tiers,
  material_location_odds,
  deposits,
  deposit_materials,
  deposit_locations,
  vehicles,
  vehicle_ports,
  vehicle_stats,
  pu_versions,
  sync_runs,
  sync_changes,
  terminal_commodity_prices,
  commodity_price_averages,
  market_price_averages,
  market_price_estimates,
  market_daily_stats,
  market_listings,
  market_listing_snapshots,
  market_listing_observations,
  market_sellers
to anon, authenticated;

-- ---- user data: authenticated CRUD, rows scoped by RLS ------------
-- (this list mirrors the rls-audit AUTH_WRITE whitelist exactly)
grant select, insert, update, delete on
  holdings,
  holding_compositions,
  holding_slot_qualities,
  craft_presets,
  craft_preset_values,
  refinery_orders,
  refinery_order_yields,
  transits,
  transit_cargo,
  trades,
  trade_lines,
  blueprint_flags,
  integrations,
  fleet,
  fleet_loadout,
  fleet_share,
  locker_kits,
  locker_slots,
  user_settings,
  wishlist_entries,
  wishlist_material_offsets
to authenticated;

-- craft_log: one row per craft, removed only by undo_craft() — which
-- is SECURITY INVOKER, so the DELETE grant is load-bearing (before
-- this migration prod worked on the auto-grant alone; a fresh replay
-- had undo silently unauthorized). No UPDATE: nothing edits a log row.
grant select, insert, delete on craft_log to authenticated;

-- ---- read-only user-adjacent tables -------------------------------
-- users: public handles, writes via the signup trigger (definer) plus
-- the one column below; holding_changes: written by the audit trigger
-- (definer), read by the History page. integration_events stays with
-- ZERO client grants — 00026 declared it service-role only.
grant select on users, holding_changes to authenticated;
grant update (handle) on users to authenticated;

-- _migrations stays API-invisible: no grants, RLS with zero policies.
