-- 00122: stowed kits roll home with their gear (067)
--
-- Owner, 2026-12-21: after a patch roll the stowed kits stayed listed
-- at the places they were stowed, while the gear in them had moved to
-- the home residence with everything else. 00090 released each kit
-- line's link ("a locker link follows its unit") and left the kit
-- where it was — so a kit named gear at a place that held none of it.
--
-- From here the roll finishes the move:
--   * every stowed kit that is not at home moves to the home location;
--   * a line whose link the roll released is linked again, to the home
--     row of the same item at the same quality. A line that never had
--     a unit (a loose pick) is left alone, and so is one whose gear
--     did not survive.
-- The worn loadout is untouched: under "parts stay aboard" it is a
-- kept place, and without it its links are released as before.
-- The receipt gains 'kits_moved'; 'gear_unlinked' now counts only the
-- links that stayed released. Same signature, so CREATE OR REPLACE
-- keeps the grants (no DROP: the parameter list is unchanged).
create or replace function roll_patch(
  p_home_location uuid,
  p_delete_materials boolean,
  p_delete_gems boolean,
  p_gem_item_uuids uuid[],
  p_gem_material_uuids uuid[],
  p_reset_wishlist boolean,
  p_parts_stay_aboard boolean default true,
  p_archive_fulfilled boolean default true
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_ships uuid[];
  -- the worn kit (035): a worn unit's location IS the kit, and the body
  -- carries it through a patch the way a hull carries its parts
  v_worn uuid;
  -- the kept places under p_parts_stay_aboard: hulls, and the body
  v_kept uuid[];
  v_deleted_materials integer := 0;
  v_deleted_gems integer := 0;
  v_merged integer := 0;
  v_moved integer := 0;
  v_aboard_kept integer := 0;
  v_unequipped integer := 0;
  v_gear_unlinked integer := 0;
  v_kits_moved integer := 0;
  v_relinked integer := 0;
  v_wishlist integer := 0;
  v_archived integer := 0;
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
  select id into v_worn from locker_kits where user_id = v_user and location_uuid is null;
  v_kept := case when v_worn is null then v_ships else v_ships || v_worn end;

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

  if p_parts_stay_aboard then
    select count(*) into v_aboard_kept
      from holdings where user_id = v_user and location_uuid = any(v_kept);
  else
    delete from fleet_loadout l
     using holdings h
     where h.id = l.holding_id and h.user_id = v_user and h.location_uuid = any(v_ships);
    get diagnostics v_unequipped = row_count;
  end if;

  -- a locker link follows its unit (028): every slot — worn or in a
  -- stowed kit — whose unit is about to roll home releases it; the kit
  -- keeps the piece as a loose pick. 2026-10-14: the roll moved a worn
  -- Defiance Arms to Lorville and the worn slot kept pointing at it
  -- (the keeper row survives a merge with its id, so the FK's
  -- on-delete-set-null never fired)
  update locker_slots s
     set holding_id = null, updated_at = now()
    from holdings h, locker_kits lk  -- not k: the loop record below
   where lk.id = s.kit_id and lk.user_id = v_user
     and h.id = s.holding_id and h.user_id = v_user
     and h.location_uuid <> p_home_location
     and not (p_parts_stay_aboard and h.location_uuid = any(v_kept));
  get diagnostics v_gear_unlinked = row_count;

  for k in
    select material_uuid, item_uuid, quality,
           sum(quantity) as total, min(id) as keeper
      from holdings
     where user_id = v_user and location_uuid <> p_home_location
       and not (p_parts_stay_aboard and location_uuid = any(v_kept))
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
         and not (p_parts_stay_aboard and location_uuid = any(v_kept))
         and material_uuid is not distinct from k.material_uuid
         and item_uuid is not distinct from k.item_uuid
         and quality is not distinct from k.quality;
      get diagnostics v_count = row_count;
      v_merged := v_merged + v_count;
    else
      delete from holdings
       where user_id = v_user and location_uuid <> p_home_location
         and not (p_parts_stay_aboard and location_uuid = any(v_kept))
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

  -- a stowed kit goes where its gear went (067). Its lines name gear
  -- at a place; with the gear at home and the kit left behind, every
  -- line read "away" and the kit could not be worn from anywhere.
  -- Field case: the 5.0 roll, 2026-12.
  update locker_kits
     set location_uuid = p_home_location, updated_at = now()
   where user_id = v_user
     and location_uuid is not null
     and location_uuid <> p_home_location;
  get diagnostics v_kits_moved = row_count;

  -- …and a line that pointed at a unit finds it again at home: the
  -- home row of the same item at the same quality (the keeper of the
  -- merge above). A kit's link is a preference, never a claim (00091),
  -- so several lines may share a row. Loose picks stay loose.
  update locker_slots s
     set holding_id = h.id, updated_at = now()
    from locker_kits lk, holdings h
   where lk.id = s.kit_id and lk.user_id = v_user
     and lk.location_uuid = p_home_location
     and s.holding_id is null and s.from_stash
     and h.user_id = v_user and h.location_uuid = p_home_location
     and h.item_uuid = s.item_uuid
     and h.quality is not distinct from s.quality;
  get diagnostics v_relinked = row_count;

  if p_reset_wishlist then
    update wishlist_entries
       set crafted_count = 0, last_crafted_at = null
     where user_id = v_user and crafted_count > 0;
    get diagnostics v_wishlist = row_count;
  elsif p_archive_fulfilled then
    update wishlist_entries
       set archived_at = now()
     where user_id = v_user and archived_at is null and crafted_count >= count;
    get diagnostics v_archived = row_count;
  end if;

  return jsonb_build_object(
    'deleted_materials', v_deleted_materials,
    'deleted_gems', v_deleted_gems,
    'merged', v_merged,
    'moved', v_moved,
    'aboard_kept', v_aboard_kept,
    'unequipped', v_unequipped,
    'gear_unlinked', greatest(v_gear_unlinked - v_relinked, 0),
    'kits_moved', v_kits_moved,
    'wishlist_reset', v_wishlist,
    'archived', v_archived
  );
end;
$$;

revoke all on function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean, boolean, boolean) from public;
grant execute on function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean, boolean, boolean) to authenticated;
