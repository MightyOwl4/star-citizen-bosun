-- 047 — bundle price: one total for the whole deal.
--
-- A peer trade is often struck as one price for a set. Splitting that
-- across the pieces is fiction, so a bundled trade carries its money
-- on ONE extra line — the bundle line, no subject — and the goods
-- lines carry no money at all: unit_price and amount (the line's aUEC
-- total) are null together. Quantity stays exact as ever; it is what
-- the stock shrink, the boxes and a rollback go by.

-- the money pair goes nullable, as a pair
alter table trade_lines alter column unit_price drop not null;
alter table trade_lines alter column amount drop not null;
alter table trade_lines add constraint trade_lines_priced_pair
  check ((unit_price is null) = (amount is null));

-- the subject check (00020, unnamed → generated name) gains the
-- bundle shape: no subject, one "count", always priced
alter table trade_lines drop constraint trade_lines_check;
alter table trade_lines add constraint trade_lines_subject check (
  (material_uuid is not null and item_uuid is null and unit = 'scu')
  or (item_uuid is not null and material_uuid is null and unit = 'count')
  or (material_uuid is null and item_uuid is null and unit = 'count'
      and quantity = 1 and unit_price is not null)
);

-- record_sell (00083) replaced in place — same signature, so no
-- overload: a line's unit_price may be null (in the bundle), and
-- p_head.bundle_total, when present, adds the bundle line.
create or replace function record_sell(p_head jsonb, p_lines jsonb)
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
  v_bundle numeric := (p_head->>'bundle_total')::numeric;
  e jsonb;
  h holdings%rowtype;
  v_qty numeric;
  v_price numeric;
  v_unpriced boolean := false;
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
  if v_bundle is not null and v_bundle < 0 then
    raise exception 'record_sell: the bundle total cannot be negative';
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
    if v_price is null then
      -- unpriced: only inside a bundle
      if v_bundle is null then
        raise exception 'record_sell: a unit price is required';
      end if;
      v_unpriced := true;
    elsif v_price < 0 then
      raise exception 'record_sell: a unit price is required';
    end if;

    insert into trade_lines
      (trade_id, material_uuid, item_uuid, quality, quantity, unit, unit_price, amount)
    values
      (v_id, h.material_uuid, h.item_uuid, h.quality, v_qty, h.unit, v_price,
       case when v_price is null then null else round(v_qty * v_price) end)
    returning id into v_line;

    if e->'boxes' is not null and jsonb_typeof(e->'boxes') = 'array' and jsonb_array_length(e->'boxes') > 0 then
      insert into trade_line_boxes (line_id, capacity_scu, fill_scu, count)
      select v_line, (x->>'capacity')::numeric, round((x->>'fill')::numeric, 3), (x->>'count')::integer
        from jsonb_array_elements(e->'boxes') x;
    end if;

    perform take_from_holding(h.id, v_qty, e->'boxes');
  end loop;

  -- the bundle line carries the money the unpriced lines left out; a
  -- bundle total with every line priced is a UI slip, not a record
  if v_unpriced then
    insert into trade_lines
      (trade_id, material_uuid, item_uuid, quality, quantity, unit, unit_price, amount)
    values (v_id, null, null, null, 1, 'count', round(v_bundle), round(v_bundle));
  end if;

  return v_id;
end;
$$;
