-- Fleet loadout (feature 027b): the port TREE and module slots.
--
-- The wiki nests ports — a gun turret holds a gimbal holds the gun; a
-- mining cab holds the laser — and the sync now flattens the tree
-- pre-order (parent_ordinal/depth) instead of keeping the top level
-- only. A mining laser's module slots are ports of the ITEM, so they
-- get their own table. The loadout is re-keyed by slot_key: the port
-- ordinal ("12") or ordinal/item-port ordinal ("12/0") for a module
-- inside whatever is equipped on that port. fleet_loadout is days old
-- and holds test rows only — recreated, not migrated.

alter table vehicle_ports
  add column parent_ordinal integer,
  add column depth integer not null default 0;

create table item_ports (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  item_uuid uuid not null,
  ordinal integer not null,
  name text not null,
  port_type text,
  sub_type text,
  size_min integer,
  size_max integer,
  editable boolean not null default false,
  primary key (game_version_id, item_uuid, ordinal),
  foreign key (game_version_id, item_uuid) references items (game_version_id, uuid) on delete cascade
);

alter table item_ports enable row level security;
create policy "public read" on item_ports for select using (true);

drop table fleet_loadout;
create table fleet_loadout (
  ship_id uuid not null references fleet (id) on delete cascade,
  -- "<port ordinal>" or "<port ordinal>/<item port ordinal>"
  slot_key text not null,
  item_uuid uuid not null,
  -- the aboard holding when equipped from Stash; null = loose
  holding_id bigint references holdings (id) on delete set null,
  quality smallint check (quality between 0 and 1000),
  updated_at timestamptz not null default now(),
  primary key (ship_id, slot_key)
);

alter table fleet_loadout enable row level security;
create policy "own rows via ship" on fleet_loadout
  for all to authenticated
  using (exists (select 1 from fleet f where f.id = ship_id and f.user_id = (select auth.uid())))
  with check (exists (select 1 from fleet f where f.id = ship_id and f.user_id = (select auth.uid())));
grant select, insert, update, delete on fleet_loadout to authenticated;
