-- 00080: 042 Boxes — container rows under holdings, the `scan` history
-- channel, milli-SCU on set_holding, and the two box writers.
--
-- The game stores a material as boxes (1/2/4/8/16/24/32 SCU, each
-- filled to some fraction; identical boxes stack on one slot). The
-- ledger keeps the sum in holdings.quantity; holding_boxes describes it
-- the way holding_slot_qualities (00035) describes a stashed item:
-- detail rows under the holding, absence = unboxed (never "empty").
-- STALE IS DERIVED, not stored: a holding whose quantity differs from
-- sum(count × fill) of its boxes is stale, "since" = the newest row.
-- No trigger has to remember to set it; a craft, a move, a transfer or
-- an edit of the total simply leaves the description behind.
--
-- Writers: set_holding_boxes (web, one holding, manual entry) and
-- replace_scanned_boxes (desktop sweep, one location, many
-- (material, quality) pairs, ONE transaction; pairs the scan did not
-- see are never touched — spec 042 §6). Both security invoker: RLS
-- and the audit trigger apply as for direct writes.
--
-- set_holding rounded to 2 places (00056) — the one server-side
-- two-decimal edge; 022's pledges already promise 0.682-SCU boxes, so
-- everything is milli-SCU now.

-- ---- box rows ---------------------------------------------------------
create table holding_boxes (
  id bigint generated always as identity primary key,
  holding_id bigint not null references holdings (id) on delete cascade,
  capacity_scu numeric not null check (capacity_scu in (1, 2, 4, 8, 16, 24, 32)),
  fill_scu numeric not null check (fill_scu > 0 and fill_scu <= capacity_scu),
  count integer not null check (count > 0),
  source text not null check (source in ('scan', 'manual')),
  written_at timestamptz not null default now()
);

create index holding_boxes_by_holding on holding_boxes (holding_id);

alter table holding_boxes enable row level security;

create policy "own rows" on holding_boxes
  for all to authenticated
  using (exists (
    select 1 from holdings h
    where h.id = holding_id and h.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from holdings h
    where h.id = holding_id and h.user_id = (select auth.uid())
  ));

grant select, insert, update, delete on holding_boxes to authenticated;

-- ---- the `scan` channel (031 history) ---------------------------------
do $$
declare
  c text;
begin
  select conname into c
    from pg_constraint
   where conrelid = 'holding_changes'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) like '%channel%';
  if c is not null then
    execute format('alter table holding_changes drop constraint %I', c);
  end if;
end $$;

alter table holding_changes add constraint holding_changes_channel_check
  check (channel in ('added', 'edited', 'deleted', 'trade', 'transit',
                     'craft', 'uncraft', 'patch', 'equip', 'lost', 'scan'));

-- same signature as 00057: create or replace is safe (no second overload)
create or replace function holding_change_context(
  out channel text, out ref_kind text, out ref_id bigint, out note text
) returns record
language plpgsql
stable
set search_path = public
as $$
declare
  h json;
  v text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;

  v := coalesce(nullif(current_setting('bosun.channel', true), ''), h->>'x-bosun-channel');
  channel := case
    when v in ('added', 'edited', 'deleted', 'trade', 'transit',
               'craft', 'uncraft', 'patch', 'equip', 'lost', 'scan') then v
    else 'edited'
  end;

  v := coalesce(nullif(current_setting('bosun.ref_kind', true), ''), h->>'x-bosun-ref-kind');
  ref_kind := case when v in ('trade', 'transit', 'craft') then v else null end;

  v := coalesce(nullif(current_setting('bosun.ref_id', true), ''), h->>'x-bosun-ref-id');
  begin
    ref_id := case when ref_kind is null then null else v::bigint end;
  exception when others then
    ref_id := null;
  end;
  if ref_id is null then ref_kind := null; end if;

  note := nullif(left(coalesce(nullif(current_setting('bosun.note', true), ''), h->>'x-bosun-note'), 500), '');
end;
$$;
revoke execute on function holding_change_context() from public, anon, authenticated;

-- ---- set_holding: milli-SCU (body as 00056, round 2 → 3) ---------------
create or replace function set_holding(
  p_id bigint,
  p_quantity numeric,
  p_quality smallint default null
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  h holdings%rowtype;
  v_target bigint;
begin
  if v_user is null then
    raise exception 'set_holding: not signed in';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'set_holding: quantity must be positive — delete the row to remove it';
  end if;
  select * into h from holdings where id = p_id and user_id = v_user for update;
  if not found then
    raise exception 'set_holding: no such holding';
  end if;

  -- items keep their quality (a crafted part's quality is a fact)
  if h.item_uuid is not null and p_quality is not null and p_quality is distinct from h.quality then
    raise exception 'set_holding: an item''s quality cannot be edited';
  end if;

  if p_quality is null or p_quality is not distinct from h.quality then
    update holdings set quantity = round(p_quantity, 3), updated_at = now() where id = h.id;
    return h.id;
  end if;

  -- quality change on a material row: fold into an existing row at
  -- the target quality when there is one (the merge-on-entry key)
  select id into v_target
    from holdings
   where user_id = v_user and material_uuid = h.material_uuid and item_uuid is null
     and location_uuid = h.location_uuid and quality = p_quality
     and id <> h.id
   for update;
  if found then
    update holdings
       set quantity = round(quantity + p_quantity, 3), updated_at = now()
     where id = v_target;
    delete from holdings where id = h.id;
    return v_target;
  end if;

  update holdings
     set quality = p_quality, quantity = round(p_quantity, 3), updated_at = now()
   where id = h.id;
  return h.id;
end;
$$;
revoke all on function set_holding(bigint, numeric, smallint) from public;
grant execute on function set_holding(bigint, numeric, smallint) to authenticated;

-- ---- set_holding_boxes: manual entry, one holding -----------------------
-- p_boxes: [{capacity, fill, count}] — replaces the holding's box rows
-- and sets quantity = round(sum(count × fill), 3). An empty array
-- removes the rows and leaves the quantity alone (back to unboxed).
-- Returns the resulting quantity. Channel: whatever the request
-- declares (the web sends 'edited').
create function set_holding_boxes(p_holding_id bigint, p_boxes jsonb)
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
    if not ((b->>'capacity')::numeric in (1, 2, 4, 8, 16, 24, 32)) then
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
revoke all on function set_holding_boxes(bigint, jsonb) from public;
grant execute on function set_holding_boxes(bigint, jsonb) to authenticated;

-- ---- replace_scanned_boxes: the desktop sweep, one location ------------
-- p_scan: [{material_uuid, quality, boxes:[{capacity, fill, count}]}].
-- Per pair: the holding at (caller, material, location, quality) is
-- created or SET (not summed) to the boxes' total and its box rows are
-- replaced with source 'scan'. Pairs absent from p_scan are untouched.
-- One transaction; the channel is pinned to 'scan' here so History
-- reads "scanned" whatever the request declared. Returns pairs written.
create function replace_scanned_boxes(
  p_location_uuid uuid,
  p_recorded_build text,
  p_scan jsonb
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  e jsonb;
  b jsonb;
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
  perform set_config('bosun.channel', 'scan', true);

  for e in select * from jsonb_array_elements(p_scan) loop
    if e->'boxes' is null or jsonb_typeof(e->'boxes') <> 'array' or jsonb_array_length(e->'boxes') = 0 then
      raise exception 'replace_scanned_boxes: a scanned pair needs at least one box';
    end if;
    for b in select * from jsonb_array_elements(e->'boxes') loop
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
      from jsonb_array_elements(e->'boxes') x;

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
      from jsonb_array_elements(e->'boxes') x;

    n := n + 1;
  end loop;

  return n;
end;
$$;
revoke all on function replace_scanned_boxes(uuid, text, jsonb) from public;
grant execute on function replace_scanned_boxes(uuid, text, jsonb) to authenticated;
