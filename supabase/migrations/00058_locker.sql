-- 00058: Locker (035, 2026-09-06) — the FPS-gear twin of Fleet.
--
-- One WORN loadout per user plus named kits stored at storage
-- locations. The worn loadout is a distinguished locker_kits row
-- (location_uuid IS NULL), and its id doubles as a holdings location —
-- the ships-as-locations trick (00030), so move_holding works
-- unchanged and worn units read "worn" wherever places render.
--
-- Gear has no stock part, so unlike fleet_loadout there is no
-- explicitly-empty state: no row = empty slot, item_uuid is NOT NULL,
-- and a vanished backing holding DELETES its slot rows (trigger below).
--
-- slot_key grammar: '<body slot>' ('torso'), '<body slot>/<item port
-- ordinal>' ('torso/14'), '<body slot>/<port>/<rail>' ('torso/2/1' —
-- a rail on the gun stocked at torso port 2). Children are addressed
-- by '/'-prefix, as in fleet_loadout.

create table locker_kits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  -- null = the WORN loadout (one per user); else the storage location
  -- (locations.uuid — polymorphic, no FK, exactly like holdings)
  location_uuid uuid,
  name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index locker_worn_singleton on locker_kits (user_id)
  where location_uuid is null;
create index locker_kits_by_user on locker_kits (user_id);

alter table locker_kits enable row level security;
create policy "own rows" on locker_kits
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on locker_kits to authenticated;

create table locker_slots (
  kit_id uuid not null references locker_kits (id) on delete cascade,
  slot_key text not null,
  item_uuid uuid not null,
  -- the stash unit backing the slot; null = loose (untracked) pick
  holding_id bigint references holdings (id) on delete set null,
  quality smallint check (quality between 0 and 1000),
  updated_at timestamptz not null default now(),
  primary key (kit_id, slot_key)
);
create index locker_slots_by_holding on locker_slots (holding_id);

alter table locker_slots enable row level security;
create policy "own rows via kit" on locker_slots
  for all to authenticated
  using (exists (select 1 from locker_kits k
                  where k.id = kit_id and k.user_id = (select auth.uid())))
  with check (exists (select 1 from locker_kits k
                       where k.id = kit_id and k.user_id = (select auth.uid())));
grant select, insert, update, delete on locker_slots to authenticated;

-- 00056's net widens: a deleted holding empties its fleet ports AND
-- drops the locker rows it backed (gear slots have no empty state).
-- Same name and signature — CREATE OR REPLACE carries no overload
-- hazard, and the existing trigger keeps pointing here.
create or replace function empty_ports_of_holding() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  update fleet_loadout
     set item_uuid = null, holding_id = null, quality = null, updated_at = now()
   where holding_id = old.id;
  delete from locker_slots where holding_id = old.id;
  return old;
end;
$$;

-- Stow the worn loadout into an (empty) kit: every worn slot moves to
-- the kit, linked units physically land at the kit's location. One
-- transaction — a kit is never half-filled.
create function stow_worn(p_kit_id uuid) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  kit locker_kits%rowtype;
  worn locker_kits%rowtype;
  r locker_slots%rowtype;
  v_new bigint;
begin
  if v_user is null then
    raise exception 'stow_worn: not signed in';
  end if;
  select * into kit from locker_kits
   where id = p_kit_id and user_id = v_user for update;
  if not found then
    raise exception 'stow_worn: no such kit';
  end if;
  if kit.location_uuid is null then
    raise exception 'stow_worn: cannot stow into the worn loadout';
  end if;
  if exists (select 1 from locker_slots where kit_id = kit.id) then
    raise exception 'stow_worn: kit is not empty';
  end if;
  select * into worn from locker_kits
   where user_id = v_user and location_uuid is null for update;
  if not found then
    return; -- wearing nothing — the kit simply stays empty
  end if;

  -- the loop's cursor is insensitive to this transaction's own later
  -- deletes, so move_holding fully consuming a worn unit (which fires
  -- the trigger above on its source row) never disturbs iteration
  for r in select * from locker_slots where kit_id = worn.id loop
    if r.holding_id is not null then
      v_new := move_holding(r.holding_id, 1, kit.location_uuid);
    else
      v_new := null;
    end if;
    insert into locker_slots (kit_id, slot_key, item_uuid, holding_id, quality)
    values (kit.id, r.slot_key, r.item_uuid, v_new, r.quality);
  end loop;
  delete from locker_slots where kit_id = worn.id;
  update locker_kits set updated_at = now() where id in (kit.id, worn.id);
end;
$$;
revoke all on function stow_worn(uuid) from public;
grant execute on function stow_worn(uuid) to authenticated;

-- Equip a kit: strip the worn loadout (linked units land LOOSE at the
-- kit's location — they do not join the kit), then dress from the kit;
-- the kit header survives as an empty named shell at its location, so
-- "stow worn here" can symmetrically refill it. One transaction.
create function equip_kit(p_kit_id uuid) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  kit locker_kits%rowtype;
  worn locker_kits%rowtype;
  r locker_slots%rowtype;
  v_new bigint;
begin
  if v_user is null then
    raise exception 'equip_kit: not signed in';
  end if;
  select * into kit from locker_kits
   where id = p_kit_id and user_id = v_user for update;
  if not found then
    raise exception 'equip_kit: no such kit';
  end if;
  if kit.location_uuid is null then
    raise exception 'equip_kit: already worn';
  end if;
  select * into worn from locker_kits
   where user_id = v_user and location_uuid is null for update;
  if not found then
    insert into locker_kits (user_id, location_uuid, name)
    values (v_user, null, '') returning * into worn;
  end if;

  -- strip: what you wear goes loose to the kit's location. A stripped
  -- unit may MERGE into the very holding a kit slot links (same item,
  -- same quality, same place) — harmless: links stay <= quantity.
  for r in select * from locker_slots where kit_id = worn.id loop
    if r.holding_id is not null then
      perform move_holding(r.holding_id, 1, kit.location_uuid);
    end if;
  end loop;
  delete from locker_slots where kit_id = worn.id;

  -- dress: kit rows become worn rows; linked units move onto the worn
  -- kit id. A fully consumed source fires the trigger, which is why
  -- the kit's own rows are re-read insensitively (see stow_worn).
  for r in select * from locker_slots where kit_id = kit.id loop
    if r.holding_id is not null then
      v_new := move_holding(r.holding_id, 1, worn.id);
    else
      v_new := null;
    end if;
    insert into locker_slots (kit_id, slot_key, item_uuid, holding_id, quality)
    values (worn.id, r.slot_key, r.item_uuid, v_new, r.quality);
  end loop;
  delete from locker_slots where kit_id = kit.id;
  update locker_kits set updated_at = now() where id in (kit.id, worn.id);
end;
$$;
revoke all on function equip_kit(uuid) from public;
grant execute on function equip_kit(uuid) to authenticated;
