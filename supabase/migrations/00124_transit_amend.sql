-- 069 — amend a transit under way. Replaces "a transit closes whole"
-- (007; 043 clarification 5): cargo may be left at a stop, more may be
-- loaded on the way, and the destination may change.
--
-- Three functions in the 00083 mould: security invoker, the transit
-- row locked and checked to be under way, holdings written under the
-- 'transit' channel so History shows the moves, stock taken only
-- through take_from_holding.

-- boxes arriving on a holding from a transit (the loop complete_transit
-- has inline): stack on a row of the same size and fill, or make one
create function add_moved_boxes(p_holding_id bigint, p_capacity numeric, p_fill numeric, p_count integer)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  update holding_boxes
     set count = count + p_count, source = 'moved', written_at = now()
   where holding_id = p_holding_id and capacity_scu = p_capacity and fill_scu = p_fill;
  if not found then
    insert into holding_boxes (holding_id, capacity_scu, fill_scu, count, source)
    values (p_holding_id, p_capacity, p_fill, p_count, 'moved');
  end if;
end;
$$;
revoke all on function add_moved_boxes(bigint, numeric, numeric, integer) from public, anon;
grant execute on function add_moved_boxes(bigint, numeric, numeric, integer) to authenticated;

-- ---- unload_transit -----------------------------------------------------
-- Leave cargo at p_location. p_lines null = everything aboard; else
-- [{cargo_id, quantity, boxes?: [{capacity, fill, count}]}].
-- Boxes: a whole line takes its boxes along. Part of a line BY BOX
-- moves those boxes. Part of a line by quantity moves no boxes, and
-- the line's own box rows go (which boxes left is unknown — the
-- cargo has no "stale"; absence is honest, as on a partial sale).
-- A transit unloaded to nothing is delivered — at this place.
create function unload_transit(p_transit_id bigint, p_location uuid, p_lines jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  t transits%rowtype;
  c transit_cargo%rowtype;
  e jsonb;
  x jsonb;
  v_lines jsonb := p_lines;
  v_qty numeric;
  v_whole boolean;
  v_boxes jsonb;
  v_hid bigint;
  v_sum numeric;
  v_cap numeric;
  v_fill numeric;
  v_count integer;
  v_aboard integer;
begin
  if v_user is null then
    raise exception 'unload_transit: not signed in';
  end if;
  if p_location is null then
    raise exception 'unload_transit: a place is required';
  end if;
  select * into t from transits where id = p_transit_id and user_id = v_user for update;
  if not found then
    raise exception 'unload_transit: no such transit';
  end if;
  if t.status <> 'in_transit' then
    raise exception 'unload_transit: the transit is already %', t.status;
  end if;

  if v_lines is null then
    select coalesce(jsonb_agg(jsonb_build_object('cargo_id', id, 'quantity', quantity) order by id), '[]'::jsonb)
      into v_lines from transit_cargo where transit_id = t.id;
  end if;
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'unload_transit: nothing to unload';
  end if;

  perform set_config('bosun.channel', 'transit', true);
  perform set_config('bosun.ref_kind', 'transit', true);
  perform set_config('bosun.ref_id', t.id::text, true);

  for e in select * from jsonb_array_elements(v_lines) loop
    select * into c from transit_cargo
     where id = (e->>'cargo_id')::bigint and transit_id = t.id for update;
    if not found then
      raise exception 'unload_transit: no such cargo aboard';
    end if;
    v_qty := round((e->>'quantity')::numeric, 3);
    if v_qty is null or v_qty <= 0 or v_qty > c.quantity + 0.0005 then
      raise exception 'unload_transit: % is not aboard (the line holds %)', v_qty, c.quantity;
    end if;
    v_whole := v_qty >= c.quantity - 0.0005;
    if v_whole then
      v_qty := c.quantity;
    end if;
    v_boxes := case when jsonb_typeof(e->'boxes') = 'array' and jsonb_array_length(e->'boxes') > 0
                    then e->'boxes' else null end;

    insert into holdings
      (user_id, material_uuid, item_uuid, location_uuid, quality, quantity, unit, recorded_build)
    values
      (v_user, c.material_uuid, c.item_uuid, p_location, c.quality, v_qty, c.unit, c.recorded_build)
    on conflict (user_id, material_uuid, item_uuid, location_uuid, quality)
    do update set quantity = holdings.quantity + excluded.quantity,
                  updated_at = now()
    returning id into v_hid;
    perform merge_holding_boxes(v_hid);

    if v_whole then
      -- the whole line: its boxes go with it
      for v_cap, v_fill, v_count in
        select capacity_scu, fill_scu, sum(count)::integer from transit_cargo_boxes
         where cargo_id = c.id group by capacity_scu, fill_scu
      loop
        perform add_moved_boxes(v_hid, v_cap, v_fill, v_count);
      end loop;
      delete from transit_cargo where id = c.id;
    else
      if v_boxes is not null then
        -- by box: the boxes must be aboard and hold exactly what leaves
        select coalesce(sum((b->>'fill')::numeric * (b->>'count')::integer), 0)
          into v_sum from jsonb_array_elements(v_boxes) b;
        if abs(v_sum - v_qty) > 0.0005 then
          raise exception 'unload_transit: the boxes hold %, not %', round(v_sum, 3), v_qty;
        end if;
        for x in select * from jsonb_array_elements(v_boxes) loop
          v_cap := (x->>'capacity')::numeric;
          v_fill := round((x->>'fill')::numeric, 3);
          v_count := (x->>'count')::integer;
          if v_count is null or v_count <= 0 then
            raise exception 'unload_transit: a box count must be positive';
          end if;
          select coalesce(sum(count), 0)::integer into v_aboard from transit_cargo_boxes
           where cargo_id = c.id and capacity_scu = v_cap and fill_scu = v_fill;
          if v_aboard < v_count then
            raise exception 'unload_transit: those boxes are not aboard';
          end if;
          -- off the cargo: one row for what stays of this size and fill
          delete from transit_cargo_boxes
           where cargo_id = c.id and capacity_scu = v_cap and fill_scu = v_fill;
          if v_aboard > v_count then
            insert into transit_cargo_boxes (cargo_id, capacity_scu, fill_scu, count)
            values (c.id, v_cap, v_fill, v_aboard - v_count);
          end if;
          perform add_moved_boxes(v_hid, v_cap, v_fill, v_count);
        end loop;
      else
        delete from transit_cargo_boxes where cargo_id = c.id;
      end if;
      update transit_cargo set quantity = quantity - v_qty where id = c.id;
    end if;
  end loop;

  if not exists (select 1 from transit_cargo where transit_id = t.id) then
    update transits
       set status = 'completed', ended_at = now(), destination_uuid = p_location
     where id = t.id;
  end if;
end;
$$;
revoke all on function unload_transit(bigint, uuid, jsonb) from public, anon;
grant execute on function unload_transit(bigint, uuid, jsonb) to authenticated;

-- ---- load_transit -------------------------------------------------------
-- Take more aboard: [{holding_id, quantity, boxes?}], from any place
-- the player holds stock. A line of the same subject and quality
-- grows; its boxes stay known only when both sides know theirs.
create function load_transit(p_transit_id bigint, p_cargo jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  t transits%rowtype;
  h holdings%rowtype;
  e jsonb;
  v_qty numeric;
  v_boxes jsonb;
  v_cargo bigint;
  v_had numeric;
  v_known boolean;
begin
  if v_user is null then
    raise exception 'load_transit: not signed in';
  end if;
  if p_cargo is null or jsonb_typeof(p_cargo) <> 'array' or jsonb_array_length(p_cargo) = 0 then
    raise exception 'load_transit: load at least one stack';
  end if;
  select * into t from transits where id = p_transit_id and user_id = v_user for update;
  if not found then
    raise exception 'load_transit: no such transit';
  end if;
  if t.status <> 'in_transit' then
    raise exception 'load_transit: the transit is already %', t.status;
  end if;

  perform set_config('bosun.channel', 'transit', true);
  perform set_config('bosun.ref_kind', 'transit', true);
  perform set_config('bosun.ref_id', t.id::text, true);

  for e in select * from jsonb_array_elements(p_cargo) loop
    select * into h from holdings
     where id = (e->>'holding_id')::bigint and user_id = v_user;
    if not found then
      raise exception 'load_transit: no such holding';
    end if;
    v_qty := round((e->>'quantity')::numeric, 3);
    if v_qty is null or v_qty <= 0 then
      raise exception 'load_transit: a quantity is required';
    end if;
    v_boxes := case when jsonb_typeof(e->'boxes') = 'array' and jsonb_array_length(e->'boxes') > 0
                    then e->'boxes' else null end;

    select id, quantity into v_cargo, v_had from transit_cargo
     where transit_id = t.id
       and material_uuid is not distinct from h.material_uuid
       and item_uuid is not distinct from h.item_uuid
       and quality is not distinct from h.quality
     for update;
    if v_cargo is null then
      insert into transit_cargo
        (transit_id, material_uuid, item_uuid, quality, quantity, unit, recorded_build)
      values (t.id, h.material_uuid, h.item_uuid, h.quality, v_qty, h.unit, h.recorded_build)
      returning id into v_cargo;
      v_known := true;
    else
      -- the line's boxes are known when it carries rows for them
      v_known := exists (select 1 from transit_cargo_boxes where cargo_id = v_cargo);
      update transit_cargo set quantity = quantity + v_qty where id = v_cargo;
    end if;

    if v_boxes is not null and v_known then
      insert into transit_cargo_boxes (cargo_id, capacity_scu, fill_scu, count)
      select v_cargo, (x->>'capacity')::numeric, round((x->>'fill')::numeric, 3), (x->>'count')::integer
        from jsonb_array_elements(v_boxes) x;
    else
      -- one side does not know its boxes: neither does the line now
      delete from transit_cargo_boxes where cargo_id = v_cargo;
    end if;

    perform take_from_holding(h.id, v_qty, v_boxes);
  end loop;
end;
$$;
revoke all on function load_transit(bigint, jsonb) from public, anon;
grant execute on function load_transit(bigint, jsonb) to authenticated;

-- ---- redirect_transit ---------------------------------------------------
create function redirect_transit(p_transit_id bigint, p_destination uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  t transits%rowtype;
begin
  if v_user is null then
    raise exception 'redirect_transit: not signed in';
  end if;
  if p_destination is null then
    raise exception 'redirect_transit: a destination is required';
  end if;
  select * into t from transits where id = p_transit_id and user_id = v_user for update;
  if not found then
    raise exception 'redirect_transit: no such transit';
  end if;
  if t.status <> 'in_transit' then
    raise exception 'redirect_transit: the transit is already %', t.status;
  end if;
  update transits set destination_uuid = p_destination where id = t.id;
end;
$$;
revoke all on function redirect_transit(bigint, uuid) from public, anon;
grant execute on function redirect_transit(bigint, uuid) to authenticated;
