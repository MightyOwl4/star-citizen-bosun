-- Mining & scan data (feature 003): fields the commodity details we
-- already sync carry but previously discarded — per-material scan &
-- handling scalars, per-(material, location) spawn odds, and deposit
-- (rock archetype) composition. Versioned catalog pattern throughout.

alter table materials
  add column density_g_per_cc numeric,
  add column instability numeric,
  add column resistance numeric,
  add column volatility numeric,
  add column volatility_health_decay numeric,
  add column signature numeric;

-- "Where does X spawn, at what odds and quality" — the orefinder core.
create table material_location_odds (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  material_uuid uuid not null,
  location_uuid uuid not null,
  group_probability numeric,
  relative_probability numeric,
  quality_min numeric,
  quality_max numeric,
  primary key (game_version_id, material_uuid, location_uuid),
  foreign key (game_version_id, material_uuid)
    references materials (game_version_id, uuid) on delete cascade,
  foreign key (game_version_id, location_uuid)
    references locations (game_version_id, uuid) on delete cascade
);
create index material_location_odds_loc_idx
  on material_location_odds (game_version_id, location_uuid);

-- Rock archetypes: cluster shape + composition, global per version
-- (the same archetype spawns at many locations).
create table deposits (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  key text not null,
  label text,
  signature numeric,
  cluster_min_size integer,
  cluster_max_size integer,
  cluster_min_proximity numeric,
  cluster_max_proximity numeric,
  cluster_probability numeric,
  primary key (game_version_id, key)
);

-- Ordered constituents; a material can fill two slots in one rock
-- (primary + secondary occurrence), so ordinal — not uuid — is the key.
create table deposit_materials (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  deposit_key text not null,
  ordinal integer not null,
  material_uuid uuid not null,
  quality_min numeric,
  quality_max numeric,
  quality_mean numeric,
  quality_stddev numeric,
  min_percentage numeric,
  max_percentage numeric,
  instability numeric,
  resistance numeric,
  primary key (game_version_id, deposit_key, ordinal),
  foreign key (game_version_id, deposit_key)
    references deposits (game_version_id, key) on delete cascade,
  foreign key (game_version_id, material_uuid)
    references materials (game_version_id, uuid) on delete cascade
);
create index deposit_materials_mat_idx
  on deposit_materials (game_version_id, material_uuid);

create table deposit_locations (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  deposit_key text not null,
  location_uuid uuid not null,
  primary key (game_version_id, deposit_key, location_uuid),
  foreign key (game_version_id, deposit_key)
    references deposits (game_version_id, key) on delete cascade,
  foreign key (game_version_id, location_uuid)
    references locations (game_version_id, uuid) on delete cascade
);
create index deposit_locations_loc_idx
  on deposit_locations (game_version_id, location_uuid);

alter table material_location_odds enable row level security;
create policy "public read" on material_location_odds for select using (true);
grant select on material_location_odds to anon;

alter table deposits enable row level security;
create policy "public read" on deposits for select using (true);
grant select on deposits to anon;

alter table deposit_materials enable row level security;
create policy "public read" on deposit_materials for select using (true);
grant select on deposit_materials to anon;

alter table deposit_locations enable row level security;
create policy "public read" on deposit_locations for select using (true);
grant select on deposit_locations to anon;
