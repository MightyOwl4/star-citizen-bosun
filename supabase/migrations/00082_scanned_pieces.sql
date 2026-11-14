-- 00082 — scanned pieces (042, field 2026-11-14 11:21, Aphorite).
--
-- The kiosk shows a gem as a container of "1.00 mSCU" holding 0.001 SCU,
-- stacked X13; the ledger holds 13 — quantity means pieces for gems (the
-- web's precedent). A scanned pair may now carry a `quantity` with no
-- boxes: the holding is written with that quantity and its box rows are
-- cleared (a gem is never a box; the seven box sizes stay). Same signature
-- as 00081, so CREATE OR REPLACE keeps the grants; restated to be sure.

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
        if not ((b->>'capacity')::numeric in (1, 2, 4, 8, 16, 24, 32)) then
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
revoke all on function replace_scanned_boxes(uuid, text, jsonb, jsonb) from public;
grant execute on function replace_scanned_boxes(uuid, text, jsonb, jsonb) to authenticated;
