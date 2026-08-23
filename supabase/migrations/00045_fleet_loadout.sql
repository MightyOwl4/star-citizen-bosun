-- Fleet stage 2 (feature 027): a ship's loadout + moving holdings.
--
-- A port holds either a Stash holding — the unit physically moves
-- aboard (holdings.location_uuid = fleet.id, no FK by design, 002) and
-- the row links it — or a "loose" catalog item with no inventory
-- behind it (user call 2026-08-23: nobody tracks mining modules just
-- to configure a loadout). A ship with holdings aboard cannot be
-- removed until they are unequipped; unequipping moves the unit to a
-- location the user picks.

-- ---- the loadout: one row per port the user changed from stock.
create table fleet_loadout (
  ship_id uuid not null references fleet (id) on delete cascade,
  -- vehicle_ports.ordinal of the synced vehicle
  port_ordinal integer not null,
  item_uuid uuid not null,
  -- the aboard holding when equipped from Stash; null = loose
  holding_id bigint references holdings (id) on delete set null,
  quality smallint check (quality between 0 and 1000),
  updated_at timestamptz not null default now(),
  primary key (ship_id, port_ordinal)
);

alter table fleet_loadout enable row level security;
create policy "own rows via ship" on fleet_loadout
  for all to authenticated
  using (exists (select 1 from fleet f where f.id = ship_id and f.user_id = (select auth.uid())))
  with check (exists (select 1 from fleet f where f.id = ship_id and f.user_id = (select auth.uid())));
grant select, insert, update, delete on fleet_loadout to authenticated;

-- ---- move_holding: take p_quantity off one holding and land it at
-- another location through the same merge key upsert_holding (00042)
-- uses, in one statement set. Returns the destination holding id.
create or replace function move_holding(
  p_holding_id bigint,
  p_quantity numeric,
  p_location_uuid uuid
) returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  src holdings%rowtype;
  v_id bigint;
begin
  if v_user is null then
    raise exception 'move_holding: not signed in';
  end if;
  if p_quantity <= 0 then
    raise exception 'move_holding: non-positive quantity';
  end if;
  select * into src from holdings where id = p_holding_id and user_id = v_user for update;
  if not found then
    raise exception 'move_holding: no such holding';
  end if;
  if src.quantity < p_quantity then
    raise exception 'move_holding: only % held', src.quantity;
  end if;
  if src.location_uuid = p_location_uuid then
    return src.id;
  end if;

  if src.quantity = p_quantity then
    delete from holdings where id = src.id;
  else
    update holdings set quantity = quantity - p_quantity, updated_at = now() where id = src.id;
  end if;

  insert into holdings
    (user_id, material_uuid, item_uuid, location_uuid, quality,
     quantity, unit, recorded_build)
  values
    (v_user, src.material_uuid, src.item_uuid, p_location_uuid, src.quality,
     p_quantity, src.unit, src.recorded_build)
  on conflict (user_id, material_uuid, item_uuid, location_uuid, quality)
  do update set quantity = holdings.quantity + excluded.quantity,
                updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function move_holding(bigint, numeric, uuid) from public;
grant execute on function move_holding(bigint, numeric, uuid) to authenticated;
