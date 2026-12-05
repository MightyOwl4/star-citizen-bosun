-- 00093: equipping over a linked part is a SWAP (027 bug, 2026-12-04).
--
-- The client equipped a port in two steps — move_holding the new unit
-- aboard, upsert the fleet_loadout row — and never touched the unit
-- the row linked before. Equipping straight over a stash part (no
-- unequip first) left the old unit aboard with no port pointing at
-- it: Stash said "on the Mole", the ship page showed only the new
-- one, and the hull could not be removed (nothing to unequip).
-- Restoring stock over a linked part stranded it the same way.
--
-- Rule (user call 2026-12-05): the part a stash pick replaces lands
-- where the incoming unit came from — the game drops a swapped part
-- into local inventory. A replacement with no origin (library pick,
-- stock restore, a unit already aboard) has nowhere to put it, so it
-- is refused: unequip first. Server-side, so a swap is whole or not
-- at all.

-- ---- equip_port: stash pick (p_from_holding_id) or loose
-- (p_item_uuid alone). Returns the linked holding id, null when loose.
create function equip_port(
  p_ship_id uuid,
  p_slot_key text,
  p_item_uuid uuid,
  p_from_holding_id bigint default null
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  src holdings%rowtype;
  v_old bigint;
  v_old_at uuid;
  v_origin uuid;
  v_new bigint;
  v_links integer;
begin
  if v_user is null then
    raise exception 'equip_port: not signed in';
  end if;
  perform 1 from fleet where id = p_ship_id and user_id = v_user for update;
  if not found then
    raise exception 'equip_port: no such ship';
  end if;

  select holding_id into v_old
    from fleet_loadout
   where ship_id = p_ship_id and slot_key = p_slot_key
     for update;

  if p_from_holding_id is null then
    -- loose: nothing moves, so a linked part has nowhere to land
    if p_item_uuid is null then
      raise exception 'equip_port: nothing to equip';
    end if;
    if v_old is not null then
      raise exception 'unequip the part on this port first — a library part has no place for it to land';
    end if;
    insert into fleet_loadout (ship_id, slot_key, item_uuid, holding_id, quality, updated_at)
    values (p_ship_id, p_slot_key, p_item_uuid, null, null, now())
    on conflict (ship_id, slot_key)
    do update set item_uuid = excluded.item_uuid, holding_id = null, quality = null, updated_at = now();
    return null;
  end if;

  select * into src from holdings where id = p_from_holding_id and user_id = v_user for update;
  if not found or src.item_uuid is null then
    raise exception 'equip_port: no such part in your stash';
  end if;
  v_origin := src.location_uuid;

  if v_origin = p_ship_id then
    -- already aboard: link it, move nothing — so nothing can be swapped out
    if v_old is not null and v_old <> src.id then
      raise exception 'unequip the part on this port first — the replacement is already aboard, there is no place for it to land';
    end if;
    -- a merged holding of n units backs n ports, never more
    select count(*) into v_links
      from fleet_loadout
     where holding_id = src.id and not (ship_id = p_ship_id and slot_key = p_slot_key);
    if v_links >= src.quantity then
      raise exception 'equip_port: every unit of that part is already on a port';
    end if;
    v_new := src.id;
  else
    v_new := move_holding(src.id, 1, p_ship_id);
    if v_old is not null then
      -- the swapped-out unit goes where the new one came from. A link
      -- whose unit is not aboard is already broken: just let it go.
      select location_uuid into v_old_at from holdings where id = v_old and user_id = v_user;
      if v_old_at = p_ship_id then
        perform move_holding(v_old, 1, v_origin);
      end if;
    end if;
  end if;

  insert into fleet_loadout (ship_id, slot_key, item_uuid, holding_id, quality, updated_at)
  values (p_ship_id, p_slot_key, src.item_uuid, v_new, src.quality, now())
  on conflict (ship_id, slot_key)
  do update set item_uuid = excluded.item_uuid, holding_id = excluded.holding_id,
                quality = excluded.quality, updated_at = now();
  return v_new;
end;
$$;

revoke all on function equip_port(uuid, text, uuid, bigint) from public;
grant execute on function equip_port(uuid, text, uuid, bigint) to authenticated;

-- ---- restore_stock_port: the port and its module slots go back to
-- stock (no rows). Refused while any of them links a stash unit.
create function restore_stock_port(
  p_ship_id uuid,
  p_slot_key text
) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'restore_stock_port: not signed in';
  end if;
  perform 1 from fleet where id = p_ship_id and user_id = v_user for update;
  if not found then
    raise exception 'restore_stock_port: no such ship';
  end if;
  perform 1
     from fleet_loadout
    where ship_id = p_ship_id
      and (slot_key = p_slot_key or left(slot_key, length(p_slot_key) + 1) = p_slot_key || '/')
      and holding_id is not null;
  if found then
    raise exception 'unequip the stash part on this port first — restoring stock has no place for it to land';
  end if;
  delete from fleet_loadout
   where ship_id = p_ship_id
     and (slot_key = p_slot_key or left(slot_key, length(p_slot_key) + 1) = p_slot_key || '/');
end;
$$;

revoke all on function restore_stock_port(uuid, text) from public;
grant execute on function restore_stock_port(uuid, text) to authenticated;
