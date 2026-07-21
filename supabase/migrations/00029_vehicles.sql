-- 013 Fleet stage 1: the game's vehicle catalog as versioned-snapshot
-- data (same immutability rules as items/locations). The wiki's list
-- payload is complete — identity + insurance + deep stats + default
-- ports — so there is no detail-fetch stage. Deep stat blocks flatten
-- into grp/key rows (the item_stats pattern; no JSONB per the 00001
-- discipline). Ports are banked for the loadout stage; no UI consumes
-- them yet.

create table vehicles (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  uuid uuid not null,
  name text not null,
  slug text,
  class_name text,
  manufacturer_name text,
  manufacturer_code text,
  role text,
  career text,
  size_label text,
  size_class integer,
  production_status text,
  is_spaceship boolean not null default true,
  cargo_capacity numeric,
  -- source ships this in microSCU; stored converted
  personal_inventory_scu numeric,
  crew_min integer,
  crew_max integer,
  health numeric,
  shield_hp numeric,
  speed_scm numeric,
  speed_max numeric,
  mass numeric,
  -- claim/expedite times in minutes, cost in aUEC (the insurance nudge)
  insurance_claim_time numeric,
  insurance_expedite_time numeric,
  insurance_expedite_cost numeric,
  msrp numeric,
  image_url text,
  source text not null,
  fetched_at timestamptz not null,
  primary key (game_version_id, uuid)
);

create index vehicles_name_idx on vehicles (game_version_id, name);

create table vehicle_ports (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  vehicle_uuid uuid not null,
  ordinal integer not null,
  name text not null,
  port_type text,
  sub_type text,
  size_min integer,
  size_max integer,
  editable boolean not null default false,
  equipped_item_uuid uuid,
  -- denormalized: not every default component exists in items
  equipped_item_name text,
  primary key (game_version_id, vehicle_uuid, ordinal),
  foreign key (game_version_id, vehicle_uuid)
    references vehicles (game_version_id, uuid) on delete cascade
);

create table vehicle_stats (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  vehicle_uuid uuid not null,
  grp text not null,
  -- dot-joined path inside the group, e.g. shield: resistance.physical.minimum
  key text not null,
  value_num numeric,
  value_text text,
  primary key (game_version_id, vehicle_uuid, grp, key),
  foreign key (game_version_id, vehicle_uuid)
    references vehicles (game_version_id, uuid) on delete cascade
);

-- sync diffs now track vehicles too (same widening move as 00003)
alter table sync_changes drop constraint sync_changes_record_type_check;
alter table sync_changes add constraint sync_changes_record_type_check
  check (record_type in ('material', 'item', 'blueprint', 'location', 'vehicle'));

alter table vehicles enable row level security;
alter table vehicle_ports enable row level security;
alter table vehicle_stats enable row level security;
create policy "public read" on vehicles for select using (true);
create policy "public read" on vehicle_ports for select using (true);
create policy "public read" on vehicle_stats for select using (true);
