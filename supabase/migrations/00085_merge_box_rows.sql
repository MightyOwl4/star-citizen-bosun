-- 00085: duplicate box rows broke the by-box take (prod, 2026-11-18).
-- replace_scanned_boxes writes the scan as it was read — one row per
-- physical box — so a holding with two full 2 SCU boxes has TWO rows
-- (2, 2, count 1). The client merges rows by (capacity, fill) and asks
-- for "2 × 2 SCU at 2"; take_from_holding looked ONE row up and
-- raised "the holding does not have 2 × 2 SCU at 2". complete_transit
-- had the mirror flaw: its merge-on-arrival update hit every duplicate
-- row. Fix: a helper collapses a holding's duplicate rows (count
-- summed, the oldest row kept, the latest written_at), both functions
-- call it before touching the rows, and the data is collapsed once
-- here. Same signatures — CREATE OR REPLACE, no overload.

create or replace function merge_holding_boxes(p_holding_id bigint)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  d record;
begin
  for d in
    select capacity_scu, fill_scu, min(id) as keep_id, sum(count) as total,
           max(written_at) as last_at
      from holding_boxes
     where holding_id = p_holding_id
     group by capacity_scu, fill_scu
    having count(*) > 1
  loop
    delete from holding_boxes
     where holding_id = p_holding_id
       and capacity_scu = d.capacity_scu and fill_scu = d.fill_scu
       and id <> d.keep_id;
    update holding_boxes set count = d.total, written_at = d.last_at
     where id = d.keep_id;
  end loop;
end;
$$;
revoke all on function merge_holding_boxes(bigint) from public;
grant execute on function merge_holding_boxes(bigint) to authenticated;

create or replace function take_from_holding(
  p_holding_id bigint,
  p_quantity numeric,
  p_boxes jsonb default null
) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  h holdings%rowtype;
  r holding_boxes%rowtype;
  b jsonb;
  v_sum numeric := 0;
  v_rest numeric;
begin
  if v_user is null then
    raise exception 'take_from_holding: not signed in';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'take_from_holding: quantity must be positive';
  end if;
  select * into h from holdings where id = p_holding_id and user_id = v_user for update;
  if not found then
    raise exception 'take_from_holding: no such holding';
  end if;
  -- a scan writes one row per physical box, so two identical boxes
  -- may be two rows: collapse them before looking a box up by its
  -- (capacity, fill), else "does not have 2 × 2 SCU" with 2 held
  perform merge_holding_boxes(h.id);
  if p_quantity > h.quantity + 0.0005 then
    raise exception 'take_from_holding: only % held, % asked', h.quantity, p_quantity;
  end if;

  if p_boxes is not null and jsonb_typeof(p_boxes) <> 'array' then
    raise exception 'take_from_holding: p_boxes must be an array';
  end if;
  if p_boxes is not null and jsonb_array_length(p_boxes) > 0 then
    for b in select * from jsonb_array_elements(p_boxes) loop
      if coalesce((b->>'count')::integer, 0) <= 0 then
        raise exception 'take_from_holding: count must be positive';
      end if;
      select * into r from holding_boxes
       where holding_id = h.id
         and capacity_scu = (b->>'capacity')::numeric
         and fill_scu = round((b->>'fill')::numeric, 3)
       for update;
      if not found or r.count < (b->>'count')::integer then
        raise exception 'take_from_holding: the holding does not have % × % SCU at %',
          b->>'count', b->>'capacity', b->>'fill';
      end if;
      if r.count = (b->>'count')::integer then
        delete from holding_boxes where id = r.id;
      else
        update holding_boxes set count = count - (b->>'count')::integer where id = r.id;
      end if;
      v_sum := v_sum + (b->>'count')::integer * round((b->>'fill')::numeric, 3);
    end loop;
    if abs(round(v_sum, 3) - round(p_quantity, 3)) > 0.0005 then
      raise exception 'take_from_holding: the boxes hold %, not %', round(v_sum, 3), p_quantity;
    end if;
  end if;

  v_rest := round(h.quantity - p_quantity, 3);
  if v_rest <= 0 then
    delete from holdings where id = h.id;
  else
    update holdings set quantity = v_rest, updated_at = now() where id = h.id;
  end if;
end;
$$;
revoke all on function take_from_holding(bigint, numeric, jsonb) from public;
grant execute on function take_from_holding(bigint, numeric, jsonb) to authenticated;

create or replace function complete_transit(p_transit_id bigint)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  t transits%rowtype;
  c transit_cargo%rowtype;
  b transit_cargo_boxes%rowtype;
  v_hid bigint;
begin
  if v_user is null then
    raise exception 'complete_transit: not signed in';
  end if;
  select * into t from transits where id = p_transit_id and user_id = v_user for update;
  if not found then
    raise exception 'complete_transit: no such transit';
  end if;
  if t.status <> 'in_transit' then
    raise exception 'complete_transit: the transit is already %', t.status;
  end if;

  perform set_config('bosun.channel', 'transit', true);
  perform set_config('bosun.ref_kind', 'transit', true);
  perform set_config('bosun.ref_id', t.id::text, true);

  for c in select * from transit_cargo where transit_id = t.id order by id loop
    insert into holdings
      (user_id, material_uuid, item_uuid, location_uuid, quality,
       quantity, unit, recorded_build)
    values
      (v_user, c.material_uuid, c.item_uuid, t.destination_uuid, c.quality,
       c.quantity, c.unit, c.recorded_build)
    on conflict (user_id, material_uuid, item_uuid, location_uuid, quality)
    do update set quantity = holdings.quantity + excluded.quantity,
                  updated_at = now()
    returning id into v_hid;
    -- one row per (capacity, fill) before the arriving boxes stack on it
    perform merge_holding_boxes(v_hid);

    for b in select * from transit_cargo_boxes where cargo_id = c.id order by id loop
      update holding_boxes
         set count = count + b.count, source = 'moved', written_at = now()
       where holding_id = v_hid and capacity_scu = b.capacity_scu and fill_scu = b.fill_scu;
      if not found then
        insert into holding_boxes (holding_id, capacity_scu, fill_scu, count, source)
        values (v_hid, b.capacity_scu, b.fill_scu, b.count, 'moved');
      end if;
    end loop;
  end loop;

  update transits set status = 'completed', ended_at = now() where id = t.id;
end;
$$;
revoke all on function complete_transit(bigint) from public;
grant execute on function complete_transit(bigint) to authenticated;

-- the rows already written as the scan read them
select merge_holding_boxes(holding_id)
  from (select distinct holding_id from holding_boxes) h;
