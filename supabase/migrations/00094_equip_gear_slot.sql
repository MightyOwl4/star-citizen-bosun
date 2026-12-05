-- 00094: the worn loadout swaps the way a ship port does (00093).
--
-- useEquipGearSlot was the same two-step the fleet had — move the new
-- unit onto the character, upsert the worn row — and never touched
-- the unit the row linked before: equipping straight over a stash
-- piece left the old one "worn" with no slot pointing at it. Its
-- child rows were dropped client-side too, links and all.
--
-- Same rule as 00093: the piece a stash pick replaces lands where the
-- incoming unit came from; a replacement with no origin (library
-- pick, a unit already worn) is refused — unequip first. A piece
-- whose mounts hold stash-linked gear is refused as well (the page
-- already blocks it): that gear has no place to land either.

-- Returns the linked holding id, null when loose.
create function equip_gear_slot(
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
  v_worn uuid;
  src holdings%rowtype;
  v_old bigint;
  v_old_at uuid;
  v_origin uuid;
  v_new bigint;
  v_item uuid;
  v_quality smallint;
  v_links integer;
begin
  if v_user is null then
    raise exception 'equip_gear_slot: not signed in';
  end if;

  -- the worn header, created on first equip (one per user: the
  -- partial unique index settles a race)
  insert into locker_kits (user_id, location_uuid, name)
  values (v_user, null, '')
  on conflict (user_id) where location_uuid is null do nothing;
  select id into v_worn
    from locker_kits
   where user_id = v_user and location_uuid is null
     for update;

  perform 1
     from locker_slots
    where kit_id = v_worn
      and left(slot_key, length(p_slot_key) + 1) = p_slot_key || '/'
      and holding_id is not null;
  if found then
    raise exception 'linked gear sits on it — unequip that first';
  end if;

  select holding_id into v_old
    from locker_slots
   where kit_id = v_worn and slot_key = p_slot_key
     for update;

  if p_from_holding_id is null then
    -- loose: nothing moves, so a linked piece has nowhere to land
    if p_item_uuid is null then
      raise exception 'equip_gear_slot: nothing to equip';
    end if;
    if v_old is not null then
      raise exception 'unequip the piece on this slot first — a library piece has no place for it to land';
    end if;
    v_item := p_item_uuid;
  else
    select * into src from holdings where id = p_from_holding_id and user_id = v_user for update;
    if not found or src.item_uuid is null then
      raise exception 'equip_gear_slot: no such piece in your stash';
    end if;
    v_origin := src.location_uuid;
    v_item := src.item_uuid;
    v_quality := src.quality;

    if v_origin = v_worn then
      -- already worn: link it, move nothing — so nothing can be swapped out
      if v_old is not null and v_old <> src.id then
        raise exception 'unequip the piece on this slot first — the replacement is already worn, there is no place for it to land';
      end if;
      -- a merged holding of n units backs n worn slots, never more
      select count(*) into v_links
        from locker_slots
       where kit_id = v_worn and holding_id = src.id and slot_key <> p_slot_key;
      if v_links >= src.quantity then
        raise exception 'equip_gear_slot: every unit of that piece is already worn';
      end if;
      v_new := src.id;
    else
      v_new := move_holding(src.id, 1, v_worn);
      if v_old is not null then
        -- the swapped-out unit goes where the new one came from. A
        -- link whose unit is not worn is already broken: let it go.
        select location_uuid into v_old_at from holdings where id = v_old and user_id = v_user;
        if v_old_at = v_worn then
          perform move_holding(v_old, 1, v_origin);
        end if;
      end if;
    end if;
  end if;

  -- the old piece's mounts do not carry over to the new one
  delete from locker_slots
   where kit_id = v_worn
     and left(slot_key, length(p_slot_key) + 1) = p_slot_key || '/';

  insert into locker_slots (kit_id, slot_key, item_uuid, holding_id, quality, from_stash, updated_at)
  values (v_worn, p_slot_key, v_item, v_new, v_quality, v_new is not null, now())
  on conflict (kit_id, slot_key)
  do update set item_uuid = excluded.item_uuid, holding_id = excluded.holding_id,
                quality = excluded.quality, from_stash = excluded.from_stash, updated_at = now();
  return v_new;
end;
$$;

revoke all on function equip_gear_slot(text, uuid, bigint) from public;
grant execute on function equip_gear_slot(text, uuid, bigint) to authenticated;
