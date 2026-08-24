-- 00050: move_holding carries the slot mix along (bug, 2026-08-24).
-- 00045 inserted a fresh destination row and let the source's
-- holding_slot_qualities cascade away, so every stash→ship equip (and
-- every unequip back) flattened a crafted item to its average quality
-- — the ship page then showed lower props than crafted.
--
-- Rule: the mix follows the unit. A brand-new destination row gets a
-- copy of the source rows; a merge into an existing stack keeps that
-- stack's rows (same-average merges are the documented 00035
-- limitation). When the source keeps a remainder its rows stay put.

create or replace function move_holding(
  p_holding_id bigint,
  p_quantity numeric,
  p_location_uuid uuid
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  src holdings%rowtype;
  v_id bigint;
  v_inserted boolean;
begin
  if v_user is null then
    raise exception 'move_holding: not signed in';
  end if;
  if p_quantity <= 0 then
    raise exception 'move_holding: non-positive quantity';
  end if;
  select * into src from holdings where id = p_holding_id and user_id = v_user for update;
  if not found then
    raise exception 'move_holding: no such holding';
  end if;
  if src.quantity < p_quantity then
    raise exception 'move_holding: only % held', src.quantity;
  end if;
  if src.location_uuid = p_location_uuid then
    return src.id;
  end if;

  -- land first so the mix can be copied before the source (and its
  -- cascading slot rows) goes away
  insert into holdings
    (user_id, material_uuid, item_uuid, location_uuid, quality,
     quantity, unit, recorded_build)
  values
    (v_user, src.material_uuid, src.item_uuid, p_location_uuid, src.quality,
     p_quantity, src.unit, src.recorded_build)
  on conflict (user_id, material_uuid, item_uuid, location_uuid, quality)
  do update set quantity = holdings.quantity + excluded.quantity,
                updated_at = now()
  returning id, (xmax = 0) into v_id, v_inserted;

  if v_inserted then
    insert into holding_slot_qualities (holding_id, slot_ordinal, quality)
    select v_id, slot_ordinal, quality
      from holding_slot_qualities
     where holding_id = src.id;
  end if;

  if src.quantity = p_quantity then
    delete from holdings where id = src.id;
  else
    update holdings set quantity = quantity - p_quantity, updated_at = now() where id = src.id;
  end if;

  return v_id;
end;
$$;

revoke all on function move_holding(bigint, numeric, uuid) from public;
grant execute on function move_holding(bigint, numeric, uuid) to authenticated;
