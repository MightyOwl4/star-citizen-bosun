-- 00053: the roll knows about ships (016 × 027, confirmed in 4.10 on
-- 2026-08-27: equipped components stayed aboard, reachable through
-- insurance; crafted gear survived; materials went).
-- 00039 treated a ship id like any away location and dragged aboard
-- parts to the home residence while fleet_loadout kept pointing at
-- them. Now the caller says what the game did:
--   p_parts_stay_aboard = true  → holdings located on the user's ships
--                                 are left alone (the default reality);
--   p_parts_stay_aboard = false → they land at home like everything
--                                 else AND their loadout links are
--                                 cleared (ports revert to stock) — the
--                                 honest mirror of "parts in home
--                                 inventory".

drop function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean);

create function roll_patch(
  p_home_location uuid,
  p_delete_materials boolean,
  p_delete_gems boolean,
  p_gem_item_uuids uuid[],
  p_gem_material_uuids uuid[],
  p_reset_wishlist boolean,
  p_parts_stay_aboard boolean default true
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_ships uuid[];
  v_deleted_materials integer := 0;
  v_deleted_gems integer := 0;
  v_merged integer := 0;
  v_moved integer := 0;
  v_aboard_kept integer := 0;
  v_unequipped integer := 0;
  v_wishlist integer := 0;
  v_count integer;
  k record;
begin
  if v_user is null then
    raise exception 'roll_patch: not signed in';
  end if;
  if p_home_location is null then
    raise exception 'roll_patch: home location required';
  end if;

  select coalesce(array_agg(id), '{}') into v_ships from fleet where user_id = v_user;

  -- ---- the wipe, per the checklist ---------------------------------
  if p_delete_materials then
    delete from holdings
     where user_id = v_user and material_uuid is not null
       and not (material_uuid = any(coalesce(p_gem_material_uuids, '{}')));
    get diagnostics v_deleted_materials = row_count;
  end if;

  if p_delete_gems then
    delete from holdings
     where user_id = v_user
       and (item_uuid = any(coalesce(p_gem_item_uuids, '{}'))
         or material_uuid = any(coalesce(p_gem_material_uuids, '{}')));
    get diagnostics v_deleted_gems = row_count;
  end if;

  -- ---- parts aboard ships ------------------------------------------
  if p_parts_stay_aboard then
    select count(*) into v_aboard_kept
      from holdings where user_id = v_user and location_uuid = any(v_ships);
  else
    -- the units land at home below; the ports forget them now
    delete from fleet_loadout l
     using holdings h
     where h.id = l.holding_id and h.user_id = v_user and h.location_uuid = any(v_ships);
    get diagnostics v_unequipped = row_count;
  end if;

  -- ---- the consolidation -------------------------------------------
  -- Per (subject, quality) held away from home (and, when they stay,
  -- not aboard a ship), land the total on ONE row at home. Slot mixes:
  -- the surviving row's mix wins (00035 "as last written").
  for k in
    select material_uuid, item_uuid, quality,
           sum(quantity) as total, min(id) as keeper
      from holdings
     where user_id = v_user and location_uuid <> p_home_location
       and not (p_parts_stay_aboard and location_uuid = any(v_ships))
     group by material_uuid, item_uuid, quality
  loop
    update holdings
       set quantity = quantity + k.total, updated_at = now()
     where user_id = v_user and location_uuid = p_home_location
       and material_uuid is not distinct from k.material_uuid
       and item_uuid is not distinct from k.item_uuid
       and quality is not distinct from k.quality;
    if found then
      delete from holdings
       where user_id = v_user and location_uuid <> p_home_location
         and not (p_parts_stay_aboard and location_uuid = any(v_ships))
         and material_uuid is not distinct from k.material_uuid
         and item_uuid is not distinct from k.item_uuid
         and quality is not distinct from k.quality;
      get diagnostics v_count = row_count;
      v_merged := v_merged + v_count;
    else
      delete from holdings
       where user_id = v_user and location_uuid <> p_home_location
         and not (p_parts_stay_aboard and location_uuid = any(v_ships))
         and id <> k.keeper
         and material_uuid is not distinct from k.material_uuid
         and item_uuid is not distinct from k.item_uuid
         and quality is not distinct from k.quality;
      get diagnostics v_count = row_count;
      v_merged := v_merged + v_count;
      update holdings
         set location_uuid = p_home_location, quantity = k.total,
             updated_at = now()
       where id = k.keeper;
      v_moved := v_moved + 1;
    end if;
  end loop;

  -- ---- the race restarts (optional) ---------------------------------
  if p_reset_wishlist then
    update wishlist_entries
       set crafted_count = 0, last_crafted_at = null
     where user_id = v_user and crafted_count > 0;
    get diagnostics v_wishlist = row_count;
  end if;

  return jsonb_build_object(
    'deleted_materials', v_deleted_materials,
    'deleted_gems', v_deleted_gems,
    'merged', v_merged,
    'moved', v_moved,
    'aboard_kept', v_aboard_kept,
    'unequipped', v_unequipped,
    'wishlist_reset', v_wishlist
  );
end;
$$;

revoke all on function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean, boolean) from public;
grant execute on function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean, boolean) to authenticated;
