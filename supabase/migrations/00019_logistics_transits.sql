-- Logistics (feature 007): transits — materials on the move, not
-- safely stored at any location. Cargo rides in personal storage or a
-- ship's cargo grid (free-text carrier — no fleet management yet),
-- from a validated origin to a validated destination. Completing a
-- transit merges cargo into holdings at the destination; a lost
-- transit is kept as history ('lost'), never deleted.

create table transits (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  means text not null check (means in ('personal', 'ship')),
  -- free-text descriptor of "where" the cargo physically is (ship
  -- name etc.); validation waits for fleet management
  carrier text not null default '',
  origin_uuid uuid not null,
  destination_uuid uuid not null,
  status text not null default 'in_transit'
    check (status in ('in_transit', 'completed', 'lost')),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index transits_by_user on transits (user_id, status);

-- Same column semantics as holdings so completion is a plain merge.
-- No FK into the versioned catalog (a --force re-sync must never
-- touch user data); recorded_build preserves the recording context.
create table transit_cargo (
  id bigint generated always as identity primary key,
  transit_id bigint not null references transits (id) on delete cascade,
  material_uuid uuid,
  item_uuid uuid,
  quality smallint check (quality between 0 and 1000),
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('scu', 'count')),
  recorded_build text not null,
  check (
    (material_uuid is not null and item_uuid is null and unit = 'scu')
    or (item_uuid is not null and material_uuid is null and unit = 'count')
  )
);

create unique index transit_cargo_merge_key
  on transit_cargo (transit_id, material_uuid, item_uuid, quality)
  nulls not distinct;

-- ============================================================ RLS ===
-- Post-00016 style: own rows via auth.uid(), authenticated-only.

alter table transits enable row level security;
create policy "own rows" on transits
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on transits to authenticated;

alter table transit_cargo enable row level security;
create policy "own rows" on transit_cargo
  for all to authenticated
  using (exists (
    select 1 from transits t
    where t.id = transit_id and t.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from transits t
    where t.id = transit_id and t.user_id = (select auth.uid())
  ));
grant select, insert, update, delete on transit_cargo to authenticated;
