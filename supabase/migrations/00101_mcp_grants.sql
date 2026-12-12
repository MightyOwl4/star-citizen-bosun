-- 00101 (055): MCP connections — a Bosun-issued READ grant an AI
-- client presents to the Catalog MCP, so a chat can read its owner's
-- ledger. Deliberately NOT a Supabase session: a session token (and
-- the token Supabase's own OAuth server issues) can write through the
-- Data API as the user, past every check the app makes. A grant
-- reaches exactly one function, mcp_read, and that function only
-- selects.
--
-- The token is shown once, by mcp_grant_create, and stored only as
-- its sha-256. Revoking is deleting the row.

create table mcp_grants (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index mcp_grants_by_user on mcp_grants (user_id, created_at);

alter table mcp_grants enable row level security;
-- the owner lists and revokes; rows are BORN only through
-- mcp_grant_create (no insert policy, no insert grant), so a hash can
-- never be planted, and nothing is ever updated by a client
create policy "own rows read" on mcp_grants
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own rows revoke" on mcp_grants
  for delete to authenticated
  using (user_id = (select auth.uid()));
grant select (id, name, created_at, last_used_at), delete on mcp_grants to authenticated;

create trigger mcp_grants_cap before insert on mcp_grants
  for each row execute function assert_row_cap('user_id', '10', 'Connection cap reached: up to ten connections per account.');

-- Make a connection. Returns the token ONCE; only its hash is kept.
-- Two v4 uuids = 244 random bits, no extension needed.
create function mcp_grant_create(p_name text)
returns table (id bigint, token text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_token text;
  v_id bigint;
begin
  if v_user is null then
    raise exception 'sign in to make a connection';
  end if;
  v_token := 'bsn_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into mcp_grants (user_id, name, token_hash)
  values (v_user, btrim(p_name), sha256(convert_to(v_token, 'UTF8')))
  returning mcp_grants.id into v_id;
  return query select v_id, v_token;
end;
$$;
-- hosted projects default-grant new functions to the API roles:
-- name them, `from public` alone leaves anon holding EXECUTE
revoke all on function mcp_grant_create (text) from public, anon, authenticated;
grant execute on function mcp_grant_create (text) to authenticated;

-- THE door. One function, anon-executable (the MCP Worker holds only
-- the public key), every branch a select scoped to the grant's owner.
-- p_what picks a section of the ledger; p_args carries paging for
-- history. Third parties' handles (trades.peer_handle) never leave.
create function mcp_read(p_token text, p_what text, p_args jsonb default '{}'::jsonb)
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
