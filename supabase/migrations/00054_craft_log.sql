-- 00054: the craft log (029). One row per craft_item() call — the fact
-- of a craft, independent of where the product goes afterwards.
-- Records qualities only (average + per-slot mix + the material chosen
-- per slot); what a craft consumed is DERIVED from the versioned
-- recipe at those qualities whenever shown (user call 2026-08-27).
-- Archiving a fulfilled wishlist entry stamps archived_at; undoing a
-- craft reverses it (unit out, materials back when deducted, count
-- down) and deletes the row — otherwise append-only.

create table craft_log (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references users (id) on delete cascade,
  blueprint_uuid uuid not null,
  item_uuid uuid not null,
  quality smallint check (quality between 0 and 1000),
  -- [{"ordinal":0,"quality":907,"material_uuid":"…"}, …]
  slots jsonb not null default '[]'::jsonb,
  location_uuid uuid,
  recorded_build text,
  wishlist_entry_id bigint references wishlist_entries (id) on delete set null,
  deducted boolean not null,
  backfilled boolean not null default false,
  crafted_at timestamptz not null default now()
);
create index craft_log_by_user on craft_log (user_id, crafted_at desc);

alter table craft_log enable row level security;
create policy "own rows" on craft_log
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- delete goes through undo_craft() only
grant select, insert on craft_log to authenticated;

alter table wishlist_entries add column archived_at timestamptz;

-- ---- craft_item: log the craft --------------------------------------
create or replace function craft_item(
  p_item_uuid uuid,
  p_quality smallint,
  p_location_uuid uuid,
  p_recorded_build text,
  p_slot_qualities jsonb, -- [{"ordinal":0,"quality":907,"material_uuid":"…"?}, ...]
  p_deductions jsonb,     -- [{"holding_id":12,"take":0.56}, ...]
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
  d record;
begin
  if v_user is null then
    raise exception 'craft_item: not signed in';
  end if;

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

  -- the fact of the craft (029); the blueprint comes from the caller
  -- (versioned catalog) or, failing that, the wishlist entry
  insert into craft_log
    (user_id, blueprint_uuid, item_uuid, quality, slots, location_uuid,
     recorded_build, wishlist_entry_id, deducted)
  values
    (v_user,
     coalesce(p_blueprint_uuid,
              (select blueprint_uuid from wishlist_entries where id = p_wishlist_entry_id)),
     p_item_uuid, p_quality, coalesce(p_slot_qualities, '[]'::jsonb), p_location_uuid,
     p_recorded_build, p_wishlist_entry_id,
     jsonb_array_length(coalesce(p_deductions, '[]'::jsonb)) > 0);

  return v_holding;
end;
$$;

-- ---- undo_craft: the exact inverse, or nothing ----------------------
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
revoke all on function undo_craft(bigint, jsonb) from public;
grant execute on function undo_craft(bigint, jsonb) to authenticated;

-- ---- roll_patch: archive fulfilled entries ---------------------------
drop function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean, boolean);

create function roll_patch(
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
  v_deleted_materials integer := 0;
  v_deleted_gems integer := 0;
  v_merged integer := 0;
  v_moved integer := 0;
  v_aboard_kept integer := 0;
  v_unequipped integer := 0;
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
      from holdings where user_id = v_user and location_uuid = any(v_ships);
  else
    delete from fleet_loadout l
     using holdings h
     where h.id = l.holding_id and h.user_id = v_user and h.location_uuid = any(v_ships);
    get diagnostics v_unequipped = row_count;
  end if;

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
    'wishlist_reset', v_wishlist,
    'archived', v_archived
  );
end;
$$;

revoke all on function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean, boolean, boolean) from public;
grant execute on function roll_patch(uuid, boolean, boolean, uuid[], uuid[], boolean, boolean, boolean) to authenticated;

-- ---- backfill: fulfilled entries → one row per crafted unit ---------
-- Qualities from the linked preset (average = rounded mean); the
-- product from the latest complete LIVE blueprint. Flagged backfilled:
-- undo is refused, dates render as estimates.
with live as (
  select id from game_versions
  where channel = 'LIVE' and status = 'complete'
  order by id desc limit 1
),
entry as (
  select e.id, e.user_id, e.blueprint_uuid, e.crafted_count, e.last_crafted_at,
         b.output_item_uuid,
         (select coalesce(jsonb_agg(jsonb_build_object('ordinal', v.ordinal, 'quality', v.quality)
                                    order by v.ordinal), '[]'::jsonb)
            from craft_preset_values v where v.preset_id = e.preset_id) as slots,
         (select round(avg(v.quality))::smallint
            from craft_preset_values v where v.preset_id = e.preset_id) as avg_q
    from wishlist_entries e
    join live on true
    join blueprints b on b.uuid = e.blueprint_uuid and b.game_version_id = live.id
   where e.crafted_count > 0
     and not exists (select 1 from craft_log c where c.wishlist_entry_id = e.id)
)
insert into craft_log
  (user_id, blueprint_uuid, item_uuid, quality, slots, location_uuid, recorded_build,
   wishlist_entry_id, deducted, backfilled, crafted_at)
select e.user_id, e.blueprint_uuid, e.output_item_uuid, e.avg_q, e.slots, null, null,
       e.id, true, true, coalesce(e.last_crafted_at, now())
  from entry e
  cross join lateral generate_series(1, e.crafted_count) g;
