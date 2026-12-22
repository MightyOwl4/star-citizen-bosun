-- 068 — donations. A trade has a third kind: something given away.
--
-- * trades.direction gains 'donate'; trades.facility gains 'direct'
--   (hand to hand — a gift has no marketplace).
-- * record_sell, same signature (no overload): p_head.direction may be
--   'donate'. A donation's lines carry no price; its money, when there
--   is any, is p_head.bundle_total and lands as the bundle line (047's
--   shape: no subject, one piece, priced). A donation may be money
--   alone — no lines, and then no location either.
--   A sale is unchanged.

alter table trades drop constraint trades_direction_check;
alter table trades add constraint trades_direction_check
  check (direction in ('buy', 'sell', 'donate'));
alter table trades drop constraint trades_facility_check;
alter table trades add constraint trades_facility_check
  check (facility in ('commodity', 'uex', 'discord', 'direct'));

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
  v_direction text := coalesce(p_head->>'direction', 'sell');
  v_donate boolean;
  v_lines integer := case when p_lines is not null and jsonb_typeof(p_lines) = 'array'
                          then jsonb_array_length(p_lines) else 0 end;
  e jsonb;
  h holdings%rowtype;
  v_qty numeric;
  v_price numeric;
  v_unpriced boolean := false;
begin
  if v_user is null then
    raise exception 'record_sell: not signed in';
  end if;
  if v_direction not in ('sell', 'donate') then
    raise exception 'record_sell: sell or donate';
  end if;
  v_donate := v_direction = 'donate';
  if v_bundle is not null and v_bundle < 0 then
    raise exception 'record_sell: the bundle total cannot be negative';
  end if;
  if v_donate then
    -- goods, money, or both — but something
    if v_lines = 0 and coalesce(v_bundle, 0) <= 0 then
      raise exception 'record_sell: a donation gives goods or money';
    end if;
  elsif v_lines = 0 then
    raise exception 'record_sell: sell at least one line';
  end if;
  if v_loc is null and v_lines > 0 then
    raise exception 'record_sell: a location is required';
  end if;

  insert into trades (user_id, direction, facility, peer_handle, location_uuid, transit_id, recorded_build)
  values (v_user, v_direction, p_head->>'facility', coalesce(p_head->>'peer_handle', ''),
          v_loc, null, p_head->>'recorded_build')
  returning id into v_id;

  perform set_config('bosun.channel', 'trade', true);
  perform set_config('bosun.ref_kind', 'trade', true);
  perform set_config('bosun.ref_id', v_id::text, true);

  if v_lines > 0 then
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
      -- a gift has no price, whatever was sent
      v_price := case when v_donate then null else (e->>'unit_price')::numeric end;
      if v_price is null then
        -- unpriced: a donation's line, or a sale's inside a bundle
        if not v_donate and v_bundle is null then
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
  end if;

  -- the money line. A sale: what the unpriced lines left out (a bundle
  -- total with every line priced is a UI slip, not a record). A
  -- donation: the money given, when any was.
  if (not v_donate and v_unpriced) or (v_donate and coalesce(v_bundle, 0) > 0) then
    insert into trade_lines
      (trade_id, material_uuid, item_uuid, quality, quantity, unit, unit_price, amount)
    values (v_id, null, null, null, 1, 'count', round(v_bundle), round(v_bundle));
  end if;

  return v_id;
end;
$$;

revoke all on function record_sell(jsonb, jsonb) from public, anon;
grant execute on function record_sell(jsonb, jsonb) to authenticated;
