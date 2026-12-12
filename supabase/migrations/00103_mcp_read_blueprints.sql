-- 00103: mcp_read gains the `blueprints` section — which blueprints the
-- player has marked as owned (blueprint_flags.owned), uuids only.
--
-- Why: the first real use of the signed-in MCP (2026-12-12) proposed
-- crafting from a blueprint its owner does not have. The chat could
-- see materials, fleet and wishlist but not the one fact that decides
-- whether a craft is possible at all.
--
-- The function is otherwise 00101's, unchanged; same signature, so
-- CREATE OR REPLACE keeps its grants (anon only). They are restated
-- below because hosted Supabase default-grants EXECUTE (00102).

create or replace function mcp_read(p_token text, p_what text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_grant mcp_grants%rowtype;
  v_user uuid;
  v_limit integer := least(greatest(coalesce((p_args ->> 'limit')::integer, 50), 1), 200);
  v_before timestamptz := coalesce((p_args ->> 'before')::timestamptz, 'infinity');
  -- a ledger past this many holdings is cut, and says so
  c_rows constant integer := 20000;
begin
  select * into v_grant from mcp_grants
  where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'));
  if not found then
    raise exception 'invalid_grant';
  end if;
  v_user := v_grant.user_id;
  -- last-used, at most once a minute: reads stay cheap
  if v_grant.last_used_at is null or v_grant.last_used_at < now() - interval '1 minute' then
    update mcp_grants set last_used_at = now() where id = v_grant.id;
  end if;

  if p_what = 'whoami' then
    return jsonb_build_object('connection', v_grant.name, 'created_at', v_grant.created_at);

  elsif p_what = 'materials' then
    return (
      with h as (
        select * from holdings where user_id = v_user order by id limit c_rows
      )
      select jsonb_build_object(
        'holdings', coalesce((select jsonb_agg(to_jsonb(h) - 'user_id' - 'created_at') from h), '[]'::jsonb),
        'boxes', coalesce((
          select jsonb_agg(to_jsonb(b) - 'id' - 'written_at')
          from holding_boxes b where b.holding_id in (select id from h)), '[]'::jsonb),
        'slot_qualities', coalesce((
          select jsonb_agg(to_jsonb(s))
          from holding_slot_qualities s where s.holding_id in (select id from h)), '[]'::jsonb),
        'compositions', coalesce((
          select jsonb_agg(to_jsonb(c))
          from holding_compositions c where c.holding_id in (select id from h)), '[]'::jsonb),
        'truncated', (select count(*) from holdings where user_id = v_user) > c_rows
      )
    );

  elsif p_what = 'wishlist' then
    return jsonb_build_object(
      'entries', coalesce((
        select jsonb_agg(to_jsonb(w) - 'user_id' order by w.tier, w.position, w.id)
        from wishlist_entries w where w.user_id = v_user), '[]'::jsonb),
      'offsets', coalesce((
        select jsonb_agg(to_jsonb(o))
        from wishlist_material_offsets o
        join wishlist_entries w on w.id = o.entry_id
        where w.user_id = v_user), '[]'::jsonb)
    );

  elsif p_what = 'presets' then
    return jsonb_build_object(
      'presets', coalesce((
        select jsonb_agg(to_jsonb(p) - 'user_id' order by p.id)
        from craft_presets p where p.user_id = v_user), '[]'::jsonb),
      'values', coalesce((
        select jsonb_agg(to_jsonb(v) order by v.preset_id, v.ordinal)
        from craft_preset_values v
        join craft_presets p on p.id = v.preset_id
        where p.user_id = v_user), '[]'::jsonb)
    );

  elsif p_what = 'fleet' then
    return jsonb_build_object(
      'ships', coalesce((
        select jsonb_agg(to_jsonb(f) - 'user_id' order by f.position, f.created_at)
        from fleet f where f.user_id = v_user), '[]'::jsonb),
      'loadout', coalesce((
        select jsonb_agg(to_jsonb(l) order by l.ship_id, l.slot_key)
        from fleet_loadout l
        join fleet f on f.id = l.ship_id
        where f.user_id = v_user), '[]'::jsonb)
    );

  elsif p_what = 'locker' then
    return jsonb_build_object(
      'kits', coalesce((
        select jsonb_agg(to_jsonb(k) - 'user_id' order by k.created_at)
        from locker_kits k where k.user_id = v_user), '[]'::jsonb),
      'slots', coalesce((
        select jsonb_agg(to_jsonb(s) order by s.kit_id, s.slot_key)
        from locker_slots s
        join locker_kits k on k.id = s.kit_id
        where k.user_id = v_user), '[]'::jsonb),
      'sets', coalesce((
        select jsonb_agg(to_jsonb(s) - 'user_id' order by s.created_at)
        from stash_sets s where s.user_id = v_user), '[]'::jsonb),
      'set_pieces', coalesce((
        select jsonb_agg(to_jsonb(p) - 'user_id' order by p.set_id, p.id)
        from stash_set_pieces p where p.user_id = v_user), '[]'::jsonb)
    );

  elsif p_what = 'blueprints' then
    -- have / not have, nothing else: the "owned" marks of the crafting
    -- library (favourites stay private to the app)
    return jsonb_build_object(
      'owned', coalesce((
        select jsonb_agg(f.blueprint_uuid order by f.blueprint_uuid)
        from blueprint_flags f where f.user_id = v_user and f.owned), '[]'::jsonb)
    );

  elsif p_what = 'history' then
    return (
      with c as (
        select * from craft_log
        where user_id = v_user and crafted_at < v_before
        order by crafted_at desc limit v_limit
      ), r as (
        select * from refinery_orders
        where user_id = v_user and captured_at < v_before
        order by captured_at desc limit v_limit
      ), t as (
        select * from trades
        where user_id = v_user and traded_at < v_before
        order by traded_at desc limit v_limit
      ), x as (
        select * from transits
        where user_id = v_user and started_at < v_before
        order by started_at desc limit v_limit
      )
      select jsonb_build_object(
        'crafts', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id' order by c.crafted_at desc) from c), '[]'::jsonb),
        'refinery_orders', coalesce((select jsonb_agg(to_jsonb(r) - 'user_id' order by r.captured_at desc) from r), '[]'::jsonb),
        'refinery_yields', coalesce((
          select jsonb_agg(to_jsonb(y) order by y.order_id, y.position)
          from refinery_order_yields y where y.order_id in (select id from r)), '[]'::jsonb),
        -- a trade names another player: their handle stays here
        'trades', coalesce((select jsonb_agg(to_jsonb(t) - 'user_id' - 'peer_handle' order by t.traded_at desc) from t), '[]'::jsonb),
        'trade_lines', coalesce((
          select jsonb_agg(to_jsonb(l) order by l.trade_id, l.id)
          from trade_lines l where l.trade_id in (select id from t)), '[]'::jsonb),
        'transits', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.started_at desc) from x), '[]'::jsonb),
        'transit_cargo', coalesce((
          select jsonb_agg(to_jsonb(g) order by g.transit_id, g.id)
          from transit_cargo g where g.transit_id in (select id from x)), '[]'::jsonb),
        'limit', v_limit
      )
    );
  end if;

  raise exception 'unknown section %', p_what;
end;
$$;

revoke all on function mcp_read (text, text, jsonb) from public, anon, authenticated;
grant execute on function mcp_read (text, text, jsonb) to anon;
