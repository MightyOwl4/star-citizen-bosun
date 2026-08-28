-- 031 — Item history · declare lost.
--
-- holding_changes has logged every holdings write since 00006 but never
-- the WHY. Each row now carries a channel (closed list), an optional
-- reference to the record that caused it (trade / transit / craft) and
-- an optional note. The audit trigger learns them from, in order:
--   1. transaction-local settings (bosun.channel, bosun.ref_kind,
--      bosun.ref_id, bosun.note) — set by RPCs via set_config(…, true);
--   2. request headers (x-bosun-channel, x-bosun-ref-kind,
--      x-bosun-ref-id, x-bosun-note) — declared by the client on plain
--      table writes and on rpc calls (PostgREST exposes them);
--   3. 'edited' — a write that declares nothing.
-- A bad value degrades to 'edited'; the log never fails a write.
-- Declaring lost is a write-off: the units leave the ledger under the
-- channel 'lost' with a note — distinct from a delete (a correction)
-- and from a sell (money changed hands).

alter table holding_changes
  add column channel text not null default 'edited'
    check (channel in ('added', 'edited', 'deleted', 'trade', 'transit',
                       'craft', 'uncraft', 'patch', 'equip', 'lost')),
  add column ref_kind text check (ref_kind in ('trade', 'transit', 'craft')),
  add column ref_id bigint,
  add column note text;

create index holding_changes_items_by_user
  on holding_changes (user_id, changed_at desc, id desc)
  where item_uuid is not null;

-- ---- change context ---------------------------------------------------
create or replace function holding_change_context(
  out channel text, out ref_kind text, out ref_id bigint, out note text
) returns record
language plpgsql
stable
set search_path = public
as $$
declare
  h json;
  v text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;

  v := coalesce(nullif(current_setting('bosun.channel', true), ''), h->>'x-bosun-channel');
  channel := case
    when v in ('added', 'edited', 'deleted', 'trade', 'transit',
               'craft', 'uncraft', 'patch', 'equip', 'lost') then v
    else 'edited'
  end;

  v := coalesce(nullif(current_setting('bosun.ref_kind', true), ''), h->>'x-bosun-ref-kind');
  ref_kind := case when v in ('trade', 'transit', 'craft') then v else null end;

  v := coalesce(nullif(current_setting('bosun.ref_id', true), ''), h->>'x-bosun-ref-id');
  begin
    ref_id := case when ref_kind is null then null else v::bigint end;
  exception when others then
    ref_id := null;
  end;
  if ref_id is null then ref_kind := null; end if;

  note := nullif(left(coalesce(nullif(current_setting('bosun.note', true), ''), h->>'x-bosun-note'), 500), '');
end;
$$;
revoke execute on function holding_change_context() from public, anon, authenticated;

create or replace function log_holding_change() returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  c record;
begin
  c := holding_change_context();
  if tg_op = 'INSERT' then
    insert into holding_changes
      (user_id, material_uuid, item_uuid, location_uuid, quality, change,
       quantity_before, quantity_after, channel, ref_kind, ref_id, note)
    values
      (new.user_id, new.material_uuid, new.item_uuid, new.location_uuid, new.quality, 'created',
       null, new.quantity, c.channel, c.ref_kind, c.ref_id, c.note);
    return new;
  elsif tg_op = 'UPDATE' then
    new.updated_at := now();
    insert into holding_changes
      (user_id, material_uuid, item_uuid, location_uuid, quality, change,
       quantity_before, quantity_after, channel, ref_kind, ref_id, note)
    values
      (new.user_id, new.material_uuid, new.item_uuid, new.location_uuid, new.quality, 'updated',
       old.quantity, new.quantity, c.channel, c.ref_kind, c.ref_id, c.note);
    return new;
  else
    insert into holding_changes
      (user_id, material_uuid, item_uuid, location_uuid, quality, change,
       quantity_before, quantity_after, channel, ref_kind, ref_id, note)
    values
      (old.user_id, old.material_uuid, old.item_uuid, old.location_uuid, old.quality, 'deleted',
       old.quantity, null, c.channel, c.ref_kind, c.ref_id, c.note);
    return old;
  end if;
end;
$$;

-- ---- write-offs ------------------------------------------------------
create function write_off_holding(p_id bigint, p_quantity numeric, p_note text default null)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  h holdings%rowtype;
begin
  if v_user is null then
    raise exception 'write_off_holding: not signed in';
  end if;
  select * into h from holdings where id = p_id and user_id = v_user for update;
  if not found then
    raise exception 'write_off_holding: no such holding';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > h.quantity then
    raise exception 'write_off_holding: quantity must be within (0, %]', h.quantity;
  end if;
  perform set_config('bosun.channel', 'lost', true);
  perform set_config('bosun.note', coalesce(p_note, ''), true);
  if p_quantity = h.quantity then
    delete from holdings where id = h.id;
  else
    update holdings set quantity = quantity - p_quantity where id = h.id;
  end if;
end;
$$;
revoke all on function write_off_holding(bigint, numeric, text) from public;
grant execute on function write_off_holding(bigint, numeric, text) to authenticated;

-- every stash-linked part aboard the ship goes down with it; the ports
-- are emptied by the 00056 trigger, the hull stays registered
create function write_off_ship(p_ship_id uuid, p_note text default null)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  n integer;
begin
  if v_user is null then
    raise exception 'write_off_ship: not signed in';
  end if;
  if not exists (select 1 from fleet where id = p_ship_id and user_id = v_user) then
    raise exception 'write_off_ship: no such ship';
  end if;
  perform set_config('bosun.channel', 'lost', true);
  perform set_config('bosun.note', coalesce(p_note, ''), true);
  delete from holdings h
   where h.user_id = v_user and h.location_uuid = p_ship_id
     and exists (select 1 from fleet_loadout l where l.ship_id = p_ship_id and l.holding_id = h.id);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function write_off_ship(uuid, text) from public;
grant execute on function write_off_ship(uuid, text) to authenticated;

-- ---- craft / uncraft stamp their own reference -------------------------
-- Same signatures as 00054/00055 → create or replace keeps one overload.
create or replace function craft_item(
  p_item_uuid uuid,
  p_quality smallint,
  p_location_uuid uuid,
  p_recorded_build text,
  p_slot_qualities jsonb,
  p_deductions jsonb,
  p_wishlist_entry_id bigint default null,
  p_blueprint_uuid uuid default null
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_holding bigint;
  v_log bigint;
  d record;
begin
  if v_user is null then
    raise exception 'craft_item: not signed in';
  end if;

  -- the fact of the craft first (029), so every holdings write below is
  -- logged against it
  insert into craft_log
    (user_id, blueprint_uuid, item_uuid, quality, slots, location_uuid,
     recorded_build, wishlist_entry_id, deducted)
  values
    (v_user,
     coalesce(p_blueprint_uuid,
              (select blueprint_uuid from wishlist_entries where id = p_wishlist_entry_id)),
     p_item_uuid, p_quality, coalesce(p_slot_qualities, '[]'::jsonb), p_location_uuid,
     p_recorded_build, p_wishlist_entry_id,
     jsonb_array_length(coalesce(p_deductions, '[]'::jsonb)) > 0)
  returning id into v_log;
  perform set_config('bosun.channel', 'craft', true);
  perform set_config('bosun.ref_kind', 'craft', true);
  perform set_config('bosun.ref_id', v_log::text, true);

  for d in
    select (e->>'holding_id')::bigint as id, (e->>'take')::numeric as take
    from jsonb_array_elements(p_deductions) e
  loop
    if d.take <= 0 then
      raise exception 'craft_item: non-positive take for holding %', d.id;
    end if;
    delete from holdings
     where id = d.id and user_id = v_user
       and location_uuid = p_location_uuid and quantity = d.take;
    if not found then
      update holdings
         set quantity = quantity - d.take, updated_at = now()
       where id = d.id and user_id = v_user
         and location_uuid = p_location_uuid and quantity > d.take;
      if not found then
        raise exception
          'craft_item: holding % is not at the crafting location or no longer covers the take', d.id;
      end if;
    end if;
  end loop;

  select id into v_holding
    from holdings
   where user_id = v_user and item_uuid = p_item_uuid
     and location_uuid = p_location_uuid and quality = p_quality;
  if found then
    update holdings
       set quantity = quantity + 1, updated_at = now()
     where id = v_holding;
  else
    insert into holdings
      (user_id, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
    values
      (v_user, p_item_uuid, p_location_uuid, p_quality, 1, 'count', p_recorded_build)
    returning id into v_holding;
  end if;

  delete from holding_slot_qualities where holding_id = v_holding;
  insert into holding_slot_qualities (holding_id, slot_ordinal, quality)
  select v_holding, (e->>'ordinal')::smallint, (e->>'quality')::smallint
    from jsonb_array_elements(p_slot_qualities) e;

  if p_wishlist_entry_id is not null then
    update wishlist_entries
       set crafted_count = crafted_count + 1, last_crafted_at = now()
     where id = p_wishlist_entry_id and user_id = v_user
       and crafted_count < count;
    if not found then
      raise exception
        'craft_item: wishlist entry % is gone or already fulfilled', p_wishlist_entry_id;
    end if;
  end if;

  return v_holding;
end;
$$;

create or replace function undo_craft(
  p_log_id bigint,
  p_refunds jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  l craft_log%rowtype;
  v_holding bigint;
  v_refunded integer := 0;
  r record;
begin
  if v_user is null then
    raise exception 'undo_craft: not signed in';
  end if;
  select * into l from craft_log where id = p_log_id and user_id = v_user for update;
  if not found then
    raise exception 'undo_craft: no such craft';
  end if;
  if l.backfilled then
    raise exception 'undo_craft: this craft predates the log — Bosun does not know where the unit sits';
  end if;
  perform set_config('bosun.channel', 'uncraft', true);
  perform set_config('bosun.ref_kind', 'craft', true);
  perform set_config('bosun.ref_id', l.id::text, true);

  select id into v_holding
    from holdings
   where user_id = v_user and item_uuid = l.item_uuid
     and location_uuid is not distinct from l.location_uuid
     and quality is not distinct from l.quality
     and quantity >= 1
   for update;
  if not found then
    raise exception 'undo_craft: the unit is no longer at the crafting location (moved, traded or equipped) — nothing undone';
  end if;
  update holdings set quantity = quantity - 1, updated_at = now() where id = v_holding;
  delete from holdings where id = v_holding and quantity <= 0;

  if l.deducted then
    for r in
      select (e->>'material_uuid')::uuid as material_uuid,
             (e->>'quality')::smallint as quality,
             (e->>'quantity')::numeric as quantity,
             coalesce(e->>'unit', 'scu') as unit
      from jsonb_array_elements(coalesce(p_refunds, '[]'::jsonb)) e
    loop
      if r.quantity <= 0 then continue; end if;
      insert into holdings
        (user_id, material_uuid, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
      values
        (v_user, r.material_uuid, null, l.location_uuid, r.quality, r.quantity, r.unit,
         coalesce(l.recorded_build, ''))
      on conflict (user_id, material_uuid, item_uuid, location_uuid, quality)
      do update set quantity = holdings.quantity + excluded.quantity, updated_at = now();
      v_refunded := v_refunded + 1;
    end loop;
  end if;

  if l.wishlist_entry_id is not null then
    update wishlist_entries
       set crafted_count = greatest(crafted_count - 1, 0)
     where id = l.wishlist_entry_id and user_id = v_user;
  end if;

  delete from craft_log where id = l.id;
  return jsonb_build_object('unit_removed', true, 'refunded', v_refunded);
end;
$$;
