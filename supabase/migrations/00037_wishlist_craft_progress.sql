-- 00037: crafting fulfils the wish. Without bookkeeping a crafted
-- entry keeps reserving materials already consumed (overbooking) and
-- the wish never completes. `count` stays the WISH; `crafted_count`
-- tracks fulfilment; remaining = count - crafted_count drives
-- allocation. An entry with nothing remaining is CLOSED — it stops
-- reserving and moves to the wishlist's crafted log (raising the wish
-- count reopens it).
--
-- craft_item() gains an optional wishlist entry: the increment rides
-- the SAME transaction as the craft, guarded against overshooting the
-- wish — a stale batch plan cannot overbook.

alter table wishlist_entries
  add column crafted_count integer not null default 0 check (crafted_count >= 0);

alter table wishlist_entries
  add column last_crafted_at timestamptz;

drop function craft_item(uuid, smallint, uuid, text, jsonb, jsonb);

create function craft_item(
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

  -- deduct first, all-or-nothing: a full-drain take deletes the row
  -- (the quantity > 0 check forbids landing on zero), a partial take
  -- decrements only while enough stock remains
  for d in
    select (e->>'holding_id')::bigint as id, (e->>'take')::numeric as take
    from jsonb_array_elements(p_deductions) e
  loop
    if d.take <= 0 then
      raise exception 'craft_item: non-positive take for holding %', d.id;
    end if;
    delete from holdings
     where id = d.id and user_id = v_user and quantity = d.take;
    if not found then
      update holdings
         set quantity = quantity - d.take, updated_at = now()
       where id = d.id and user_id = v_user and quantity > d.take;
      if not found then
        raise exception
          'craft_item: stock changed — holding % no longer covers the take', d.id;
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

  -- fulfil the wish, never past it: crafted_count < count or the
  -- whole craft rolls back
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

revoke all on function craft_item(uuid, smallint, uuid, text, jsonb, jsonb, bigint) from public;
grant execute on function craft_item(uuid, smallint, uuid, text, jsonb, jsonb, bigint) to authenticated;
