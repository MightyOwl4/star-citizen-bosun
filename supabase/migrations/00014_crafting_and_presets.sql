-- Crafting workbench data (feature 004). Two parts:
-- 1) versioned catalog tables from the scmdb source (slot names,
--    quality→stat modifier curves, dismantle rules, product stats);
-- 2) user-scoped craft presets (named slider configurations per item).

alter table blueprints
  add column fab_type text,
  add column fab_subtype text;

create table crafting_properties (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  key text not null,
  name text,
  unit text,
  category text,
  primary key (game_version_id, key)
);

create table blueprint_slots (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  blueprint_uuid uuid not null,
  ordinal integer not null,
  name text,
  primary key (game_version_id, blueprint_uuid, ordinal),
  foreign key (game_version_id, blueprint_uuid)
    references blueprints (game_version_id, uuid) on delete cascade
);

create table blueprint_slot_options (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  blueprint_uuid uuid not null,
  slot_ordinal integer not null,
  ordinal integer not null,
  kind text not null check (kind in ('resource', 'item')),
  material_uuid uuid,
  item_uuid uuid,
  quantity numeric not null,
  min_quality integer,
  primary key (game_version_id, blueprint_uuid, slot_ordinal, ordinal),
  foreign key (game_version_id, blueprint_uuid, slot_ordinal)
    references blueprint_slots (game_version_id, blueprint_uuid, ordinal) on delete cascade
);

create table blueprint_slot_modifiers (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  blueprint_uuid uuid not null,
  slot_ordinal integer not null,
  ordinal integer not null,
  property_key text not null,
  start_quality integer,
  end_quality integer,
  modifier_at_start numeric,
  modifier_at_end numeric,
  primary key (game_version_id, blueprint_uuid, slot_ordinal, ordinal),
  foreign key (game_version_id, blueprint_uuid, slot_ordinal)
    references blueprint_slots (game_version_id, blueprint_uuid, ordinal) on delete cascade
);

create table crafting_meta (
  game_version_id bigint primary key references game_versions (id) on delete cascade,
  scmdb_version text,
  dismantle_efficiency numeric,
  dismantle_time_seconds numeric
);

create table dismantle_blacklist (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  material_uuid uuid not null,
  primary key (game_version_id, material_uuid),
  foreign key (game_version_id, material_uuid)
    references materials (game_version_id, uuid) on delete cascade
);

-- Flattened product stats (mass, combat range, fire modes, ammo, …).
-- Key-value keeps it strictly relational without a table per item type.
create table item_stats (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  item_uuid uuid not null,
  grp text not null,
  key text not null,
  value_num numeric,
  value_text text,
  primary key (game_version_id, item_uuid, grp, key),
  foreign key (game_version_id, item_uuid)
    references items (game_version_id, uuid) on delete cascade
);

alter table crafting_properties enable row level security;
create policy "public read" on crafting_properties for select using (true);
grant select on crafting_properties to anon;

alter table blueprint_slots enable row level security;
create policy "public read" on blueprint_slots for select using (true);
grant select on blueprint_slots to anon;

alter table blueprint_slot_options enable row level security;
create policy "public read" on blueprint_slot_options for select using (true);
grant select on blueprint_slot_options to anon;

alter table blueprint_slot_modifiers enable row level security;
create policy "public read" on blueprint_slot_modifiers for select using (true);
grant select on blueprint_slot_modifiers to anon;

alter table crafting_meta enable row level security;
create policy "public read" on crafting_meta for select using (true);
grant select on crafting_meta to anon;

alter table dismantle_blacklist enable row level security;
create policy "public read" on dismantle_blacklist for select using (true);
grant select on dismantle_blacklist to anon;

alter table item_stats enable row level security;
create policy "public read" on item_stats for select using (true);
grant select on item_stats to anon;

-- ---- craft presets (user data) ----
-- DEV MODE (like 00006): policies are pinned to the seeded dev user and
-- anon gets write grants. MUST be replaced by auth.uid() policies when
-- OAuth lands (002 follow-up T12) — this is on the lockdown list.

create table craft_presets (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  item_uuid uuid not null,
  name text not null,
  is_default boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, item_uuid, name)
);

create unique index craft_presets_default_idx
  on craft_presets (user_id, item_uuid) where is_default;

create table craft_preset_values (
  preset_id bigint not null references craft_presets (id) on delete cascade,
  ordinal integer not null,
  quality smallint not null check (quality between 0 and 1000),
  primary key (preset_id, ordinal)
);

alter table craft_presets enable row level security;
create policy "dev all" on craft_presets
  for all
  using (user_id = '00000000-0000-4000-8000-000000000001')
  with check (user_id = '00000000-0000-4000-8000-000000000001');
grant select, insert, update, delete on craft_presets to anon;

alter table craft_preset_values enable row level security;
create policy "dev all" on craft_preset_values
  for all
  using (exists (
    select 1 from craft_presets p
    where p.id = preset_id
      and p.user_id = '00000000-0000-4000-8000-000000000001'
  ))
  with check (exists (
    select 1 from craft_presets p
    where p.id = preset_id
      and p.user_id = '00000000-0000-4000-8000-000000000001'
  ));
grant select, insert, update, delete on craft_preset_values to anon;
