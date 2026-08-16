-- 00038: crafting is location-specific (the game's rule, 2026-08-10).
-- The fabricator uses the LOCAL inventory: materials not deposited at
-- the crafting location count as non-existent. craft_item() now
-- guards every deduction against p_location_uuid — this also kills
-- nondeterministic cross-location drains when the same mat/quality
-- sits in several hangars (a silent inventory desync).

create or replace function craft_item(
  p_item_uuid uuid,
  p_quality smallint,
  p_location_uuid uuid,
  p_recorded_build text,
  p_slot_qualities jsonb, -- [{"ordinal":0,"quality":907}, ...]
  p_deductions jsonb,     -- [{"holding_id":12,"take":0.56}, ...]
  p_wishlist_entry_id bigint default null
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_holding bigint;
  d record;
begin
  if v_user is null then
    raise exception 'craft_item: not signed in';
  end if;

  -- deduct first, all-or-nothing, LOCAL ONLY: a full-drain take
  -- deletes the row (the quantity > 0 check forbids landing on zero),
  -- a partial take decrements only while enough stock remains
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

  -- merge the product (the holdings merge-on-entry key)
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

  -- the slot mix describes the holding as last written (00035)
  delete from holding_slot_qualities where holding_id = v_holding;
  insert into holding_slot_qualities (holding_id, slot_ordinal, quality)
  select v_holding, (e->>'ordinal')::smallint, (e->>'quality')::smallint
    from jsonb_array_elements(p_slot_qualities) e;

  -- fulfil the wish, never past it (00037)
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
