-- 00083: 043 By box — boxes move with the stock.
--
-- 042 taught the ledger what a holding is made of; until now a transit
-- or a trade changed the quantity and left the box rows behind (stale
-- by 042's rule). Here the three movements become ONE transaction each
-- and carry boxes: a transit's cargo and a trade's lines get box rows
-- of their own, completing a transit writes them under the destination
-- holding (merged with identical boxes there, source 'moved', dated at
-- the move), and the origin's rows shrink by exactly the boxes taken.
-- A take typed as a quantity (no boxes) still leaves the boxes stale —
-- that is the truth of what is known. Crafting touches no box row on
-- purpose (spec 043 rule 5).
--
-- take_from_holding is the one shrink: quantity off the holding (delete
-- at zero), and when boxes are named they must exist under it, with
-- their fill summing to the quantity — the by-box selector's promise,
-- enforced. All security invoker: RLS and the audit trigger apply as
-- for direct writes; the channel and ref are pinned by transaction GUCs
-- (00057), which win over the request headers.

-- ---- holding_boxes.source gains 'moved' ---------------------------------
do $$
declare
  c text;
begin
  select conname into c
    from pg_constraint
   where conrelid = 'holding_boxes'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) like '%source%';
  if c is not null then
    execute format('alter table holding_boxes drop constraint %I', c);
  end if;
end $$;

alter table holding_boxes add constraint holding_boxes_source_check
  check (source in ('scan', 'manual', 'moved'));

-- ---- the boxes a cargo carries -----------------------------------------
create table transit_cargo_boxes (
  id bigint generated always as identity primary key,
  cargo_id bigint not null references transit_cargo (id) on delete cascade,
  capacity_scu numeric not null check (capacity_scu in (1, 2, 4, 8, 16, 24, 32)),
  fill_scu numeric not null check (fill_scu > 0 and fill_scu <= capacity_scu),
  count integer not null check (count > 0)
);

create index transit_cargo_boxes_by_cargo on transit_cargo_boxes (cargo_id);

alter table transit_cargo_boxes enable row level security;

create policy "own rows" on transit_cargo_boxes
  for all to authenticated
  using (exists (
    select 1 from transit_cargo c join transits t on t.id = c.transit_id
    where c.id = cargo_id and t.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from transit_cargo c join transits t on t.id = c.transit_id
    where c.id = cargo_id and t.user_id = (select auth.uid())
  ));

grant select, insert, update, delete on transit_cargo_boxes to authenticated;

-- ---- the boxes a trade line handed over ---------------------------------
create table trade_line_boxes (
  id bigint generated always as identity primary key,
  line_id bigint not null references trade_lines (id) on delete cascade,
  capacity_scu numeric not null check (capacity_scu in (1, 2, 4, 8, 16, 24, 32)),
  fill_scu numeric not null check (fill_scu > 0 and fill_scu <= capacity_scu),
  count integer not null check (count > 0)
);

create index trade_line_boxes_by_line on trade_line_boxes (line_id);

alter table trade_line_boxes enable row level security;

create policy "own rows" on trade_line_boxes
  for all to authenticated
  using (exists (
    select 1 from trade_lines l join trades t on t.id = l.trade_id
    where l.id = line_id and t.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from trade_lines l join trades t on t.id = l.trade_id
    where l.id = line_id and t.user_id = (select auth.uid())
  ));

grant select, insert, update, delete on trade_line_boxes to authenticated;

-- ---- take_from_holding: the one shrink ----------------------------------
-- p_boxes (optional): [{capacity, fill, count}] — each must be under the
-- holding with enough count; their fill must sum to p_quantity. Without
-- boxes the box rows stay as they are (stale by 042 if any). Channel:
-- whatever the transaction or the request declares.
create function take_from_holding(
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

-- ---- start_transit ------------------------------------------------------
-- p_head: {means, carrier, origin_uuid, destination_uuid};
-- p_cargo: [{holding_id, quantity, boxes?}]. Cargo copies the holding's
-- identity; the origin shrinks through take_from_holding. Returns the id.
create function start_transit(p_head jsonb, p_cargo jsonb)
returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_id bigint;
  v_cargo bigint;
  v_origin uuid := (p_head->>'origin_uuid')::uuid;
  e jsonb;
  h holdings%rowtype;
begin
  if v_user is null then
    raise exception 'start_transit: not signed in';
  end if;
  if p_cargo is null or jsonb_typeof(p_cargo) <> 'array' or jsonb_array_length(p_cargo) = 0 then
    raise exception 'start_transit: load at least one stack';
  end if;
  if v_origin is null or (p_head->>'destination_uuid') is null then
    raise exception 'start_transit: origin and destination are required';
  end if;

  insert into transits (user_id, means, carrier, origin_uuid, destination_uuid)
  values (v_user, p_head->>'means', coalesce(p_head->>'carrier', ''),
          v_origin, (p_head->>'destination_uuid')::uuid)
  returning id into v_id;

  perform set_config('bosun.channel', 'transit', true);
  perform set_config('bosun.ref_kind', 'transit', true);
  perform set_config('bosun.ref_id', v_id::text, true);

  for e in select * from jsonb_array_elements(p_cargo) loop
    select * into h from holdings
     where id = (e->>'holding_id')::bigint and user_id = v_user;
    if not found then
      raise exception 'start_transit: no such holding';
    end if;
    if h.location_uuid <> v_origin then
      raise exception 'start_transit: the holding is not at the origin';
    end if;

    insert into transit_cargo
      (transit_id, material_uuid, item_uuid, quality, quantity, unit, recorded_build)
    values
      (v_id, h.material_uuid, h.item_uuid, h.quality, round((e->>'quantity')::numeric, 3),
       h.unit, h.recorded_build)
    returning id into v_cargo;

    if e->'boxes' is not null and jsonb_typeof(e->'boxes') = 'array' and jsonb_array_length(e->'boxes') > 0 then
      insert into transit_cargo_boxes (cargo_id, capacity_scu, fill_scu, count)
      select v_cargo, (x->>'capacity')::numeric, round((x->>'fill')::numeric, 3), (x->>'count')::integer
        from jsonb_array_elements(e->'boxes') x;
    end if;

    perform take_from_holding(h.id, (e->>'quantity')::numeric, e->'boxes');
  end loop;

  return v_id;
end;
$$;
revoke all on function start_transit(jsonb, jsonb) from public;
grant execute on function start_transit(jsonb, jsonb) to authenticated;

-- ---- complete_transit ---------------------------------------------------
-- Cargo arrives: each line merges into the destination holding (the
-- upsert_holding merge key), its boxes merge under it as 'moved' dated
-- now (an identical box row gains count; a new shape is inserted). An
-- unboxed destination that already held stock ends up partly described
-- — stale by 042, the honest state until the next scan.
create function complete_transit(p_transit_id bigint)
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

-- ---- record_sell: a sell from a location ---------------------------------
-- p_head: {facility, peer_handle, location_uuid, recorded_build};
-- p_lines: [{holding_id, quantity, unit_price, boxes?}]. Lines copy the
-- holding's identity, amount = round(quantity × unit_price) as the web's
-- lineAmount; boxes become trade_line_boxes; the origin shrinks through
-- take_from_holding. Sells off a transit's cargo stay a client write.
create function record_sell(p_head jsonb, p_lines jsonb)
returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  v_id bigint;
  v_line bigint;
  v_loc uuid := (p_head->>'location_uuid')::uuid;
  e jsonb;
  h holdings%rowtype;
  v_qty numeric;
  v_price numeric;
begin
  if v_user is null then
    raise exception 'record_sell: not signed in';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'record_sell: sell at least one line';
  end if;
  if v_loc is null then
    raise exception 'record_sell: a location is required';
  end if;

  insert into trades (user_id, direction, facility, peer_handle, location_uuid, transit_id, recorded_build)
  values (v_user, 'sell', p_head->>'facility', coalesce(p_head->>'peer_handle', ''),
          v_loc, null, p_head->>'recorded_build')
  returning id into v_id;

  perform set_config('bosun.channel', 'trade', true);
  perform set_config('bosun.ref_kind', 'trade', true);
  perform set_config('bosun.ref_id', v_id::text, true);

  for e in select * from jsonb_array_elements(p_lines) loop
    select * into h from holdings
     where id = (e->>'holding_id')::bigint and user_id = v_user;
    if not found then
      raise exception 'record_sell: no such holding';
    end if;
    if h.location_uuid <> v_loc then
      raise exception 'record_sell: the holding is not at the location';
    end if;
    v_qty := round((e->>'quantity')::numeric, 3);
    v_price := (e->>'unit_price')::numeric;
    if v_price is null or v_price < 0 then
      raise exception 'record_sell: a unit price is required';
    end if;

    insert into trade_lines
      (trade_id, material_uuid, item_uuid, quality, quantity, unit, unit_price, amount)
    values
      (v_id, h.material_uuid, h.item_uuid, h.quality, v_qty, h.unit, v_price, round(v_qty * v_price))
    returning id into v_line;

    if e->'boxes' is not null and jsonb_typeof(e->'boxes') = 'array' and jsonb_array_length(e->'boxes') > 0 then
      insert into trade_line_boxes (line_id, capacity_scu, fill_scu, count)
      select v_line, (x->>'capacity')::numeric, round((x->>'fill')::numeric, 3), (x->>'count')::integer
        from jsonb_array_elements(e->'boxes') x;
    end if;

    perform take_from_holding(h.id, v_qty, e->'boxes');
  end loop;

  return v_id;
end;
$$;
revoke all on function record_sell(jsonb, jsonb) from public;
grant execute on function record_sell(jsonb, jsonb) to authenticated;
