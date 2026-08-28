-- 00056: inventory edit & delete, empty ports (030, 2026-08-27).
-- 1) A fleet_loadout row without an item = an explicitly EMPTY port
--    (no row = the hull's stock part; a row with an item = equipped).
--    Unequipping now leaves the port empty, as the game does.
-- 2) Deleting a holding that backs a port empties that port — never a
--    silent "loose" leftover (the FK's set-null would have done that).
-- 3) set_holding(): the one edit — quantity for any row, quality for
--    material rows; a quality change merges into the row that already
--    sits at that (subject, location, quality), server-side.

alter table fleet_loadout alter column item_uuid drop not null;
alter table fleet_loadout
  add constraint fleet_loadout_empty_is_bare
  check (item_uuid is not null or (holding_id is null and quality is null));

-- a linked holding vanishing (delete, roll merge, undo) empties its
-- ports; SECURITY DEFINER like the audit trigger so cascades (account
-- deletion) never trip RLS mid-flight
create function empty_ports_of_holding() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  update fleet_loadout
     set item_uuid = null, holding_id = null, quality = null, updated_at = now()
   where holding_id = old.id;
  return old;
end;
$$;
revoke all on function empty_ports_of_holding() from public;

create trigger holdings_empty_ports
  before delete on holdings
  for each row execute function empty_ports_of_holding();

-- the edit
create function set_holding(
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
    update holdings set quantity = round(p_quantity, 2), updated_at = now() where id = h.id;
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
       set quantity = round(quantity + p_quantity, 2), updated_at = now()
     where id = v_target;
    delete from holdings where id = h.id;
    return v_target;
  end if;

  update holdings
     set quality = p_quality, quantity = round(p_quantity, 2), updated_at = now()
   where id = h.id;
  return h.id;
end;
$$;
revoke all on function set_holding(bigint, numeric, smallint) from public;
grant execute on function set_holding(bigint, numeric, smallint) to authenticated;
