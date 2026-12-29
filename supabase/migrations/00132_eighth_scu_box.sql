-- 042 amended (2026-12-29): the eighth-SCU box.
--
-- The game has a container of 125 mSCU (the kiosk prints "Capacity:
-- 125.00mSCU"): hand-gathered ore lands in one, and refined ore found
-- as loot is expected in them. 0.125 joins the closed set of box sizes
-- everywhere it is checked: the three box tables and the two functions
-- that validate a size themselves. The other box functions take sizes
-- from rows that already passed these checks.
--
-- Same parameter lists, so create or replace keeps the grants.

do $$
declare
  t text;
  c text;
begin
  foreach t in array array['holding_boxes', 'transit_cargo_boxes', 'trade_line_boxes'] loop
    for c in
      select conname from pg_constraint
       where conrelid = t::regclass and contype = 'c'
         and pg_get_constraintdef(oid) like '%capacity_scu%'
         and pg_get_constraintdef(oid) not like '%fill_scu%'
    loop
      execute format('alter table %I drop constraint %I', t, c);
    end loop;
    execute format(
      'alter table %I add constraint %I check (capacity_scu in (0.125, 1, 2, 4, 8, 16, 24, 32))',
      t, t || '_capacity_scu_check');
  end loop;
end $$;

create or replace function set_holding_boxes(p_holding_id bigint, p_boxes jsonb)
returns numeric
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  h holdings%rowtype;
  b jsonb;
  v_sum numeric;
begin
  if v_user is null then
    raise exception 'set_holding_boxes: not signed in';
  end if;
  select * into h from holdings where id = p_holding_id and user_id = v_user for update;
  if not found then
    raise exception 'set_holding_boxes: no such holding';
  end if;
  if h.material_uuid is null or h.unit <> 'scu' then
    raise exception 'set_holding_boxes: boxes describe SCU material holdings only';
  end if;
  if p_boxes is not null and jsonb_typeof(p_boxes) <> 'array' then
    raise exception 'set_holding_boxes: p_boxes must be an array';
  end if;

  delete from holding_boxes where holding_id = h.id;
  if p_boxes is null or jsonb_array_length(p_boxes) = 0 then
    return h.quantity;
  end if;

  for b in select * from jsonb_array_elements(p_boxes) loop
    if not ((b->>'capacity')::numeric in (0.125, 1, 2, 4, 8, 16, 24, 32)) then
      raise exception 'set_holding_boxes: % SCU is not a box size', b->>'capacity';
    end if;
    if (b->>'fill')::numeric <= 0 or (b->>'fill')::numeric > (b->>'capacity')::numeric then
      raise exception 'set_holding_boxes: fill % exceeds a % SCU box', b->>'fill', b->>'capacity';
    end if;
    if coalesce((b->>'count')::integer, 0) <= 0 then
      raise exception 'set_holding_boxes: count must be positive';
    end if;
  end loop;

  insert into holding_boxes (holding_id, capacity_scu, fill_scu, count, source)
  select h.id, (x->>'capacity')::numeric, round((x->>'fill')::numeric, 3), (x->>'count')::integer, 'manual'
    from jsonb_array_elements(p_boxes) x;

  select round(sum(count * fill_scu), 3) into v_sum from holding_boxes where holding_id = h.id;
  update holdings set quantity = v_sum, updated_at = now() where id = h.id;
  return v_sum;
end;
$$;

create or replace function replace_scanned_boxes(
  p_location_uuid uuid,
  p_recorded_build text,
  p_scan jsonb,
  p_delete jsonb default null
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  e jsonb;
  b jsonb;
  v_boxes jsonb;
  v_id bigint;
  v_sum numeric;
  n integer := 0;
begin
  if v_user is null then
    raise exception 'replace_scanned_boxes: not signed in';
  end if;
  if p_scan is null or jsonb_typeof(p_scan) <> 'array' or jsonb_array_length(p_scan) = 0 then
    raise exception 'replace_scanned_boxes: empty scan';
  end if;
  if p_delete is not null and jsonb_typeof(p_delete) <> 'array' then
    raise exception 'replace_scanned_boxes: p_delete must be an array';
  end if;
  perform set_config('bosun.channel', 'scan', true);

  for e in select * from jsonb_array_elements(p_scan) loop
    v_boxes := case when jsonb_typeof(e->'boxes') = 'array' then e->'boxes' else '[]'::jsonb end;
    if jsonb_array_length(v_boxes) = 0 then
      -- pieces: a gem's tile count, no box rows
      if coalesce((e->>'quantity')::numeric, 0) <= 0 then
        raise exception 'replace_scanned_boxes: a scanned pair needs at least one box or a quantity of pieces';
      end if;
      v_sum := round((e->>'quantity')::numeric, 3);
    else
      for b in select * from jsonb_array_elements(v_boxes) loop
        if not ((b->>'capacity')::numeric in (0.125, 1, 2, 4, 8, 16, 24, 32)) then
          raise exception 'replace_scanned_boxes: % SCU is not a box size', b->>'capacity';
        end if;
        if (b->>'fill')::numeric <= 0 or (b->>'fill')::numeric > (b->>'capacity')::numeric then
          raise exception 'replace_scanned_boxes: fill % exceeds a % SCU box', b->>'fill', b->>'capacity';
        end if;
        if coalesce((b->>'count')::integer, 0) <= 0 then
          raise exception 'replace_scanned_boxes: count must be positive';
        end if;
      end loop;

      select round(sum((x->>'count')::integer * round((x->>'fill')::numeric, 3)), 3) into v_sum
        from jsonb_array_elements(v_boxes) x;
    end if;

    insert into holdings
      (user_id, material_uuid, item_uuid, location_uuid, quality,
       quantity, unit, recorded_build)
    values
      (v_user, (e->>'material_uuid')::uuid, null, p_location_uuid, (e->>'quality')::smallint,
       v_sum, 'scu', p_recorded_build)
    on conflict (user_id, material_uuid, item_uuid, location_uuid, quality)
    do update set quantity = excluded.quantity, updated_at = now()
    returning id into v_id;

    delete from holding_boxes where holding_id = v_id;
    insert into holding_boxes (holding_id, capacity_scu, fill_scu, count, source)
    select v_id, (x->>'capacity')::numeric, round((x->>'fill')::numeric, 3), (x->>'count')::integer, 'scan'
      from jsonb_array_elements(v_boxes) x;

    n := n + 1;
  end loop;

  -- the pairs the kiosk no longer shows: gone, boxes with them (cascade)
  if p_delete is not null then
    for e in select * from jsonb_array_elements(p_delete) loop
      if exists (
        select 1 from jsonb_array_elements(p_scan) s
        where (s->>'material_uuid')::uuid = (e->>'material_uuid')::uuid
          and (s->>'quality')::smallint = (e->>'quality')::smallint
      ) then
        raise exception 'replace_scanned_boxes: a pair cannot be both scanned and deleted';
      end if;
      delete from holdings
       where user_id = v_user and location_uuid = p_location_uuid
         and material_uuid = (e->>'material_uuid')::uuid and item_uuid is null
         and quality = (e->>'quality')::smallint;
    end loop;
  end if;

  return n;
end;
$$;
