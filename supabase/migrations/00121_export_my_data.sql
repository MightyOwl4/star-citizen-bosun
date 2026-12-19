-- 066 T43 — a player's own data as one file (COMMITMENT.md, "Your data"
-- and "If Bosun stops": "you can take your data with you in a file").
--
-- export_my_data() returns everything the database holds under the
-- caller's account as one JSON document: each table by its name, each
-- row as it is stored. The list below is closed and reviewed — the test
-- (tools/data-sync/tests/export-my-data.test.ts) fails when a table
-- that hangs on an account is neither exported nor named there as left
-- out, so a new feature cannot quietly stay out of the file.
--
-- SECURITY DEFINER, because three of the tables are closed to the API
-- roles altogether (the UEX account, the AI connections, the UEX event
-- log) and the rest carry rules that also show OTHER players' rows
-- (organisations, shared lenses): the function asks for the caller's
-- rows by account number, never by what the rules happen to show.
--
-- Left out on purpose:
--   · three secrets, which are not the player's data but keys to it:
--     the encrypted UEX key, an AI connection's token hash, the UEX
--     event sink's token;
--   · what belongs to an organisation and not to one member: the
--     organisation itself, its invites, its wishlist. The caller's
--     membership, contributions and pledges are in.

create or replace function export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  spec record;
  rows jsonb;
  tables jsonb := '{}'::jsonb;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  for spec in
    select * from (values
      -- the account itself
      ('users',                     'id = $1',                                   array[]::text[]),
      ('user_settings',             'user_id = $1',                              array[]::text[]),
      -- materials and what is stored
      ('holdings',                  'user_id = $1',                              array[]::text[]),
      ('holding_boxes',             'holding_id in (select id from holdings where user_id = $1)', array[]::text[]),
      ('holding_compositions',      'holding_id in (select id from holdings where user_id = $1)', array[]::text[]),
      ('holding_slot_qualities',    'holding_id in (select id from holdings where user_id = $1)', array[]::text[]),
      ('holding_changes',           'user_id = $1',                              array[]::text[]),
      ('stash_sets',                'user_id = $1',                              array[]::text[]),
      ('stash_set_pieces',          'user_id = $1',                              array[]::text[]),
      ('locker_kits',               'user_id = $1',                              array[]::text[]),
      ('locker_slots',              'kit_id in (select id from locker_kits where user_id = $1)', array[]::text[]),
      -- refining, crafting, the wishlist
      ('refinery_orders',           'user_id = $1',                              array[]::text[]),
      ('refinery_order_yields',     'order_id in (select id from refinery_orders where user_id = $1)', array[]::text[]),
      ('blueprint_flags',           'user_id = $1',                              array[]::text[]),
      ('craft_presets',             'user_id = $1',                              array[]::text[]),
      ('craft_preset_values',       'preset_id in (select id from craft_presets where user_id = $1)', array[]::text[]),
      ('craft_log',                 'user_id = $1',                              array[]::text[]),
      ('wishlist_entries',          'user_id = $1',                              array[]::text[]),
      ('wishlist_material_offsets', 'entry_id in (select id from wishlist_entries where user_id = $1)', array[]::text[]),
      -- ships
      ('fleet',                     'user_id = $1',                              array[]::text[]),
      ('fleet_loadout',             'ship_id in (select id from fleet where user_id = $1)', array[]::text[]),
      ('fleet_share',               'user_id = $1',                              array[]::text[]),
      -- moving and trading
      ('transits',                  'user_id = $1',                              array[]::text[]),
      ('transit_cargo',             'transit_id in (select id from transits where user_id = $1)', array[]::text[]),
      ('transit_cargo_boxes',       'cargo_id in (select c.id from transit_cargo c join transits t on t.id = c.transit_id where t.user_id = $1)', array[]::text[]),
      ('trades',                    'user_id = $1',                              array[]::text[]),
      ('trade_lines',               'trade_id in (select id from trades where user_id = $1)', array[]::text[]),
      ('trade_line_boxes',          'line_id in (select l.id from trade_lines l join trades t on t.id = l.trade_id where t.user_id = $1)', array[]::text[]),
      -- lenses, share links, organisations
      ('lenses',                    'user_id = $1',                              array[]::text[]),
      ('lens_rules',                'lens_id in (select id from lenses where user_id = $1)', array[]::text[]),
      ('lens_shares',               'user_id = $1',                              array[]::text[]),
      ('org_members',               'user_id = $1',                              array[]::text[]),
      ('org_contributions',         'user_id = $1',                              array[]::text[]),
      ('org_pledges',               'user_id = $1',                              array[]::text[]),
      -- the logbook
      ('logbook_events',            'user_id = $1',                              array[]::text[]),
      ('logbook_state',             'user_id = $1',                              array[]::text[]),
      ('logbook_place_sightings',   'user_id = $1',                              array[]::text[]),
      ('pending_dismissals',        'user_id = $1',                              array[]::text[]),
      -- connections to other services, without their keys
      ('integrations',              'user_id = $1',                              array['sink_token']),
      ('integration_events',        'user_id = $1',                              array[]::text[]),
      ('uex_accounts',              'user_id = $1',                              array['secret_key_enc']),
      ('uex_feeds',                 'user_id = $1',                              array[]::text[]),
      ('mcp_grants',                'user_id = $1',                              array['token_hash'])
    ) as s(name, mine, without)
  loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t) - $2), ''[]''::jsonb) from %I t where %s',
      spec.name, spec.mine)
      into rows using uid, spec.without;
    tables := tables || jsonb_build_object(spec.name, rows);
  end loop;

  return jsonb_build_object(
    'format', 'bosun-export',
    'version', 1,
    'exported_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'account', uid,
    'about', 'Everything Bosun keeps under this account, each table by its name, each row as it is stored. '
          || 'Left out: three keys (the encrypted UEX key, an AI connection''s token hash, the UEX event token) '
          || 'and what belongs to an organisation as a whole. Ids of materials, items and places are the game data''s own.',
    'tables', tables
  );
end
$$;

revoke all on function export_my_data() from public, anon, authenticated;
grant execute on function export_my_data() to authenticated;
