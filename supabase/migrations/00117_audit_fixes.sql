-- 00117: fixes from the 1.0 audit (066, docs/security-audit-2026-12-18.md).
-- Each block names the finding it closes. Every one of them was
-- reproduced on a fresh database before it was fixed; the cases live in
-- tools/data-sync/tests/audit-066.test.ts.
--
-- Nothing here changes what the web app of the day sends or reads.

-- ========================================== account deletion =======
-- [F-08] `not null` and `on delete set null` on one column: deleting
-- the author's account tried to null it and the whole deletion
-- aborted. The entry belongs to the org and outlives its author.
alter table org_wishlist alter column created_by drop not null;

-- [F-07] The cascade from users reaches craft_presets before
-- wishlist_entries, and the guard of 00060 refuses to drop a preset an
-- open wish points at: an account with such a wish could not be
-- deleted. The wishes go first, by hand.
-- [F-09] holding_changes was cleared BEFORE the user row went; the
-- cascade then deleted every holding and the audit trigger wrote one
-- fresh 'deleted' row each — the whole last inventory, kept for ever.
-- It is cleared after.
create or replace function delete_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  delete from public.wishlist_entries where user_id = uid;
  delete from public.users where id = uid;
  -- the audit trail has no FK by design; it goes last, so the rows the
  -- cascade has just written go with it
  delete from public.holding_changes where user_id = uid;
  if to_regclass('auth.users') is not null then
    execute 'delete from auth.users where id = $1' using uid;
  end if;
end;
$$;

-- [F-09] what earlier deletions left behind
delete from holding_changes c
 where not exists (select 1 from users u where u.id = c.user_id);

-- ============================================== org owner update ====
-- [F-23] 00078 wrote `m.org_id = id` inside the subquery, where the
-- bare `id` is org_members.id: the check passed only when a membership
-- row happened to carry its org's number — true for the first org of a
-- database, false for every later one, whose owner then could not
-- rename or edit it at all.
drop policy "owners update" on orgs;
create policy "owners update" on orgs
  for update to authenticated
  using (is_org_owner(id))
  with check (
    is_org_owner(id)
    and (default_lead_user_id is null
         or exists (select 1 from org_members m
                     where m.org_id = orgs.id
                       and m.user_id = orgs.default_lead_user_id))
  );

-- ======================================================== caps =====
-- [F-24] Three caps were still counted inside an insert policy, which
-- does not see the rows its own statement is adding (00078 says so in
-- its header, and moved only the other five): one statement of 500
-- pledges walked past a cap of 50. They become row triggers. The
-- policy counts stay as they are — harmless, and one fewer policy to
-- re-create.
create function org_pledges_cap()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if (select count(*) from org_pledges
       where org_id = new.org_id and user_id = new.user_id and status = 'pledged') >= 50 then
    raise exception 'Pledge cap reached: up to fifty open pledges per organisation.';
  end if;
  return new;
end;
$$;
revoke execute on function org_pledges_cap () from public, anon, authenticated;
create trigger org_pledges_cap before insert on org_pledges
  for each row execute function org_pledges_cap();

create function org_invites_cap()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if (select count(*) from org_invites
       where org_id = new.org_id and expires_at > now()) >= 10 then
    raise exception 'Invite cap reached: up to ten live invites per organisation.';
  end if;
  return new;
end;
$$;
revoke execute on function org_invites_cap () from public, anon, authenticated;
create trigger org_invites_cap before insert on org_invites
  for each row execute function org_invites_cap();

-- the per-kind lens trigger of 00098 left an org lens to the policy
create or replace function lenses_cap_per_kind()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.user_id is null then
    if new.org_id is not null
       and (select count(*) from lenses
             where org_id = new.org_id and kind = new.kind) >= 5 then
      raise exception 'Lens cap reached: up to five lenses of a kind per organisation.';
    end if;
    return new;
  end if;
  if (select count(*) from lenses
       where user_id = new.user_id and kind = new.kind) >= 5 then
    raise exception 'Lens cap reached: up to five lenses of a kind per account.';
  end if;
  return new;
end;
$$;

-- [F-24] The row caps fired on INSERT only, and four tables let the
-- capped parent be changed afterwards: fill parent A to its cap, move
-- the rows to parent B, repeat. Each table gets the narrowest answer
-- the app allows.
--
-- lens_rules: the app replaces rules (insert, then delete) and never
-- updates one.
revoke update on lens_rules from authenticated;

-- lens_shares: the app edits these columns and no others. Without
-- lens_id a link stays on its lens; without user_id an org owner can
-- no longer re-sign a co-owner's link [F-28 / DB-11].
revoke update on lens_shares from authenticated;
grant update (name, description, live, one_off, discord_id, discord_name, with_boxes,
              payload, snapshot_at, game_version_id, recorded_build)
  on lens_shares to authenticated;

-- org_contributions (the reconciler's upsert sets every column) and
-- org_wishlist keep their table-wide UPDATE; their cap also fires when
-- the parent column is written. An update that leaves the parent where
-- it was is not counted: the row is already in the count, and a pool
-- sitting exactly at its cap must still be refreshed.
create or replace function assert_row_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := to_jsonb(new) ->> tg_argv[0];
  v_count integer;
begin
  -- a null key is somebody else's row kind (an org lens has no user_id)
  if v_key is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and v_key is not distinct from (to_jsonb(old) ->> tg_argv[0]) then
    return new;
  end if;
  execute format('select count(*) from %I where %I::text = $1', tg_table_name, tg_argv[0])
    into v_count using v_key;
  if v_count >= tg_argv[1]::integer then
    raise exception '%', tg_argv[2];
  end if;
  return new;
end;
$$;

drop trigger org_contributions_cap on org_contributions;
create trigger org_contributions_cap before insert or update of member_id on org_contributions
  for each row execute function assert_row_cap('member_id', '1000', 'Contribution cap reached: a membership publishes at most a thousand pool rows.');
drop trigger org_wishlist_cap on org_wishlist;
create trigger org_wishlist_cap before insert or update of org_id on org_wishlist
  for each row execute function assert_row_cap('org_id', '200', 'Wishlist cap reached: up to two hundred entries per organisation.');

-- ===================================================== invites =====
-- [F-26] The client could set created_at and uses: an invite dated
-- 2099 with minus a hundred thousand uses passed the "seven days,
-- fifty uses" checks and never ran out. The app sends four columns.
revoke insert on org_invites from authenticated;
grant insert (org_id, code, expires_at, max_uses) on org_invites to authenticated;
alter table org_invites add constraint org_invites_uses_sane check (uses >= 0);

-- ============================================== callers with no id ==
-- [F-27] `x <> auth.uid()` is null, not true, for a caller with no id,
-- so these three doors let such a caller through. Only signed-in roles
-- may run them today; on hosted, anon could until 00102. The grant is
-- no longer the only guard.
create or replace function detach_lens(p_org_id bigint, p_user_id uuid default null, p_kind text default null)
returns org_members
language plpgsql security definer
set search_path = public
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_member org_members;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_kind is not null and p_kind not in ('materials', 'items') then
    raise exception 'unknown lens kind';
  end if;
  if v_target <> auth.uid() and not is_org_owner(p_org_id) then
    raise exception 'only an owner may detach another member''s lens';
  end if;
  select * into v_member from org_members
   where org_id = p_org_id and user_id = v_target for update;
  if not found then
    raise exception 'not a member of this organisation';
  end if;
  update org_members
     set lens_id = case when p_kind is null or p_kind = 'materials' then null else lens_id end,
         stash_lens_id = case when p_kind is null or p_kind = 'items' then null else stash_lens_id end
   where id = v_member.id
  returning * into v_member;
  return v_member;
end;
$$;

create or replace function hand_over_pledge(p_pledge_id bigint)
returns org_pledges
language plpgsql security definer
set search_path = public
as $$
declare
  v_pledge org_pledges;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select * into v_pledge from org_pledges where id = p_pledge_id for update;
  if not found or v_pledge.user_id <> auth.uid() then
    raise exception 'not your pledge';
  end if;
  if v_pledge.status <> 'pledged' then
    raise exception 'pledge is already %', v_pledge.status;
  end if;
  update org_pledges
     set status = 'handed_over', handed_over_at = now()
   where id = p_pledge_id
  returning * into v_pledge;
  return v_pledge;
end;
$$;

create or replace function confirm_pledge(p_pledge_id bigint)
returns org_pledges
language plpgsql security definer
set search_path = public
as $$
declare
  v_pledge org_pledges;
  v_lead uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select * into v_pledge from org_pledges where id = p_pledge_id for update;
  if not found then
    raise exception 'pledge not found';
  end if;
  select coalesce(w.lead_user_id, o.default_lead_user_id) into v_lead
    from org_wishlist w join orgs o on o.id = w.org_id
   where w.id = v_pledge.entry_id;
  if v_lead is not null
     and not exists (select 1 from org_members m
                      where m.org_id = v_pledge.org_id and m.user_id = v_lead) then
    v_lead := null;
  end if;
  if v_lead is not null then
    if v_lead <> auth.uid() then
      raise exception 'only the entry''s wishlist lead confirms deliveries';
    end if;
  elsif not exists (select 1 from org_members m
                     where m.org_id = v_pledge.org_id
                       and m.user_id = auth.uid()
                       and m.role = 'owner') then
    raise exception 'no lead is set — an org owner confirms deliveries';
  end if;
  if v_pledge.status <> 'handed_over' then
    raise exception 'pledge is %, not handed over', v_pledge.status;
  end if;
  update org_pledges
     set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid()
   where id = p_pledge_id
  returning * into v_pledge;
  return v_pledge;
end;
$$;

-- hosted default-grants EXECUTE on every function (00102): restated
revoke all on function detach_lens (bigint, uuid, text) from public, anon;
revoke all on function hand_over_pledge (bigint) from public, anon;
revoke all on function confirm_pledge (bigint) from public, anon;
revoke all on function delete_account () from public, anon;
grant execute on function detach_lens (bigint, uuid, text) to authenticated;
grant execute on function hand_over_pledge (bigint) to authenticated;
grant execute on function confirm_pledge (bigint) to authenticated;
grant execute on function delete_account () to authenticated;

-- ============================================ the connection door ===
-- [F-11] A trade went out as "the whole row minus user_id and
-- peer_handle". 00108 then added peer_ign — another player's in-game
-- name — and it left through the door the site promises never names a
-- trade partner. The two tables that can hold somebody else's words
-- are now built from the columns named here: a new column stays in
-- until someone lets it out. (transits.carrier is free text and stays
-- in as well.) The test pins the keys of every other section, so a new
-- column anywhere fails until it is reviewed.
--
-- Otherwise 00103's function, unchanged.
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
  c_trade_keys constant text[] := array[
    'id', 'direction', 'facility', 'location_uuid', 'transit_id', 'traded_at', 'recorded_build'];
  c_transit_keys constant text[] := array[
    'id', 'means', 'status', 'origin_uuid', 'destination_uuid', 'started_at', 'ended_at'];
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
        -- a trade names another player: only the named columns leave
        'trades', coalesce((
          select jsonb_agg(
                   (select jsonb_object_agg(e.key, e.value)
                      from jsonb_each(to_jsonb(t)) e where e.key = any (c_trade_keys))
                   order by t.traded_at desc)
          from t), '[]'::jsonb),
        'trade_lines', coalesce((
          select jsonb_agg(to_jsonb(l) order by l.trade_id, l.id)
          from trade_lines l where l.trade_id in (select id from t)), '[]'::jsonb),
        'transits', coalesce((
          select jsonb_agg(
                   (select jsonb_object_agg(e.key, e.value)
                      from jsonb_each(to_jsonb(x)) e where e.key = any (c_transit_keys))
                   order by x.started_at desc)
          from x), '[]'::jsonb),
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
