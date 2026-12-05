-- 00095: craft a wishlist set in one go (048).
--
-- The pieces of a set (wishlist_entries sharing a set_group, 00060)
-- may be crafted together — but only UNIFORMLY: every piece gets the
-- same material at the same ONE exact quality in the same slot, at
-- one location, and either every piece is crafted or nothing changes.
-- The browser computes the plan (versioned recipe data lives there —
-- the fleet / kit idiom); this function re-checks the rule over the
-- plan it is handed and then runs craft_item once per piece inside
-- its own transaction. craft_item's guards (stock at the location,
-- entry progress, the craft log) stay the final enforcement.
--
-- p_crafts: [{ item_uuid, quality, location_uuid, recorded_build,
--              slot_qualities: [{ordinal, quality, material_uuid}],
--              deductions: [{holding_id, take}],
--              wishlist_entry_id, blueprint_uuid? }, …]
-- Returns the number of pieces crafted.
create function craft_set(p_crafts jsonb) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_n integer;
  v_ordinals integer;
  c jsonb;
begin
  if v_user is null then
    raise exception 'craft_set: not signed in';
  end if;
  if p_crafts is null or jsonb_typeof(p_crafts) <> 'array' then
    raise exception 'craft_set: no plan';
  end if;
  v_n := jsonb_array_length(p_crafts);
  if v_n < 2 then
    raise exception 'craft_set: a set craft needs two or more pieces';
  end if;

  -- the pieces: the caller's own open entries, each once, ONE set
  if (select count(distinct (e->>'wishlist_entry_id')::bigint)
        from jsonb_array_elements(p_crafts) e) <> v_n then
    raise exception 'craft_set: every piece needs its own wishlist entry';
  end if;
  if (select count(*)
        from wishlist_entries w
       where w.user_id = v_user
         and w.archived_at is null
         and w.crafted_count < w.count
         and w.set_group is not null
         and w.id in (select (e->>'wishlist_entry_id')::bigint
                        from jsonb_array_elements(p_crafts) e)) <> v_n then
    raise exception 'craft_set: a piece is gone, already fulfilled, or not part of a set';
  end if;
  if (select count(distinct w.set_group)
        from wishlist_entries w
       where w.id in (select (e->>'wishlist_entry_id')::bigint
                        from jsonb_array_elements(p_crafts) e)) <> 1 then
    raise exception 'craft_set: the pieces belong to different sets';
  end if;

  -- one place
  if (select count(distinct e->>'location_uuid')
        from jsonb_array_elements(p_crafts) e) <> 1 then
    raise exception 'craft_set: a set is crafted at one location';
  end if;

  -- uniform: every piece fills the same slots, each with the same
  -- material at the same quality
  select count(distinct (s->>'ordinal')::integer) into v_ordinals
    from jsonb_array_elements(p_crafts) e,
         jsonb_array_elements(e->'slot_qualities') s;
  if v_ordinals = 0 then
    raise exception 'craft_set: the plan names no slots';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(p_crafts) with ordinality as e(v, i)
     where (select count(distinct (s->>'ordinal')::integer)
              from jsonb_array_elements(e.v->'slot_qualities') s) <> v_ordinals
        or jsonb_array_length(e.v->'slot_qualities') <> v_ordinals
  ) then
    raise exception 'craft_set: the pieces do not share one slot structure';
  end if;
  if (select count(*) from (
        select distinct (s->>'ordinal')::integer, s->>'material_uuid', (s->>'quality')::integer
          from jsonb_array_elements(p_crafts) e,
               jsonb_array_elements(e->'slot_qualities') s) u) <> v_ordinals
     or exists (
        select 1
          from jsonb_array_elements(p_crafts) e,
               jsonb_array_elements(e->'slot_qualities') s
         where s->>'material_uuid' is null or s->>'quality' is null) then
    raise exception 'craft_set: not uniform — a slot differs in material or quality between pieces';
  end if;

  -- exact: every unit of stock a piece consumes sits at a quality one
  -- of its slots declares — no blend rides in on the takes. (Quality
  -- only: a slot's subject may be the item form of a commodity the
  -- holding carries as a material, so the uuids need not match.)
  if exists (
    select 1
      from jsonb_array_elements(p_crafts) e,
           jsonb_array_elements(e->'deductions') d
      left join holdings h
        on h.id = (d->>'holding_id')::bigint and h.user_id = v_user
     where h.id is null
        or not exists (
             select 1
               from jsonb_array_elements(e->'slot_qualities') s
              where (s->>'quality')::integer = h.quality)
  ) then
    raise exception 'craft_set: not exact — a take draws on stock of another quality than its slots';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_crafts) e
     where jsonb_array_length(coalesce(e->'deductions', '[]'::jsonb)) = 0
  ) then
    raise exception 'craft_set: every piece deducts its materials';
  end if;

  for c in select * from jsonb_array_elements(p_crafts) loop
    perform craft_item(
      (c->>'item_uuid')::uuid,
      (c->>'quality')::smallint,
      (c->>'location_uuid')::uuid,
      c->>'recorded_build',
      c->'slot_qualities',
      c->'deductions',
      (c->>'wishlist_entry_id')::bigint,
      (c->>'blueprint_uuid')::uuid
    );
  end loop;
  return v_n;
end;
$$;

revoke all on function craft_set(jsonb) from public;
grant execute on function craft_set(jsonb) to authenticated;
