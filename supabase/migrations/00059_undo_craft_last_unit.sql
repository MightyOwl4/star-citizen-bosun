-- 00059: undo_craft chokes on a last-unit stack (bug, 2026-09-07).
-- The unit removal ran UPDATE quantity - 1 and only then deleted
-- empties — but the holdings check (quantity > 0) fires ON the update,
-- so undoing a craft whose product stack held exactly one unit failed
-- with "violates check constraint holdings_quantity_check" and nothing
-- was undone. Same shape move_holding always had: delete when fully
-- consumed, decrement otherwise. Body-only change, same signature —
-- no overload hazard.

create or replace function undo_craft(
  p_log_id bigint,
  p_refunds jsonb -- [{"material_uuid":"…","quality":907,"quantity":0.56,"unit":"scu"}, …]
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

  -- the unit: one off the holding with the same item + quality at the
  -- crafting location; refuse when it is not there any more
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
  -- a lone unit must be DELETED, not decremented to zero — the
  -- quantity > 0 check fires on the update itself
  update holdings set quantity = quantity - 1, updated_at = now()
   where id = v_holding and quantity > 1;
  if not found then
    delete from holdings where id = v_holding;
  end if;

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
