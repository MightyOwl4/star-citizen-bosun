-- 016 Patch roll: a minor SC version wipes part of the player's
-- possessions and consolidates the rest — on first login you pick a
-- home location and every survivor materializes there. roll_patch()
-- mirrors that in one atomic transaction, per the wizard's checklist:
-- delete the non-survivors, land everything else on the home
-- location, optionally reopen wishlist progress. Every row change
-- flows through the holding_changes audit trigger — the roll is
-- inspectable after the fact.
--
-- Gem stock appears in BOTH holding shapes — material rows keyed by
-- the gem's commodity uuid (the bulk-add path) and item rows keyed by
-- the gem item uuid — so the caller passes both uuid lists and gems
-- are carved out of the materials group by commodity uuid (the
-- 2026-08-14 field bug: gems-as-materials fell under the materials
-- wipe). The catalog is versioned and client-cached, so the client
-- computes the lists and the function stays catalog-agnostic.
-- recorded_build is deliberately untouched by the move — it is
-- provenance ("this gem's quality was recorded under 4.9"), which the
-- stale badges read.

create function roll_patch(
  p_home_location uuid,
  p_delete_materials boolean,
  p_delete_gems boolean,
  p_gem_item_uuids uuid[],
  p_gem_material_uuids uuid[],
  p_reset_wishlist boolean
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_deleted_materials integer := 0;
  v_deleted_gems integer := 0;
  v_merged integer := 0;
  v_moved integer := 0;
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

  -- ---- the wipe, per the checklist ---------------------------------
  -- gems are NOT materials here, whichever shape they are stored in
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

  -- ---- the consolidation -------------------------------------------
  -- Per (subject, quality) held away from home, land the total on ONE
  -- row at home. A set-based move would trip the merge index whenever
  -- two away locations hold the same key; the per-key loop is exact
  -- and the row counts are single-user scale. Slot-quality mixes: the
  -- surviving row's mix wins (00035 semantics are "as last written" —
  -- post-merge any single mix is approximate anyway).
  for k in
    select material_uuid, item_uuid, quality,
           sum(quantity) as total, min(id) as keeper
      from holdings
     where user_id = v_user and location_uuid <> p_home_location
     group by material_uuid, item_uuid, quality
  loop
    update holdings
       set quantity = quantity + k.total, updated_at = now()
     where user_id = v_user and location_uuid = p_home_location
       and material_uuid is not distinct from k.material_uuid
       and item_uuid is not distinct from k.item_uuid
       and quality is not distinct from k.quality;
    if found then
      -- a home row absorbed the whole key
      delete from holdings
       where user_id = v_user and location_uuid <> p_home_location
         and material_uuid is not distinct from k.material_uuid
         and item_uuid is not distinct from k.item_uuid
         and quality is not distinct from k.quality;
      get diagnostics v_count = row_count;
      v_merged := v_merged + v_count;
    else
      -- no home row: one source row is promoted, siblings merge in
      delete from holdings
       where user_id = v_user and location_uuid <> p_home_location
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
  -- Progress reopens; plans and presets are never touched here.
  if p_reset_wishlist then
    update wishlist_entries
       set crafted_count = 0, last_crafted_at = null
     where user_id = v_user and crafted_count > 0;
    get diagnostics v_wishlist = row_count;
  end if;

  -- the receipt the wizard shows
  return jsonb_build_object(
    'deleted_materials', v_deleted_materials,
    'deleted_gems', v_deleted_gems,
    'merged', v_merged,
    'moved', v_moved,
    'wishlist_reset', v_wishlist
  );
end;
$$;

revoke all on function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean) from public;
grant execute on function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean) to authenticated;
