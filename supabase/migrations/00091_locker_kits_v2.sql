-- 00091: Locker kits, second pass (046, 2026-11-29)
--
-- Two months of play with 035 taught three things: a stowed kit is a
-- sealed box nobody can look into; the grain is the whole body (the
-- same undersuit rides into every kit and out again); and a kit OWNED
-- its units — one crafted P6 stowed in the FPS kit was unequippable
-- anywhere else. From here a kit is a LIST OF GEAR, not a box of
-- units (user: "kits are a shortcut, best effort against their
-- explicit list, warn when something did not go by plan"):
--
--   * a kit row names an item at a quality on a character ATTACHMENT
--     POINT; its holding link is a preference, released when the unit
--     leaves — never a claim. Only the worn loadout and fleet ports
--     claim units. Several kits may list the same unit.
--   * a kit with a location keys gear by point name ('wep_stocked_2',
--     'wep_sidearm', 'gadget_attach_1', 'utility_attach_1'…), a rail
--     by '<point>/<rail ordinal>'; body roots stay 'torso' etc. The
--     WORN kit keeps 035's 'root/ordinal[/rail]' grammar — it renders
--     under the providing piece. Points are character-level (every
--     torso, backpack and undersuit offers wep_stocked_2/3), so a kit
--     without a torso can still place its guns on whatever is worn.
--   * stow and equip work in PART and take a plan the client computed
--     (ports and points are versioned game data — the fleet idiom:
--     the browser thinks, the function moves atomically).
--
-- Signature change on stow_worn / equip_kit ⇒ DROP first, never a
-- second overload (craft_item, 2026-08-27).

-- ───────────────────────── from_stash ─────────────────────────
-- A stowed row whose unit is gone keeps from_stash = true with
-- holding_id null ("away"); a loose pick has false. Without the flag
-- the two are the same row.
alter table locker_slots
  add column from_stash boolean not null default false;
update locker_slots set from_stash = holding_id is not null;

-- ─────────────── stowed rows re-keyed by point ───────────────
-- 'root/ord' → the port NAME of (the kit's root piece, ord) at the
-- newest game version that carries the piece's ports; a rail follows
-- its gun. Unmappable rows (no root in the kit, no ports) and point
-- collisions are dropped — with a notice, counted.
do $$
declare
  r record;
  v_point text;
  v_key text;
  v_n integer := 0;
  v_dropped integer := 0;
begin
  for r in
    select s.kit_id, s.slot_key,
           split_part(s.slot_key, '/', 1) as root,
           split_part(s.slot_key, '/', 2)::integer as ord,
           nullif(split_part(s.slot_key, '/', 3), '') as rail
      from locker_slots s
      join locker_kits k on k.id = s.kit_id
     where k.location_uuid is not null
       and position('/' in s.slot_key) > 0
     order by s.kit_id, s.slot_key
  loop
    select p.name into v_point
      from locker_slots root
      join item_ports p on p.item_uuid = root.item_uuid and p.ordinal = r.ord
     where root.kit_id = r.kit_id and root.slot_key = r.root
     order by p.game_version_id desc
     limit 1;
    v_key := v_point || coalesce('/' || r.rail, '');
    if v_point is null
       or exists (select 1 from locker_slots where kit_id = r.kit_id and slot_key = v_key) then
      delete from locker_slots where kit_id = r.kit_id and slot_key = r.slot_key;
      v_dropped := v_dropped + 1;
    else
      update locker_slots set slot_key = v_key
       where kit_id = r.kit_id and slot_key = r.slot_key;
      v_n := v_n + 1;
    end if;
  end loop;
  raise notice '00091: % stowed rows re-keyed by point, % dropped', v_n, v_dropped;
end $$;

-- ──────────── a consumed unit RELEASES a stowed kit's link ────────────
-- 00056/00058 net: fleet ports empty, WORN rows go (gear has no empty
-- state on the body); rows of located kits keep item + quality and
-- drop the link — the recipe outlives the unit's travels.
create or replace function empty_ports_of_holding() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  update fleet_loadout
     set item_uuid = null, holding_id = null, quality = null, updated_at = now()
   where holding_id = old.id;
  delete from locker_slots s
   using locker_kits k
   where k.id = s.kit_id and k.location_uuid is null and s.holding_id = old.id;
  update locker_slots s
     set holding_id = null, updated_at = now()
    from locker_kits k
   where k.id = s.kit_id and k.location_uuid is not null and s.holding_id = old.id;
  return old;
end;
$$;

-- ───────────────────────── stow, in part ─────────────────────────
drop function if exists stow_worn(uuid);
drop function if exists equip_kit(uuid);

-- p_rows: [{worn_key, kit_key}] — each worn row named moves into the
-- kit under its point key: a linked unit lands at the kit's location
-- (merging as move_holding merges), the kit row is UPSERTED by key
-- (stowing into a kit that already lists the point replaces that
-- line), the worn row goes. The kit need not be empty. One
-- transaction — a kit is never half-filled.
create function stow_worn(p_kit_id uuid, p_rows jsonb) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  kit locker_kits%rowtype;
  worn locker_kits%rowtype;
  step jsonb;
  r locker_slots%rowtype;
  v_new bigint;
  v_n integer := 0;
begin
  if v_user is null then
    raise exception 'stow_worn: not signed in';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'stow_worn: rows must be an array';
  end if;
  select * into kit from locker_kits
   where id = p_kit_id and user_id = v_user for update;
  if not found then
    raise exception 'stow_worn: no such kit';
  end if;
  if kit.location_uuid is null then
    raise exception 'stow_worn: cannot stow into the worn loadout';
  end if;
  select * into worn from locker_kits
   where user_id = v_user and location_uuid is null for update;
  if not found then
    return jsonb_build_object('stowed', 0); -- wearing nothing
  end if;

  for step in select * from jsonb_array_elements(p_rows) loop
    select * into r from locker_slots
     where kit_id = worn.id and slot_key = step->>'worn_key';
    if not found then
      raise exception 'stow_worn: % is not worn', step->>'worn_key';
    end if;
    -- a fully consumed worn holding fires the trigger, which deletes
    -- this very row — the delete below is then a no-op
    if r.holding_id is not null then
      v_new := move_holding(r.holding_id, 1, kit.location_uuid);
    else
      v_new := null;
    end if;
    insert into locker_slots (kit_id, slot_key, item_uuid, holding_id, quality, from_stash)
    values (kit.id, step->>'kit_key', r.item_uuid, v_new, r.quality, r.holding_id is not null)
    on conflict (kit_id, slot_key) do update
      set item_uuid = excluded.item_uuid,
          holding_id = excluded.holding_id,
          quality = excluded.quality,
          from_stash = excluded.from_stash,
          updated_at = now();
    delete from locker_slots where kit_id = worn.id and slot_key = r.slot_key;
    v_n := v_n + 1;
  end loop;
  update locker_kits set updated_at = now() where id in (kit.id, worn.id);
  return jsonb_build_object('stowed', v_n);
end;
$$;
revoke all on function stow_worn(uuid, jsonb) from public;
grant execute on function stow_worn(uuid, jsonb) to authenticated;

-- ───────────────────────── equip, in part ─────────────────────────
-- p_steps, in the client's order:
--   {op:'strip', key}            the worn row and its children go; a
--                                linked unit lands LOOSE at the kit's
--                                location (it does not join the kit)
--   {op:'rehome', moves:[{from,to}]}
--                                worn rows (and children) re-keyed —
--                                gear re-homes onto a swapped piece's
--                                same-named points; two-phase through
--                                a '~' prefix so a swap cannot collide
--   {op:'dress', worn_key, kit_key, holding_id|null}
--                                the kit row named dresses the worn
--                                key; a given unit must sit at the
--                                kit's location, match item and
--                                quality and have a unit free of
--                                fleet + worn claims — one unit moves
--                                onto the worn kit id. Null = loose.
-- Kit rows are never touched: the recipe stays. A unit the dress
-- consumes fires the trigger, which marks the kit row away.
create function equip_kit(p_kit_id uuid, p_steps jsonb) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := (select auth.uid());
  kit locker_kits%rowtype;
  worn locker_kits%rowtype;
  step jsonb;
  mv jsonb;
  r locker_slots%rowtype;
  kr locker_slots%rowtype;
  h holdings%rowtype;
  v_hid bigint;
  v_new bigint;
  v_claimed numeric;
  v_stripped integer := 0;
  v_rehomed integer := 0;
  v_dressed integer := 0;
begin
  if v_user is null then
    raise exception 'equip_kit: not signed in';
  end if;
  if jsonb_typeof(p_steps) is distinct from 'array' then
    raise exception 'equip_kit: steps must be an array';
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

  for step in select * from jsonb_array_elements(p_steps) loop
    case step->>'op'
    when 'strip' then
      for r in
        select * from locker_slots
         where kit_id = worn.id
           and (slot_key = step->>'key' or slot_key like (step->>'key') || '/%')
      loop
        if r.holding_id is not null then
          perform move_holding(r.holding_id, 1, kit.location_uuid);
        end if;
        delete from locker_slots where kit_id = worn.id and slot_key = r.slot_key;
      end loop;
      v_stripped := v_stripped + 1;

    when 'rehome' then
      for mv in select * from jsonb_array_elements(step->'moves') loop
        update locker_slots
           set slot_key = '~' || (mv->>'to') || substr(slot_key, length(mv->>'from') + 1),
               updated_at = now()
         where kit_id = worn.id
           and (slot_key = mv->>'from' or slot_key like (mv->>'from') || '/%');
        v_rehomed := v_rehomed + 1;
      end loop;
      -- a target still occupied here is a plan bug: the key violation
      -- fails the whole equip, nothing half-moves
      update locker_slots set slot_key = substr(slot_key, 2)
       where kit_id = worn.id and slot_key like '~%';

    when 'dress' then
      select * into kr from locker_slots
       where kit_id = kit.id and slot_key = step->>'kit_key';
      if not found then
        raise exception 'equip_kit: the kit has no % line', step->>'kit_key';
      end if;
      v_hid := nullif(step->>'holding_id', '')::bigint;
      if v_hid is not null then
        select * into h from holdings where id = v_hid and user_id = v_user;
        if not found or h.location_uuid is distinct from kit.location_uuid then
          raise exception 'equip_kit: unit % is not at the kit''s location', v_hid;
        end if;
        if h.item_uuid is distinct from kr.item_uuid or h.quality is distinct from kr.quality then
          raise exception 'equip_kit: unit % is not the kit''s %', v_hid, step->>'kit_key';
        end if;
        select count(*) into v_claimed from (
          select 1 from fleet_loadout where holding_id = v_hid
          union all
          select 1 from locker_slots where kit_id = worn.id and holding_id = v_hid
        ) c;
        if v_claimed >= h.quantity then
          raise exception 'equip_kit: unit % is already equipped', v_hid;
        end if;
        v_new := move_holding(v_hid, 1, worn.id);
      else
        v_new := null;
      end if;
      -- an occupied worn key here is a plan bug — the key violation
      -- fails the equip whole (the plan strips occupants first)
      insert into locker_slots (kit_id, slot_key, item_uuid, holding_id, quality, from_stash)
      values (worn.id, step->>'worn_key', kr.item_uuid, v_new, kr.quality, kr.from_stash);
      v_dressed := v_dressed + 1;

    else
      raise exception 'equip_kit: unknown step %', step->>'op';
    end case;
  end loop;
  update locker_kits set updated_at = now() where id in (kit.id, worn.id);
  return jsonb_build_object(
    'stripped', v_stripped, 'rehomed', v_rehomed, 'dressed', v_dressed);
end;
$$;
revoke all on function equip_kit(uuid, jsonb) from public;
grant execute on function equip_kit(uuid, jsonb) to authenticated;
